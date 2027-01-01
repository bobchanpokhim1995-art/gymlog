(() => {
  'use strict';

  // 原有 LocalStorage Key（嚴格保持結構向後兼容，絕不清空或破壞現有用家資料）
  const STORAGE_KEY = 'gymlog_pwa_state_v1';
  // 全新獨立 LocalStorage Key（儲存 1RM 肌力測試基準、4 週進程與目前訓練目標）
  const GOALS_STORAGE_KEY = 'gymlog_pwa_goals_v1';

  const MUSCLE_GROUPS = ['胸', '背', '腿', '臀', '肩', '手臂'];
  const BENCHMARK_IDS = [
    'chest_bb_bench',
    'legs_bb_squat',
    'back_bb_deadlift',
    'shoulder_ohp',
    'back_bb_row',
    'glutes_hip_thrust',
    'back_lat_pulldown',
    'legs_leg_press'
  ];

  // ==================== 四大訓練目標與 4 週進程設定 ====================
  const GOAL_CONFIGS = {
    strength: {
      key: 'strength',
      label: '肌力',
      fullLabel: '肌力訓練 (Strength)',
      badgeCls: 'badge-goal-strength',
      mode: 'strength',
      pctMin: 0.80,
      pctMax: 0.90,
      basePct: 0.85,
      repsRange: '3–6 下',
      compoundReps: 5,
      isoReps: 6,
      restRange: '150–180s',
      compoundRest: 180,
      isoRest: 150,
      setsRange: '4–5 組',
      compoundSets: 4,
      isoSets: 4
    },
    hypertrophy: {
      key: 'hypertrophy',
      label: '肌肥大',
      fullLabel: '肌肥大訓練 (Hypertrophy)',
      badgeCls: 'badge-goal-hypertrophy',
      mode: 'strength',
      pctMin: 0.70,
      pctMax: 0.80,
      basePct: 0.75,
      repsRange: '8–12 下',
      compoundReps: 10,
      isoReps: 12,
      restRange: '60–90s',
      compoundRest: 90,
      isoRest: 60,
      setsRange: '3–4 組',
      compoundSets: 4,
      isoSets: 3
    },
    endurance: {
      key: 'endurance',
      label: '肌耐力',
      fullLabel: '肌耐力訓練 (Endurance)',
      badgeCls: 'badge-goal-endurance',
      mode: 'strength',
      pctMin: 0.50,
      pctMax: 0.65,
      basePct: 0.575,
      repsRange: '15–20 下',
      compoundReps: 15,
      isoReps: 20,
      restRange: '30–45s',
      compoundRest: 45,
      isoRest: 30,
      setsRange: '3 組',
      compoundSets: 3,
      isoSets: 3
    },
    isometric: {
      key: 'isometric',
      label: '等長',
      fullLabel: '等長訓練 (Isometric)',
      badgeCls: 'badge-goal-isometric',
      mode: 'timed',
      holdRange: '30–60s',
      baseHoldSec: 40,
      minHoldSec: 30,
      maxHoldSec: 60,
      restRange: '45–60s',
      compoundRest: 50,
      isoRest: 45,
      setsRange: '3–4 組',
      compoundSets: 3,
      isoSets: 3
    }
  };

  const WEEK_CONFIGS = {
    1: {
      week: 1,
      title: '第 1 週（適應建立）',
      short: '適應建立',
      pctDelta: 0,
      setsDelta: 0,
      holdDeltaSec: 0,
      isDeload: false,
      desc: '建立目標動作控制與神經適應，按基準重量穩定完成每組。'
    },
    2: {
      week: 2,
      title: '第 2 週（加容量進階）',
      short: '加量進階',
      pctDelta: 0,
      setsDelta: 1,
      holdDeltaSec: 10,
      isDeload: false,
      desc: '累積訓練總量：主項增加 1 組，等長訓練每組撐住加長 10 秒。'
    },
    3: {
      week: 3,
      title: '第 3 週（強度衝刺 +2.5%~5%）',
      short: '強度衝刺',
      pctDelta: 0.04,
      setsDelta: 1,
      holdDeltaSec: 15,
      isDeload: false,
      desc: '高峰刺激期：重量強度提升約 3%–5%，等長撐住加長至最高 60 秒！'
    },
    4: {
      week: 4,
      title: '第 4 週（減量恢復 Deload）',
      short: '減量恢復',
      pctDelta: -0.10,
      setsDelta: -1,
      holdDeltaSec: -10,
      isDeload: true,
      desc: '減量降載幫助肌腱與神經超量恢復，建議本週尾段前往重測 1RM。'
    }
  };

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

  function createDefaultGoalState() {
    return {
      activeGoal: 'hypertrophy', // strength | hypertrophy | endurance | isometric
      week: 1,                   // 1 | 2 | 3 | 4
      weekLogs: { 1: 0, 2: 0, 3: 0, 4: 0 },
      tests: {}                  // { [exerciseId]: { e1rm, testWeight, testReps, testedAt } }
    };
  }

  function loadGoalState() {
    try {
      const raw = localStorage.getItem(GOALS_STORAGE_KEY);
      if (!raw) return createDefaultGoalState();
      const parsed = JSON.parse(raw);
      const def = createDefaultGoalState();
      return {
        ...def,
        ...parsed,
        week: [1, 2, 3, 4].includes(Number(parsed.week)) ? Number(parsed.week) : 1,
        activeGoal: GOAL_CONFIGS[parsed.activeGoal] ? parsed.activeGoal : 'hypertrophy',
        weekLogs: { ...def.weekLogs, ...(parsed.weekLogs || {}) },
        tests: parsed.tests && typeof parsed.tests === 'object' ? parsed.tests : {}
      };
    } catch (_err) {
      return createDefaultGoalState();
    }
  }

  const state = loadState();
  const goalState = loadGoalState();

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_err) {
      // Ignore quota errors silently in private browsing
    }
  }

  function saveGoalState() {
    try {
      localStorage.setItem(GOALS_STORAGE_KEY, JSON.stringify(goalState));
    } catch (_err) {
      // Ignore quota errors silently
    }
  }

  // Runtime UI State (non-persisted)
  const ui = {
    activeView: 'planner',
    plannerSubTab: 'quick',     // quick | goals | test
    expandedSetKey: null,       // `${exIdx}_${setIdx}`
    lastEditedSetByEx: {},      // { [exIdx]: setIdx } for header quick-sync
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
    goalPlanner: {
      split: 'push',
      customMuscles: ['胸', '背'],
      duration: 45,
      preview: []
    },
    strengthTest: {
      exerciseId: 'chest_bb_bench',
      weight: 60,
      reps: 6,
      step: 5
    },
    modalExerciseId: null,
    restTimer: {
      active: false,
      mode: 'rest',            // 'rest' | 'hold'
      exerciseId: null,
      exerciseName: '',
      holdTargetExIdx: null,
      holdTargetSetIdx: null,
      totalSec: 120,
      remainingSec: 120,
      endAt: 0,
      intervalId: null
    },
    undo: {
      active: false,
      snapshot: null,
      goalSnapshot: null,
      timeoutId: null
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

  function getExerciseGoals(ex) {
    if (!ex) return ['hypertrophy'];
    if (Array.isArray(ex.suitableGoals) && ex.suitableGoals.length > 0) return ex.suitableGoals;
    if (ex.type === 'isometric' || ex.mode === 'timed') return ['isometric'];
    if (ex.mode === 'cardio') return ['endurance'];
    return ex.type === 'compound' ? ['strength', 'hypertrophy'] : ['hypertrophy', 'endurance'];
  }

  function getRememberedRest(ex) {
    if (state.exerciseRest[ex.id] !== undefined) {
      return state.exerciseRest[ex.id];
    }
    if (typeof ex.defaultRest === 'number') return ex.defaultRest;
    return ex.type === 'compound' ? 120 : 75;
  }

  function renderExThumbHtml(exOrId, size = 44) {
    const ex = typeof exOrId === 'string' ? getExerciseById(exOrId) : exOrId;
    const id = ex ? ex.id : (typeof exOrId === 'string' ? exOrId : '');
    const svg = typeof window.getExerciseIconSvg === 'function'
      ? window.getExerciseIconSvg(ex || id, size)
      : '';
    const title = ex ? ex.name : '動作圖解';
    return `
      <button class="ex-thumb-btn" type="button" data-preview-ex="${escapeHtml(id)}" aria-label="檢視 ${escapeHtml(title)} 姿勢圖解" title="點擊放大姿勢圖解">
        ${svg}
      </button>
    `;
  }

  // ==================== Math, Epley 1RM & Formatting ====================
  function calcEpley1RM(weight, reps) {
    const w = Math.max(0, Number(weight) || 0);
    const r = Math.max(1, Number(reps) || 1);
    if (w <= 0) return 0;
    if (r === 1) return w;
    return Math.round(w * (1 + r / 30) * 10) / 10;
  }

  function roundTo2_5(val) {
    const n = Number(val) || 0;
    if (n <= 0) return 0;
    return Math.max(2.5, Math.round(n / 2.5) * 2.5);
  }

  function clamp(val, lo, hi) {
    return Math.max(lo, Math.min(hi, val));
  }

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

  function formatShortDateHK(ts) {
    const d = new Date(ts);
    return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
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

  // ==================== 3-Second Undo Snackbar ====================
  function hideUndoBar() {
    clearTimeout(ui.undo.timeoutId);
    ui.undo.active = false;
    ui.undo.snapshot = null;
    ui.undo.goalSnapshot = null;
    const bar = document.getElementById('undo-bar');
    if (bar) bar.classList.remove('visible');
  }

  function showUndoBar(message, workoutSnapshot, prevGoal = null) {
    clearTimeout(ui.undo.timeoutId);
    ui.undo.active = true;
    ui.undo.snapshot = workoutSnapshot;
    ui.undo.goalSnapshot = prevGoal;

    const bar = document.getElementById('undo-bar');
    const msgEl = document.getElementById('undo-bar-msg');
    const progEl = document.getElementById('undo-progress');
    if (!bar || !msgEl) return;

    msgEl.textContent = message;
    bar.classList.add('visible');

    if (progEl) {
      progEl.style.transition = 'none';
      progEl.style.transform = 'scaleX(1)';
      void progEl.offsetWidth;
      progEl.style.transition = 'transform 3.2s linear';
      progEl.style.transform = 'scaleX(0)';
    }

    ui.undo.timeoutId = setTimeout(() => {
      hideUndoBar();
    }, 3200);
  }

  function executeUndo() {
    if (!ui.undo.active || !ui.undo.snapshot) return;
    state.activeWorkout = JSON.parse(ui.undo.snapshot);
    if (ui.undo.goalSnapshot) {
      goalState.activeGoal = ui.undo.goalSnapshot;
      saveGoalState();
    }
    saveState();
    hideUndoBar();
    renderWorkoutView();
    showToast('已復原上次組別變更');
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
      playGentleTone(660, 0, 0.18, 0.14, 'sine');
      playGentleTone(880, 0.20, 0.28, 0.15, 'sine');
      triggerEdgeFlash('green');
    }
  }

  function triggerEdgeFlash(color = 'green') {
    const el = document.getElementById('edge-flash');
    if (!el) return;
    el.classList.remove('flash-green', 'flash-orange');
    void el.offsetWidth;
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

    if (headerBtn) headerBtn.classList.toggle('active', isOn);
    if (headerLabel) headerLabel.textContent = isOn ? '常亮中' : '防鎖屏';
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

  // ==================== History, e1RM Cascade & Recovery Analytics ====================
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
        const e1rm = w > 0 && r > 0 ? calcEpley1RM(w, r) : 0;
        if (e1rm > maxE1rm) maxE1rm = e1rm;
      }
    }
    return { maxWeight, maxE1rm };
  }

  function getEffectiveE1RM(exerciseId) {
    const saved = goalState.tests[exerciseId];
    if (saved && Number(saved.e1rm) > 0) {
      return { e1rm: Number(saved.e1rm), source: 'test', testedAt: saved.testedAt };
    }
    const hist = getExerciseHistoricalBest(exerciseId);
    if (hist.maxE1rm > 0) {
      return { e1rm: hist.maxE1rm, source: 'history', testedAt: null };
    }
    return { e1rm: 0, source: 'none', testedAt: null };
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

  // ==================== Smart Gym Planner (Quick Mode) ====================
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
      if (ex.type === 'isometric' && slot.type !== 'isometric') return false;
      if (ex.muscle !== slot.muscle) return false;
      if (slot.type && ex.type !== slot.type) return false;
      if (slot.keyword && !ex.name.includes(slot.keyword) && !ex.id.includes(slot.keyword)) {
        return false;
      }
      return true;
    });

    if (pool.length === 0 && slot.keyword) {
      pool = all.filter((ex) => !usedIds.has(ex.id) && ex.type !== 'isometric' && ex.muscle === slot.muscle && (!slot.type || ex.type === slot.type));
    }
    if (pool.length === 0) {
      pool = all.filter((ex) => !usedIds.has(ex.id) && ex.type !== 'isometric' && ex.muscle === slot.muscle);
    }
    if (pool.length === 0) return null;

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
      enName: ex.enName || '',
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

    let candidates = all.filter(
      (ex) => ex.muscle === current.muscle && ex.type === current.type && !currentIds.has(ex.id)
    );
    if (candidates.length === 0) {
      candidates = all.filter(
        (ex) => ex.muscle === current.muscle && ex.type !== 'isometric' && !currentIds.has(ex.id)
      );
    }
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
    if (current.role === 'cardio') nextItem.durationMin = current.durationMin;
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

  // ==================== Goal-Matched Exercise Engine (4 Goals + 4 Weeks) ====================
  function buildGoalSlots(goalKey, split, duration, customMuscles) {
    const count = duration === 30 ? 4 : duration === 45 ? 5 : 6;

    if (goalKey === 'isometric') {
      if (split === 'push') {
        const list = [
          { muscle: '胸' }, { muscle: '肩' }, { muscle: '胸' },
          { muscle: '肩' }, { muscle: '核心' }, { muscle: '核心' }
        ];
        return list.slice(0, count);
      }
      if (split === 'pull') {
        const list = [
          { muscle: '背' }, { muscle: '手臂' }, { muscle: '背' },
          { muscle: '手臂' }, { muscle: '核心' }, { muscle: '核心' }
        ];
        return list.slice(0, count);
      }
      if (split === 'legs') {
        const list = [
          { muscle: '腿' }, { muscle: '臀' }, { muscle: '腿' },
          { muscle: '臀' }, { muscle: '核心' }, { muscle: '核心' }
        ];
        return list.slice(0, count);
      }
      if (split === 'upper') {
        const list = [
          { muscle: '胸' }, { muscle: '背' }, { muscle: '肩' },
          { muscle: '手臂' }, { muscle: '核心' }, { muscle: '核心' }
        ];
        return list.slice(0, count);
      }
      if (split === 'full') {
        const list = [
          { muscle: '腿' }, { muscle: '臀' }, { muscle: '胸' },
          { muscle: '背' }, { muscle: '核心' }, { muscle: '手臂' }
        ];
        return list.slice(0, count);
      }
      const targets = customMuscles.length > 0 ? customMuscles : ['腿'];
      const slots = [];
      for (const m of targets) {
        slots.push({ muscle: m }, { muscle: m });
      }
      while (slots.length < count) slots.push({ muscle: '核心' });
      return slots.slice(0, count);
    }

    if (goalKey === 'strength') {
      // Pure heavy multi-joint compounds only as primary lifts
      if (split === 'push') {
        const list = [
          { muscle: '胸', type: 'compound' },
          { muscle: '肩', type: 'compound' },
          { muscle: '胸', type: 'compound' },
          { muscle: '胸', type: 'compound' },
          { muscle: '肩', type: 'compound' },
          { muscle: '核心', type: 'isolation' }
        ];
        return list.slice(0, Math.min(count, 5));
      }
      if (split === 'pull') {
        const list = [
          { muscle: '背', type: 'compound', keyword: '硬舉' },
          { muscle: '背', type: 'compound' },
          { muscle: '背', type: 'compound', keyword: '划船' },
          { muscle: '背', type: 'compound' },
          { muscle: '背', type: 'compound' }
        ];
        return list.slice(0, Math.min(count, 5));
      }
      if (split === 'legs') {
        const list = [
          { muscle: '腿', type: 'compound', keyword: '深蹲' },
          { muscle: '臀', type: 'compound', keyword: '臀推' },
          { muscle: '臀', type: 'compound', keyword: 'RDL' },
          { muscle: '腿', type: 'compound' },
          { muscle: '腿', type: 'compound' }
        ];
        return list.slice(0, Math.min(count, 5));
      }
      if (split === 'upper') {
        const list = [
          { muscle: '胸', type: 'compound' },
          { muscle: '背', type: 'compound' },
          { muscle: '肩', type: 'compound' },
          { muscle: '背', type: 'compound', keyword: '划船' },
          { muscle: '胸', type: 'compound' }
        ];
        return list.slice(0, Math.min(count, 5));
      }
      if (split === 'full') {
        const list = [
          { muscle: '腿', type: 'compound' },
          { muscle: '胸', type: 'compound' },
          { muscle: '背', type: 'compound' },
          { muscle: '臀', type: 'compound' },
          { muscle: '肩', type: 'compound' }
        ];
        return list.slice(0, Math.min(count, 5));
      }
      const targets = customMuscles.length > 0 ? customMuscles : ['胸'];
      const slots = [];
      const cap = Math.min(count, 5);
      for (let i = 0; i < cap; i++) {
        const m = targets[i % targets.length];
        slots.push({ muscle: m, type: m === '手臂' ? 'isolation' : 'compound' });
      }
      return slots;
    }

    if (goalKey === 'endurance') {
      // Joint-friendly low spinal fatigue circuits
      if (split === 'push') {
        const list = [
          { muscle: '胸', type: 'compound' },
          { muscle: '肩', type: 'compound' },
          { muscle: '胸', type: 'isolation' },
          { muscle: '肩', type: 'isolation' },
          { muscle: '手臂', type: 'isolation', keyword: '三頭' },
          { muscle: '核心' }
        ];
        return list.slice(0, count);
      }
      if (split === 'pull') {
        const list = [
          { muscle: '背', type: 'compound' },
          { muscle: '背', type: 'compound', keyword: '划船' },
          { muscle: '肩', type: 'isolation', keyword: '面拉' },
          { muscle: '背', type: 'isolation' },
          { muscle: '手臂', type: 'isolation', keyword: '彎舉' },
          { muscle: '核心' }
        ];
        return list.slice(0, count);
      }
      if (split === 'legs') {
        const list = [
          { muscle: '腿', type: 'compound' },
          { muscle: '臀', type: 'compound' },
          { muscle: '腿', type: 'compound' },
          { muscle: '腿', type: 'isolation', keyword: '腿屈伸' },
          { muscle: '臀', type: 'isolation' },
          { muscle: '腿', type: 'isolation', keyword: '提踵' }
        ];
        return list.slice(0, count);
      }
      return buildPlannerSlots(split, duration, customMuscles);
    }

    // Hypertrophy: balanced mechanical tension compounds + machine/cable isolations
    return buildPlannerSlots(split, duration, customMuscles);
  }

  function pickExerciseForGoalSlot(slot, goalKey, usedIds) {
    const all = getAllExercises();
    const scoreOf = (ex) => (ex.goalPriority && ex.goalPriority[goalKey]) ? ex.goalPriority[goalKey] : 5;

    let pool = all.filter((ex) => {
      if (usedIds.has(ex.id)) return false;
      const goals = getExerciseGoals(ex);
      if (!goals.includes(goalKey)) return false;
      if (ex.muscle !== slot.muscle) return false;
      if (slot.type && ex.type !== slot.type) return false;
      if (slot.keyword && !ex.name.includes(slot.keyword) && !ex.id.includes(slot.keyword)) return false;
      return true;
    });

    if (pool.length === 0 && slot.keyword) {
      pool = all.filter((ex) => {
        if (usedIds.has(ex.id)) return false;
        return getExerciseGoals(ex).includes(goalKey) && ex.muscle === slot.muscle && (!slot.type || ex.type === slot.type);
      });
    }

    if (pool.length === 0 && slot.type) {
      pool = all.filter((ex) => !usedIds.has(ex.id) && getExerciseGoals(ex).includes(goalKey) && ex.muscle === slot.muscle);
    }

    if (pool.length === 0) {
      // Cross-muscle fallback only inside the SAME goal pool (never breaks goal purity!)
      pool = all.filter((ex) => !usedIds.has(ex.id) && getExerciseGoals(ex).includes(goalKey) && ex.mode !== 'cardio');
    }

    if (pool.length === 0) return null;

    pool.sort((a, b) => scoreOf(b) - scoreOf(a));
    const topScore = scoreOf(pool[0]);
    const topTier = pool.filter((ex) => scoreOf(ex) >= topScore - 1).slice(0, 3);
    const chosen = topTier[Math.floor(Math.random() * topTier.length)];
    usedIds.add(chosen.id);
    return chosen;
  }

  function computeGoalPrescription(ex, goalKey, weekNum, isPrimarySlot = false) {
    const cfg = GOAL_CONFIGS[goalKey] || GOAL_CONFIGS.hypertrophy;
    const wk = WEEK_CONFIGS[weekNum] || WEEK_CONFIGS[1];

    if (goalKey === 'isometric' || ex.mode === 'timed') {
      const baseHold = ex.defaultDurationSec || cfg.baseHoldSec || 40;
      const holdSec = clamp(baseHold + wk.holdDeltaSec, 25, 60);
      const sets = clamp((cfg.compoundSets || 3) + (isPrimarySlot || wk.setsDelta < 0 ? wk.setsDelta : 0), 2, 4);
      const restSec = clamp(ex.defaultRest || cfg.compoundRest || 50, 45, 60);
      return {
        mode: 'timed',
        sets,
        reps: 0,
        durationSec: holdSec,
        restSec,
        targetPct: 0,
        suggestedWeight: 0,
        weightSource: 'isometric'
      };
    }

    const isComp = ex.type === 'compound';
    let sets = isComp ? cfg.compoundSets : cfg.isoSets;
    if (wk.setsDelta > 0 && isPrimarySlot) sets += wk.setsDelta;
    if (wk.setsDelta < 0) sets = Math.max(2, sets + wk.setsDelta);
    if (goalKey === 'strength') sets = clamp(sets, 3, 5);
    if (goalKey === 'hypertrophy') sets = clamp(sets, 2, 4);
    if (goalKey === 'endurance') sets = clamp(sets, 2, 3);

    let targetPct = cfg.basePct + wk.pctDelta;
    if (!wk.isDeload) {
      targetPct = clamp(targetPct, cfg.pctMin, cfg.pctMax);
    } else {
      targetPct = Math.max(0.45, targetPct);
    }

    const reps = isComp ? cfg.compoundReps : cfg.isoReps;
    const restSec = isComp ? cfg.compoundRest : cfg.isoRest;

    const eff = getEffectiveE1RM(ex.id);
    const isBodyweight = Number(ex.defaultWeight) === 0 && ex.equipment === '徒手';

    let suggestedWeight = ex.defaultWeight ?? 20;
    let weightSource = 'untested';

    if (isBodyweight && eff.source === 'none') {
      suggestedWeight = 0;
      weightSource = 'bodyweight';
    } else if (eff.e1rm > 0) {
      suggestedWeight = roundTo2_5(eff.e1rm * targetPct);
      weightSource = eff.source; // 'test' | 'history'
    }

    return {
      mode: 'strength',
      sets,
      reps,
      durationSec: 0,
      restSec,
      targetPct,
      suggestedWeight,
      weightSource,
      e1rm: eff.e1rm
    };
  }

  function toGoalPlanItem(ex, goalKey, weekNum, isPrimarySlot = false) {
    const rx = computeGoalPrescription(ex, goalKey, weekNum, isPrimarySlot);
    return {
      exerciseId: ex.id,
      name: ex.name,
      enName: ex.enName || '',
      muscle: ex.muscle,
      equipment: ex.equipment,
      type: ex.type,
      mode: rx.mode,
      sets: rx.sets,
      reps: rx.reps,
      durationSec: rx.durationSec,
      restSec: rx.restSec,
      targetPct: rx.targetPct,
      suggestedWeight: rx.suggestedWeight,
      weightSource: rx.weightSource,
      e1rm: rx.e1rm || 0,
      goalKey,
      weekNum,
      role: isPrimarySlot ? 'primary' : 'main'
    };
  }

  function generateGoalPlan() {
    const goalKey = goalState.activeGoal;
    const weekNum = goalState.week;
    const { split, duration, customMuscles } = ui.goalPlanner;
    const usedIds = new Set();
    const slots = buildGoalSlots(goalKey, split, duration, customMuscles);
    const items = [];

    slots.forEach((slot, idx) => {
      const ex = pickExerciseForGoalSlot(slot, goalKey, usedIds);
      if (ex) {
        items.push(toGoalPlanItem(ex, goalKey, weekNum, idx < 2));
      }
    });

    if (goalKey !== 'isometric') {
      items.sort((a, b) => {
        const rank = (t) => (t === 'compound' ? 0 : t === 'isolation' ? 1 : 2);
        return rank(a.type) - rank(b.type);
      });
    }

    ui.goalPlanner.preview = items;
    renderGoalProgressionView();
  }

  function refreshGoalPlanPrescriptions() {
    const goalKey = goalState.activeGoal;
    const weekNum = goalState.week;
    if (ui.goalPlanner.preview.length === 0) {
      generateGoalPlan();
      return;
    }
    ui.goalPlanner.preview = ui.goalPlanner.preview.map((item, idx) => {
      const ex = getExerciseById(item.exerciseId);
      if (!ex) return item;
      return toGoalPlanItem(ex, goalKey, weekNum, idx < 2);
    });
    renderGoalProgressionView();
  }

  function swapGoalPlanItem(index) {
    const current = ui.goalPlanner.preview[index];
    if (!current) return;

    const goalKey = goalState.activeGoal;
    const weekNum = goalState.week;
    const all = getAllExercises();
    const currentIds = new Set(ui.goalPlanner.preview.map((item) => item.exerciseId));

    // Priority 1: Same muscle + matches active goal + same type + unused
    let candidates = all.filter((ex) => (
      ex.muscle === current.muscle &&
      getExerciseGoals(ex).includes(goalKey) &&
      ex.type === current.type &&
      !currentIds.has(ex.id)
    ));

    // Priority 2: Same muscle + matches active goal + unused (any type)
    if (candidates.length === 0) {
      candidates = all.filter((ex) => (
        ex.muscle === current.muscle &&
        getExerciseGoals(ex).includes(goalKey) &&
        !currentIds.has(ex.id)
      ));
    }

    // Priority 3: Any unused exercise matching active goal (never duplicates current preview)
    if (candidates.length === 0) {
      candidates = all.filter((ex) => (
        getExerciseGoals(ex).includes(goalKey) &&
        !currentIds.has(ex.id) &&
        ex.mode !== 'cardio'
      ));
    }

    // Priority 4: Last resort if entire goal pool is exhausted
    if (candidates.length === 0) {
      candidates = all.filter((ex) => (
        ex.muscle === current.muscle &&
        getExerciseGoals(ex).includes(goalKey) &&
        ex.id !== current.exerciseId
      ));
    }

    if (candidates.length === 0) {
      showToast('此目標與部位暫無其他替代動作');
      return;
    }

    const replacement = candidates[Math.floor(Math.random() * candidates.length)];
    ui.goalPlanner.preview[index] = toGoalPlanItem(replacement, goalKey, weekNum, index < 2);
    renderGoalProgressionView();
    showToast(`已換成同目標替代：${replacement.name}`);
  }

  function getCurrentGoalPlanTitle() {
    const cfg = GOAL_CONFIGS[goalState.activeGoal];
    const { split, customMuscles } = ui.goalPlanner;
    const splitName = split === 'custom'
      ? `自選(${customMuscles.join('＋')})`
      : SPLIT_LABELS[split] || '課表';
    return `${cfg.label}・${splitName}・W${goalState.week}`;
  }

  // ==================== Render Planner Views (Quick / Goals / Strength Test) ====================
  function switchPlannerSubTab(tabName) {
    ui.plannerSubTab = tabName;
    document.querySelectorAll('[data-planner-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.plannerTab === tabName);
    });
    document.getElementById('planner-panel-quick').classList.toggle('hidden', tabName !== 'quick');
    document.getElementById('planner-panel-goals').classList.toggle('hidden', tabName !== 'goals');
    document.getElementById('planner-panel-test').classList.toggle('hidden', tabName !== 'test');

    if (tabName === 'quick') {
      renderRecoveryBanner();
      renderPlannerPreview();
      renderTemplates();
    } else if (tabName === 'goals') {
      if (ui.goalPlanner.preview.length === 0) {
        generateGoalPlan();
      } else {
        refreshGoalPlanPrescriptions();
      }
    } else if (tabName === 'test') {
      renderStrengthTestView();
    }
  }

  function jumpToStrengthTest(exerciseId) {
    const ex = getExerciseById(exerciseId);
    if (ex && ex.mode === 'strength') {
      ui.strengthTest.exerciseId = ex.id;
      const saved = goalState.tests[ex.id];
      if (saved) {
        ui.strengthTest.weight = saved.testWeight;
        ui.strengthTest.reps = saved.testReps;
      } else {
        ui.strengthTest.weight = Math.max(10, ex.defaultWeight || 40);
        ui.strengthTest.reps = 6;
      }
    }
    switchView('planner');
    switchPlannerSubTab('test');
  }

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

  function renderTypeBadge(type) {
    if (type === 'compound') return '<span class="badge badge-compound">複合</span>';
    if (type === 'cardio') return '<span class="badge badge-cardio">有氧</span>';
    if (type === 'isometric') return '<span class="badge badge-isometric">等長</span>';
    return '<span class="badge badge-isolation">孤立</span>';
  }

  function renderPlannerPreview() {
    const listEl = document.getElementById('plan-preview-list');
    const titleEl = document.getElementById('plan-preview-title');
    const subEl = document.getElementById('plan-preview-subtitle');
    if (!listEl) return;

    const items = ui.planner.preview;
    if (titleEl) titleEl.textContent = `課表預覽：${getCurrentPlanTitle()}`;
    const totalSets = items.reduce((sum, it) => sum + (it.mode === 'cardio' ? 1 : it.sets), 0);
    if (subEl) subEl.textContent = `共 ${items.length} 個動作・預計 ${totalSets} 組・點左側圖示睇動作要點`;

    if (items.length === 0) {
      listEl.innerHTML = '<p class="section-subtitle" style="padding: 12px 0;">按上方「重新生成課表」產生訓練菜單。</p>';
      return;
    }

    listEl.innerHTML = items.map((item, idx) => {
      const exMeta = getExerciseById(item.exerciseId) || item;
      const schemeText = item.mode === 'cardio'
        ? `${item.durationMin} 分鐘・坡度 ${item.incline}%・${item.speed} km/h`
        : item.mode === 'timed'
          ? `${item.sets} 組 × ${item.durationSec}s・休 ${item.restSec}s`
          : `${item.sets} 組 × ${item.reps} 下・休 ${item.restSec}s`;

      return `
        <div class="plan-item">
          ${renderExThumbHtml(exMeta, 44)}
          <div class="plan-item-body">
            <div class="plan-item-name">${escapeHtml(item.name)}</div>
            ${exMeta.enName ? `<div class="ex-en-name">${escapeHtml(exMeta.enName)}</div>` : ''}
            <div class="plan-item-meta">
              <span class="badge">${escapeHtml(item.muscle)}</span>
              ${renderTypeBadge(item.type)}
              <span class="tabular">${escapeHtml(schemeText)}</span>
            </div>
          </div>
          <button class="swap-btn" type="button" data-swap-idx="${idx}" aria-label="更換 ${escapeHtml(item.name)}" title="換同肌群動作">🔄</button>
        </div>
      `;
    }).join('');
  }

  function renderGoalProgressionView() {
    const goalKey = goalState.activeGoal;
    const weekNum = goalState.week;
    const cfg = GOAL_CONFIGS[goalKey];
    const wk = WEEK_CONFIGS[weekNum];

    // Goal cards active states
    document.querySelectorAll('[data-goal-pick]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.goalPick === goalKey);
    });

    // Week pills active states & completion counts
    document.querySelectorAll('[data-week-pick]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.weekPick) === weekNum);
    });

    const summaryEl = document.getElementById('week-progress-summary');
    if (summaryEl) {
      const doneThisWeek = goalState.weekLogs[weekNum] || 0;
      const totalCycle = [1, 2, 3, 4].reduce((s, w) => s + (goalState.weekLogs[w] || 0), 0);
      summaryEl.textContent = `目前 ${wk.title}・本週已完成 ${doneThisWeek} 課（週期累計 ${totalCycle} 課）`;
    }

    const calloutEl = document.getElementById('week-callout');
    if (calloutEl) {
      calloutEl.className = `week-callout ${wk.isDeload ? 'deload' : ''}`;
      calloutEl.innerHTML = `
        <span>${escapeHtml(wk.desc)}</span>
        ${wk.isDeload ? '<button id="deload-retest-btn" class="inline-test-link" type="button">重測 1RM</button>' : ''}
      `;
    }

    // Split & Duration pills active states
    document.querySelectorAll('[data-goal-split]').forEach((p) => {
      p.classList.toggle('active', p.dataset.goalSplit === ui.goalPlanner.split);
    });
    document.getElementById('goal-custom-muscles-wrap').classList.toggle('hidden', ui.goalPlanner.split !== 'custom');
    document.querySelectorAll('[data-gcmuscle]').forEach((p) => {
      p.classList.toggle('active', ui.goalPlanner.customMuscles.includes(p.dataset.gcmuscle));
    });
    document.querySelectorAll('[data-goal-duration]').forEach((p) => {
      p.classList.toggle('active', Number(p.dataset.goalDuration) === ui.goalPlanner.duration);
    });

    // Preview Header & List
    const titleEl = document.getElementById('goal-plan-title');
    const subEl = document.getElementById('goal-plan-subtitle');
    const listEl = document.getElementById('goal-plan-preview-list');
    if (!listEl) return;

    const items = ui.goalPlanner.preview;
    if (titleEl) titleEl.textContent = `${cfg.label}專屬預覽（W${weekNum}）`;
    if (subEl) {
      subEl.textContent = goalKey === 'isometric'
        ? `共 ${items.length} 個等長靜態動作・目標撐住 ${cfg.holdRange}・點 🔄 換同目標替代`
        : `共 ${items.length} 個${cfg.label}專屬動作・${cfg.repsRange}・休 ${cfg.restRange}・點 🔄 換同目標替代`;
    }

    if (items.length === 0) {
      listEl.innerHTML = '<p class="section-subtitle" style="padding: 12px 0;">按「重新匹配目標動作」生成專屬課表。</p>';
      return;
    }

    listEl.innerHTML = items.map((item, idx) => {
      const exMeta = getExerciseById(item.exerciseId) || item;
      const pctDisplay = Math.round((item.targetPct || 0) * 100);
      let schemeHtml = '';
      let weightLineHtml = '';

      if (item.mode === 'timed') {
        schemeHtml = `${item.sets} 組 × ${item.durationSec}s 撐住・休 ${item.restSec}s`;
        weightLineHtml = '<div class="plan-weight-line" style="color: var(--orange);">⏱ 自動啟用計時模式（附一鍵撐住倒數）</div>';
      } else {
        schemeHtml = `${item.sets} 組 × ${item.reps} 下・休 ${item.restSec}s`;
        if (item.weightSource === 'test') {
          weightLineHtml = `<div class="plan-weight-line tabular">建議 ${formatWeight(item.suggestedWeight)} kg <span class="badge ${cfg.badgeCls}">${pctDisplay}% e1RM</span></div>`;
        } else if (item.weightSource === 'history') {
          weightLineHtml = `<div class="plan-weight-line tabular">建議 ${formatWeight(item.suggestedWeight)} kg <span class="badge">歷史推算 ${pctDisplay}%</span></div>`;
        } else if (item.weightSource === 'bodyweight') {
          weightLineHtml = '<div class="plan-weight-line" style="color: var(--text-2);">徒手自重（可按需要加掛負重）</div>';
        } else {
          weightLineHtml = `
            <div class="plan-weight-line">
              <span class="badge badge-untested">待測試</span>
              <button class="inline-test-link" type="button" data-goto-test="${escapeHtml(item.exerciseId)}">去測 1RM →</button>
            </div>
          `;
        }
      }

      return `
        <div class="plan-item">
          ${renderExThumbHtml(exMeta, 44)}
          <div class="plan-item-body">
            <div class="plan-item-name">${escapeHtml(item.name)}</div>
            ${exMeta.enName ? `<div class="ex-en-name">${escapeHtml(exMeta.enName)}</div>` : ''}
            <div class="plan-item-meta">
              <span class="badge ${cfg.badgeCls}">${cfg.label}</span>
              <span class="badge">${escapeHtml(item.muscle)}</span>
              ${renderTypeBadge(item.type)}
              <span class="tabular">${escapeHtml(schemeHtml)}</span>
            </div>
            ${weightLineHtml}
          </div>
          <button class="swap-btn" type="button" data-goal-swap-idx="${idx}" aria-label="更換 ${escapeHtml(item.name)}" title="換同肌群同目標動作">🔄</button>
        </div>
      `;
    }).join('');
  }

  function renderStrengthTestView() {
    const allStrength = getAllExercises().filter((e) => e.mode === 'strength');
    let selectedEx = getExerciseById(ui.strengthTest.exerciseId);
    if (!selectedEx || selectedEx.mode !== 'strength') {
      selectedEx = allStrength[0];
      if (selectedEx) ui.strengthTest.exerciseId = selectedEx.id;
    }

    // Benchmark shortcut pills
    const pillsEl = document.getElementById('benchmark-pills');
    if (pillsEl) {
      pillsEl.innerHTML = BENCHMARK_IDS.map((id) => {
        const ex = getExerciseById(id);
        if (!ex) return '';
        const active = ui.strengthTest.exerciseId === id ? 'active' : '';
        return `<button class="cat-tab ${active}" type="button" data-bench-ex="${escapeHtml(id)}">${escapeHtml(ex.name)}</button>`;
      }).join('');
    }

    // Dropdown with all strength exercises
    const selEl = document.getElementById('test-exercise-select');
    if (selEl) {
      selEl.innerHTML = allStrength.map((ex) => `
        <option value="${escapeHtml(ex.id)}" ${ex.id === ui.strengthTest.exerciseId ? 'selected' : ''}>
          [${escapeHtml(ex.muscle)}] ${escapeHtml(ex.name)}${ex.enName ? ` (${escapeHtml(ex.enName)})` : ''}
        </option>
      `).join('');
    }

    // Selected preview with SVG icon
    const prevEl = document.getElementById('test-selected-preview');
    if (prevEl && selectedEx) {
      const saved = goalState.tests[selectedEx.id];
      const savedText = saved
        ? `上次基準：${formatWeight(saved.e1rm)} kg（${formatShortDateHK(saved.testedAt)}）`
        : '尚未建立 1RM 基準';
      prevEl.innerHTML = `
        ${renderExThumbHtml(selectedEx, 44)}
        <div style="min-width:0;flex:1;">
          <div style="font-size:15px;font-weight:700;">${escapeHtml(selectedEx.name)}</div>
          <div class="ex-en-name">${escapeHtml(selectedEx.enName || '')}</div>
          <div style="font-size:12px;color:var(--green);font-weight:600;">${escapeHtml(savedText)}</div>
        </div>
      `;
    }

    // Step chips
    document.querySelectorAll('[data-test-step]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.testStep) === ui.strengthTest.step);
    });

    const w = ui.strengthTest.weight;
    const r = ui.strengthTest.reps;
    const e1rm = calcEpley1RM(w, r);

    document.getElementById('test-weight-val').textContent = formatWeight(w);
    document.getElementById('test-reps-val').textContent = String(r);
    document.getElementById('test-e1rm-val').textContent = `${e1rm.toFixed(1)} kg`;
    document.getElementById('test-e1rm-meta').textContent = r === 1
      ? `實測 1RM：${formatWeight(w)} kg`
      : `Epley 公式：${formatWeight(w)} × (1 + ${r} / 30) = ${e1rm.toFixed(1)} kg`;

    // 3 Target Zone Weight Table (rounded to nearest 2.5 kg)
    const zones = [
      {
        title: '💪 肌力訓練 (80%–90%)',
        sub: '3–6 下・組間休 150–180s・4–5 組',
        lo: roundTo2_5(e1rm * 0.80),
        hi: roundTo2_5(e1rm * 0.90),
        color: '#FF6961'
      },
      {
        title: '🔥 肌肥大訓練 (70%–80%)',
        sub: '8–12 下・組間休 60–90s・3–4 組',
        lo: roundTo2_5(e1rm * 0.70),
        hi: roundTo2_5(e1rm * 0.80),
        color: 'var(--green)'
      },
      {
        title: '⚡ 肌耐力訓練 (50%–65%)',
        sub: '15–20 下・組間休 30–45s・3 組',
        lo: roundTo2_5(e1rm * 0.50),
        hi: roundTo2_5(e1rm * 0.65),
        color: 'var(--cyan)'
      }
    ];

    const tableEl = document.getElementById('test-zone-table');
    if (tableEl) {
      tableEl.innerHTML = zones.map((z) => `
        <div class="zone-row">
          <div>
            <div class="zone-row-title">${z.title}</div>
            <div class="zone-row-sub">${z.sub}</div>
          </div>
          <div class="zone-row-weight tabular" style="color: ${z.color};">
            ${formatWeight(z.lo)} – ${formatWeight(z.hi)} kg
          </div>
        </div>
      `).join('');
    }

    // Saved Benchmarks List
    const savedListEl = document.getElementById('saved-tests-list');
    if (savedListEl) {
      const entries = Object.entries(goalState.tests)
        .sort((a, b) => (b[1].testedAt || 0) - (a[1].testedAt || 0));

      if (entries.length === 0) {
        savedListEl.innerHTML = '<p class="section-subtitle" style="padding: 6px 0;">未有儲存紀錄。喺上方調校測試重量與次數後按「儲存此動作 1RM 基準」。</p>';
      } else {
        savedListEl.innerHTML = entries.map(([exId, rec]) => {
          const ex = getExerciseById(exId);
          const name = ex ? ex.name : exId;
          return `
            <div class="saved-test-row">
              ${renderExThumbHtml(ex || exId, 44)}
              <div style="min-width:0;flex:1;">
                <div style="font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(name)}</div>
                <div class="section-subtitle tabular">
                  e1RM <strong style="color:var(--green);">${Number(rec.e1rm).toFixed(1)} kg</strong>
                  ・${formatWeight(rec.testWeight)}kg × ${rec.testReps}
                  ・${formatShortDateHK(rec.testedAt)}
                </div>
              </div>
              <div style="display:flex;gap:6px;flex-shrink:0;">
                <button class="btn btn-secondary btn-sm" type="button" data-load-test="${escapeHtml(exId)}">重測</button>
                <button class="btn btn-danger btn-sm" type="button" data-del-test="${escapeHtml(exId)}" aria-label="刪除基準">✕</button>
              </div>
            </div>
          `;
        }).join('');
      }
    }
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
    const mode = opts.mode || ex.mode || 'strength';
    const restSec = opts.restSec || getRememberedRest(ex);

    if (mode === 'cardio') {
      const prevSet = last && last.sets && last.sets[0];
      return {
        uid: `ex_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        exerciseId: ex.id,
        name: ex.name,
        enName: ex.enName || '',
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
        const dur = opts.durationSec ?? (prev ? prev.durationSec : (ex.defaultDurationSec || 45));
        sets.push({
          durationSec: dur,
          done: false
        });
      }
      return {
        uid: `ex_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        exerciseId: ex.id,
        name: ex.name,
        enName: ex.enName || '',
        muscle: ex.muscle,
        equipment: ex.equipment,
        type: ex.type,
        mode: 'timed',
        activeGoal: opts.goalKey || 'isometric',
        restSec,
        sets
      };
    }

    // Strength mode: prefer goal suggestedWeight (from e1RM/history) if provided, else last session, else defaultWeight
    const count = opts.sets || (ex.type === 'compound' ? 4 : 3);
    const sets = [];
    for (let i = 0; i < count; i++) {
      const prev = last && last.sets && (last.sets[i] || last.sets[last.sets.length - 1]);
      let weight;
      if (opts.weightSource === 'test' || opts.weightSource === 'history') {
        weight = Number(opts.suggestedWeight);
      } else if (prev) {
        weight = Number(prev.weight);
      } else if (opts.suggestedWeight !== undefined) {
        weight = Number(opts.suggestedWeight);
      } else {
        weight = ex.defaultWeight ?? 20;
      }
      const reps = opts.reps || (prev ? Number(prev.reps) : (ex.defaultReps || 10));
      sets.push({
        weight,
        reps,
        prevWeight: prev ? Number(prev.weight) : null,
        prevReps: prev ? Number(prev.reps) : null,
        tag: '',
        rir: '2',
        done: false,
        isPR: false
      });
    }

    return {
      uid: `ex_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      exerciseId: ex.id,
      name: ex.name,
      enName: ex.enName || '',
      muscle: ex.muscle,
      equipment: ex.equipment,
      type: ex.type,
      mode: 'strength',
      activeGoal: opts.goalKey || 'hypertrophy',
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

  function startWorkoutFromPlanItems(items, title, meta = {}) {
    const exercises = [];
    for (const item of items) {
      const ex = getExerciseById(item.exerciseId);
      if (!ex) continue;
      recordExerciseUsage(ex.id);
      exercises.push(createWorkoutExerciseEntry(ex, {
        mode: item.mode,
        sets: item.sets,
        reps: item.reps,
        restSec: item.restSec,
        durationSec: item.durationSec,
        durationMin: item.durationMin,
        incline: item.incline,
        speed: item.speed,
        suggestedWeight: item.suggestedWeight,
        weightSource: item.weightSource,
        goalKey: meta.goalKey || item.goalKey || 'hypertrophy'
      }));
    }

    state.activeWorkout = {
      id: `wk_${Date.now()}`,
      title: title || '今日訓練',
      startedAt: Date.now(),
      activeGoal: meta.goalKey || 'hypertrophy',
      progressionWeek: meta.weekNum || null,
      exercises
    };
    ui.expandedSetKey = null;
    ui.lastEditedSetByEx = {};
    saveState();
    startSessionClock();
    switchView('workout');
    renderWorkoutView();
    showToast(`已開始：${state.activeWorkout.title}`);
  }

  // ==================== Feature 1: One-Tap Sync All Sets ====================
  function syncSetToAll(exIdx, sourceSetIdx) {
    const wk = state.activeWorkout;
    if (!wk || !wk.exercises[exIdx]) return;
    const ex = wk.exercises[exIdx];
    const srcIdx = (sourceSetIdx !== undefined && sourceSetIdx !== null && ex.sets[sourceSetIdx])
      ? sourceSetIdx
      : (ui.lastEditedSetByEx[exIdx] !== undefined && ex.sets[ui.lastEditedSetByEx[exIdx]]
        ? ui.lastEditedSetByEx[exIdx]
        : Math.max(0, ex.sets.findIndex((s) => s.tag !== 'W')));

    const src = ex.sets[srcIdx];
    if (!src) return;

    const snapshot = JSON.stringify(wk);
    let changed = 0;

    if (ex.mode === 'strength') {
      ex.sets.forEach((s, i) => {
        if (i === srcIdx || s.done || s.tag === 'W') return;
        s.weight = src.weight;
        s.reps = src.reps;
        changed++;
      });
      if (changed === 0) {
        showToast('沒有其餘未完成且非熱身 (W) 的組別可套用');
        return;
      }
      saveState();
      renderWorkoutView();
      showUndoBar(`已將 ${formatWeight(src.weight)}kg × ${src.reps} 套用至其餘 ${changed} 組`, snapshot);
    } else if (ex.mode === 'timed') {
      ex.sets.forEach((s, i) => {
        if (i === srcIdx || s.done) return;
        s.durationSec = src.durationSec;
        changed++;
      });
      if (changed === 0) {
        showToast('沒有其餘未完成組別可套用');
        return;
      }
      saveState();
      renderWorkoutView();
      showUndoBar(`已將 ${src.durationSec} 秒套用至其餘 ${changed} 組`, snapshot);
    } else {
      showToast('有氧單組無需同步');
    }
  }

  // ==================== Feature 2.4: Instant Workout Goal Switcher ====================
  function applyGoalToWorkout(goalKey, targetExIdx = null) {
    const wk = state.activeWorkout;
    const cfg = GOAL_CONFIGS[goalKey];
    if (!wk || !cfg || cfg.mode !== 'strength') return;

    const snapshot = JSON.stringify(wk);
    const prevGlobalGoal = goalState.activeGoal;
    const weekMod = wk.progressionWeek && WEEK_CONFIGS[wk.progressionWeek]
      ? WEEK_CONFIGS[wk.progressionWeek]
      : WEEK_CONFIGS[1];

    let targetPct = cfg.basePct + weekMod.pctDelta;
    targetPct = weekMod.isDeload ? Math.max(0.45, targetPct) : clamp(targetPct, cfg.pctMin, cfg.pctMax);

    let updatedExCount = 0;
    let updatedSetCount = 0;

    wk.exercises.forEach((ex, idx) => {
      if (targetExIdx !== null && idx !== targetExIdx) return;
      if (ex.mode !== 'strength') return;

      const prevGoalKey = ex.activeGoal || wk.activeGoal || 'hypertrophy';
      const prevCfg = GOAL_CONFIGS[prevGoalKey] || GOAL_CONFIGS.hypertrophy;
      const prevBasePct = prevCfg.basePct || 0.75;

      const isComp = ex.type === 'compound';
      const targetReps = isComp ? cfg.compoundReps : cfg.isoReps;
      const targetRest = isComp ? cfg.compoundRest : cfg.isoRest;
      const eff = getEffectiveE1RM(ex.exerciseId);

      let exTouched = false;
      ex.sets.forEach((s) => {
        if (s.done || s.tag === 'W') return;
        if (eff.e1rm > 0) {
          s.weight = roundTo2_5(eff.e1rm * targetPct);
        } else if (Number(s.weight) > 0) {
          // Proportional conversion by goal intensity ratio (rounded to 2.5 kg)
          const ratio = targetPct / prevBasePct;
          s.weight = roundTo2_5(Number(s.weight) * ratio);
        }
        s.reps = targetReps;
        exTouched = true;
        updatedSetCount++;
      });

      ex.restSec = targetRest;
      ex.activeGoal = goalKey;
      if (exTouched) updatedExCount++;
    });

    if (targetExIdx === null) {
      wk.activeGoal = goalKey;
      goalState.activeGoal = goalKey;
      saveGoalState();
    }

    saveState();
    renderWorkoutView();

    const scopeText = targetExIdx !== null
      ? `${wk.exercises[targetExIdx].name}`
      : `${updatedExCount} 個重訓動作`;
    showUndoBar(`已切換「${cfg.label}」模式（${scopeText}・重算 ${updatedSetCount} 組）`, snapshot, targetExIdx === null ? prevGlobalGoal : null);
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
    const e1rm = calcEpley1RM(w, r);
    const isPR = (best.maxWeight > 0 && (w > best.maxWeight || e1rm > best.maxE1rm + 0.5));
    setObj.isPR = isPR;
    return isPR;
  }

  function renderWorkoutView() {
    const listEl = document.getElementById('workout-list');
    const stripEl = document.getElementById('workout-summary-strip');
    const goalBarEl = document.getElementById('workout-goal-bar');
    const bottomEl = document.getElementById('workout-bottom-controls');
    if (!listEl) return;

    const wk = state.activeWorkout;
    if (!wk) {
      if (stripEl) stripEl.classList.add('hidden');
      if (goalBarEl) goalBarEl.classList.add('hidden');
      if (bottomEl) {
        bottomEl.innerHTML = `
          <button id="open-picker-btn" class="btn btn-primary btn-block" type="button" style="grid-column: 1 / -1;">＋ 自由加入動作開始訓練</button>
        `;
      }
      listEl.innerHTML = `
        <div class="card workout-empty">
          <div class="workout-empty-icon">🏋️</div>
          <h2 class="section-title" style="margin-bottom: 6px;">尚未開始今日訓練</h2>
          <p class="section-subtitle" style="margin-bottom: 16px;">你可以去「智能計劃」生成快速或目標進程課表，或者直接點下方加入動作開操。</p>
          <button id="goto-planner-btn" class="btn btn-secondary" type="button">前往智能計劃</button>
        </div>
      `;
      return;
    }

    if (stripEl) stripEl.classList.remove('hidden');

    const hasStrengthExercises = wk.exercises.some((ex) => ex.mode === 'strength');
    if (goalBarEl) {
      goalBarEl.classList.toggle('hidden', !hasStrengthExercises);
      const activeWkGoal = wk.activeGoal || 'hypertrophy';
      document.querySelectorAll('[data-wk-goal]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.wkGoal === activeWkGoal);
      });
      const wkBadge = document.getElementById('wk-goal-week-badge');
      if (wkBadge) {
        if (wk.progressionWeek) {
          wkBadge.textContent = `進程 W${wk.progressionWeek}`;
          wkBadge.classList.remove('hidden');
        } else {
          wkBadge.classList.add('hidden');
        }
      }
    }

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
      const exMeta = getExerciseById(ex.exerciseId) || ex;
      const enName = ex.enName || exMeta.enName || '';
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
      const exGoal = ex.activeGoal || wk.activeGoal || 'hypertrophy';

      let quickBarHtml = '';
      if (ex.mode === 'strength') {
        quickBarHtml = `
          <div class="ex-quick-bar">
            <div class="ex-mini-goal-row" aria-label="單項目標切換">
              <button class="ex-mini-goal-btn ${exGoal === 'strength' ? 'active' : ''}" type="button" data-ex-goal="${exIdx}" data-goal="strength">肌力</button>
              <button class="ex-mini-goal-btn ${exGoal === 'hypertrophy' ? 'active' : ''}" type="button" data-ex-goal="${exIdx}" data-goal="hypertrophy">肌肥大</button>
              <button class="ex-mini-goal-btn ${exGoal === 'endurance' ? 'active' : ''}" type="button" data-ex-goal="${exIdx}" data-goal="endurance">肌耐力</button>
            </div>
            <button class="btn-sync-sm" type="button" data-sync-ex="${exIdx}" title="將目前組別重量次數套用到所有未完成非熱身組">套用全組</button>
          </div>
        `;
      } else if (ex.mode === 'timed') {
        quickBarHtml = `
          <div class="ex-quick-bar">
            <span class="badge badge-isometric">⏱ 計時／等長模式</span>
            <button class="btn-sync-sm" type="button" data-sync-ex="${exIdx}" title="將秒數同步至全部未完成組">套用全組</button>
          </div>
        `;
      }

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
            <div class="timed-set-row">
              <span class="set-tag-btn tabular" style="min-width:34px;display:inline-flex;align-items:center;justify-content:center;">${setIdx + 1}</span>
              <div style="text-align:center;font-size:16px;font-weight:800;" class="tabular">${s.durationSec}s</div>
              <button class="cardio-step-btn" type="button" data-timed-adj="${exIdx}_${setIdx}" data-delta="-5">−</button>
              <button class="cardio-step-btn" type="button" data-timed-adj="${exIdx}_${setIdx}" data-delta="5">+</button>
              <button class="hold-play-btn tabular" type="button" data-start-hold="${exIdx}_${setIdx}" aria-label="啟動第 ${setIdx + 1} 組撐住倒數">▶ 撐住</button>
              <button class="set-check-btn ${s.done ? 'done' : ''}" type="button" data-toggle-done="${exIdx}_${setIdx}" aria-label="完成第 ${setIdx + 1} 組">✓</button>
            </div>
          </div>
        `).join('');
      } else {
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
              <div style="margin-bottom: 10px;">
                <button class="btn-sync btn-block" type="button" data-sync-set="${key}">
                  ⚡ 套用全組（同步此重量與次數至其餘未完成組・跳過 W）
                </button>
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
            <div class="ex-card-head-left">
              ${renderExThumbHtml(exMeta, 44)}
              <div class="ex-card-head-text">
                <h3 class="ex-card-title">${escapeHtml(ex.name)}</h3>
                ${enName ? `<div class="ex-en-name">${escapeHtml(enName)}</div>` : ''}
                <div class="ex-card-badges">
                  <span class="badge">${escapeHtml(ex.muscle)}</span>
                  <span class="badge">${escapeHtml(ex.equipment)}</span>
                  ${renderTypeBadge(ex.type)}
                  ${prBadge}
                  ${volBadge}
                </div>
              </div>
            </div>
            <div class="ex-header-actions">
              <button class="pose-mini-btn" type="button" data-open-pose="${exIdx}" aria-label="開啟 ${escapeHtml(ex.name)} 本地姿勢分析" title="姿勢分析 (Form Check)">
                📐
              </button>
              <button class="btn btn-secondary btn-sm tabular" type="button" data-trigger-rest="${exIdx}" title="開始組間休息">
                ⏱ ${ex.restSec}s
              </button>
            </div>
          </div>

          ${quickBarHtml}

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

  // ==================== Exercise Detail Preview Modal ====================
  function openExerciseModal(exerciseId) {
    const ex = getExerciseById(exerciseId);
    if (!ex) return;
    ui.modalExerciseId = ex.id;

    const svgWrap = document.getElementById('ex-modal-svg-wrap');
    const titleEl = document.getElementById('ex-modal-title');
    const enEl = document.getElementById('ex-modal-en');
    const badgesEl = document.getElementById('ex-modal-badges');
    const cueEl = document.getElementById('ex-modal-cue');
    const e1rmRow = document.getElementById('ex-modal-e1rm-row');
    const testBtn = document.getElementById('ex-modal-test-btn');

    if (svgWrap) {
      svgWrap.innerHTML = typeof window.getExerciseIconSvg === 'function'
        ? window.getExerciseIconSvg(ex, 138)
        : '';
    }
    if (titleEl) titleEl.textContent = ex.name;
    if (enEl) enEl.textContent = ex.enName || `${ex.muscle}・${ex.equipment}`;

    if (badgesEl) {
      const goals = getExerciseGoals(ex);
      const goalBadges = goals.map((g) => {
        const cfg = GOAL_CONFIGS[g];
        return cfg ? `<span class="badge ${cfg.badgeCls}">適合：${cfg.label}</span>` : '';
      }).join('');
      badgesEl.innerHTML = `
        <span class="badge">${escapeHtml(ex.muscle)}</span>
        <span class="badge">${escapeHtml(ex.equipment)}</span>
        ${renderTypeBadge(ex.type)}
        ${goalBadges}
      `;
    }

    if (cueEl) {
      cueEl.textContent = ex.cue || '保持核心收緊、控制下放速度，專注目標肌群收縮。';
    }

    if (ex.mode === 'strength') {
      const eff = getEffectiveE1RM(ex.id);
      if (e1rmRow) {
        e1rmRow.textContent = eff.source === 'test'
          ? `已儲存 e1RM 基準：${eff.e1rm.toFixed(1)} kg（肌力 ${formatWeight(roundTo2_5(eff.e1rm * 0.85))}kg / 肌肥大 ${formatWeight(roundTo2_5(eff.e1rm * 0.75))}kg）`
          : eff.source === 'history'
            ? `歷史推算 e1RM：${eff.e1rm.toFixed(1)} kg`
            : '尚未建立 1RM 基準，可按下方前往肌力測試。';
      }
      if (testBtn) testBtn.classList.remove('hidden');
    } else {
      if (e1rmRow) e1rmRow.textContent = ex.mode === 'timed' ? '此動作為等長／計時撐住模式' : '此動作為有氧耐力模式';
      if (testBtn) testBtn.classList.add('hidden');
    }

    document.getElementById('exercise-detail-modal').classList.remove('hidden');
  }

  function closeExerciseModal() {
    document.getElementById('exercise-detail-modal').classList.add('hidden');
    ui.modalExerciseId = null;
  }

  // ==================== Floating Bottom Rest & Hold Countdown ====================
  function renderRestBar() {
    const bar = document.getElementById('rest-bar');
    const titleEl = document.getElementById('rest-bar-title');
    const digitsEl = document.getElementById('rest-bar-digits');
    const fillEl = document.getElementById('rest-progress-fill');
    const minusBtn = document.getElementById('rest-minus-btn');
    const plusBtn = document.getElementById('rest-plus-btn');
    const skipBtn = document.getElementById('rest-skip-btn');
    if (!bar) return;

    const rt = ui.restTimer;
    bar.classList.toggle('visible', rt.active);
    bar.classList.toggle('hold-mode', rt.active && rt.mode === 'hold');
    if (!rt.active) return;

    if (rt.mode === 'hold') {
      if (titleEl) titleEl.textContent = `⏱ 等長撐住・${rt.exerciseName}`;
      if (minusBtn) minusBtn.textContent = '−5s';
      if (plusBtn) plusBtn.textContent = '+5s';
      if (skipBtn) skipBtn.textContent = '完成撐住';
    } else {
      if (titleEl) titleEl.textContent = `組間休息・${rt.exerciseName}`;
      if (minusBtn) minusBtn.textContent = '−15s';
      if (plusBtn) plusBtn.textContent = '+15s';
      if (skipBtn) skipBtn.textContent = '跳過';
    }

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
    ui.restTimer.mode = 'rest';
    ui.restTimer.holdTargetExIdx = null;
    ui.restTimer.holdTargetSetIdx = null;
    renderRestBar();
  }

  function completeActiveHoldTimer() {
    const wk = state.activeWorkout;
    const exIdx = ui.restTimer.holdTargetExIdx;
    const setIdx = ui.restTimer.holdTargetSetIdx;
    let nextRestEx = null;

    if (wk && exIdx !== null && setIdx !== null && wk.exercises[exIdx] && wk.exercises[exIdx].sets[setIdx]) {
      nextRestEx = wk.exercises[exIdx];
      nextRestEx.sets[setIdx].done = true;
      saveState();
      renderWorkoutView();
    }

    stopRestTimer();
    playAlert('hiit_sprint');
    if (nextRestEx) {
      showToast(`撐住完成！開始組間休息 (${nextRestEx.restSec}s)`);
      startRestTimer(nextRestEx.exerciseId, nextRestEx.name, nextRestEx.restSec);
    } else {
      showToast('撐住時間到！');
    }
  }

  function startRestTimer(exerciseId, exerciseName, seconds) {
    unlockAudio();
    clearInterval(ui.restTimer.intervalId);
    const dur = Math.max(15, Number(seconds) || 90);
    ui.restTimer.active = true;
    ui.restTimer.mode = 'rest';
    ui.restTimer.exerciseId = exerciseId;
    ui.restTimer.exerciseName = exerciseName;
    ui.restTimer.holdTargetExIdx = null;
    ui.restTimer.holdTargetSetIdx = null;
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

  function startHoldTimer(exIdx, setIdx) {
    const wk = state.activeWorkout;
    if (!wk || !wk.exercises[exIdx] || !wk.exercises[exIdx].sets[setIdx]) return;
    const ex = wk.exercises[exIdx];
    const setObj = ex.sets[setIdx];

    unlockAudio();
    clearInterval(ui.restTimer.intervalId);
    const dur = Math.max(5, Number(setObj.durationSec) || 40);
    ui.restTimer.active = true;
    ui.restTimer.mode = 'hold';
    ui.restTimer.exerciseId = ex.exerciseId;
    ui.restTimer.exerciseName = `${ex.name} (第 ${setIdx + 1} 組)`;
    ui.restTimer.holdTargetExIdx = exIdx;
    ui.restTimer.holdTargetSetIdx = setIdx;
    ui.restTimer.totalSec = dur;
    ui.restTimer.remainingSec = dur;
    ui.restTimer.endAt = Date.now() + dur * 1000;
    playAlert('hiit_rest');
    renderRestBar();

    ui.restTimer.intervalId = setInterval(() => {
      const rem = (ui.restTimer.endAt - Date.now()) / 1000;
      if (rem <= 0) {
        completeActiveHoldTimer();
      } else {
        ui.restTimer.remainingSec = rem;
        renderRestBar();
      }
    }, 200);
  }

  function adjustRestTimer(dir) {
    const rt = ui.restTimer;
    if (!rt.active) return;
    const step = rt.mode === 'hold' ? 5 : 15;
    const deltaSec = dir * step;
    const newRem = Math.max(5, rt.remainingSec + deltaSec);
    const newTotal = Math.max(5, rt.totalSec + deltaSec);
    rt.remainingSec = newRem;
    rt.totalSec = Math.max(newTotal, newRem);
    rt.endAt = Date.now() + newRem * 1000;

    if (rt.mode === 'rest' && rt.exerciseId) {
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
    const cats = window.GYMLOG_CATEGORIES || ['常用/最近', '胸', '背', '腿', '臀', '肩', '手臂', '核心', '等長', '有氧'];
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
        'shoulder_db_lat_raise', 'arm_tricep_pushdown', 'arm_ez_curl', 'iso_wall_sit', 'cardio_incline_walk'
      ];
      const usedSet = new Set(used.map((e) => e.id));
      const extras = popularIds
        .map((id) => getExerciseById(id))
        .filter((e) => e && !usedSet.has(e.id));
      return [...used, ...extras];
    }
    if (ui.pickerCategory === '等長') {
      return all.filter((e) => getExerciseGoals(e).includes('isometric') || e.type === 'isometric');
    }
    return all.filter((e) => e.muscle === ui.pickerCategory);
  }

  function renderPickerList() {
    const listEl = document.getElementById('picker-list');
    const items = getFilteredPickerExercises();
    listEl.innerHTML = items.map((ex) => {
      const isSelected = ui.pickerSelected.has(ex.id);
      return `
        <div class="picker-row-wrap ${isSelected ? 'selected' : ''}">
          ${renderExThumbHtml(ex, 44)}
          <button class="picker-select-area" type="button" data-pick-ex="${escapeHtml(ex.id)}">
            <div style="min-width: 0; flex: 1;">
              <div style="font-size: 15px; font-weight: 700; margin-bottom: 2px;">${escapeHtml(ex.name)}</div>
              ${ex.enName ? `<div class="ex-en-name">${escapeHtml(ex.enName)}</div>` : ''}
              <div style="display: flex; gap: 5px; flex-wrap: wrap;">
                <span class="badge">${escapeHtml(ex.muscle)}</span>
                <span class="badge">${escapeHtml(ex.equipment)}</span>
                ${renderTypeBadge(ex.type)}
              </div>
            </div>
            <span class="picker-check">${isSelected ? '✓' : ''}</span>
          </button>
        </div>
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
        activeGoal: goalState.activeGoal === 'isometric' ? 'hypertrophy' : goalState.activeGoal,
        exercises: []
      };
      startSessionClock();
    }

    let added = 0;
    for (const id of ui.pickerSelected) {
      const ex = getExerciseById(id);
      if (!ex) continue;
      recordExerciseUsage(id);
      state.activeWorkout.exercises.push(createWorkoutExerciseEntry(ex, {
        goalKey: state.activeWorkout.activeGoal || 'hypertrophy'
      }));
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
        } else if (ex.mode === 'timed' && doneSets.length > 0) {
          const totalSec = doneSets.reduce((sum, s) => sum + (Number(s.durationSec) || 0), 0);
          detail = `${doneSets.length} 組・累計 ${totalSec}s`;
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

  // ==================== JSON Backup & Restore (Backwards Compatible) ====================
  function buildBackupPayload() {
    return JSON.stringify({
      app: 'GymLog',
      version: 2,
      exportedAt: new Date().toISOString(),
      data: state,
      goalsData: goalState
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

        if (parsed.goalsData && typeof parsed.goalsData === 'object') {
          const gDef = createDefaultGoalState();
          Object.assign(goalState, gDef, parsed.goalsData, {
            weekLogs: { ...gDef.weekLogs, ...(parsed.goalsData.weekLogs || {}) },
            tests: parsed.goalsData.tests || {}
          });
          saveGoalState();
        }

        renderRecoveryBanner();
        renderTemplates();
        renderGoalProgressionView();
        renderStrengthTestView();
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
      switchPlannerSubTab(ui.plannerSubTab);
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
    // Global click handler for Exercise SVG Icon Preview Modal
    document.addEventListener('click', (e) => {
      const previewBtn = e.target.closest('[data-preview-ex]');
      if (previewBtn) {
        e.stopPropagation();
        openExerciseModal(previewBtn.dataset.previewEx);
      }
    });

    // Exercise Detail Modal actions
    document.getElementById('ex-modal-close-btn').addEventListener('click', closeExerciseModal);
    document.getElementById('exercise-detail-modal').addEventListener('click', (e) => {
      if (e.target.id === 'exercise-detail-modal') closeExerciseModal();
    });
    document.getElementById('ex-modal-test-btn').addEventListener('click', () => {
      const id = ui.modalExerciseId;
      closeExerciseModal();
      if (id) jumpToStrengthTest(id);
    });

    // 3-Second Undo Button
    document.getElementById('undo-action-btn').addEventListener('click', executeUndo);

    // Bottom navigation
    document.querySelectorAll('.nav-tab').forEach((tab) => {
      tab.addEventListener('click', () => switchView(tab.dataset.view));
    });

    // Planner 3 Sub-Tabs
    document.getElementById('planner-subtabs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-planner-tab]');
      if (btn) switchPlannerSubTab(btn.dataset.plannerTab);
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

    // Rest & Hold Countdown Controls
    document.getElementById('rest-minus-btn').addEventListener('click', () => adjustRestTimer(-1));
    document.getElementById('rest-plus-btn').addEventListener('click', () => adjustRestTimer(1));
    document.getElementById('rest-skip-btn').addEventListener('click', () => {
      if (ui.restTimer.mode === 'hold') {
        completeActiveHoldTimer();
      } else {
        stopRestTimer();
      }
    });

    // ===== Quick Planner Controls =====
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
      startWorkoutFromPlanItems(ui.planner.preview, getCurrentPlanTitle(), { goalKey: 'hypertrophy' });
    });

    document.getElementById('save-template-btn').addEventListener('click', () => {
      if (ui.planner.preview.length === 0) return;
      const baseName = getCurrentPlanTitle();
      state.templates.unshift({
        id: `tpl_${Date.now()}`,
        name: baseName,
        items: ui.planner.preview.map((x) => ({ ...x }))
      });
      saveState();
      renderTemplates();
      showToast(`已儲存模板：${baseName}`);
    });

    document.getElementById('templates-list').addEventListener('click', (e) => {
      const loadBtn = e.target.closest('[data-load-tpl]');
      if (loadBtn) {
        const tpl = state.templates[Number(loadBtn.dataset.loadTpl)];
        if (tpl) startWorkoutFromPlanItems(tpl.items, tpl.name, { goalKey: tpl.goalKey || 'hypertrophy' });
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

    // ===== Goal Progression Sub-Tab Controls =====
    document.getElementById('goal-selector-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-goal-pick]');
      if (!btn) return;
      goalState.activeGoal = btn.dataset.goalPick;
      saveGoalState();
      generateGoalPlan();
      showToast(`已切換目標：${GOAL_CONFIGS[goalState.activeGoal].label}`);
    });

    document.getElementById('week-selector-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-week-pick]');
      if (!btn) return;
      goalState.week = Number(btn.dataset.weekPick);
      saveGoalState();
      refreshGoalPlanPrescriptions();
      showToast(`已切換至 ${WEEK_CONFIGS[goalState.week].title}`);
    });

    document.getElementById('reset-cycle-btn').addEventListener('click', () => {
      goalState.week = 1;
      goalState.weekLogs = { 1: 0, 2: 0, 3: 0, 4: 0 };
      saveGoalState();
      refreshGoalPlanPrescriptions();
      showToast('已重設 4 週進程週期至第 1 週');
    });

    document.getElementById('week-callout').addEventListener('click', (e) => {
      if (e.target.closest('#deload-retest-btn')) {
        switchPlannerSubTab('test');
      }
    });

    document.getElementById('goal-split-pills').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-goal-split]');
      if (!btn) return;
      ui.goalPlanner.split = btn.dataset.goalSplit;
      generateGoalPlan();
    });

    document.getElementById('goal-custom-muscles-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-gcmuscle]');
      if (!btn) return;
      const m = btn.dataset.gcmuscle;
      const list = ui.goalPlanner.customMuscles;
      const idx = list.indexOf(m);
      if (idx >= 0) {
        if (list.length > 1) list.splice(idx, 1);
      } else {
        if (list.length >= 2) list.shift();
        list.push(m);
      }
      generateGoalPlan();
    });

    document.getElementById('goal-duration-pills').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-goal-duration]');
      if (!btn) return;
      ui.goalPlanner.duration = Number(btn.dataset.goalDuration);
      generateGoalPlan();
    });

    document.getElementById('regenerate-goal-plan-btn').addEventListener('click', () => {
      generateGoalPlan();
      showToast(`已重新匹配${GOAL_CONFIGS[goalState.activeGoal].label}專屬動作`);
    });

    document.getElementById('goal-plan-preview-list').addEventListener('click', (e) => {
      const swapBtn = e.target.closest('[data-goal-swap-idx]');
      if (swapBtn) {
        swapGoalPlanItem(Number(swapBtn.dataset.goalSwapIdx));
        return;
      }
      const testLink = e.target.closest('[data-goto-test]');
      if (testLink) {
        jumpToStrengthTest(testLink.dataset.gotoTest);
      }
    });

    document.getElementById('start-goal-plan-btn').addEventListener('click', () => {
      if (ui.goalPlanner.preview.length === 0) generateGoalPlan();
      startWorkoutFromPlanItems(ui.goalPlanner.preview, getCurrentGoalPlanTitle(), {
        goalKey: goalState.activeGoal,
        weekNum: goalState.week
      });
    });

    document.getElementById('save-goal-template-btn').addEventListener('click', () => {
      if (ui.goalPlanner.preview.length === 0) return;
      const tplName = getCurrentGoalPlanTitle();
      state.templates.unshift({
        id: `tpl_${Date.now()}`,
        name: tplName,
        goalKey: goalState.activeGoal,
        items: ui.goalPlanner.preview.map((x) => ({ ...x }))
      });
      saveState();
      renderTemplates();
      showToast(`已儲存目標模板：${tplName}`);
    });

    // ===== Strength Test (1RM) Sub-Tab Controls =====
    document.getElementById('benchmark-pills').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-bench-ex]');
      if (!btn) return;
      const id = btn.dataset.benchEx;
      const ex = getExerciseById(id);
      ui.strengthTest.exerciseId = id;
      const saved = goalState.tests[id];
      if (saved) {
        ui.strengthTest.weight = saved.testWeight;
        ui.strengthTest.reps = saved.testReps;
      } else if (ex) {
        ui.strengthTest.weight = Math.max(10, ex.defaultWeight || 50);
        ui.strengthTest.reps = 6;
      }
      renderStrengthTestView();
    });

    document.getElementById('test-exercise-select').addEventListener('change', (e) => {
      const id = e.target.value;
      const ex = getExerciseById(id);
      ui.strengthTest.exerciseId = id;
      const saved = goalState.tests[id];
      if (saved) {
        ui.strengthTest.weight = saved.testWeight;
        ui.strengthTest.reps = saved.testReps;
      } else if (ex) {
        ui.strengthTest.weight = Math.max(10, ex.defaultWeight || 40);
        ui.strengthTest.reps = 6;
      }
      renderStrengthTestView();
    });

    document.querySelectorAll('[data-test-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.strengthTest.step = Number(btn.dataset.testStep);
        renderStrengthTestView();
      });
    });

    document.getElementById('test-weight-minus').addEventListener('click', () => {
      ui.strengthTest.weight = Math.max(2.5, Math.round((ui.strengthTest.weight - ui.strengthTest.step) * 100) / 100);
      renderStrengthTestView();
    });

    document.getElementById('test-weight-plus').addEventListener('click', () => {
      ui.strengthTest.weight = Math.min(500, Math.round((ui.strengthTest.weight + ui.strengthTest.step) * 100) / 100);
      renderStrengthTestView();
    });

    document.getElementById('test-reps-minus').addEventListener('click', () => {
      ui.strengthTest.reps = Math.max(1, ui.strengthTest.reps - 1);
      renderStrengthTestView();
    });

    document.getElementById('test-reps-plus').addEventListener('click', () => {
      ui.strengthTest.reps = Math.min(20, ui.strengthTest.reps + 1);
      renderStrengthTestView();
    });

    document.getElementById('save-e1rm-btn').addEventListener('click', () => {
      const id = ui.strengthTest.exerciseId;
      const ex = getExerciseById(id);
      const w = ui.strengthTest.weight;
      const r = ui.strengthTest.reps;
      const e1rm = calcEpley1RM(w, r);
      if (!id || e1rm <= 0) return;

      goalState.tests[id] = {
        e1rm,
        testWeight: w,
        testReps: r,
        testedAt: Date.now()
      };
      saveGoalState();
      renderStrengthTestView();
      if (ui.goalPlanner.preview.length > 0) refreshGoalPlanPrescriptions();
      showToast(`已儲存 ${ex ? ex.name : ''} e1RM：${e1rm.toFixed(1)} kg`);
    });

    document.getElementById('saved-tests-list').addEventListener('click', (e) => {
      const loadBtn = e.target.closest('[data-load-test]');
      if (loadBtn) {
        const id = loadBtn.dataset.loadTest;
        const rec = goalState.tests[id];
        ui.strengthTest.exerciseId = id;
        if (rec) {
          ui.strengthTest.weight = rec.testWeight;
          ui.strengthTest.reps = rec.testReps;
        }
        renderStrengthTestView();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const delBtn = e.target.closest('[data-del-test]');
      if (delBtn) {
        delete goalState.tests[delBtn.dataset.delTest];
        saveGoalState();
        renderStrengthTestView();
        showToast('已刪除該動作 1RM 基準');
      }
    });

    // ===== Workout View Instant Goal Bar =====
    document.getElementById('workout-goal-bar').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-wk-goal]');
      if (btn) applyGoalToWorkout(btn.dataset.wkGoal, null);
    });

    // ===== Workout View Event Delegation =====
    document.getElementById('workout-list').addEventListener('click', (e) => {
      const gotoPlanner = e.target.closest('#goto-planner-btn');
      if (gotoPlanner) {
        switchView('planner');
        return;
      }

      const wk = state.activeWorkout;
      if (!wk) return;

      // Per-exercise goal switch
      const exGoalBtn = e.target.closest('[data-ex-goal]');
      if (exGoalBtn) {
        applyGoalToWorkout(exGoalBtn.dataset.goal, Number(exGoalBtn.dataset.exGoal));
        return;
      }

      // Header quick sync all sets
      const syncExBtn = e.target.closest('[data-sync-ex]');
      if (syncExBtn) {
        const exIdx = Number(syncExBtn.dataset.syncEx);
        let srcSetIdx = null;
        if (ui.expandedSetKey && ui.expandedSetKey.startsWith(`${exIdx}_`)) {
          srcSetIdx = Number(ui.expandedSetKey.split('_')[1]);
        }
        syncSetToAll(exIdx, srcSetIdx);
        return;
      }

      // Expanded editor sync all sets
      const syncSetBtn = e.target.closest('[data-sync-set]');
      if (syncSetBtn) {
        const [exIdx, setIdx] = syncSetBtn.dataset.syncSet.split('_').map(Number);
        syncSetToAll(exIdx, setIdx);
        return;
      }

      // Isometric / Timed hold countdown button
      const holdBtn = e.target.closest('[data-start-hold]');
      if (holdBtn) {
        const [exIdx, setIdx] = holdBtn.dataset.startHold.split('_').map(Number);
        startHoldTimer(exIdx, setIdx);
        return;
      }

      const expandBtn = e.target.closest('[data-expand-set]');
      if (expandBtn) {
        const key = expandBtn.dataset.expandSet;
        const [exIdx, setIdx] = key.split('_').map(Number);
        ui.lastEditedSetByEx[exIdx] = setIdx;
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
        ui.lastEditedSetByEx[exIdx] = setIdx;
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
        ui.lastEditedSetByEx[exIdx] = setIdx;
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
        ui.lastEditedSetByEx[exIdx] = setIdx;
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
          startRestTimer(ex.exerciseId, ex.name, ex.restSec);
        } else {
          setObj.isPR = false;
        }
        saveState();
        renderWorkoutView();
        return;
      }

      const openPoseBtn = e.target.closest('[data-open-pose]');
      if (openPoseBtn) {
        const ex = wk.exercises[Number(openPoseBtn.dataset.openPose)];
        if (ex && window.GymLogPose && typeof window.GymLogPose.open === 'function') {
          const exMeta = getExerciseById(ex.exerciseId) || ex;
          window.GymLogPose.open({ exercise: exMeta });
        }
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
          ex.sets.push({ durationSec: last ? last.durationSec : 45, done: false });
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

    // Workout bottom buttons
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
      if (e.target.closest('[data-preview-ex]')) return;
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
      let mode = document.getElementById('custom-ex-mode').value;
      if (type === 'isometric') mode = 'timed';

      const suitableGoals = mode === 'cardio'
        ? ['endurance']
        : type === 'isometric'
          ? ['isometric']
          : type === 'compound'
            ? ['strength', 'hypertrophy']
            : ['hypertrophy', 'endurance'];

      const customEx = {
        id: `custom_${Date.now()}`,
        name,
        enName: 'Custom Exercise',
        muscle,
        secondary: [],
        equipment,
        type: mode === 'cardio' ? 'cardio' : type,
        mode,
        cue: '保持核心收緊、控制節奏，專注目標肌群發力。',
        suitableGoals,
        goalPriority: { strength: 7, hypertrophy: 7, endurance: 7, isometric: 7 },
        defaultSets: mode === 'cardio' ? 1 : (type === 'compound' ? 4 : 3),
        defaultReps: type === 'compound' ? 8 : 12,
        defaultWeight: 20,
        defaultRest: type === 'compound' ? 120 : (type === 'isometric' ? 50 : 75),
        defaultDurationMin: 20,
        defaultIncline: 10,
        defaultSpeed: 5.0,
        defaultDurationSec: 45
      };

      state.customExercises.push(customEx);
      saveState();
      nameInput.value = '';
      document.getElementById('custom-ex-form').classList.add('hidden');
      ui.pickerCategory = type === 'isometric' ? '等長' : muscle;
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

      // Track 4-week progression log cleanly in independent goalState
      const loggedWeek = wk.progressionWeek || goalState.week;
      if ([1, 2, 3, 4].includes(loggedWeek)) {
        goalState.weekLogs[loggedWeek] = (goalState.weekLogs[loggedWeek] || 0) + 1;
        saveGoalState();
      }

      state.activeWorkout = null;
      ui.expandedSetKey = null;
      hideUndoBar();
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

    // Offline Pose Analyzer Tools Entry
    const poseToolsBtn = document.getElementById('open-pose-tools-btn');
    if (poseToolsBtn) {
      poseToolsBtn.addEventListener('click', () => {
        if (window.GymLogPose && typeof window.GymLogPose.open === 'function') {
          window.GymLogPose.open({ mode: 'squat', exerciseName: '' });
        }
      });
    }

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
    generateGoalPlan();
    renderStrengthTestView();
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
