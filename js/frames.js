// 프레임(테마) × 레이아웃 합성. 사진/영상 모두 이 함수 하나로 그린다 (t = 영상용 시간, 반짝임 애니메이션)

const TAU = Math.PI * 2;

// 칸 크기: 가로(land)는 맥북 화면과 같은 16:10, 세로(port)는 3:4. 촬영 원본(16:10)에서 가운데를 잘라 씀
export const LAYOUTS = [
  { id: 'strip', name: '1×4 스트립', cols: 1, rows: 4, land: [560, 350], port: [360, 480], pad: 30, gap: 16, top: 30, bottom: 200 },
  { id: 'grid', name: '2×2', cols: 2, rows: 2, land: [512, 320], port: [420, 560], pad: 40, gap: 20, top: 120, bottom: 170 },
  { id: 'row', name: '가로 4컷', cols: 4, rows: 1, land: [400, 250], port: [300, 400], pad: 30, gap: 14, top: 30, bottom: 140 },
];
export const ORIENTS = [{ id: 'land', name: '가로' }, { id: 'port', name: '세로' }];
const dims = (L, orient) => { const [cw, ch] = L[orient === 'port' ? 'port' : 'land']; return { cw, ch }; };
export const cellAspect = (layoutId, orient = 'land') => { const d = dims(LAYOUTS.find((l) => l.id === layoutId), orient); return d.cw / d.ch; };

// ---------- 텍스처/도형 유틸 ----------
let noisePat = null;
function noise(ctx, alpha = 0.08, W, H) {
  if (!noisePat) {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); const d = x.createImageData(128, 128);
    for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    x.putImageData(d, 0, 0); noisePat = c;
  }
  ctx.save(); ctx.globalAlpha = alpha; ctx.globalCompositeOperation = 'overlay'; ctx.fillStyle = ctx.createPattern(noisePat, 'repeat'); ctx.fillRect(0, 0, W, H); ctx.restore();
}
function vignette(ctx, W, H, color, a = 0.5) {
  const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) * 0.6);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, color.replace('A', a)); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}
