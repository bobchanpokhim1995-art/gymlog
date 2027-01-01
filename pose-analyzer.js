/* GymLog 純離線本地姿勢分析引擎 (MediaPipe PoseLandmarker — 零 CDN 依賴) */

const VENDOR_BUNDLE_URL = './vendor/mediapipe/vision_bundle.mjs';
const VENDOR_WASM_DIR = './vendor/mediapipe/wasm';
const VENDOR_MODEL_URL = './vendor/mediapipe/pose_landmarker_lite.task';

const MAX_CANVAS_WIDTH = 480;
const MAX_CANVAS_HEIGHT = 854;
const TARGET_FPS = 7;
const MAX_SAMPLED_FRAMES = 72;
const SEEK_TIMEOUT_MS = 1600;

const LM = {
  NOSE: 0,
  L_SHOULDER: 11, R_SHOULDER: 12,
  L_ELBOW: 13, R_ELBOW: 14,
  L_WRIST: 15, R_WRIST: 16,
  L_HIP: 23, R_HIP: 24,
  L_KNEE: 25, R_KNEE: 26,
  L_ANKLE: 27, R_ANKLE: 28,
  L_HEEL: 29, R_HEEL: 30,
  L_FOOT: 31, R_FOOT: 32
};

const SIDE_MAP = {
  left: {
    label: '左側自動偵測',
    shoulder: LM.L_SHOULDER,
    elbow: LM.L_ELBOW,
    wrist: LM.L_WRIST,
    hip: LM.L_HIP,
    knee: LM.L_KNEE,
    ankle: LM.L_ANKLE,
    foot: LM.L_FOOT
  },
  right: {
    label: '右側自動偵測',
    shoulder: LM.R_SHOULDER,
    elbow: LM.R_ELBOW,
    wrist: LM.R_WRIST,
    hip: LM.R_HIP,
    knee: LM.R_KNEE,
    ankle: LM.R_ANKLE,
    foot: LM.R_FOOT
  }
};

const poseState = {
  open: false,
  mode: 'squat',          // 'squat' | 'deadlift' | 'general'
  exerciseName: '',
  landmarker: null,
  delegate: null,
  initPromise: null,
  analyzing: false,
  cancelRequested: false,
  objectUrl: null,
  frames: [],             // [{ time, dataUrl, img, w, h, landmarks, metrics }]
  analysis: null,         // { bottomIdx, topIdx, feedback, summaryMetrics, keySnapshots }
  currentIdx: 0,
  playingSlow: false,
  playTimerId: null
};

// ==================== MediaPipe Offline Initialization ====================
async function initPoseLandmarker(onStatus) {
  if (poseState.landmarker) return poseState.landmarker;
  if (poseState.initPromise) return poseState.initPromise;

  poseState.initPromise = (async () => {
    if (onStatus) onStatus('載入本地姿勢模型中（首次需約 2–5 秒）...');
    const mp = await import(VENDOR_BUNDLE_URL);
    const { FilesetResolver, PoseLandmarker } = mp;
    const vision = await FilesetResolver.forVisionTasks(VENDOR_WASM_DIR);

    const buildOptions = (delegate) => ({
      baseOptions: {
        modelAssetPath: VENDOR_MODEL_URL,
        delegate
      },
      runningMode: 'IMAGE',
      numPoses: 1,
      minPoseDetectionConfidence: 0.35,
      minPosePresenceConfidence: 0.35,
      minTrackingConfidence: 0.35
    });

    try {
      const lm = await PoseLandmarker.createFromOptions(vision, buildOptions('GPU'));
      poseState.landmarker = lm;
      poseState.delegate = 'GPU';
      return lm;
    } catch (_gpuErr) {
      if (onStatus) onStatus('GPU 不可用，自動切換 CPU 本地運算...');
      const lm = await PoseLandmarker.createFromOptions(vision, buildOptions('CPU'));
      poseState.landmarker = lm;
      poseState.delegate = 'CPU';
      return lm;
    }
  })();

  try {
    return await poseState.initPromise;
  } catch (err) {
    poseState.initPromise = null;
    throw err;
  }
}

async function detectWithFallback(canvas) {
  let lm = await initPoseLandmarker();
  try {
    return lm.detect(canvas);
  } catch (err) {
    if (poseState.delegate === 'GPU') {
      // Automatic fallback from GPU to CPU if runtime inference fails on mobile WebGL
      try { lm.close(); } catch (_e) {}
      poseState.landmarker = null;
      poseState.initPromise = null;
      const mp = await import(VENDOR_BUNDLE_URL);
      const vision = await mp.FilesetResolver.forVisionTasks(VENDOR_WASM_DIR);
      lm = await mp.PoseLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: VENDOR_MODEL_URL,
          delegate: 'CPU'
        },
        runningMode: 'IMAGE',
        numPoses: 1,
        minPoseDetectionConfidence: 0.35,
        minPosePresenceConfidence: 0.35,
        minTrackingConfidence: 0.35
      });
      poseState.landmarker = lm;
      poseState.delegate = 'CPU';
      return lm.detect(canvas);
    }
    throw err;
  }
}

// ==================== Geometry & Biomechanical Angle Math ====================
function toPx(lm, w, h) {
  return {
    x: lm.x * w,
    y: lm.y * h,
    v: typeof lm.visibility === 'number' ? lm.visibility : 1
  };
}

