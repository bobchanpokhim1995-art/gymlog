(() => {
  'use strict';

  const STORAGE_KEY = 'gymlog_pwa_state_v1';
  const MUSCLE_GROUPS = ['胸', '背', '腿', '臀', '肩', '手臂'];

  // ==================== State Initialization ====================
  function createDefaultState() {
    return {
      history: [],            // Completed workouts (newest first)
      templates: [],          // Saved custom planner templates
      customExercises: [],    // User-created exercises
      memos: {},              // { [exerciseId]: string } cross-day equipment setup notes
      exerciseRest: {},       // { [exerciseId]: seconds } remembered rest per exercise
      usageStats: {},         // { [exerciseId]: { count, lastUsed } }
      prefs: {
        weightStep: 2.5,      // 1.25 | 2.5 | 5
        wakeLockEnabled: false,
        barWeight: 20,
        plateTarget: 100
      },
      activeWorkout: null     // Ongoing workout session persisted across reloads
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);
      const def = createDefaultState();
      return {
        ...def,
        ...parsed,
        prefs: { ...def.prefs, ...(parsed.prefs || {}) },
        memos: parsed.memos || {},
        exerciseRest: parsed.exerciseRest || {},
        usageStats: parsed.usageStats || {},
        history: Array.isArray(parsed.history) ? parsed.history : [],
        templates: Array.isArray(parsed.templates) ? parsed.templates : [],
        customExercises: Array.isArray(parsed.customExercises) ? parsed.customExercises : []
      };
    } catch (_err) {
      return createDefaultState();
    }
  }

  const state = loadState();

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_err) {
      // Ignore quota errors silently in private browsing
    }
  }

  // Runtime UI State (non-persisted or derived)
  const ui = {
    activeView: 'planner',
    expandedSetKey: null,       // `${exIdx}_${setIdx}`
    pickerCategory: '常用/最近',
    pickerSelected: new Set(),
    planner: {
      split: 'push',
      customMuscles: ['胸', '背'],
      duration: 45,
      finisherCore: false,
      finisherCardio: false,
      preview: []
    },
    restTimer: {
      active: false,
      exerciseId: null,
      exerciseName: '',
      totalSec: 120,
      remainingSec: 120,
      endAt: 0,
      intervalId: null
    },
    indTimer: {
      open: false,
      mode: 'stopwatch',       // stopwatch | countdown | hiit
      swRunning: false,
      swElapsedMs: 0,
      swStartAt: 0,
      swLaps: [],
      cdPresetSec: 60,
      cdRemainingMs: 60000,
      cdRunning: false,
      cdEndAt: 0,
      hiitSprintSec: 30,
      hiitRestSec: 15,
      hiitRounds: 8,
      hiitRunning: false,
      hiitPhase: 'idle',       // idle | sprint | rest | done
      hiitCurrentRound: 1,
      hiitRemainingMs: 30000,
      hiitEndAt: 0,
      tickId: null
    },
    wakeLockSentinel: null,
    sessionClockId: null,
    toastTimeout: null
  };

  // ==================== Exercise Library Helpers ====================
  function getAllExercises() {
    const base = Array.isArray(window.GYMLOG_EXERCISES) ? window.GYMLOG_EXERCISES : [];
    return [...base, ...state.customExercises];
  }

  function getExerciseById(id) {
    return getAllExercises().find((e) => e.id === id) || null;
  }

  function getRememberedRest(ex) {
    if (state.exerciseRest[ex.id] !== undefined) {
      return state.exerciseRest[ex.id];
    }
    if (typeof ex.defaultRest === 'number') return ex.defaultRest;
    return ex.type === 'compound' ? 120 : 75;
  }

  // ==================== Utility & Formatting ====================
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatMMSS(totalSeconds) {
    const s = Math.max(0, Math.ceil(totalSeconds));
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function formatStopwatch(ms) {
    const safe = Math.max(0, ms);
    const totalTenths = Math.floor(safe / 100);
    const tenths = totalTenths % 10;
    const totalSec = Math.floor(totalTenths / 10);
    const secs = totalSec % 60;
    const mins = Math.floor(totalSec / 60);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
  }

  function formatDurationClock(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    if (hrs > 0) {
      return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function formatWeight(val) {
    const num = Number(val) || 0;
    return Number.isInteger(num) ? String(num) : String(Math.round(num * 100) / 100);
  }

  function formatDateHK(ts) {
    const d = new Date(ts);
    const m = d.getMonth() + 1;
    const day = d.getDate();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${m}月${day}日 ${hh}:${mm}`;
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(ui.toastTimeout);
    ui.toastTimeout = setTimeout(() => {
      el.classList.remove('show');
    }, 2200);
  }

  // ==================== Web Audio API (Non-Intrusive) & Edge Flash ====================
  let audioCtx = null;

  function unlockAudio() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) {
        audioCtx = new Ctx();
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
    } catch (_err) {
      // Ignore if AudioContext is unavailable
    }
  }

  ['pointerdown', 'touchstart', 'click'].forEach((evt) => {
    window.addEventListener(evt, unlockAudio, { passive: true, once: true });
  });

  function playGentleTone(freq, startOffset, duration, gainPeak = 0.14, wave = 'sine') {
    if (!audioCtx) unlockAudio();
    if (!audioCtx) return;
    try {
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      const now = audioCtx.currentTime + startOffset;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch (_err) {
      // Safe fallback
    }
  }

  function playAlert(kind = 'rest_done') {
    if (kind === 'hiit_sprint') {
      playGentleTone(784, 0, 0.16, 0.15, 'triangle');
      playGentleTone(1046.5, 0.16, 0.24, 0.16, 'sine');
      triggerEdgeFlash('green');
    } else if (kind === 'hiit_rest') {
      playGentleTone(659.25, 0, 0.18, 0.14, 'sine');
      playGentleTone(493.88, 0.18, 0.26, 0.14, 'sine');
      triggerEdgeFlash('orange');
    } else if (kind === 'pr') {
      playGentleTone(587.33, 0, 0.12, 0.12, 'triangle');
      playGentleTone(783.99, 0.11, 0.12, 0.13, 'triangle');
      playGentleTone(1174.66, 0.22, 0.28, 0.15, 'sine');
      triggerEdgeFlash('orange');
    } else {
      // rest_done / countdown_done
      playGentleTone(660, 0, 0.18, 0.14, 'sine');
      playGentleTone(880, 0.20, 0.28, 0.15, 'sine');
      triggerEdgeFlash('green');
    }
  }

  function triggerEdgeFlash(color = 'green') {
    const el = document.getElementById('edge-flash');
    if (!el) return;
    el.classList.remove('flash-green', 'flash-orange');
    void el.offsetWidth; // Force reflow for re-triggering animation
    el.classList.add(color === 'orange' ? 'flash-orange' : 'flash-green');
  }

  // ==================== Screen Wake Lock ====================
  function updateWakeLockUI() {
    const supported = 'wakeLock' in navigator;
    const isOn = state.prefs.wakeLockEnabled;
    const isLocked = Boolean(ui.wakeLockSentinel);

    const headerBtn = document.getElementById('wakelock-header-btn');
    const headerLabel = document.getElementById('wakelock-header-label');
    const toolsSwitch = document.getElementById('wakelock-tools-switch');
    const statusDesc = document.getElementById('wakelock-status-desc');

    if (headerBtn) {
      headerBtn.classList.toggle('active', isOn);
    }
    if (headerLabel) {
      headerLabel.textContent = isOn ? '常亮中' : '防鎖屏';
    }
    if (toolsSwitch) {
      toolsSwitch.classList.toggle('on', isOn);
      toolsSwitch.setAttribute('aria-checked', String(isOn));
    }
    if (statusDesc) {
      if (!supported) {
        statusDesc.textContent = '此瀏覽器不支援 Wake Lock API（建議於 iOS 16.4+ Safari 使用）';
      } else if (isOn && isLocked) {
        statusDesc.textContent = '已啟用螢幕常亮・返回 App 時將自動重鎖';
      } else if (isOn) {
        statusDesc.textContent = '已開啟設定・返回前景時將自動請求常亮';
      } else {
        statusDesc.textContent = '訓練時避免 iPhone 自動鎖屏，切換返回自動重鎖';
      }
    }
  }

  async function acquireWakeLock() {
    if (!('wakeLock' in navigator)) {
      updateWakeLockUI();
      return;
    }
    try {
      if (ui.wakeLockSentinel) {
        updateWakeLockUI();
        return;
      }
      const sentinel = await navigator.wakeLock.request('screen');
      ui.wakeLockSentinel = sentinel;
      sentinel.addEventListener('release', () => {
        ui.wakeLockSentinel = null;
        updateWakeLockUI();
      });
      updateWakeLockUI();
    } catch (_err) {
      ui.wakeLockSentinel = null;
      updateWakeLockUI();
    }
  }

  async function releaseWakeLock() {
    if (ui.wakeLockSentinel) {
      try {
        await ui.wakeLockSentinel.release();
      } catch (_err) {
        // Ignore
      }
      ui.wakeLockSentinel = null;
    }
    updateWakeLockUI();
  }

  async function toggleWakeLock() {
    state.prefs.wakeLockEnabled = !state.prefs.wakeLockEnabled;
    saveState();
    if (state.prefs.wakeLockEnabled) {
      await acquireWakeLock();
      showToast('已開啟防鎖屏常亮');
    } else {
      await releaseWakeLock();
      showToast('已關閉防鎖屏');
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.prefs.wakeLockEnabled) {
      acquireWakeLock();
    }
  });

  // ==================== History & Recovery Analytics ====================
  function getExerciseLastSession(exerciseId) {
    for (const workout of state.history) {
      const found = (workout.exercises || []).find((e) => e.exerciseId === exerciseId);
      if (found) return found;
    }
    return null;
  }

  function getExerciseHistoricalBest(exerciseId) {
    let maxWeight = 0;
    let maxE1rm = 0;
    for (const workout of state.history) {
      const found = (workout.exercises || []).find((e) => e.exerciseId === exerciseId);
      if (!found || found.mode !== 'strength') continue;
      for (const s of (found.sets || [])) {
        if (!s.done || s.tag === 'W') continue;
        const w = Number(s.weight) || 0;
        const r = Number(s.reps) || 0;
        if (w > maxWeight) maxWeight = w;
        const e1rm = w > 0 && r > 0 ? w * (1 + r / 30) : 0;
        if (e1rm > maxE1rm) maxE1rm = e1rm;
      }
    }
    return { maxWeight, maxE1rm };
  }

  function computeExerciseVolume(exEntry) {
    if (!exEntry || exEntry.mode !== 'strength') return 0;
    return (exEntry.sets || []).reduce((sum, s) => {
      if (!s.done || s.tag === 'W') return sum;
      return sum + (Number(s.weight) || 0) * (Number(s.reps) || 0);
    }, 0);
  }

  function computeMuscleRecovery() {
    const now = Date.now();
    const lastWorked = {};
    for (const m of MUSCLE_GROUPS) lastWorked[m] = null;

    for (const workout of state.history) {
      const ts = workout.finishedAt || workout.startedAt || 0;
      for (const ex of (workout.exercises || [])) {
        const meta = getExerciseById(ex.exerciseId);
        const primary = ex.muscle || (meta && meta.muscle);
        if (primary && MUSCLE_GROUPS.includes(primary) && !lastWorked[primary]) {
          lastWorked[primary] = ts;
        }
      }
    }

    const result = {};
    for (const m of MUSCLE_GROUPS) {
      if (!lastWorked[m]) {
        result[m] = { pct: 100, daysAgo: null, label: '已恢復' };
      } else {
        const hoursAgo = Math.max(0, (now - lastWorked[m]) / 3600000);
        const pct = Math.min(100, Math.round((hoursAgo / 72) * 100));
        const daysAgo = Math.floor(hoursAgo / 24);
        const label = pct >= 90 ? '已恢復' : pct >= 55 ? '恢復中' : '剛練完';
        result[m] = { pct, daysAgo, label };
      }
    }
    return result;
  }

  function getRecommendedSplit(recovery) {
    const splitDefinitions = [
      { key: 'push', name: '推日（胸・肩・三頭）', muscles: ['胸', '肩'] },
      { key: 'pull', name: '拉日（背・二頭・後束）', muscles: ['背', '手臂'] },
      { key: 'legs', name: '腿臀日（腿・臀）', muscles: ['腿', '臀'] },
      { key: 'upper', name: '上肢綜合', muscles: ['胸', '背', '肩'] },
      { key: 'full', name: '全身循環', muscles: ['腿', '胸', '背'] }
    ];

    if (state.history.length === 0) {
      return {
        key: 'push',
        name: '推日（胸・肩・三頭）',
        reason: '尚無歷史紀錄，建議由經典推日展開訓練！'
      };
    }

    const lastTitle = state.history[0].title || '';
    let best = splitDefinitions[0];
    let bestScore = -1;

    for (const def of splitDefinitions.slice(0, 3)) {
      const avg = def.muscles.reduce((sum, m) => sum + (recovery[m]?.pct ?? 100), 0) / def.muscles.length;
      const penalty = lastTitle.includes(def.name.slice(0, 2)) ? 12 : 0;
      const score = avg - penalty;
      if (score > bestScore) {
        bestScore = score;
        best = def;
      }
    }

    const primaryM = best.muscles[0];
    const info = recovery[primaryM];
    const reason = info.daysAgo === null
      ? `${primaryM}部尚未紀錄，恢復度 100%，今日最啱操！`
      : `${primaryM}部已休息 ${info.daysAgo} 日（恢復度 ${info.pct}%），最適合今日開練。`;

    return { key: best.key, name: best.name, reason };
  }

  // ==================== Smart Gym Planner Algorithm ====================
  const SPLIT_LABELS = {
    push: '推日',
    pull: '拉日',
    legs: '腿臀日',
    upper: '上肢',
    full: '全身',
    custom: '自選部位'
  };

  function pickExerciseForSlot(slot, usedIds) {
    const all = getAllExercises();
    let pool = all.filter((ex) => {
      if (usedIds.has(ex.id)) return false;
      if (ex.muscle !== slot.muscle) return false;
      if (slot.type && ex.type !== slot.type) return false;
      if (slot.keyword && !ex.name.includes(slot.keyword) && !ex.id.includes(slot.keyword)) {
        return false;
      }
      return true;
    });

    if (pool.length === 0 && slot.keyword) {
      pool = all.filter((ex) => !usedIds.has(ex.id) && ex.muscle === slot.muscle && (!slot.type || ex.type === slot.type));
    }
    if (pool.length === 0) {
      pool = all.filter((ex) => !usedIds.has(ex.id) && ex.muscle === slot.muscle);
    }
    if (pool.length === 0) return null;

    // Slight variety: rotate among top candidates
    const pick = pool[Math.floor(Math.random() * Math.min(pool.length, 3))];
    usedIds.add(pick.id);
    return pick;
  }

  function buildPlannerSlots(split, duration, customMuscles) {
    const count = duration === 30 ? 4 : duration === 45 ? 5 : 6;

    if (split === 'push') {
      const fullSlots = [
        { muscle: '胸', type: 'compound' },
        { muscle: '肩', type: 'compound' },
        { muscle: '胸', type: 'compound' },
        { muscle: '胸', type: 'isolation' },
        { muscle: '肩', type: 'isolation', keyword: '側平舉' },
        { muscle: '手臂', type: 'isolation', keyword: '三頭' }
      ];
      return count === 4
        ? [fullSlots[0], fullSlots[1], fullSlots[4], fullSlots[5]]
        : count === 5
          ? [fullSlots[0], fullSlots[1], fullSlots[3], fullSlots[4], fullSlots[5]]
          : fullSlots;
    }

    if (split === 'pull') {
      const fullSlots = [
        { muscle: '背', type: 'compound' },
        { muscle: '背', type: 'compound', keyword: '划船' },
        { muscle: '背', type: 'compound' },
        { muscle: '肩', type: 'isolation', keyword: '面拉' },
        { muscle: '手臂', type: 'isolation', keyword: '二頭' },
        { muscle: '手臂', type: 'isolation', keyword: '彎舉' }
      ];
      return count === 4
        ? [fullSlots[0], fullSlots[1], fullSlots[3], fullSlots[4]]
        : count === 5
          ? [fullSlots[0], fullSlots[1], fullSlots[3], fullSlots[4], fullSlots[5]]
          : fullSlots;
    }

    if (split === 'legs') {
      const fullSlots = [
        { muscle: '腿', type: 'compound' },
        { muscle: '臀', type: 'compound' },
        { muscle: '腿', type: 'compound' },
        { muscle: '腿', type: 'isolation', keyword: '腿屈伸' },
        { muscle: '腿', type: 'isolation', keyword: '彎舉' },
        { muscle: '臀', type: 'isolation' }
      ];
      return count === 4
        ? [fullSlots[0], fullSlots[1], fullSlots[3], fullSlots[4]]
        : count === 5
          ? [fullSlots[0], fullSlots[1], fullSlots[3], fullSlots[4], fullSlots[5]]
          : fullSlots;
    }

    if (split === 'upper') {
      const fullSlots = [
        { muscle: '胸', type: 'compound' },
        { muscle: '背', type: 'compound' },
        { muscle: '肩', type: 'compound' },
        { muscle: '背', type: 'compound', keyword: '划船' },
        { muscle: '肩', type: 'isolation', keyword: '側平舉' },
        { muscle: '手臂', type: 'isolation' }
      ];
      return fullSlots.slice(0, count);
    }

    if (split === 'full') {
      const fullSlots = [
        { muscle: '腿', type: 'compound' },
        { muscle: '胸', type: 'compound' },
        { muscle: '背', type: 'compound' },
        { muscle: '臀', type: 'compound' },
        { muscle: '肩', type: 'isolation', keyword: '側平舉' },
        { muscle: '手臂', type: 'isolation' }
      ];
      return fullSlots.slice(0, count);
    }

    // Custom 1–2 muscles
    const targets = customMuscles.length > 0 ? customMuscles : ['胸'];
    const slots = [];
    if (targets.length === 1) {
      const m = targets[0];
      const compoundCount = m === '手臂' ? 0 : Math.min(3, Math.ceil(count / 2));
      for (let i = 0; i < compoundCount; i++) slots.push({ muscle: m, type: 'compound' });
      while (slots.length < count) slots.push({ muscle: m, type: 'isolation' });
    } else {
      const [m1, m2] = targets;
      const half = Math.ceil(count / 2);
      for (let i = 0; i < half; i++) {
        slots.push({ muscle: m1, type: i < Math.ceil(half / 2) && m1 !== '手臂' ? 'compound' : 'isolation' });
      }
      for (let i = 0; i < count - half; i++) {
        slots.push({ muscle: m2, type: i < Math.ceil((count - half) / 2) && m2 !== '手臂' ? 'compound' : 'isolation' });
      }
    }
    return slots;
  }

  function toPlanItem(ex, role = 'main') {
    const isCompound = ex.type === 'compound';
    const isCardio = ex.mode === 'cardio';
    const sets = isCardio ? 1 : (isCompound ? 4 : 3);
    const restSec = isCardio ? 60 : (isCompound ? 120 : (ex.defaultRest >= 60 && ex.defaultRest <= 90 ? ex.defaultRest : 75));
    return {
      exerciseId: ex.id,
      name: ex.name,
      muscle: ex.muscle,
      equipment: ex.equipment,
      type: ex.type,
      mode: ex.mode || 'strength',
      sets,
      reps: ex.defaultReps || (isCompound ? 8 : 12),
      durationSec: ex.defaultDurationSec || 60,
      durationMin: ex.defaultDurationMin || 15,
      incline: ex.defaultIncline || 12,
      speed: ex.defaultSpeed || 4.5,
      restSec,
      role
    };
  }

  function generateSmartPlan() {
    const { split, duration, customMuscles, finisherCore, finisherCardio } = ui.planner;
    const usedIds = new Set();
    const slots = buildPlannerSlots(split, duration, customMuscles);
    const mainItems = [];

    for (const slot of slots) {
      const ex = pickExerciseForSlot(slot, usedIds);
      if (ex) mainItems.push(toPlanItem(ex, 'main'));
    }

    // Enforce compound-first ordering strictly
    mainItems.sort((a, b) => {
      const rank = (t) => (t === 'compound' ? 0 : t === 'isolation' ? 1 : 2);
      return rank(a.type) - rank(b.type);
    });

    if (finisherCore) {
      const coreEx = pickExerciseForSlot({ muscle: '核心' }, usedIds);
      if (coreEx) mainItems.push(toPlanItem(coreEx, 'core'));
    }

    if (finisherCardio) {
      const cardioEx = getExerciseById('cardio_incline_walk') || pickExerciseForSlot({ muscle: '有氧' }, usedIds);
      if (cardioEx) {
        const item = toPlanItem(cardioEx, 'cardio');
        item.durationMin = duration === 30 ? 12 : duration === 45 ? 15 : 20;
        mainItems.push(item);
      }
    }

    ui.planner.preview = mainItems;
    renderPlannerPreview();
  }

  function swapPlanItem(index) {
    const current = ui.planner.preview[index];
    if (!current) return;

    const all = getAllExercises();
    const currentIds = new Set(ui.planner.preview.map((item) => item.exerciseId));

    // Prefer unused same muscle + same compound/isolation type
    let candidates = all.filter(
      (ex) => ex.muscle === current.muscle && ex.type === current.type && !currentIds.has(ex.id)
    );
    // Fallback: unused same muscle any type
    if (candidates.length === 0) {
      candidates = all.filter(
        (ex) => ex.muscle === current.muscle && !currentIds.has(ex.id)
      );
    }
    // Fallback: any other exercise of same muscle
    if (candidates.length === 0) {
      candidates = all.filter(
        (ex) => ex.muscle === current.muscle && ex.id !== current.exerciseId
      );
    }

    if (candidates.length === 0) {
      showToast('該部位暫無其他替代動作');
      return;
    }

    const replacement = candidates[Math.floor(Math.random() * candidates.length)];
    const nextItem = toPlanItem(replacement, current.role);
    if (current.role === 'cardio') {
      nextItem.durationMin = current.durationMin;
    }
    ui.planner.preview[index] = nextItem;
    renderPlannerPreview();
    showToast(`已更換為：${replacement.name}`);
  }

  function getCurrentPlanTitle() {
    const { split, customMuscles, duration } = ui.planner;
    const base = split === 'custom'
      ? `自選（${customMuscles.join('＋')}）`
      : SPLIT_LABELS[split] || '自訂課表';
    return `${base}・${duration}分鐘`;
  }

  // ==================== Render Planner View ====================
  function renderRecoveryBanner() {
    const banner = document.getElementById('recommendation-banner');
    if (!banner) return;
    const recovery = computeMuscleRecovery();
    const rec = getRecommendedSplit(recovery);

    const chipsHtml = MUSCLE_GROUPS.map((m) => {
      const info = recovery[m];
      const barCls = info.pct >= 85 ? '' : info.pct >= 55 ? 'mid' : 'low';
      return `
        <div class="recovery-chip">
          <div class="recovery-chip-top">
            <span>${m}</span>
            <span class="tabular" style="color: var(--text-2);">${info.pct}%</span>
          </div>
          <div class="recovery-bar-track">
            <div class="recovery-bar-fill ${barCls}" style="width: ${info.pct}%;"></div>
          </div>
        </div>
      `;
    }).join('');

    banner.innerHTML = `
      <div class="rec-top">
        <div>
          <div class="rec-label">今日智能推薦</div>
          <div class="rec-headline">${escapeHtml(rec.name)}</div>
          <div class="rec-reason">${escapeHtml(rec.reason)}</div>
        </div>
        <button id="apply-rec-btn" class="btn btn-primary btn-sm" type="button" data-rec-split="${rec.key}">套用</button>
      </div>
      <div class="recovery-grid">${chipsHtml}</div>
    `;
  }

  function renderPlannerPreview() {
    const listEl = document.getElementById('plan-preview-list');
    const titleEl = document.getElementById('plan-preview-title');
    const subEl = document.getElementById('plan-preview-subtitle');
    if (!listEl) return;

    const items = ui.planner.preview;
    if (titleEl) titleEl.textContent = `課表預覽：${getCurrentPlanTitle()}`;
    const totalSets = items.reduce((sum, it) => sum + (it.mode === 'cardio' ? 1 : it.sets), 0);
    if (subEl) subEl.textContent = `共 ${items.length} 個動作・預計 ${totalSets} 組・點 🔄 單項換同肌群替代`;

    if (items.length === 0) {
      listEl.innerHTML = '<p class="section-subtitle" style="padding: 12px 0;">按上方「重新生成課表」產生訓練菜單。</p>';
      return;
    }

    listEl.innerHTML = items.map((item, idx) => {
      const typeBadge = item.type === 'compound'
        ? '<span class="badge badge-compound">複合</span>'
        : item.type === 'cardio'
          ? '<span class="badge badge-cardio">有氧</span>'
          : '<span class="badge badge-isolation">孤立</span>';

      const schemeText = item.mode === 'cardio'
        ? `${item.durationMin} 分鐘・坡度 ${item.incline}%・${item.speed} km/h`
        : item.mode === 'timed'
          ? `${item.sets} 組 × ${item.durationSec}s・休 ${item.restSec}s`
          : `${item.sets} 組 × ${item.reps} 下・休 ${item.restSec}s`;

      return `
        <div class="plan-item">
          <span class="plan-item-index tabular">${idx + 1}</span>
          <div class="plan-item-body">
            <div class="plan-item-name">${escapeHtml(item.name)}</div>
            <div class="plan-item-meta">
              <span class="badge">${escapeHtml(item.muscle)}</span>
              ${typeBadge}
              <span class="tabular">${escapeHtml(schemeText)}</span>
            </div>
          </div>
          <button class="swap-btn" type="button" data-swap-idx="${idx}" aria-label="更換 ${escapeHtml(item.name)}" title="換同肌群動作">🔄</button>
        </div>
      `;
    }).join('');
  }

  function renderTemplates() {
    const el = document.getElementById('templates-list');
    if (!el) return;
    if (state.templates.length === 0) {
      el.innerHTML = '<p class="section-subtitle" style="padding: 6px 0;">未有儲存模板。預覽滿意嘅課表後按「存模板」即可一鍵收藏。</p>';
      return;
    }
    el.innerHTML = state.templates.map((tpl, idx) => `
      <div class="template-item">
        <div style="min-width: 0; flex: 1;">
          <div style="font-weight: 700; font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(tpl.name)}</div>
          <div class="section-subtitle">${tpl.items.length} 個動作・${escapeHtml(tpl.items.slice(0, 3).map((x) => x.name).join('、'))}</div>
        </div>
        <div style="display: flex; gap: 6px; flex-shrink: 0;">
          <button class="btn btn-primary btn-sm" type="button" data-load-tpl="${idx}">開操</button>
          <button class="btn btn-danger btn-sm" type="button" data-del-tpl="${idx}" aria-label="刪除模板">✕</button>
        </div>
      </div>
    `).join('');
  }

  // ==================== Active Workout Construction ====================
  function createWorkoutExerciseEntry(ex, opts = {}) {
    const last = getExerciseLastSession(ex.id);
    const mode = ex.mode || 'strength';
    const restSec = opts.restSec || getRememberedRest(ex);

    if (mode === 'cardio') {
      const prevSet = last && last.sets && last.sets[0];
      return {
        uid: `ex_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        exerciseId: ex.id,
        name: ex.name,
        muscle: ex.muscle,
        equipment: ex.equipment,
        type: ex.type,
        mode: 'cardio',
        restSec,
        sets: [
          {
            durationMin: opts.durationMin ?? (prevSet ? prevSet.durationMin : (ex.defaultDurationMin || 20)),
            incline: opts.incline ?? (prevSet ? prevSet.incline : (ex.defaultIncline || 12)),
            speed: opts.speed ?? (prevSet ? prevSet.speed : (ex.defaultSpeed || 4.5)),
            done: false
          }
        ]
      };
    }

    if (mode === 'timed') {
      const count = opts.sets || ex.defaultSets || 3;
      const sets = [];
      for (let i = 0; i < count; i++) {
        const prev = last && last.sets && (last.sets[i] || last.sets[last.sets.length - 1]);
        sets.push({
          durationSec: prev ? prev.durationSec : (ex.defaultDurationSec || 60),
          done: false
        });
      }
      return {
        uid: `ex_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        exerciseId: ex.id,
        name: ex.name,
        muscle: ex.muscle,
        equipment: ex.equipment,
        type: ex.type,
        mode: 'timed',
        restSec,
        sets
      };
    }

    // Strength mode: auto-fill previous weight & reps
    const count = opts.sets || (ex.type === 'compound' ? 4 : 3);
    const sets = [];
    for (let i = 0; i < count; i++) {
      const prev = last && last.sets && (last.sets[i] || last.sets[last.sets.length - 1]);
      const weight = prev ? Number(prev.weight) : (ex.defaultWeight ?? 20);
      const reps = prev ? Number(prev.reps) : (opts.reps || ex.defaultReps || 10);
      sets.push({
        weight,
        reps,
        prevWeight: prev ? Number(prev.weight) : null,
        prevReps: prev ? Number(prev.reps) : null,
        tag: '',   // '' | 'W' | 'D' | 'F'
        rir: '2',  // '0' | '1' | '2' | '3+'
        done: false,
        isPR: false
      });
    }

    return {
      uid: `ex_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      exerciseId: ex.id,
      name: ex.name,
      muscle: ex.muscle,
      equipment: ex.equipment,
      type: ex.type,
      mode: 'strength',
      restSec,
      sets
    };
  }

  function recordExerciseUsage(exerciseId) {
    const cur = state.usageStats[exerciseId] || { count: 0, lastUsed: 0 };
    state.usageStats[exerciseId] = {
      count: cur.count + 1,
      lastUsed: Date.now()
    };
  }

  function startWorkoutFromPlanItems(items, title) {
    const exercises = [];
    for (const item of items) {
      const ex = getExerciseById(item.exerciseId);
      if (!ex) continue;
      recordExerciseUsage(ex.id);
      exercises.push(createWorkoutExerciseEntry(ex, {
        sets: item.sets,
        reps: item.reps,
        restSec: item.restSec,
        durationMin: item.durationMin,
        incline: item.incline,
        speed: item.speed
      }));
    }

    state.activeWorkout = {
      id: `wk_${Date.now()}`,
      title: title || '今日訓練',
      startedAt: Date.now(),
      exercises
    };
    ui.expandedSetKey = null;
    saveState();
    startSessionClock();
    switchView('workout');
    renderWorkoutView();
    showToast(`已開始：${state.activeWorkout.title}`);
  }

  // ==================== Global Session Clock ====================
  function startSessionClock() {
    clearInterval(ui.sessionClockId);
    const pill = document.getElementById('session-clock-pill');
    const text = document.getElementById('session-clock-text');
    const dot = document.getElementById('nav-workout-dot');

    if (!state.activeWorkout) {
      if (pill) pill.classList.add('hidden');
      if (dot) dot.classList.add('hidden');
      return;
    }

    if (pill) pill.classList.remove('hidden');
    if (dot) dot.classList.remove('hidden');

    const tick = () => {
      if (!state.activeWorkout) {
        clearInterval(ui.sessionClockId);
        if (pill) pill.classList.add('hidden');
        if (dot) dot.classList.add('hidden');
        return;
      }
      if (text) {
        text.textContent = formatDurationClock(Date.now() - state.activeWorkout.startedAt);
      }
    };
    tick();
    ui.sessionClockId = setInterval(tick, 1000);
  }

  // ==================== Render Active Workout View ====================
  function evaluatePRForSet(exEntry, setObj) {
    if (exEntry.mode !== 'strength' || !setObj.done || setObj.tag === 'W') {
      setObj.isPR = false;
      return false;
    }
    const best = getExerciseHistoricalBest(exEntry.exerciseId);
    const w = Number(setObj.weight) || 0;
    const r = Number(setObj.reps) || 0;
    if (w <= 0 || r <= 0) {
      setObj.isPR = false;
      return false;
    }
    const e1rm = w * (1 + r / 30);
    // Count as PR if historical record exists and beats weight or e1RM, OR first-ever heavy lift with history
    const isPR = (best.maxWeight > 0 && (w > best.maxWeight || e1rm > best.maxE1rm + 0.5));
    setObj.isPR = isPR;
    return isPR;
  }

  function renderWorkoutView() {
    const listEl = document.getElementById('workout-list');
    const stripEl = document.getElementById('workout-summary-strip');
    const bottomEl = document.getElementById('workout-bottom-controls');
    if (!listEl) return;

    const wk = state.activeWorkout;
    if (!wk) {
      if (stripEl) stripEl.classList.add('hidden');
      if (bottomEl) {
        bottomEl.innerHTML = `
          <button id="open-picker-btn" class="btn btn-primary btn-block" type="button" style="grid-column: 1 / -1;">＋ 自由加入動作開始訓練</button>
        `;
      }
      listEl.innerHTML = `
        <div class="card workout-empty">
          <div class="workout-empty-icon">🏋️</div>
          <h2 class="section-title" style="margin-bottom: 6px;">尚未開始今日訓練</h2>
          <p class="section-subtitle" style="margin-bottom: 16px;">你可以去「課表」一鍵生成智能菜單，或者直接點下方加入動作開操。</p>
          <button id="goto-planner-btn" class="btn btn-secondary" type="button">前往智能課表</button>
        </div>
      `;
      return;
    }

    if (stripEl) stripEl.classList.remove('hidden');
    if (bottomEl) {
      bottomEl.innerHTML = `
        <button id="open-picker-btn" class="btn btn-secondary" type="button">＋ 加入動作</button>
        <button id="finish-workout-btn" class="btn btn-primary" type="button">✓ 完成訓練</button>
      `;
    }

    let totalSets = 0;
    let doneSets = 0;
    let totalVolume = 0;
    let prCount = 0;

    for (const ex of wk.exercises) {
      totalSets += ex.sets.length;
      for (const s of ex.sets) {
        if (s.done) doneSets++;
        if (s.isPR) prCount++;
      }
      totalVolume += computeExerciseVolume(ex);
    }

    const setsEl = document.getElementById('wk-stat-sets');
    const volEl = document.getElementById('wk-stat-volume');
    const prsEl = document.getElementById('wk-stat-prs');
    if (setsEl) setsEl.textContent = `${doneSets} / ${totalSets}`;
    if (volEl) volEl.textContent = `${Math.round(totalVolume).toLocaleString()} kg`;
    if (prsEl) prsEl.textContent = String(prCount);

    if (wk.exercises.length === 0) {
      listEl.innerHTML = `
        <div class="card workout-empty">
          <p class="section-subtitle">呢個課表仲未有動作，按下方「＋ 加入動作」即可快速多選加入。</p>
        </div>
      `;
      return;
    }

    const stepVal = state.prefs.weightStep || 2.5;

    listEl.innerHTML = wk.exercises.map((ex, exIdx) => {
      const memoVal = state.memos[ex.exerciseId] || '';
      const exVol = computeExerciseVolume(ex);
      const lastEx = getExerciseLastSession(ex.exerciseId);
      const lastVol = lastEx ? computeExerciseVolume(lastEx) : 0;
      const hasPR = ex.sets.some((s) => s.isPR);

      let volBadge = '';
      if (ex.mode === 'strength' && exVol > 0) {
        if (lastVol > 0) {
          const diff = Math.round(exVol - lastVol);
          const sign = diff >= 0 ? `+${diff}` : String(diff);
          const cls = diff >= 0 ? 'up' : 'down';
          volBadge = `<span class="vol-diff ${cls} tabular">容量 ${Math.round(exVol)}kg (${sign})</span>`;
        } else {
          volBadge = `<span class="vol-diff tabular" style="color: var(--text-2);">容量 ${Math.round(exVol)}kg</span>`;
        }
      }

      const prBadge = hasPR ? '<span class="badge badge-pr">🏆 PR</span>' : '';
      const typeBadge = ex.type === 'compound'
        ? '<span class="badge badge-compound">複合</span>'
        : ex.type === 'cardio'
          ? '<span class="badge badge-cardio">有氧</span>'
          : '<span class="badge badge-isolation">孤立</span>';

      let bodyHtml = '';

      if (ex.mode === 'cardio') {
        const s = ex.sets[0];
        bodyHtml = `
          <div class="cardio-grid">
            <div class="cardio-metric-card">
              <div class="section-subtitle">時間 (分)</div>
              <div class="cardio-metric-val tabular">${s.durationMin}</div>
              <div class="cardio-btn-pair">
                <button class="cardio-step-btn" type="button" data-cardio-adj="${exIdx}" data-field="durationMin" data-delta="-1">−</button>
                <button class="cardio-step-btn" type="button" data-cardio-adj="${exIdx}" data-field="durationMin" data-delta="1">+</button>
              </div>
            </div>
            <div class="cardio-metric-card">
              <div class="section-subtitle">坡度 (%)</div>
              <div class="cardio-metric-val tabular">${formatWeight(s.incline)}</div>
              <div class="cardio-btn-pair">
                <button class="cardio-step-btn" type="button" data-cardio-adj="${exIdx}" data-field="incline" data-delta="-0.5">−</button>
                <button class="cardio-step-btn" type="button" data-cardio-adj="${exIdx}" data-field="incline" data-delta="0.5">+</button>
              </div>
            </div>
            <div class="cardio-metric-card">
              <div class="section-subtitle">速度 (km/h)</div>
              <div class="cardio-metric-val tabular">${formatWeight(s.speed)}</div>
              <div class="cardio-btn-pair">
                <button class="cardio-step-btn" type="button" data-cardio-adj="${exIdx}" data-field="speed" data-delta="-0.2">−</button>
                <button class="cardio-step-btn" type="button" data-cardio-adj="${exIdx}" data-field="speed" data-delta="0.2">+</button>
              </div>
            </div>
          </div>
          <button class="btn ${s.done ? 'btn-primary' : 'btn-secondary'} btn-block" type="button" data-toggle-done="${exIdx}_0">
            ${s.done ? '✓ 已完成有氧' : '標記完成有氧'}
          </button>
        `;
      } else if (ex.mode === 'timed') {
        bodyHtml = ex.sets.map((s, setIdx) => `
          <div class="set-block ${s.done ? 'completed' : ''}">
            <div class="set-row" style="grid-template-columns: 44px 1fr 46px 46px 46px;">
              <span class="set-tag-btn tabular" style="display:inline-flex;align-items:center;justify-content:center;">${setIdx + 1}</span>
              <div style="text-align:center;font-size:17px;font-weight:800;" class="tabular">${s.durationSec} 秒</div>
              <button class="cardio-step-btn" type="button" data-timed-adj="${exIdx}_${setIdx}" data-delta="-5">−</button>
              <button class="cardio-step-btn" type="button" data-timed-adj="${exIdx}_${setIdx}" data-delta="5">+</button>
              <button class="set-check-btn ${s.done ? 'done' : ''}" type="button" data-toggle-done="${exIdx}_${setIdx}" aria-label="完成第 ${setIdx + 1} 組">✓</button>
            </div>
          </div>
        `).join('');
      } else {
        // Strength mode
        const rowsHtml = ex.sets.map((s, setIdx) => {
          const key = `${exIdx}_${setIdx}`;
          const isExpanded = ui.expandedSetKey === key;
          const tagLabel = s.tag || String(setIdx + 1);
          const tagCls = s.tag ? `tag-${s.tag}` : '';
          const prevW = s.prevWeight !== null && s.prevWeight !== undefined ? `上次 ${formatWeight(s.prevWeight)}` : 'kg';
          const prevR = s.prevReps !== null && s.prevReps !== undefined ? `上次 ${s.prevReps}` : '次數';

          const editorHtml = isExpanded ? `
            <div class="set-editor">
              <div class="step-size-row">
                <span class="step-size-label">微調幅度</span>
                <div class="step-size-chips">
                  ${[1.25, 2.5, 5].map((st) => `
                    <button class="step-chip tabular ${stepVal === st ? 'active' : ''}" type="button" data-set-step="${st}">±${st}</button>
                  `).join('')}
                </div>
              </div>
              <div class="stepper-grid">
                <div class="stepper-box">
                  <div class="stepper-box-label">重量 (kg)</div>
                  <div class="stepper-controls">
                    <button class="stepper-big-btn" type="button" data-adj-weight="${key}" data-dir="-1">−</button>
                    <div class="stepper-big-val tabular">${formatWeight(s.weight)}</div>
                    <button class="stepper-big-btn" type="button" data-adj-weight="${key}" data-dir="1">+</button>
                  </div>
                </div>
                <div class="stepper-box">
                  <div class="stepper-box-label">次數 (Reps)</div>
                  <div class="stepper-controls">
                    <button class="stepper-big-btn" type="button" data-adj-reps="${key}" data-dir="-1">−</button>
                    <div class="stepper-big-val tabular">${s.reps}</div>
                    <button class="stepper-big-btn" type="button" data-adj-reps="${key}" data-dir="1">+</button>
                  </div>
                </div>
              </div>
              <div class="editor-meta-row">
                <div class="editor-pill-group">
                  ${[
                    { val: '', label: '常規' },
                    { val: 'W', label: 'W' },
                    { val: 'D', label: 'D' },
                    { val: 'F', label: 'F' }
                  ].map((t) => `
                    <button class="mini-pill ${s.tag === t.val ? 'active' : ''}" type="button" data-set-tag="${key}" data-tag="${t.val}">${t.label}</button>
                  `).join('')}
                </div>
                <div class="editor-pill-group">
                  ${['0', '1', '2', '3+'].map((r) => `
                    <button class="mini-pill tabular ${s.rir === r ? 'active' : ''}" type="button" data-set-rir="${key}" data-rir="${r}">R${r}</button>
                  `).join('')}
                </div>
              </div>
              <div style="display:flex;justify-content:space-between;margin-top:8px;">
                <button class="btn btn-danger btn-sm" type="button" data-del-set="${key}">刪除這組</button>
                <button class="btn btn-secondary btn-sm" type="button" data-close-editor="1">收起</button>
              </div>
            </div>
          ` : '';

          return `
            <div class="set-block ${s.done ? 'completed' : ''} ${isExpanded ? 'expanded' : ''}">
              <div class="set-row">
                <button class="set-tag-btn tabular ${tagCls}" type="button" data-cycle-tag="${key}" title="組別標籤">${tagLabel}</button>
                <button class="set-val-btn tabular" type="button" data-expand-set="${key}">
                  <span class="set-val-main">${formatWeight(s.weight)}</span>
                  <span class="set-val-prev">${prevW}</span>
                </button>
                <button class="set-val-btn tabular" type="button" data-expand-set="${key}">
                  <span class="set-val-main">${s.reps}</span>
                  <span class="set-val-prev">${prevR}</span>
                </button>
                <button class="set-rir-btn tabular" type="button" data-expand-set="${key}">R${s.rir}</button>
                <button class="set-check-btn ${s.done ? 'done' : ''}" type="button" data-toggle-done="${key}" aria-label="完成第 ${setIdx + 1} 組">✓</button>
              </div>
              ${editorHtml}
            </div>
          `;
        }).join('');

        bodyHtml = `
          <div class="sets-head">
            <span>組</span>
            <span>重量 (kg)</span>
            <span>次數</span>
            <span>RIR</span>
            <span>完成</span>
          </div>
          ${rowsHtml}
        `;
      }

      return `
        <article class="exercise-card">
          <div class="ex-card-top">
            <div>
              <h3 class="ex-card-title">${escapeHtml(ex.name)}</h3>
              <div class="ex-card-badges">
                <span class="badge">${escapeHtml(ex.muscle)}</span>
                <span class="badge">${escapeHtml(ex.equipment)}</span>
                ${typeBadge}
                ${prBadge}
                ${volBadge}
              </div>
            </div>
            <button class="btn btn-secondary btn-sm tabular" type="button" data-trigger-rest="${exIdx}" title="開始組間休息">
              ⏱ ${ex.restSec}s
            </button>
          </div>

          <!-- 跨日記憶器械設定備忘 -->
          <div class="memo-bar">
            <span class="memo-icon">⚙</span>
            <input
              class="memo-input"
              type="text"
              data-memo-exid="${escapeHtml(ex.exerciseId)}"
              value="${escapeHtml(memoVal)}"
              placeholder="器械設定備忘（自動跨日記憶，例如椅背 4 格・滑輪高）"
            >
          </div>

          ${bodyHtml}

          <div class="ex-card-footer">
            ${ex.mode !== 'cardio'
              ? `<button class="btn btn-secondary btn-sm" type="button" data-add-set="${exIdx}">＋ 加一組</button>`
              : '<span class="section-subtitle">有氧模式</span>'
            }
            <button class="btn btn-danger btn-sm" type="button" data-remove-ex="${exIdx}">移除動作</button>
          </div>
        </article>
      `;
    }).join('');
  }

  // ==================== Floating Bottom Rest Countdown ====================
  function renderRestBar() {
    const bar = document.getElementById('rest-bar');
    const titleEl = document.getElementById('rest-bar-title');
    const digitsEl = document.getElementById('rest-bar-digits');
    const fillEl = document.getElementById('rest-progress-fill');
    if (!bar) return;

    const rt = ui.restTimer;
    bar.classList.toggle('visible', rt.active);
    if (!rt.active) return;

    if (titleEl) titleEl.textContent = `組間休息・${rt.exerciseName}`;
    if (digitsEl) digitsEl.textContent = formatMMSS(rt.remainingSec);
    if (fillEl) {
      const pct = rt.totalSec > 0 ? Math.max(0, Math.min(100, (rt.remainingSec / rt.totalSec) * 100)) : 0;
      fillEl.style.width = `${pct}%`;
    }
  }

  function stopRestTimer() {
    clearInterval(ui.restTimer.intervalId);
    ui.restTimer.intervalId = null;
    ui.restTimer.active = false;
    renderRestBar();
  }

  function startRestTimer(exerciseId, exerciseName, seconds) {
    unlockAudio();
    clearInterval(ui.restTimer.intervalId);
    const dur = Math.max(15, Number(seconds) || 90);
    ui.restTimer.active = true;
    ui.restTimer.exerciseId = exerciseId;
    ui.restTimer.exerciseName = exerciseName;
    ui.restTimer.totalSec = dur;
    ui.restTimer.remainingSec = dur;
    ui.restTimer.endAt = Date.now() + dur * 1000;
    renderRestBar();

    ui.restTimer.intervalId = setInterval(() => {
      const rem = (ui.restTimer.endAt - Date.now()) / 1000;
      if (rem <= 0) {
        stopRestTimer();
        playAlert('rest_done');
        showToast('休息結束，準備下一組！');
      } else {
        ui.restTimer.remainingSec = rem;
        renderRestBar();
      }
    }, 200);
  }

  function adjustRestTimer(deltaSec) {
    const rt = ui.restTimer;
    if (!rt.active) return;
    const newRem = Math.max(5, rt.remainingSec + deltaSec);
    const newTotal = Math.max(15, rt.totalSec + deltaSec);
    rt.remainingSec = newRem;
    rt.totalSec = Math.max(newTotal, newRem);
    rt.endAt = Date.now() + newRem * 1000;

    // Remember adjusted duration for this exercise
    if (rt.exerciseId) {
      state.exerciseRest[rt.exerciseId] = Math.round(rt.totalSec);
      if (state.activeWorkout) {
        for (const ex of state.activeWorkout.exercises) {
          if (ex.exerciseId === rt.exerciseId) {
            ex.restSec = state.exerciseRest[rt.exerciseId];
          }
        }
      }
      saveState();
      renderWorkoutView();
    }
    renderRestBar();
  }

  // ==================== Top 3-in-1 Independent Timer ====================
  function updateIndTimerUI() {
    const t = ui.indTimer;
    const drawer = document.getElementById('timer-drawer');
    const toggleBtn = document.getElementById('timer-drawer-toggle');
    const headerLabel = document.getElementById('timer-header-label');
    const box = document.getElementById('timer-display-box');
    const badge = document.getElementById('hiit-status-badge');
    const digits = document.getElementById('timer-big-digits');
    const meta = document.getElementById('timer-sub-meta');
    const cdPresets = document.getElementById('countdown-presets');
    const hiitCfg = document.getElementById('hiit-config-grid');
    const lapList = document.getElementById('lap-list');
    const priBtn = document.getElementById('timer-primary-btn');
    const secBtn = document.getElementById('timer-secondary-btn');

    if (drawer) drawer.classList.toggle('open', t.open);

    document.querySelectorAll('[data-timer-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.timerMode === t.mode);
    });

    box.classList.remove('hiit-sprint', 'hiit-rest');
    badge.classList.add('hidden');
    cdPresets.classList.toggle('hidden', t.mode !== 'countdown');
    hiitCfg.classList.toggle('hidden', t.mode !== 'hiit');
    lapList.classList.toggle('hidden', t.mode !== 'stopwatch' || t.swLaps.length === 0);

    let runningNow = false;
    let headerText = '計時';
    let orangePill = false;

    if (t.mode === 'stopwatch') {
      const elapsed = t.swRunning ? t.swElapsedMs + (Date.now() - t.swStartAt) : t.swElapsedMs;
      digits.textContent = formatStopwatch(elapsed);
      meta.textContent = t.swLaps.length > 0 ? `已記錄 ${t.swLaps.length} 圈` : '精準碼錶・支援計圈 (Lap)';
      priBtn.textContent = t.swRunning ? '暫停' : '開始';
      priBtn.className = t.swRunning ? 'btn btn-orange' : 'btn btn-primary';
      secBtn.textContent = t.swRunning ? '計圈 (Lap)' : '重設';
      runningNow = t.swRunning;
      if (runningNow) headerText = formatMMSS(elapsed / 1000);

      lapList.innerHTML = t.swLaps.map((lap, i) => `
        <div class="lap-item tabular">
          <span>第 ${t.swLaps.length - i} 圈</span>
          <span>+${formatStopwatch(lap.split)} / ${formatStopwatch(lap.total)}</span>
        </div>
      `).join('');
    } else if (t.mode === 'countdown') {
      const remMs = t.cdRunning ? Math.max(0, t.cdEndAt - Date.now()) : t.cdRemainingMs;
      digits.textContent = formatMMSS(remMs / 1000);
      meta.textContent = `倒數目標：${formatMMSS(t.cdPresetSec)}・完成時柔和提示音＋閃光`;
      priBtn.textContent = t.cdRunning ? '暫停' : '開始倒數';
      priBtn.className = t.cdRunning ? 'btn btn-orange' : 'btn btn-primary';
      secBtn.textContent = '重設';
      runningNow = t.cdRunning;
      if (runningNow) headerText = formatMMSS(remMs / 1000);

      document.querySelectorAll('[data-cd-sec]').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.cdSec) === t.cdPresetSec);
      });
    } else if (t.mode === 'hiit') {
      badge.classList.remove('hidden');
      const remMs = t.hiitRunning ? Math.max(0, t.hiitEndAt - Date.now()) : t.hiitRemainingMs;
      digits.textContent = formatMMSS(remMs / 1000);
      document.getElementById('hiit-sprint-val').textContent = `${t.hiitSprintSec}s`;
      document.getElementById('hiit-rest-val').textContent = `${t.hiitRestSec}s`;
      document.getElementById('hiit-rounds-val').textContent = String(t.hiitRounds);

      if (t.hiitPhase === 'sprint') {
        box.classList.add('hiit-sprint');
        badge.textContent = `衝刺・第 ${t.hiitCurrentRound} / ${t.hiitRounds} 回合`;
        meta.textContent = '全力衝刺！（綠色狀態）';
      } else if (t.hiitPhase === 'rest') {
        box.classList.add('hiit-rest');
        badge.textContent = `休息・第 ${t.hiitCurrentRound} / ${t.hiitRounds} 回合`;
        meta.textContent = '調整呼吸！（橙色狀態）';
        orangePill = true;
      } else if (t.hiitPhase === 'done') {
        badge.textContent = 'HIIT 完成！';
        meta.textContent = `已完成全部 ${t.hiitRounds} 回合間歇訓練`;
      } else {
        badge.textContent = `準備・共 ${t.hiitRounds} 回合`;
        meta.textContent = `衝刺 ${t.hiitSprintSec}s（綠）／ 休息 ${t.hiitRestSec}s（橙）`;
      }

      priBtn.textContent = t.hiitRunning ? '暫停' : (t.hiitPhase === 'idle' || t.hiitPhase === 'done' ? '開始 HIIT' : '繼續');
      priBtn.className = t.hiitRunning ? 'btn btn-orange' : 'btn btn-primary';
      secBtn.textContent = '重設';
      runningNow = t.hiitRunning;
      if (runningNow) headerText = formatMMSS(remMs / 1000);
    }

    if (headerLabel) headerLabel.textContent = headerText;
    if (toggleBtn) {
      toggleBtn.classList.toggle('active', runningNow && !orangePill);
      toggleBtn.classList.toggle('orange-active', runningNow && orangePill);
    }
  }

  function ensureIndTimerLoop() {
    if (ui.indTimer.tickId) return;
    ui.indTimer.tickId = setInterval(() => {
      const t = ui.indTimer;
      const now = Date.now();
      let anyRunning = false;

      if (t.swRunning) anyRunning = true;

      if (t.cdRunning) {
        anyRunning = true;
        const rem = t.cdEndAt - now;
        if (rem <= 0) {
          t.cdRunning = false;
          t.cdRemainingMs = t.cdPresetSec * 1000;
          playAlert('rest_done');
          showToast('倒數計時完成！');
        }
      }

      if (t.hiitRunning) {
        anyRunning = true;
        const rem = t.hiitEndAt - now;
        if (rem <= 0) {
          if (t.hiitPhase === 'sprint') {
            if (t.hiitCurrentRound >= t.hiitRounds) {
              t.hiitRunning = false;
              t.hiitPhase = 'done';
              t.hiitRemainingMs = 0;
              playAlert('rest_done');
              showToast('HIIT 全部回合完成！');
            } else {
              t.hiitPhase = 'rest';
              t.hiitRemainingMs = t.hiitRestSec * 1000;
              t.hiitEndAt = now + t.hiitRemainingMs;
              playAlert('hiit_rest');
            }
          } else if (t.hiitPhase === 'rest') {
            t.hiitCurrentRound += 1;
            t.hiitPhase = 'sprint';
            t.hiitRemainingMs = t.hiitSprintSec * 1000;
            t.hiitEndAt = now + t.hiitRemainingMs;
            playAlert('hiit_sprint');
          }
        }
      }

      updateIndTimerUI();

      if (!anyRunning) {
        clearInterval(t.tickId);
        t.tickId = null;
      }
    }, 100);
  }

  // ==================== Bottom Sheet Exercise Picker ====================
  function openExercisePicker() {
    ui.pickerSelected.clear();
    document.getElementById('custom-ex-form').classList.add('hidden');
    renderPickerCategories();
    renderPickerList();
    updatePickerConfirmBtn();
    document.getElementById('picker-backdrop').classList.add('open');
    document.getElementById('exercise-sheet').classList.add('open');
  }

  function closeExercisePicker() {
    document.getElementById('picker-backdrop').classList.remove('open');
    document.getElementById('exercise-sheet').classList.remove('open');
  }

  function renderPickerCategories() {
    const el = document.getElementById('picker-cat-scroll');
    const cats = window.GYMLOG_CATEGORIES || ['常用/最近', '胸', '背', '腿', '臀', '肩', '手臂', '核心', '有氧'];
    el.innerHTML = cats.map((c) => `
      <button class="cat-tab ${ui.pickerCategory === c ? 'active' : ''}" type="button" data-picker-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>
    `).join('');
  }

  function getFilteredPickerExercises() {
    const all = getAllExercises();
    if (ui.pickerCategory === '常用/最近') {
      const used = all
        .filter((e) => state.usageStats[e.id])
        .sort((a, b) => (state.usageStats[b.id].lastUsed || 0) - (state.usageStats[a.id].lastUsed || 0));
      if (used.length >= 8) return used;
      const popularIds = [
        'chest_bb_bench', 'chest_incline_db', 'back_lat_pulldown', 'back_seated_cable_row',
        'legs_bb_squat', 'glutes_hip_thrust', 'glutes_rdl_bb', 'shoulder_db_press',
        'shoulder_db_lat_raise', 'arm_tricep_pushdown', 'arm_ez_curl', 'cardio_incline_walk'
      ];
      const usedSet = new Set(used.map((e) => e.id));
      const extras = popularIds
        .map((id) => getExerciseById(id))
        .filter((e) => e && !usedSet.has(e.id));
      return [...used, ...extras];
    }
    return all.filter((e) => e.muscle === ui.pickerCategory);
  }

  function renderPickerList() {
    const listEl = document.getElementById('picker-list');
    const items = getFilteredPickerExercises();
    listEl.innerHTML = items.map((ex) => {
      const isSelected = ui.pickerSelected.has(ex.id);
      const typeLabel = ex.type === 'compound' ? '複合' : ex.type === 'cardio' ? '有氧' : '孤立';
      const typeCls = ex.type === 'compound' ? 'badge-compound' : ex.type === 'cardio' ? 'badge-cardio' : 'badge-isolation';
      return `
        <button class="picker-item ${isSelected ? 'selected' : ''}" type="button" data-pick-ex="${escapeHtml(ex.id)}">
          <div style="min-width: 0; flex: 1;">
            <div style="font-size: 15px; font-weight: 700; margin-bottom: 4px;">${escapeHtml(ex.name)}</div>
            <div style="display: flex; gap: 6px; flex-wrap: wrap;">
              <span class="badge">${escapeHtml(ex.muscle)}</span>
              <span class="badge">${escapeHtml(ex.equipment)}</span>
              <span class="badge ${typeCls}">${typeLabel}</span>
            </div>
          </div>
          <span class="picker-check">${isSelected ? '✓' : ''}</span>
        </button>
      `;
    }).join('');
  }

  function updatePickerConfirmBtn() {
    const btn = document.getElementById('confirm-picker-btn');
    const n = ui.pickerSelected.size;
    btn.textContent = `加入已選動作 (${n})`;
    btn.disabled = n === 0;
  }

  function commitPickedExercises() {
    if (ui.pickerSelected.size === 0) return;
    if (!state.activeWorkout) {
      state.activeWorkout = {
        id: `wk_${Date.now()}`,
        title: '自由訓練',
        startedAt: Date.now(),
        exercises: []
      };
      startSessionClock();
    }

    let added = 0;
    for (const id of ui.pickerSelected) {
      const ex = getExerciseById(id);
      if (!ex) continue;
      recordExerciseUsage(id);
      state.activeWorkout.exercises.push(createWorkoutExerciseEntry(ex));
      added++;
    }

    saveState();
    closeExercisePicker();
    switchView('workout');
    renderWorkoutView();
    showToast(`已加入 ${added} 個動作`);
  }

  // ==================== History View ====================
  function renderHistoryView() {
    const listEl = document.getElementById('history-list');
    const subEl = document.getElementById('history-summary-sub');
    if (!listEl) return;

    if (subEl) {
      const totalWorkouts = state.history.length;
      const totalVol = state.history.reduce((s, w) => s + (w.totalVolume || 0), 0);
      subEl.textContent = totalWorkouts > 0
        ? `累積 ${totalWorkouts} 次訓練・總容量 ${Math.round(totalVol).toLocaleString()} kg`
        : '所有紀錄純離線儲存於本機';
    }

    if (state.history.length === 0) {
      listEl.innerHTML = '<p class="section-subtitle" style="padding: 12px 0;">未有已完成嘅訓練紀錄。完成今日課表後會自動收錄喺呢度。</p>';
      return;
    }

    listEl.innerHTML = state.history.map((w) => {
      const durMin = Math.max(1, Math.round((w.durationMs || 0) / 60000));
      const exLines = (w.exercises || []).map((ex) => {
        const doneSets = (ex.sets || []).filter((s) => s.done);
        let detail = `${doneSets.length} 組`;
        if (ex.mode === 'strength' && doneSets.length > 0) {
          const top = doneSets.reduce((best, s) => (Number(s.weight) > Number(best.weight) ? s : best), doneSets[0]);
          detail = `${doneSets.length} 組・最高 ${formatWeight(top.weight)}kg × ${top.reps}`;
        } else if (ex.mode === 'cardio' && ex.sets[0]) {
          detail = `${ex.sets[0].durationMin} 分鐘・${ex.sets[0].incline}%`;
        }
        return `
          <div class="history-ex-line">
            <span>${escapeHtml(ex.name)}</span>
            <span class="tabular" style="color: var(--text-2);">${escapeHtml(detail)}</span>
          </div>
        `;
      }).join('');

      return `
        <div class="history-card">
          <div class="card-header" style="margin-bottom: 4px;">
            <div style="font-size: 16px; font-weight: 700;">${escapeHtml(w.title || '訓練紀錄')}</div>
            <span class="badge tabular">${formatDateHK(w.finishedAt || w.startedAt)}</span>
          </div>
          <div class="history-meta-row tabular">
            <span>⏱ ${durMin} 分鐘</span>
            <span>🔥 ${Math.round(w.totalVolume || 0).toLocaleString()} kg</span>
            <span>✓ ${w.completedSets || 0} 組</span>
            ${w.prCount > 0 ? `<span class="badge badge-pr">🏆 ${w.prCount} PR</span>` : ''}
          </div>
          <div>${exLines}</div>
        </div>
      `;
    }).join('');
  }

  // ==================== 20kg Barbell Plate Calculator ====================
  const AVAILABLE_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];

  function renderPlateCalculator() {
    const barWeight = Number(state.prefs.barWeight) || 20;
    const target = Math.max(barWeight, Number(state.prefs.plateTarget) || 100);
    state.prefs.plateTarget = target;

    const perSideRaw = (target - barWeight) / 2;
    let rem = Math.round(perSideRaw * 100) / 100;
    const plates = [];

    for (const p of AVAILABLE_PLATES) {
      while (rem + 0.001 >= p) {
        plates.push(p);
        rem = Math.round((rem - p) * 100) / 100;
      }
    }

    const actualLoaded = barWeight + plates.reduce((s, p) => s + p * 2, 0);
    const valEl = document.getElementById('plate-target-val');
    const noteEl = document.getElementById('plate-actual-note');
    const visualEl = document.getElementById('barbell-visual');
    const summaryEl = document.getElementById('plate-summary-list');
    const barSelect = document.getElementById('bar-weight-select');

    if (barSelect) barSelect.value = String(barWeight);
    if (valEl) valEl.textContent = `${formatWeight(target)} kg`;
    if (noteEl) {
      noteEl.textContent = Math.abs(actualLoaded - target) > 0.01
        ? `最接近可配 ${formatWeight(actualLoaded)} kg（單邊 ${formatWeight((actualLoaded - barWeight) / 2)} kg）`
        : `單邊需掛 ${formatWeight((actualLoaded - barWeight) / 2)} kg`;
    }

    if (visualEl) {
      const discsHtml = plates.map((p) => {
        const cls = `plate-${String(p).replace('.', '_')}`;
        return `<span class="plate-disc ${cls}">${p}</span>`;
      }).join('');
      visualEl.innerHTML = `
        <div class="bar-shaft"></div>
        <div class="bar-collar"></div>
        <div class="bar-sleeve">${discsHtml}</div>
      `;
    }

    if (summaryEl) {
      if (plates.length === 0) {
        summaryEl.innerHTML = `<span class="plate-pill">空桿 (${barWeight} kg)</span>`;
      } else {
        const counts = new Map();
        for (const p of plates) counts.set(p, (counts.get(p) || 0) + 1);
        summaryEl.innerHTML = Array.from(counts.entries()).map(([p, c]) => `
          <span class="plate-pill tabular">單邊 ${p} kg × ${c}</span>
        `).join('');
      }
    }
  }

  // ==================== JSON Backup & Restore ====================
  function buildBackupPayload() {
    return JSON.stringify({
      app: 'GymLog',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: state
    }, null, 2);
  }

  function downloadBackupBlob(jsonStr, filename) {
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleBackupShare() {
    const jsonStr = buildBackupPayload();
    const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const filename = `gymlog-backup-${dateStamp}.json`;

    try {
      const file = new File([jsonStr], filename, { type: 'application/json' });
      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: 'GymLog 備份檔',
          text: 'GymLog 離線訓練資料備份',
          files: [file]
        });
        showToast('已開啟系統分享儲存備份');
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }

    downloadBackupBlob(jsonStr, filename);
    showToast(`已下載備份檔 ${filename}`);
  }

  async function handleBackupCopy() {
    const jsonStr = buildBackupPayload();
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(jsonStr);
        showToast('已複製 JSON 備份到剪貼簿');
        return;
      }
    } catch (_err) {
      // Fallback below
    }
    const ta = document.createElement('textarea');
    ta.value = jsonStr;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast('已複製 JSON 備份');
  }

  function handleRestoreFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        const payload = parsed.data ? parsed.data : parsed;
        if (!payload || typeof payload !== 'object' || !Array.isArray(payload.history)) {
          showToast('備份檔格式不正確');
          return;
        }
        const def = createDefaultState();
        Object.assign(state, def, payload, {
          prefs: { ...def.prefs, ...(payload.prefs || {}) }
        });
        saveState();
        renderRecoveryBanner();
        renderTemplates();
        renderWorkoutView();
        renderHistoryView();
        renderPlateCalculator();
        updateWakeLockUI();
        startSessionClock();
        showToast(`還原成功（${state.history.length} 筆訓練紀錄）`);
      } catch (_err) {
        showToast('解析 JSON 失敗，請確認檔案');
      }
    };
    reader.readAsText(file);
  }

  // ==================== Navigation ====================
  function switchView(viewName) {
    ui.activeView = viewName;
    document.querySelectorAll('.view-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `view-${viewName}`);
    });
    document.querySelectorAll('.nav-tab').forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.view === viewName);
    });
    if (viewName === 'planner') {
      renderRecoveryBanner();
      renderTemplates();
    } else if (viewName === 'workout') {
      renderWorkoutView();
    } else if (viewName === 'history') {
      renderHistoryView();
    } else if (viewName === 'tools') {
      renderPlateCalculator();
      updateWakeLockUI();
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // ==================== Event Bindings ====================
  function bindEvents() {
    // Bottom navigation
    document.querySelectorAll('.nav-tab').forEach((tab) => {
      tab.addEventListener('click', () => switchView(tab.dataset.view));
    });

    // Wake Lock header & tools buttons
    document.getElementById('wakelock-header-btn').addEventListener('click', toggleWakeLock);
    document.getElementById('wakelock-tools-switch').addEventListener('click', toggleWakeLock);
    document.getElementById('test-alert-btn').addEventListener('click', () => {
      playAlert('rest_done');
      showToast('提示音＋邊緣閃光已觸發');
    });

    // Top 3-in-1 Timer Drawer
    document.getElementById('timer-drawer-toggle').addEventListener('click', () => {
      unlockAudio();
      ui.indTimer.open = !ui.indTimer.open;
      updateIndTimerUI();
    });

    document.querySelectorAll('[data-timer-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.indTimer.mode = btn.dataset.timerMode;
        updateIndTimerUI();
      });
    });

    document.querySelectorAll('[data-cd-sec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sec = Number(btn.dataset.cdSec);
        ui.indTimer.cdPresetSec = sec;
        ui.indTimer.cdRunning = false;
        ui.indTimer.cdRemainingMs = sec * 1000;
        updateIndTimerUI();
      });
    });

    document.querySelectorAll('[data-hiit-adj]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const field = btn.dataset.hiitAdj;
        const delta = Number(btn.dataset.delta);
        const t = ui.indTimer;
        if (field === 'sprint') {
          t.hiitSprintSec = Math.max(5, Math.min(180, t.hiitSprintSec + delta));
          if (!t.hiitRunning) t.hiitRemainingMs = t.hiitSprintSec * 1000;
        } else if (field === 'rest') {
          t.hiitRestSec = Math.max(5, Math.min(180, t.hiitRestSec + delta));
        } else if (field === 'rounds') {
          t.hiitRounds = Math.max(1, Math.min(30, t.hiitRounds + delta));
        }
        updateIndTimerUI();
      });
    });

    document.getElementById('timer-primary-btn').addEventListener('click', () => {
      unlockAudio();
      const t = ui.indTimer;
      const now = Date.now();

      if (t.mode === 'stopwatch') {
        if (t.swRunning) {
          t.swElapsedMs += now - t.swStartAt;
          t.swRunning = false;
        } else {
          t.swStartAt = now;
          t.swRunning = true;
          ensureIndTimerLoop();
        }
      } else if (t.mode === 'countdown') {
        if (t.cdRunning) {
          t.cdRemainingMs = Math.max(0, t.cdEndAt - now);
          t.cdRunning = false;
        } else {
          if (t.cdRemainingMs <= 0) t.cdRemainingMs = t.cdPresetSec * 1000;
          t.cdEndAt = now + t.cdRemainingMs;
          t.cdRunning = true;
          ensureIndTimerLoop();
        }
      } else if (t.mode === 'hiit') {
        if (t.hiitRunning) {
          t.hiitRemainingMs = Math.max(0, t.hiitEndAt - now);
          t.hiitRunning = false;
        } else {
          if (t.hiitPhase === 'idle' || t.hiitPhase === 'done') {
            t.hiitPhase = 'sprint';
            t.hiitCurrentRound = 1;
            t.hiitRemainingMs = t.hiitSprintSec * 1000;
            playAlert('hiit_sprint');
          }
          t.hiitEndAt = now + t.hiitRemainingMs;
          t.hiitRunning = true;
          ensureIndTimerLoop();
        }
      }
      updateIndTimerUI();
    });

    document.getElementById('timer-secondary-btn').addEventListener('click', () => {
      const t = ui.indTimer;
      const now = Date.now();

      if (t.mode === 'stopwatch') {
        if (t.swRunning) {
          const total = t.swElapsedMs + (now - t.swStartAt);
          const prevTotal = t.swLaps.length > 0 ? t.swLaps[0].total : 0;
          t.swLaps.unshift({ total, split: total - prevTotal });
        } else {
          t.swElapsedMs = 0;
          t.swLaps = [];
        }
      } else if (t.mode === 'countdown') {
        t.cdRunning = false;
        t.cdRemainingMs = t.cdPresetSec * 1000;
      } else if (t.mode === 'hiit') {
        t.hiitRunning = false;
        t.hiitPhase = 'idle';
        t.hiitCurrentRound = 1;
        t.hiitRemainingMs = t.hiitSprintSec * 1000;
      }
      updateIndTimerUI();
    });

    // Rest Countdown Controls
    document.getElementById('rest-minus-btn').addEventListener('click', () => adjustRestTimer(-15));
    document.getElementById('rest-plus-btn').addEventListener('click', () => adjustRestTimer(15));
    document.getElementById('rest-skip-btn').addEventListener('click', stopRestTimer);

    // Planner Controls
    document.getElementById('recommendation-banner').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-rec-split]');
      if (!btn) return;
      ui.planner.split = btn.dataset.recSplit;
      document.querySelectorAll('#split-pills [data-split]').forEach((p) => {
        p.classList.toggle('active', p.dataset.split === ui.planner.split);
      });
      document.getElementById('custom-muscles-wrap').classList.add('hidden');
      generateSmartPlan();
      showToast(`已套用今日推薦：${SPLIT_LABELS[ui.planner.split]}`);
    });

    document.getElementById('split-pills').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-split]');
      if (!btn) return;
      ui.planner.split = btn.dataset.split;
      document.querySelectorAll('#split-pills [data-split]').forEach((p) => {
        p.classList.toggle('active', p === btn);
      });
      document.getElementById('custom-muscles-wrap').classList.toggle('hidden', ui.planner.split !== 'custom');
      generateSmartPlan();
    });

    document.getElementById('custom-muscles-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cmuscle]');
      if (!btn) return;
      const m = btn.dataset.cmuscle;
      const list = ui.planner.customMuscles;
      const idx = list.indexOf(m);
      if (idx >= 0) {
        if (list.length > 1) list.splice(idx, 1);
      } else {
        if (list.length >= 2) list.shift();
        list.push(m);
      }
      document.querySelectorAll('#custom-muscles-grid [data-cmuscle]').forEach((p) => {
        p.classList.toggle('active', list.includes(p.dataset.cmuscle));
      });
      generateSmartPlan();
    });

    document.getElementById('duration-pills').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-duration]');
      if (!btn) return;
      ui.planner.duration = Number(btn.dataset.duration);
      document.querySelectorAll('#duration-pills [data-duration]').forEach((p) => {
        p.classList.toggle('active', p === btn);
      });
      generateSmartPlan();
    });

    document.getElementById('toggle-finisher-core').addEventListener('click', (e) => {
      ui.planner.finisherCore = !ui.planner.finisherCore;
      const sw = e.currentTarget;
      sw.classList.toggle('on', ui.planner.finisherCore);
      sw.setAttribute('aria-checked', String(ui.planner.finisherCore));
      generateSmartPlan();
    });

    document.getElementById('toggle-finisher-cardio').addEventListener('click', (e) => {
      ui.planner.finisherCardio = !ui.planner.finisherCardio;
      const sw = e.currentTarget;
      sw.classList.toggle('on', ui.planner.finisherCardio);
      sw.setAttribute('aria-checked', String(ui.planner.finisherCardio));
      generateSmartPlan();
    });

    document.getElementById('generate-plan-btn').addEventListener('click', () => {
      generateSmartPlan();
      showToast('已重新生成課表');
    });

    document.getElementById('plan-preview-list').addEventListener('click', (e) => {
      const swapBtn = e.target.closest('[data-swap-idx]');
      if (swapBtn) {
        swapPlanItem(Number(swapBtn.dataset.swapIdx));
      }
    });

    document.getElementById('start-plan-btn').addEventListener('click', () => {
      if (ui.planner.preview.length === 0) generateSmartPlan();
      startWorkoutFromPlanItems(ui.planner.preview, getCurrentPlanTitle());
    });

    document.getElementById('save-template-btn').addEventListener('click', () => {
      if (ui.planner.preview.length === 0) return;
      const baseName = getCurrentPlanTitle();
      const tpl = {
        id: `tpl_${Date.now()}`,
        name: baseName,
        items: ui.planner.preview.map((x) => ({ ...x }))
      };
      state.templates.unshift(tpl);
      saveState();
      renderTemplates();
      showToast(`已儲存模板：${baseName}`);
    });

    document.getElementById('templates-list').addEventListener('click', (e) => {
      const loadBtn = e.target.closest('[data-load-tpl]');
      if (loadBtn) {
        const tpl = state.templates[Number(loadBtn.dataset.loadTpl)];
        if (tpl) startWorkoutFromPlanItems(tpl.items, tpl.name);
        return;
      }
      const delBtn = e.target.closest('[data-del-tpl]');
      if (delBtn) {
        state.templates.splice(Number(delBtn.dataset.delTpl), 1);
        saveState();
        renderTemplates();
        showToast('已刪除模板');
      }
    });

    // Workout View Event Delegation
    document.getElementById('workout-list').addEventListener('click', (e) => {
      const gotoPlanner = e.target.closest('#goto-planner-btn');
      if (gotoPlanner) {
        switchView('planner');
        return;
      }

      const wk = state.activeWorkout;
      if (!wk) return;

      const expandBtn = e.target.closest('[data-expand-set]');
      if (expandBtn) {
        const key = expandBtn.dataset.expandSet;
        ui.expandedSetKey = ui.expandedSetKey === key ? null : key;
        renderWorkoutView();
        return;
      }

      if (e.target.closest('[data-close-editor]')) {
        ui.expandedSetKey = null;
        renderWorkoutView();
        return;
      }

      const stepChip = e.target.closest('[data-set-step]');
      if (stepChip) {
        state.prefs.weightStep = Number(stepChip.dataset.setStep);
        saveState();
        renderWorkoutView();
        return;
      }

      const adjW = e.target.closest('[data-adj-weight]');
      if (adjW) {
        const [exIdx, setIdx] = adjW.dataset.adjWeight.split('_').map(Number);
        const dir = Number(adjW.dataset.dir);
        const step = state.prefs.weightStep || 2.5;
        const setObj = wk.exercises[exIdx].sets[setIdx];
        setObj.weight = Math.max(0, Math.round((Number(setObj.weight) + dir * step) * 100) / 100);
        if (setObj.done) evaluatePRForSet(wk.exercises[exIdx], setObj);
        saveState();
        renderWorkoutView();
        return;
      }

      const adjR = e.target.closest('[data-adj-reps]');
      if (adjR) {
        const [exIdx, setIdx] = adjR.dataset.adjReps.split('_').map(Number);
        const dir = Number(adjR.dataset.dir);
        const setObj = wk.exercises[exIdx].sets[setIdx];
        setObj.reps = Math.max(1, Number(setObj.reps) + dir);
        if (setObj.done) evaluatePRForSet(wk.exercises[exIdx], setObj);
        saveState();
        renderWorkoutView();
        return;
      }

      const cycleTag = e.target.closest('[data-cycle-tag]');
      if (cycleTag) {
        const [exIdx, setIdx] = cycleTag.dataset.cycleTag.split('_').map(Number);
        const order = ['', 'W', 'D', 'F'];
        const setObj = wk.exercises[exIdx].sets[setIdx];
        const nextIdx = (order.indexOf(setObj.tag) + 1) % order.length;
        setObj.tag = order[nextIdx];
        evaluatePRForSet(wk.exercises[exIdx], setObj);
        saveState();
        renderWorkoutView();
        return;
      }

      const setTagBtn = e.target.closest('[data-set-tag]');
      if (setTagBtn) {
        const [exIdx, setIdx] = setTagBtn.dataset.setTag.split('_').map(Number);
        const setObj = wk.exercises[exIdx].sets[setIdx];
        setObj.tag = setTagBtn.dataset.tag;
        evaluatePRForSet(wk.exercises[exIdx], setObj);
        saveState();
        renderWorkoutView();
        return;
      }

      const setRirBtn = e.target.closest('[data-set-rir]');
      if (setRirBtn) {
        const [exIdx, setIdx] = setRirBtn.dataset.setRir.split('_').map(Number);
        wk.exercises[exIdx].sets[setIdx].rir = setRirBtn.dataset.rir;
        saveState();
        renderWorkoutView();
        return;
      }

      const delSetBtn = e.target.closest('[data-del-set]');
      if (delSetBtn) {
        const [exIdx, setIdx] = delSetBtn.dataset.delSet.split('_').map(Number);
        if (wk.exercises[exIdx].sets.length > 1) {
          wk.exercises[exIdx].sets.splice(setIdx, 1);
          ui.expandedSetKey = null;
          saveState();
          renderWorkoutView();
        } else {
          showToast('至少保留 1 組');
        }
        return;
      }

      const cardioAdj = e.target.closest('[data-cardio-adj]');
      if (cardioAdj) {
        const exIdx = Number(cardioAdj.dataset.cardioAdj);
        const field = cardioAdj.dataset.field;
        const delta = Number(cardioAdj.dataset.delta);
        const s = wk.exercises[exIdx].sets[0];
        s[field] = Math.max(0, Math.round((Number(s[field]) + delta) * 10) / 10);
        saveState();
        renderWorkoutView();
        return;
      }

      const timedAdj = e.target.closest('[data-timed-adj]');
      if (timedAdj) {
        const [exIdx, setIdx] = timedAdj.dataset.timedAdj.split('_').map(Number);
        const delta = Number(timedAdj.dataset.delta);
        const s = wk.exercises[exIdx].sets[setIdx];
        s.durationSec = Math.max(5, Number(s.durationSec) + delta);
        saveState();
        renderWorkoutView();
        return;
      }

      const toggleDone = e.target.closest('[data-toggle-done]');
      if (toggleDone) {
        const [exIdx, setIdx] = toggleDone.dataset.toggleDone.split('_').map(Number);
        const ex = wk.exercises[exIdx];
        const setObj = ex.sets[setIdx];
        setObj.done = !setObj.done;

        if (setObj.done) {
          const isNewPR = evaluatePRForSet(ex, setObj);
          if (isNewPR) {
            playAlert('pr');
            showToast(`🏆 新紀錄 PR！${ex.name} ${formatWeight(setObj.weight)}kg × ${setObj.reps}`);
          }
          // Auto-trigger floating bottom rest countdown
          startRestTimer(ex.exerciseId, ex.name, ex.restSec);
        } else {
          setObj.isPR = false;
        }
        saveState();
        renderWorkoutView();
        return;
      }

      const triggerRest = e.target.closest('[data-trigger-rest]');
      if (triggerRest) {
        const ex = wk.exercises[Number(triggerRest.dataset.triggerRest)];
        if (ex) startRestTimer(ex.exerciseId, ex.name, ex.restSec);
        return;
      }

      const addSet = e.target.closest('[data-add-set]');
      if (addSet) {
        const ex = wk.exercises[Number(addSet.dataset.addSet)];
        const last = ex.sets[ex.sets.length - 1];
        if (ex.mode === 'timed') {
          ex.sets.push({ durationSec: last ? last.durationSec : 60, done: false });
        } else {
          ex.sets.push({
            weight: last ? last.weight : 20,
            reps: last ? last.reps : 10,
            prevWeight: last ? last.prevWeight : null,
            prevReps: last ? last.prevReps : null,
            tag: '',
            rir: last ? last.rir : '2',
            done: false,
            isPR: false
          });
        }
        saveState();
        renderWorkoutView();
        return;
      }

      const removeEx = e.target.closest('[data-remove-ex]');
      if (removeEx) {
        wk.exercises.splice(Number(removeEx.dataset.removeEx), 1);
        ui.expandedSetKey = null;
        saveState();
        renderWorkoutView();
        showToast('已移除動作');
      }
    });

    // Cross-day equipment memo input auto-save
    document.getElementById('workout-list').addEventListener('input', (e) => {
      const input = e.target.closest('[data-memo-exid]');
      if (!input) return;
      state.memos[input.dataset.memoExid] = input.value;
      saveState();
    });

    // Workout bottom buttons (Add Exercise / Finish Workout)
    document.getElementById('workout-bottom-controls').addEventListener('click', (e) => {
      if (e.target.closest('#open-picker-btn')) {
        openExercisePicker();
      } else if (e.target.closest('#finish-workout-btn')) {
        openSummaryModal();
      }
    });

    // Bottom Sheet Exercise Picker Events
    document.getElementById('picker-backdrop').addEventListener('click', closeExercisePicker);
    document.getElementById('close-picker-btn').addEventListener('click', closeExercisePicker);
    document.getElementById('confirm-picker-btn').addEventListener('click', commitPickedExercises);

    document.getElementById('picker-cat-scroll').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-picker-cat]');
      if (!btn) return;
      ui.pickerCategory = btn.dataset.pickerCat;
      renderPickerCategories();
      renderPickerList();
    });

    document.getElementById('picker-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-ex]');
      if (!btn) return;
      const id = btn.dataset.pickEx;
      if (ui.pickerSelected.has(id)) {
        ui.pickerSelected.delete(id);
      } else {
        ui.pickerSelected.add(id);
      }
      renderPickerList();
      updatePickerConfirmBtn();
    });

    document.getElementById('toggle-custom-ex-btn').addEventListener('click', () => {
      document.getElementById('custom-ex-form').classList.toggle('hidden');
    });

    document.getElementById('cancel-custom-ex-btn').addEventListener('click', () => {
      document.getElementById('custom-ex-form').classList.add('hidden');
    });

    document.getElementById('save-custom-ex-btn').addEventListener('click', () => {
      const nameInput = document.getElementById('custom-ex-name');
      const name = nameInput.value.trim();
      if (!name) {
        showToast('請輸入動作名稱');
        return;
      }
      const muscle = document.getElementById('custom-ex-muscle').value;
      const equipment = document.getElementById('custom-ex-equip').value;
      const type = document.getElementById('custom-ex-type').value;
      const mode = document.getElementById('custom-ex-mode').value;

      const customEx = {
        id: `custom_${Date.now()}`,
        name,
        muscle,
        secondary: [],
        equipment,
        type: mode === 'cardio' ? 'cardio' : type,
        mode,
        defaultSets: mode === 'cardio' ? 1 : (type === 'compound' ? 4 : 3),
        defaultReps: type === 'compound' ? 8 : 12,
        defaultWeight: 20,
        defaultRest: type === 'compound' ? 120 : 75,
        defaultDurationMin: 20,
        defaultIncline: 10,
        defaultSpeed: 5.0,
        defaultDurationSec: 60
      };

      state.customExercises.push(customEx);
      saveState();
      nameInput.value = '';
      document.getElementById('custom-ex-form').classList.add('hidden');
      ui.pickerCategory = muscle;
      ui.pickerSelected.add(customEx.id);
      renderPickerCategories();
      renderPickerList();
      updatePickerConfirmBtn();
      showToast(`已建立自訂動作：${name}`);
    });

    // Summary Modal
    document.getElementById('cancel-finish-workout-btn').addEventListener('click', () => {
      document.getElementById('summary-modal').classList.add('hidden');
    });

    document.getElementById('confirm-save-workout-btn').addEventListener('click', () => {
      const wk = state.activeWorkout;
      if (!wk) return;
      const finishedAt = Date.now();
      const durationMs = finishedAt - wk.startedAt;
      let totalVolume = 0;
      let completedSets = 0;
      let prCount = 0;

      for (const ex of wk.exercises) {
        totalVolume += computeExerciseVolume(ex);
        for (const s of ex.sets) {
          if (s.done) completedSets++;
          if (s.isPR) prCount++;
        }
      }

      state.history.unshift({
        ...wk,
        finishedAt,
        durationMs,
        totalVolume,
        completedSets,
        prCount
      });
      state.activeWorkout = null;
      ui.expandedSetKey = null;
      stopRestTimer();
      saveState();
      startSessionClock();
      document.getElementById('summary-modal').classList.add('hidden');
      switchView('history');
      showToast('已儲存今日訓練紀錄！');
    });

    // Plate Calculator Controls
    document.getElementById('bar-weight-select').addEventListener('change', (e) => {
      state.prefs.barWeight = Number(e.target.value);
      saveState();
      renderPlateCalculator();
    });

    document.getElementById('plate-minus-btn').addEventListener('click', () => {
      state.prefs.plateTarget = Math.max(state.prefs.barWeight, state.prefs.plateTarget - 2.5);
      saveState();
      renderPlateCalculator();
    });

    document.getElementById('plate-plus-btn').addEventListener('click', () => {
      state.prefs.plateTarget = Math.min(400, state.prefs.plateTarget + 2.5);
      saveState();
      renderPlateCalculator();
    });

    document.querySelectorAll('[data-plate-delta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = Number(btn.dataset.plateDelta);
        state.prefs.plateTarget = Math.max(state.prefs.barWeight, Math.min(400, state.prefs.plateTarget + d));
        saveState();
        renderPlateCalculator();
      });
    });

    document.querySelectorAll('[data-plate-set]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.prefs.plateTarget = Number(btn.dataset.plateSet);
        saveState();
        renderPlateCalculator();
      });
    });

    // Backup & Restore
    document.getElementById('backup-share-btn').addEventListener('click', handleBackupShare);
    document.getElementById('backup-copy-btn').addEventListener('click', handleBackupCopy);
    document.getElementById('restore-file-btn').addEventListener('click', () => {
      document.getElementById('restore-file-input').click();
    });
    document.getElementById('restore-file-input').addEventListener('change', (e) => {
      handleRestoreFile(e.target.files && e.target.files[0]);
      e.target.value = '';
    });
  }

  function openSummaryModal() {
    const wk = state.activeWorkout;
    if (!wk) return;
    const durMin = Math.max(1, Math.round((Date.now() - wk.startedAt) / 60000));
    let totalVolume = 0;
    let doneSets = 0;
    let prCount = 0;
    for (const ex of wk.exercises) {
      totalVolume += computeExerciseVolume(ex);
      for (const s of ex.sets) {
        if (s.done) doneSets++;
        if (s.isPR) prCount++;
      }
    }

    document.getElementById('summary-modal-sub').textContent = `${wk.title}・共訓練 ${durMin} 分鐘`;
    document.getElementById('summary-modal-stats').innerHTML = `
      <div class="stat-tile">
        <div class="stat-tile-val tabular">${doneSets}</div>
        <div class="stat-tile-label">完成組數</div>
      </div>
      <div class="stat-tile">
        <div class="stat-tile-val tabular">${Math.round(totalVolume).toLocaleString()}</div>
        <div class="stat-tile-label">容量 (kg)</div>
      </div>
      <div class="stat-tile">
        <div class="stat-tile-val tabular">${prCount}</div>
        <div class="stat-tile-label">今日 PR</div>
      </div>
    `;
    document.getElementById('summary-modal').classList.remove('hidden');
  }

  // ==================== Service Worker Registration ====================
  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
          // Ignore registration errors on unsupported origins
        });
      });
    }
  }

  // ==================== Bootstrap ====================
  function init() {
    bindEvents();
    renderRecoveryBanner();
    generateSmartPlan();
    renderTemplates();
    renderWorkoutView();
    renderHistoryView();
    renderPlateCalculator();
    updateIndTimerUI();
    updateWakeLockUI();
    startSessionClock();
    registerServiceWorker();
    if (state.prefs.wakeLockEnabled) {
      acquireWakeLock();
    }
  }

  init();
})();
