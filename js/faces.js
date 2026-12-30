// MediaPipe Face Landmarker (478 점 + 블렌드셰이프) → 보정 마스크 / 워프 / 액션 인식
import { FaceLandmarker, HandLandmarker, ImageSegmenter, FilesetResolver } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const HAND_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const SEG_MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
let filesetP = null;
const fileset = () => (filesetP ||= FilesetResolver.forVisionTasks(WASM));
async function create(Task, opts) {
  const fs = await fileset();
  try { return await Task.createFromOptions(fs, { ...opts, baseOptions: { ...opts.baseOptions, delegate: 'GPU' } }); }
  catch { return await Task.createFromOptions(fs, { ...opts, baseOptions: { ...opts.baseOptions, delegate: 'CPU' } }); }
}
const toCanvas = (p, vw, vh, crop, W, H) => [(1 - (p.x * vw - crop.x) / crop.w) * W, ((p.y * vh - crop.y) / crop.h) * H];

/** 손 추적 (필요한 필터가 켜졌을 때만 로드) */
export class HandTracker {
  constructor() { this.model = null; this.hands = []; this.lastTs = -1; this.loading = null; }
  ensure() { return (this.loading ||= create(HandLandmarker, { baseOptions: { modelAssetPath: HAND_MODEL }, runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 }).then((m) => (this.model = m))); }
  detect(video, crop, W, H) {
    if (!this.model || video.readyState < 2) return this.hands;
    let ts = performance.now(); if (ts <= this.lastTs) ts = this.lastTs + 1; this.lastTs = ts;
    let res; try { res = this.model.detectForVideo(video, ts); } catch { return this.hands; }
    const vw = video.videoWidth, vh = video.videoHeight;
    this.hands = (res.landmarks || []).map((lm) => {
      const pts = lm.map((p) => toCanvas(p, vw, vh, crop, W, H));
      const palm = [0, 5, 9, 13, 17].reduce((a, k) => [a[0] + pts[k][0] / 5, a[1] + pts[k][1] / 5], [0, 0]);
      return { pts, palm, size: dist(pts[0], pts[9]) };
    }).sort((a, b) => a.palm[0] - b.palm[0]);
    return this.hands;
  }
}

/** 사람 영역(셀피 세그멘테이션): 눈이 어깨·머리에 쌓이는 필터용 */
export class Segmenter {
  constructor() { this.model = null; this.mask = null; this.mw = 0; this.mh = 0; this.lastTs = -1; this.loading = null; }
  ensure() { return (this.loading ||= create(ImageSegmenter, { baseOptions: { modelAssetPath: SEG_MODEL }, runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false }).then((m) => (this.model = m))); }
  update(video) {
    if (!this.model || video.readyState < 2) return;
    let ts = performance.now(); if (ts <= this.lastTs) ts = this.lastTs + 1; this.lastTs = ts;
    try {
      this.model.segmentForVideo(video, ts, (r) => {
        const m = r.confidenceMasks?.[0]; if (!m) return;
        this.mw = m.width; this.mh = m.height;
        const a = m.getAsFloat32Array(); if (!this.mask || this.mask.length !== a.length) this.mask = new Float32Array(a.length);
        this.mask.set(a); r.close?.();
      });
    } catch {}
  }
  /** 캔버스 좌표 → 사람일 확률 0~1 */
  sampler(video, crop, W, H) {
    if (!this.mask) return null;
    const { mask, mw, mh } = this, vw = video.videoWidth, vh = video.videoHeight;
    return (x, y) => {
      const vx = (crop.x + (1 - x / W) * crop.w) / vw, vy = (crop.y + (y / H) * crop.h) / vh;
      if (vx < 0 || vx >= 1 || vy < 0 || vy >= 1) return 0;
      return mask[Math.floor(vy * mh) * mw + Math.floor(vx * mw)];
    };
  }
}

// 메시 인덱스 (MediaPipe canonical face mesh)
const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const EYE_R = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7];
const EYE_L = [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249];
const BROW_R = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46];
const BROW_L = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276];
const LIPS = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
// GPUPixel thinFace의 (턱선 → 코) 쌍을 478점 메시에 대응. 광대는 거의 건드리지 않고 아래턱 위주로 → 깎은 티 안 나게
const SLIM_PAIRS = [
  [93, 6, 0.15], [323, 6, 0.15],
  [132, 197, 0.4], [361, 197, 0.4],
  [58, 195, 0.75], [288, 195, 0.75],
  [172, 5, 1.0], [397, 5, 1.0],
  [136, 4, 0.9], [365, 4, 0.9],
  [150, 1, 0.55], [379, 1, 0.55],
  [152, 1, 0.12],
];
const avg = (...ps) => [ps.reduce((s, q) => s + q[0], 0) / ps.length, ps.reduce((s, q) => s + q[1], 0) / ps.length];