function calcAngleDeg(a, b, c) {
  const bax = a.x - b.x;
  const bay = a.y - b.y;
  const bcx = c.x - b.x;
  const bcy = c.y - b.y;
  const mag1 = Math.hypot(bax, bay);
  const mag2 = Math.hypot(bcx, bcy);
  if (mag1 < 1e-4 || mag2 < 1e-4) return null;
  const cos = Math.max(-1, Math.min(1, (bax * bcx + bay * bcy) / (mag1 * mag2)));
  return Math.round((Math.acos(cos) * 180) / Math.PI);
}

function calcTorsoLeanDeg(shoulder, hip) {
  // Vector from hip -> shoulder compared against straight vertical upward (0, -1)
  const vx = shoulder.x - hip.x;
  const vy = shoulder.y - hip.y;
  const mag = Math.hypot(vx, vy);
  if (mag < 1e-4) return null;
  const cos = Math.max(-1, Math.min(1, (-vy) / mag));
  return Math.round((Math.acos(cos) * 180) / Math.PI);
}

function extractFrameMetrics(landmarks, w, h) {
  if (!landmarks || landmarks.length < 29) return null;

  const avgVis = (ids) => ids.reduce((s, id) => s + (landmarks[id]?.visibility ?? 0), 0) / ids.length;
  const leftVis = avgVis([LM.L_SHOULDER, LM.L_HIP, LM.L_KNEE, LM.L_ANKLE]);
  const rightVis = avgVis([LM.R_SHOULDER, LM.R_HIP, LM.R_KNEE, LM.R_ANKLE]);
  const sideKey = leftVis >= rightVis ? 'left' : 'right';
  const sideVis = Math.max(leftVis, rightVis);

  const map = SIDE_MAP[sideKey];
  const shoulder = toPx(landmarks[map.shoulder], w, h);
  const elbow = toPx(landmarks[map.elbow], w, h);
  const wrist = toPx(landmarks[map.wrist], w, h);
  const hip = toPx(landmarks[map.hip], w, h);
  const knee = toPx(landmarks[map.knee], w, h);
  const ankle = toPx(landmarks[map.ankle], w, h);

  const kneeAngle = calcAngleDeg(hip, knee, ankle);
  const hipAngle = calcAngleDeg(shoulder, hip, knee);
  const elbowAngle = calcAngleDeg(shoulder, elbow, wrist);
  const torsoLean = calcTorsoLeanDeg(shoulder, hip);

  const thighLen = Math.max(12, Math.hypot(hip.x - knee.x, hip.y - knee.y));
  // Positive when hip is below knee level (y increases downward)
  const hipBelowKneeRatio = (hip.y - knee.y) / thighLen;
  const hipKneeDeltaPx = Math.round(hip.y - knee.y);

  return {
    sideKey,
    sideLabel: map.label,
    sideVis,
    kneeAngle,
    hipAngle,
    elbowAngle,
    torsoLean,
    hipY: hip.y,
    kneeY: knee.y,
    hipBelowKneeRatio,
    hipKneeDeltaPx,
    pts: { shoulder, elbow, wrist, hip, knee, ankle }
  };
}

// ==================== Canvas Skeleton & Angle Overlay Renderer ====================
function drawPillLabel(ctx, text, x, y, borderColor, canvasW, canvasH) {
  ctx.save();
  ctx.font = '700 12px -apple-system, BlinkMacSystemFont, "PingFang HK", sans-serif';
  const padX = 7;
  const boxH = 22;
  const textW = ctx.measureText(text).width;
  const boxW = textW + padX * 2;

  const bx = Math.max(6, Math.min(canvasW - boxW - 6, x));
  const by = Math.max(6, Math.min(canvasH - boxH - 6, y));

  ctx.fillStyle = 'rgba(8, 10, 14, 0.84)';
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.5;

  const r = 6;
  ctx.beginPath();
  ctx.moveTo(bx + r, by);
  ctx.lineTo(bx + boxW - r, by);
  ctx.quadraticCurveTo(bx + boxW, by, bx + boxW, by + r);
  ctx.lineTo(bx + boxW, by + boxH - r);
  ctx.quadraticCurveTo(bx + boxW, by + boxH, bx + boxW - r, by + boxH);
  ctx.lineTo(bx + r, by + boxH);
  ctx.quadraticCurveTo(bx, by + boxH, bx, by + boxH - r);
  ctx.lineTo(bx, by + r);
  ctx.quadraticCurveTo(bx, by, bx + r, by);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#F5F7FA';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, bx + padX, by + boxH / 2 + 0.5);
  ctx.restore();
}

function drawSegment(ctx, p1, p2, color, width = 4) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
  ctx.lineWidth = width + 3;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
}

function drawJointDot(ctx, pt, color, radius = 5.5) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, radius + 2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, radius * 0.45, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();
}

