'use strict';
// Предпросмотр ассета на холсте — по тем же правилам, что в игре (js/objects.js, js/render/light.js):
// фигуры в метрах ассета, поднятые (h_m > 0) сдвигаются от камеры (псевдо-3D, view.parallax_per_m), тень от солнца
// по часам (data/daytime.json › sun), ночью — затемнение цветом освещения (ambient) и пятна света фонаря, стёкла (glow) горят поверх.
// Холст: ctx в пикселях экрана; вид { z — px на метр, cx, cy — где на холсте точка (0, 0) ассета }.

const AV = (() => {
  const PXM = 10;                                  // px мира игры на метр ассета (DATA_PXM в игре)
  const KINDS = ['circle', 'rect', 'line', 'poly', 'pole'];
  const HEX = /^#[0-9a-fA-F]{6}$/;
  let D = null;                                    // день: солнце и освещение (setDaytime)
  let par = 0.006, shadowA = 0.22;                 // objects.json › view

  // ---------- день ----------
  const rgb = h => { const n = parseInt(String(h).slice(1), 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const lumOf = c => (c[0] * .299 + c[1] * .587 + c[2] * .114) / 255;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function setDaytime(day) {
    const S = day.sun || {};
    D = {
      amb: (day.ambient || [[0, '#3a4670'], [12, '#fff8ee']]).map(p => [p[0], rgb(p[1])]),
      on: day.lights_on_below ?? 0.82,
      sun: { rise: S.sunrise ?? 5.5, set: S.sunset ?? 20.5, elev: (S.max_elevation_deg ?? 50) * Math.PI / 180,
        az0: (S.sunrise_azimuth_deg ?? 65) * Math.PI / 180, fade: (S.fade_deg ?? 7) * Math.PI / 180, maxLen: S.max_shadow ?? 2.2 },
    };
    D.lumMin = Math.min(...D.amb.map(p => lumOf(p[1])));
  }
  setDaytime({});
  function setView(v) { if (v) { par = v.parallax_per_m ?? par; shadowA = (v.shadow && v.shadow.alpha) ?? shadowA; } }
  function ambientAt(h) {
    const A = D.amb, n = A.length;
    for (let i = 0; i < n; i++) {
      const a = A[i], b = A[(i + 1) % n], h0 = a[0], h1 = i + 1 < n ? b[0] : b[0] + 24, hh = h < h0 ? h + 24 : h;
      if (hh >= h0 && hh <= h1) { const q = h1 > h0 ? (hh - h0) / (h1 - h0) : 0; return a[1].map((c, j) => Math.round(c + (b[1][j] - c) * q)); }
    }
    return A[0][1];
  }
  // как updateSun в игре: x, y — сдвиг тени на метр высоты, k — сила тени
  function sunAt(h) {
    const S = D.sun, q = (h - S.rise) / (S.set - S.rise);
    if (!(q > 0 && q < 1)) return { x: 0, y: 0, k: 0 };
    const el = S.elev * Math.sin(Math.PI * q), az = S.az0 + (2 * Math.PI - 2 * S.az0) * q;
    const len = Math.min(S.maxLen, 1 / Math.tan(Math.max(el, .01)));
    return { x: -Math.sin(az) * len, y: Math.cos(az) * len, k: clamp(el / S.fade, 0, 1) };
  }
  function nightAt(h) { const A = ambientAt(h); return { amb: A, night: clamp((D.on - lumOf(A)) / Math.max(.01, D.on - D.lumMin), 0, 1), lum: lumOf(A) }; }
  // горит ли свет ассета в час h (как objLit, без мигания)
  function lit(L, h, night) {
    if (!L) return false;
    if (L.on_from != null && L.on_to != null) { const a = L.on_from, b = L.on_to; return a <= b ? h >= a && h < b : h >= a || h < b; }
    return night > 0;
  }

  // ---------- фигуры ----------
  // Разбор фигуры JSON → { kind, v, fill, stroke, lw, r, h, glow }; цвета $имя — из colors (нет такого — пурпурный, как в игре)
  function parse(S, colors) {
    const kind = KINDS.find(k => Array.isArray(S[k]));
    if (!kind) return null;
    const paint = v => (v == null ? null : v[0] === '$' ? (colors && colors[v.slice(1)]) || '#ff00ff' : HEX.test(v) ? v : '#ff00ff');
    return { kind, v: S[kind].map(Number), fill: paint(S.fill), stroke: paint(S.stroke), lw: S.lw ?? .1, r: S.r || 0, h: S.h_m || 0, glow: !!S.glow };
  }
  const up = S => (S.kind === 'pole' ? S.v[3] > 0 : S.h > 0);
  function path(S) {
    const v = S.v, p = new Path2D();
    if (S.kind === 'circle') p.arc(v[0], v[1], Math.max(0, v[2]), 0, Math.PI * 2);
    else if (S.kind === 'rect') { if (S.r > 0 && p.roundRect) p.roundRect(v[0] - v[2] / 2, v[1] - v[3] / 2, v[2], v[3], Math.min(S.r, Math.abs(v[2]) / 2, Math.abs(v[3]) / 2)); else p.rect(v[0] - v[2] / 2, v[1] - v[3] / 2, v[2], v[3]); }
    else if (S.kind === 'pole') { p.moveTo(v[0], v[1]); p.lineTo(v[0], v[1]); }
    else { p.moveTo(v[0], v[1]); for (let i = 2; i + 1 < v.length; i += 2) p.lineTo(v[i], v[i + 1]); if (S.kind === 'poly') p.closePath(); }
    return p;
  }
  // Сдвиг фигуры на экране, м: поднятая — от камеры (cam — от камеры до объекта, px мира игры), тень — от солнца
  const lift = (S, cam) => ({ x: cam.x * S.h * par / PXM, y: cam.y * S.h * par / PXM });
  // концы стойки, м ассета: (x, y) на высотах низа и верха
  function poleEnds(S, cam, sun) {
    const v = S.v;
    if (sun) return [{ x: v[0] + v[2] * sun.x, y: v[1] + v[2] * sun.y }, { x: v[0] + v[3] * sun.x, y: v[1] + v[3] * sun.y }];
    const gx = cam.x + v[0] * PXM, gy = cam.y + v[1] * PXM;   // px мира от камеры до основания
    return [v[2], v[3]].map(hh => ({ x: v[0] + gx * hh * par / PXM, y: v[1] + gy * hh * par / PXM }));
  }
  // Нарисовать одну фигуру. ctx уже в метрах (setTransform на вид); off — сдвиг, м; col — цвет вместо своих (тень)
  function drawShape(ctx, S, off, col, cam, sun) {
    if (S.kind === 'pole') {
      const [a, b] = poleEnds(S, cam, sun);
      ctx.strokeStyle = col || S.stroke || S.fill || '#555'; ctx.lineWidth = S.lw; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.lineCap = 'butt';
      return;
    }
    ctx.save(); ctx.translate(off.x, off.y);
    const P = path(S), line = S.kind === 'line';
    if (!line && (S.fill || col)) { ctx.fillStyle = col || S.fill; ctx.fill(P); }
    if (line || S.stroke) { ctx.strokeStyle = col || S.stroke || S.fill || '#555'; ctx.lineWidth = S.lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(P); }
    ctx.restore();
  }

  // Радиус рисунка, м (для вписывания в окно)
  function radius(list) {
    let r = 0.3;
    for (const S of list) {
      const v = S.v;
      if (S.kind === 'circle') r = Math.max(r, Math.hypot(v[0], v[1]) + v[2]);
      else if (S.kind === 'rect') r = Math.max(r, Math.hypot(Math.abs(v[0]) + v[2] / 2, Math.abs(v[1]) + v[3] / 2));
      else for (let i = 0; i + 1 < (S.kind === 'pole' ? 2 : v.length); i += 2) r = Math.max(r, Math.hypot(v[i], v[i + 1]));
    }
    return r;
  }

  // ---------- сцена ----------
  const GROUNDS = { sidewalk: '#c9c3b6', asphalt: '#55585e', grass: '#7aa75a', none: '#20232a' };
  // A — ассет JSON; o: { view: {z, cx, cy}, hour, broken, cam: {x, y}, ground, grid, refs, collider, light, time, dpr }
  function render(cv, A, o) {
    const ctx = cv.getContext('2d'), dpr = o.dpr || 1, W = cv.width, H = cv.height, V = o.view;
    const cols = A.colors || {};
    const brk = A.breakable && typeof A.breakable === 'object' ? A.breakable : null;
    const list = ((o.broken && brk ? brk.draw : A.draw) || []).map(S => parse(S, cols)).filter(Boolean);
    const sun = sunAt(o.hour), N = nightAt(o.hour), L = A.light && typeof A.light === 'object' ? A.light : null;
    const on = !o.broken && lit(L, o.hour, N.night) && !(L && L.flicker > 0 && flickerOff(L.flicker, o.time || 0));
    const toM = () => ctx.setTransform(V.z * dpr, 0, 0, V.z * dpr, V.cx * dpr, V.cy * dpr);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = GROUNDS[o.ground] || GROUNDS.sidewalk; ctx.fillRect(0, 0, W, H);
    if (o.ground === 'asphalt') drawCurb(ctx, V, dpr, W);
    if (o.grid) drawGrid(ctx, V, dpr, W, H, o.ground);
    toM();
    // земля: тени поднятых фигур и всё, что лежит на земле
    if (A.shadow && sun.k > 0) {
      ctx.globalAlpha = shadowA * sun.k;
      for (const S of list) if (up(S) && !S.glow) drawShape(ctx, S, { x: S.h * sun.x, y: S.h * sun.y }, '#000', o.cam, sun);
      ctx.globalAlpha = 1;
    }
    for (const S of list) if (!up(S) && !S.glow) drawShape(ctx, S, { x: 0, y: 0 }, null, o.cam, null);
    if (o.refs) drawRefs(ctx, o.refs);
    for (const S of list) if (up(S) && !S.glow) drawShape(ctx, S, lift(S, o.cam), null, o.cam, null);
    // ночь: весь кадр умножается на цвет освещения, свет фонаря вырезает в нём пятна
    if (N.lum < .995) {
      const lc = o.scratch || (o.scratch = document.createElement('canvas'));
      if (lc.width !== W || lc.height !== H) { lc.width = W; lc.height = H; }
      const g = lc.getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
      g.fillStyle = `rgb(${N.amb.join(',')})`; g.fillRect(0, 0, W, H);
      const pts = on ? lightPoints(L) : [];
      if (pts.length && N.night > 0) {
        g.globalCompositeOperation = 'destination-out';
        for (const p of pts) stamp(g, V, dpr, p, L.radius_m || 1, [255, 255, 255], clamp((L.intensity ?? 1) * N.night, 0, 1));
      }
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(lc, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      if (pts.length && N.night > 0) for (const p of pts) stamp(ctx, V, dpr, p, L.radius_m || 1, rgb(L.color || '#ffffff'), clamp((L.intensity ?? 1) * N.night * .4, 0, 1));
      ctx.restore();
      toM();
    }
    if (on) for (const S of list) if (S.glow) drawShape(ctx, S, up(S) ? lift(S, o.cam) : { x: 0, y: 0 }, null, o.cam, null);
    if (o.collider && A.collider) drawCollider(ctx, A.collider, V);
    if (o.light && L) drawLightGuide(ctx, L, V);
    return { sun, night: N.night, lit: on };
  }
  function flickerOff(f, t) { const n = Math.sin((Math.floor(t * 9) + 0.37 * 977) * 12.9898) * 43758.5453; return n - Math.floor(n) < f; }
  function lightPoints(L) {
    if (!L) return [];
    const at = Array.isArray(L.at_m) && Array.isArray(L.at_m[0]) ? L.at_m : [L.at_m || [0, 0]];
    return at.map(p => ({ x: +p[0] || 0, y: +p[1] || 0 }));
  }
  const sprites = new Map();
  function sprite(col) {
    const key = col.join(',');
    let c = sprites.get(key);
    if (c) return c;
    c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), im = g.createImageData(128, 128), d = im.data;
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
      const dist = Math.hypot(x + .5 - 64, y + .5 - 64) / 64, a = dist >= 1 ? 0 : (1 - dist) ** 2, i = (y * 128 + x) * 4;
      d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = a * 255;
    }
    g.putImageData(im, 0, 0); sprites.set(key, c);
    return c;
  }
  function stamp(g, V, dpr, p, r, col, a) {
    const sx = (V.cx + p.x * V.z) * dpr, sy = (V.cy + p.y * V.z) * dpr, rs = r * V.z * dpr;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = a; g.drawImage(sprite(col), sx - rs, sy - rs, rs * 2, rs * 2); g.restore();
  }
  function drawGrid(ctx, V, dpr, W, H, ground) {
    const step = V.z >= 60 ? 0.5 : V.z >= 15 ? 1 : 5;
    const light = ground === 'asphalt' || ground === 'none';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = W / dpr, h = H / dpr;
    ctx.lineWidth = 1;
    const x0 = Math.floor(-V.cx / V.z / step) * step, y0 = Math.floor(-V.cy / V.z / step) * step;
    ctx.beginPath();
    for (let x = x0; V.cx + x * V.z < w; x += step) { const sx = Math.round(V.cx + x * V.z) + .5; ctx.moveTo(sx, 0); ctx.lineTo(sx, h); }
    for (let y = y0; V.cy + y * V.z < h; y += step) { const sy = Math.round(V.cy + y * V.z) + .5; ctx.moveTo(0, sy); ctx.lineTo(w, sy); }
    ctx.strokeStyle = light ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.08)'; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(Math.round(V.cx) + .5, 0); ctx.lineTo(Math.round(V.cx) + .5, h); ctx.moveTo(0, Math.round(V.cy) + .5); ctx.lineTo(w, Math.round(V.cy) + .5);
    ctx.strokeStyle = light ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.22)'; ctx.stroke();
  }
  // «у дороги»: проезжая часть перед лицом объекта (−y), край — в 0.6 м от точки объекта (так ставит редактор карт), за ним тротуар
  function drawCurb(ctx, V, dpr, W) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const y = V.cy - 0.6 * V.z, k = Math.max(1, 0.15 * V.z);
    ctx.fillStyle = '#c9c3b6'; ctx.fillRect(0, y, W / dpr, 99999);
    ctx.fillStyle = '#aaa394'; ctx.fillRect(0, y, W / dpr, k);
  }
  // для масштаба: человек (≈ 0.5 м в плечах) и легковая машина (data/vehicles.json › sedan)
  function drawRefs(ctx, R) {
    ctx.save(); ctx.globalAlpha = .55;
    const c = R.car;
    if (c) {
      ctx.fillStyle = '#3d6fb0'; ctx.strokeStyle = '#1c2f4c'; ctx.lineWidth = .06;
      const p = new Path2D(); p.roundRect ? p.roundRect(c.x - c.l / 2, c.y - c.w / 2, c.l, c.w, .45) : p.rect(c.x - c.l / 2, c.y - c.w / 2, c.l, c.w);
      ctx.fill(p); ctx.stroke(p);
      ctx.fillStyle = '#9cc3e6'; ctx.fillRect(c.x + c.l * .12, c.y - c.w * .38, c.l * .16, c.w * .76); ctx.fillRect(c.x - c.l * .3, c.y - c.w * .36, c.l * .12, c.w * .72);
    }
    const p = R.person;
    if (p) {
      ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.ellipse(p.x, p.y, .25, .15, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e8c39e'; ctx.beginPath(); ctx.arc(p.x, p.y, .11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3b2a1e'; ctx.beginPath(); ctx.arc(p.x, p.y + .02, .085, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  function drawCollider(ctx, C, V) {
    const at = C.at_m || [0, 0];
    ctx.save(); ctx.setLineDash([6 / V.z, 4 / V.z]); ctx.lineWidth = 2 / V.z; ctx.strokeStyle = '#ff4d4d'; ctx.fillStyle = 'rgba(255,77,77,.12)';
    ctx.beginPath();
    if (C.shape === 'box') { const s = C.size_m || [0, 0]; ctx.rect(at[0] - s[0] / 2, at[1] - s[1] / 2, s[0], s[1]); }
    else ctx.arc(at[0], at[1], Math.max(0, C.r_m || 0), 0, Math.PI * 2);
    ctx.fill(); ctx.stroke(); ctx.restore();
  }
  function drawLightGuide(ctx, L, V) {
    ctx.save(); ctx.setLineDash([3 / V.z, 5 / V.z]); ctx.lineWidth = 1.5 / V.z; ctx.strokeStyle = 'rgba(255,214,90,.8)';
    for (const p of lightPoints(L)) {
      ctx.beginPath(); ctx.arc(p.x, p.y, L.radius_m || 1, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  // Значок ассета для списка: вид сверху днём, без псевдо-3D, вписан в квадрат px × px
  function thumb(cv, A, px = 40) {
    const dpr = window.devicePixelRatio || 1;
    cv.width = cv.height = px * dpr; cv.style.width = cv.style.height = px + 'px';
    const ctx = cv.getContext('2d'), cols = A.colors || {};
    const list = (A.draw || []).map(S => parse(S, cols)).filter(Boolean);
    const r = radius(list) * 1.1, z = px / 2 / r;
    ctx.setTransform(z * dpr, 0, 0, z * dpr, px / 2 * dpr, px / 2 * dpr);
    for (const S of list) if (!up(S)) drawShape(ctx, S, { x: 0, y: 0 }, null, { x: 0, y: 0 }, null);
    for (const S of list) if (up(S)) drawShape(ctx, S, { x: 0, y: 0 }, null, { x: 0, y: 0 }, null);
  }

  return { PXM, KINDS, HEX, setDaytime, setView, sunAt, nightAt, parse, up, path, lift, poleEnds, radius, render, thumb, lightPoints, get par() { return par; } };
})();
