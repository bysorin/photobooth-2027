// Photo Booth 2027 — 경량판: 2027(손바닥 6 · 7) 효과 하나 + 얼굴 보정 + 색감 + 가로 4컷 사진 / 영상 촬영
import { BeautyRenderer } from './beauty.js';
import { FaceTracker, MaskPainter, buildOps, HandTracker } from './faces.js';
import { LAYOUTS, SINGLE, THEMES, renderFrame, placeholder } from './frames.js';
import { YearEffect, STYLES, stylePreview } from './year.js';
import { t, getLang, collectStatic, applyLang } from './i18n.js';

const W = 768, H = 480;             // 맥북 화면과 같은 16:10
const CLIP_FPS = 12, CLIP_SEC = 3;  // 움직이는 네컷: 셔터 직전 3초
const MAX_REC = 60;                 // 영상 촬영 최대 길이(초)
const $ = (id) => document.getElementById(id);

const TONES = [{ id: 0, name: '원본' }, { id: 1, name: '맥북 웜' }, { id: 2, name: '흑백 화보' }];
const LANGS = [{ id: 'ko', name: '한' }, { id: 'en', name: 'EN' }];
const TIMERS = [{ id: 3, name: '3초' }, { id: 5, name: '5초' }, { id: 7, name: '7초' }];
const MODES = [{ id: 'photo', name: '4컷 사진' }, { id: 'video', name: '영상' }];
const BEAUTY = [
  { id: 'smooth', name: '피부 보정', def: 40 },
  { id: 'light', name: '조명 보정', def: 40 },
  { id: 'fold', name: '팔자주름', def: 35 },
  { id: 'midface', name: '중안부 축소', def: 30, sub: ['', '눈 위치를 살짝 아래로'] },
  { id: 'slim', name: '갸름한 얼굴', def: 25 },
  { id: 'small', name: '얼굴 작게', def: 20 },
  { id: 'browThick', name: '눈썹 두께', def: 0, bi: true, sub: ['얇게', '두껍게'] },
  { id: 'browAngle', name: '눈썹 각도', def: 0, bi: true, sub: ['처지게', '올라가게'] },
];
const COLORS = [
  { id: '#ffffff', name: '화이트' }, { id: '#1d1d1f', name: '블랙' }, { id: '#d8322a', name: '레드' }, { id: '#ff9dbb', name: '핑크' },
  { id: '#b9a3e3', name: '보라' }, { id: '#8fc1ee', name: '하늘' }, { id: '#ffd866', name: '노랑' }, { id: '#7fae7a', name: '그린' },
];
const LAYOUT_ICONS = {
  strip: '<svg viewBox="0 0 18 14"><rect x="5" y="0" width="8" height="2.8" rx=".6"/><rect x="5" y="3.7" width="8" height="2.8" rx=".6"/><rect x="5" y="7.4" width="8" height="2.8" rx=".6"/><rect x="5" y="11.1" width="8" height="2.8" rx=".6"/></svg>',
  grid: '<svg viewBox="0 0 18 14"><rect x="1.5" y="1" width="7" height="5.6" rx=".8"/><rect x="9.5" y="1" width="7" height="5.6" rx=".8"/><rect x="1.5" y="7.4" width="7" height="5.6" rx=".8"/><rect x="9.5" y="7.4" width="7" height="5.6" rx=".8"/></svg>',
  row: '<svg viewBox="0 0 18 14"><rect x="0" y="5" width="3.8" height="4" rx=".6"/><rect x="4.7" y="5" width="3.8" height="4" rx=".6"/><rect x="9.4" y="5" width="3.8" height="4" rx=".6"/><rect x="14.1" y="5" width="3.8" height="4" rx=".6"/></svg>',
};