function renderAnnotatedFrame(canvas, frame, mode) {
  if (!canvas || !frame) return;
  const ctx = canvas.getContext('2d');
  canvas.width = frame.w;
  canvas.height = frame.h;

  ctx.clearRect(0, 0, frame.w, frame.h);
  if (frame.img) {
    ctx.drawImage(frame.img, 0, 0, frame.w, frame.h);
  }

  const m = frame.metrics;
  const lms = frame.landmarks;
  if (!m || !lms) {
    drawPillLabel(ctx, '此格未偵測到完整側面人體骨架', 12, 12, '#FF9F0A', frame.w, frame.h);
    return;
  }

  // Draw secondary (farther) side subtly for 3D depth context
  const oppKey = m.sideKey === 'left' ? 'right' : 'left';
  const opp = SIDE_MAP[oppKey];
  const oS = toPx(lms[opp.shoulder], frame.w, frame.h);
  const oH = toPx(lms[opp.hip], frame.w, frame.h);
  const oK = toPx(lms[opp.knee], frame.w, frame.h);
  const oA = toPx(lms[opp.ankle], frame.w, frame.h);
  ctx.save();
  ctx.strokeStyle = 'rgba(155, 163, 176, 0.38)';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(oS.x, oS.y);
  ctx.lineTo(oH.x, oH.y);
  ctx.lineTo(oK.x, oK.y);
  ctx.lineTo(oA.x, oA.y);
  ctx.stroke();
  ctx.restore();

  const { shoulder, elbow, wrist, hip, knee, ankle } = m.pts;

  // Squat mode: horizontal dashed reference line through knee level
  if (mode === 'squat') {
    ctx.save();
    ctx.setLineDash([7, 5]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = m.hipBelowKneeRatio >= -0.04 ? '#30D158' : '#FF9F0A';
    ctx.beginPath();
    ctx.moveTo(0, knee.y);
    ctx.lineTo(frame.w, knee.y);
    ctx.stroke();
    ctx.restore();

    drawPillLabel(
      ctx,
      '膝水平線',
      8,
      knee.y - 26,
      m.hipBelowKneeRatio >= -0.04 ? '#30D158' : '#FF9F0A',
      frame.w,
      frame.h
    );
  }

  // Draw vertical reference line from hip upward (subtle) to show torso lean visually
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
  const torsoLen = Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y);
  ctx.beginPath();
  ctx.moveTo(hip.x, hip.y);
  ctx.lineTo(hip.x, Math.max(8, hip.y - torsoLen));
  ctx.stroke();
  ctx.restore();

  // Primary active-side neon skeleton lines
  drawSegment(ctx, shoulder, hip, '#30D158', 4.2);     // Torso (Emerald)
  drawSegment(ctx, hip, knee, '#32ADE6', 4.2);         // Thigh (Cyan)
  drawSegment(ctx, knee, ankle, '#32ADE6', 4.2);       // Shin (Cyan)
  drawSegment(ctx, shoulder, elbow, '#A8E6CF', 3.2);   // Upper arm
  drawSegment(ctx, elbow, wrist, '#A8E6CF', 3.2);      // Forearm

  // Primary joint dots
  drawJointDot(ctx, shoulder, '#30D158', 5.5);
  drawJointDot(ctx, hip, '#FF9F0A', 6.5);
  drawJointDot(ctx, knee, '#32ADE6', 6.5);
  drawJointDot(ctx, ankle, '#32ADE6', 5);
  drawJointDot(ctx, elbow, '#A8E6CF', 4.8);
  drawJointDot(ctx, wrist, '#A8E6CF', 4.2);

  // Real-time joint angle callout pills positioned cleanly near joints
  const offsetDir = shoulder.x >= hip.x ? 12 : -106;
  if (m.kneeAngle !== null) {
    drawPillLabel(ctx, `膝 ${m.kneeAngle}°`, knee.x + 12, knee.y - 10, '#32ADE6', frame.w, frame.h);
  }
  if (m.hipAngle !== null) {
    drawPillLabel(ctx, `髖 ${m.hipAngle}°`, hip.x - 84, hip.y - 14, '#FF9F0A', frame.w, frame.h);
  }
  if (m.torsoLean !== null) {
    const midX = (shoulder.x + hip.x) / 2;
    const midY = (shoulder.y + hip.y) / 2;
    drawPillLabel(ctx, `軀幹前傾 ${m.torsoLean}°`, midX + offsetDir, midY - 12, '#30D158', frame.w, frame.h);
  }
  if (mode === 'general' && m.elbowAngle !== null) {
    drawPillLabel(ctx, `肘 ${m.elbowAngle}°`, elbow.x + 10, elbow.y - 24, '#A8E6CF', frame.w, frame.h);
  }
}

function generateAnnotatedSnapshotDataUrl(frame, mode) {
  const c = document.createElement('canvas');
  renderAnnotatedFrame(c, frame, mode);
  return c.toDataURL('image/jpeg', 0.82);
}

