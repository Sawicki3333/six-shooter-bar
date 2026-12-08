'use strict';
// Mały silnik 3D na WebGL2: macierze, bryły, oświetlenie (lampa + otoczenie), mgła, tekstury, przezroczystość, picking.
const GL3 = (() => {
  // ------------------------------------------------------------ matematyka (macierze kolumnowe)
  const M4 = {
    ident() { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
    mul(a, b, o) { o = o || new Float32Array(16);
      const r = new Float32Array(16);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; r[i * 4 + j] = s; }
      o.set(r); return o; },
    persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2), m = new Float32Array(16); m[0] = t / asp; m[5] = t; m[10] = (f + n) / (n - f); m[11] = -1; m[14] = 2 * f * n / (n - f); return m; },
    rot3(rx, ry, rz) { // R = Ry * Rx * Rz (wiersze)
      const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
      const Ry = [cy, 0, sy, 0, 1, 0, -sy, 0, cy], Rx = [1, 0, 0, 0, cx, -sx, 0, sx, cx], Rz = [cz, -sz, 0, sz, cz, 0, 0, 0, 1];
      return m3mul(m3mul(Ry, Rx), Rz); },
    trs(p, r, s, o) { o = o || new Float32Array(16); const R = M4.rot3(r[0], r[1], r[2]);
      o[0] = R[0] * s[0]; o[1] = R[3] * s[0]; o[2] = R[6] * s[0]; o[3] = 0;
      o[4] = R[1] * s[1]; o[5] = R[4] * s[1]; o[6] = R[7] * s[1]; o[7] = 0;
      o[8] = R[2] * s[2]; o[9] = R[5] * s[2]; o[10] = R[8] * s[2]; o[11] = 0;
      o[12] = p[0]; o[13] = p[1]; o[14] = p[2]; o[15] = 1; return o; },
    invert(m) { const inv = new Float32Array(16);
      inv[0] = m[5] * m[10] * m[15] - m[5] * m[11] * m[14] - m[9] * m[6] * m[15] + m[9] * m[7] * m[14] + m[13] * m[6] * m[11] - m[13] * m[7] * m[10];
      inv[4] = -m[4] * m[10] * m[15] + m[4] * m[11] * m[14] + m[8] * m[6] * m[15] - m[8] * m[7] * m[14] - m[12] * m[6] * m[11] + m[12] * m[7] * m[10];
      inv[8] = m[4] * m[9] * m[15] - m[4] * m[11] * m[13] - m[8] * m[5] * m[15] + m[8] * m[7] * m[13] + m[12] * m[5] * m[11] - m[12] * m[7] * m[9];
      inv[12] = -m[4] * m[9] * m[14] + m[4] * m[10] * m[13] + m[8] * m[5] * m[14] - m[8] * m[6] * m[13] - m[12] * m[5] * m[10] + m[12] * m[6] * m[9];
      inv[1] = -m[1] * m[10] * m[15] + m[1] * m[11] * m[14] + m[9] * m[2] * m[15] - m[9] * m[3] * m[14] - m[13] * m[2] * m[11] + m[13] * m[3] * m[10];
      inv[5] = m[0] * m[10] * m[15] - m[0] * m[11] * m[14] - m[8] * m[2] * m[15] + m[8] * m[3] * m[14] + m[12] * m[2] * m[11] - m[12] * m[3] * m[10];
      inv[9] = -m[0] * m[9] * m[15] + m[0] * m[11] * m[13] + m[8] * m[1] * m[15] - m[8] * m[3] * m[13] - m[12] * m[1] * m[11] + m[12] * m[3] * m[9];
      inv[13] = m[0] * m[9] * m[14] - m[0] * m[10] * m[13] - m[8] * m[1] * m[14] + m[8] * m[2] * m[13] + m[12] * m[1] * m[10] - m[12] * m[2] * m[9];
      inv[2] = m[1] * m[6] * m[15] - m[1] * m[7] * m[14] - m[5] * m[2] * m[15] + m[5] * m[3] * m[14] + m[13] * m[2] * m[7] - m[13] * m[3] * m[6];
      inv[6] = -m[0] * m[6] * m[15] + m[0] * m[7] * m[14] + m[4] * m[2] * m[15] - m[4] * m[3] * m[14] - m[12] * m[2] * m[7] + m[12] * m[3] * m[6];
      inv[10] = m[0] * m[5] * m[15] - m[0] * m[7] * m[13] - m[4] * m[1] * m[15] + m[4] * m[3] * m[13] + m[12] * m[1] * m[7] - m[12] * m[3] * m[5];
      inv[14] = -m[0] * m[5] * m[14] + m[0] * m[6] * m[13] + m[4] * m[1] * m[14] - m[4] * m[2] * m[13] - m[12] * m[1] * m[6] + m[12] * m[2] * m[5];
      inv[3] = -m[1] * m[6] * m[11] + m[1] * m[7] * m[10] + m[5] * m[2] * m[11] - m[5] * m[3] * m[10] - m[9] * m[2] * m[7] + m[9] * m[3] * m[6];
      inv[7] = m[0] * m[6] * m[11] - m[0] * m[7] * m[10] - m[4] * m[2] * m[11] + m[4] * m[3] * m[10] + m[8] * m[2] * m[7] - m[8] * m[3] * m[6];
      inv[11] = -m[0] * m[5] * m[11] + m[0] * m[7] * m[9] + m[4] * m[1] * m[11] - m[4] * m[3] * m[9] - m[8] * m[1] * m[7] + m[8] * m[3] * m[5];
      inv[15] = m[0] * m[5] * m[10] - m[0] * m[6] * m[9] - m[4] * m[1] * m[10] + m[4] * m[2] * m[9] + m[8] * m[1] * m[6] - m[8] * m[2] * m[5];
      let det = m[0] * inv[0] + m[1] * inv[4] + m[2] * inv[8] + m[3] * inv[12]; det = det ? 1 / det : 0;
      for (let i = 0; i < 16; i++) inv[i] *= det; return inv; },
    xform(m, v) { const x = v[0], y = v[1], z = v[2], w = m[3] * x + m[7] * y + m[11] * z + m[15];
      return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w, w]; },
  };
  function m3mul(a, b) { const r = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]; return r; }
  function normalMat(m, o) { // odwrotność-transpozycja górnej 3x3
    const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10];
    const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
    let det = a * A + b * B + c * C; det = det ? 1 / det : 0;
    o[0] = A * det; o[1] = B * det; o[2] = C * det;
    o[3] = -(b * i - c * h) * det; o[4] = (a * i - c * g) * det; o[5] = -(a * h - b * g) * det;
    o[6] = (b * f - c * e) * det; o[7] = -(a * f - c * d) * det; o[8] = (a * e - b * d) * det;
    return o; }
  function hex(h) { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }

  // ------------------------------------------------------------ geometria
  function G(pos, nrm, uv, idx) { return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), uv: new Float32Array(uv), idx: new Uint16Array(idx) }; }
  function box(w, h, d, faceUV) {
    const P = [], N = [], U = [], I = []; const x = w / 2, y = h / 2, z = d / 2;
    const faces = [[[1, 0, 0], [[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]]], [[-1, 0, 0], [[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]]],
      [[0, 1, 0], [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]]], [[0, -1, 0], [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]]],
      [[0, 0, 1], [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]]], [[0, 0, -1], [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]]]];
    faces.forEach(([n, vs], f) => { const b = P.length / 3; const uvr = faceUV ? faceUV(f) : [0, 0, 1, 1];
      const uvs = [[uvr[0], uvr[3]], [uvr[2], uvr[3]], [uvr[2], uvr[1]], [uvr[0], uvr[1]]];
      vs.forEach((v, k) => { P.push(...v); N.push(...n); U.push(...uvs[k]); }); I.push(b, b + 1, b + 2, b, b + 2, b + 3); });
    return G(P, N, U, I); }
  function sphere(r, ws = 16, hs = 12, t0 = 0, tl = Math.PI, p0 = 0, pl = Math.PI * 2) {
    const P = [], N = [], U = [], I = [];
    for (let y = 0; y <= hs; y++) { const v = y / hs, th = t0 + v * tl;
      for (let x = 0; x <= ws; x++) { const u = x / ws, ph = p0 + u * pl;
        const nx = -Math.cos(ph) * Math.sin(th), ny = Math.cos(th), nz = Math.sin(ph) * Math.sin(th);
        P.push(nx * r, ny * r, nz * r); N.push(nx, ny, nz); U.push(u, v); } }
    for (let y = 0; y < hs; y++) for (let x = 0; x < ws; x++) { const a = y * (ws + 1) + x, b = a + ws + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
    return G(P, N, U, I); }
  function lathe(pts, seg = 16) { // pts: [promień, y]
    const P = [], N = [], U = [], I = [];
    for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      pts.forEach(([r, y], k) => { const p = pts[Math.max(0, k - 1)], q = pts[Math.min(pts.length - 1, k + 1)];
        let dr = q[0] - p[0], dy = q[1] - p[1]; let nx = dy, ny = -dr; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
        P.push(r * s, y, r * c); N.push(nx * s, ny, nx * c); U.push(i / seg, k / (pts.length - 1)); }); }
    const L = pts.length;
    for (let i = 0; i < seg; i++) for (let k = 0; k < L - 1; k++) { const a = i * L + k, b = (i + 1) * L + k; I.push(a, b, a + 1, b, b + 1, a + 1); }
    return G(P, N, U, I); }
  function tube(path, radii, seg = 16) { // path: [[x,y,z]...] w płaszczyźnie yz, radii: promienie
    const P = [], N = [], U = [], I = [], L = path.length;
    for (let k = 0; k < L; k++) { const a = path[Math.max(0, k - 1)], b = path[Math.min(L - 1, k + 1)];
      let t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const tl = Math.hypot(...t) || 1; t = t.map(v => v / tl);
      const X = [1, 0, 0], Y = [t[1] * X[2] - t[2] * X[1], t[2] * X[0] - t[0] * X[2], t[0] * X[1] - t[1] * X[0]];
      for (let i = 0; i <= seg; i++) { const ang = i / seg * Math.PI * 2, c = Math.cos(ang), s2 = Math.sin(ang);
        const n = [X[0] * c + Y[0] * s2, X[1] * c + Y[1] * s2, X[2] * c + Y[2] * s2], r = radii[k];
        P.push(path[k][0] + n[0] * r, path[k][1] + n[1] * r, path[k][2] + n[2] * r); N.push(...n); U.push(i / seg, k / (L - 1)); } }
    for (let k = 0; k < L - 1; k++) for (let i = 0; i < seg; i++) { const a = k * (seg + 1) + i, b = a + seg + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
    return G(P, N, U, I); }
  function cyl(rt, rb, h, seg = 14, caps = true) {
    const pts = [];
    if (caps) pts.push([0, -h / 2]);
    pts.push([rb, -h / 2], [rb, -h / 2 + 0.0001], [rt, h / 2 - 0.0001], [rt, h / 2]);
    if (caps) pts.push([0, h / 2]);
    return lathe(pts, seg); }
  function torus(R, r, rs = 10, ts = 20) {
    const P = [], N = [], U = [], I = [];
    for (let j = 0; j <= rs; j++) for (let i = 0; i <= ts; i++) { const u = i / ts * Math.PI * 2, v = j / rs * Math.PI * 2;
      const cx = Math.cos(u), sx = Math.sin(u), cv = Math.cos(v), sv = Math.sin(v);
      P.push((R + r * cv) * cx, r * sv, (R + r * cv) * sx); N.push(cv * cx, sv, cv * sx); U.push(i / ts, j / rs); }
    for (let j = 0; j < rs; j++) for (let i = 0; i < ts; i++) { const a = j * (ts + 1) + i, b = a + ts + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
    return G(P, N, U, I); }
  function plane(w, d) { // poziomo, normalna +y
    return G([-w / 2, 0, -d / 2, w / 2, 0, -d / 2, w / 2, 0, d / 2, -w / 2, 0, d / 2], [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], [0, 2, 1, 0, 3, 2]); }
  function quad(w, h) { // pionowo, normalna +z
    return G([-w / 2, -h / 2, 0, w / 2, -h / 2, 0, w / 2, h / 2, 0, -w / 2, h / 2, 0], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], [0, 1, 1, 1, 1, 0, 0, 0], [0, 1, 2, 0, 2, 3]); }

  // ------------------------------------------------------------ węzły sceny
  class Node {
    constructor(geo, mat) { this.p = [0, 0, 0]; this.r = [0, 0, 0]; this.s = [1, 1, 1]; this.children = []; this.geo = geo || null; this.mat = mat || null; this.visible = true; this.world = M4.ident(); this.parent = null; }
    add(...cs) { for (const c of cs) { if (c.parent) c.parent.remove(c); this.children.push(c); c.parent = this; } return cs[0]; }
    remove(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parent = null; }
    worldPos() { return [this.world[12], this.world[13], this.world[14]]; }
  }
  function mat(o) { return Object.assign({ color: [1, 1, 1], emis: [0, 0, 0], alpha: 1, map: null, unlit: false, spec: 0.15, transparent: false, fog: true }, o); }

  // ------------------------------------------------------------ renderer
  const NOCLIP = new Float32Array([0, 0, 0, -1]);
  const VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUv;
uniform mat4 uVP, uM; uniform mat3 uN;
out vec3 vW; out vec3 vN; out vec2 vUv;
void main(){ vec4 w=uM*vec4(aPos,1.); vW=w.xyz; vN=uN*aNrm; vUv=aUv; gl_Position=uVP*w; }`;
  const VS_SKIN = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUv; layout(location=3) in vec4 aJ; layout(location=4) in vec4 aW;
uniform mat4 uVP, uM; uniform mat3 uN; uniform highp sampler2D uBones;
out vec3 vW; out vec3 vN; out vec2 vUv;
mat4 bone(float i){ int y=int(i); return mat4(texelFetch(uBones,ivec2(0,y),0),texelFetch(uBones,ivec2(1,y),0),texelFetch(uBones,ivec2(2,y),0),texelFetch(uBones,ivec2(3,y),0)); }
void main(){ mat4 S=bone(aJ.x)*aW.x+bone(aJ.y)*aW.y+bone(aJ.z)*aW.z+bone(aJ.w)*aW.w;
  vec4 w=uM*(S*vec4(aPos,1.)); vW=w.xyz; vN=uN*mat3(S)*aNrm; vUv=aUv; gl_Position=uVP*w; }`;
  const VS_SKIN_D = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=3) in vec4 aJ; layout(location=4) in vec4 aW; uniform mat4 uVP, uM; uniform highp sampler2D uBones;
