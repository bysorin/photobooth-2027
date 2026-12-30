// WebGL 렌더러 (3패스)
//  1) 보정: 얼굴 형태 워프 + 피부/팔자/조명  → FBO A
//  2) 블러: 1/4 해상도 가우시안 (가로 → 세로) → FBO C   (광·블룸·입체감 계산용)
//  3) 그레이딩: 톤(맥북 웜 / 흑백 화보) + 광 + 그레인 + 비네팅 → 화면
//
// 참고한 알고리즘
// - 얼굴 워프: GPUPixel FaceReshapeFilter의 curveWarp (Gustafsson "Interactive Image Warping" 계열)
// - 피부: GPUPixel BeautyFaceUnitFilter 방식의 국소 평균/분산 기반 엣지 보존 스무딩 + 고주파 일부 복원
// - 미백/화사함: 美颜 계열 로그 커브 log(c*(β-1)+1)/log(β)

export const MAX_OPS = 48; // 얼굴 2명 × (갸름 13 + 중안부 3 + 크기 1 + 눈썹 4)

const VS = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5); // (0,0) = 좌상단
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const HEAD = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUv;
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
`;

// ---------------- 1) 보정 ----------------
const FS_BEAUTY = HEAD + `
uniform sampler2D uTex;
uniform sampler2D uMask;
uniform vec2 uRes;
uniform vec4 uCrop;            // srcUv = uCrop.xy + uv * uCrop.zw (zw.x < 0 → 좌우 반전)
uniform vec4 uOpA[${MAX_OPS}];
uniform vec4 uOpB[${MAX_OPS}]; // delta, radius, type, extra
uniform int uOpN;
uniform float uSmooth, uFold, uLight, uGain, uBlurPx;

vec2 curveWarp(vec2 p, vec2 o, vec2 t, float delta, float radius) {
  float ratio = clamp(1.0 - distance(p, o) / radius, 0.0, 1.0);
  ratio = ratio * ratio * (3.0 - 2.0 * ratio); // 부드러운 감쇠 → 배경 휘어짐 최소화
  return p - (t - o) * delta * ratio;
}
vec2 midWarp(vec2 p, vec2 o, vec2 t, float delta, float radius) {
  vec2 ax = o - t; float L = length(ax); ax /= L;
  float s = dot(p - t, ax) / L;
  float wAxis = smoothstep(0.05, 0.75, s);
  float ratio = clamp(1.0 - distance(p, o) / radius, 0.0, 1.0);
  ratio = ratio * ratio * (3.0 - 2.0 * ratio);
  return p - (t - o) * delta * ratio * wAxis;
}
vec2 shrinkWarp(vec2 p, vec2 c, float k, float R) {
  vec2 d = p - c; float r = length(d) / R;
  float f = clamp(1.0 - r * r, 0.0, 1.0); f *= f;
  return c + d * (1.0 + k * f);
}
// 눈썹 두께: 눈썹 중심선 기준 수직 방향만 확대/축소 (타원 감쇠)
vec2 browScale(vec2 p, vec2 c, vec2 u, float k, float Ra, float Rp) {
  vec2 n = vec2(-u.y, u.x); vec2 d = p - c;
  float a = dot(d, u), b = dot(d, n);
  float f = clamp(1.0 - (a * a) / (Ra * Ra) - (b * b) / (Rp * Rp), 0.0, 1.0); f *= f;
  return c + u * a + n * (b / (1.0 + k * f));
}
// 눈썹 각도: 눈썹 앞머리를 축으로 회전, 눈썹 중심 기준 감쇠
vec2 rotWarp(vec2 p, vec2 pivot, vec2 c, float ang, float R) {
  float r = distance(p, c) / R; float f = clamp(1.0 - r * r, 0.0, 1.0); f *= f;
  float a = -ang * f; float cs = cos(a), sn = sin(a); vec2 d = p - pivot;
  return pivot + vec2(d.x * cs - d.y * sn, d.x * sn + d.y * cs);
}
vec3 src(vec2 uv) { return texture2D(uTex, uCrop.xy + clamp(uv, 0.0, 1.0) * uCrop.zw).rgb; }