// 사용자 설정은 이 브라우저에만 기억 (없어도 정상 동작)
const store = {
  get(k, d) { try { const v = localStorage.getItem('pb2027:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('pb2027:' + k, JSON.stringify(v)); } catch {} },
};

const year = new YearEffect();
Object.assign(year, store.get('year', {}));
if (!/^#[0-9a-f]{6}$/i.test(year.color)) year.color = '#ffffff';
const state = {
  mode: 'photo', yearOn: true, tone: 1, theme: store.get('theme', 'white'), layout: 'grid', timer: 5, gloss: false, ink: store.get('ink', ''), // ink 빈 값 = 프레임에 어울리는 기본 글자색
  beauty: Object.fromEntries(BEAUTY.map((b) => [b.id, { on: true, v: b.def }])),
  comparing: false, session: false,
};
if (!THEMES.some((t) => t.id === state.theme)) state.theme = 'white'; // 예전 프레임을 기억하고 있던 브라우저
const saveYear = () => store.set('year', { styleId: year.styleId, color: year.color, pos: year.pos, size: year.size });

// ---------- 렌더러 ----------
const view = $('view'); const vctx = view.getContext('2d');
const glCanvas = document.createElement('canvas'); glCanvas.width = W; glCanvas.height = H;
let renderer;
try { renderer = new BeautyRenderer(glCanvas); } catch (e) { console.error(e); setStatus('이 브라우저는 WebGL을 지원하지 않아요'); }
const tracker = new FaceTracker();
const handTracker = new HandTracker();
const painter = new MaskPainter(W, H, 0.25);
const video = document.createElement('video'); video.playsInline = true; video.muted = true;
let faces = [], hands = [], gain = 1, gainTarget = 1, frameNo = 0, recording = null, lastClipAt = 0, clip = null;
const lumaCanvas = document.createElement('canvas'); lumaCanvas.width = 48; lumaCanvas.height = 30;

let statusKo = '카메라 준비 중';
function setStatus(s, live = false) { statusKo = s; const el = $('status'); el.querySelector('span').textContent = t(s); el.classList.toggle('live', live); }
function cropOf(v) {
  const vw = v.videoWidth, vh = v.videoHeight, a = W / H;
  if (vw / vh > a) { const w = vh * a; return { x: (vw - w) / 2, y: 0, w, h: vh }; }
  const h = vw / a; return { x: 0, y: (vh - h) / 2, w: vw, h };
}
function bv(id) { const b = state.beauty[id]; if (!b.on || state.comparing) return 0; const def = BEAUTY.find((x) => x.id === id); return def.bi ? b.v / 50 : b.v / 100; }
function measureGain(crop) {
  if (!faces.length) { gainTarget = 1.04; return; }
  const c = lumaCanvas.getContext('2d', { willReadFrequently: true });
  c.save(); c.setTransform(-1, 0, 0, 1, lumaCanvas.width, 0);
  c.drawImage(video, crop.x, crop.y, crop.w, crop.h, 0, 0, lumaCanvas.width, lumaCanvas.height); c.restore();
  const b = faces[0].box, s = lumaCanvas.width / W;
  const x0 = Math.max(0, Math.floor((b.cx - b.w * 0.3) * s)), x1 = Math.min(lumaCanvas.width, Math.ceil((b.cx + b.w * 0.3) * s));
  const y0 = Math.max(0, Math.floor((b.cy - b.h * 0.2) * s)), y1 = Math.min(lumaCanvas.height, Math.ceil((b.cy + b.h * 0.3) * s));
  if (x1 <= x0 || y1 <= y0) return;
  const d = c.getImageData(x0, y0, x1 - x0, y1 - y0).data; let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
  gainTarget = Math.min(1.35, Math.max(0.94, 0.58 / Math.max(sum / (d.length / 4), 0.05)));
}

// ---------- 메인 루프 ----------
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; frameNo++;
  if (video.readyState >= 2 && renderer) {
    const crop = cropOf(video);
    faces = tracker.detect(video, crop, W, H);
    hands = state.yearOn ? handTracker.detect(video, crop, W, H) : [];
    const mask = painter.paint(faces);
    const ops = buildOps(faces, { slim: bv('slim'), small: bv('small'), midface: bv('midface'), browThick: bv('browThick'), browAngle: bv('browAngle') });
    if (frameNo % 8 === 0) measureGain(crop);
    gain += (gainTarget - gain) * 0.08;
    renderer.render(video, mask, crop, ops, {
      smooth: bv('smooth') * 0.7, fold: bv('fold') * 0.8, light: bv('light') * 0.8,
      gain, blurPx: Math.min(4.2, Math.max(1.2, (faces[0]?.box.w || 240) * 0.012)),
      tone: state.comparing ? 0 : state.tone, time: now / 1000,
    });
    vctx.drawImage(glCanvas, 0, 0);
  } else { vctx.fillStyle = '#1c1c1e'; vctx.fillRect(0, 0, W, H); }
  if (state.yearOn) { year.draw(vctx, W, H, dt, hands); placeYearBox(); }

  if (clip) drawClip(now);
  if (recording && now - lastClipAt >= 1000 / CLIP_FPS) {
    lastClipAt = now;
    const c = recording.length >= CLIP_FPS * CLIP_SEC ? recording.shift() : Object.assign(document.createElement('canvas'), { width: 384, height: 240 });
    c.getContext('2d').drawImage(view, 0, 0, 384, 240);
    recording.push(c);
  }
  if (frameNo % 10 === 0) updateHint();
  requestAnimationFrame(loop);
}
function updateHint() {
  let h = '';
  if (state.yearOn && handTracker.model && !hands.length && !state.session) h = t('양손 손바닥을 펴서 내밀어 보세요 — 왼손 6, 오른손 7');
  if ($('hint').textContent !== h) $('hint').textContent = h;
  if (tracker.landmarker && !state.session) setStatus(faces.length ? '얼굴 인식 중' : '얼굴 찾는 중', faces.length > 0);
}

// ---------- 202 드래그 · 크기 조절 ----------
const box = $('yearBox');
function placeYearBox() {
  const b = year.box; if (!b) return;
  const pad = 8;
  box.style.left = ((b.x - pad) / W) * 100 + '%'; box.style.top = ((b.y - pad) / H) * 100 + '%';
  box.style.width = ((b.w + pad * 2) / W) * 100 + '%'; box.style.height = ((b.h + pad * 2) / H) * 100 + '%';
}
const toCanvas = (ev) => { const r = view.getBoundingClientRect(); return [((ev.clientX - r.left) / r.width) * W, ((ev.clientY - r.top) / r.height) * H]; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function setSize(s) { year.size = clamp(s, 0.08, 0.45); syncSize(); saveYear(); }
function syncSize() { $('sizeRange').value = Math.round(year.size * 100); $('sizeVal').textContent = Math.round(year.size * 100); paintRange($('sizeRange')); }
let drag = null;
box.addEventListener('pointerdown', (ev) => {
  ev.preventDefault(); box.setPointerCapture(ev.pointerId); box.classList.add('drag');
  const [x, y] = toCanvas(ev);
  drag = ev.target.id === 'yearHandle' ? { mode: 'size', x, y, size: year.size, w: year.box.w } : { mode: 'move', x, y, pos: { ...year.pos } };
});
box.addEventListener('pointermove', (ev) => {
  if (!drag) return; const [x, y] = toCanvas(ev);
  if (drag.mode === 'move') year.pos = { x: clamp(drag.pos.x + (x - drag.x) / W, -0.05, 0.95), y: clamp(drag.pos.y + (y - drag.y) / H, 0.12, 1.02) };
  else setSize(drag.size * Math.max(0.2, (drag.w + (x - drag.x)) / drag.w));
});
const endDrag = () => { if (drag) { drag = null; box.classList.remove('drag'); saveYear(); } };
box.addEventListener('pointerup', endDrag); box.addEventListener('pointercancel', endDrag);
box.addEventListener('wheel', (ev) => { ev.preventDefault(); setSize(year.size * (1 - ev.deltaY * 0.0015)); }, { passive: false });

// ---------- 촬영 ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let sess = null;
function setSession(on) { state.session = on; $('viewer').classList.toggle('shooting', on); $('modeList').classList.toggle('busy', on); $('shootBtn').disabled = on; }
async function countdown() {
  for (let s = state.timer; s >= 1; s--) {
    const el = $('count'); el.textContent = s; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    await sleep(1000);
  }
  $('count').textContent = '';
}
function shoot() { if (clip) stopClip(); else if (state.session) return; else if (state.mode === 'video') runVideo(); else runSession(); }
async function runSession() {
  if (state.session) return;
  setSession(true);
  const shots = [], clips = [];
  renderDots(0);
  for (let i = 0; i < 4; i++) {
    year.reset(); setStatus(`${i + 1} / 4`, true);
    recording = []; lastClipAt = 0;
    await countdown();
    const shot = document.createElement('canvas'); shot.width = W; shot.height = H; shot.getContext('2d').drawImage(view, 0, 0);
    shutter(); shots.push(shot); clips.push(recording); recording = null;
    renderDots(i + 1); await sleep(900);
  }
  setSession(false); $('shotDots').innerHTML = '';
  sess = { kind: 'photo', shots, clips, theme: state.theme, layout: state.layout };
  openResult();
}
function renderDots(n) { $('shotDots').innerHTML = [0, 1, 2, 3].map((i) => `<b class="${i < n ? 'on' : ''}"></b>`).join(''); }
function shutter() {
  const f = $('flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  try {
    const ac = shutter.ac || (shutter.ac = new (window.AudioContext || window.webkitAudioContext)());
    const len = ac.sampleRate * 0.07, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
    const src = ac.createBufferSource(); src.buffer = buf; const g = ac.createGain(); g.gain.value = 0.25;
    src.connect(g).connect(ac.destination); src.start();
  } catch {}
}

// ---------- 영상 촬영: 화면(보정 · 색감 · 2027 포함)을 고른 프레임에 담아 소리와 함께 녹화 ----------
async function runVideo() {
  const mime = pickMime(true);
  if (!mime || !view.captureStream) { setStatus('이 브라우저는 영상 촬영을 지원하지 않아요'); return; }
  setSession(true); year.reset();
  let mic = null;
  try { mic = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { setStatus('마이크 없이 소리 없는 영상으로 찍어요', true); }
  await countdown();
  const c = { theme: state.theme, caption: caption(), canvas: document.createElement('canvas'), chunks: [], mic, t0: performance.now() };
  try {
    renderFrame(SINGLE.id, c.theme, [view], 0, c.caption, c.canvas, frameOpts());
    const stream = c.canvas.captureStream(30);
    mic?.getAudioTracks().forEach((t) => stream.addTrack(t));
    c.rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
    c.rec.ondataavailable = (e) => e.data.size && c.chunks.push(e.data);
    c.rec.onstop = () => finishClip(c, mime);
    c.rec.start(500);
  } catch (err) {
    console.error(err); mic?.getTracks().forEach((t) => t.stop()); setSession(false); setStatus('영상 녹화를 시작하지 못했어요'); return;
  }
  clip = c; setRecUI(true);
}
function drawClip(now) {
  const t = (now - clip.t0) / 1000;
  renderFrame(SINGLE.id, clip.theme, [view], Math.max(0.001, t), clip.caption, clip.canvas, frameOpts());
  const s = Math.max(0, Math.floor(t)), label = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  if ($('recTime').textContent !== label) $('recTime').textContent = label;
  if (t >= MAX_REC) stopClip();
}
function stopClip() { if (clip?.rec.state === 'recording') clip.rec.stop(); }
function finishClip(c, mime) {
  clip = null; c.mic?.getTracks().forEach((t) => t.stop()); setRecUI(false); setSession(false);
  if (!c.chunks.length) { setStatus('영상이 저장되지 않았어요 · 다시 찍어 주세요'); return; }
  res.token++; sess = { kind: 'video' };
  setVideo(new Blob(c.chunks, { type: mime.split(';')[0] }), mime);
  openResult();
}
function setRecUI(on) {
  $('recBadge').hidden = !on; $('recTime').textContent = '0:00';
  const b = $('shootBtn'); b.classList.toggle('stop', on); if (on) b.disabled = false; labelShoot(on);
}
function labelShoot(on = false) {
  const s = t(on ? '녹화 멈추기' : state.mode === 'video' ? '영상 촬영 시작' : '4컷 촬영 시작');
  $('shootBtn').setAttribute('aria-label', s); $('shootBtn').title = `${s} (Enter)`;
}
// 탭을 벗어나면 화면이 멈추므로 거기까지만 저장
document.addEventListener('visibilitychange', () => { if (document.hidden) stopClip(); });

// ---------- 결과: 사진 + 움직이는 네컷 / 영상 ----------
const res = { photoURL: null, videoURL: null, videoExt: 'webm', token: 0 };
const frameOpts = () => ({ gloss: state.gloss, ink: state.ink });
const caption = () => $('caption').value.trim() || '2027';
function openResult() {
  const isVideo = sess.kind === 'video', v = $('resultVid');
  $('result').hidden = false; $('result').classList.toggle('video', isVideo);
  $('resultTitle').textContent = t(isVideo ? '영상 완성' : '네컷 완성'); $('vidCaption').textContent = t(isVideo ? '영상' : '움직이는 네컷');
  v.muted = !isVideo; v.controls = isVideo; v.loop = !isVideo;
  if (isVideo) { v.play().catch(() => {}); return; }
  buildResultChoosers(); refreshResult();
}
function closeResult() { $('result').hidden = true; res.token++; $('resultVid').pause(); }
function buildResultChoosers() {
  buildColors($('inkList2'), true, () => state.ink, (v) => { setInk(v); buildResultChoosers(); refreshResult(); });
  buildFrameChooser($('frameList2'), () => sess.theme, (id) => { sess.theme = id; refreshResult(); }, () => sess.layout);
  buildSeg($('layoutList2'), LAYOUTS, () => sess.layout, (id) => { sess.layout = id; buildResultChoosers(); refreshResult(); });
}
function refreshResult() {
  const c = renderFrame(sess.layout, sess.theme, sess.shots, 0, caption(), undefined, frameOpts());
  c.toBlob((b) => { if (res.photoURL) URL.revokeObjectURL(res.photoURL); res.photoURL = URL.createObjectURL(b); $('resultImg').src = res.photoURL; }, 'image/png');
  makeVideo();
}
function pickMime(audio) {
  const list = audio ? ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'] : ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  return list.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
}
async function makeVideo() {
  const token = ++res.token, S = sess;
  $('saveVideo').disabled = true; $('vidProgress').textContent = t('영상 만드는 중');
  const mime = pickMime();
  if (!mime || !HTMLCanvasElement.prototype.captureStream) { $('vidProgress').textContent = t('이 브라우저는 영상 저장을 지원하지 않아요 (Chrome · Safari 최신 버전 권장)'); return; }
  const canvas = renderFrame(S.layout, S.theme, S.shots, 0, caption(), undefined, frameOpts());
  const rec = new MediaRecorder(canvas.captureStream(30), { mimeType: mime, videoBitsPerSecond: 8_000_000 });
  const chunks = []; rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise((r) => (rec.onstop = r));
  rec.start(250);
  const DUR = CLIP_SEC * 2 + 1.2; const t0 = performance.now();
  await new Promise((resolve) => {
    const step = () => {
      if (token !== res.token) { rec.stop(); return resolve(); }
      const sec = (performance.now() - t0) / 1000;
      const imgs = S.shots.map((s, i) => { const c = S.clips[i]; if (!c?.length || sec > CLIP_SEC * 2) return s; return c[Math.floor((sec % CLIP_SEC) * CLIP_FPS) % c.length]; });
      renderFrame(S.layout, S.theme, imgs, sec + 0.001, caption(), canvas, frameOpts());
      $('vidProgress').textContent = `${t('영상 만드는 중')} ${Math.min(99, Math.round((sec / DUR) * 100))}%`;
      if (sec >= DUR) { rec.stop(); return resolve(); }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  await done;
  if (token !== res.token) return;
  setVideo(new Blob(chunks, { type: mime.split(';')[0] }), mime);
  $('resultVid').play().catch(() => {});
}
function setVideo(blob, mime) {
  if (res.videoURL) URL.revokeObjectURL(res.videoURL);
  res.videoURL = URL.createObjectURL(blob); res.videoExt = mime.includes('mp4') ? 'mp4' : 'webm';
  $('resultVid').src = res.videoURL; $('vidProgress').textContent = ''; $('saveVideo').disabled = false;
}
function download(url, name) { const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');

// ---------- UI ----------
function buildSeg(el, items, get, set) {
  el.innerHTML = items.map((it) => `<button data-id="${it.id}" class="${String(it.id) === String(get()) ? 'on' : ''}">${t(it.name)}</button>`).join('');
  el.onclick = (ev) => { const b = ev.target.closest('button'); if (!b) return; set(isNaN(+b.dataset.id) ? b.dataset.id : +b.dataset.id); buildSeg(el, items, get, set); };
}
function buildLayoutIcons() {
  const el = $('layoutIcons');
  el.innerHTML = LAYOUTS.map((l) => `<button data-id="${l.id}" class="${l.id === state.layout ? 'on' : ''}" role="radio" aria-checked="${l.id === state.layout}" title="${t(l.name)}" aria-label="${t(l.name)}">${LAYOUT_ICONS[l.id]}</button>`).join('');
  el.onclick = (ev) => { const b = ev.target.closest('button'); if (!b) return; state.layout = b.dataset.id; buildLayoutIcons(); buildFrames(); };
}
const PH = placeholder();
function buildFrameChooser(el, get, set, getLayout) {
  el.innerHTML = '';
  for (const th0 of THEMES) {
    const b = document.createElement('button'); b.className = 'frame-opt' + (th0.id === get() ? ' on' : ''); b.dataset.id = th0.id;
    const full = renderFrame(getLayout(), th0.id, [PH, PH, PH, PH], 0, caption(), undefined, frameOpts());
    const th = document.createElement('canvas'); const sc = Math.min(150 / full.width, 124 / full.height);
    th.width = Math.round(full.width * sc); th.height = Math.round(full.height * sc);
    th.getContext('2d').drawImage(full, 0, 0, th.width, th.height);
    b.append(th); const sp = document.createElement('span'); sp.textContent = t(th0.name); b.append(sp);
    b.onclick = () => { set(th0.id); el.querySelectorAll('.frame-opt').forEach((x) => x.classList.toggle('on', x.dataset.id === th0.id)); };
    el.append(b);
  }
}
function paintRange(r, bi) {
  const min = +r.min, max = +r.max, pct = ((+r.value - min) / (max - min)) * 100;
  if (bi) { r.style.setProperty('--l', Math.min(50, pct) + '%'); r.style.setProperty('--r', Math.max(50, pct) + '%'); }
  else { r.style.setProperty('--l', '0%'); r.style.setProperty('--r', pct + '%'); }
}
const fmt = (b, v) => (b.bi ? (v > 0 ? `+${v}` : `${v}`) : `${v}`);
function buildBeauty() {
  const el = $('beautyList');
  el.innerHTML = BEAUTY.map((b) => {
    const st = state.beauty[b.id];
    const sub = b.sub ? `<div class="sub"><span>${t(b.sub[0])}</span><span>${t(b.sub[1])}</span></div>` : '';
    return `<div class="ctl ${st.on ? '' : 'off'}" data-id="${b.id}">
      <div class="top"><span class="name">${t(b.name)}</span><span class="val">${fmt(b, st.v)}</span><span class="switch"><input type="checkbox" ${st.on ? 'checked' : ''} aria-label="${t(b.name)}"><i></i></span></div>
      <input type="range" min="${b.bi ? -50 : 0}" max="${b.bi ? 50 : 100}" step="1" value="${st.v}" aria-label="${t(b.name)}">${sub}</div>`;
  }).join('');
  el.querySelectorAll('.ctl').forEach((row) => {
    const b = BEAUTY.find((x) => x.id === row.dataset.id), st = state.beauty[b.id];
    const r = row.querySelector('input[type=range]'), sw = row.querySelector('input[type=checkbox]');
    paintRange(r, b.bi);
    r.oninput = () => { st.v = +r.value; row.querySelector('.val').textContent = fmt(b, st.v); paintRange(r, b.bi); if (!st.on) { st.on = true; sw.checked = true; row.classList.remove('off'); } };
    r.ondblclick = () => { r.value = b.def; r.oninput(); };
    sw.onchange = () => { st.on = sw.checked; row.classList.toggle('off', !st.on); };
  });
}
function buildColors(el, auto, get, set) {
  const cur = get(), custom = cur && !COLORS.some((c) => c.id === cur);
  el.innerHTML = (auto ? `<button class="auto ${cur ? '' : 'on'}" data-c="" aria-pressed="${!cur}">${t('자동')}</button>` : '')
    + COLORS.map((c) => `<button data-c="${c.id}" class="${c.id === cur ? 'on' : ''}" style="--c:${c.id}" title="${t(c.name)}" aria-label="${t(c.name)}" aria-pressed="${c.id === cur}"></button>`).join('')
    + `<label class="custom ${custom ? 'on' : ''}" title="${t('직접 고르기')}"><input type="color" value="${cur || '#ffffff'}" aria-label="${t('글자색 직접 고르기')}"></label>`;
  const pick = (v) => { set(v); buildColors(el, auto, get, set); };
  el.onclick = (ev) => { const b = ev.target.closest('button'); if (b) pick(b.dataset.c); };
  el.querySelector('input').onchange = (ev) => pick(ev.target.value);
}
function setInk(v) { state.ink = v; store.set('ink', v); buildInk(); buildFrames(); }
function buildInk() { buildColors($('inkList'), true, () => state.ink, setInk); }
function buildStyles() {
  const el = $('styleList'); el.innerHTML = '';
  for (const s of STYLES) {
    const b = document.createElement('button'); b.className = s.id === year.styleId ? 'on' : ''; b.title = t(s.name);
    b.append(stylePreview(s.id)); const sp = document.createElement('span'); sp.textContent = t(s.name); b.append(sp);
    b.onclick = () => { year.styleId = s.id; saveYear(); buildStyles(); };
    el.append(b);
  }
}
function buildTones() { buildSeg($('toneList'), TONES, () => state.tone, (v) => { state.tone = v; }); }
function setTheme(id) {
  state.theme = id; store.set('theme', id);
}
function buildFrames() { buildFrameChooser($('frameList'), () => state.theme, setTheme, () => (state.mode === 'video' ? SINGLE.id : state.layout)); }
function setMode(id) { state.mode = id; document.body.classList.toggle('mode-video', id === 'video'); labelShoot(); buildFrames(); }

$('shootBtn').onclick = shoot;
$('sizeRange').oninput = (e) => setSize(+e.target.value / 100);
$('yearReset').onclick = () => { year.pos = { x: 0.06, y: 0.86 }; setSize(0.2); };
$('yearToggle').onclick = () => { state.yearOn = !state.yearOn; $('yearToggle').classList.toggle('on', state.yearOn); $('viewer').classList.toggle('off', !state.yearOn); updateHint(); };
$('beautyReset').onclick = () => { BEAUTY.forEach((b) => (state.beauty[b.id] = { on: true, v: b.def })); buildBeauty(); };
const cmp = $('compareBtn');
cmp.addEventListener('pointerdown', () => (state.comparing = true));
for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) cmp.addEventListener(ev, () => (state.comparing = false));
$('caption').onchange = buildFrames;
$('glossToggle').onchange = (e) => { state.gloss = e.target.checked; buildFrames(); };
window.addEventListener('keydown', (e) => {
  if (e.target.matches('input, select, textarea')) return;
  if (e.key === 'Enter' && $('result').hidden) { e.preventDefault(); if (!e.repeat) shoot(); }
  if (e.key === 'Escape' && !$('result').hidden) $('closeResult').click();
});
$('closeResult').onclick = closeResult;
$('retake').onclick = () => { closeResult(); shoot(); };
$('savePhoto').onclick = () => res.photoURL && download(res.photoURL, `photobooth-2027-${stamp()}.png`);
$('saveVideo').onclick = () => res.videoURL && download(res.videoURL, `photobooth-2027-${stamp()}.${res.videoExt}`);

// ---------- 언어 ----------
let camErr = null;
function showCamError() {
  const m = $('camMsg'); m.hidden = false;
  m.innerHTML = `${t('카메라를 켤 수 없어요')}<br><small>${t('주소창 옆 카메라 아이콘에서 권한을 허용한 뒤 새로고침해 주세요')} (${camErr.name})</small>`;
}
function buildAll() {
  buildTones(); buildBeauty(); buildFrames(); buildLayoutIcons(); buildStyles(); syncSize(); buildInk(); labelShoot(!!clip);
  buildSeg($('modeList'), MODES, () => state.mode, setMode);
  buildColors($('yearColors'), false, () => year.color, (v) => { year.color = v; saveYear(); });
  buildSeg($('timerList'), TIMERS, () => state.timer, (v) => { state.timer = v; });
}
function setLang(l) {
  applyLang(l); buildSeg($('langList'), LANGS, getLang, (v) => { store.set('lang', v); setLang(v); buildAll(); });
  $('status').querySelector('span').textContent = t(statusKo); updateHint(); if (camErr) showCamError();
}

// ---------- 시작 ----------
collectStatic(document.body);
setLang(store.get('lang', (navigator.language || 'ko').startsWith('ko') ? 'ko' : 'en')); // 처음엔 브라우저 언어를 따름
async function start() {
  const fams = ["'DM Serif Display'", "'Bebas Neue'", "700 1em 'Caveat'", "'Anton'", "'Yellowtail'"];
  await Promise.race([Promise.all(fams.map((f) => document.fonts.load(f.includes('1em') ? f : `40px ${f}`).catch(() => {}))), sleep(4000)]);
  buildAll();
  requestAnimationFrame(loop);
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    video.srcObject = stream; await video.play();
    setStatus('얼굴 · 손 인식 불러오는 중');
  } catch (err) {
    camErr = err; showCamError();
    setStatus('카메라 없음');
  }
  try { await Promise.all([tracker.init(), handTracker.ensure()]); setStatus('준비 완료', true); }
  catch (err) { console.error(err); setStatus('인식 모델을 불러오지 못했어요 · 새로고침해 주세요'); }
}
start();