export class FaceTracker {
  constructor() {
    this.landmarker = null;
    this.faces = [];        // [{pts:[[x,y]...] (출력 px), bs:{name:score}, box}]
    this.prev = [];
    this.lastTs = -1;
  }
  async init() {
    const fileset = await FilesetResolver.forVisionTasks(WASM);
    const opts = (delegate) => ({
      baseOptions: { modelAssetPath: MODEL, delegate },
      runningMode: 'VIDEO', numFaces: 2,
      outputFaceBlendshapes: true,
      minFaceDetectionConfidence: 0.5, minFacePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    try { this.landmarker = await FaceLandmarker.createFromOptions(fileset, opts('GPU')); }
    catch { this.landmarker = await FaceLandmarker.createFromOptions(fileset, opts('CPU')); }
  }
  /** video 프레임 → 출력 캔버스 좌표(거울)로 변환된 얼굴들 */
  detect(video, crop, W, H) {
    if (!this.landmarker || video.readyState < 2) return this.faces;
    let ts = performance.now();
    if (ts <= this.lastTs) ts = this.lastTs + 1;
    this.lastTs = ts;
    let res;
    try { res = this.landmarker.detectForVideo(video, ts); } catch { return this.faces; }
    const vw = video.videoWidth, vh = video.videoHeight;
    const out = [];
    (res.faceLandmarks || []).forEach((lm, fi) => {
      const pts = lm.map((p) => [
        (1 - (p.x * vw - crop.x) / crop.w) * W,
        ((p.y * vh - crop.y) / crop.h) * H,
      ]);
      const bs = {};
      const cats = res.faceBlendshapes?.[fi]?.categories || [];
      for (const c of cats) bs[c.categoryName] = c.score;
      out.push({ pts, bs, raw: lm });
    });
    out.sort((a, b) => a.pts[1][0] - b.pts[1][0]);
    // 떨림 방지: 움직임이 작을수록 강하게 평활 (적응형 EMA)
    out.forEach((f, i) => {
      const pv = this.prev[i];
      if (pv && pv.pts.length === f.pts.length) {
        const fw = dist(f.pts[234], f.pts[454]) || 1;
        let m = 0;
        for (const k of [1, 152, 234, 454, 10]) m += dist(f.pts[k], pv.pts[k]);
        m /= 5 * fw;
        const a = Math.min(1, Math.max(0.3, m * 28));
        f.pts = f.pts.map((p, k) => [pv.pts[k][0] + (p[0] - pv.pts[k][0]) * a, pv.pts[k][1] + (p[1] - pv.pts[k][1]) * a]);
      }
      f.box = metrics(f.pts);
    });
    this.prev = out;
    this.faces = out;
    return out;
  }
}

export function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

function metrics(pts) {
  const w = dist(pts[234], pts[454]);
  const h = dist(pts[10], pts[152]);
  const cx = (pts[234][0] + pts[454][0]) / 2;
  const cy = (pts[10][1] + pts[152][1]) / 2;
  return { w, h, cx, cy };
}

function poly(ctx, pts, idx) {
  ctx.beginPath();
  idx.forEach((k, i) => (i ? ctx.lineTo(pts[k][0], pts[k][1]) : ctx.moveTo(pts[k][0], pts[k][1])));
  ctx.closePath();
}

/** 마스크 캔버스: R 피부, G 팔자, B 얼굴(넓게, 조명/플래시용) */
export class MaskPainter {
  constructor(W, H, scale = 0.25) {
    this.W = W; this.H = H; this.s = scale;
    const mk = () => { const c = document.createElement('canvas'); c.width = Math.round(W * scale); c.height = Math.round(H * scale); return c; };
    this.out = mk(); this.r = mk(); this.g = mk(); this.b = mk();
    this.hasFilter = 'filter' in this.out.getContext('2d');
  }
  paint(faces) {
    const s = this.s;
    const ctxs = [this.r, this.g, this.b].map((c) => { const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); x.setTransform(s, 0, 0, s, 0, 0); return x; });
    const [R, G, B] = ctxs;
    for (const f of faces) {
      const p = f.pts, { w, h, cx, cy } = f.box;
      // 피부: 얼굴 윤곽 - 눈/눈썹/입술
      R.globalCompositeOperation = 'source-over';
      R.fillStyle = '#f00'; poly(R, p, OVAL); R.fill();
      R.globalCompositeOperation = 'destination-out';
      R.fillStyle = R.strokeStyle = '#000'; R.lineJoin = 'round'; R.lineCap = 'round';
      for (const e of [EYE_R, EYE_L]) { poly(R, p, e); R.lineWidth = w * 0.035; R.fill(); R.stroke(); }
      for (const b of [BROW_R, BROW_L]) { poly(R, p, b); R.lineWidth = w * 0.045; R.fill(); R.stroke(); }
      poly(R, p, LIPS); R.lineWidth = w * 0.03; R.fill(); R.stroke();
      // 팔자: 콧방울 → 입꼬리 바깥쪽 곡선
      G.strokeStyle = '#0f0'; G.lineCap = 'round'; G.lineWidth = w * 0.075;
      for (const [ala, mouth] of [[98, 61], [327, 291]]) {
        const sx = Math.sign(p[ala][0] - p[1][0]) || 1;
        const S = [p[ala][0] + sx * w * 0.035, p[ala][1] - h * 0.005];
        const E = [p[mouth][0] + sx * w * 0.045, p[mouth][1] + h * 0.03];
        const C = [(S[0] + E[0]) / 2 + sx * w * 0.045, (S[1] + E[1]) / 2];
        G.beginPath(); G.moveTo(S[0], S[1]); G.quadraticCurveTo(C[0], C[1], E[0], E[1]); G.stroke();
      }
      // 얼굴 넓게 (방사형 그라데이션 타원)
      B.save(); B.translate(cx, cy); B.scale(w * 0.85, h * 0.85);
      const gr = B.createRadialGradient(0, 0, 0, 0, 0, 1);
      gr.addColorStop(0, 'rgba(0,0,255,1)'); gr.addColorStop(0.55, 'rgba(0,0,255,.85)'); gr.addColorStop(1, 'rgba(0,0,255,0)');
      B.fillStyle = gr; B.beginPath(); B.arc(0, 0, 1, 0, Math.PI * 2); B.fill(); B.restore();
    }
    const o = this.out.getContext('2d');
    o.globalCompositeOperation = 'source-over';
    o.fillStyle = '#000'; o.fillRect(0, 0, this.out.width, this.out.height);
    o.globalCompositeOperation = 'lighter';
    if (this.hasFilter) o.filter = 'blur(1.5px)';
    o.drawImage(this.r, 0, 0); o.drawImage(this.g, 0, 0);
    o.filter = 'none';
    o.drawImage(this.b, 0, 0);
    o.globalCompositeOperation = 'source-over';
    return this.out;
  }
}

/**
 * 보정값(0~1, 눈썹은 -1~1) → 셰이더 워프 연산 목록
 * 최대치도 "티 안 나는" 범위로 잡고, 슬라이더로 미세하게 올리는 구조
 */
export function buildOps(faces, v) {
  const ops = [];
  for (const f of faces) {
    const p = f.pts, { w, h, cx, cy } = f.box;
    if (v.slim > 0) {
      for (const [o, t, wgt] of SLIM_PAIRS) ops.push({ o: p[o], t: p[t], delta: 0.024 * v.slim * wgt, radius: dist(p[o], p[t]), type: 0 });
    }
    if (v.midface > 0) {
      // 중안부: 눈을 코 쪽으로 살짝 내리고, 코끝은 아주 조금만 올림
      const axis = [p[2][0] - p[168][0], p[2][1] - p[168][1]]; const L = Math.hypot(axis[0], axis[1]) || 1;
      for (const [a, b] of [[33, 133], [263, 362]]) {
        const e = avg(p[a], p[b]); const ew = dist(p[a], p[b]);
        ops.push({ o: e, t: [e[0] + axis[0], e[1] + axis[1]], delta: 0.1 * v.midface, radius: ew * 1.45, type: 0 });
      }
      ops.push({ o: p[2], t: p[168], delta: 0.05 * v.midface, radius: L * 1.5, type: 1 });
    }
    if (v.small > 0) ops.push({ o: [cx, cy + h * 0.05], delta: 0.045 * v.small, radius: h * 0.95, type: 2 });
    if (v.browThick || v.browAngle) {
      for (const [ins, outs, all] of [[[107, 55], [70, 46], BROW_R], [[336, 285], [300, 276], BROW_L]]) {
        const inner = avg(p[ins[0]], p[ins[1]]), outer = avg(p[outs[0]], p[outs[1]]);
        const c = avg(...all.map((k) => p[k]));
        const L = dist(inner, outer) || 1; const u = [(outer[0] - inner[0]) / L, (outer[1] - inner[1]) / L];
        if (v.browThick) ops.push({ o: c, t: u, delta: 0.4 * v.browThick, radius: L * 0.75, type: 3, extra: L * 0.42 });
        if (v.browAngle) {
          // +: 눈썹 꼬리가 올라감 / -: 일자·처진 눈썹. 화면 좌우 눈썹 방향에 맞춰 부호 결정
          const ang = -Math.sign(u[0]) * v.browAngle * (7 * Math.PI / 180);
          ops.push({ o: inner, t: c, delta: ang, radius: L * 0.95, type: 4 });
        }
      }
    }
  }
  return ops;
}

/** 얼굴 액션 인식: 연속 프레임 유지 시간을 재서 오작동을 줄임 */
export class ActionDetector {
  constructor() { this.hold = {}; this.cool = 0; }
  update(faces, dt, extra = {}) {
    const fired = new Set();
    const cond = { blow: false, smile: false, wink: false, tilt: false, aah: false, brow: false };
    for (const f of faces) {
      const b = f.bs;
      const g = (k) => b[k] || 0;
      const pucker = g('mouthPucker'), funnel = g('mouthFunnel'), jaw = g('jawOpen');
      if ((pucker > 0.55 || funnel > 0.3 || g('cheekPuff') > 0.35) && jaw < 0.4) cond.blow = true;
      if (extra.micBlow && (pucker > 0.18 || funnel > 0.12)) cond.blow = true;
      if ((g('mouthSmileLeft') + g('mouthSmileRight')) / 2 > 0.55) cond.smile = true;
      const bl = g('eyeBlinkLeft'), br = g('eyeBlinkRight');
      if ((bl > 0.5 && br < 0.25) || (br > 0.5 && bl < 0.25)) cond.wink = true;
      if (jaw > 0.5) cond.aah = true;
      if (g('browInnerUp') > 0.55 || (g('browOuterUpLeft') + g('browOuterUpRight')) / 2 > 0.5) cond.brow = true;
      const a = f.pts[33], c = f.pts[263];
      const roll = Math.atan2(c[1] - a[1], c[0] - a[0]) * 180 / Math.PI;
      const r = Math.abs(roll) > 90 ? 180 - Math.abs(roll) : Math.abs(roll);
      if (r > 13) cond.tilt = true;
    }
    if (extra.micBlow && faces.length === 0) cond.blow = true;
    const need = { blow: 0.28, smile: 0.4, wink: 0.15, tilt: 0.35, aah: 0.3, brow: 0.35 };
    for (const k in cond) {
      this.hold[k] = cond[k] ? (this.hold[k] || 0) + dt : 0;
      if (this.hold[k] >= need[k] && this.hold[k] - dt < need[k]) fired.add(k);
    }
    return { fired, cond };
  }
}

/** 마이크 '후~' 감지: 바람 소리는 넓은 대역의 큰 에너지 */
export class MicBlow {
  constructor() { this.on = false; this.level = 0; this.blowing = false; }
  async start() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    this.stream = stream;
    this.ac = new (window.AudioContext || window.webkitAudioContext)();
    const srcNode = this.ac.createMediaStreamSource(stream);
    this.an = this.ac.createAnalyser(); this.an.fftSize = 1024;
    srcNode.connect(this.an);
    this.buf = new Float32Array(this.an.fftSize);
    this.freq = new Uint8Array(this.an.frequencyBinCount);
    this.on = true;
  }
  stop() { this.on = false; this.stream?.getTracks().forEach((t) => t.stop()); this.ac?.close(); }
  update() {
    if (!this.on) return false;
    this.an.getFloatTimeDomainData(this.buf);
    let s = 0; for (const v of this.buf) s += v * v;
    const rms = Math.sqrt(s / this.buf.length);
    this.an.getByteFrequencyData(this.freq);
    let lo = 0, hi = 0;
    for (let i = 1; i < 24; i++) lo += this.freq[i];
    for (let i = 60; i < 200; i++) hi += this.freq[i];
    const broad = hi / 140 > 60 && lo / 23 > 120;
    this.level = this.level * 0.7 + rms * 0.3;
    this.blowing = this.level > 0.08 && broad;
    return this.blowing;
  }
}
