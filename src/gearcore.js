// 歯車の形づくりと「きれいに刷れるか」の判定(gear_gen.py をブラウザ用に移したもの)
// 座標は整数(1 = 1µm)。設計は外径1基準の比率で持ち、作る外径 D を決めて mm に直す。
(function (root) {
  const CL = (typeof ClipperLib !== "undefined") ? ClipperLib : require("clipper-lib");
  const PI = Math.PI;
  const RULES = { "0.4": { solid: 0.9, gap: 1.0 }, "0.2": { solid: 0.45, gap: 0.6 } };
  const SIZES = [4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 25, 30, 35, 40, 45, 50, 60, 70, 80, 100];
  const LOOP_OD = 4.0, LOOP_HOLE = 1.6;
  const ARC = 3; // 円弧の細かさ(µm)

  // ---------- 形の基本操作 ----------
  const area = (p) => CL.Clipper.Area(p);
  function fix(path) { if (area(path) < 0) path.reverse(); return path; }
  function ring(pts) { return pts.map(([x, y]) => ({ X: Math.round(x), Y: Math.round(y) })); }
  function clip(type, a, b) {
    const c = new CL.Clipper();
    if (a.length) c.AddPaths(a, CL.PolyType.ptSubject, true);
    if (b && b.length) c.AddPaths(b, CL.PolyType.ptClip, true);
    const out = new CL.Paths();
    c.Execute(type, out, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero);
    return out;
  }
  const union = (...gs) => clip(CL.ClipType.ctUnion, [].concat(...gs), []);
  const diff = (a, b) => (a.length ? (b.length ? clip(CL.ClipType.ctDifference, a, b) : a) : []);
  const inter = (a, b) => (a.length && b.length ? clip(CL.ClipType.ctIntersection, a, b) : []);
  function offset(g, delta) {
    if (!g.length) return [];
    const co = new CL.ClipperOffset(2, ARC);
    co.AddPaths(g, CL.JoinType.jtRound, CL.EndType.etClosedPolygon);
    const out = new CL.Paths();
    co.Execute(out, delta);
    return out;
  }
  function lineBuf(pts, half, round) {
    const co = new CL.ClipperOffset(2, ARC);
    co.AddPath(ring(pts), CL.JoinType.jtRound, round ? CL.EndType.etOpenRound : CL.EndType.etOpenButt);
    const out = new CL.Paths();
    co.Execute(out, half);
    return out;
  }
  function circle(r, cx = 0, cy = 0) {
    const n = Math.max(24, Math.min(180, Math.ceil(2 * PI * r / 60)));
    const pts = [];
    for (let i = 0; i < n; i++) pts.push([cx + r * Math.cos(2 * PI * i / n), cy + r * Math.sin(2 * PI * i / n)]);
    return [fix(ring(pts))];
  }
  function poly(pts) { // 自己交差があってもよい点列を、正しい面にする(shapely の buffer(0) 相当)
    const p = fix(ring(pts));
    return CL.Clipper.SimplifyPolygon(p, CL.PolyFillType.pftNonZero);
  }
  const pol = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
  function rot(g, a) {
    const c = Math.cos(a), s = Math.sin(a);
    return g.map((p) => p.map((q) => ({ X: Math.round(q.X * c - q.Y * s), Y: Math.round(q.X * s + q.Y * c) })));
  }
  const roundConvex = (g, r) => (r > 0 ? offset(offset(g, -r), r) : g);
  const roundConcave = (g, r) => (r > 0 ? offset(offset(g, r), -r) : g);
  function hull(pts) {
    pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }
  // 面ごと(外周+穴)に分ける
  function pieces(g) {
    if (!g.length) return [];
    const c = new CL.Clipper();
    c.AddPaths(g, CL.PolyType.ptSubject, true);
    const tree = new CL.PolyTree();
    c.Execute(CL.ClipType.ctUnion, tree, CL.PolyFillType.pftNonZero, CL.PolyFillType.pftNonZero);
    const out = [];
    (function walk(node) {
      for (const ch of node.Childs()) {
        if (!ch.IsHole()) {
          const holes = ch.Childs().map((h) => h.Contour());
          out.push({ outer: ch.Contour(), holes });
          for (const h of ch.Childs()) walk(h);
        }
      }
    })(tree);
    return out;
  }
  const pieceArea = (p) => area(p.outer) + p.holes.reduce((s, h) => s + area(h), 0);
  const pieceGeom = (p) => [p.outer].concat(p.holes);

  // ---------- 歯 ----------
  function toothPoly(kind, p, r0, r1, frac, tip) {
    const e = 0.03, hw = frac * p / 2;
    let pts;
    if (kind === "trap" || kind === "point") {
      const t = kind === "trap" ? tip : 0.06;
      pts = [[r0 - e, -hw], [r1, -hw * t], [r1, hw * t], [r0 - e, hw]];
    } else if (kind === "round") {
      const left = [], right = [];
      for (let i = 0; i < 10; i++) {
        const t = i / 9, r = r0 + (r1 - r0) * t, a = hw * (1 - (1 - tip) * Math.pow(t, 1.5));
        left.push([r, -a]); right.push([r, a]);
      }
      const top = [];
      for (let i = 0; i < 6; i++) top.push([r1, -hw * tip + 2 * hw * tip * i / 5]);
      pts = [[r0 - e, -hw]].concat(left, top, right.reverse(), [[r0 - e, hw]]);
    } else if (kind === "block") {
      const half = hw * r0;
      pts = [[r0 - e, -Math.asin(half / (r0 - e))], [r1, -Math.asin(half / r1)], [r1, Math.asin(half / r1)], [r0 - e, Math.asin(half / (r0 - e))]];
    } else if (kind === "ratchet") {
      pts = [[r0 - e, -0.48 * p], [r1, 0.26 * p], [r1, 0.40 * p], [r0 - e, 0.46 * p]];
    } else if (kind === "hook") {
      pts = [[r0 - e, -0.47 * p], [r1, 0.27 * p], [r1, 0.43 * p], [r0 + (r1 - r0) * 0.35, 0.22 * p], [r0 - e, 0.12 * p]];
    } else throw new Error(kind);
    return pts.map(([r, a]) => pol(r, a));
  }

  function outline(K, kind, n, depth, frac, tip, soft, r1 = 1.0) {
    const p = 2 * PI / n, r0 = r1 - depth;
    let g;
    if (kind === "scallop") {
      const b = Math.min(depth, frac * p * r0 / 2 * 1.1);
      const parts = [circle(r0 * K)];
      for (let k = 0; k < n; k++) { const [x, y] = pol(r1 - b, k * p); parts.push(circle(b * K, x * K, y * K)); }
      g = union(...parts);
    } else if (kind === "sprocket") {
      const v = (1 - frac) * p * r1 / 2 * 0.85;
      const cuts = [];
      for (let k = 0; k < n; k++) { const [x, y] = pol(r1 - depth + v, (k + 0.5) * p); cuts.push(circle(v * K, x * K, y * K)); }
      g = diff(circle(r1 * K), union(...cuts));
    } else {
      const t0 = poly(toothPoly(kind, p, r0, r1, frac, tip).map(([x, y]) => [x * K, y * K]));
      const parts = [circle(r0 * K)];
      for (let k = 0; k < n; k++) parts.push(rot(t0, k * p));
      g = union(...parts);
    }
    g = roundConvex(g, soft * K);
    g = roundConcave(g, soft * 0.7 * K);
    return g;
  }

  // ---------- 中の模様 ----------
  function spoke(K, a, rh, ri, w, style, curve, taper) {
    const N = 24, rIn = rh * 0.6, rOut = ri + 0.04;
    if (style === "straight" && taper <= 0) return lineBuf([pol(rIn * K, a), pol(rOut * K, a)], w / 2 * K, false);
    if (style === "straight") {
      const wIn = w * (1 + taper), wOut = w * (1 - taper * 0.5), L = [], R = [];
      for (let i = 0; i < N; i++) {
        const t = i / (N - 1), r = rIn + (rOut - rIn) * t, ww = (wIn + (wOut - wIn) * t) / 2;
        const [x, y] = pol(r, a), nx = -Math.sin(a), ny = Math.cos(a);
        L.push([(x + nx * ww) * K, (y + ny * ww) * K]); R.push([(x - nx * ww) * K, (y - ny * ww) * K]);
      }
      return poly(L.concat(R.reverse()));
    }
    const pts = [];
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1), r = rIn + (rOut - rIn) * t, tt = Math.max(0, (r - rh) / (ri - rh));
      const da = style === "curve" ? curve * tt : curve * Math.sin(PI * tt) * 0.8;
      const [x, y] = pol(r, a + da); pts.push([x * K, y * K]);
    }
    return lineBuf(pts, w / 2 * K, false);
  }

  function webCut(K, d, ri, rh) {
    const kind = d.web, k = d.count, w = d.width, corner = d.corner, ph = d.phase || 0;
    const region = diff(circle(ri * K), circle(rh * K));
    if (kind === "solid" || ri - rh < 0.08 || !k) return [];
    if (["spokes", "curve", "s", "taper"].includes(kind)) {
      const style = { spokes: "straight", taper: "straight", curve: "curve", s: "s" }[kind];
      const sp = [];
      for (let i = 0; i < k; i++) sp.push(spoke(K, i * 2 * PI / k + ph, rh, ri, w, style, d.curve, kind === "taper" ? 0.6 : 0));
      return roundConvex(diff(region, union(...sp)), corner * K);
    }
    if (kind === "double") {
      const rm = rh + (ri - rh) * 0.55;
      const parts = [diff(circle((rm + w * 0.45) * K), circle((rm - w * 0.45) * K))];
      for (let i = 0; i < k; i++) parts.push(spoke(K, i * 2 * PI / k, rm, ri, w * 0.9, "straight", 0, 0));
      const k2 = k > 4 ? Math.max(3, Math.floor(k / 2) + 1) : k;
      for (let i = 0; i < k2; i++) parts.push(spoke(K, (i + 0.5) * 2 * PI / k2, rh, rm + 0.02, w * 0.9, "straight", 0, 0));
      return roundConvex(diff(region, union(...parts)), corner * K);
    }
    if (kind === "semi") {
      const m = w * 0.6;
      if (ri - rh < 4 * m) return [];
      const outDir = d.curve >= 0, fill = Math.max(0, Math.min(1, d.fill)), big = 3.0, sector = 2 * PI / k;
      let base, cmin, cmax, c;
      if (outDir) { base = circle((ri - m) * K); cmin = rh + m; cmax = ri - m - 4 * m; c = cmax - (cmax - cmin) * fill; }
      else { base = diff(region, circle((rh + m) * K)); cmax = ri - m; cmin = rh + m + 4 * m; c = cmin + (cmax - cmin) * fill; }
      if (cmax <= cmin) return [];
      const sp = [];
      for (let i = 0; i < k; i++) sp.push(lineBuf([[0, 0], pol(big * K, i * sector + sector / 2 + ph)], w / 2 * K, false));
      const wins = [];
      for (let i = 0; i < k; i++) {
        const a = i * sector + ph, nx = Math.cos(a), ny = Math.sin(a), tx = -ny, ty = nx, s = outDir ? 1 : -1;
        const half = poly([[nx * c + tx * big, ny * c + ty * big], [nx * c - tx * big, ny * c - ty * big],
          [s * nx * big - tx * big, s * ny * big - ty * big], [s * nx * big + tx * big, s * ny * big + ty * big]].map(([x, y]) => [x * K, y * K]));
        const wedge = poly([[0, 0], pol(big, a - sector / 2), pol(big, a - sector / 4), pol(big, a), pol(big, a + sector / 4), pol(big, a + sector / 2)].map(([x, y]) => [x * K, y * K]));
        wins.push(inter(inter(base, half), wedge));
      }
      let cut = roundConvex(diff(union(...wins), union(...sp)), corner * K);
      return [].concat(...pieces(cut).filter((p) => pieceArea(p) > Math.pow(w * 1.5 * K, 2)).map(pieceGeom));
    }
    if (kind === "holes") {
      const rm = (ri + rh) / 2, band = (ri - rh) / 2;
      const rad = Math.min(band - w * 0.5, PI * rm / k - w * 0.5) * d.fill;
      if (rad < 0.02) return [];
      const hs = [];
      for (let i = 0; i < k; i++) { const [x, y] = pol(rm, i * 2 * PI / k + ph); hs.push(circle(rad * K, x * K, y * K)); }
      return union(...hs);
    }
    if (kind === "petals") {
      const ra = rh + w * 0.6, rb = ri - w * 0.6, pet = [];
      for (let i = 0; i < k; i++) {
        const a = i * 2 * PI / k + ph;
        const sIn = Math.max(0.012, Math.min(0.35 * (ri - rh), PI * ra / k - w * 0.5) * 0.35);
        const sOut = Math.max(0.02, Math.min(0.45 * (ri - rh), PI * rb / k - w * 0.55) * 0.95);
        const pts = [];
        for (const [s, rr] of [[sIn, ra + sIn], [sOut, rb - sOut]]) {
          const [cx, cy] = pol(rr, a);
          for (let j = 0; j < 48; j++) pts.push([cx + s * Math.cos(2 * PI * j / 48), cy + s * Math.sin(2 * PI * j / 48)]);
        }
        pet.push(poly(hull(pts).map(([x, y]) => [x * K, y * K])));
      }
      return inter(union(...pet), region);
    }
    if (kind === "star") {
      const pts = [], rOut = ri + 0.05, rIn = rh + (ri - rh) * d.fill * 0.6;
      for (let i = 0; i < 2 * k; i++) pts.push(pol((i % 2 === 0 ? rOut : rIn) * K, i * PI / k + ph));
      const arms = offset(poly(pts), w * 0.25 * K);
      return roundConvex(diff(region, arms), corner * K);
    }
    return [];
  }

  function hubHole(K, d, rh) {
    const s = rh * d.hole_size * K, kind = d.hole;
    if (kind === "none") return [];
    if (kind === "round") return circle(s);
    if (kind === "square") return poly([0, 1, 2, 3].map((i) => pol(s * 1.1, i * PI / 2 + PI / 4)));
    if (kind === "hex") return poly([0, 1, 2, 3, 4, 5].map((i) => pol(s * 1.05, i * PI / 3)));
    if (kind === "star") return poly([...Array(10).keys()].map((i) => pol(s * (i % 2 === 0 ? 1.15 : 0.55), i * PI / 5 + PI / 2)));
    if (kind === "cross") {
      const a = s * 1.15, b = s * 0.42;
      return union(poly([[-a, -b], [a, -b], [a, b], [-a, b]]), poly([[-b, -a], [b, -a], [b, a], [-b, a]]));
    }
    return [];
  }

  // 外径 D(mm) の歯車。戻り値 {base, top}(整数座標、1=1µm)
  function build(d, D, loop = false) {
    const K = D / 2 * 1000, t = d.tooth;
    let base = outline(K, t.kind, t.n, t.depth, t.frac, t.tip, d.soft);
    const r0 = 1 - t.depth, ri = r0 - d.rim, rh = d.hub;
    const hole = hubHole(K, d, rh);
    base = diff(diff(base, rot(webCut(K, d, ri, rh), (d.rot || 0) * PI / 180)), hole);
    let top = null;
    if (d.stack) {
      const s = d.stack;
      top = diff(outline(K, s.kind, s.n, s.depth, s.frac, s.tip, d.soft, s.scale), hole);
    }
    if (loop) {
      const cx = (D / 2 + LOOP_OD / 2 - 0.6) * 1000;
      base = diff(union(base, circle(LOOP_OD / 2 * 1000, cx, 0)), circle(LOOP_HOLE / 2 * 1000, cx, 0));
    }
    // 吊り環を上に向ける
    base = rot(base, PI / 2);
    if (top) top = rot(top, PI / 2);
    return { base, top };
  }

  // ---------- 判定 ----------
  function segDist2(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    let t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0;
    t = Math.max(0, Math.min(1, t));
    const x = ax + t * dx - px, y = ay + t * dy - py;
    return x * x + y * y;
  }
  function inside(pt, g) { // g: 向きつきの輪の集まり
    let w = 0;
    for (const r of g) { const res = CL.Clipper.PointInPolygon(pt, r); if (res !== 0) w += area(r) > 0 ? 1 : -1; }
    return w > 0;
  }
  function devFrom(piece, ref) { // piece の外周の点が ref からどれだけ離れているか(µm)
    let worst = 0;
    for (const q of piece.outer) {
      if (inside(q, ref)) continue;
      let best = Infinity;
      for (const r of ref) for (let i = 0; i < r.length; i++) {
        const a = r[i], b = r[(i + 1) % r.length];
        const d2 = segDist2(q.X, q.Y, a.X, a.Y, b.X, b.Y);
        if (d2 < best) best = d2;
      }
      if (best === Infinity) best = 1e18;
      worst = Math.max(worst, Math.sqrt(best));
    }
    return worst;
  }
  function centroid(p) {
    let a = 0, x = 0, y = 0;
    for (const r of pieceGeom(p)) for (let i = 0; i < r.length; i++) {
      const p0 = r[i], p1 = r[(i + 1) % r.length], c = p0.X * p1.Y - p1.X * p0.Y;
      a += c; x += (p0.X + p1.X) * c; y += (p0.Y + p1.Y) * c;
    }
    return a ? [x / (3 * a), y / (3 * a)] : [p.outer[0].X, p.outer[0].Y];
  }

  function checkLayer(g, nozzle, depthMM, r0MM) {
    const { solid: w, gap: gp } = RULES[nozzle];
    const W = w * 1000, GP = gp * 1000, issues = [];
    const ps = pieces(g);
    if (ps.length !== 1) { issues.push("離れた部品がある"); return issues; }
    const P = ps[0];
    const bad = (p, ref, width) => {
      const [cx, cy] = centroid(p);
      const outer = Math.hypot(cx, cy) > (r0MM - width) * 1000;
      const lim = (outer ? Math.max(0.3 * width, 0.35 * depthMM) : 1.5 * width) * 1000;
      return devFrom(p, ref) > lim + 15; // 15µm は円の近似の誤差ぶん
    };
    const opened = offset(offset(g, -W / 2), W / 2);
    const thin = pieces(diff(g, opened)).filter((p) => pieceArea(p) > 100 && bad(p, opened, w));
    const closed = offset(offset(g, GP / 2), -GP / 2);
    const narrow = pieces(diff(closed, g)).filter((p) => pieceArea(p) > 100 && bad(p, g, gp));
    const closedHoles = P.holes.filter((h) => offset([h.slice().reverse()], -GP / 2).length === 0);
    const op = pieces(opened);
    let main = null;
    for (const p of op) if (!main || pieceArea(p) > pieceArea(main)) main = p;
    const split = op.filter((p) => p !== main && pieceArea(p) > W * W);
    if (!main || split.length || main.holes.length < P.holes.length) issues.push("スポークや仕切りが消える");
    if (thin.length) issues.push(`幅${w}mm未満で消える所 ${thin.length}か所`);
    if (narrow.length) issues.push(`すき間${gp}mm未満で埋まる所 ${narrow.length}か所`);
    if (closedHoles.length) issues.push(`埋まる穴 ${closedHoles.length}個`);
    return issues;
  }

  function check(d, D, nozzle, loop = false) {
    const g = build(d, D, loop), issues = [];
    issues.push(...checkLayer(g.base, nozzle, d.tooth.depth * D / 2, (1 - d.tooth.depth) * D / 2));
    if (g.top) {
      const s = d.stack;
      issues.push(...checkLayer(g.top, nozzle, s.depth * D / 2, (s.scale - s.depth) * D / 2).map((x) => "二段目: " + x));
    }
    return issues;
  }

  function minSize(d, nozzle, sizes = SIZES.filter((s) => s <= 40)) {
    if (check(d, sizes[sizes.length - 1], nozzle).length) return null;
    let lo = 0, hi = sizes.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (check(d, sizes[mid], nozzle).length) lo = mid + 1; else hi = mid; }
    return sizes[lo];
  }

  function thickness(D) { return D < 8 ? [1.0, 0.8] : D < 36 ? [1.6, 1.0] : [2.0, 1.0]; }
  function grams(d, D, loop = false, tOverride = null) {
    const g = build(d, D, loop), [t0, t2] = thickness(D), t1 = tOverride || t0;
    const a = (x) => x.reduce((s, r) => s + area(r), 0) / 1e6; // mm²
    return (a(g.base) * t1 + (g.top ? a(g.top) * t2 : 0)) * 1.24 / 1000;
  }

  function toSvgPath(g, scale = 1) {
    return g.map((r) => "M" + r.map((q) => (q.X * scale).toFixed(1) + " " + (-q.Y * scale).toFixed(1)).join("L") + "Z").join("");
  }

  // 刷り上がり予想: 消える細い所(lost)と、埋まるすき間(filled)
  function simulate(g, nozzle) {
    const { solid: w, gap: gp } = RULES[nozzle];
    const opened = offset(offset(g, -w * 500), w * 500);
    const closed = offset(offset(g, gp * 500), -gp * 500);
    return { lost: diff(g, opened), filled: diff(closed, g) };
  }

  const api = { RULES, SIZES, build, check, minSize, grams, thickness, toSvgPath, pieces, simulate };
  if (typeof module !== "undefined") module.exports = api; else root.GearCore = api;
})(this);