// ==================== Mode-Specific Biomechanical Analysis ====================
function evaluateFramesForMode(frames, mode) {
  const validIndices = [];
  frames.forEach((f, idx) => {
    if (f.metrics && f.metrics.kneeAngle !== null && f.metrics.hipAngle !== null) {
      validIndices.push(idx);
    }
  });

  if (validIndices.length === 0) {
    return {
      valid: false,
      bottomIdx: 0,
      topIdx: 0,
      summaryMetrics: [],
      feedback: [
        {
          level: 'warn',
          text: '⚠️ 未能喺影片中偵測到清晰全身側面骨架。請確保光線充足、成個人由頭到腳入鏡，並由正側面 90° 拍攝。'
        }
      ],
      disclaimer: '',
      keySnapshots: []
    };
  }

  let bottomIdx = validIndices[0];
  let topIdx = validIndices[0];

  if (mode === 'squat') {
    // Deepest squat: smallest kneeAngle (tie-break by lowest hip = largest hipY)
    for (const idx of validIndices) {
      const cur = frames[idx].metrics;
      const bestB = frames[bottomIdx].metrics;
      const scoreCur = (180 - cur.kneeAngle) * 1.3 + cur.hipBelowKneeRatio * 60;
      const scoreBest = (180 - bestB.kneeAngle) * 1.3 + bestB.hipBelowKneeRatio * 60;
      if (scoreCur > scoreBest) bottomIdx = idx;

      const bestT = frames[topIdx].metrics;
      if (cur.hipAngle + cur.kneeAngle > bestT.hipAngle + bestT.kneeAngle) topIdx = idx;
    }

    const b = frames[bottomIdx].metrics;
    const t = frames[topIdx].metrics;
    const depthPassed = b.hipBelowKneeRatio >= -0.04 || b.kneeAngle <= 95;
    const depthLabel = b.hipBelowKneeRatio >= 0.03
      ? '低過膝水平'
      : b.hipBelowKneeRatio >= -0.04 || b.kneeAngle <= 95
        ? '達平行水平'
        : '高於膝水平';

    const feedback = [];
    if (depthPassed) {
      feedback.push({ level: 'ok', text: `✅ 深度達標（已過水平・最低膝角 ${b.kneeAngle}°）` });
    } else {
      feedback.push({ level: 'warn', text: `⚠️ 深度略淺（未到平行，最低膝角 ${b.kneeAngle}°，可嘗試微微再坐低少少）` });
    }

    if (b.torsoLean > 52) {
      feedback.push({ level: 'warn', text: `⚠️ 上身前傾較多（${b.torsoLean}°），留意核心收緊、胸口挺直，或檢查腳踝活動度` });
    } else if (b.torsoLean >= 30) {
      feedback.push({ level: 'ok', text: `✅ 軀幹傾角自然穩定（前傾 ${b.torsoLean}°）` });
    } else {
      feedback.push({ level: 'ok', text: `✅ 上身保持非常直立（前傾 ${b.torsoLean}°，高槓／前蹲姿勢）` });
    }

    if (t.hipAngle >= 165) {
      feedback.push({ level: 'ok', text: `✅ 頂點站直鎖定完整（最高髖角 ${t.hipAngle}°）` });
    } else {
      feedback.push({ level: 'warn', text: `⚠️ 頂點站直略欠（最高髖角 ${t.hipAngle}°），起身時夾緊臀部完全企直` });
    }

    return {
      valid: true,
      bottomIdx,
      topIdx,
      sideLabel: b.sideLabel,
      summaryMetrics: [
        { label: '最低點膝角', value: `${b.kneeAngle}°`, accent: depthPassed ? 'green' : 'orange' },
        { label: '最低點髖角', value: `${b.hipAngle}°`, accent: '' },
        { label: '軀幹前傾角', value: `${b.torsoLean}°`, accent: b.torsoLean > 52 ? 'orange' : 'green' },
        { label: '深蹲深度', value: depthLabel, accent: depthPassed ? 'green' : 'orange' }
      ],
      feedback,
      disclaimer: '',
      keySnapshots: [
        {
          title: `深蹲最低點定格 (${frames[bottomIdx].time.toFixed(1)}s)`,
          idx: bottomIdx,
          dataUrl: generateAnnotatedSnapshotDataUrl(frames[bottomIdx], mode)
        }
      ]
    };
  }

  if (mode === 'deadlift') {
    // Deepest hinge: smallest hipAngle (tie-break by largest torsoLean)
    for (const idx of validIndices) {
      const cur = frames[idx].metrics;
      const bestB = frames[bottomIdx].metrics;
      const scoreCur = (180 - cur.hipAngle) * 1.4 + cur.torsoLean * 0.6;
      const scoreBest = (180 - bestB.hipAngle) * 1.4 + bestB.torsoLean * 0.6;
      if (scoreCur > scoreBest) bottomIdx = idx;

      const bestT = frames[topIdx].metrics;
      if (cur.hipAngle - cur.torsoLean * 0.4 > bestT.hipAngle - bestT.torsoLean * 0.4) topIdx = idx;
    }

    const b = frames[bottomIdx].metrics;
    const t = frames[topIdx].metrics;

    const feedback = [];
    if (b.kneeAngle < 115) {
      feedback.push({
        level: 'warn',
        text: `⚠️ 屈膝偏多（最低膝角 ${b.kneeAngle}°，似深蹲多過屈髖），試下屁股再向後推、保持小腿接近垂直`
      });
    } else {
      feedback.push({
        level: 'ok',
        text: `✅ 屈髖啟動比例良好（膝角 ${b.kneeAngle}°・屈髖角 ${b.hipAngle}°），有效針對臀腿後側鏈`
      });
    }

    feedback.push({
      level: 'info',
      text: `ℹ️ 最低點軀幹前傾 ${b.torsoLean}°，拉起前請收緊背闊肌、核心撐實以保持脊柱中立。`
    });

    if (t.hipAngle >= 168) {
      feedback.push({ level: 'ok', text: `✅ 頂點伸髖鎖定完整（最高髖角 ${t.hipAngle}°）` });
    } else if (t.hipAngle < 160) {
      feedback.push({ level: 'warn', text: `⚠️ 頂點未完全伸直鎖定（最高髖角 ${t.hipAngle}°），收緊臀部企直` });
    } else {
      feedback.push({ level: 'info', text: `ℹ️ 頂點接近鎖定（最高髖角 ${t.hipAngle}°），起身頂點可再輕輕夾臀鎖定` });
    }

    return {
      valid: true,
      bottomIdx,
      topIdx,
      sideLabel: b.sideLabel,
      summaryMetrics: [
        { label: '最低屈髖角', value: `${b.hipAngle}°`, accent: '' },
        { label: '最低膝關節角', value: `${b.kneeAngle}°`, accent: b.kneeAngle < 115 ? 'orange' : 'green' },
        { label: '最低軀幹傾角', value: `${b.torsoLean}°`, accent: '' },
        { label: '頂點鎖定髖角', value: `${t.hipAngle}°`, accent: t.hipAngle >= 168 ? 'green' : 'orange' }
      ],
      feedback,
      disclaimer: '2D 骨架線無法精準偵測微細腰椎圓背，請配合下方最低點定格圖肉眼確認背脊是否平直。',
      keySnapshots: [
        {
          title: `屈髖最低點 (${frames[bottomIdx].time.toFixed(1)}s)`,
          idx: bottomIdx,
          dataUrl: generateAnnotatedSnapshotDataUrl(frames[bottomIdx], mode)
        },
        {
          title: `頂點鎖定 (${frames[topIdx].time.toFixed(1)}s)`,
          idx: topIdx,
          dataUrl: generateAnnotatedSnapshotDataUrl(frames[topIdx], mode)
        }
      ]
    };
  }

  // General joint angle mode
  let minKnee = 180, minHip = 180, minElbow = 180, maxLean = 0;
  for (const idx of validIndices) {
    const cur = frames[idx].metrics;
    if (cur.kneeAngle < minKnee) minKnee = cur.kneeAngle;
    if (cur.hipAngle < minHip) minHip = cur.hipAngle;
    if (cur.elbowAngle !== null && cur.elbowAngle < minElbow) minElbow = cur.elbowAngle;
    if (cur.torsoLean > maxLean) maxLean = cur.torsoLean;

    const bestB = frames[bottomIdx].metrics;
    const sumCur = cur.kneeAngle + cur.hipAngle + (cur.elbowAngle ?? 180);
    const sumBestB = bestB.kneeAngle + bestB.hipAngle + (bestB.elbowAngle ?? 180);
    if (sumCur < sumBestB) bottomIdx = idx;

    const bestT = frames[topIdx].metrics;
    const sumBestT = bestT.kneeAngle + bestT.hipAngle + (bestT.elbowAngle ?? 180);
    if (sumCur > sumBestT) topIdx = idx;
  }

  return {
    valid: true,
    bottomIdx,
    topIdx,
    sideLabel: frames[bottomIdx].metrics.sideLabel,
    summaryMetrics: [
      { label: '最小膝角', value: `${minKnee}°`, accent: '' },
      { label: '最小髖角', value: `${minHip}°`, accent: '' },
      { label: '最小肘角', value: `${minElbow}°`, accent: '' },
      { label: '最大軀幹傾角', value: `${maxLean}°`, accent: '' }
    ],
    feedback: [
      {
        level: 'ok',
        text: `✅ 已完成全片 ${validIndices.length} 幀關節追蹤，可用下方時間軸拉桿逐格檢查膝、髖、肘與軀幹發力角度。`
      }
    ],
    disclaimer: '建議喺光線充足、正側面 90° 拍攝，關節角度量度會最準確。',
    keySnapshots: [
      {
        title: `最大屈曲位 (${frames[bottomIdx].time.toFixed(1)}s)`,
        idx: bottomIdx,
        dataUrl: generateAnnotatedSnapshotDataUrl(frames[bottomIdx], mode)
      }
    ]
  };
}