mat4 bone(float i){ int y=int(i); return mat4(texelFetch(uBones,ivec2(0,y),0),texelFetch(uBones,ivec2(1,y),0),texelFetch(uBones,ivec2(2,y),0),texelFetch(uBones,ivec2(3,y),0)); }
void main(){ mat4 S=bone(aJ.x)*aW.x+bone(aJ.y)*aW.y+bone(aJ.z)*aW.z+bone(aJ.w)*aW.w; gl_Position=uVP*uM*(S*vec4(aPos,1.)); }`;
  const FS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vW; in vec3 vN; in vec2 vUv;
uniform mat4 uSVP; uniform sampler2DShadow uSh; uniform int uShOn;
uniform vec3 uColor, uEmis, uAmb, uDirDir, uDirCol, uFogCol, uCam;
uniform vec3 uPtPos[5]; uniform vec3 uPtCol[5]; uniform float uPtRange[5]; uniform float uGfx;
uniform vec2 uFog; uniform float uAlpha, uSpec, uUseFog; uniform int uUseMap, uUnlit; uniform vec4 uClip;
uniform sampler2D uMap;
out vec4 o;
void main(){
  if(dot(vec4(vW,1.),uClip)>0.) discard;
  if(uClip.y!=0. && !gl_FrontFacing){ o=vec4(.012,.01,.012,1.); return; }
  vec4 base=vec4(uColor,uAlpha);
  if(uUseMap==1) base*=texture(uMap,vUv);
  if(base.a<0.03) discard;
  vec3 c;
  if(uUnlit==1) c=base.rgb;
  else {
    vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n;
    float d=max(dot(n,-uDirDir),0.);
    vec3 V=normalize(uCam-vW);
    float hemi=n.y*.5+.5;
    vec3 lit=uAmb*(.6+.6*hemi)+uDirCol*d; vec3 spc=vec3(0.);
    for(int i=0;i<5;i++){
      vec3 L=uPtPos[i]-vW; float dist=length(L); L/=dist;
      float att=clamp(1.-dist/uPtRange[i],0.,1.); att*=att;
      if(i==0&&uShOn==1){ // latarka: stożek światła + cień (shadow map)
        vec4 sp=uSVP*vec4(vW,1.); if(sp.w<=0.) att=0.; else { vec3 pc=sp.xyz/sp.w*.5+.5; float r=length(pc.xy-.5)*2.;
          float cone=smoothstep(1.,.35,r)*(.75+.25*smoothstep(.5,0.,r)); float sh=(pc.x<0.||pc.x>1.||pc.y<0.||pc.y>1.)?0.:texture(uSh,vec3(pc.xy,pc.z-.0008)); att*=cone*sh; } }
      float dp=max(dot(n,L),0.)*.85+.15*max(dot(n,L)*.5+.5,0.);
      vec3 H=normalize(L+V);
      lit+=uPtCol[i]*dp*att; spc+=pow(max(dot(n,H),0.),28.)*uSpec*att*uPtCol[i];
    }
    float rim=pow(1.-max(dot(n,V),0.),3.)*(.18+uGfx*.12);
    c=base.rgb*lit+spc+rim*mix(uPtCol[0]*.35,vec3(.55,.35,.6),uGfx*.5);
  }
  c+=uEmis;
  if(uUseFog>0.5){ float f=clamp((length(uCam-vW)-uFog.x)/(uFog.y-uFog.x),0.,1.); c=mix(c,uFogCol,f); }
  if(uGfx>0.5&&uUnlit==0){ c*=1.12; c=c*(1.+c/4.)/(1.+c)*1.18; float l=dot(c,vec3(.299,.587,.114)); c=mix(vec3(l),c,1.12); }
  o=vec4(c,base.a);
}`;

  class Renderer {
    constructor(canvas, opts = {}) {
      this.canvas = canvas;
      const gl = canvas.getContext('webgl2', { antialias: opts.antialias !== false, alpha: false, powerPreference: 'high-performance' });
      if (!gl) throw new Error('Brak WebGL2');
      this.gl = gl;
      this.maxDpr = opts.maxDpr || 1.5;
      const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
      const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      this.prog = p; gl.useProgram(p); this.sh_ = sh;
      const UN = ['uVP', 'uM', 'uN', 'uColor', 'uEmis', 'uAmb', 'uDirDir', 'uDirCol', 'uPtPos', 'uPtCol', 'uFogCol', 'uCam', 'uFog', 'uAlpha', 'uPtRange', 'uGfx', 'uSpec', 'uUseFog', 'uUseMap', 'uUnlit', 'uMap', 'uSVP', 'uSh', 'uShOn', 'uBones', 'uClip'];
      this.mkU = pr => { const o = {}; for (const n of UN) o[n] = gl.getUniformLocation(pr, n === 'uPtPos' || n === 'uPtCol' || n === 'uPtRange' ? n + '[0]' : n); return o; };
      // cienie: osobny program tylko z głębią + tekstura głębi (latarka jako reflektor)
      const dp = gl.createProgram(); gl.attachShader(dp, sh(gl.VERTEX_SHADER, `#version 300 es
layout(location=0) in vec3 aPos; uniform mat4 uVP, uM; void main(){ gl_Position=uVP*uM*vec4(aPos,1.); }`)); gl.attachShader(dp, sh(gl.FRAGMENT_SHADER, `#version 300 es
precision mediump float; out vec4 o; void main(){ o=vec4(1.); }`)); gl.linkProgram(dp); this.dprog = dp; this.du = { uVP: gl.getUniformLocation(dp, 'uVP'), uM: gl.getUniformLocation(dp, 'uM') };
      const SS = opts.shadowSize || 1024; this.shadowSize = SS; this.shTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.shTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SS, SS, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      this.shFb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shFb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shTex, 0);
      gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.shadow = { on: false, world: null, fov: 1.0, near: 0.15, far: 16 };
      gl.useProgram(p);
      this.u = {}; for (const n of ['uVP', 'uM', 'uN', 'uColor', 'uEmis', 'uAmb', 'uDirDir', 'uDirCol', 'uPtPos', 'uPtCol', 'uFogCol', 'uCam', 'uFog', 'uAlpha', 'uPtRange', 'uGfx', 'uSpec', 'uUseFog', 'uUseMap', 'uUnlit', 'uMap', 'uSVP', 'uSh', 'uShOn']) this.u[n] = gl.getUniformLocation(p, n === 'uPtPos' || n === 'uPtCol' || n === 'uPtRange' ? n + '[0]' : n);
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      this.white = this.texture(Object.assign(document.createElement('canvas'), { width: 1, height: 1 }));
      this.env = { amb: [0.25, 0.22, 0.26], dirDir: [0.3, -1, -0.4], dirCol: [0.25, 0.23, 0.22], lights: [{ pos: [0, 2, 0], col: [1.4, 1.15, 0.8], range: 6 }, { pos: [0, 0, 0], col: [0, 0, 0], range: 1 }, { pos: [0, 0, 0], col: [0, 0, 0], range: 1 }], fogCol: [0.05, 0.035, 0.03], fog: [3, 10], clear: [0.05, 0.035, 0.03] };
      while (this.env.lights.length < 5) this.env.lights.push({ pos: [0, -50, 0], col: [0, 0, 0], range: .01 }); this.gfx = true;
      this.cam = { pos: [0, 1.2, 1], yaw: 0, pitch: -0.4, fov: 1.0, near: 0.02, far: 30 };
      this.nm = new Float32Array(9); this.tmp = new Float32Array(16);
      this.resize();
    }
    skinProgs() { if (this.sprog) return; const gl = this.gl, sh = this.sh_;
      const mk = (vs, fs) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; };
      this.sprog = mk(VS_SKIN, FS); this.su = this.mkU(this.sprog);
      this.sdprog = mk(VS_SKIN_D, `#version 300 es
precision mediump float; out vec4 o; void main(){ o=vec4(1.); }`); this.sdu = { uVP: gl.getUniformLocation(this.sdprog, 'uVP'), uM: gl.getUniformLocation(this.sdprog, 'uM'), uBones: gl.getUniformLocation(this.sdprog, 'uBones') }; }
    boneTex(sk) { const gl = this.gl; if (!sk.tex) { sk.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, sk.tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); }
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, sk.tex); if (sk.frame !== this.frameNo) { sk.frame = this.frameNo; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 4, sk.n, 0, gl.RGBA, gl.FLOAT, sk.data); } gl.activeTexture(gl.TEXTURE0); }
    resize() { const d = Math.min(window.devicePixelRatio || 1, this.maxDpr); const w = Math.max(1, Math.round(this.canvas.clientWidth * d)), h = Math.max(1, Math.round(this.canvas.clientHeight * d));
      if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; } }
    upload(geo) { if (geo.vao) return geo; const gl = this.gl; geo.vao = gl.createVertexArray(); gl.bindVertexArray(geo.vao);
      const buf = (data, loc, n) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 0, 0); };
      buf(geo.pos, 0, 3); buf(geo.nrm, 1, 3); buf(geo.uv, 2, 2); if (geo.jnt) { buf(geo.jnt, 3, 4); buf(geo.wgt, 4, 4); }
      geo.itype = geo.idx instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.idx, gl.STATIC_DRAW);
      geo.count = geo.idx.length; gl.bindVertexArray(null); return geo; }
    texture(src, opts = {}) { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      if (opts.nearest) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); }
      else { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); }
      const wrap = opts.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      const ext = gl.getExtension('EXT_texture_filter_anisotropic'); if (ext && !opts.nearest) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      return t; }
    updateTexture(t, src) { const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.generateMipmap(gl.TEXTURE_2D); }
    viewProj() { const c = this.cam, a = this.canvas.width / this.canvas.height;
      const camW = c.world || M4.trs(c.pos, [c.pitch, c.yaw, 0], [1, 1, 1]); this.camWorld = camW;
      const view = M4.invert(camW); this.proj = M4.persp(c.fov, a, c.near, c.far); this.vp = M4.mul(this.proj, view); this.ivp = M4.invert(this.vp); return this.vp; }
    updateWorld(node, parent) { if (node.M) this.tmp.set(node.M); else M4.trs(node.p, node.r, node.s, this.tmp); if (parent) M4.mul(parent, this.tmp, node.world); else node.world.set(this.tmp);
      for (const c of node.children) this.updateWorld(c, node.world); }
    collect(node, opq, trn, ovl) { if (!node.visible) return; if (node.geo && node.mat) (node.mat.overlay && ovl ? ovl : node.mat.transparent ? trn : opq).push(node); for (const c of node.children) this.collect(c, opq, trn, ovl); }
    render(scene) {
      const gl = this.gl, u = this.u, e = this.env; this.resize(); this.frameNo = (this.frameNo || 0) + 1;
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(e.clear[0], e.clear[1], e.clear[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      this.updateWorld(scene, null);
      const opq = [], trn = [], ovl = []; this.collect(scene, opq, trn, ovl);
      const S = this.shadow, shOn = !!(S && S.on && S.world);
      if (shOn) { const svp = M4.mul(M4.persp(S.fov, 1, S.near, S.far), M4.invert(S.world)); this.svp = svp;
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.shFb); gl.viewport(0, 0, this.shadowSize, this.shadowSize); gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.useProgram(this.dprog); gl.uniformMatrix4fv(this.du.uVP, false, svp); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 4);
        let dskin = false; for (const n of opq) { if (n.mat.noDepth || n.mat.unlit || n.mat.noShadow) continue; this.upload(n.geo);
          if (n.skin) { this.skinProgs(); if (!dskin) { dskin = true; gl.useProgram(this.sdprog); gl.uniformMatrix4fv(this.sdu.uVP, false, svp); gl.uniform1i(this.sdu.uBones, 2); } else gl.useProgram(this.sdprog); this.boneTex(n.skin); gl.uniformMatrix4fv(this.sdu.uM, false, n.world); }
          else { gl.useProgram(this.dprog); gl.uniformMatrix4fv(this.du.uM, false, n.world); }
          gl.bindVertexArray(n.geo.vao); gl.drawElements(gl.TRIANGLES, n.geo.count, n.geo.itype, 0); }
        gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height); }
      const vp = this.viewProj();
      const glob = (prog, u) => { gl.useProgram(prog); gl.uniformMatrix4fv(u.uVP, false, vp);
        const dd = e.dirDir, l = Math.hypot(...dd);
        gl.uniform3f(u.uAmb, ...e.amb); gl.uniform3f(u.uDirDir, dd[0] / l, dd[1] / l, dd[2] / l); gl.uniform3f(u.uDirCol, ...e.dirCol);
        gl.uniform3fv(u.uPtPos, e.lights.flatMap(l => l.pos)); gl.uniform3fv(u.uPtCol, e.lights.flatMap(l => l.col)); gl.uniform1fv(u.uPtRange, e.lights.map(l => l.range)); gl.uniform1f(u.uGfx, this.gfx ? 1 : 0);
        gl.uniform3f(u.uFogCol, ...e.fogCol); gl.uniform2f(u.uFog, e.fog[0], e.fog[1]); gl.uniform3f(u.uCam, ...this.cam.pos); gl.uniform1i(u.uMap, 0);
        gl.uniform1i(u.uShOn, shOn ? 1 : 0); gl.uniform1i(u.uSh, 1); if (shOn) gl.uniformMatrix4fv(u.uSVP, false, this.svp); if (u.uBones) gl.uniform1i(u.uBones, 2); };
      if (opq.some(n => n.skin) || trn.some(n => n.skin)) { this.skinProgs(); glob(this.sprog, this.su); }
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.shTex); gl.activeTexture(gl.TEXTURE0);
      glob(this.prog, this.u); this.cur = this.prog;
      gl.useProgram(this.prog);

      gl.disable(gl.BLEND); gl.depthMask(true);
      for (const n of opq) this.draw(n);
      const cp = this.cam.pos;
      trn.sort((a, b) => (b.mat.order || 0) - (a.mat.order || 0) || dist2(b.world, cp) - dist2(a.world, cp));
      gl.enable(gl.BLEND); gl.depthMask(false);
      for (const n of trn) this.draw(n);
      gl.depthMask(true); gl.disable(gl.BLEND);
      // nakładka 1. osoby (ręce): własny bufor głębi, nie przenika przez siebie i nie chowa się w ścianach
      if (ovl.length) { gl.clear(gl.DEPTH_BUFFER_BIT); for (const n of ovl) this.draw(n); }
      this.drawCalls = opq.length + trn.length + ovl.length;
    }
    draw(n) { const gl = this.gl, m = n.mat; this.upload(n.geo); const want = n.skin ? this.sprog : this.prog; if (this.cur !== want) { gl.useProgram(want); this.cur = want; } const u = n.skin ? this.su : this.u; if (n.skin) this.boneTex(n.skin);
      gl.uniformMatrix4fv(u.uM, false, n.world); gl.uniformMatrix3fv(u.uN, false, normalMat(n.world, this.nm));
      gl.uniform3f(u.uColor, ...m.color); gl.uniform3f(u.uEmis, ...m.emis); gl.uniform1f(u.uAlpha, m.alpha); gl.uniform1f(u.uSpec, m.spec);
      gl.uniform1i(u.uUnlit, m.unlit ? 1 : 0); if (u.uClip) gl.uniform4fv(u.uClip, m.clip || NOCLIP); gl.uniform1f(u.uUseFog, m.fog ? 1 : 0);
      if (m.map) { gl.uniform1i(u.uUseMap, 1); gl.bindTexture(gl.TEXTURE_2D, m.map); } else { gl.uniform1i(u.uUseMap, 0); gl.bindTexture(gl.TEXTURE_2D, this.white); }
      if (m.noDepth) gl.disable(gl.DEPTH_TEST);
      gl.bindVertexArray(n.geo.vao); gl.drawElements(gl.TRIANGLES, n.geo.count, n.geo.itype, 0);
      if (m.noDepth) gl.enable(gl.DEPTH_TEST); }
    project(p) { if (!this.vp || !p) return null; const c = M4.xform(this.vp, p); if (c[3] <= 0) return null;
      return [(c[0] * 0.5 + 0.5) * this.canvas.clientWidth, (1 - (c[1] * 0.5 + 0.5)) * this.canvas.clientHeight, c[2]]; }
    ray(x, y) { if (!this.ivp) this.viewProj(); const nx = x / this.canvas.clientWidth * 2 - 1, ny = 1 - y / this.canvas.clientHeight * 2;
      const a = M4.xform(this.ivp, [nx, ny, -1]), b = M4.xform(this.ivp, [nx, ny, 1]);
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d); return { o: a.slice(0, 3), d: d.map(v => v / l) }; }
  }
  function dist2(w, p) { const x = w[12] - p[0], y = w[13] - p[1], z = w[14] - p[2]; return x * x + y * y + z * z; }
  function raySphere(r, c, rad) { const ox = r.o[0] - c[0], oy = r.o[1] - c[1], oz = r.o[2] - c[2];
    const b = ox * r.d[0] + oy * r.d[1] + oz * r.d[2], cc = ox * ox + oy * oy + oz * oz - rad * rad, h = b * b - cc; if (h < 0) return Infinity; const t = -b - Math.sqrt(h); return t >= 0 ? t : Infinity; }

  // scalanie statycznych brył (mniej wywołań rysowania)
  function bake(root, renderer) {
    renderer.updateWorld(root, null);
    const groups = new Map();
    (function walk(n) { if (n.geo && n.mat && n.visible) { if (!groups.has(n.mat)) groups.set(n.mat, []); groups.get(n.mat).push(n); } n.children.forEach(walk); })(root);
    const out = new Node(); const nm = new Float32Array(9);
    for (const [m, nodes] of groups) {
      let P = [], N = [], U = [], I = [], base = 0;
      const flush = () => { if (I.length) out.add(new Node(G(P, N, U, I), m)); P = []; N = []; U = []; I = []; base = 0; };
      for (const n of nodes) { const g = n.geo, w = n.world, vc = g.pos.length / 3; if (base + vc > 65000) flush();
        normalMat(w, nm);
        for (let i = 0; i < vc; i++) { const x = g.pos[i * 3], y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2];
          P.push(w[0] * x + w[4] * y + w[8] * z + w[12], w[1] * x + w[5] * y + w[9] * z + w[13], w[2] * x + w[6] * y + w[10] * z + w[14]);
          const a = g.nrm[i * 3], b = g.nrm[i * 3 + 1], c = g.nrm[i * 3 + 2];
          let nx = nm[0] * a + nm[3] * b + nm[6] * c, ny = nm[1] * a + nm[4] * b + nm[7] * c, nz = nm[2] * a + nm[5] * b + nm[8] * c; const l = Math.hypot(nx, ny, nz) || 1;
          N.push(nx / l, ny / l, nz / l); U.push(g.uv[i * 2], g.uv[i * 2 + 1]); }
        for (const k of g.idx) I.push(k + base); base += vc; }
      flush(); }
    return out; }

  // ------------------------------------------------------------ GLB (glTF 2.0 binarnie) ze szkieletem
  const Q = { mul: (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]],
    inv: a => [-a[0], -a[1], -a[2], a[3]], axis: (ax, t) => { const s = Math.sin(t / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(t / 2)]; },
    euler: (x, y, z) => Q.mul(Q.mul(Q.axis([0, 1, 0], y), Q.axis([1, 0, 0], x)), Q.axis([0, 0, 1], z)),
    fromMat: m => { const t = m[0] + m[5] + m[10]; let q; if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(m[6] - m[9]) / s, (m[8] - m[2]) / s, (m[1] - m[4]) / s, s / 4]; }
      else if (m[0] > m[5] && m[0] > m[10]) { const s = Math.sqrt(1 + m[0] - m[5] - m[10]) * 2; q = [s / 4, (m[4] + m[1]) / s, (m[8] + m[2]) / s, (m[6] - m[9]) / s]; }
      else if (m[5] > m[10]) { const s = Math.sqrt(1 + m[5] - m[0] - m[10]) * 2; q = [(m[4] + m[1]) / s, s / 4, (m[9] + m[6]) / s, (m[8] - m[2]) / s]; }
      else { const s = Math.sqrt(1 + m[10] - m[0] - m[5]) * 2; q = [(m[8] + m[2]) / s, (m[9] + m[6]) / s, s / 4, (m[1] - m[4]) / s]; } const l = Math.hypot(...q); return q.map(v => v / l); },
    fromTo: (a, b) => { const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; if (d > .9999) return [0, 0, 0, 1]; let c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; if (d < -.9999) c = Math.abs(a[0]) < .9 ? [0, -a[2], a[1]] : [a[2], 0, -a[0]];
      const q = [c[0], c[1], c[2], 1 + Math.max(-1, d)], l = Math.hypot(...q); return q.map(v => v / l); } };
  function trsMat(t, q, s) { const [x, y, z, w] = q, o = new Float32Array(16);
    o[0] = (1 - 2 * (y * y + z * z)) * s[0]; o[1] = 2 * (x * y + z * w) * s[0]; o[2] = 2 * (x * z - y * w) * s[0];
    o[4] = 2 * (x * y - z * w) * s[1]; o[5] = (1 - 2 * (x * x + z * z)) * s[1]; o[6] = 2 * (y * z + x * w) * s[1];
    o[8] = 2 * (x * z + y * w) * s[2]; o[9] = 2 * (y * z - x * w) * s[2]; o[10] = (1 - 2 * (x * x + y * y)) * s[2]; o[12] = t[0]; o[13] = t[1]; o[14] = t[2]; o[15] = 1; return o; }
  async function loadGLB(url, R) {
    const buf = await (await fetch(url)).arrayBuffer(), dv = new DataView(buf), jl = dv.getUint32(12, true);
    const J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl))), bo = 20 + jl + 8, BIN = buf.slice(bo, bo + dv.getUint32(20 + jl, true));
    const TY = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array, 5122: Int16Array, 5120: Int8Array }, NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
    const acc = i => { const a = J.accessors[i], v = J.bufferViews[a.bufferView], T = TY[a.componentType], n = NC[a.type], es = T.BYTES_PER_ELEMENT, st = v.byteStride || n * es, off = (v.byteOffset || 0) + (a.byteOffset || 0);
      const out = new T(a.count * n); if (st === n * es) out.set(new T(BIN.slice(off, off + a.count * n * es))); else { const d = new DataView(BIN); for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) { const p = off + k * st + c * es;
        out[k * n + c] = T === Float32Array ? d.getFloat32(p, true) : T === Uint16Array ? d.getUint16(p, true) : T === Uint8Array ? d.getUint8(p) : T === Uint32Array ? d.getUint32(p, true) : 0; } }
      if (a.normalized && T !== Float32Array) { const f = new Float32Array(out.length), mx = T === Uint8Array ? 255 : 65535; for (let k = 0; k < out.length; k++) f[k] = out[k] / mx; return f; } return out; };
    const nodes = J.nodes.map((n, i) => ({ i, name: n.name || '', children: n.children || [], parent: -1, mat: n.matrix ? new Float32Array(n.matrix) : null, t: n.translation || [0, 0, 0], r: n.rotation || [0, 0, 0, 1], s: n.scale || [1, 1, 1], mesh: n.mesh, skin: n.skin }));
    nodes.forEach(n => n.children.forEach(c => nodes[c].parent = n.i));
    const roots = (J.scenes[J.scene || 0].nodes);
    const mn = nodes.find(n => n.mesh !== undefined && n.skin !== undefined) || nodes.find(n => n.mesh !== undefined);
    // każda część (prymityw) osobno: własna tekstura i przezroczystość
    const parts = [], texCache = {};
    for (const pr of J.meshes[mn.mesh].primitives) { const a = pr.attributes, pos = acc(a.POSITION), vc = pos.length / 3;
      const geo = { pos, nrm: a.NORMAL !== undefined ? acc(a.NORMAL) : new Float32Array(vc * 3), uv: a.TEXCOORD_0 !== undefined ? acc(a.TEXCOORD_0) : new Float32Array(vc * 2) };
      const id = pr.indices !== undefined ? acc(pr.indices) : Uint32Array.from({ length: vc }, (_, k) => k); geo.idx = vc > 65535 ? Uint32Array.from(id) : Uint16Array.from(id);
      if (a.JOINTS_0 !== undefined) { geo.jnt = Float32Array.from(acc(a.JOINTS_0)); geo.wgt = Float32Array.from(acc(a.WEIGHTS_0)); }
      const m = (J.materials && J.materials[pr.material]) || {}, pb = m.pbrMetallicRoughness || {}; let tex = null;
      if (pb.baseColorTexture) { const ti = pb.baseColorTexture.index; if (!(ti in texCache)) { const img = J.images[J.textures[ti].source], v = J.bufferViews[img.bufferView];
        texCache[ti] = R.texture(await createImageBitmap(new Blob([BIN.slice(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength)], { type: img.mimeType }))); } tex = texCache[ti]; }
      parts.push({ geo, tex, color: (pb.baseColorFactor || [1, 1, 1, 1]).slice(0, 3), blend: m.alphaMode === 'BLEND' || m.alphaMode === 'MASK', name: m.name || '' }); }
    const geo = parts[0].geo, tex = parts[0].tex, color = parts[0].color;
    const skin = mn.skin !== undefined ? { joints: J.skins[mn.skin].joints, ibm: acc(J.skins[mn.skin].inverseBindMatrices) } : null;
    const model = { nodes, roots, geo, tex, color, parts, skin, meshNode: mn.i, byName: {} }; nodes.forEach(n => { model.byName[n.name] = n.i; });
    // świat w pozie spoczynkowej + rozmiar (do normalizacji wysokości)
    const W0 = []; const walk = (i, pm) => { const n = nodes[i], L = n.mat || trsMat(n.t, n.r, n.s); W0[i] = pm ? M4.mul(pm, L) : L; n.children.forEach(c => walk(c, W0[i])); }; roots.forEach(r => walk(r, null)); model.W0 = W0;
    let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; const mw = W0[mn.i]; for (const pt of parts) { const g = pt.geo; for (let k = 0; k < g.pos.length; k += 9) { const v = M4.xform(mw, [g.pos[k], g.pos[k + 1], g.pos[k + 2]]); for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], v[c]); hi[c] = Math.max(hi[c], v[c]); } } }
    model.lo = lo; model.hi = hi; return model; }
  class SkinInst {
    constructor(model, matFn, height) { this.m = model; const nj = model.skin.joints.length, sk = { n: nj, data: new Float32Array(nj * 16) }; this.node = new Node(); this.mats = [];
      for (const pt of model.parts) { const m = matFn(pt); this.mats.push(m); const n = new Node(pt.geo, m); n.skin = sk; this.node.add(n); } this.skin = sk;
      const s = height / (model.hi[1] - model.lo[1]), cx = (model.lo[0] + model.hi[0]) / 2, cz = (model.lo[2] + model.hi[2]) / 2; this.scale = s;
      // model glTF patrzy w +Z, nasze postacie w −Z: obrót o 180° wokół Y
      this.fixM = M4.mul(trsMat([0, 0, 0], [0, 1, 0, 0], [s, s, s]), trsMat([-cx, -model.lo[1], -cz], [0, 0, 0, 1], [1, 1, 1]));
      this.rot = {}; this.off = {}; this.scl = {}; this.qW = model.W0.map(w => w ? Q.fromMat(normCols(w)) : [0, 0, 0, 1]); this.W = []; this.fix = {}; this.update(); }
    boneDir(a, b) { const W = this.m.W0, i = this.m.byName[a], j = this.m.byName[b]; if (i === undefined || j === undefined) return null; const d = [W[j][12] - W[i][12], W[j][13] - W[i][13], W[j][14] - W[i][14]], l = Math.hypot(...d) || 1; return d.map(v => v / l); }
    // obrót kości w przestrzeni postaci (osie jak u nas, model obrócony o 180°)
    set(name, x, y, z) { const i = this.m.byName[name]; if (i === undefined) return; let q = Q.euler(-x, y, -z); if (this.fix[name]) q = Q.mul(q, this.fix[name]); this.rot[i] = q; }
    setQ(name, q) { const i = this.m.byName[name]; if (i !== undefined) this.rot[i] = q; }
    restPos(name) { const i = this.m.byName[name]; if (i === undefined) return null; const w = this.m.W0[i]; return [w[12], w[13], w[14]]; }
    setFix(name, child, dir) { const d = this.boneDir(name, child); if (d) this.fix[name] = Q.fromTo(d, dir); }
    update() { const m = this.m, W = this.W, nodes = m.nodes;
      const walk = (i, pm) => { const n = nodes[i]; let L;
        if (n.mat && this.rot[i] === undefined) L = n.mat;
        else { let r = n.r, t = n.t, s = n.s; if (this.rot[i]) { const qw = this.qW[i]; r = Q.mul(r, Q.mul(Q.mul(Q.inv(qw), this.rot[i]), qw)); }
          if (this.off[i]) { const pq = n.parent >= 0 ? this.qW[n.parent] : [0, 0, 0, 1], o = this.off[i], lv = Q.mul(Q.mul(Q.inv(pq), [o[0], o[1], o[2], 0]), pq), pw = n.parent >= 0 ? m.W0[n.parent] : null, ps = pw ? Math.hypot(pw[0], pw[1], pw[2]) || 1 : 1; t = [t[0] + lv[0] / ps, t[1] + lv[1] / ps, t[2] + lv[2] / ps]; }
          if (this.scl[i] !== undefined) s = [this.scl[i], this.scl[i], this.scl[i]]; L = trsMat(t, r, s); }
        W[i] = pm ? M4.mul(pm, L) : L; n.children.forEach(c => walk(c, W[i])); };
      m.roots.forEach(r => walk(r, null));
      const sk = this.skin, d = sk.data, J = m.skin.joints, ibm = m.skin.ibm, mw = M4.invert(W[m.meshNode]);
      for (let k = 0; k < J.length; k++) { const jm = M4.mul(mw, M4.mul(W[J[k]], ibm.subarray(k * 16, k * 16 + 16))); d.set(jm, k * 16); }
      this.meshW = M4.mul(this.fixM, W[m.meshNode]); this.node.M = this.meshW; }
    worldOf(name) { const i = this.m.byName[name]; return i === undefined ? null : M4.mul(this.meshW, M4.mul(M4.invert(this.W[this.m.meshNode]), this.W[i])); } }
  function normCols(w) { const o = new Float32Array(16); for (let c = 0; c < 3; c++) { const l = Math.hypot(w[c * 4], w[c * 4 + 1], w[c * 4 + 2]) || 1; for (let r = 0; r < 3; r++) o[c * 4 + r] = w[c * 4 + r] / l; } o[15] = 1; return o; }

  return { G, loadGLB, SkinInst, Q, M4, Node, Renderer, bake, mat, hex, box, sphere, lathe, tube, cyl, torus, plane, quad, raySphere };
})();
