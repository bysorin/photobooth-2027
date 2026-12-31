// 2027 효과: 화면에 "202"를 띄워두고(마우스로 위치·크기 조절), 손바닥 위에 6 · 7을 얹는다.
// 글자 스타일: 동글 · 손글씨 · 딱딱한 · 눈 오는 · 금박 · 네온

const TAU = Math.PI * 2;
const ROUND = "ui-rounded, 'SF Pro Rounded', -apple-system, 'Apple SD Gothic Neo', system-ui, sans-serif";
const rnd = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, t) => a + (b - a) * t;

export const STYLES = [
  { id: 'round', name: '동글', font: (s) => `700 ${s}px ${ROUND}`, spacing: 0.16 },
  { id: 'hand', name: '손글씨', font: (s) => `700 ${s * 1.3}px 'Caveat', 'Nanum Pen Script', cursive`, spacing: 0.08 },
  { id: 'block', name: '딱딱한', font: (s) => `${s * 1.08}px 'Anton', 'Bebas Neue', Impact, sans-serif`, spacing: 0.1 },
  { id: 'snow', name: '눈 오는', font: (s) => `800 ${s}px ${ROUND}`, spacing: 0.16 },
  { id: 'gold', name: '금박', font: (s) => `${s * 1.05}px 'DM Serif Display', Georgia, serif`, spacing: 0.1 },
  { id: 'neon', name: '네온', font: (s) => `${s * 1.1}px 'Yellowtail', cursive`, spacing: 0.06 },
];

// ---------- 눈 쌓인 글자: 글자 윗면을 찾아 눈 덩어리를 얹은 이미지를 캐시 ----------
const capCache = new Map();
function snowCap(ch, font, size) {
  const key = `${ch}|${font}`; if (capCache.has(key)) return capCache.get(key);
  const pad = Math.ceil(size * 0.3), c = document.createElement('canvas'), x = c.getContext('2d');
  x.font = font; const w = Math.ceil(x.measureText(ch).width) + pad * 2, h = Math.ceil(size * 1.4) + pad;
  c.width = w; c.height = h; x.font = font; x.textBaseline = 'alphabetic'; x.fillStyle = '#000'; x.fillText(ch, pad, h - pad * 0.6 - size * 0.2);
  const d = x.getImageData(0, 0, w, h).data; x.clearRect(0, 0, w, h);
  const r = size * 0.05, step = Math.max(2, Math.round(size * 0.025));
  x.fillStyle = '#ffffff'; x.shadowColor = 'rgba(120,150,190,.55)'; x.shadowBlur = size * 0.04; x.shadowOffsetY = size * 0.012;
  for (let col = 0; col < w; col += step) {
    let inside = false;
    for (let row = 0; row < h; row++) {
      const a = d[(row * w + col) * 4 + 3] > 120;
      if (a && !inside) { // 위가 비어 있던 곳에서 글자가 시작 = 윗면
        const rr = r * (0.75 + Math.sin(col * 0.37) * 0.25 + Math.random() * 0.25);
        x.beginPath(); x.ellipse(col, row - rr * 0.15, rr * 1.25, rr, 0, 0, TAU); x.fill();
        row += Math.ceil(size * 0.12);
      }
      inside = a;
    }
  }
  const out = { img: c, ox: pad, oy: h - pad * 0.6 - size * 0.2 };
  capCache.set(key, out); return out;
}

/** 한 글자씩 그려서 자간을 직접 제어 (Safari letterSpacing 미지원 대비) */
function measure(ctx, str, style, size) {
  ctx.save(); ctx.font = style.font(size); let w = 0;
  for (let i = 0; i < str.length; i++) w += ctx.measureText(str[i]).width + (i < str.length - 1 ? size * style.spacing : 0);
  ctx.restore(); return w;
}
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
function paintChar(ctx, ch, x, y, style, size, t, color) {
  const font = style.font(size); ctx.font = font; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  if (style.id === 'gold') {
    ctx.save(); ctx.shadowColor = 'rgba(60,35,0,.45)'; ctx.shadowBlur = size * 0.1; ctx.shadowOffsetY = size * 0.04;
    const g = ctx.createLinearGradient(0, y - size * 0.8, 0, y);
    g.addColorStop(0, '#fff3c4'); g.addColorStop(0.35, '#f1c45a'); g.addColorStop(0.65, '#b98327'); g.addColorStop(1, '#f6d98a');
    ctx.fillStyle = g; ctx.fillText(ch, x, y); ctx.restore();
    ctx.lineWidth = Math.max(1, size * 0.012); ctx.strokeStyle = 'rgba(110,70,10,.55)'; ctx.strokeText(ch, x, y);
  } else if (style.id === 'neon') {
    const glow = color === '#ffffff' ? '#ff5a9b' : color; // 기본(흰색)일 땐 핑크 네온
    const fl = 0.92 + 0.08 * Math.sin(t * 9 + x);
    ctx.save(); ctx.lineJoin = 'round';
    ctx.shadowColor = rgba(glow, 0.9 * fl); ctx.shadowBlur = size * 0.35; ctx.lineWidth = size * 0.07; ctx.strokeStyle = rgba(glow, fl); ctx.strokeText(ch, x, y);
    ctx.shadowBlur = size * 0.12; ctx.lineWidth = size * 0.025; ctx.strokeStyle = '#fff4f8'; ctx.strokeText(ch, x, y);
    ctx.restore();
  } else {
    ctx.save(); ctx.shadowColor = style.id === 'snow' ? 'rgba(90,130,190,.45)' : 'rgba(0,0,0,.28)'; ctx.shadowBlur = size * 0.12; ctx.shadowOffsetY = size * 0.03;
    ctx.fillStyle = color; ctx.fillText(ch, x, y); ctx.restore();
    if (style.id === 'snow') {
      const cap = snowCap(ch, font, size); ctx.drawImage(cap.img, x - cap.ox, y - cap.oy);
    }
  }
}
function paintStr(ctx, str, x, y, style, size, t, alpha = 1, color = '#ffffff') {
  ctx.save(); ctx.globalAlpha = alpha; ctx.font = style.font(size);
  let cx = x;
  for (let i = 0; i < str.length; i++) { paintChar(ctx, str[i], cx, y, style, size, t, color); ctx.font = style.font(size); cx += ctx.measureText(str[i]).width + size * style.spacing; }
  ctx.restore();
}