// ==================== Video Frame Extraction (iOS Safari Safe) ====================
function loadImageFromDataUrl(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = dataUrl;
  });
}

function waitVideoMetadata(video) {
  return new Promise((resolve, reject) => {
    if (video.readyState >= 1 && video.videoWidth > 0 && Number.isFinite(video.duration)) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      cleanup();
      if (video.videoWidth > 0) resolve();
      else reject(new Error('讀取影片中繼資料超時，請確認影片格式（支援 MP4 / MOV）'));
    }, 8000);

    const onMeta = () => {
      if (video.videoWidth > 0) {
        cleanup();
        resolve();
      }
    };
    const onErr = () => {
      cleanup();
      reject(new Error('無法解碼此影片檔案，請改用 iPhone 相機拍攝嘅 MP4 / MOV 影片'));
    };
    const cleanup = () => {
      clearTimeout(timer);
      video.removeEventListener('loadedmetadata', onMeta);
      video.removeEventListener('loadeddata', onMeta);
      video.removeEventListener('error', onErr);
    };

    video.addEventListener('loadedmetadata', onMeta);
    video.addEventListener('loadeddata', onMeta);
    video.addEventListener('error', onErr);
  });
}

function seekVideoSafe(video, targetTime) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      // Wait 1 paint frame so iOS Safari decodes the frame into GPU texture cleanly
      requestAnimationFrame(() => resolve());
    };
    const onSeeked = () => finish();
    const timer = setTimeout(finish, SEEK_TIMEOUT_MS);

    video.addEventListener('seeked', onSeeked, { once: true });
    try {
      video.currentTime = targetTime;
    } catch (_err) {
      finish();
    }
  });
}