void main() {
  vec2 p = vUv * uRes;
  for (int i = 0; i < ${MAX_OPS}; i++) {
    if (i >= uOpN) break;
    vec4 a = uOpA[i]; vec4 b = uOpB[i];
    if (b.z < 0.5) p = curveWarp(p, a.xy, a.zw, b.x, b.y);
    else if (b.z < 1.5) p = midWarp(p, a.xy, a.zw, b.x, b.y);
    else if (b.z < 2.5) p = shrinkWarp(p, a.xy, b.x, b.y);
    else if (b.z < 3.5) p = browScale(p, a.xy, a.zw, b.x, b.y, b.w);
    else p = rotWarp(p, a.xy, a.zw, b.x, b.y);
  }
  vec2 uv = p / uRes;
  vec3 c = src(uv);

  // 마스크(저해상도) 5탭 평균으로 경계를 더 부드럽게
  vec2 mpx = 3.0 / uRes;
  vec4 m = texture2D(uMask, uv) * 0.4
         + texture2D(uMask, uv + vec2(mpx.x, 0.0)) * 0.15 + texture2D(uMask, uv - vec2(mpx.x, 0.0)) * 0.15
         + texture2D(uMask, uv + vec2(0.0, mpx.y)) * 0.15 + texture2D(uMask, uv - vec2(0.0, mpx.y)) * 0.15;
  float skin = m.r, fold = m.g, face = m.b;

  if ((skin > 0.004 && uSmooth > 0.0) || (fold > 0.004 && uFold > 0.0)) {
    vec2 st = uBlurPx / uRes;
    vec3 sum = c; float l0 = luma(c); float sumL2 = l0 * l0; float n = 1.0;
    vec3 sumW = vec3(0.0);
    for (int ring = 1; ring <= 3; ring++) {
      float r = float(ring);
      for (int k = 0; k < 8; k++) {
        float ang = (float(k) + 0.5 * mod(r, 2.0)) * 0.785398;
        vec3 s = src(uv + vec2(cos(ang), sin(ang)) * st * r);
        sum += s; float ls = luma(s); sumL2 += ls * ls; n += 1.0;
        if (ring == 3) sumW += s;
      }
    }
    vec3 mean = sum / n;
    float ml = luma(mean);
    float var = max(sumL2 / n - ml * ml, 0.0);
    // 붉은 기가 있는 피부톤일수록 강하게 (GPUPixel의 p 항)
    float skinLike = clamp((min(c.r, mean.r - 0.05) - 0.15) * 4.0, 0.0, 1.0);
    float kS = (1.0 - var / (var + 0.0035)) * skinLike * skin * uSmooth;
    kS = clamp(kS, 0.0, 0.92);
    vec3 hp = c - mean;
    vec3 sm = mix(c, mean, kS) + hp * kS * 0.18; // 결 18% 유지 → 플라스틱 느낌 방지
    // 팔자: 주변보다 어두운 골만 밝혀 메우고 한 번 더 부드럽게
    vec3 wide = sumW / 8.0;
    float lift = max(luma(wide) - luma(sm), 0.0);
    float kF = fold * uFold;
    sm = mix(sm, wide, kF * 0.45);
    sm += lift * kF * 1.35;
    c = sm;
    // 맑은 톤: 살짝 화사하게, 노란기는 덜고 맑은 핑크 한 방울
    float bright = skin * uSmooth;
    vec3 logc = log(c * 2.2 + 1.0) / log(3.2);
    c = mix(c, logc, bright * 0.35);
    c += vec3(0.010, -0.004, 0.006) * bright;
  }

  if (uLight > 0.0) {
    c *= mix(1.0, uGain, uLight);
    float L = luma(c);
    float sh = (1.0 - L); sh *= sh;
    c += (1.0 - c) * sh * 0.22 * uLight * (0.55 + 0.45 * face);       // 그림자 리프트
    c = mix(c, c * 1.04 + 0.015, face * 0.6 * uLight);                // 얼굴에 은은한 키라이트
    c = min(c, vec3(1.0));
    c = c - max(c - 0.92, 0.0) * 0.5;                                    // 하이라이트 롤오프
  }
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

// ---------------- 2) 블러 (9탭 가우시안, 선형 샘플링 가중치) ----------------
const FS_BLUR = HEAD + `
uniform sampler2D uSrc;
uniform vec2 uDir;
vec3 T(vec2 uv) { return texture2D(uSrc, vec2(uv.x, 1.0 - uv.y)).rgb; } // FBO는 상하 반전
void main() {
  vec3 s = T(vUv) * 0.2270270270;
  s += (T(vUv + uDir * 1.3846153846) + T(vUv - uDir * 1.3846153846)) * 0.3162162162;
  s += (T(vUv + uDir * 3.2307692308) + T(vUv - uDir * 3.2307692308)) * 0.0702702703;
  gl_FragColor = vec4(s, 1.0);
}`;

// ---------------- 3) 그레이딩 ----------------
const FS_GRADE = HEAD + `
uniform sampler2D uImg;
uniform sampler2D uBlur;
uniform sampler2D uMask;
uniform vec2 uRes;
uniform int uTone;       // 0 원본, 1 맥북 웜, 2 흑백 화보
uniform float uTime;
vec3 T(sampler2D s, vec2 uv) { return texture2D(s, vec2(uv.x, 1.0 - uv.y)).rgb; }
void main() {
  vec2 uv = vUv;
  vec3 c = T(uImg, uv), bl = T(uBlur, uv);
  vec4 m = texture2D(uMask, uv);
  float skin = m.r, face = m.b;
  vec2 q = uv - 0.5; float vig = dot(q, q);
  float grain = hash(floor(uv * uRes) + fract(uTime * 7.0) * 113.0) - 0.5;

  if (uTone == 1) {
    // 맥북 웜: 방 조명(텅스텐) 아래 웹캠. 살짝 무른 초점, 따뜻한 광, 뜬 블랙
    vec3 bloom = max(bl - 0.5, 0.0);
    c = mix(c, bl, 0.1);
    c += bloom * vec3(0.7, 0.6, 0.5);
    c *= vec3(1.055, 1.0, 0.9);
    float L = luma(c);
    c = mix(vec3(L), c, 0.9);
    c = c * 0.93 + vec3(0.04, 0.03, 0.025);
    c = c - max(c - 0.88, 0.0) * 0.55;
    c *= 1.0 - vig * 0.5;
    c += grain * 0.035 * (1.0 - L * 0.6);
  } else if (uTone == 2) {
    // 흑백 화보: 레드 필터 계열 변환(피부 매끈) + 정면 소프트 조명 + 광대·콧대·입술 광 + 입체감 + 고운 그레인
    vec3 Wt = vec3(0.42, 0.46, 0.12);
    float L = dot(c, Wt), Lb = dot(bl, Wt);
    L += (L - Lb) * 0.34 * (1.0 - skin * 0.45);   // 입체감: 윤곽과 음영은 살리고 피부결은 덜
    L += face * 0.04 * (1.0 - L);                  // 얼굴 정면 소프트 키라이트
    float spec = smoothstep(0.62, 0.9, L) * (0.4 + 0.6 * face);
    L += spec * 0.08;                              // 하이라이트 윤기
    L += max(Lb - 0.55, 0.0) * 0.6;                // 하이라이트 주변 은은한 광
    L = clamp(L, 0.0, 1.0);
    L = mix(L, L * L * (3.0 - 2.0 * L), 0.5);      // S커브: 깊은 블랙과 맑은 화이트
    L = L - max(L - 0.84, 0.0) * 0.5;              // 하이라이트가 하얗게 날아가지 않게
    L = 0.03 + L * 0.95;
    L *= 1.0 - vig * 0.35;
    L += grain * 0.065 * (0.45 + 0.55 * (1.0 - abs(L - 0.5) * 2.0));
    c = mix(vec3(0.04, 0.041, 0.045), vec3(0.965, 0.96, 0.952), clamp(L, 0.0, 1.0));
  } else {
    c += grain * 0.01;
  }
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

export class BeautyRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, premultipliedAlpha: false, antialias: false });
    if (!gl) throw new Error('WebGL을 쓸 수 없는 브라우저예요.');
    this.gl = gl;
    this.buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.pB = this._program(FS_BEAUTY, ['uTex', 'uMask', 'uRes', 'uCrop', 'uOpA', 'uOpB', 'uOpN', 'uSmooth', 'uFold', 'uLight', 'uGain', 'uBlurPx']);
    this.pX = this._program(FS_BLUR, ['uSrc', 'uDir']);
    this.pG = this._program(FS_GRADE, ['uImg', 'uBlur', 'uMask', 'uRes', 'uTone', 'uTime']);
    this.texVideo = this._tex(); this.texMask = this._tex();
    const W = canvas.width, H = canvas.height;
    this.qw = Math.round(W / 4); this.qh = Math.round(H / 4);
    this.fA = this._fbo(W, H); this.fB = this._fbo(this.qw, this.qh); this.fC = this._fbo(this.qw, this.qh);
    this.opA = new Float32Array(MAX_OPS * 4);
    this.opB = new Float32Array(MAX_OPS * 4);
  }
  _tex(w = 1, h = 1) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, w === 1 ? new Uint8Array([0, 0, 0, 255]) : null);
    return t;
  }
  _fbo(w, h) {
    const gl = this.gl, tex = this._tex(w, h), fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fb, tex, w, h };
  }
  _program(fs, names) {
    const gl = this.gl;
    const mk = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (const n of names) u[n] = gl.getUniformLocation(p, n);
    return { p, u, a: gl.getAttribLocation(p, 'aPos') };
  }
  _use(prog, target, w, h) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(prog.p);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.enableVertexAttribArray(prog.a);
    gl.vertexAttribPointer(prog.a, 2, gl.FLOAT, false, 0, 0);
  }
  _bind(unit, tex, loc) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc, unit); }

  render(video, mask, crop, ops, s) {
    const gl = this.gl, W = this.canvas.width, H = this.canvas.height;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.texVideo);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.texMask);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);

    // 1) 보정 → A
    const B = this.pB; this._use(B, this.fA, W, H);
    this._bind(0, this.texVideo, B.u.uTex); this._bind(1, this.texMask, B.u.uMask);
    const vw = video.videoWidth, vh = video.videoHeight;
    gl.uniform4f(B.u.uCrop, (crop.x + crop.w) / vw, crop.y / vh, -crop.w / vw, crop.h / vh); // 거울 모드
    gl.uniform2f(B.u.uRes, W, H);
    const n = Math.min(ops.length, MAX_OPS);
    this.opA.fill(0); this.opB.fill(0);
    for (let i = 0; i < n; i++) {
      const op = ops[i];
      this.opA.set([op.o[0], op.o[1], op.t ? op.t[0] : 0, op.t ? op.t[1] : 0], i * 4);
      this.opB.set([op.delta, op.radius, op.type, op.extra || 0], i * 4);
    }
    gl.uniform4fv(B.u.uOpA, this.opA); gl.uniform4fv(B.u.uOpB, this.opB); gl.uniform1i(B.u.uOpN, n);
    gl.uniform1f(B.u.uSmooth, s.smooth); gl.uniform1f(B.u.uFold, s.fold); gl.uniform1f(B.u.uLight, s.light);
    gl.uniform1f(B.u.uGain, s.gain); gl.uniform1f(B.u.uBlurPx, s.blurPx);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 2) 블러 A → B(가로) → C(세로)
    const X = this.pX;
    this._use(X, this.fB, this.qw, this.qh); this._bind(0, this.fA.tex, X.u.uSrc); gl.uniform2f(X.u.uDir, 1 / this.qw, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this._use(X, this.fC, this.qw, this.qh); this._bind(0, this.fB.tex, X.u.uSrc); gl.uniform2f(X.u.uDir, 0, 1 / this.qh); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 3) 그레이딩 → 화면
    const G = this.pG; this._use(G, null, W, H);
    this._bind(0, this.fA.tex, G.u.uImg); this._bind(1, this.fC.tex, G.u.uBlur); this._bind(2, this.texMask, G.u.uMask);
    gl.uniform2f(G.u.uRes, W, H); gl.uniform1i(G.u.uTone, s.tone); gl.uniform1f(G.u.uTime, s.time);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
