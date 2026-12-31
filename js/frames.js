// 단색 프레임 × 레이아웃 합성. 사진/영상 모두 이 함수 하나로 그린다 (t = 영상용 시간, 반사광 애니메이션)
// 프레임에는 질감·무늬·장식·색 필터를 넣지 않는다. 배경색 하나 + 글자색 하나.

const TAU = Math.PI * 2;

// 칸은 전부 맥북 화면과 같은 16:10
export const LAYOUTS = [
  { id: 'strip', name: '1×4 스트립', cols: 1, rows: 4, cw: 560, ch: 350, pad: 30, gap: 16, bottom: 130 },
  { id: 'grid', name: '2×2', cols: 2, rows: 2, cw: 512, ch: 320, pad: 36, gap: 18, bottom: 130 },
  { id: 'row', name: '가로 4컷', cols: 4, rows: 1, cw: 400, ch: 250, pad: 30, gap: 14, bottom: 110 },
];
// 영상 촬영용 한 칸짜리 (레이아웃 선택지에는 안 나옴)
export const SINGLE = { id: 'single', name: '영상', cols: 1, rows: 1, cw: 960, ch: 600, pad: 32, gap: 0, bottom: 116 };

export const THEMES = [
  { id: 'white', name: '화이트', bg: '#ffffff', ink: '#1d1d1f' },
  { id: 'black', name: '블랙', bg: '#111112', ink: '#f5f5f7' },
  { id: 'lavender', name: '연보라', bg: '#dcd3ee', ink: '#5b4a80' },
  { id: 'pink', name: '연핑크', bg: '#f7d6de', ink: '#94495d' },
  { id: 'cream', name: '크림', bg: '#f5ecdc', ink: '#6d5640' },
  { id: 'butter', name: '버터', bg: '#f8e9b4', ink: '#75591c' },
  { id: 'sky', name: '연하늘', bg: '#cfe0f1', ink: '#3d5f82' },
  { id: 'sage', name: '세이지', bg: '#cbd8c6', ink: '#46603f' },
  { id: 'mocha', name: '모카', bg: '#a58c7c', ink: '#fff8f0' },
  { id: 'burgundy', name: '버건디', bg: '#6b1f2c', ink: '#f8e4e2' },
];

const SYS = "-apple-system, 'SF Pro Text', 'Apple SD Gothic Neo', 'Helvetica Neue', system-ui, sans-serif";

function text(ctx, s, x, y, font, spacing, maxW) {
  ctx.font = font; try { ctx.letterSpacing = spacing + 'px'; } catch {}
  ctx.fillText(s, x + spacing / 2, y, maxW);
}

/**
 * 광택 인화지 반사광(옵션, 기본 꺼짐): 위쪽 은은한 광택 + 대각선 반사 띠 + 가장자리 하이라이트
 */
function sheen(ctx, r, t) {
  ctx.save(); ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
  let g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
  g.addColorStop(0, 'rgba(255,255,255,.16)'); g.addColorStop(0.4, 'rgba(255,255,255,.03)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(r.x, r.y, r.w, r.h);
  const pos = t ? ((t * 0.3) % 1.7) - 0.35 : 0.32;
  g = ctx.createLinearGradient(r.x - r.w * 0.2, r.y - r.h * 0.2, r.x + r.w * 1.2, r.y + r.h * 1.2);
  const stops = [[-0.14, 0], [-0.05, 0.16], [0, 0.26], [0.03, 0.08], [0.08, 0], [0.12, 0.1], [0.15, 0]];
  let last = -1;
  for (const [o, a] of stops) { const v = Math.min(1, Math.max(0, pos + o)); if (v > last) { g.addColorStop(v, `rgba(255,255,255,${a})`); last = v; } }
  ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = g; ctx.fillRect(r.x, r.y, r.w, r.h); ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(r.x, r.y, r.w, 1); ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.fillRect(r.x, r.y, 1, r.h);
  ctx.fillStyle = 'rgba(0,0,0,.1)'; ctx.fillRect(r.x, r.y + r.h - 1, r.w, 1); ctx.fillRect(r.x + r.w - 1, r.y, 1, r.h);
  ctx.restore();
}

/** 레이아웃 → 캔버스 크기와 칸 위치 */
function geometry(layoutId) {
  const L = layoutId === SINGLE.id ? SINGLE : LAYOUTS.find((l) => l.id === layoutId);
  let W = L.pad * 2 + L.cols * L.cw + (L.cols - 1) * L.gap;
  let H = L.pad + L.rows * L.ch + (L.rows - 1) * L.gap + L.bottom;
  W += W % 2; H += H % 2; // H.264 인코딩은 짝수 크기 필요
  const R = [];
  for (let r = 0; r < L.rows; r++) for (let c = 0; c < L.cols; c++) R.push({ x: L.pad + c * (L.cw + L.gap), y: L.pad + r * (L.ch + L.gap), w: L.cw, h: L.ch });
  return { W, H, L, R };
}

/** 이미지를 칸 비율로 가운데 크롭해서 채움 */
function drawCover(ctx, img, r) {
  const iw = img.width, ih = img.height, a = r.w / r.h;
  let sw = iw, sh = iw / a; if (sh > ih) { sh = ih; sw = ih * a; }
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, r.x, r.y, r.w, r.h);
}

export function renderFrame(layoutId, themeId, images, t = 0, caption = '', canvas = document.createElement('canvas'), opts = {}) {
  const { W, H, L, R } = geometry(layoutId), theme = THEMES.find((x) => x.id === themeId) || THEMES[0];
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.fillStyle = theme.bg; ctx.fillRect(0, 0, W, H);
  R.forEach((r, i) => { if (images[i]) drawCover(ctx, images[i], r); if (opts.gloss) sheen(ctx, r, t); });
  const y = H - L.bottom;
  ctx.fillStyle = opts.ink || theme.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  text(ctx, '2027', W / 2, y + L.bottom * 0.42, "38px 'DM Serif Display', serif", 7, W - L.pad * 2);
  ctx.globalAlpha = 0.75;
  text(ctx, caption, W / 2, y + L.bottom * 0.72, `500 15px ${SYS}`, 1, W - L.pad * 2);
  ctx.restore();
  return canvas;
}

/** 미리보기용 가짜 사진 */
export function placeholder() {
  const c = document.createElement('canvas'); c.width = 384; c.height = 240; const x = c.getContext('2d');
  x.fillStyle = '#8f8a86'; x.fillRect(0, 0, 384, 240);
  x.fillStyle = '#e4d6c9'; x.beginPath(); x.ellipse(192, 104, 42, 52, 0, 0, TAU); x.fill();
  x.fillStyle = '#4a4542'; x.beginPath(); x.ellipse(192, 258, 98, 80, 0, 0, TAU); x.fill();
  return c;
}