async function analyzeVideoFile(file) {
  if (!file || poseState.analyzing) return;

  stopSlowPlayback();
  poseState.analyzing = true;
  poseState.cancelRequested = false;
  poseState.frames = [];
  poseState.analysis = null;

  setProgressUI(true, 4, '準備本地 MediaPipe 引擎...');
  toggleResultsSection(false);

  const video = document.getElementById('pose-hidden-video');
  if (poseState.objectUrl) {
    URL.revokeObjectURL(poseState.objectUrl);
    poseState.objectUrl = null;
  }

  try {
    // 1. Initialize local offline PoseLandmarker
    await initPoseLandmarker((msg) => setProgressUI(true, 10, msg));
    if (poseState.cancelRequested) return;

    // 2. Load video metadata into iOS-safe hidden <video>
    setProgressUI(true, 16, '載入影片畫格（自動縮放防記憶體溢出）...');
    poseState.objectUrl = URL.createObjectURL(file);
    video.src = poseState.objectUrl;
    video.load();
    await waitVideoMetadata(video);

    // Kick iOS Safari decoder cleanly if readyState < 2
    if (video.readyState < 2) {
      try {
        await video.play();
        video.pause();
      } catch (_e) {
        // Autoplay restriction ignored; seek still decodes on iOS
      }
    }

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    const rawW = video.videoWidth || 480;
    const rawH = video.videoHeight || 640;

    // Downsample offscreen canvas to max width 480px (prevent iPhone 4K MOV OOM crash)
    let scale = Math.min(1, MAX_CANVAS_WIDTH / rawW, MAX_CANVAS_HEIGHT / rawH);
    const outW = Math.max(2, Math.round(rawW * scale) & ~1);
    const outH = Math.max(2, Math.round(rawH * scale) & ~1);

    const offscreen = document.createElement('canvas');
    offscreen.width = outW;
    offscreen.height = outH;
    const offCtx = offscreen.getContext('2d', { willReadFrequently: true });

    const sampleCount = Math.min(MAX_SAMPLED_FRAMES, Math.max(8, Math.ceil(duration * TARGET_FPS)));
    const safeEnd = Math.max(0.02, duration - 0.04);

    const collected = [];

    for (let i = 0; i < sampleCount; i++) {
      if (poseState.cancelRequested) break;
      const t = sampleCount === 1 ? 0 : (i / (sampleCount - 1)) * safeEnd;
      await seekVideoSafe(video, t);
      if (poseState.cancelRequested) break;

      offCtx.drawImage(video, 0, 0, outW, outH);
      const res = await detectWithFallback(offscreen);
      const lms = res && res.landmarks && res.landmarks[0] ? res.landmarks[0] : null;
      const metrics = extractFrameMetrics(lms, outW, outH);

      const dataUrl = offscreen.toDataURL('image/jpeg', 0.72);
      const img = await loadImageFromDataUrl(dataUrl);

      collected.push({
        time: t,
        w: outW,
        h: outH,
        dataUrl,
        img,
        landmarks: lms,
        metrics
      });

      const pct = Math.min(98, Math.round(18 + ((i + 1) / sampleCount) * 80));
      setProgressUI(true, pct, `分析緊骨架：${pct}%（第 ${i + 1}/${sampleCount} 格・${poseState.delegate || 'LOCAL'}）`);
      await new Promise((r) => requestAnimationFrame(r));
    }

    if (poseState.cancelRequested) return;

    poseState.frames = collected;
    setProgressUI(true, 100, '計算關節角度與動作評語...');
    recomputeAndRenderResults();
    setProgressUI(false, 100, '');
  } catch (err) {
    setProgressUI(false, 0, '');
    showPoseStatusError(err && err.message ? err.message : '分析失敗，請再試一次。');
  } finally {
    poseState.analyzing = false;
  }
}

// ==================== UI Rendering & Interactive Scrubber ====================
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function setProgressUI(visible, pct, label) {
  const wrap = document.getElementById('pose-progress-wrap');
  const fill = document.getElementById('pose-progress-fill');
  const text = document.getElementById('pose-progress-text');
  const errBox = document.getElementById('pose-error-box');
  if (errBox && visible) errBox.classList.add('hidden');
  if (wrap) wrap.classList.toggle('hidden', !visible);
  if (fill) fill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
  if (text && label !== undefined) text.textContent = label;
}

function showPoseStatusError(msg) {
  const errBox = document.getElementById('pose-error-box');
  if (!errBox) return;
  errBox.textContent = `❌ ${msg}`;
  errBox.classList.remove('hidden');
}

function toggleResultsSection(show) {
  const res = document.getElementById('pose-results-section');
  if (res) res.classList.toggle('hidden', !show);
}

function updateModePillsUI() {
  document.querySelectorAll('[data-pose-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.poseMode === poseState.mode);
  });
}

function renderScrubberFrame(idx) {
  if (poseState.frames.length === 0) return;
  const clamped = Math.max(0, Math.min(poseState.frames.length - 1, idx));
  poseState.currentIdx = clamped;

  const frame = poseState.frames[clamped];
  const canvas = document.getElementById('pose-review-canvas');
  renderAnnotatedFrame(canvas, frame, poseState.mode);

  const scrubber = document.getElementById('pose-scrubber');
  if (scrubber) {
    scrubber.max = String(Math.max(0, poseState.frames.length - 1));
    scrubber.value = String(clamped);
  }

  const metaEl = document.getElementById('pose-frame-meta');
  if (metaEl) {
    const sideStr = frame.metrics ? `・${frame.metrics.sideLabel}` : '・未偵測骨架';
    const keyTag = poseState.analysis && poseState.analysis.valid
      ? (clamped === poseState.analysis.bottomIdx
        ? ' [最低點]'
        : clamped === poseState.analysis.topIdx
          ? ' [頂點]'
          : '')
      : '';
    metaEl.textContent = `第 ${clamped + 1} / ${poseState.frames.length} 格・${frame.time.toFixed(2)}s${sideStr}${keyTag}`;
  }
}

