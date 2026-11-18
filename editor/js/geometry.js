'use strict';
// Чистая геометрия: никакого DOM, можно переиспользовать в движке/конвертерах.
const Geo = (() => {
  const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
  const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
  const mul = (a, k) => ({ x: a.x * k, y: a.y * k });
  const len = a => Math.hypot(a.x, a.y);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const norm = a => { const l = Math.hypot(a.x, a.y) || 1; return { x: a.x / l, y: a.y / l }; };
  const dot = (a, b) => a.x * b.x + a.y * b.y;
  const cross = (a, b) => a.x * b.y - a.y * b.x;
  const pt = p => ({ x: p.x, y: p.y });

  // Скругление углов ломаной дугами окружности. radiusOf(i) — радиус в вершине i.
  function fillet(pts, radiusOf, closed, step = Math.PI / 24) {
    const n = pts.length;
    if (n < 3) return pts.map(pt);
    const out = [];
    const start = closed ? 0 : 1, end = closed ? n : n - 1;
    if (!closed) out.push(pt(pts[0]));
    for (let i = start; i < end; i++) {
      const a = pts[(i - 1 + n) % n], v = pts[i], b = pts[(i + 1) % n];
      const r = radiusOf(i) || 0;
      const la = dist(a, v), lb = dist(b, v);
      if (r <= 0 || la < 1e-6 || lb < 1e-6) { out.push(pt(v)); continue; }
      const u1 = norm(sub(a, v)), u2 = norm(sub(b, v));
      const theta = Math.acos(Math.max(-1, Math.min(1, dot(u1, u2))));
      if (theta > Math.PI - 0.005 || theta < 0.01) { out.push(pt(v)); continue; }
      const tanHalf = Math.tan(theta / 2);
      let t = r / tanHalf, rr = r;
      const maxA = (!closed && i - 1 === 0) ? la : la / 2;
      const maxB = (!closed && i + 1 === n - 1) ? lb : lb / 2;
      const maxT = Math.min(maxA, maxB);
      if (t > maxT) { t = maxT; rr = t * tanHalf; }
      const T1 = add(v, mul(u1, t)), T2 = add(v, mul(u2, t));
      const C = add(v, mul(norm(add(u1, u2)), rr / Math.sin(theta / 2)));
      const a1 = Math.atan2(T1.y - C.y, T1.x - C.x), a2 = Math.atan2(T2.y - C.y, T2.x - C.x);
      let d = a2 - a1;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      const steps = Math.max(2, Math.ceil(Math.abs(d) / step));
      for (let k = 0; k <= steps; k++) {
        const ang = a1 + d * k / steps;
        out.push({ x: C.x + Math.cos(ang) * rr, y: C.y + Math.sin(ang) * rr });
      }
    }
    if (!closed) out.push(pt(pts[n - 1]));
    return out;
  }

  // Сплайн Катмулла–Рома, проходящий через все контрольные точки.
  function catmull(pts, closed) {
    const n = pts.length;
    if (n < 3) return pts.map(pt);
    const P = i => closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))];
    const out = [];
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
      const m = Math.max(4, Math.min(40, Math.ceil(dist(p1, p2) / 4)));
      for (let k = 0; k < m; k++) {
        const t = k / m, t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
      }
    }
    if (!closed) out.push(pt(pts[n - 1]));
    return out;
  }

  // mode: 'sharp' | 'fillet' | 'spline'
  function sample(points, mode, defRadius, closed) {
    if (!points || points.length < 2) return (points || []).map(pt);
    if (mode === 'spline') return catmull(points, closed);
    if (mode === 'fillet') return fillet(points, i => (points[i].r ?? defRadius ?? 0), closed);
    return points.map(pt);
  }

  function length(s, closed) {
    let L = 0;
    for (let i = 1; i < s.length; i++) L += dist(s[i - 1], s[i]);
    if (closed && s.length > 2) L += dist(s[s.length - 1], s[0]);
    return L;
  }

  function pointAt(s, d) {
    for (let i = 1; i < s.length; i++) {
      const l = dist(s[i - 1], s[i]);
      if (d <= l || i === s.length - 1) {
        const t = l ? Math.max(0, Math.min(1, d / l)) : 0;
        return {
          x: s[i - 1].x + (s[i].x - s[i - 1].x) * t,
          y: s[i - 1].y + (s[i].y - s[i - 1].y) * t,
          ang: Math.atan2(s[i].y - s[i - 1].y, s[i].x - s[i - 1].x),
        };
      }
      d -= l;
    }
    return s.length ? { x: s[0].x, y: s[0].y, ang: 0 } : null;
  }

  // Смещение ломаной вбок. Положительное смещение — вправо по ходу движения (ось y направлена вниз).
  function offset(s, off, closed) {
    const n = s.length;
    if (n < 2) return s.map(pt);
    const m = closed ? n : n - 1;
    const segN = [];
    for (let i = 0; i < m; i++) {
      const d = norm(sub(s[(i + 1) % n], s[i]));
      segN.push({ x: -d.y, y: d.x });
    }
    const out = [];
    for (let i = 0; i < n; i++) {
      const n1 = closed ? segN[(i - 1 + m) % m] : segN[Math.max(0, i - 1)];
      const n2 = closed ? segN[i % m] : segN[Math.min(m - 1, i)];
      const nn = norm(add(n1, n2));
      const c = Math.max(0.35, dot(nn, n2));
      out.push(add(s[i], mul(nn, off / c)));
    }
    return out;
  }

  function segDist(p, a, b) {
    const ab = sub(b, a), l2 = dot(ab, ab);
    const t = l2 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2)) : 0;
    const q = add(a, mul(ab, t));
    return { d: dist(p, q), t, q };
  }

  function nearestOnPolyline(s, p, closed) {
    let best = { d: Infinity, i: 0, q: s[0], t: 0 };
    const m = closed ? s.length : s.length - 1;
    for (let i = 0; i < m; i++) {
      const h = segDist(p, s[i], s[(i + 1) % s.length]);
      if (h.d < best.d) best = { d: h.d, i, q: h.q, t: h.t };
    }
    return best;
  }

  function pointInPoly(p, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  }

  function signedArea(poly) {
    let s = 0;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) s += poly[j].x * poly[i].y - poly[i].x * poly[j].y;
    return s / 2;
  }
  const area = poly => Math.abs(signedArea(poly));

  function centroid(poly) {
    const A = signedArea(poly);
    if (Math.abs(A) < 1e-6) {
      const c = poly.reduce((acc, p) => add(acc, p), { x: 0, y: 0 });
      return mul(c, 1 / (poly.length || 1));
    }
    let cx = 0, cy = 0;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const f = poly[j].x * poly[i].y - poly[i].x * poly[j].y;
      cx += (poly[j].x + poly[i].x) * f;
      cy += (poly[j].y + poly[i].y) * f;
    }
    return { x: cx / (6 * A), y: cy / (6 * A) };
  }

  // Пересечения двух ломаных: точки, расстояния вдоль каждой (da, db) и угол между ними в точке (0…π/2).
  function crossings(a, b) {
    const out = [];
    let da = 0;
    for (let i = 0; i + 1 < a.length; i++) {
      const p1 = a[i], p2 = a[i + 1], r = sub(p2, p1), la = len(r);
      let db = 0;
      for (let j = 0; j + 1 < b.length; j++) {
        const q1 = b[j], q2 = b[j + 1], sv = sub(q2, q1), lb = len(sv), den = cross(r, sv);
        if (Math.abs(den) > 1e-9) {
          const qp = sub(q1, p1), t = cross(qp, sv) / den, u = cross(qp, r) / den;
          if (t >= 0 && t < 1 && u >= 0 && u < 1) {
            const c = Math.abs(dot(r, sv)) / (la * lb || 1);
            out.push({ x: p1.x + r.x * t, y: p1.y + r.y * t, da: da + la * t, db: db + lb * u, ang: Math.acos(Math.min(1, c)) });
          }
        }
        db += lb;
      }
      da += la;
    }
    return out;
  }

  // Кусок ломаной между расстояниями d0 и d1 от начала
  function slice(s, d0, d1) {
    const out = [];
    let acc = 0;
    for (let i = 1; i < s.length; i++) {
      const l = dist(s[i - 1], s[i]), a = acc, b = acc + l;
      acc = b;
      if (b < d0 || a > d1 || l < 1e-9) continue;
      const at = d => { const t = (d - a) / l; return { x: s[i - 1].x + (s[i].x - s[i - 1].x) * t, y: s[i - 1].y + (s[i].y - s[i - 1].y) * t }; };
      if (!out.length) out.push(at(Math.max(a, d0)));
      out.push(at(Math.min(b, d1)));
      if (b >= d1) break;
    }
    return out;
  }

  // Прямоугольник здания: центр, ширина (вдоль локальной X), глубина, поворот в градусах.
  function rect(x, y, w, d, rotDeg) {
    const a = rotDeg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]
      .map(([lx, ly]) => ({ x: x + lx * c - ly * s, y: y + lx * s + ly * c }));
  }

  // Контур здания: footprint в долях ширины и глубины (−0.5…0.5, локальные оси здания) или прямоугольник.
  function outline(x, y, w, d, rotDeg, footprint) {
    if (!footprint || footprint.length < 3) return rect(x, y, w, d, rotDeg);
    const a = rotDeg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return footprint.map(p => { const lx = p.x * w, ly = p.y * d; return { x: x + lx * c - ly * s, y: y + lx * s + ly * c }; });
  }

  function hull(points) {
    const p = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
    if (p.length < 3) return p;
    const cr = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const lower = [], upper = [];
    for (const q of p) { while (lower.length >= 2 && cr(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
    for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (upper.length >= 2 && cr(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
    return lower.slice(0, -1).concat(upper.slice(0, -1));
  }

  return { sub, add, mul, len, dist, norm, dot, cross, sample, fillet, catmull, length, pointAt, offset,
    segDist, nearestOnPolyline, crossings, slice, pointInPoly, area, signedArea, centroid, rect, outline, hull };
})();