function text(ctx, s, x, y, font, color, opt = {}) {
  ctx.save(); ctx.font = font; ctx.fillStyle = color; ctx.textAlign = opt.align || 'center'; ctx.textBaseline = opt.base || 'middle';
  if (opt.spacing) { try { ctx.letterSpacing = opt.spacing + 'px'; } catch {} }
  if (opt.shadow) { ctx.shadowColor = opt.shadow; ctx.shadowBlur = opt.blur || 10; }
  ctx.globalAlpha = opt.alpha ?? 1;
  ctx.fillText(s, x, y); ctx.restore();
}
function fitSize(ctx, s, family, maxW, maxSize) {
  ctx.save(); ctx.font = `${maxSize}px ${family}`; const w = ctx.measureText(s).width; ctx.restore();
  return w > maxW ? maxSize * (maxW / w) : maxSize;
}
function holly(ctx, x, y, s, rot = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  const leaf = (a) => {
    ctx.save(); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.bezierCurveTo(10, -8, 22, -6, 30, -14); ctx.lineTo(28, -6); ctx.lineTo(36, -4); ctx.lineTo(31, 2); ctx.lineTo(38, 8);
    ctx.bezierCurveTo(26, 10, 12, 8, 0, 0); ctx.fillStyle = '#2f5a3a'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(30, -2); ctx.stroke(); ctx.restore();
  };
  leaf(-0.5); leaf(0.6); leaf(2.4);
  for (const [bx, by] of [[-2, -6], [6, 4], [-6, 5]]) { ctx.fillStyle = '#b3262b'; ctx.beginPath(); ctx.arc(bx, by, 5.5, 0, TAU); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.arc(bx - 1.8, by - 1.8, 1.5, 0, TAU); ctx.fill(); }
  ctx.restore();
}
function snowflake(ctx, x, y, r, color, a = 1) {
  ctx.save(); ctx.translate(x, y); ctx.strokeStyle = color; ctx.globalAlpha = a; ctx.lineWidth = Math.max(1, r * 0.12); ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) { ctx.rotate(TAU / 6); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -r); ctx.moveTo(0, -r * 0.55); ctx.lineTo(r * 0.25, -r * 0.8); ctx.moveTo(0, -r * 0.55); ctx.lineTo(-r * 0.25, -r * 0.8); ctx.stroke(); }
  ctx.restore();
}
function bulbs(ctx, W, y, sag, t, n) {
  ctx.strokeStyle = '#2a1a12'; ctx.lineWidth = 2; ctx.beginPath();
  for (let i = 0; i <= 40; i++) { const u = i / 40; const yy = y + sag * 4 * u * (1 - u); i ? ctx.lineTo(u * W, yy) : ctx.moveTo(0, yy); }
  ctx.stroke();
  const cols = ['#ff7a5c', '#ffc35a', '#8fd19a', '#ffb0c8', '#9cc8ff'];
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, x = u * W, yy = y + sag * 4 * u * (1 - u);
    const tw = 0.75 + 0.25 * Math.sin(t * 3 + i * 1.7);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, yy + 12, 0, x, yy + 12, 26); g.addColorStop(0, cols[i % 5]); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.55 * tw; ctx.fillStyle = g; ctx.fillRect(x - 30, yy - 18, 60, 60); ctx.restore();
    ctx.fillStyle = '#4b3a2a'; ctx.fillRect(x - 3, yy, 6, 6);
    ctx.fillStyle = cols[i % 5]; ctx.beginPath(); ctx.ellipse(x, yy + 13, 5, 8, 0, 0, TAU); ctx.fill();
  }
}
function candle(ctx, x, y, h, t, seed) {
  const w = h * 0.2, bob = Math.sin(t * 1.4 + seed) * h * 0.06; y += bob;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y - w, 0, x, y - w, h * 0.7); g.addColorStop(0, 'rgba(255,190,90,.55)'); g.addColorStop(1, 'rgba(255,150,60,0)');
  ctx.fillStyle = g; ctx.fillRect(x - h, y - h, h * 2, h * 2); ctx.restore();
  ctx.fillStyle = '#efe4cb'; ctx.fillRect(x - w / 2, y, w, h);
  const fh = w * (1.4 + Math.sin(t * 11 + seed) * 0.12);
  ctx.fillStyle = '#ffd56e'; ctx.beginPath(); ctx.moveTo(x, y - fh); ctx.quadraticCurveTo(x + w * 0.5, y - fh * 0.3, x, y); ctx.quadraticCurveTo(x - w * 0.5, y - fh * 0.3, x, y - fh); ctx.fill();
  ctx.fillStyle = '#fff8e0'; ctx.beginPath(); ctx.ellipse(x, y - fh * 0.3, w * 0.12, fh * 0.2, 0, 0, TAU); ctx.fill();
}
function castle(ctx, x0, yBase, W, h, color, windowColor, t) {
  ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(x0, yBase);
  const towers = [[0.04, 0.45, 0.05], [0.12, 0.7, 0.045], [0.2, 0.5, 0.06], [0.3, 0.95, 0.05], [0.38, 0.6, 0.07], [0.47, 1.15, 0.06], [0.56, 0.75, 0.07], [0.64, 0.9, 0.045], [0.73, 0.55, 0.06], [0.82, 0.8, 0.05], [0.9, 0.5, 0.06], [0.97, 0.35, 0.04]];
  let px = x0;
  for (const [u, th, tw] of towers) {
    const cx = x0 + u * W, w = tw * W, top = yBase - h * th;
    ctx.lineTo(cx - w / 2, yBase - h * 0.3); ctx.lineTo(cx - w / 2, top); ctx.lineTo(cx, top - w * 1.4); ctx.lineTo(cx + w / 2, top); ctx.lineTo(cx + w / 2, yBase - h * 0.3);
    px = cx + w / 2;
  }
  ctx.lineTo(x0 + W, yBase - h * 0.25); ctx.lineTo(x0 + W, yBase); ctx.closePath(); ctx.fill();
  let k = 0;
  for (const [u, th, tw] of towers) {
    const cx = x0 + u * W, top = yBase - h * th;
    for (let j = 0; j < 2; j++) {
      const on = 0.6 + 0.4 * Math.sin(t * 2 + k++ * 1.3);
      ctx.globalAlpha = on; ctx.fillStyle = windowColor; ctx.fillRect(cx - 1.5, top + (j + 1) * h * 0.12, 3, 5);
    }
  }
  ctx.globalAlpha = 1;
}
function corner(ctx, x, y, s, sx, sy, color) {
  ctx.save(); ctx.translate(x, y); ctx.scale(sx * s, sy * s); ctx.strokeStyle = color; ctx.lineWidth = 1.6 / s; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 40); ctx.lineTo(0, 0); ctx.lineTo(40, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(6, 6); ctx.bezierCurveTo(22, 6, 26, 18, 16, 20); ctx.bezierCurveTo(8, 21, 10, 12, 16, 13); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(6, 6); ctx.bezierCurveTo(6, 22, 18, 26, 20, 16); ctx.stroke();
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(6, 6, 2.5 / s * 1.2, 0, TAU); ctx.fill();
  ctx.restore();
}
function waxSeal(ctx, x, y, r, label) {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = '#7d1b1e'; ctx.beginPath();
  for (let i = 0; i <= 24; i++) { const a = (i / 24) * TAU; const rr = r * (1 + Math.sin(i * 2.7) * 0.06); ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,200,190,.25)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, r * 0.72, 0, TAU); ctx.stroke();
  ctx.fillStyle = 'rgba(40,0,0,.45)'; ctx.font = `700 ${r * 0.72}px 'Cinzel Decorative', serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, 1, 2);
  ctx.fillStyle = 'rgba(255,190,180,.55)'; ctx.fillText(label, 0, 0);
  ctx.restore();
}
function stars(ctx, W, H, n, color, t, seed = 1) {
  let s = seed;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  ctx.fillStyle = color;
  for (let i = 0; i < n; i++) { const x = r() * W, y = r() * H, z = r(); ctx.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(t * 1.5 + i)); ctx.fillRect(x, y, 1 + z * 1.6, 1 + z * 1.6); }
  ctx.globalAlpha = 1;
}
const SYS = "-apple-system, 'SF Pro Text', 'Apple SD Gothic Neo', 'Helvetica Neue', system-ui, sans-serif";
/** 인화지처럼: 사진 아래 부드러운 그림자 */
function printShadow(ctx, r) {
  ctx.save(); ctx.shadowColor = 'rgba(40,30,20,.22)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 5;
  ctx.fillStyle = '#fff'; ctx.fillRect(r.x, r.y, r.w, r.h); ctx.restore();
}
/** 레트로 인쇄 어긋남 느낌의 2색 글자 */
function offsetText(ctx, s, x, y, font, color, shadowColor, off) {
  text(ctx, s, x + off, y + off, font, shadowColor); text(ctx, s, x, y, font, color);
}
function sparkle(ctx, x, y, r) { ctx.beginPath(); ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r); ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill(); }
/**
 * 광택 인화지 반사광: 위쪽 은은한 광택 + 대각선 반사 띠(영상에선 천천히 지나감) + 가장자리 하이라이트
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

// ---------- 테마 ----------
export const THEMES = [
  {
    id: 'booth-bw', name: '포토부스 흑백', group: '포토부스',
    layout(L) { return { pad: 12, gap: 10, top: 12, bottom: L.id === 'row' ? 56 : 64 }; },
    bg(ctx, W, H) { ctx.fillStyle = '#0a0a0a'; ctx.fillRect(0, 0, W, H); noise(ctx, 0.06, W, H); },
    cellAfter(ctx, r, i) {
      // 필름 가장자리 코드 (레퍼런스의 검은 띠)
      const bh = Math.max(14, r.h * 0.035);
      ctx.fillStyle = 'rgba(8,8,8,.92)'; ctx.fillRect(r.x, r.y + r.h - bh, r.w, bh);
      ctx.save(); ctx.font = `${bh * 0.95}px 'VT323', monospace`; ctx.fillStyle = 'rgba(225,225,225,.8)'; ctx.textBaseline = 'middle';
      try { ctx.letterSpacing = '2px'; } catch {}
      const y = r.y + r.h - bh / 2;
      ctx.textAlign = 'left'; ctx.fillText(`${i * 2 + 2}A  ▸`, r.x + 10, y);
      ctx.textAlign = 'center'; ctx.fillText('PB 400  2027', r.x + r.w / 2, y);
      ctx.textAlign = 'right'; ctx.fillText(`→ ${i * 2 + 3}`, r.x + r.w - 10, y);
      ctx.restore();
    },
    decor(ctx, W, H, L, R, t, cap) {
      const area = topOrBottom(L, H);
      text(ctx, 'P H O T O   B O O T H', W / 2, area.y + area.h * 0.42, `${Math.min(18, W * 0.03)}px 'Bebas Neue', sans-serif`, 'rgba(255,255,255,.85)');
      text(ctx, cap, W / 2, area.y + area.h * 0.72, `500 ${Math.min(12, W * 0.022)}px ${SYS}`, 'rgba(255,255,255,.45)', { spacing: 1 });
    },
  },
  {
    id: 'xoxo', name: '메리 xoxo', group: '포토부스',
    layout(L) { return { pad: 14, gap: 8, top: 14, bottom: 14 }; },
    bg(ctx, W, H) { ctx.fillStyle = '#fbfbfa'; ctx.fillRect(0, 0, W, H); },
    decor(ctx, W, H, L, R, t, cap) {
      const title = 'Merry Christmas', size = fitSize(ctx, title, "'Pinyon Script'", W * 0.86, Math.min(W * 0.16, 130));
      const cy = H / 2;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = size * 0.12; ctx.shadowOffsetY = size * 0.03;
      text(ctx, title, W / 2, cy, `${size}px 'Pinyon Script', cursive`, '#ffffff');
      text(ctx, 'xoxo, 2027', W / 2, cy + size * 0.62, `${size * 0.34}px 'Pinyon Script', cursive`, '#ffffff');
      ctx.restore();
    },
  },
  {
    id: 'white-retro', name: '화이트 레트로', group: '화이트',
    bg(ctx, W, H) { ctx.fillStyle = '#fdfcf9'; ctx.fillRect(0, 0, W, H); noise(ctx, 0.035, W, H); },
    cellBefore: printShadow,
    decor(ctx, W, H, L, R, t, cap) {
      const area = topOrBottom(L, H);
      if (area.top) text(ctx, 'Happy New Year', W / 2, L.top * 0.56, `italic ${fitSize(ctx, 'Happy New Year', "'DM Serif Display'", W * 0.7, 54)}px 'DM Serif Display', serif`, '#c8372d');
      const big = Math.min(area.h * (area.top ? 0.42 : 0.4), 84, W * 0.16);
      const y = area.y + area.h * (area.top ? 0.4 : 0.36);
      offsetText(ctx, '2027', W / 2, y, `${big}px 'DM Serif Display', serif`, '#c8372d', '#2f6b4f', Math.max(2, big * 0.045));
      if (!area.top) text(ctx, 'HAPPY NEW YEAR', W / 2, area.y + area.h * 0.64, `${Math.min(22, W * 0.038)}px 'Bebas Neue', sans-serif`, '#2a211b', { spacing: 6 });
      text(ctx, cap, W / 2, area.y + area.h * (area.top ? 0.72 : 0.82), `${Math.min(15, W * 0.026)}px 'Special Elite', monospace`, '#8a8178');
      ctx.fillStyle = '#c8372d'; for (const sx of [-1, 1]) sparkle(ctx, W / 2 + sx * big * 1.45, y - big * 0.08, big * 0.12);
    },
  },
  {
    id: 'gingham', name: '깅엄 레드', group: '화이트',
    layout(L) { return { pad: L.pad + 18, top: L.top + 18, bottom: L.bottom + 18 }; },
    bg(ctx, W, H) {
      ctx.fillStyle = '#fffdfa'; ctx.fillRect(0, 0, W, H);
      const b = 26, s = 13; ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.rect(b, b, W - b * 2, H - b * 2); ctx.clip('evenodd');
      ctx.fillStyle = 'rgba(214,64,56,.42)';
      for (let x = 0; x < W; x += s * 2) ctx.fillRect(x, 0, s, H);
      for (let y = 0; y < H; y += s * 2) ctx.fillRect(0, y, W, s);
      ctx.restore();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.strokeRect(b, b, W - b * 2, H - b * 2);
      noise(ctx, 0.03, W, H);
    },
    cellBefore: printShadow,
    decor(ctx, W, H, L, R, t, cap) {
      const area = topOrBottom(L, H);
      const title = 'Merry & Bright', ts = fitSize(ctx, title, "'Pinyon Script'", W * 0.66, 58);
      if (area.top) text(ctx, title, W / 2, L.top * 0.58, `${ts}px 'Pinyon Script', cursive`, '#c8372d');
      text(ctx, area.top ? '2027' : title, W / 2, area.y + area.h * (area.top ? 0.32 : 0.36), area.top ? `${Math.min(46, area.h * 0.32)}px 'DM Serif Display', serif` : `${ts}px 'Pinyon Script', cursive`, '#c8372d');
      text(ctx, area.top ? cap : `2027 · ${cap}`, W / 2, area.y + area.h * (area.top ? 0.62 : 0.66), `${Math.min(15, W * 0.026)}px 'Special Elite', monospace`, '#7a6a5f');
    },
  },
  {
    id: 'merry-white', name: '메리 화이트', group: '화이트',
    bg(ctx, W, H) { ctx.fillStyle = '#fffefb'; ctx.fillRect(0, 0, W, H); noise(ctx, 0.03, W, H); },
    cellBefore: printShadow,
    decor(ctx, W, H, L, R, t, cap) {
      const area = topOrBottom(L, H);
      for (let i = 0; i < 10; i++) snowflake(ctx, 20 + ((i * 137) % (W - 40)), area.y + 12 + ((i * 53) % Math.max(20, area.h - 24)), 5 + (i % 3) * 3, '#b9c6cf', 0.45 + 0.25 * Math.sin(t * 2 + i));
      const big = Math.min(area.h * 0.42, 80, W * 0.15);
      if (area.top) text(ctx, 'Merry Christmas', W / 2, L.top * 0.56, `${fitSize(ctx, 'Merry Christmas', "'Pinyon Script'", W * 0.7, 56)}px 'Pinyon Script', cursive`, '#2f6b4f');
      text(ctx, '2027', W / 2, area.y + area.h * 0.38, `${big}px 'DM Serif Display', serif`, '#b8322a');
      text(ctx, area.top ? '& Happy New Year' : 'Merry Christmas & Happy New Year', W / 2, area.y + area.h * 0.66, `${fitSize(ctx, 'Merry Christmas & Happy New Year', "'Pinyon Script'", W * 0.8, 30)}px 'Pinyon Script', cursive`, '#2f6b4f');
      text(ctx, cap, W / 2, area.y + area.h * 0.86, `${Math.min(14, W * 0.025)}px 'Special Elite', monospace`, '#8a8178');
      holly(ctx, 30, 30, 0.85, 0.5); holly(ctx, W - 30, 30, 0.85, Math.PI - 0.5);
    },
  },
  {
    id: 'simple-white', name: '심플 화이트', group: '화이트',
    bg(ctx, W, H) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H); },
    cellBefore: printShadow,
    decor(ctx, W, H, L, R, t, cap) {
      const area = topOrBottom(L, H);
      text(ctx, '2027', W / 2, area.y + area.h * 0.42, `${Math.min(area.h * 0.26, 40)}px 'DM Serif Display', serif`, '#1d1d1f', { spacing: 8 });
      text(ctx, cap, W / 2, area.y + area.h * 0.66, `500 ${Math.min(14, W * 0.025)}px ${SYS}`, '#86868b', { spacing: 1 });
    },
  },
  {
    id: 'film-white', name: '화이트 필름', group: '화이트',
    layout(L) { return L.id === 'row' ? { top: 64, bottom: 150 } : { pad: 64 }; },
    bg(ctx, W, H, L) {
      ctx.fillStyle = '#f6f4ef'; ctx.fillRect(0, 0, W, H); noise(ctx, 0.04, W, H);
      const hole = (x, y, w, h) => { ctx.fillStyle = '#e3dfd6'; rrect(ctx, x, y, w, h, 4); ctx.fillStyle = 'rgba(0,0,0,.06)'; rrect(ctx, x, y, w, 3, 2); };
      if (L.id === 'row') { for (let x = 16; x < W - 16; x += 34) { hole(x, 18, 18, 24); hole(x, H - L.bottom + 12, 18, 24); } }
      else { for (let y = 18; y < H - 18; y += 34) { hole(18, y, 24, 18); hole(W - 42, y, 24, 18); } }
    },
    cellBefore: printShadow,
    cellAfter(ctx, r) { text(ctx, "'27 01 01", r.x + r.w - 12, r.y + r.h - 14, `${Math.max(18, r.w * 0.06)}px 'VT323', monospace`, '#ff9a3d', { align: 'right', shadow: 'rgba(255,120,30,.8)', blur: 6 }); },
    decor(ctx, W, H, L, R, t, cap) {
      const area = topOrBottom(L, H);
      ctx.save(); ctx.fillStyle = '#b0a89c'; ctx.font = "14px 'VT323', monospace"; R.forEach((r, i) => ctx.fillText(`${i + 1}  ▸ ${i + 1}A`, r.x + 4, r.y - 7)); ctx.restore();
      text(ctx, '2027', W / 2, area.y + area.h * 0.4, `${Math.min(area.h * 0.42, 66)}px 'Bebas Neue', sans-serif`, '#2a211b', { spacing: 10 });
      text(ctx, `WARM 400  ·  ${cap}`, W / 2, area.y + area.h * 0.72, `${Math.min(20, W * 0.032)}px 'VT323', monospace`, '#d9822b');
    },
  },
  {
    id: 'noir', name: '블랙 무드', group: '심플', stagger: true,
    layout(L) { return L.id === 'grid' ? { top: 150, bottom: 110, gap: 22 } : {}; },
    bg(ctx, W, H) { ctx.fillStyle = '#050505'; ctx.fillRect(0, 0, W, H); },
    cellAfter(ctx, r) {
      const g = ctx.createLinearGradient(r.x, 0, r.x + r.w, 0); g.addColorStop(0, 'rgba(0,0,0,.35)'); g.addColorStop(0.08, 'rgba(0,0,0,0)'); g.addColorStop(0.92, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.35)');
      ctx.fillStyle = g; ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeStyle = 'rgba(255,250,240,.07)'; ctx.lineWidth = 1; ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    },
    decor(ctx, W, H, L, R, t, cap) {
      const area = topOrBottom(L, H);
      if (area.top) text(ctx, cap, W / 2, L.top * 0.52, `700 ${fitSize(ctx, cap, 'system-ui', W * 0.8, 34)}px -apple-system, 'Helvetica Neue', system-ui, sans-serif`, '#f2f2f2');
      text(ctx, '2 0 2 7', W / 2, area.y + area.h * (area.top ? 0.5 : 0.38), `${Math.min(28, area.h * 0.3)}px 'Bebas Neue', sans-serif`, 'rgba(255,255,255,.75)', { spacing: 4 });
      if (!area.top) text(ctx, cap, W / 2, area.y + area.h * 0.66, `${Math.min(16, W * 0.03)}px 'Gowun Dodum', sans-serif`, 'rgba(255,255,255,.55)');
    },
  },
  {
    id: 'magic-night', name: '마법 학교 · 밤', group: '마법 학교',
    layout(L) { return L.id === 'strip' ? { bottom: 250, pad: 40, top: 40 } : L.id === 'grid' ? { top: 150, bottom: 220 } : { bottom: 190 }; },
    bg(ctx, W, H, L, R, t) {
      const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0d1330'); g.addColorStop(0.6, '#1d1433'); g.addColorStop(1, '#2b0f1e'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      stars(ctx, W, H, Math.round(W * H / 4000), '#fff1c8', t, 7); noise(ctx, 0.08, W, H);
      ctx.strokeStyle = '#c9a45a'; ctx.lineWidth = 2; ctx.strokeRect(12, 12, W - 24, H - 24); ctx.lineWidth = 0.8; ctx.strokeRect(18, 18, W - 36, H - 36);
      for (const [x, y, sx, sy] of [[18, 18, 1, 1], [W - 18, 18, -1, 1], [18, H - 18, 1, -1], [W - 18, H - 18, -1, -1]]) corner(ctx, x, y, 1.2, sx, sy, '#c9a45a');
    },
    cellBefore(ctx, r) { ctx.fillStyle = '#c9a45a'; ctx.fillRect(r.x - 4, r.y - 4, r.w + 8, r.h + 8); ctx.fillStyle = '#120c08'; ctx.fillRect(r.x - 2, r.y - 2, r.w + 4, r.h + 4); },
    cellAfter(ctx, r) { ctx.strokeStyle = 'rgba(201,164,90,.6)'; ctx.lineWidth = 1; ctx.strokeRect(r.x + 5, r.y + 5, r.w - 10, r.h - 10); },
    decor(ctx, W, H, L, R, t, cap) {
      const area = topOrBottom(L, H);
      // 초승달
      ctx.save(); ctx.fillStyle = '#f6e7b8'; ctx.shadowColor = 'rgba(255,230,160,.7)'; ctx.shadowBlur = 18; ctx.beginPath(); ctx.arc(W - 60, H - L.bottom + 40, 16, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0; ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.arc(W - 52, H - L.bottom + 34, 14, 0, TAU); ctx.fill(); ctx.restore();
      castle(ctx, 22, H - 22, W - 44, Math.min(area.h * 0.35, 80), '#07070f', '#ffcf6b', t);
      const cs = Math.min(40, area.h * 0.18);
      if (area.top) {
        for (let i = 0; i < 7; i++) candle(ctx, W * (0.1 + i * 0.133), L.top * 0.18 + (i % 2) * 10, cs * 0.9, t, i);
        text(ctx, 'Annus Mirabilis', W / 2, L.top * 0.72, `700 ${fitSize(ctx, 'Annus Mirabilis', "'Cinzel Decorative'", W * 0.75, 42)}px 'Cinzel Decorative', serif`, '#e2c27a', { shadow: 'rgba(255,200,110,.6)' });
        text(ctx, 'MMXXVII · 2027', W / 2, area.y + area.h * 0.18, `${Math.min(22, W * 0.03)}px 'Cinzel', serif`, '#e2c27a', { spacing: 5 });
        text(ctx, cap, W / 2, area.y + area.h * 0.36, `italic ${Math.min(20, W * 0.03)}px 'IM Fell English', serif`, '#efe2c4');
      } else {
        candle(ctx, W * 0.12, area.y + area.h * 0.2, cs, t, 1); candle(ctx, W * 0.88, area.y + area.h * 0.24, cs, t, 2);
        text(ctx, 'Annus Mirabilis', W / 2, area.y + area.h * 0.2, `700 ${fitSize(ctx, 'Annus Mirabilis', "'Cinzel Decorative'", W * 0.62, 40)}px 'Cinzel Decorative', serif`, '#e2c27a', { shadow: 'rgba(255,200,110,.6)' });
        text(ctx, 'MMXXVII · 2027', W / 2, area.y + area.h * 0.38, `${Math.min(20, W * 0.035)}px 'Cinzel', serif`, '#e2c27a', { spacing: 5 });
        text(ctx, cap, W / 2, area.y + area.h * 0.52, `italic ${Math.min(18, W * 0.032)}px 'IM Fell English', serif`, '#efe2c4');
      }
    },
  },
  {
    id: 'magic-parchment', name: '마법 학교 · 양피지', group: '마법 학교',
    layout(L) { return L.id === 'grid' ? { top: 140, bottom: 190 } : L.id === 'strip' ? { bottom: 230, pad: 40, top: 40 } : { bottom: 170 }; },
    bg(ctx, W, H) {
      ctx.fillStyle = '#e8d5ae'; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 9; i++) { const x = ((i * 241) % W), y = ((i * 397) % H), r = 60 + (i % 4) * 40; const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(150,100,40,.12)'); g.addColorStop(1, 'rgba(150,100,40,0)'); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); }
      vignette(ctx, W, H, 'rgba(90,50,15,A)', 0.5); noise(ctx, 0.2, W, H);
      ctx.strokeStyle = '#6b1f22'; ctx.lineWidth = 2.2; ctx.strokeRect(14, 14, W - 28, H - 28); ctx.lineWidth = 0.8; ctx.strokeRect(20, 20, W - 40, H - 40);
      for (const [x, y, sx, sy] of [[20, 20, 1, 1], [W - 20, 20, -1, 1], [20, H - 20, 1, -1], [W - 20, H - 20, -1, -1]]) corner(ctx, x, y, 1, sx, sy, '#6b1f22');
    },
    cellBefore(ctx, r) { ctx.fillStyle = 'rgba(60,30,10,.25)'; ctx.fillRect(r.x - 3, r.y - 1, r.w + 6, r.h + 6); },
    cellAfter(ctx, r) { ctx.strokeStyle = '#3b2416'; ctx.lineWidth = 1.5; ctx.strokeRect(r.x, r.y, r.w, r.h); },
    decor(ctx, W, H, L, R, t, cap) {
      const area = topOrBottom(L, H);
      const ink = '#3b2416';
      if (area.top) {
        text(ctx, 'A Year of Magic', W / 2, L.top * 0.55, `${fitSize(ctx, 'A Year of Magic', "'IM Fell English'", W * 0.75, 52)}px 'IM Fell English', serif`, ink);
        text(ctx, '— MMXXVII —', W / 2, area.y + area.h * 0.28, `${Math.min(24, W * 0.035)}px 'Cinzel', serif`, '#6b1f22', { spacing: 6 });
        text(ctx, cap, W / 2, area.y + area.h * 0.52, `italic ${Math.min(20, W * 0.03)}px 'IM Fell English', serif`, ink);
        waxSeal(ctx, W - 70, area.y + area.h * 0.55, 30, '27');
      } else {
        text(ctx, 'A Year of Magic', W / 2, area.y + area.h * 0.3, `${fitSize(ctx, 'A Year of Magic', "'IM Fell English'", W * 0.7, 50)}px 'IM Fell English', serif`, ink);
        text(ctx, '— MMXXVII —', W / 2, area.y + area.h * 0.52, `${Math.min(22, W * 0.038)}px 'Cinzel', serif`, '#6b1f22', { spacing: 6 });
        text(ctx, cap, W / 2, area.y + area.h * 0.7, `italic ${Math.min(18, W * 0.032)}px 'IM Fell English', serif`, ink);
        waxSeal(ctx, W / 2, H - 52, 26, '27');
      }
      ctx.save(); ctx.fillStyle = ink; for (let i = 0; i < 12; i++) { ctx.globalAlpha = 0.35; const x = 30 + ((i * 173) % (W - 60)), y = area.y + 10 + ((i * 71) % Math.max(10, area.h - 30)); star4(ctx, x, y, 4 + (i % 3) * 2); } ctx.restore();
    },
  },
];

function star4(ctx, x, y, r) { ctx.beginPath(); ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r); ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill(); }
function rrect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); ctx.fill(); }
function topOrBottom(L, H) { return { top: L.top > 80, y: H - L.bottom, h: L.bottom }; }

/** 레이아웃 + 테마 → 캔버스 크기와 칸 위치 */
export function geometry(layoutId, themeId, orient = 'land') {
  const lay = LAYOUTS.find((l) => l.id === layoutId);
  const base = { ...lay, ...dims(lay, orient) };
  const theme = THEMES.find((t) => t.id === themeId);
  const L = { ...base, ...(theme.layout ? theme.layout(base) : {}) };
  const st = theme.stagger && L.cols > 1 ? Math.round(L.ch * 0.1) : 0;
  let W = L.pad * 2 + L.cols * L.cw + (L.cols - 1) * L.gap;
  let H = L.top + L.rows * L.ch + (L.rows - 1) * L.gap + L.bottom + st;
  W += W % 2; H += H % 2; // H.264 인코딩은 짝수 크기 필요
  const R = [];
  for (let r = 0; r < L.rows; r++) for (let c = 0; c < L.cols; c++) R.push({ x: L.pad + c * (L.cw + L.gap), y: L.top + r * (L.ch + L.gap) + (c % 2 ? st : 0), w: L.cw, h: L.ch });
  return { W, H, L: { ...L, bottom: L.bottom + st }, R, theme };
}

/** 이미지(4:3 원본)를 칸 비율로 가운데 크롭해서 채움 */
function drawCover(ctx, img, r) {
  const iw = img.width, ih = img.height, a = r.w / r.h;
  let sw = iw, sh = iw / a; if (sh > ih) { sh = ih; sw = ih * a; }
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, r.x, r.y, r.w, r.h);
}

export function drawFrame(ctx, geo, images, t = 0, caption = '', opts = {}) {
  const { W, H, L, R, theme } = geo;
  ctx.save(); ctx.clearRect(0, 0, W, H);
  theme.bg(ctx, W, H, L, R, t);
  R.forEach((r, i) => {
    theme.cellBefore?.(ctx, r, i, t);
    const img = images[i];
    if (img) drawCover(ctx, img, r); else { ctx.fillStyle = '#3a302a'; ctx.fillRect(r.x, r.y, r.w, r.h); }
    theme.cellAfter?.(ctx, r, i, t);
    if (opts.gloss !== false) sheen(ctx, r, t);
  });
  theme.decor(ctx, W, H, L, R, t, caption);
  ctx.restore();
}

export function renderFrame(layoutId, themeId, images, t = 0, caption = '', canvas = document.createElement('canvas'), opts = {}) {
  const geo = geometry(layoutId, themeId, opts.orient);
  if (canvas.width !== geo.W || canvas.height !== geo.H) { canvas.width = geo.W; canvas.height = geo.H; }
  drawFrame(canvas.getContext('2d'), geo, images, t, caption, opts);
  return canvas;
}

/** 미리보기용 가짜 사진 */
export function placeholder() {
  const c = document.createElement('canvas'); c.width = 360; c.height = 270; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 270); g.addColorStop(0, '#8c7a6b'); g.addColorStop(1, '#4d3f36'); x.fillStyle = g; x.fillRect(0, 0, 360, 270);
  x.fillStyle = '#d9c3ac'; x.beginPath(); x.ellipse(180, 120, 48, 60, 0, 0, TAU); x.fill();
  x.fillStyle = '#2c221d'; x.beginPath(); x.ellipse(180, 300, 110, 90, 0, 0, TAU); x.fill();
  return c;
}