function recomputeAndRenderResults() {
  if (poseState.frames.length === 0) return;
  const analysis = evaluateFramesForMode(poseState.frames, poseState.mode);
  poseState.analysis = analysis;

  toggleResultsSection(true);
  renderScrubberFrame(analysis.valid ? analysis.bottomIdx : 0);

  // Summary Metrics Grid
  const metricsEl = document.getElementById('pose-metrics-grid');
  if (metricsEl) {
    metricsEl.innerHTML = analysis.summaryMetrics.map((item) => {
      const colorStyle = item.accent === 'green'
        ? 'color: var(--green);'
        : item.accent === 'orange'
          ? 'color: var(--orange);'
          : '';
      return `
        <div class="stat-tile">
          <div class="stat-tile-val tabular" style="${colorStyle}">${escapeHtml(item.value)}</div>
          <div class="stat-tile-label">${escapeHtml(item.label)}</div>
        </div>
      `;
    }).join('');
  }

  // Cantonese Feedback List
  const fbEl = document.getElementById('pose-feedback-list');
  if (fbEl) {
    fbEl.innerHTML = analysis.feedback.map((fb) => `
      <div class="pose-fb-item pose-fb-${fb.level}">${escapeHtml(fb.text)}</div>
    `).join('');
  }

  // Honest 2D Disclaimer
  const discEl = document.getElementById('pose-disclaimer');
  if (discEl) {
    if (analysis.disclaimer) {
      discEl.textContent = `※ ${analysis.disclaimer}`;
      discEl.classList.remove('hidden');
    } else {
      discEl.classList.add('hidden');
    }
  }

  // Keyframe Snapshots (Bottom / Top)
  const snapEl = document.getElementById('pose-snapshots-grid');
  if (snapEl) {
    if (analysis.keySnapshots.length === 0) {
      snapEl.innerHTML = '';
    } else {
      snapEl.className = `pose-snapshots-grid ${analysis.keySnapshots.length > 1 ? 'two-col' : ''}`;
      snapEl.innerHTML = analysis.keySnapshots.map((snap) => `
        <button class="pose-snap-card" type="button" data-snap-jump="${snap.idx}">
          <img src="${snap.dataUrl}" alt="${escapeHtml(snap.title)}" class="pose-snap-img">
          <span class="pose-snap-cap tabular">${escapeHtml(snap.title)}</span>
        </button>
      `).join('');
    }
  }
}

function stopSlowPlayback() {
  clearInterval(poseState.playTimerId);
  poseState.playTimerId = null;
  poseState.playingSlow = false;
  const playBtn = document.getElementById('pose-play-slow');
  if (playBtn) {
    playBtn.textContent = '▶ 慢鏡 0.5x';
    playBtn.classList.remove('btn-orange');
    playBtn.classList.add('btn-primary');
  }
}

function toggleSlowPlayback() {
  if (poseState.frames.length < 2) return;
  if (poseState.playingSlow) {
    stopSlowPlayback();
    return;
  }

  poseState.playingSlow = true;
  const playBtn = document.getElementById('pose-play-slow');
  if (playBtn) {
    playBtn.textContent = '⏸ 暫停慢鏡';
    playBtn.classList.remove('btn-primary');
    playBtn.classList.add('btn-orange');
  }

  // 0.5x playback speed relative to ~7fps sampling (~280ms per frame)
  poseState.playTimerId = setInterval(() => {
    if (!poseState.open || poseState.frames.length === 0) {
      stopSlowPlayback();
      return;
    }
    const next = (poseState.currentIdx + 1) % poseState.frames.length;
    renderScrubberFrame(next);
  }, 280);
}

// ==================== Sheet Open / Close & Mode Auto-Detection ====================
function inferModeFromExercise(exercise) {
  if (!exercise) return 'squat';
  const hay = `${exercise.id || ''} ${exercise.name || ''} ${exercise.enName || ''}`.toLowerCase();
  if (/deadlift|rdl|硬舉|羅馬尼亞|hyperextension|背屈伸/.test(hay)) {
    return 'deadlift';
  }
  if (/squat|深蹲|分腿蹲|弓箭步|lunge|腿推|leg_press|wall_sit|靠牆/.test(hay)) {
    return 'squat';
  }
  return 'general';
}

function openPoseAnalyzer(opts = {}) {
  const mode = opts.mode || (opts.exercise ? inferModeFromExercise(opts.exercise) : poseState.mode || 'squat');
  poseState.mode = ['squat', 'deadlift', 'general'].includes(mode) ? mode : 'squat';
  poseState.exerciseName = (opts.exercise && opts.exercise.name) || opts.exerciseName || '';
  poseState.open = true;

  const titleEl = document.getElementById('pose-sheet-title');
  if (titleEl) {
    titleEl.textContent = poseState.exerciseName
      ? `📐 姿勢檢測・${poseState.exerciseName}`
      : '📐 本地姿勢分析 (免上網)';
  }

  updateModePillsUI();
  if (poseState.frames.length > 0) {
    recomputeAndRenderResults();
  }

  document.getElementById('pose-backdrop').classList.add('open');
  document.getElementById('pose-sheet').classList.add('open');
}