// ---------- 눈 내리기 (눈 오는 스타일) ----------
function radial(size, stops) {
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d');
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2); stops.forEach(([o, col]) => g.addColorStop(o, col)); x.fillStyle = g; x.fillRect(0, 0, size, size); return c;
}
const DOT = radial(32, [[0, 'rgba(255,255,255,1)'], [0.45, 'rgba(255,255,255,.8)'], [1, 'rgba(255,255,255,0)']]);

export class YearEffect {
  constructor() {
    this.styleId = 'round';
    this.color = '#ffffff';            // 글자색 (금박은 항상 금색)
    this.pos = { x: 0.06, y: 0.86 };   // "202" 왼쪽 끝 · 글자 밑선 (캔버스 비율)
    this.size = 0.2;                   // 글자 크기 (캔버스 높이 비율)
    this.t = 0; this.d = { 6: null, 7: null }; this.flakes = [];
    this.box = null;                   // 마지막으로 그린 "202" 영역(px) — 드래그 판정용
  }
  get style() { return STYLES.find((s) => s.id === this.styleId) || STYLES[0]; }
  reset() { this.d = { 6: null, 7: null }; }
  draw(ctx, W, H, dt, hands) {
    this.t += dt; const st = this.style, size = this.size * H;
    if (st.id === 'snow') this._snow(ctx, W, H, dt);
    const x = this.pos.x * W, y = this.pos.y * H, w = measure(ctx, '202', st, size);
    this.box = { x, y: y - size * 0.82, w, h: size * 0.98 };
    paintStr(ctx, '202', x, y, st, size, this.t, 1, this.color);
    // 손 배정: 화면 왼쪽 손 → 6, 오른쪽 손 → 7 (한 손이면 화면 위치로)
    const tgt = { 6: null, 7: null };
    if (hands.length >= 2) { tgt[6] = hands[0]; tgt[7] = hands[hands.length - 1]; }
    else if (hands.length === 1) tgt[hands[0].palm[0] < W * 0.5 ? 6 : 7] = hands[0];
    ctx.save(); ctx.font = st.font(size); const half = { 6: ctx.measureText('6').width / 2, 7: ctx.measureText('7').width / 2 }; ctx.restore();
    for (const dg of [6, 7]) {
      const h = tgt[dg]; let cur = this.d[dg];
      if (h) {
        const p = [h.palm[0] - half[dg], h.palm[1] + size * 0.06]; // 글자 밑변이 손바닥에 닿게
        cur = this.d[dg] = cur ? { x: lerp(cur.x, p[0], 0.45), y: lerp(cur.y, p[1], 0.45), a: Math.min(1, cur.a + dt * 5) } : { x: p[0], y: p[1], a: 0 };
      } else if (cur) { cur.a -= dt * 3; if (cur.a <= 0) this.d[dg] = cur = null; }
      if (cur) paintStr(ctx, String(dg), cur.x, cur.y + Math.sin(this.t * 2.4 + dg) * size * 0.02, st, size, this.t, cur.a, this.color);
    }
    // 손이 안 보일 때: 202 옆에 6 · 7을 흐리게 띄워 안내
    if (!hands.length && !this.d[6] && !this.d[7]) {
      paintStr(ctx, '6', x + w + size * 0.45, y + size * 0.12 + Math.sin(this.t * 2) * size * 0.03, st, size, this.t, 0.4, this.color);
      paintStr(ctx, '7', x + w + size * 1.35, y - size * 0.32 + Math.sin(this.t * 2 + 1) * size * 0.03, st, size, this.t, 0.4, this.color);
    }
  }
  _snow(ctx, W, H, dt) {
    while (this.flakes.length < 110) { const z = rnd(0.3, 1); this.flakes.push({ x: rnd(0, W), y: rnd(-H, H), z, r: 1.3 + z * 3, v: 18 + z * 40, ph: rnd(0, TAU) }); }
    for (const f of this.flakes) {
      f.y += f.v * dt * (H / 480); f.x += Math.sin((f.ph += dt * 1.2)) * 9 * dt;
      if (f.y > H + 8) { f.y = rnd(-40, -5); f.x = rnd(0, W); }
      ctx.globalAlpha = 0.35 + f.z * 0.6; const s = f.r * 2.6; ctx.drawImage(DOT, f.x - s / 2, f.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  }
}

/** 스타일 고르기 버튼에 쓰는 작은 미리보기 */
export function stylePreview(styleId, w = 120, h = 56) {
  const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2; const ctx = c.getContext('2d'); ctx.scale(2, 2);
  const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#3a3f4a'); g.addColorStop(1, '#22252c'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  const st = STYLES.find((s) => s.id === styleId); const size = h * 0.55; const tw = measure(ctx, '2027', st, size);
  paintStr(ctx, '2027', (w - tw) / 2, h * 0.74, st, size, 0);
  return c;
}