function closePoseAnalyzer() {
  stopSlowPlayback();
  poseState.cancelRequested = true;
  poseState.open = false;
  document.getElementById('pose-backdrop').classList.remove('open');
  document.getElementById('pose-sheet').classList.remove('open');
}

// ==================== Synthetic Canvas Self-Test (Offline Inference Verification) ====================
async function runSelfTest() {
  const t0 = performance.now();
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 420;
  const ctx = c.getContext('2d');
  // Draw high-contrast clean background + simple person silhouette for inference pipeline check
  ctx.fillStyle = '#18202C';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#E8EDF5';
  ctx.beginPath();
  ctx.arc(170, 85, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#E8EDF5';
  ctx.lineWidth = 20;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(165, 115);
  ctx.lineTo(135, 220);
  ctx.lineTo(205, 250);
  ctx.lineTo(185, 365);
  ctx.stroke();

  const res = await detectWithFallback(c);
  const elapsedMs = Math.round(performance.now() - t0);
  return {
    ok: true,
    delegate: poseState.delegate,
    elapsedMs,
    landmarksCount: res && res.landmarks && res.landmarks[0] ? res.landmarks[0].length : 0
  };
}

// ==================== Bind Modal Events ====================
function bindPoseEvents() {
  const backdrop = document.getElementById('pose-backdrop');
  const closeBtn = document.getElementById('pose-close-btn');
  const modeBar = document.getElementById('pose-mode-bar');
  const pickBtn = document.getElementById('pose-pick-video-btn');
  const fileInput = document.getElementById('pose-video-input');
  const scrubber = document.getElementById('pose-scrubber');
  const jumpBottom = document.getElementById('pose-jump-bottom');
  const jumpTop = document.getElementById('pose-jump-top');
  const playSlow = document.getElementById('pose-play-slow');
  const snapGrid = document.getElementById('pose-snapshots-grid');
  const selfTestBtn = document.getElementById('pose-selftest-btn');
  const engineStatusEl = document.getElementById('pose-engine-status');

  if (selfTestBtn) {
    selfTestBtn.addEventListener('click', async () => {
      selfTestBtn.disabled = true;
      if (engineStatusEl) engineStatusEl.textContent = '⏳ 載入本地 WASM 與模型並執行測試推論...';
      try {
        const res = await runSelfTest();
        if (engineStatusEl) {
          engineStatusEl.textContent = `✅ 本地離線模型就緒（${res.delegate}・畫布推論 ${res.elapsedMs}ms・無需上網）`;
          engineStatusEl.style.color = 'var(--green)';
        }
      } catch (err) {
        if (engineStatusEl) {
          engineStatusEl.textContent = `❌ 模型初始化失敗：${err && err.message ? err.message : '未知錯誤'}`;
          engineStatusEl.style.color = 'var(--red)';
        }
      } finally {
        selfTestBtn.disabled = false;
      }
    });
  }

  if (backdrop) backdrop.addEventListener('click', closePoseAnalyzer);
  if (closeBtn) closeBtn.addEventListener('click', closePoseAnalyzer);

  if (modeBar) {
    modeBar.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pose-mode]');
      if (!btn) return;
      poseState.mode = btn.dataset.poseMode;
      updateModePillsUI();
      if (poseState.frames.length > 0) {
        recomputeAndRenderResults();
      }
    });
  }

  if (pickBtn && fileInput) {
    pickBtn.addEventListener('click', () => {
      fileInput.value = '';
      fileInput.click();
    });
    fileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) analyzeVideoFile(file);
    });
  }

  if (scrubber) {
    scrubber.addEventListener('input', (e) => {
      stopSlowPlayback();
      renderScrubberFrame(Number(e.target.value));
    });
  }

  if (jumpBottom) {
    jumpBottom.addEventListener('click', () => {
      stopSlowPlayback();
      if (poseState.analysis) renderScrubberFrame(poseState.analysis.bottomIdx);
    });
  }

  if (jumpTop) {
    jumpTop.addEventListener('click', () => {
      stopSlowPlayback();
      if (poseState.analysis) renderScrubberFrame(poseState.analysis.topIdx);
    });
  }

  if (playSlow) {
    playSlow.addEventListener('click', toggleSlowPlayback);
  }

  if (snapGrid) {
    snapGrid.addEventListener('click', (e) => {
      const card = e.target.closest('[data-snap-jump]');
      if (!card) return;
      stopSlowPlayback();
      renderScrubberFrame(Number(card.dataset.snapJump));
      const canvas = document.getElementById('pose-review-canvas');
      if (canvas) canvas.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bindPoseEvents);
} else {
  bindPoseEvents();
}

window.GymLogPose = {
  open: openPoseAnalyzer,
  close: closePoseAnalyzer,
  inferModeFromExercise,
  init: initPoseLandmarker,
  runSelfTest,
  getState: () => ({
    open: poseState.open,
    mode: poseState.mode,
    delegate: poseState.delegate,
    framesCount: poseState.frames.length,
    modelLoaded: Boolean(poseState.landmarker)
  })
};
