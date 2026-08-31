/**
 * 水下草缸场景引擎
 *
 * Fork 自 ThreeUI 的「Sylva Living World」程序化造景场景：
 *   https://github.com/MengTo/threeui
 *   src/shaders/sylva-living-world/sources/inner-green-3d.html（three.js r149）
 *   MIT License, Copyright (c) 2026 Meng To
 *
 * 原件是陆地苔藓根系森林。本文件在其造景引擎之上改造为水下草缸：
 * 根系→沉木垂根、蕨类→水榕、花粉→上浮气泡、蝴蝶→鱼群，光照与雾改为水下配方。
 *
 * 当前阶段：Phase 1 原样移植（接 three 0.185，尚未做任何美术改动）。
 *
 * 说明：这是一份 2000+ 行的 vanilla three.js 移植，保留原作的 var 风格与注释，
 * 以便对照上游源码；不做 TS 类型标注。
 */
/* eslint-disable */
// @ts-nocheck
import * as THREE from "three";

export interface AquascapeHandle {
  dispose(): void;
}

/**
 * 在给定 canvas 上构建并启动场景；返回的 dispose 用于 React 岛卸载时清理。
 *
 * hero  容器元素，提供画布尺寸。
 * stage 内容舞台（1600 × 880 设计单位的居中框）。原作把造景相对这个框定位 ——
 *       根系的落点是跟着内容布局走的，不是相对视口，所以这个元素不能省。
 */
export function createAquascape(
  canvas: HTMLCanvasElement,
  hero: HTMLElement,
  stageEl: HTMLElement,
): AquascapeHandle {
  var REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var NARROW = window.matchMedia("(max-width: 900px)");

  /* 两根根系在 1600 × 880 参考画框上的位置（原作布局，暂不动） */
  /* 造景在参考框上的落点，沿用原作的值 —— UI 也照搬了原作的版面，
     两边配套才对得上（苔藓正好压住文章卡的右下角）。 */
  var ARCH   = { w: 1900, left: -180, top: 306, aspect: 2800 / 1377 };
  var ARCH_N = { w: 1120, left: -290, top: 555, aspect: 2800 / 1377 };
  var FAR    = { w: 1150, left:  -40, top: 320, aspect: 1600 /  757, z: -260 };
  var FAR_N  = { w:  780, left: -110, top: 600, aspect: 1600 /  757, z: -260 };
  /* 中景那根斜躺的沉木：整体走向是直的，与地面只有十几度的夹角 ——
     一根平缓搁在造景后面的原木，从左下伸到画面右缘出画。
     画布叠在沉卡（文章卡）之上，所以走线压在它下沿（505u）之下；
     右段从笔记卡背后穿过 —— 那张卡浮在画布之上（z7），前后关系自然成立。 */
  var MID    = { w: 1250, left: 200, top: 60, aspect: 1600 / 760, z: -150 };
  var MID_N  = { w:  700, left: -60, top: 470, aspect: 1600 / 760, z: -150 };

  var renderer, scene, camera;
  var nearGroup, farGroup, midGroup, motes, shadowMesh, glowMesh;
  var W = 1, H = 1, DIST = 1400;
  var poleTex = null;
  var scanning = false, scanT = 0, scanMax = 3000;
  var SCAN_DUR = 3.4;
  var clock = null;

  /* 指针视差：pointer 是原始位置，smooth 是缓动后的值，renderFrame 用它推相机
     与两组根系的朝向。 */
  var pointer = { x: 0, y: 0 }, smooth = { x: 0, y: 0 };

  /* 滚动进度 0→1，阻尼后驱动相机。内容往上滚，相机就往缸底沉、并稍稍前推，
     读起来是「一路往下走」而不是「背景在动」。 */
  var scrollT = 0, scrollS = 0;
  /* 相机随滚动下沉/前推的幅度。窄屏的可见范围小得多，同样的位移会把造景整个推出画面。 */
  var camDrop = 260, camDolly = 150;
  function readScroll() {
    var span = document.documentElement.scrollHeight - window.innerHeight;
    scrollT = span > 4 ? Math.min(Math.max(window.scrollY / span, 0), 1) : 0;
  }
  readScroll();

  /* 主循环。原作把 3D 渲染挂在整页共用的 tick() 上（同时驱动 dock 与视差 UI），
     这里只保留指针缓动与渲染。 */
  var raf = 0, looping = false;
  var parX = 9, parY = 9;   /* 上次写进 CSS 的视差值；写样式有成本，变了才写 */
  function startLoop() {
    if (looping) return;
    looping = true;
    (function loop() {
      raf = requestAnimationFrame(loop);
      smooth.x += (pointer.x - smooth.x) * 0.055;
      smooth.y += (pointer.y - smooth.y) * 0.055;
      scrollS += (scrollT - scrollS) * 0.065;
      /* 原作的 tick 同时驱动视差 UI：把同一份阻尼指针写成 CSS 变量，
         卡片/标题/数据各自乘不同系数消费（见 aquascape.css）。
         符号与场景一致 —— 指针右移相机左移、造景右移，UI 也向右、幅度更大，
         前后景才拉得开。 */
      if (Math.abs(smooth.x - parX) > 0.0006 || Math.abs(smooth.y - parY) > 0.0006) {
        parX = smooth.x; parY = smooth.y;
        document.body.style.setProperty('--parx', parX.toFixed(4));
        document.body.style.setProperty('--pary', parY.toFixed(4));
      }
      if (renderer && clock) renderFrame();
    })();
  }

  var ndc = { x: 10, y: 10 };


  /* ================================================================== *
   * deterministic noise — the same meadow grows on every reload
   * ================================================================== */
  var rng = (function () {
    var a = 0x3f9a1c7b;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  })();
  function rand(lo, hi) { return lo + (hi - lo) * rng(); }
  function sstep(a, b, x) { var t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); }
  function clamp01(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }

  /* integer hash, not sin(): the lattice is only ever queried at whole
     coordinates, and Math.sin here cost more than everything else the
     builder does put together */
  function hash2(x, y) {
    var n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }
  function vnoise(x, y) {
    var ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    var ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    var a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
    var t = a + (b - a) * ux;
    return t + ((c + (d - c) * ux) - t) * uy;
  }
  /* rotate each octave as well as scaling it, so the lattice never resolves */
  function fbm2(x, y) {
    var s = 0, amp = 0.5, nx, ny;
    for (var i = 0; i < 4; i++) {
      s += amp * vnoise(x, y);
      nx = 0.80 * x + 0.60 * y; ny = -0.60 * x + 0.80 * y;
      x = nx * 2.07 + 3.1; y = ny * 2.07 - 1.7; amp *= 0.5;
    }
    return s / 0.9375;                                   /* ~[0,1] */
  }

  /* ================================================================== *
   * limbs — a tube swept along a measured centreline, its upper flank
   * pushed out by however deep the moss lies there
   * ================================================================== */
  var UP = new THREE.Vector3(0, 1, 0);
  var TAU = Math.PI * 2;
  var BOXW = 10;                                          /* each root's box is 10 local units wide */

  /* fractional artwork coords -> local space, origin at the box centre */
  function makeP(aspect) {
    var bh = BOXW / aspect;
    return function (fx, fy, z) {
      return new THREE.Vector3((fx - 0.5) * BOXW, (0.5 - fy) * bh, z || 0);
    };
  }

  function transportFrames(curve, segs) {
    var pts = [], tans = [], nrms = [], i;
    for (i = 0; i <= segs; i++) {
      pts.push(curve.getPointAt(i / segs));
      tans.push(curve.getTangentAt(i / segs).normalize());
    }
    var ref = Math.abs(tans[0].y) < 0.9 ? UP : new THREE.Vector3(1, 0, 0);
    nrms.push(new THREE.Vector3().crossVectors(tans[0], ref).normalize());
    for (i = 1; i <= segs; i++) {
      var axis = new THREE.Vector3().crossVectors(tans[i - 1], tans[i]);
      var n = nrms[i - 1].clone();
      if (axis.lengthSq() > 1e-12) {
        axis.normalize();
        n.applyAxisAngle(axis, Math.acos(Math.min(1, Math.max(-1, tans[i - 1].dot(tans[i])))));
      }
      nrms.push(n.normalize());
    }
    return { pts: pts, tans: tans, nrms: nrms };
  }

  /* How mossy a point on the bark is. Driven by how far the surface faces the
     light rather than by the tube's own parameters — the arch turns through
     the vertical, and any "up" defined on the cross-section goes degenerate
     there. Two noise fields ride on top: a fine one that frays the moss line
     so it never reads as a stripe, and a slow one that opens bald patches of
     bare wood. Both are sampled in world space, so neighbouring limbs share
     the same weather. */
  function mossCap(p, n, steep) {
    /* On a limb lying flat the camera-facing flank has to stay bark: the
       reference's moss line sits ~25° above horizontal and everything below
       it is pale wood. Weight n.z any harder than that and the cushion wraps
       right around the limb.
       On a limb standing UP there is no upward face at all — every
       cross-section normal is horizontal — so the criterion has to roll over
       to "faces the light", or the arch's legs come out bald. */
    var upness = n.y + n.z * (0.10 + 0.42 * steep) - n.x * (0.05 + 0.45 * steep);
    /* 受光偏置：主光从左上方来（KEY ≈ (-0.30, 0.92, 0.28)），藓类长在受光面。
       朝光的侧面（-x）苔线往下探，背光面（+x）压秃、露出沉木本来的木色。
       z 权重刻意压得很低：朝镜头的面几乎人人都有，一旦计入"受光"，
       整幅画面全变绿，左右两侧的绿/褐对比就没了。
       顶面 toKey≈0，两条都几乎不吃，原有的"朝上长苔"不受影响。 */
    var toKey = -n.x * 1.05 + n.z * 0.12;
    upness += toKey * 0.26;
    /* Two scales on the moss line. The fine one keeps it from reading as a
       painted stripe; the coarse one is what makes moss send tongues down the
       flank and lets bare wood push up through the cushion. */
    var fray = fbm2(p.x * 2.30 + 4.4, p.z * 2.30 - p.y * 1.90) - 0.5;
    var tongue = fbm2(p.x * 0.95 + 21.0, p.z * 0.95 - p.y * 0.80) - 0.5;
    var patch = fbm2(p.x * 0.52 + 9.3, p.z * 0.52 + p.y * 0.44);
    var c = sstep(0.16, 0.70, upness + fray * 0.40 + tongue * 0.52);
    c *= 1.0 - 0.72 * sstep(0.02, 0.65, -toKey);
    /* no floor under the patch term: the cushion has to go properly bald in
       places or the bark never gets to be seen, and the bark is half of what
       makes the root read as wood rather than topiary */
    return c * sstep(0.10, 0.50, patch);
  }
  /* Lumpiness of the cushion itself. Moss is never a smooth offset — without
     this the tube reads as an extruded pipe with a green stripe painted on
     it, whatever the fur does on top. Two scales: broad cushions, and a
     finer bobble inside them. */
  function mossLump(p) {
    return 0.66 + 0.48 * fbm2(p.x * 2.4 - 2.2, p.z * 2.4 + p.y * 2.0)
                + 0.18 * fbm2(p.x * 7.3 + 5.1, p.z * 7.3 - p.y * 4.4) - 0.09;
  }

  /* A limb's thickness is read off the artwork, not invented: `rt` is the
     half-height of the moss-plus-wood band measured column by column out of
     the original PNG's alpha, in local units. Splitting it 0.52 bark / 0.88
     cushion reproduces the reference's section — moss over roughly the top
     45% of the band, bare wood under it. */
  function table(vals) {
    return function (t) {
      var x = clamp01(t) * (vals.length - 1);
      var i = Math.min(vals.length - 2, Math.floor(x));
      return vals[i] + (vals[i + 1] - vals[i]) * (x - i);
    };
  }

  function makeLimb(P, pts, opt) {
    var v3 = pts.map(function (q) { return P(q[0], q[1], q[2]); });
    var curve = new THREE.CatmullRomCurve3(v3, false, 'centripetal', 0.5);
    var rw = opt.rw, moss = opt.moss;
    if (opt.rt) {
      var rt = table(opt.rt);
      rw = function (t) { return rt(t) * 0.52 * knot(t, 0.05, 0.024); };
      moss = function (t) { return rt(t) * 0.88; };
    }
    return {
      curve: curve,
      segs: opt.segs,
      radial: opt.radial,
      rw: rw,
      moss: moss,
      blade: opt.blade || function (t) { return moss(t) * 0.055 + 0.014; },
      sink: opt.sink || 0,
      vScale: opt.vScale,
      fr: transportFrames(curve, opt.segs),
      len: curve.getLength()
    };
  }

  var _fp = new THREE.Vector3(), _ft = new THREE.Vector3(), _fn = new THREE.Vector3(), _fb = new THREE.Vector3();
  function limbFrame(L, t) {
    var f = clamp01(t) * L.segs;
    var i = Math.min(L.segs - 1, Math.floor(f)), a = f - i;
    _fp.copy(L.fr.pts[i]).lerp(L.fr.pts[i + 1], a);
    /* Control points traced off the artwork sit on the MIDLINE of the
       silhouette, but the silhouette is asymmetric — bare wood below, wood
       plus cushion above. The tube's own axis is half a cushion lower. */
    if (L.sink) _fp.y -= L.moss(t) * L.sink;
    _ft.copy(L.fr.tans[i]).lerp(L.fr.tans[i + 1], a).normalize();
    _fn.copy(L.fr.nrms[i]).lerp(L.fr.nrms[i + 1], a);
    _fn.addScaledVector(_ft, -_fn.dot(_ft)).normalize();
    _fb.crossVectors(_ft, _fn).normalize();
  }

  /* the finished surface: bark radius plus the moss cushion sitting on it */
  function limbSurface(L, t, th, outP, outN) {
    limbFrame(L, t);
    var steep = Math.min(1, Math.abs(_ft.y) * 1.15);
    var c = Math.cos(th), s = Math.sin(th);
    outN.set(_fn.x * c + _fb.x * s, _fn.y * c + _fb.y * s, _fn.z * c + _fb.z * s).normalize();
    var rw = L.rw(t);
    outP.copy(_fp).addScaledVector(outN, rw);
    /* capMul：肢体自带的苔藓折扣（杜鹃根用），一处缩减同时作用于
       颜色混合、垫层厚度和草叶的落点权重 */
    var cap = mossCap(outP, outN, steep) * (L.capMul || 1);
    var d = rw + L.moss(t) * cap * mossLump(outP);
    outP.copy(_fp).addScaledVector(outN, d);
    return cap;
  }

  /* ---- mesh: build the (segs+1) × (radial+1) grid, then take the normal
          from the grid itself so the displacement is lit, not the tube ---- */
  function tessellate(L, bag) {
    var S = L.segs, R = L.radial;
    var base = bag.pos.length / 3;
    var grid = new Float32Array((S + 1) * (R + 1) * 3);
    var gnrm = new Float32Array((S + 1) * (R + 1) * 3);
    var caps = new Float32Array((S + 1) * (R + 1));
    var p = new THREE.Vector3(), n = new THREE.Vector3();
    var i, j, k;

    for (i = 0; i <= S; i++) {
      for (j = 0; j <= R; j++) {
        var cap = limbSurface(L, i / S, (j / R) * TAU, p, n);
        k = (i * (R + 1) + j) * 3;
        grid[k] = p.x; grid[k + 1] = p.y; grid[k + 2] = p.z;
        caps[i * (R + 1) + j] = cap;
      }
    }

    var a = new THREE.Vector3(), b = new THREE.Vector3(), du = new THREE.Vector3(), dv = new THREE.Vector3();
    function get(i2, j2, out) {
      i2 = Math.min(S, Math.max(0, i2));
      j2 = (j2 + R) % R;                                  /* θ wraps — no seam in the normals */
      var q = (i2 * (R + 1) + j2) * 3;
      return out.set(grid[q], grid[q + 1], grid[q + 2]);
    }

    for (i = 0; i <= S; i++) {
      for (j = 0; j <= R; j++) {
        get(i + 1, j, a); get(i - 1, j, b); du.subVectors(a, b);
        get(i, j + 1, a); get(i, j - 1, b); dv.subVectors(a, b);
        n.crossVectors(dv, du);
        if (n.lengthSq() < 1e-12) { limbSurface(L, i / S, (j / R) * TAU, p, n); } else n.normalize();
        k = (i * (R + 1) + j) * 3;
        bag.pos.push(grid[k], grid[k + 1], grid[k + 2]);
        bag.nor.push(n.x, n.y, n.z);
        /* u is a triangle wave so the bark noise mirrors instead of seaming */
        bag.inf.push(1 - Math.abs(2 * (j / R) - 1), (i / S) * L.vScale, caps[i * (R + 1) + j]);
        gnrm[k] = n.x; gnrm[k + 1] = n.y; gnrm[k + 2] = n.z;
      }
    }
    for (i = 0; i < S; i++) for (j = 0; j < R; j++) {
      var q0 = base + i * (R + 1) + j, q1 = q0 + R + 1;
      bag.idx.push(q0, q1, q0 + 1, q1, q1 + 1, q0 + 1);
    }
    /* the fur is planted straight onto this, so hand it over */
    L.grid = grid; L.gnrm = gnrm; L.gcaps = caps; L.S = S; L.R = R;
  }

  /* ---- blades: planted straight onto the shell grid the tessellator just
          built. Rejection-sampling the surface function instead meant three
          more evaluations of two fBm fields per accepted blade, which at this
          density was 1.3 s of blocked main thread — right on top of the
          entrance animation. Sampling the grid is O(1) per blade, and it also
          guarantees the fur sits exactly on the surface that gets drawn.
          Cells are drawn in proportion to area x moss, so density follows the
          cushion rather than the tube's parameterisation. ---- */
  function plantBlades(L, count, bag) {
    var S = L.S, R = L.R, grid = L.grid, gn = L.gnrm, caps = L.gcaps;
    if (!grid) return 0;
    var cells = S * R, cdf = new Float64Array(cells), total = 0;
    var ax, ay, az, bx, by, bz, cx, cy, cz, i, j, k;

    for (i = 0; i < S; i++) for (j = 0; j < R; j++) {
      var q00 = (i * (R + 1) + j) * 3, q10 = q00 + 3, q01 = ((i + 1) * (R + 1) + j) * 3;
      ax = grid[q10] - grid[q00]; ay = grid[q10 + 1] - grid[q00 + 1]; az = grid[q10 + 2] - grid[q00 + 2];
      bx = grid[q01] - grid[q00]; by = grid[q01 + 1] - grid[q00 + 1]; bz = grid[q01 + 2] - grid[q00 + 2];
      cx = ay * bz - az * by; cy = az * bx - ax * bz; cz = ax * by - ay * bx;
      var area = Math.sqrt(cx * cx + cy * cy + cz * cz);
      var cap = 0.25 * (caps[i * (R + 1) + j] + caps[i * (R + 1) + j + 1] +
                        caps[(i + 1) * (R + 1) + j] + caps[(i + 1) * (R + 1) + j + 1]);
      total += area * cap * cap;
      cdf[i * R + j] = total;
    }
    if (total <= 0) return 0;

    var planted = 0;
    for (var b = 0; b < count; b++) {
      /* binary search the area-weighted cell distribution */
      var target = rng() * total, lo = 0, hi = cells - 1;
      while (lo < hi) { var mid = (lo + hi) >> 1; if (cdf[mid] < target) lo = mid + 1; else hi = mid; }
      i = (lo / R) | 0; j = lo - i * R;
      var u = rng(), v = rng();

      var i0 = i * (R + 1) + j, i1 = i0 + 1, i2 = i0 + R + 1, i3 = i2 + 1;
      var w0 = (1 - u) * (1 - v), w1 = u * (1 - v), w2 = (1 - u) * v, w3 = u * v;
      var cap2 = caps[i0] * w0 + caps[i1] * w1 + caps[i2] * w2 + caps[i3] * w3;
      if (cap2 < 0.05) continue;

      var p0 = i0 * 3, p1 = i1 * 3, p2 = i2 * 3, p3 = i3 * 3;
      var px = grid[p0] * w0 + grid[p1] * w1 + grid[p2] * w2 + grid[p3] * w3;
      var py = grid[p0 + 1] * w0 + grid[p1 + 1] * w1 + grid[p2 + 1] * w2 + grid[p3 + 1] * w3;
      var pz = grid[p0 + 2] * w0 + grid[p1 + 2] * w1 + grid[p2 + 2] * w2 + grid[p3 + 2] * w3;
      /* the grid normal is the CUSHION's normal, lumps and all — standing the
         fur on the smooth cross-section normal instead throws away every bump
         the displacement just built */
      var nx = gn[p0] * w0 + gn[p1] * w1 + gn[p2] * w2 + gn[p3] * w3;
      var ny = gn[p0 + 1] * w0 + gn[p1 + 1] * w1 + gn[p2 + 1] * w2 + gn[p3 + 1] * w3;
      var nz = gn[p0 + 2] * w0 + gn[p1 + 2] * w1 + gn[p2 + 2] * w2 + gn[p3 + 2] * w3;
      var nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;

      bag.off.push(px, py, pz);
      bag.nrm.push(nx / nl, ny / nl, nz / nl);
      /* One blade in sixteen is a long hair. Uniform-length fur cuts a hard
         edge against the background; the strays are what make the silhouette
         read as moss rather than a hedge trimmed with shears. */
      var stray = rng() < 0.06 ? rand(1.4, 1.9) : 1.0;
      bag.rnd.push(
        rng() * TAU,                                       /* yaw          */
        L.blade((i + v) / S) * (0.45 + 0.60 * cap2) * (0.58 + 0.50 * rng()) * stray,
        (rng() - 0.5) * 1.15,                              /* lean         */
        rng()                                              /* per-blade tone */
      );
      /* two scales of clumping: broad cushions, and the tufts inside them */
      bag.aux.push(fbm2(px * 0.85 + 17.0, pz * 0.85 - py * 0.7) * 0.62 +
                   fbm2(px * 5.60 - 3.3, pz * 5.60 + py * 2.1) * 0.38);
      planted++;
    }
    return planted;
  }

  /* ---- offshoots: a short recursive fork, two generations deep. The root
          is a root, not a tree, so these stay stubby — they exist to break
          the tube's silhouette, not to build a canopy. ---- */
  /* cfg 省略时保持原作行为（两代、每节 1~2 个分叉）。
     杜鹃根传一份更深更密的配置进来。 */
  function growOffshoot(list, start, dir, len, r0, gen, cfg) {
    cfg = cfg || { maxGen: 1, kids: [1, 2], shrink: [0.50, 0.74], rShrink: [0.58, 0.78], fan: [0.45, 1.05] };
    var side = new THREE.Vector3().crossVectors(dir, UP);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    var up = new THREE.Vector3().crossVectors(side, dir).normalize();
    var bow = gen === 0 ? rand(0.10, 0.46) : rand(-0.34, 0.42);
    var kink = rand(-0.26, 0.26);

    function node(f, u2, k) {
      return start.clone()
        .addScaledVector(dir, len * f)
        .addScaledVector(up, len * u2)
        .addScaledVector(side, len * k);
    }
    var pts = [start.clone(), node(0.32, bow * 0.30, kink * 0.70), node(0.68, bow * 0.85, kink * 0.24), node(1.0, bow, kink * 0.44)];
    var curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
    var r1 = r0 * 0.52;
    var L = {
      curve: curve, segs: gen === 0 ? 16 : 11, radial: gen === 0 ? 9 : 7,
      /* draw the last few percent down to a point: tubes are open-ended, and
         a twig that simply stops shows a flat hollow cap hanging in the air */
      rw: function (t) { return (r0 + (r1 - r0) * t) * (1 - 0.86 * sstep(0.90, 1.0, t)); },
      moss: function (t) { return (r0 + (r1 - r0) * t) * 0.95 * (1 - 0.55 * t); },
      blade: function (t) { return (r0 + (r1 - r0) * t) * 0.30 * (1 - 0.55 * t) + 0.035; },
      vScale: len * 7.0,
      capMul: cfg.capMul, furMul: cfg.furMul
    };
    L.fr = transportFrames(curve, L.segs);
    L.len = curve.getLength();
    list.push(L);

    if (gen >= cfg.maxGen) return;
    var kids = Math.round(rand(cfg.kids[0], cfg.kids[1]));
    for (var i = 0; i < kids; i++) {
      var tt = 0.34 + (i / Math.max(kids, 1)) * 0.5 + rand(-0.06, 0.06);
      var pt = curve.getPointAt(Math.min(tt, 0.98));
      var tan = curve.getTangentAt(Math.min(tt, 0.98)).normalize();
      var ax = new THREE.Vector3().crossVectors(tan, UP);
      if (ax.lengthSq() < 1e-6) ax.set(1, 0, 0);
      ax.normalize().applyAxisAngle(tan, rng() * TAU);
      var kdir = tan.clone().applyAxisAngle(ax, rand(cfg.fan[0], cfg.fan[1])).addScaledVector(UP, 0.16).normalize();
      growOffshoot(list, pt, kdir,
        len * rand(cfg.shrink[0], cfg.shrink[1]),
        (r0 + (r1 - r0) * tt) * rand(cfg.rShrink[0], cfg.rShrink[1]), gen + 1, cfg);
    }
  }

  /* ================================================================== *
   * the two roots, traced off the artwork's alpha channel
   * ================================================================== */
  var knot = function (t, a, b) {
    return 1 + a * Math.sin(t * 23.0 + 1.3) + b * Math.sin(t * 57.0 + 0.4) + b * 0.5 * Math.sin(t * 103.0 + 2.2);
  };

  function buildNearRoot() {
    var P = makeP(ARCH.aspect);
    var limbs = [];

    /* the long snaking root: enters left low, crests at 25%, drops into the
       valley at 50%, then runs out through the right edge */
    limbs.push(makeLimb(P, [
      [-0.075, 0.845, -0.62],
      [ 0.000, 0.790, -0.38],
      [ 0.107, 0.695,  0.04],
      [ 0.196, 0.588,  0.28],
      [ 0.250, 0.566,  0.34],
      [ 0.304, 0.603,  0.22],
      [ 0.411, 0.733, -0.10],
      [ 0.500, 0.779, -0.28],
      [ 0.585, 0.742, -0.05],
      [ 0.696, 0.661,  0.20],
      [ 0.750, 0.672,  0.14],
      [ 0.850, 0.640, -0.08],
      [ 0.930, 0.626, -0.30],
      [ 1.030, 0.634, -0.55],
      [ 1.090, 0.638, -0.70]
    ], {
      segs: 300, radial: 26, vScale: 30,
      /* half-band, local units, sampled every 10% of the run */
      rt: [0.575, 0.590, 0.630, 0.680, 0.695, 0.615, 0.580, 0.480, 0.550, 0.550, 0.520], sink: 0.5
    }));

    /* the arch: lifts off the root at 55%, crowns at 73% with a deep moss
       cushion, then plants its leg through the root and off the bottom */
    /* The arch is not one bent tube. Measured column by column, the crown is
       0.88 units wide and 1.90 tall with a 0.86 × 0.94 eye punched under it —
       that is two steep legs fused at the top, not a hoop. Built as two limbs
       that interpenetrate at the peak, which is also how the reference reads:
       different bark and a different moss line on each side. */
    var legRw   = table([0.30, 0.28, 0.26, 0.25, 0.24, 0.23, 0.22]);
    var legMoss = table([0.24, 0.24, 0.23, 0.22, 0.21, 0.20, 0.19]);
    limbs.push(makeLimb(P, [
      [0.532, 0.860,  0.20],
      [0.572, 0.700,  0.28],
      [0.612, 0.540,  0.34],
      [0.652, 0.390,  0.33],
      [0.690, 0.263,  0.26],
      [0.722, 0.180,  0.15],
      [0.752, 0.163,  0.02]
    ], {
      segs: 130, radial: 20, vScale: 22,
      rw:   function (t) { return legRw(t) * knot(t, 0.05, 0.022); },
      moss: legMoss
    }));

    var legR   = table([0.23, 0.25, 0.27, 0.30, 0.33, 0.36, 0.40]);
    var legRm  = table([0.19, 0.20, 0.21, 0.22, 0.24, 0.25, 0.26]);
    limbs.push(makeLimb(P, [
      [0.706, 0.176, -0.02],
      [0.740, 0.158,  0.02],
      [0.772, 0.245, -0.08],
      [0.797, 0.400, -0.18],
      [0.816, 0.570, -0.22],
      [0.836, 0.760, -0.18],
      [0.858, 0.950, -0.08],
      [0.888, 1.180,  0.04]
    ], {
      segs: 150, radial: 20, vScale: 22,
      rw:   function (t) { return legR(t) * knot(t, 0.05, 0.022); },
      moss: legRm
    }));

    return limbs;
  }

  function buildFarRoot() {
    var P = makeP(FAR.aspect);
    return [makeLimb(P, [
      [-0.060, 0.880, -0.35],
      [ 0.100, 0.762, -0.05],
      [ 0.210, 0.698,  0.22],
      [ 0.300, 0.570,  0.30],
      [ 0.410, 0.467,  0.18],
      [ 0.500, 0.500, -0.05],
      [ 0.600, 0.622, -0.22],
      [ 0.720, 0.748, -0.26],
      [ 0.800, 0.788, -0.08],
      [ 0.900, 0.660,  0.14],
      [ 0.990, 0.454,  0.28]
    ], {
      segs: 220, radial: 20, vScale: 26,
      rt: [0.760, 0.900, 0.900, 0.960, 0.925, 0.950, 1.020, 1.020, 0.990, 1.100, 1.300], sink: 0.5
    })];
  }

  /* 中景沉木：一根粗壮虬曲的老干，从左下的谷地起身、平缓探出画面右缘，
     只带一截朝天的断枝。rw 上叠了比默认强一倍的 knot ——
     表面的疙瘩和缩腰是老木头的读法。 */
  function buildMidRoot() {
    var P = makeP(MID.aspect);
    var limbs = [];
    var rtT = table([0.62, 0.60, 0.58, 0.56, 0.52, 0.48, 0.44, 0.40, 0.36, 0.32, 0.28]);
    /* 一条平缓的直线（约 13°），只留轻微的起伏和 z 向蛇行当自然感。
       文章卡下沿在 y_frac≈0.75（505u），全程压在它之下。 */
    limbs.push(makeLimb(P, [
      [-0.02, 1.27, -0.14],
      [ 0.14, 1.19, -0.02],
      [ 0.30, 1.10,  0.10],
      [ 0.46, 1.03,  0.16],
      [ 0.62, 0.965, 0.08],
      [ 0.78, 0.885, -0.04],
      [ 0.94, 0.80,  0.04],
      [ 1.14, 0.69,  0.12]
    ], {
      segs: 190, radial: 18, vScale: 26,
      rw:   function (t) { return rtT(t) * 0.52 * knot(t, 0.11, 0.050); },
      moss: function (t) { return rtT(t) * 0.88; },
      sink: 0.4
    }));
    /* 一截朝天的断枝，给平直的木身添一个缺口 */
    limbs.push(makeLimb(P, [
      [0.70, 0.92, -0.04],
      [0.68, 0.74,  0.02],
      [0.65, 0.58,  0.06]
    ], {
      segs: 60, radial: 10, vScale: 14,
      rt: [0.15, 0.13, 0.12, 0.10, 0.09, 0.08, 0.07, 0.06, 0.05, 0.045, 0.04], sink: 0.3
    }));
    return limbs;
  }

  /* 气泡贴图：水下气泡靠全反射的亮边认出来 —— 中心几乎透明、
     轮廓一圈亮，左上一颗高光点，右下一道弱反光弧。 */
  var bubbleTex = null;
  function makeBubbleTexture() {
    if (bubbleTex) return bubbleTex;
    var c = document.createElement('canvas');
    c.width = c.height = 64;
    var g2 = c.getContext('2d');
    var body = g2.createRadialGradient(32, 32, 6, 32, 32, 28);
    body.addColorStop(0.00, 'rgba(215,245,235,0.05)');
    body.addColorStop(0.62, 'rgba(215,245,235,0.08)');
    body.addColorStop(0.86, 'rgba(235,255,248,0.42)');
    body.addColorStop(0.97, 'rgba(255,255,255,0.85)');
    body.addColorStop(1.00, 'rgba(255,255,255,0)');
    g2.fillStyle = body;
    g2.beginPath();
    g2.arc(32, 32, 28, 0, TAU);
    g2.fill();
    var spot = g2.createRadialGradient(22, 20, 0, 22, 20, 7);
    spot.addColorStop(0, 'rgba(255,255,255,0.95)');
    spot.addColorStop(1, 'rgba(255,255,255,0)');
    g2.fillStyle = spot;
    g2.beginPath();
    g2.arc(22, 20, 7, 0, TAU);
    g2.fill();
    g2.strokeStyle = 'rgba(255,255,255,0.30)';
    g2.lineWidth = 2.5;
    g2.beginPath();
    g2.arc(32, 32, 22, 0.15 * Math.PI, 0.45 * Math.PI);
    g2.stroke();
    bubbleTex = new THREE.CanvasTexture(c);
    return bubbleTex;
  }

  var bubbleMats = [];
  /* ── 气泡 ────────────────────────────────────────────────────────
     发生点遵循事实：光合作用的氧泡从叶面冒出（锚点采在苔藓/植物长得密、
     朝上的表面），少数从底床钻出来；鼠标搅出的泡另有一套（cursor spray）。
     每个锚点是一条循环泡流：mod 循环 + 两端淡出，一颗接一颗地冒。
     上浮途中泡略微长大（压强变小）、横向摆动也越摆越开。 */
  function buildBubbles(parent, anchors, cfg) {
    if (REDUCED || !anchors.length) return;
    var pos = [], bub = [];
    for (var i = 0; i < anchors.length; i += 3) {
      /* 一个锚点是一条口径一致的泡流 —— 叶面同一个点析出的泡大小是稳定的。
         大小决定一切：
         · 速度：小泡受粘滞阻力主导升得慢（斯托克斯区 v ∝ r²）；
         · 间隔：小泡析出得勤 —— 同时在途的颗数多、相位均匀分摊，串就密；
         · 摆幅（见着色器）：小泡走直线，泡大到一定程度才开始摆。 */
      var sz = rand(cfg.size[0], cfg.size[1]);
      var szN = (sz - cfg.size[0]) / Math.max(cfg.size[1] - cfg.size[0], 1e-6);
      var spd = cfg.speed[0] + (cfg.speed[1] - cfg.speed[0]) * szN * szN;
      /* 行程不抽随机数：从锚点一路算到画面顶沿之外（cfg.top，本坐标系单位）。
         气泡不该中途消失 —— 回收和淡出都发生在出画之后。 */
      var len = Math.max(cfg.top - anchors[i + 1], 1.0) * rand(1.0, 1.12);
      var cnt = Math.round(10 - 8 * szN);         /* 小泡 10 颗在途（串密），大泡 2 颗 */
      for (var q = 0; q < cnt; q++) {
        pos.push(anchors[i], anchors[i + 1], anchors[i + 2]);
        /* 相位（0~1，均匀 + 抖动）/ 上浮速度 / 行程 / 大小 */
        bub.push((q + rng() * 0.4) / cnt, spd, len, sz);
      }
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('aBub', new THREE.BufferAttribute(new Float32Array(bub), 4));
    var m = new THREE.ShaderMaterial({
      uniforms: {
        uTime: uTime, uMap: { value: makeBubbleTexture() },
        uSize: { value: 7 }, uScale: { value: 440 }, uWob: { value: cfg.wob }
      },
      transparent: true, depthWrite: false, depthTest: true,
      vertexShader: [
        'attribute vec4 aBub;',
        'uniform float uTime, uSize, uScale, uWob;',
        'varying float vFade;',
        'void main(){',
        '  float len = aBub.z;',
        '  float ride = mod(uTime * aBub.y + aBub.x * len, len);',
        '  float f = ride / len;',
        '  vec3 p = position;',
        '  p.y += ride;',
        /* 路径失稳只发生在够大的泡上：小泡走直线，大泡才左右摆 */
        '  float wob = uWob * (0.25 + 0.75 * f) * smoothstep(0.42, 0.85, aBub.w);',
        '  float ph = aBub.x * 41.3;',
        '  p.x += sin(uTime * 2.6 + ph + f * 9.0) * wob;',
        '  p.z += cos(uTime * 2.1 + ph * 1.7 + f * 7.0) * wob * 0.7;',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  gl_PointSize = uSize * aBub.w * (0.8 + 0.35 * f) * (uScale / max(-mv.z, 1.0));',
        /* 尾端的淡出压到最后 3% —— 行程顶在画外，泡在可见范围里不消失 */
        '  vFade = smoothstep(0.0, 0.05, f) * (1.0 - smoothstep(0.97, 1.0, f));',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'precision highp float;',
        'uniform sampler2D uMap;',
        'varying float vFade;',
        'void main(){',
        '  vec4 t = texture2D(uMap, gl_PointCoord);',
        '  if (t.a < 0.01) discard;',
        '  gl_FragColor = vec4(t.rgb * vec3(0.88, 1.0, 0.97), t.a * vFade);',
        '}'
      ].join('\n')
    });
    var pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    pts.renderOrder = 6;
    parent.add(pts);
    bubbleMats.push(m);
    /* 调试开关：window.__aqDebug（须在脚本执行前设置）或直接访问 /?aqdebug */
    if (window.__aqDebug || /aqdebug/.test(location.search)) {
      (window.__aqBubbles = window.__aqBubbles || []).push({ mesh: pts, mat: m, n: bub.length / 4 });
      /* 调试：把出发锚点画成洋红色标记 —— 固定屏幕尺寸、无视深度、压最上层 */
      var dbg = new THREE.Points(g, new THREE.PointsMaterial({
        color: 0xff2bd6, size: 9, sizeAttenuation: false,
        depthTest: false, depthWrite: false, transparent: true
      }));
      dbg.frustumCulled = false;
      dbg.renderOrder = 99;
      parent.add(dbg);
    }
  }

  /* 从植物丛顶上采泡点：氧泡从叶面冒出来，锚点抬到叶丛上沿再横向抖开。
     有放回抽样 —— 有的株上两条泡流、有的不冒，本来就该参差。 */
  function plantAnchors(group, count) {
    var spots = group.userData.plantSpots || [];
    var nSpots = spots.length / 4, out = [];
    for (var k = 0; k < count && nSpots > 0; k++) {
      var i = Math.floor(rng() * nSpots) * 4;
      var s = spots[i + 3];
      out.push(spots[i] + (rng() - 0.5) * s * 0.6,
               spots[i + 1] + s * (0.55 + rng() * 0.45),
               spots[i + 2] + (rng() - 0.5) * s * 0.6);
    }
    return out;
  }

  /* 按株径挑最大的几株，每株保证一处锚点 —— plantAnchors 是均匀抽的，
     前景最显眼的大水榕反而可能一处都没抽中。 */
  function bigPlantAnchors(group, count) {
    var spots = group.userData.plantSpots || [];
    var idx = [];
    for (var i = 0; i < spots.length; i += 4) idx.push(i);
    idx.sort(function (a, b) { return spots[b + 3] - spots[a + 3]; });
    var out = [];
    for (var k = 0; k < Math.min(count, idx.length); k++) {
      var i2 = idx[k], s = spots[i2 + 3];
      out.push(spots[i2] + (rng() - 0.5) * s * 0.5,
               spots[i2 + 1] + s * (0.6 + rng() * 0.4),
               spots[i2 + 2] + (rng() - 0.5) * s * 0.5);
    }
    return out;
  }

  /* 从一组肢体上采泡点：苔藓长得密（cap 高）且朝上的地方 —— 苔面也冒些零星的泡 */
  function leafAnchors(limbs, count) {
    var out = [];
    var p = new THREE.Vector3(), n = new THREE.Vector3();
    for (var k = 0, guard = 0; k < count && guard < count * 60; guard++) {
      var L = limbs[Math.floor(rng() * limbs.length)];
      var cap = limbSurface(L, rand(0.04, 0.96), rng() * TAU, p, n);
      if (cap < 0.5 || n.y < 0.3) continue;
      out.push(p.x + n.x * 0.05, p.y + n.y * 0.05, p.z + n.z * 0.05);
      k++;
    }
    return out;
  }


  /* ================================================================== *
   * shaders
   * ================================================================== */
  var LIGHT_GLSL = [
    'uniform vec3 uKeyDir, uKeyCol, uFillDir, uFillCol, uAmbCol, uHazeCol;',
    'uniform float uTime, uCaustic;',
    /* 焦散：水面的波纹把阳光聚成一张缓慢游走的网，投在朝上的表面上。
       三层不同频率、不同漂移方向的正弦相乘再取高次幂 —— 幂次把平缓的
       起伏压掉、只留下脊线，出来就是那种网状亮纹。
       按世界 XZ 投影，所以造景挪动时光网不会跟着走；朝上的面才吃得到。 */
    'vec3 causticAt(vec3 w, vec3 N){',
    '  if (uCaustic < 0.001) return vec3(0.0);',
    '  float up = smoothstep(-0.05, 0.70, N.y);',
    '  if (up < 0.002) return vec3(0.0);',
    '  vec2 q = w.xz * 0.0075;',
    '  float t = uTime * 0.32;',
    '  float a = sin(q.x * 1.30 + t * 0.90) * sin(q.y * 1.70 - t * 0.65);',
    '  float b = sin(q.x * 2.10 - t * 0.55 + 1.7) * sin(q.y * 1.10 + t * 1.15);',
    '  float c = sin((q.x + q.y) * 1.90 + t * 0.75);',
    '  float v = a * 0.50 + b * 0.35 + c * 0.25;',
    '  return uKeyCol * pow(max(v, 0.0), 3.2) * up * uCaustic;',
    '}',
    'uniform float uHaze, uFog, uMaskOn, uHazeLift;',
    'uniform vec4 uMask;',
    'vec3 litSurface(vec3 N, vec3 albedo, float ao){',
    '  float k = max(dot(N, uKeyDir), 0.0);',
    '  float f = max(dot(N, uFillDir), 0.0);',
    '  float sky = 0.5 + 0.5 * N.y;',
    '  return albedo * (uKeyCol * (0.09 + 1.05 * k) + uFillCol * (0.04 + 0.34 * f) + uAmbCol * (0.35 + 0.65 * sky)) * ao;',
    '}',
    /* Aerial perspective: the reference reads noticeably paler and less
       saturated at the crown than down in the light pool, so lift toward the
       lit-air tone as the form climbs.
       Weighted by the surface's own luminance, because a flat mix puts a
       floor under every shadow — that one change is the difference between
       moss with 9-to-67 of tonal range and moss with 22-to-37. Distant
       geometry gets uHazeLift near 1 and does lift its darks, which is what
       air actually does at that range. */
    'vec3 aerial(vec3 c, float h){',
    '  float amt = clamp(uFog + uHaze * smoothstep(0.05, 0.95, h), 0.0, 1.0);',
    '  float gain = smoothstep(0.003, 0.075, dot(c, vec3(0.30, 0.59, 0.11)));',
    '  return mix(c, uHazeCol, amt * mix(uHazeLift, 1.0, gain));',
    '}',
    /* ── survey pulse ────────────────────────────────────────────────
       A wavefront expands from one point on the left of the frame and the
       root only exists behind it, so the branch is drawn in as the pulse
       passes over it. `lag` holds the solid a beat behind the wireframe,
       which is what makes the mesh read as a scan rather than as a wipe. The
       front is wobbled by a couple of long sines so it never reads as a
       clean circle sweeping the screen. */
    'uniform vec3 uScanO;',
    'uniform float uScanR, uScanOn;',
    'bool unscanned(vec3 w, float lag){',
    '  if (uScanOn < 0.5) return false;',
    '  float wob = sin(w.y * 0.011 + w.x * 0.007) * 36.0 + sin(w.z * 0.021 + w.y * 0.013) * 17.0;',
    '  return distance(w, uScanO) > uScanR - lag + wob;',
    '}',
    /* the far ridge has to dissolve before it reaches the cards, and into the
       floor light below it — the same two masks the artwork build carried */
    'float maskAt(vec3 lp, float boxH){',
    '  if (uMaskOn < 0.5) return 1.0;',
    '  float e = 1.0 - smoothstep(uMask.x, uMask.y, lp.x);',
    '  float l = smoothstep(uMask.z, uMask.w, lp.y / boxH + 0.5);',
    '  return clamp(e * l, 0.0, 1.0);',
    '}'
  ].join('\n');

  var NOISE_GLSL = [
    'vec2 hash22(vec2 p){',
    '  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));',
    '  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);',
    '}',
    /* gradient noise, not value noise: value noise puts its extrema on the
       lattice, which on a tube shows up as blobs in rows */
    'float gnoise(vec2 p){',
    '  vec2 i = floor(p), f = fract(p);',
    '  vec2 u = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(dot(hash22(i + vec2(0,0)), f - vec2(0,0)),',
    '                 dot(hash22(i + vec2(1,0)), f - vec2(1,0)), u.x),',
    '             mix(dot(hash22(i + vec2(0,1)), f - vec2(0,1)),',
    '                 dot(hash22(i + vec2(1,1)), f - vec2(1,1)), u.x), u.y);',
    '}',
    'const mat2 ROT = mat2(0.80, 0.60, -0.60, 0.80);',
    'float gfbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++){ s += a * gnoise(p); p = ROT * p * 2.03; a *= 0.5; } return s; }',
    'float ridged(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a * (1.0 - abs(gnoise(p) * 2.0)); p = ROT * p * 2.11; a *= 0.5; } return s; }'
  ].join('\n');

  /* 原作的全局风场：给每个顶点/实例一份共享的正弦漂移，整片场景一起呼吸。
     水下它读成整幅画面在波纹里畸变（沉木这种硬东西也跟着晃），已停用 ——
     植物各自的局部摆动（gust / sway，见各材质）保留，那才是水流的读法。
     uTime / uWind 两个 uniform 仍被局部摆动使用，声明留在这里。 */
  var WIND_GLSL = [
    'uniform float uTime;',
    'uniform float uWind;',
    'vec3 windOffset(vec3 p){ return vec3(0.0); }'
  ].join('\n');

  /* ---- bark + moss cushion ---- */
  function barkMaterial(cfg) {
    return new THREE.ShaderMaterial({
      uniforms: cfg.uniforms,
      extensions: { derivatives: true },
      vertexShader: WIND_GLSL + [
        'attribute vec3 inf;',
        'varying vec3 vN; varying vec3 vW; varying vec3 vInf; varying float vH; varying vec3 vL;',
        'uniform float uBoxH;',
        'void main(){',
        '  vInf = inf;',
        '  vN = normalize(normal);',
        '  vec3 p = position + windOffset(position) * (0.35 + 0.65 * inf.z);',
        '  vL = p;',
        '  vH = clamp(p.y / uBoxH + 0.5, 0.0, 1.0);',
        '  vec4 wp = modelMatrix * vec4(p, 1.0);',
        '  vW = wp.xyz;',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: NOISE_GLSL + LIGHT_GLSL + [
        'precision highp float;',
        'uniform float uAlpha; uniform float uBoxH;',
        'varying vec3 vN; varying vec3 vW; varying vec3 vInf; varying float vH; varying vec3 vL;',

        /* Bark grain is strongly anisotropic — features run ten times longer
           along the limb than around it, so squash the domain in v first. */
        'vec2 barkDomain(vec2 uv){ return vec2(uv.x * 7.0, uv.y * 0.62); }',
        'float barkHeight(vec2 uv){',
        '  vec2 q = barkDomain(uv);',
        '  vec2 w = vec2(gfbm(q * 0.5), gfbm(q * 0.5 + 9.1));',
        '  vec2 p = q + w * 0.60;',                        /* meander the fissures */
        '  float ridge = ridged(p);',
        '  float plate = smoothstep(-0.25, 0.45, gfbm(q * 0.34));',
        '  float crack = smoothstep(0.30, 0.86, ridged(p * 1.9 + 4.0));',
        '  float fine  = gfbm(p * 5.5) * 0.5 + 0.5;',
        '  return (ridge - 0.5) * 1.85 * mix(0.35, 1.0, plate) - crack * 0.42 + fine * 0.20;',
        '}',
        /* bump-map an unparametrised surface from screen-space derivatives */
        'vec3 bumped(vec3 N, vec3 p, float h, float k){',
        '  vec3 dpx = dFdx(p), dpy = dFdy(p);',
        '  float dhx = dFdx(h) * k, dhy = dFdy(h) * k;',
        '  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);',
        '  float det = dot(dpx, r1);',
        '  vec3 grad = sign(det) * (dhx * r1 + dhy * r2);',
        '  return normalize(abs(det) * N - grad);',
        '}',

        'void main(){',
        '  if (unscanned(vW, 520.0)) discard;',
        '  vec2 uv = vInf.xy;',
        '  float cap = vInf.z;',
        '  float m = smoothstep(0.05, 0.42, cap);',
        '  vec3 N = normalize(vN);',

        '  float h = barkHeight(uv);',
        '  N = bumped(N, vW, h, mix(0.26, 0.06, m));',

        '  vec2 q = barkDomain(uv);',
        '  float grain  = gfbm(q * 1.25) * 0.5 + 0.5;',
        '  float mottle = gfbm(q * 0.28 + 21.0) * 0.5 + 0.5;',
        '  float crack  = smoothstep(0.30, 0.86, ridged(q * 1.9 + 4.0));',

        /* Old rain-forest wood: silvered grey where the light rakes it,
           near-black in the splits, with a slow drift into damp umber.
           水下泡透的沉木以赭褐为主，银灰只留在棱线上 —— 给 umber 垫个底。 */
        '  vec3 silver = mix(vec3(0.020, 0.019, 0.018), vec3(0.290, 0.283, 0.264), grain);',
        '  vec3 umber  = mix(vec3(0.024, 0.019, 0.016), vec3(0.190, 0.142, 0.102), grain);',
        '  vec3 wood   = mix(silver, umber, 0.30 + mottle * 0.62);',
        '  wood *= 1.0 - 0.70 * crack;',

        /* the cushion: two greens, mottled, darkest where it packs deepest */
        '  float mo = gfbm(vec2(vW.x * 2.6, vW.z * 2.6 + vW.y * 1.9)) * 0.5 + 0.5;',
        '  vec3 moss = mix(vec3(0.0204, 0.0311, 0.0050), vec3(0.0914, 0.1392, 0.0227), mo);',
        '  moss *= 0.80 + 0.42 * cap;',

        '  vec3 col = mix(wood, moss, m);',
        /* a pale lichen crust where the wood shows and faces up */
        '  float lich = smoothstep(0.56, 0.84, gfbm(q * 0.62 + 31.0) * 0.5 + 0.5);',
        '  lich *= (1.0 - m) * smoothstep(-0.10, 0.70, N.y) * smoothstep(0.15, 0.50, h);',
        '  col = mix(col, vec3(0.162, 0.176, 0.132), lich * 0.78);',

        /* Contact shadow along the moss line. The cushion overhangs the bark
           it sits on, and without this the two materials meet on a clean
           edge that reads as a paint mask rather than as one thing growing
           on another. */
        '  float contact = smoothstep(0.0, 0.16, cap) * (1.0 - smoothstep(0.16, 0.60, cap));',
        '  col *= 1.0 - 0.48 * contact;',
        '  float ao = mix(0.30, 1.02, smoothstep(-0.40, 0.62, h)) * mix(1.0, 0.86, m);',
        '  vec3 lit = litSurface(N, col, ao);',
        '  lit += causticAt(vW, N);',

        '  vec3 V = normalize(cameraPosition - vW);',
        '  lit += col * uAmbCol * pow(1.0 - max(dot(N, V), 0.0), 4.0) * 0.85;',
        '  float spec = pow(max(dot(reflect(-uKeyDir, N), V), 0.0), 20.0);',
        '  lit += uKeyCol * spec * 0.045 * (1.0 - m) * ao;',

        '  float a = uAlpha * maskAt(vL, uBoxH);',
        '  if (a < 0.004) discard;',
        '  gl_FragColor = vec4(aerial(lit, vH), a);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}'
      ].join('\n'),
      transparent: cfg.transparent === true,
      depthWrite: cfg.depthWrite !== false,
      side: THREE.DoubleSide
    });
  }

  /* ---- the fur ---- */
  function grassMaterial(cfg) {
    return new THREE.ShaderMaterial({
      uniforms: cfg.uniforms,
      side: THREE.DoubleSide,
      transparent: cfg.transparent === true,
      depthWrite: cfg.depthWrite !== false,
      vertexShader: WIND_GLSL + [
        'attribute vec3 offset;',
        'attribute vec3 nrm;',
        'attribute vec4 rnd;',
        'attribute float aux;',
        'uniform vec3 uMouse;',
        'uniform float uMouseR;',
        'uniform float uBoxH;',
        'varying float vT; varying float vShade; varying float vDark;',
        'varying float vTone; varying float vH; varying vec3 vN; varying vec3 vW; varying vec3 vL;',

        'void main(){',
        '  float t = uv.y; vT = t;',
        '  float len = rnd.y;',

        /* a local basis around the surface normal, rolled by the blade's yaw */
        '  vec3 ref = abs(nrm.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);',
        '  vec3 T0 = normalize(cross(nrm, ref));',
        '  vec3 B0 = cross(nrm, T0);',
        '  float ca = cos(rnd.x), sa = sin(rnd.x);',
        '  vec3 widthDir = T0 * ca + B0 * sa;',
        '  vec3 leanDir  = T0 * -sa + B0 * ca;',

        '  float bend = t * t;',
        '  float gust = (sin(uTime * 1.75 + offset.x * 1.6 + rnd.x) * 0.12',
        '             +  sin(uTime * 0.85 + offset.x * 0.55) * 0.07) * uWind;',

        '  vec3 world = offset + windOffset(offset)',
        '             + nrm * (t * len)',
        '             + widthDir * (position.x * len * 0.62)',
        '             + leanDir * (rnd.z * 0.42 * len) * bend',
        '             + (T0 * gust + B0 * gust * 0.6) * bend * len * 1.6;',

        /* the cursor parts the fur: push tangentially, press down along n */
        '  vec3 toB = offset - uMouse;',
        '  float infl = smoothstep(uMouseR, 0.0, length(toB * vec3(1.0, 1.0, 0.30)));',
        '  infl *= infl;',
        '  vec3 push = toB - nrm * dot(toB, nrm);',
        '  float pl = length(push);',
        '  push = pl > 0.0001 ? push / pl : T0;',
        /* Scaled by the blade's own length, not by a constant: a fixed push
           is several times the height of a moss blade and combs the pile
           into streaks instead of parting it. */
        '  world += push * infl * bend * len * 2.2;',
        '  world -= nrm * infl * bend * len * 1.0;',
        '  vDark = infl;',

        '  vShade = (0.66 + 0.34 * rnd.w) * (0.82 + 0.18 * sin(rnd.x * 2.0));',
        '  vShade *= 0.46 + 0.54 * clamp(nrm.y * 0.5 + 0.62, 0.0, 1.0);',
        '  vTone = smoothstep(0.16, 0.86, aux);',
        '  vN = normalize(mix(nrm, normalize(leanDir * rnd.z + nrm), 0.35));',
        '  vL = world;',
        '  vH = clamp(world.y / uBoxH + 0.5, 0.0, 1.0);',
        '  vec4 wp = modelMatrix * vec4(world, 1.0);',
        '  vW = wp.xyz;',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: LIGHT_GLSL + [
        'precision highp float;',
        'uniform float uAlpha; uniform float uBoxH;',
        'varying float vT; varying float vShade; varying float vDark;',
        'varying float vTone; varying float vH; varying vec3 vN; varying vec3 vW; varying vec3 vL;',
        'void main(){',
        '  if (unscanned(vW, 520.0)) discard;',
        /* Linear-space colours; the output pass handles the sRGB transfer.
           Channel ratios are solved backwards from the reference screen: its
           moss sits at hue 77°, saturation 56%, value 23%, which is a good
           deal more yellow and a good deal deeper than the green a shader
           reaches for on its own. */
        '  vec3 deep = vec3(0.0126, 0.0192, 0.0031);',
        '  vec3 mid  = vec3(0.0488, 0.0744, 0.0121);',
        '  vec3 tip  = vec3(0.1222, 0.1860, 0.0304);',
        '  vec3 tipHi = vec3(0.2600, 0.3900, 0.0640);',
        '  vec3 col = mix(deep, mid, smoothstep(0.0, 0.62, vT));',
        '  col = mix(col, tip, smoothstep(0.38, 1.0, vT) * (0.35 + 0.65 * vTone));',
        /* slow drifts of colour so the pile never reads as flat velvet */
        '  col *= 0.62 + 0.72 * vTone;',
        '  col *= vShade;',
        '  col *= 1.0 - vDark * 0.55;',
        '  vec3 N = normalize(vN);',
        /* self-shadowing inside the pile: the deeper down a blade you look,
           the less sky reaches it. Without this the fur reads as astroturf
           however good the colours are. */
        '  vec3 lit = litSurface(N, col, mix(0.40, 1.10, smoothstep(0.0, 0.88, vT)) * (0.70 + 0.52 * vTone));',
        '  lit += causticAt(vW, N);',
        /* The sunlit crown is added AFTER the pile shading. Fold it into the
           albedo instead and it comes back out at the same value as
           everything else — which is exactly the flat 22-to-37 range the
           render was stuck at. Only the last quarter of a blade is in the
           open, and it is the whole top decile of the reference's histogram. */
        '  lit += tipHi * smoothstep(0.68, 1.0, vT) * vTone',
        '       * (0.30 + 0.70 * max(dot(N, uKeyDir), 0.0)) * 0.95;',
        /* low sun burning through the blade */
        '  vec3 V = normalize(cameraPosition - vW);',
        '  lit += col * uKeyCol * pow(max(dot(V, -uKeyDir), 0.0), 2.2) * 0.55 * vT;',
        '  float a = uAlpha * maskAt(vL, uBoxH);',
        '  if (a < 0.004) discard;',
        '  gl_FragColor = vec4(aerial(lit, vH), a);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}'
      ].join('\n')
    });
  }

  /* ---- ferns: the reference plants them at the ends and in the crooks ---- */
  function fernGeometry() {
    var pos = [], uv = [], idx = [];
    var PAIRS = 13, SEG = 3;
    function rachis(s, out) { out.set(0, s * (1.06 - 0.44 * s * s), 0.36 * s * s); return out; }
    var a = new THREE.Vector3(), b = new THREE.Vector3();

    for (var i = 1; i <= PAIRS; i++) {
      var s = i / (PAIRS + 0.6);
      rachis(s, a);
      var pl = 0.36 * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.62)), 0.75) * (1 - 0.18 * s);
      for (var side = -1; side <= 1; side += 2) {
        var base = pos.length / 3;
        for (var k = 0; k <= SEG; k++) {
          var f = k / SEG;
          /* pinnae sweep forward and droop as they run out */
          var w = 0.088 * pl * Math.pow(Math.sin(Math.PI * Math.min(f * 1.25, 1)), 0.7) * (1 - 0.35 * f);
          rachis(s + f * pl * 0.34, b);
          var x = side * f * pl;
          var y = b.y - 0.22 * pl * f * f;
          var z = b.z + 0.06 * pl * f;
          pos.push(x, y - w, z, x, y + w, z);
          uv.push(f, 0, f, 1);
        }
        for (var k2 = 0; k2 < SEG; k2++) {
          var q = base + k2 * 2;
          idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
        }
      }
    }
    /* the stipe */
    var st = pos.length / 3;
    for (var j = 0; j <= 8; j++) {
      var s2 = j / 8;
      rachis(s2, a);
      pos.push(-0.011 * (1 - 0.6 * s2), a.y, a.z, 0.011 * (1 - 0.6 * s2), a.y, a.z);
      uv.push(0.5, 0, 0.5, 1);
    }
    for (var j2 = 0; j2 < 8; j2++) {
      var q2 = st + j2 * 2;
      idx.push(q2, q2 + 1, q2 + 2, q2 + 1, q2 + 3, q2 + 2);
    }

    var g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    var tmp = new THREE.BufferGeometry();
    tmp.setAttribute('position', g.getAttribute('position'));
    tmp.setIndex(idx); tmp.computeVertexNormals();
    g.setAttribute('normal', tmp.getAttribute('normal'));
    return g;
  }

  function fernMaterial(cfg) {
    return new THREE.ShaderMaterial({
      uniforms: cfg.uniforms,
      side: THREE.DoubleSide,
      vertexShader: WIND_GLSL + [
        'attribute vec3 iPos;',
        'attribute vec4 iQuat;',
        'attribute vec2 iRnd;',
        'uniform float uBoxH;',
        'varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying float vH; varying float vTint; varying vec3 vL;',
        'vec3 qrot(vec4 q, vec3 v){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }',
        'void main(){',
        '  vUv = uv; vTint = iRnd.y;',
        '  vec3 local = qrot(iQuat, position * iRnd.x);',
        '  vN = normalize(qrot(iQuat, normal));',
        /* the frond bows from its stipe, so the sway has to climb with the
           vertex\'s own height up the rachis, not act on the whole instance */
        '  float sway = sin(uTime * 1.15 + iRnd.y * 6.28) * 0.055 * uWind;',
        '  local += vec3(sway, 0.0, sway * 0.45) * clamp(position.y, 0.0, 1.2) * iRnd.x;',
        '  vec3 p = iPos + windOffset(iPos) + local;',
        '  vL = p;',
        '  vH = clamp(p.y / uBoxH + 0.5, 0.0, 1.0);',
        '  vec4 wp = modelMatrix * vec4(p, 1.0);',
        '  vW = wp.xyz;',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: LIGHT_GLSL + [
        'precision highp float;',
        'uniform float uAlpha; uniform float uBoxH;',
        'varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying float vH; varying float vTint; varying vec3 vL;',
        'void main(){',
        '  if (unscanned(vW, 520.0)) discard;',
        '  vec3 N = normalize(vN);',
        '  if (!gl_FrontFacing) N = -N;',
        '  vec3 V = normalize(cameraPosition - vW);',
        '  vec3 base = mix(vec3(0.0270, 0.0450, 0.0099), vec3(0.0690, 0.1150, 0.0253), vTint);',
        '  base *= 0.80 + 0.30 * smoothstep(0.0, 0.8, vUv.x);',
        '  vec3 lit = litSurface(N, base, 0.9);',
        '  lit += causticAt(vW, N);',
        /* fronds are thin — light comes through them */
        '  lit += base * uKeyCol * pow(max(dot(V, -uKeyDir), 0.0), 2.0) * 1.05;',
        '  float a = uAlpha * maskAt(vL, uBoxH);',
        '  if (a < 0.004) discard;',
        '  gl_FragColor = vec4(aerial(lit, vH), a);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}'
      ].join('\n')
    });
  }


  /* ── 黑木蕨（Bolbitis heudelotii）─────────────────────────────────
     草缸里最常见的附生蕨。和普通蕨类的区别按实物资料建：
       · 叶形：羽状全裂 —— 羽片自身带深裂齿，轮廓是锯出来的，不是整齐的小羽片；
       · 叶质：薄、半透明，叶面不平整（起伏），色深绿近黑，新叶透黄绿；
       · 生境：根茎附着在沉木/岩石上（埋底床会烂根），喜水流、随流摆。 */
  function bolbitisGeometry() {
    var pos = [], uv = [], idx = [];
    var PAIRS = 10, SEG = 8;
    /* 主轴比蕨类挺拔，梢部才拱下来 */
    function rachis(s, out) { out.set(0, s * (1.30 - 0.34 * s * s), 0.30 * s * s); return out; }
    var a = new THREE.Vector3(), b = new THREE.Vector3();

    for (var i = 1; i <= PAIRS; i++) {
      var s = i / (PAIRS + 0.5);
      rachis(s, a);
      var pl = 0.46 * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.70)), 0.8) * (1 - 0.28 * s);
      for (var side = -1; side <= 1; side += 2) {
        var base = pos.length / 3;
        for (var k = 0; k <= SEG; k++) {
          var f = k / SEG;
          /* 宽度 = 纺锤轮廓 × 深裂齿：|sin| 在羽片上切出一排圆裂片 */
          var lobe = 0.52 + 0.48 * Math.abs(Math.sin(f * Math.PI * 3.4 + side * 0.4 + i * 0.9));
          var w = 0.062 * pl * Math.pow(Math.sin(Math.PI * Math.min(f * 1.15, 1)), 0.55) * (1 - 0.30 * f) * lobe;
          rachis(s + f * pl * 0.22, b);
          var x = side * f * pl;
          /* 叶面不平整：沿羽片一条起伏，相邻羽片相位错开 */
          var y = b.y + 0.10 * pl * f - 0.30 * pl * f * f + 0.035 * pl * Math.sin(f * 9.0 + i * 1.7);
          var z = b.z + 0.05 * pl * f + 0.03 * pl * Math.sin(f * 7.0 - i);
          pos.push(x, y - w, z, x, y + w, z);
          uv.push(f, 0, f, 1);
        }
        for (var k2 = 0; k2 < SEG; k2++) {
          var q = base + k2 * 2;
          idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
        }
      }
    }
    var st = pos.length / 3;
    for (var j = 0; j <= 8; j++) {
      var s2 = j / 8;
      rachis(s2, a);
      pos.push(-0.010 * (1 - 0.6 * s2), a.y, a.z, 0.010 * (1 - 0.6 * s2), a.y, a.z);
      uv.push(0.5, 0, 0.5, 1);
    }
    for (var j2 = 0; j2 < 8; j2++) {
      var q2 = st + j2 * 2;
      idx.push(q2, q2 + 1, q2 + 2, q2 + 1, q2 + 3, q2 + 2);
    }

    var g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    var tmp = new THREE.BufferGeometry();
    tmp.setAttribute('position', g.getAttribute('position'));
    tmp.setIndex(idx);
    tmp.computeVertexNormals();
    g.setAttribute('normal', tmp.getAttribute('normal'));
    return g;
  }

  function bolbitisMaterial(uni) {
    return new THREE.ShaderMaterial({
      uniforms: uni,
      side: THREE.DoubleSide,
      vertexShader: WIND_GLSL + [
        'attribute vec3 iPos;',
        'attribute vec4 iQuat;',
        'attribute vec2 iRnd;',
        'uniform float uBoxH;',
        'varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying float vH; varying float vTint; varying vec3 vL;',
        'vec3 qrot(vec4 q, vec3 v){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }',
        'void main(){',
        '  vUv = uv; vTint = iRnd.y;',
        '  vec3 local = qrot(iQuat, position * iRnd.x);',
        '  vN = normalize(qrot(iQuat, normal));',
        /* 叶薄且喜流，摆幅比普通蕨大一档 */
        '  float sway = sin(uTime * 1.05 + iRnd.y * 6.28) * 0.075 * uWind;',
        '  local += vec3(sway, 0.0, sway * 0.45) * clamp(position.y, 0.0, 1.3) * iRnd.x;',
        '  vec3 p = iPos + windOffset(iPos) + local;',
        '  vL = p;',
        '  vH = clamp(p.y / uBoxH + 0.5, 0.0, 1.0);',
        '  vec4 wp = modelMatrix * vec4(p, 1.0);',
        '  vW = wp.xyz;',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: LIGHT_GLSL + [
        'precision highp float;',
        'uniform float uAlpha; uniform float uBoxH;',
        'varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying float vH; varying float vTint; varying vec3 vL;',
        'void main(){',
        '  if (unscanned(vW, 520.0)) discard;',
        '  vec3 N = normalize(vN);',
        '  if (!gl_FrontFacing) N = -N;',
        '  vec3 V = normalize(cameraPosition - vW);',
        /* 深绿近黑的底色；vTint 高的那几株是新叶 —— 透亮的黄绿 */
        '  vec3 base = mix(vec3(0.0085, 0.0170, 0.0048), vec3(0.0320, 0.0560, 0.0125), vTint);',
        '  base = mix(base, vec3(0.0720, 0.1050, 0.0200), smoothstep(0.75, 1.0, vTint) * 0.85);',
        '  base *= 0.78 + 0.32 * smoothstep(0.0, 0.8, vUv.x);',
        '  vec3 lit = litSurface(N, base, 0.85);',
        '  lit += causticAt(vW, N);',
        /* 半透明是黑木蕨最认得出的质感 —— 逆光透射比普通蕨强一半 */
        '  lit += base * uKeyCol * pow(max(dot(V, -uKeyDir), 0.0), 2.0) * 1.55;',
        '  float a = uAlpha * maskAt(vL, uBoxH);',
        '  if (a < 0.004) discard;',
        '  gl_FragColor = vec4(aerial(lit, vH), a);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}'
      ].join('\n')
    });
  }

  /* ── 阔叶水草：水榕 / 椒草 / 温蒂 ──────────────────────────────────
     原作只有一种蕨。草缸里最常见的是这三类阔叶草，形态差别很清楚：

       水榕  革质宽卵叶，叶少而硬，绑在沉木上不太动
       椒草  披针形长叶，叶缘起皱，丛生，随水流摆
       温蒂  椒草的一种，叶红褐、更细长

     一丛是若干片叶，每片叶是沿中脉展开的带状面。叶宽由一条幂正弦给出：
     指数低是宽卵形（水榕），指数高就收成披针形（椒草）。叶缘那层皱
     是中脉两侧反向的一条正弦 —— 这是椒草最好认的特征。
     叶片方位按黄金角排开，免得几片叶叠在一条线上。 */
  var PLANT_SPECIES = {
    anubias: {
      leaves: 7, width: 0.19, ea: 0.68, eb: 0.48, lean: [0.55, 0.55], droop: 0.22,
      waveFreq: 0, waveAmp: 0, stiff: 0.25,
      colA: [0.0180, 0.0400, 0.0130], colB: [0.0520, 0.1020, 0.0300]
    },
    crypt: {
      leaves: 9, width: 0.105, ea: 0.86, eb: 0.82, lean: [0.30, 0.95], droop: 0.42,
      waveFreq: 9.5, waveAmp: 0.020, stiff: 1.0,
      colA: [0.0210, 0.0470, 0.0150], colB: [0.0760, 0.1280, 0.0360]
    },
    wendtii: {
      leaves: 9, width: 0.095, ea: 0.90, eb: 0.86, lean: [0.26, 1.00], droop: 0.50,
      waveFreq: 11.0, waveAmp: 0.024, stiff: 1.05,
      colA: [0.0420, 0.0230, 0.0120], colB: [0.1180, 0.0620, 0.0270]
    }
  };

  function leafClusterGeometry(sp) {
    var pos = [], uv = [], idx = [];
    var SEG = 10;
    var GOLD = Math.PI * (3 - Math.sqrt(5));
    for (var i = 0; i < sp.leaves; i++) {
      var az = i * GOLD;
      var f = i / Math.max(sp.leaves - 1, 1);
      var lean = sp.lean[0] + f * sp.lean[1];
      /* 长度按固定序列错开：几何是所有实例共享的，不能在这儿用随机数，
         否则每丛都一样反而看不出来 —— 用一个非整除的步进制造参差 */
      var len = 0.70 + 0.30 * (((i * 3) % 5) / 4);
      var ca = Math.cos(az), sa = Math.sin(az);
      var tx = -sa, tz = ca;
      var base = pos.length / 3;
      for (var k = 0; k <= SEG; k++) {
        var u = k / SEG;
        var out = Math.sin(lean) * u;
        var up  = Math.cos(lean) * u - sp.droop * u * u;
        var mx = ca * out * len, my = up * len, mz = sa * out * len;
        var w = sp.width * len * Math.pow(Math.sin(Math.PI * Math.pow(u, sp.ea)), sp.eb);
        var ripple = sp.waveAmp * len * Math.sin(u * sp.waveFreq);
        pos.push(mx - tx * w, my + ripple, mz - tz * w,
                 mx + tx * w, my - ripple, mz + tz * w);
        uv.push(u, 0, u, 1);
      }
      for (var k2 = 0; k2 < SEG; k2++) {
        var q = base + k2 * 2;
        idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
      }
    }

    var g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    var tmp = new THREE.BufferGeometry();
    tmp.setAttribute('position', g.getAttribute('position'));
    tmp.setIndex(idx); tmp.computeVertexNormals();
    g.setAttribute('normal', tmp.getAttribute('normal'));
    return g;
  }

  /* 叶片材质。结构照搬 fernMaterial，区别是颜色由品种给（温蒂要红褐），
     以及多一个硬度：水榕绑在木头上几乎不动，椒草整丛随水流摆。 */
  function leafMaterial(uni, sp) {
    var u = {};
    for (var k in uni) if (uni.hasOwnProperty(k)) u[k] = uni[k];
    u.uLeafA = { value: new THREE.Color().fromArray(sp.colA) };
    u.uLeafB = { value: new THREE.Color().fromArray(sp.colB) };
    u.uStiff = { value: sp.stiff };
    return new THREE.ShaderMaterial({
      uniforms: u,
      side: THREE.DoubleSide,
      vertexShader: WIND_GLSL + [
        'attribute vec3 iPos;',
        'attribute vec4 iQuat;',
        'attribute vec2 iRnd;',
        'uniform float uBoxH, uStiff;',
        'varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying float vH; varying float vTint; varying vec3 vL;',
        'vec3 qrot(vec4 q, vec3 v){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }',
        'void main(){',
        '  vUv = uv; vTint = iRnd.y;',
        '  vec3 local = qrot(iQuat, position * iRnd.x);',
        '  vN = normalize(qrot(iQuat, normal));',
        /* 摆动随顶点在叶片上的高度累积：根不动、叶尖摆得最开 */
        '  float sway = sin(uTime * 0.85 + iRnd.y * 6.28) * 0.075 * uWind * uStiff;',
        '  float sway2 = sin(uTime * 0.53 + iRnd.y * 3.14) * 0.045 * uWind * uStiff;',
        '  local += vec3(sway, 0.0, sway2) * clamp(position.y, 0.0, 1.4) * iRnd.x;',
        '  vec3 p = iPos + windOffset(iPos) + local;',
        '  vL = p;',
        '  vH = clamp(p.y / uBoxH + 0.5, 0.0, 1.0);',
        '  vec4 wp = modelMatrix * vec4(p, 1.0);',
        '  vW = wp.xyz;',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: LIGHT_GLSL + [
        'precision highp float;',
        'uniform float uAlpha; uniform float uBoxH;',
        'uniform vec3 uLeafA, uLeafB;',
        'varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying float vH; varying float vTint; varying vec3 vL;',
        'void main(){',
        '  if (unscanned(vW, 520.0)) discard;',
        '  vec3 N = normalize(vN);',
        '  if (!gl_FrontFacing) N = -N;',
        '  vec3 V = normalize(cameraPosition - vW);',
        '  vec3 base = mix(uLeafA, uLeafB, vTint);',
        /* 叶基压深、叶尖提亮，再压一条中脉 */
        '  base *= 0.72 + 0.42 * smoothstep(0.0, 0.85, vUv.x);',
        '  float rib = 1.0 - 0.30 * exp(-pow((vUv.y - 0.5) / 0.13, 2.0));',
        '  base *= rib;',
        '  vec3 lit = litSurface(N, base, 0.9);',
        '  lit += causticAt(vW, N);',
        /* 叶片薄，背光时透光 */
        '  lit += base * uKeyCol * pow(max(dot(V, -uKeyDir), 0.0), 2.0) * 1.15;',
        '  float a = uAlpha * maskAt(vL, uBoxH);',
        '  if (a < 0.004) discard;',
        '  gl_FragColor = vec4(aerial(lit, vH), a);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}'
      ].join('\n')
    });
  }

  /* ---- the survey mesh ----
          Ring-and-spar lines lifted straight off the shell grid: every Nth
          cross-section, plus a handful of lines running the length of each
          limb. Drawn with depthTest off so the whole cage shows through
          itself, which is what makes it read as a scan of the branch rather
          than as an outline drawn on it. Disposed once the pulse is past. */
  var wireMeshes = [];

  function buildWire(L, out) {
    if (!L.grid) return;
    var S = L.S, R = L.R, g = L.grid, i, j, a, b;
    var ringEvery = Math.max(2, Math.round(S / 52));
    var longEvery = Math.max(2, Math.round(R / 9));
    for (i = 0; i <= S; i += ringEvery) {
      for (j = 0; j < R; j++) {
        a = (i * (R + 1) + j) * 3; b = a + 3;
        out.push(g[a], g[a + 1], g[a + 2], g[b], g[b + 1], g[b + 2]);
      }
    }
    for (j = 0; j < R; j += longEvery) {
      for (i = 0; i < S; i++) {
        a = (i * (R + 1) + j) * 3; b = ((i + 1) * (R + 1) + j) * 3;
        out.push(g[a], g[a + 1], g[a + 2], g[b], g[b + 1], g[b + 2]);
      }
    }
  }

  function wireMaterial() {
    return new THREE.ShaderMaterial({
      uniforms: { uScanO: uScanO, uScanR: uScanR, uWire: uWire, uTime: uTime },
      transparent: true, depthWrite: false, depthTest: false,
      blending: THREE.AdditiveBlending,
      vertexShader: [
        'varying vec3 vW;',
        'void main(){',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vW = wp.xyz;',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'precision highp float;',
        'uniform vec3 uScanO;',
        'uniform float uScanR, uWire, uTime;',
        'varying vec3 vW;',
        'void main(){',
        '  float d = distance(vW, uScanO);',
        /* a bright ring exactly on the wavefront, over a dim cage that
           lingers behind it and then fades out with uWire */
        '  float rim   = exp(-pow((d - uScanR) / 135.0, 2.0));',
        '  float trail = smoothstep(uScanR, uScanR - 950.0, d);',
        '  float a = (rim * 1.60 + trail * 0.34) * uWire;',
        '  if (a < 0.004) discard;',
        /* survey ticks running out along the beam */
        '  a *= 0.66 + 0.34 * sin(d * 0.045 - uTime * 7.0);',
        '  vec3 col = mix(vec3(0.30, 0.72, 0.46), vec3(0.86, 1.00, 0.90), rim);',
        '  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));',
        '}'
      ].join('\n')
    });
  }

  /* ---- the tiny white flowers scattered through the moss ---- */
  var flowerTex = null;
  function makeFlowerTexture() {
    if (flowerTex) return flowerTex;
    /* A spray, not a bloom. One five-petal flower at this size renders as a
       little asterisk; the reference's whites are clusters of florets, so
       the texture carries the whole cluster and each instance is one spray. */
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var g = c.getContext('2d');
    var FLORETS = [
      [32, 22, 7.4], [22, 33, 6.0], [42, 33, 6.2], [27, 44, 5.0],
      [39, 45, 5.4], [32, 33, 4.4], [46, 22, 4.2], [18, 22, 4.0]
    ];
    for (var f = 0; f < FLORETS.length; f++) {
      var cx = FLORETS[f][0], cy = FLORETS[f][1], r = FLORETS[f][2];
      g.save(); g.translate(cx, cy); g.rotate(f * 1.31);
      for (var p = 0; p < 5; p++) {
        g.save(); g.rotate((p / 5) * TAU);
        g.fillStyle = 'rgba(255,255,251,' + (0.72 + 0.28 * (r / 7.4)) + ')';
        g.beginPath(); g.ellipse(0, -r * 0.55, r * 0.34, r * 0.55, 0, 0, TAU); g.fill();
        g.restore();
      }
      g.fillStyle = '#f0e7bd';
      g.beginPath(); g.arc(0, 0, r * 0.24, 0, TAU); g.fill();
      g.restore();
    }
    flowerTex = new THREE.CanvasTexture(c);
    flowerTex.colorSpace = THREE.SRGBColorSpace;   /* 原作为 r149 的 .encoding，0.185 改用 colorSpace */
    flowerTex.minFilter = THREE.LinearMipmapLinearFilter;
    flowerTex.generateMipmaps = true;
    return flowerTex;
  }

  function flowerMaterial(cfg) {
    return new THREE.ShaderMaterial({
      uniforms: cfg.uniforms,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: WIND_GLSL + [
        'attribute vec3 iPos;',
        'attribute vec2 iRnd;',
        'uniform float uBoxH;',
        'varying vec2 vUv; varying float vH; varying vec3 vL; varying vec3 vW;',
        'void main(){',
        '  vUv = uv;',
        '  vec3 p = iPos + windOffset(iPos) * 1.6;',
        '  p += vec3(sin(uTime * 1.5 + iRnd.y * 6.28), 0.0, 0.0) * 0.020 * uWind;',
        '  vL = p;',
        '  vH = clamp(p.y / uBoxH + 0.5, 0.0, 1.0);',
        /* Billboard: offset the quad in VIEW space so it always faces the lens.
           The offset has to be converted out of the group\'s local scale first —
           the modelView transform has already been applied to the anchor. */
        '  vW = (modelMatrix * vec4(p, 1.0)).xyz;',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  float ws = length(modelMatrix[0].xyz);',
        '  mv.xy += position.xy * iRnd.x * ws;',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: LIGHT_GLSL + [
        'precision highp float;',
        'uniform sampler2D uMap;',
        'uniform float uAlpha; uniform float uBoxH;',
        'varying vec2 vUv; varying float vH; varying vec3 vL; varying vec3 vW;',
        'void main(){',
        '  if (unscanned(vW, 520.0)) discard;',
        '  vec4 t = texture2D(uMap, vUv);',
        '  if (t.a < 0.14) discard;',
        '  vec3 col = t.rgb * t.rgb * (uKeyCol * 0.62 + uAmbCol * 0.9);',
        '  gl_FragColor = vec4(aerial(col, vH), t.a * uAlpha * maskAt(vL, uBoxH));',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}'
      ].join('\n')
    });
  }

  /* ================================================================== *
   * assembly
   * ================================================================== */
  var uTime  = { value: 0 };
  var uWind  = { value: REDUCED ? 0.0 : 1.0 };
  var uMouseNear = { value: new THREE.Vector3(9999, 9999, 9999) };
  var uMouseFar  = { value: new THREE.Vector3(9999, 9999, 9999) };
  var uMouseMid  = { value: new THREE.Vector3(9999, 9999, 9999) };
  /* 点击惊散：落点与时刻，两层鱼共用（前景鱼离落点远，衰减自然弱）。
     uScareT < 0 表示"从未点过"，着色器里据此跳过。 */
  var uScareP = { value: new THREE.Vector3(0, 0, 0) };
  var uScareT = { value: -100 };
  var fishSchools = [];                      /* 供 bakeScare 回写 aDart */
  /* the survey pulse — shared by every material so one write moves them all */
  var uScanO  = { value: new THREE.Vector3(-900, -260, 240) };
  var uScanR  = { value: 0 };
  var uScanOn = { value: 0 };
  var uWire   = { value: 0 };

  var KEY  = new THREE.Vector3(-0.30, 0.92, 0.28).normalize();
  var FILL = new THREE.Vector3( 0.12, -0.86, 0.50).normalize();

  function lightUniforms(extra) {
    var u = {
      uTime: uTime, uWind: uWind,
      uKeyDir:  { value: KEY.clone() },
      uKeyCol:  { value: new THREE.Color(0.72, 1.15, 1.02) },
      uFillDir: { value: FILL.clone() },
      /* 底砂反弹回来的那潭光：水下是白砂的淡青绿，不再是暖沙色 */
      uFillCol: { value: new THREE.Color(0.30, 0.62, 0.55) },
      uAmbCol:  { value: new THREE.Color(0.030, 0.078, 0.074) },
      /* 原作是空气透视（朝"被照亮的空气"偏，而非朝背景色偏）。水下沿用同一套
         机制，只是散射强得多：水的衰减比空气高一个量级，远处几米就化进水色里。
         这是整套改造里最要紧的一组值 —— 水下观感主要由它决定。 */
      uHazeCol: { value: new THREE.Color(0.070, 0.225, 0.180) },
      /* 焦散关掉：那张游走的光网铺满全部表面时，整幅画面读起来像在水波里
         畸变。着色器里 causticAt 有 <0.001 的早退分支，调回 0.6 左右即可恢复。 */
      uCaustic: { value: 0.0 },
      uHaze:    { value: 0.40 },
      uHazeLift:{ value: 0.28 },
      uFog:     { value: 0.0 },
      uAlpha:   { value: 1.0 },
      uBoxH:    { value: BOXW / ARCH.aspect },
      uMask:    { value: new THREE.Vector4(0, 1, 0, 1) },
      uMaskOn:  { value: 0 },
      uScanO:   uScanO,
      uScanR:   uScanR,
      uScanOn:  uScanOn,
      uMouse:   { value: uMouseNear.value },
      uMouseR:  { value: 1.5 }
    };
    for (var k in extra) if (extra.hasOwnProperty(k)) u[k] = extra[k];
    return u;
  }

  /* the blade: four rungs pinched to a point, instanced a hundred thousand times */
  function bladeGeometry() {
    var SEGS = 3, verts = [], uvs = [], idx = [], i;
    for (i = 0; i <= SEGS; i++) {
      var t = i / SEGS, w = 0.5 * (1 - t * t);
      verts.push(-w, t, 0, w, t, 0);
      uvs.push(0, t, 1, t);
    }
    verts[verts.length - 6] = 0; verts[verts.length - 3] = 0;
    for (i = 0; i < SEGS; i++) {
      var a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, b, c, b, d, c);
    }
    var g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    return g;
  }

  /* one root: bark shell + fur + ferns + flowers, all under a single group */
  function assembleRoot(limbs, opt) {
    var group = new THREE.Group();
    var uni = lightUniforms({
      uBoxH:   { value: BOXW / opt.aspect },
      uHaze:   { value: opt.haze },
      uFog:    { value: opt.fog },
      uHazeCol:{ value: new THREE.Color().fromArray(opt.hazeCol || [0.070, 0.225, 0.180]) },
      uHazeLift:{ value: opt.hazeLift === undefined ? 0.28 : opt.hazeLift },
      uAlpha:  { value: opt.alpha },
      uMask:   { value: new THREE.Vector4(opt.mask ? opt.mask[0] : 0, opt.mask ? opt.mask[1] : 1,
                                          opt.mask ? opt.mask[2] : 0, opt.mask ? opt.mask[3] : 1) },
      uMaskOn: { value: opt.mask ? 1 : 0 },
      uMouse:  { value: opt.mouse.value },
      uMouseR: { value: opt.mouseR }
    });
    var soft = !!opt.mask || opt.alpha < 1;

    /* ---- shell ---- */
    var bag = { pos: [], nor: [], inf: [], idx: [] };
    for (var i = 0; i < limbs.length; i++) tessellate(limbs[i], bag);
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(bag.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(bag.nor, 3));
    geo.setAttribute('inf', new THREE.Float32BufferAttribute(bag.inf, 3));
    geo.setIndex(bag.idx);
    var shell = new THREE.Mesh(geo, barkMaterial({
      uniforms: uni, transparent: soft, depthWrite: true
    }));
    shell.frustumCulled = false;
    shell.renderOrder = opt.order;
    group.add(shell);

    /* ---- fur ---- */
    var fur = { off: [], nrm: [], rnd: [], aux: [] };
    /* 份额按 长度 × furMul 分：杜鹃根的肢体数量多、总长可观，若只按长度分，
       草皮会把细根裹成绿珊瑚 —— furMul 把它们的份额让还给主干。 */
    var total = 0;
    for (i = 0; i < limbs.length; i++) total += limbs[i].len * (limbs[i].furMul || 1);
    for (i = 0; i < limbs.length; i++) {
      plantBlades(limbs[i], Math.round(opt.blades * limbs[i].len * (limbs[i].furMul || 1) / total), fur);
    }
    var bg = bladeGeometry();
    bg.setAttribute('offset', new THREE.InstancedBufferAttribute(new Float32Array(fur.off), 3));
    bg.setAttribute('nrm',    new THREE.InstancedBufferAttribute(new Float32Array(fur.nrm), 3));
    bg.setAttribute('rnd',    new THREE.InstancedBufferAttribute(new Float32Array(fur.rnd), 4));
    bg.setAttribute('aux',    new THREE.InstancedBufferAttribute(new Float32Array(fur.aux), 1));
    bg.instanceCount = fur.off.length / 3;
    var grass = new THREE.Mesh(bg, grassMaterial({
      uniforms: uni, transparent: soft, depthWrite: true
    }));
    grass.frustumCulled = false;
    grass.renderOrder = opt.order + 0.1;
    group.add(grass);

    /* ---- ferns and flowers, seated on the same surface as the fur.
            Main limbs only: a fern on a twig that stands off the root reads
            as a frond hanging in mid-air. ---- */
    var host = limbs.slice(0, opt.mainLimbs || limbs.length);
    /* A frond keeps its outline as it fades, while the cushion behind it
       fades to a smooth gradient — so a fern planted in the ridge's dissolve
       zone reads as one hanging in mid-air. Plant nothing out there. */
    var plantMaxX = opt.mask ? opt.mask[0] + 0.25 : 1e9;
    var fP = [], fQ = [], fR = [], wP = [], wR = [];
    var p = new THREE.Vector3(), n = new THREE.Vector3();
    var q = new THREE.Quaternion(), face = new THREE.Vector3();
    var guard, k;

    for (k = 0, guard = 0; k < opt.ferns && guard < opt.ferns * 60; guard++) {
      var Lf = host[Math.floor(rng() * host.length)];
      var t = rng(), th = rng() * TAU;
      if (limbSurface(Lf, t, th, p, n) < 0.55) continue;
      if (p.x > plantMaxX) continue;
      if (n.y < 0.25) continue;
      face.copy(n).addScaledVector(UP, 0.18)
        .addScaledVector(new THREE.Vector3(rand(-0.62, 0.62), rand(-0.20, 0.05), rand(0.15, 0.75)), 1).normalize();
      q.setFromUnitVectors(UP, face);
      q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, rng() * TAU));
      fP.push(p.x, p.y, p.z);
      fQ.push(q.x, q.y, q.z, q.w);
      fR.push(rand(opt.fernSize[0], opt.fernSize[1]), rng());
      k++;
    }

    for (k = 0, guard = 0; k < opt.flowers && guard < opt.flowers * 60; guard++) {
      var Lw = host[Math.floor(rng() * host.length)];
      /* clumps, not a sprinkle: pick a seed then jitter around it */
      var t0 = rng(), th0 = rng() * TAU;
      for (var c2 = 0; c2 < 9 && k < opt.flowers; c2++) {
        var tt = clamp01(t0 + rand(-0.008, 0.008));
        var tth = th0 + rand(-0.24, 0.24);
        if (limbSurface(Lw, tt, tth, p, n) < 0.45 || p.x > plantMaxX) continue;
        p.addScaledVector(n, rand(0.02, 0.16));
        wP.push(p.x, p.y, p.z);
        wR.push(rand(opt.flowerSize[0], opt.flowerSize[1]), rng());
        k++;
      }
    }

    if (fP.length) {
      var fg = fernGeometry();
      fg.setAttribute('iPos',  new THREE.InstancedBufferAttribute(new Float32Array(fP), 3));
      fg.setAttribute('iQuat', new THREE.InstancedBufferAttribute(new Float32Array(fQ), 4));
      fg.setAttribute('iRnd',  new THREE.InstancedBufferAttribute(new Float32Array(fR), 2));
      fg.instanceCount = fP.length / 3;
      var fern = new THREE.Mesh(fg, fernMaterial({ uniforms: uni }));
      fern.frustumCulled = false;
      fern.renderOrder = opt.order + 0.2;
      group.add(fern);
      var fspots = group.userData.plantSpots || (group.userData.plantSpots = []);
      for (var fsi = 0; fsi < fg.instanceCount; fsi++) {
        fspots.push(fP[fsi * 3], fP[fsi * 3 + 1], fP[fsi * 3 + 2], fR[fsi * 2]);
      }
    }

    /* ---- 黑木蕨：附生在裸木上。选址和其他草正好相反 —— 专挑苔藓稀
            （cap 低）的侧面裸木下手，深绿的蕨叶贴着褐色木身才读得出
            "绑上去的"。姿态顺表面法线、略朝上抬。 ---- */
    if (opt.bolbitis && opt.bolbitis.count) {
      var bP = [], bQ = [], bR = [];
      for (k = 0, guard = 0; k < opt.bolbitis.count && guard < opt.bolbitis.count * 90; guard++) {
        var Lb = host[Math.floor(rng() * host.length)];
        var capB = limbSurface(Lb, rng(), rng() * TAU, p, n);
        if (capB > 0.30) continue;
        if (n.y < -0.25 || n.y > 0.60) continue;
        if (p.x > plantMaxX) continue;
        face.copy(n).lerp(UP, 0.42).normalize();
        q.setFromUnitVectors(UP, face);
        q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, rng() * TAU));
        bP.push(p.x, p.y, p.z);
        bQ.push(q.x, q.y, q.z, q.w);
        bR.push(rand(opt.bolbitis.size[0], opt.bolbitis.size[1]), rng());
        k++;
      }
      if (bP.length) {
        var bg2 = bolbitisGeometry();
        bg2.setAttribute('iPos',  new THREE.InstancedBufferAttribute(new Float32Array(bP), 3));
        bg2.setAttribute('iQuat', new THREE.InstancedBufferAttribute(new Float32Array(bQ), 4));
        bg2.setAttribute('iRnd',  new THREE.InstancedBufferAttribute(new Float32Array(bR), 2));
        bg2.instanceCount = bP.length / 3;
        var bol = new THREE.Mesh(bg2, bolbitisMaterial(uni));
        bol.frustumCulled = false;
        bol.renderOrder = opt.order + 0.22;
        group.add(bol);
        var bspots = group.userData.plantSpots || (group.userData.plantSpots = []);
        for (var bsi = 0; bsi < bg2.instanceCount; bsi++) {
          bspots.push(bP[bsi * 3], bP[bsi * 3 + 1], bP[bsi * 3 + 2], bR[bsi * 2]);
        }
      }
    }

    /* 阔叶水草：和蕨类同一套表面采样，区别在选址 ——
       水榕绑在沉木侧面（法线偏斜也行），椒草类要立在朝上的面上才像种在底床里。 */
    var plants = opt.plants || [];
    for (var pi = 0; pi < plants.length; pi++) {
      var pk = plants[pi], psp = PLANT_SPECIES[pk.kind];
      if (!psp) continue;
      var gP = [], gQ = [], gR = [];
      var upright = pk.upright === undefined ? 0.55 : pk.upright;
      for (k = 0, guard = 0; k < pk.count && guard < pk.count * 80; guard++) {
        var Lp = host[Math.floor(rng() * host.length)];
        var tp = rng(), thp = rng() * TAU;
        if (limbSurface(Lp, tp, thp, p, n) < 0.5) continue;
        if (p.x > plantMaxX) continue;
        if (n.y < upright) continue;
        /* 朝向在表面法线和竖直之间取一个折中：水草是朝着光长的，
           完全贴着法线会让侧面的草横着伸出去 */
        face.copy(n).lerp(UP, pk.toLight === undefined ? 0.45 : pk.toLight).normalize();
        q.setFromUnitVectors(UP, face);
        q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, rng() * TAU));
        gP.push(p.x, p.y, p.z);
        gQ.push(q.x, q.y, q.z, q.w);
        gR.push(rand(pk.size[0], pk.size[1]), rng());
        k++;
      }
      if (gP.length) {
        var gg = leafClusterGeometry(psp);
        gg.setAttribute('iPos',  new THREE.InstancedBufferAttribute(new Float32Array(gP), 3));
        gg.setAttribute('iQuat', new THREE.InstancedBufferAttribute(new Float32Array(gQ), 4));
        gg.setAttribute('iRnd',  new THREE.InstancedBufferAttribute(new Float32Array(gR), 2));
        gg.instanceCount = gP.length / 3;
        var pm = new THREE.Mesh(gg, leafMaterial(uni, psp));
        pm.frustumCulled = false;
        pm.renderOrder = opt.order + 0.25;
        group.add(pm);
        /* 记下每株的落点和大小（扁平的 x,y,z,size 四元组），
           气泡的锚点要抬到叶丛顶上 —— 光合作用的氧泡是从叶面冒的 */
        var spots = group.userData.plantSpots || (group.userData.plantSpots = []);
        for (var si = 0; si < gg.instanceCount; si++) {
          spots.push(gP[si * 3], gP[si * 3 + 1], gP[si * 3 + 2], gR[si * 2]);
        }
      }
    }

    if (wP.length) {
      var wg = new THREE.InstancedBufferGeometry();
      wg.setAttribute('position', new THREE.Float32BufferAttribute([-0.5,-0.5,0, 0.5,-0.5,0, 0.5,0.5,0, -0.5,0.5,0], 3));
      wg.setAttribute('uv', new THREE.Float32BufferAttribute([0,0, 1,0, 1,1, 0,1], 2));
      wg.setIndex([0,1,2, 0,2,3]);
      wg.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(wP), 3));
      wg.setAttribute('iRnd', new THREE.InstancedBufferAttribute(new Float32Array(wR), 2));
      wg.instanceCount = wP.length / 3;
      var fm = flowerMaterial({ uniforms: uni });
      fm.uniforms.uMap = { value: makeFlowerTexture() };
      var blooms = new THREE.Mesh(wg, fm);
      blooms.frustumCulled = false;
      blooms.renderOrder = opt.order + 0.3;
      group.add(blooms);
    }

    if (opt.wire) {
      var wpos = [];
      for (i = 0; i < limbs.length; i++) buildWire(limbs[i], wpos);
      if (wpos.length) {
        var wgeo = new THREE.BufferGeometry();
        wgeo.setAttribute('position', new THREE.Float32BufferAttribute(wpos, 3));
        var wmesh = new THREE.LineSegments(wgeo, wireMaterial());
        wmesh.frustumCulled = false;
        wmesh.renderOrder = 8;
        group.add(wmesh);
        wireMeshes.push(wmesh);
      }
    }

    /* the shell grids were scratch for the fur — ~0.7 MB of typed array per
       root that nothing reads again */
    for (i = 0; i < limbs.length; i++) { limbs[i].grid = limbs[i].gnrm = limbs[i].gcaps = null; }

    /* 合并而不是整体覆盖 —— 植物落点（plantSpots）在上面已经写进来了 */
    group.userData.uni = uni;
    group.userData.blades = bg.instanceCount;
    return group;
  }

  /* ── soft radial sprite ────────────────────────────────────────────── */
  function radialTexture(size, stops) {
    var c = document.createElement('canvas'); c.width = c.height = size;
    var g = c.getContext('2d');
    var grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(function (s) { grad.addColorStop(s[0], s[1]); });
    g.fillStyle = grad; g.fillRect(0, 0, size, size);
    var t = new THREE.CanvasTexture(c);
    t.minFilter = THREE.LinearFilter;
    t.colorSpace = THREE.SRGBColorSpace;           /* 同上 */
    return t;
  }

  /* ================================================================== *
   * build
   * ================================================================== */
  function build() {
    var narrow = NARROW.matches;
    var small = narrow || (window.innerWidth * window.innerHeight) < 620000;
    /* 远脊被浓雾吃掉大半细节，4.2 万和 6 万看不出差别；近景是画面质感
       的主体，不动。 */
    var BLADES_NEAR = small ? 70000 : 190000;
    var BLADES_FAR  = small ? 14000 :  42000;

    /* 草叶片元成本 ∝ 叶片数 × 渲染像素：大窗口 + 高 dpr 的组合（4K、
       大屏 retina）按负载打七二折。1440×900@1.5 一档不缩，密度不受影响。 */
    var pxLoad = window.innerWidth * window.innerHeight
               * Math.pow(Math.min(window.devicePixelRatio || 1, 1.5), 2);
    if (pxLoad > 3.5e6) {
      BLADES_NEAR = Math.round(BLADES_NEAR * 0.72);
      BLADES_FAR  = Math.round(BLADES_FAR * 0.72);
    }
    var q = /[?&]blades=(\d+)/.exec(location.search);
    if (q) { BLADES_NEAR = +q[1]; BLADES_FAR = Math.round(+q[1] * 0.21); }

    renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: !small });
    renderer.setClearColor(0x000000, 0);
    /* dpr 封顶 1.5：片元成本按分辨率平方走，2.0 → 1.5 省掉 44% 的像素，
       这种柔焦水下场景在视觉上几乎无感 —— 双全屏画布下这是最便宜的一刀。 */
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.25 : 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.30;
    renderer.outputColorSpace = THREE.SRGBColorSpace;  /* 原作为 r149 的 outputEncoding */

    if (window.__aqDebug || /aqdebug/.test(location.search)) window.__aqR = function () { return [renderer]; };

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(40, 1, 10, 8000);
    camera.position.set(0, 0, DIST);

    /* ---- near root ---- */
    var nearLimbs = buildNearRoot();
    var mainCount = nearLimbs.length;
    /* a scatter of stubby offshoots, so the tubes never read as hoses */
    var hp = new THREE.Vector3(), hn = new THREE.Vector3();
    var extra = [];
    for (var i = 0; i < 14; i++) {
      var r = rng();
      var src = nearLimbs[r < 0.62 ? 0 : (r < 0.82 ? 1 : 2)];
      var t = rand(0.04, 0.96), th = rng() * TAU;
      limbSurface(src, t, th, hp, hn);
      if (hn.y < -0.35) continue;
      limbFrame(src, t);
      var dir = hn.clone().multiplyScalar(rand(0.5, 1.2))
        .addScaledVector(_ft, rand(-0.6, 1.5))
        .addScaledVector(UP, rand(-0.5, 0.55)).normalize();
      hp.addScaledVector(hn, -src.rw(t) * 0.55);
      growOffshoot(extra, hp.clone(), dir, rand(0.28, 0.72), src.rw(t) * rand(0.22, 0.40), 0);
    }
    nearLimbs = nearLimbs.concat(extra);

    /* ---- 杜鹃根 ----
       细密多叉的杜鹃根不再自己立成一丛（那样读起来像珊瑚），而是当作
       大沉木的根盘：从拱木两只脚的基部向外放射、近水平地爬出去，像老根抓地。
       gen0 的 bow 让根中段拱起再落下，正是露出水底的板根读法。
       capMul / furMul 把苔藓压掉大半 —— 杜鹃根要读出裸木本来的褐色，
       绿的留给受光的主干。 */
    var Paz = makeP(ARCH.aspect);
    var AZALEA = {
      maxGen: 3, kids: [2, 3], shrink: [0.56, 0.78], rShrink: [0.50, 0.70],
      fan: [0.55, 1.25], capMul: 0.34, furMul: 0.22
    };
    var azalea = [];
    /* 出根点在脚踝略偏上 —— 脚底埋在苔丘里，从正底部出的根整条都被苔盖住看不见 */
    var feet = [Paz(0.548, 0.800, 0.26), Paz(0.850, 0.930, -0.06)];
    var azN = small ? 4 : 6, azLeft = small ? 3 : 4;
    for (var az = 0; az < azN; az++) {
      var onLeft = az < azLeft;
      var foot = feet[onLeft ? 0 : 1];
      /* 方位角均匀分摊再抖动，免得根须挤在同一侧；z 分量抬一点偏向镜头。
         出脚时略上仰：中段靠 bow 拱起、末端落回，露在苔丘之上才读得到 */
      var azTh = ((onLeft ? az : az - azLeft) / (onLeft ? azLeft : azN - azLeft)) * TAU + rand(-0.45, 0.45);
      var adir = new THREE.Vector3(Math.cos(azTh), rand(0.02, 0.30), Math.sin(azTh) * 0.7 + 0.30).normalize();
      growOffshoot(azalea, foot.clone().add(new THREE.Vector3(rand(-0.12, 0.12), rand(0, 0.08), rand(-0.10, 0.10))),
        adir, rand(1.20, 2.00), rand(0.100, 0.165), 0, AZALEA);
    }
    nearLimbs = nearLimbs.concat(azalea);

    nearGroup = assembleRoot(nearLimbs, {
      aspect: ARCH.aspect, haze: 0.40, fog: 0.0, alpha: 1.0, order: 2,
      blades: BLADES_NEAR, ferns: small ? 26 : 46, flowers: small ? 120 : 260,
      fernSize: [0.22, 0.50], flowerSize: [0.055, 0.118], mainLimbs: mainCount, wire: true,
      plants: [
        { kind: 'anubias', count: small ? 12 : 22, size: [0.34, 0.62], upright: 0.18, toLight: 0.35 },
        { kind: 'crypt',   count: small ? 14 : 26, size: [0.30, 0.56], upright: 0.55, toLight: 0.62 },
        { kind: 'wendtii', count: small ? 7 : 13,  size: [0.26, 0.48], upright: 0.55, toLight: 0.62 }
      ],
      bolbitis: { count: small ? 5 : 9, size: [0.30, 0.55] },
      mouse: uMouseNear, mouseR: 1.20
    });
    scene.add(nearGroup);
    var lean = NARROW.matches || (window.innerWidth * window.innerHeight) < 620000;
    /* 背景层：主鱼群，游在造景之间、内容卡片之后。
       配比按真实草缸来 —— 灯鱼和斑马成群占多数，黑裙几条，鼠鱼贴底零星几只。 */
    buildFish(nearGroup.userData.uni, scene, {
      count: lean ? 26 : 52,
      mix: { neon: 0.46, guppy: 0.12, zebra: 0.14, blacktail: 0.10, skirt: 0.10, cory: 0.08 },
      radius: [380, 620], depth: [-520, 900], zSpan: [0.45, 0.25],
      scale: 1.15, yShift: 0, haze: 0.55
    });
    /* 近景那几条大鱼：z 就在镜头跟前，深度上自然画在全部造景之前 ——
       曾经为此单开过一块前景画布（三明治），后来发现两块画布之间已经
       没有任何 DOM，纯付一块全屏缓冲的合成税，遂并回主画布。
       比例与主鱼群一致，大小的远近感交给透视；条数收着点，
       别让大鱼频繁挡内容。 */
    buildFish(nearGroup.userData.uni, scene, {
      count: lean ? 3 : 5,
      mix: { guppy: 0.34, skirt: 0.28, neon: 0.22, blacktail: 0.16 },
      radius: [240, 300], depth: [700, 220], zSpan: [0.05, 0.10],
      scale: 1.15, yShift: 150, haze: 0.16
    });

    /* ---- far ridge: same builder, pushed back and washed into the air.
            It dissolves before it reaches the cards (local x 0.5 → 4.0) and
            into the floor light below it (lower 0/42% of its box) — the same
            two masks the artwork build carried in its own shader. ---- */
    farGroup = assembleRoot(buildFarRoot(), {
      aspect: FAR.aspect, haze: 0.46, fog: 0.44, alpha: 1.0, order: 0,
      /* 比近景更浓的水：远景该化进水色里，但不能糊成一团 —— 太浓会连轮廓一起吃掉 */
      hazeCol: [0.060, 0.200, 0.165], hazeLift: 0.92,
      blades: BLADES_FAR, ferns: small ? 8 : 16, flowers: small ? 40 : 90,
      fernSize: [0.26, 0.56], flowerSize: [0.034, 0.062],
      plants: [
        { kind: 'crypt',   count: small ? 6 : 12, size: [0.32, 0.60], upright: 0.55, toLight: 0.62 },
        { kind: 'anubias', count: small ? 4 : 8,  size: [0.34, 0.60], upright: 0.20, toLight: 0.35 }
      ],
      mask: [0.4, 3.4, 0.0, 0.42], wire: true,
      mouse: uMouseFar, mouseR: 1.4
    });
    scene.add(farGroup);

    /* ---- 中景沉木：谷地里的第二块木头（深度在近景与远脊之间），
            雾的浓度也取两者之间。 ---- */
    var midLimbs = buildMidRoot();
    midGroup = assembleRoot(midLimbs, {
      aspect: MID.aspect, haze: 0.44, fog: 0.24, alpha: 1.0, order: 1,
      hazeCol: [0.064, 0.210, 0.170], hazeLift: 0.66,
      blades: small ? 6000 : 16000, ferns: small ? 3 : 6, flowers: small ? 16 : 36,
      fernSize: [0.22, 0.44], flowerSize: [0.04, 0.08],
      plants: [
        { kind: 'anubias', count: small ? 3 : 6, size: [0.28, 0.50], upright: 0.20, toLight: 0.40 }
      ],
      bolbitis: { count: small ? 3 : 5, size: [0.28, 0.50] },
      wire: true, mouse: uMouseMid, mouseR: 1.3
    });
    scene.add(midGroup);

    /* 气泡：两片造景的叶面各一组（跟着组的坐标与视差走），底床一组（世界系）。
       行程/速度是各自坐标系的单位 —— 组内是局部单位（组缩放约 ×90~170），
       底床那组直接用世界像素。 */
    /* top：该坐标系里"稳出画面上沿"的高度。近景组的参考框上沿离视口顶
       约 1.6 个局部单位，中景组更贴顶；底床那组直接用世界像素。 */
    buildBubbles(nearGroup,
      bigPlantAnchors(nearGroup, small ? 4 : 8)
        .concat(plantAnchors(nearGroup, small ? 10 : 16))
        .concat(leafAnchors(nearLimbs, small ? 4 : 6)),
      { speed: [0.26, 0.85], top: 4.5, wob: 0.06, size: [0.5, 0.75] });
    buildBubbles(midGroup,
      plantAnchors(midGroup, small ? 5 : 8).concat(leafAnchors(midLimbs, small ? 3 : 4)),
      { speed: [0.26, 0.85], top: 3.4, wob: 0.06, size: [0.5, 0.75] });
    var floorA = [];
    for (var fb = 0; fb < (small ? 6 : 10); fb++) {
      floorA.push(-1500 + rng() * 3000, -560 + rng() * 90, -240 + rng() * 700);
    }
    buildBubbles(scene, floorA, { speed: [55, 165], top: 660, wob: 15, size: [0.5, 0.8] });

    buildAmbient();
    layout();
    window.addEventListener('resize', layout);
    clock = new THREE.Clock();

    /* Hold the pulse for a page nobody is looking at: a background tab gets
       no rAF, so the scan would never advance and the hero would still be
       empty when it was finally opened. */
    if (!REDUCED && !document.hidden) { uScanOn.value = 1; uScanR.value = 0; scanning = true; }

    /* Paint once here rather than waiting on the loop. A tab that is opened
       in the background never gets a rAF, so the hero would sit empty until
       it was looked at — and the first frame is also the one the entrance
       wipe is revealing. */
    renderFrame();
    startLoop();
  }

  /* everything that needs no geometry — shadow, light pool, pollen */
  function buildAmbient() {
    var geo = new THREE.PlaneGeometry(1, 1, 1, 1);

    shadowMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      map: radialTexture(256, [[0, 'rgba(12,16,10,0.62)'], [0.45, 'rgba(12,16,10,0.26)'], [1, 'rgba(12,16,10,0)']]),
      transparent: true, depthWrite: false, depthTest: false
    }));
    shadowMesh.renderOrder = 1;
    shadowMesh.position.z = -70;
    scene.add(shadowMesh);

    glowMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      map: radialTexture(256, [[0, 'rgba(226,236,212,0.30)'], [0.42, 'rgba(214,226,200,0.10)'], [1, 'rgba(214,226,200,0)']]),
      transparent: true, depthWrite: false, depthTest: false,
      blending: THREE.AdditiveBlending
    }));
    glowMesh.renderOrder = -1;
    glowMesh.position.z = -320;
    scene.add(glowMesh);

    /* ---- drifting pollen --------------------------------------------
       Enough of it to read as air rather than as a handful of sprites, which
       means the drift has to leave the CPU: every mote is animated from
       uTime in the vertex shader, so the per-frame cost is one uniform write
       no matter how many there are. Sizes follow a power law — a few big
       soft ones near the lens, a great many specks behind them — and they
       depth-test against the moss so the ones behind the root are hidden. */
    var COUNT = (NARROW.matches || (window.innerWidth * window.innerHeight) < 620000) ? 1100 : 2800;
    var pos = new Float32Array(COUNT * 3);
    var seed = new Float32Array(COUNT * 4);
    for (var i = 0; i < COUNT; i++) {
      pos[i * 3]     = (Math.random() - 0.5) * 3400;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 1500;
      pos[i * 3 + 2] = -380 + Math.random() * 1000;
      seed[i * 4]     = Math.random() * 6.283;                     /* phase   */
      seed[i * 4 + 1] = 0.25 + Math.random() * 0.9;                /* speed   */
      seed[i * 4 + 2] = 0.4 + Math.random() * 1.4;                 /* sway    */
      seed[i * 4 + 3] = 0.70 + 1.05 * Math.pow(Math.random(), 2.2); /* size    */
    }
    var pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    pg.setAttribute('seed', new THREE.BufferAttribute(seed, 4));

    poleTex = radialTexture(64, [[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(214,246,238,0.5)'], [1, 'rgba(214,246,238,0)']]);
    motes = new THREE.Points(pg, new THREE.ShaderMaterial({
      uniforms: {
        uTime: uTime,
        uMap: { value: poleTex },
        uSize: { value: 9 },
        uScale: { value: 440 }
      },
      transparent: true, depthWrite: false, depthTest: true,
      blending: THREE.AdditiveBlending,
      vertexShader: [
        'attribute vec4 seed;',
        'uniform float uTime, uSize, uScale;',
        'varying float vFade;',
        'void main(){',
        '  float ph = seed.x, sp = seed.y, am = seed.z;',
        '  vec3 p = position;',
        '  p.x += sin(uTime * sp * 0.35 + ph) * 17.0 * am;',
        /* 悬浮微尘：只极缓慢地飘升 —— 气泡另有一套（buildBubbles），
           这里若升得快就会读成一屏光斑。 */
        '  float climb = mod(uTime * 4.5 * sp + ph * 60.0, 1500.0) - 750.0;',
        '  p.y += climb;',
        '  p.z += cos(uTime * sp * 0.28 + ph) * 12.0 * am;',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  gl_PointSize = uSize * seed.w * (uScale / max(-mv.z, 1.0));',
        '  float edge = 1.0 - abs(climb) / 750.0;',
        '  float twinkle = 0.55 + 0.45 * sin(uTime * (0.7 + sp * 1.6) + ph * 3.1);',
        '  vFade = clamp(edge * 3.0, 0.0, 1.0) * twinkle;',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'precision highp float;',
        'uniform sampler2D uMap;',
        'varying float vFade;',
        'void main(){',
        '  vec4 t = texture2D(uMap, gl_PointCoord);',
        '  gl_FragColor = vec4(t.rgb, t.a * vFade * 0.30);',
        '}'
      ].join('\n')
    }));
    motes.frustumCulled = false;
    motes.renderOrder = 6;
    scene.add(motes);

    /* 三个纵深各一组：背景组最亮、在造景之后；中景组穿在造景前后之间；
       前景组的 z 在镜头跟前（画面上会扫过沉卡与正文），最宽最淡 ——
       离光轴越近，散射体积越大、越弥散，太亮会洗掉内容。 */
    /* 半透明大四边形是纯 fill-rate：一根光柱就是小半个全屏的过绘制。
       背景 7 根 + 近景英雄光 + 前景 3 根已经够读出"体积光"，
       原先的中景组（5 根）叠在最贵的屏区，砍掉。 */
    buildLightShafts(scene,      { count: 7,  x: [-1550, 1550], z: [-460, -160], w: [150, 460], gain: 0.55 });
    buildLightShafts(scene,      { count: 3,  x: [-1400, 1400], z: [460, 840],   w: [300, 620], gain: 0.12 });
    /* 近景独一束"英雄光"：又宽又亮、打在全部造景之前（z≈380 比近景组更靠镜头），
       下端斜向左下的光池。z=380 处透视把 x 放大约 1.37 倍，坐标按投影后
       落点反推：下端要落在屏幕 27% 宽的亮斑上 → 世界 x ≈ -480 + lean 240 */
    buildLightShafts(scene,      { count: 1,  x: [-500, -470],  z: [360, 400],   w: [340, 400], gain: 0.30, order: 5 });
    buildCursorSpray();
  }

  /* ── 丁达尔光柱 ───────────────────────────────────────────────────
     参考图里最认得出"水下"的一样东西：光从水面斜插进来，被悬浮物散射成一道道光轴。

     做法是加性混合的竖条带，上窄下宽（光锥），横截面是高斯而不是硬边，
     两端各淡出一段把接缝藏掉。depthTest 开着、depthWrite 关掉 ——
     光柱会被沉木和苔藓挡住（这是它读起来有体积的关键），但彼此不互相遮挡。 */
  function buildLightShafts(host, opt) {
    var COUNT = opt.count;
    var base = new THREE.PlaneGeometry(1, 1, 1, 10);
    var g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    g.setAttribute('uv', base.getAttribute('uv'));

    var a = new Float32Array(COUNT * 4);   /* x / z / 宽度 / 相位 */
    for (var i = 0; i < COUNT; i++) {
      a[i * 4]     = opt.x[0] + rng() * (opt.x[1] - opt.x[0]);
      a[i * 4 + 1] = opt.z[0] + rng() * (opt.z[1] - opt.z[0]);
      a[i * 4 + 2] = opt.w[0] + rng() * (opt.w[1] - opt.w[0]);
      a[i * 4 + 3] = rng() * TAU;
    }
    g.setAttribute('aShaft', new THREE.InstancedBufferAttribute(a, 4));
    g.instanceCount = COUNT;

    var shafts = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uTime: uTime, uGain: { value: opt.gain } },
      transparent: true, depthWrite: false, depthTest: true,
      /* 画布是透明的（水体底色由 CSS 铺在画布后面），所以不能用现成的
         AdditiveBlending：它会把 alpha 一起累加，那片区域就不再透光，
         背后的水色被挡掉，加性光反而渲染成一根暗柱。
         这里颜色照常相加，但 alpha 原样保留 —— 合成时浏览器按预乘 alpha
         算出 光柱 + CSS 水色，才是想要的效果。 */
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneFactor,
      blendEquationAlpha: THREE.AddEquation,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      vertexShader: [
        'attribute vec4 aShaft;',
        'varying vec2 vUv;',
        'varying float vPh;',
        'void main(){',
        '  vUv = uv; vPh = aShaft.w;',
        '  float y = -520.0 + uv.y * 1240.0;',   /* 顶端出画（视口上沿之外），光是从画外倾泻进来的 */
        /* 越往下越宽，并且整体向一侧倾斜 —— 光是斜着透下来的 */
        '  float w = aShaft.z * (0.5 + 0.9 * (1.0 - uv.y));',
        '  float lean = (1.0 - uv.y) * 240.0;',
        '  vec3 p = vec3(aShaft.x + (uv.x - 0.5) * w + lean, y, aShaft.y);',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'precision highp float;',
        'uniform float uTime, uGain;',
        'varying vec2 vUv;',
        'varying float vPh;',
        'void main(){',
        '  float d = abs(vUv.x - 0.5) * 2.0;',
        '  float core = exp(-d * d * 4.2);',
        /* 上端在画外，只需在最顶上留一小段淡出防止硬切；下端散在造景里 */
        '  float fade = smoothstep(0.0, 0.40, vUv.y) * smoothstep(1.0, 0.90, vUv.y);',
        /* 两个不同频率的慢正弦相乘：光柱强弱各自呼吸，不会整齐地一起闪 */
        '  float flick = 0.78 + 0.22 * sin(uTime * 0.42 + vPh) * sin(uTime * 0.19 + vPh * 2.3);',
        '  float v = core * fade * flick * uGain;',
        /* 高斯尾巴外圈约四成像素亮度趋近于零，但照样走混合 ——
           提前丢弃，省下的是纯 ROP 带宽，视觉零变化 */
        '  if (v < 0.004) discard;',
        '  gl_FragColor = vec4(vec3(0.52, 0.95, 0.86) * v, 1.0);',
        '}'
      ].join('\n')
    }));
    shafts.frustumCulled = false;
    shafts.renderOrder = opt.order != null ? opt.order : 4;
    host.add(shafts);
  }

  /* ── the trail the pointer lifts off the moss ────────────────────────
     Emission is by DISTANCE rather than by time, and spread along the
     segment the pointer covered since the last frame: a fast sweep lays a
     trail instead of stacking a clump where the cursor happened to land,
     and a pointer that has stopped trickles instead of pumping.
     Each grain carries its own origin, velocity and birth stamp, so the CPU
     only writes when one is respawned out of the ring — the flight itself is
     integrated in the vertex shader, same as the ambient pollen. */
  var SPRAY_N = 620, SPRAY_LIFE = 1.6;
  var spray = null, sprayPos, sprayVel, sprayBirth, sprayRnd;
  var sprayHead = 0, sprayIdle = 0, sprayDirty = false;
  var sprayPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -240);
  var sprayAt = new THREE.Vector3(), sprayLast = new THREE.Vector3(9999, 0, 0);
  var sprayStep = new THREE.Vector3();

  function buildCursorSpray() {
    if (REDUCED) return;
    sprayPos = new Float32Array(SPRAY_N * 3);
    sprayVel = new Float32Array(SPRAY_N * 3);
    sprayBirth = new Float32Array(SPRAY_N);
    sprayRnd = new Float32Array(SPRAY_N * 2);
    for (var i = 0; i < SPRAY_N; i++) sprayBirth[i] = -999;

    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3));
    g.setAttribute('aVel', new THREE.BufferAttribute(sprayVel, 3));
    g.setAttribute('aBirth', new THREE.BufferAttribute(sprayBirth, 1));
    g.setAttribute('aRnd', new THREE.BufferAttribute(sprayRnd, 2));

    spray = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: {
        uTime: uTime, uMap: { value: poleTex },
        uSize: { value: 13 }, uScale: { value: 440 }, uLife: { value: SPRAY_LIFE }
      },
      transparent: true, depthWrite: false, depthTest: false,
      blending: THREE.AdditiveBlending,
      vertexShader: [
        'attribute vec3 aVel;',
        'attribute float aBirth;',
        'attribute vec2 aRnd;',
        'uniform float uTime, uSize, uScale, uLife;',
        'varying float vA;',
        'void main(){',
        '  float age = uTime - aBirth;',
        '  if (age < 0.0 || age > uLife) { vA = 0.0; gl_PointSize = 0.0; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }',
        '  float u = age / uLife;',
        /* drag on the launch velocity, a slow lift, and a little wander */
        '  vec3 p = position + aVel * age * (1.0 - 0.34 * u)',
        '         + vec3(sin(aRnd.y * 6.28 + age * 2.6) * 22.0 * u, 46.0 * age, 0.0);',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  gl_PointSize = uSize * aRnd.x * (uScale / max(-mv.z, 1.0)) * (0.45 + 0.55 * (1.0 - u));',
        '  vA = smoothstep(0.0, 0.09, u) * (1.0 - smoothstep(0.40, 1.0, u));',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'precision highp float;',
        'uniform sampler2D uMap;',
        'varying float vA;',
        'void main(){',
        '  vec4 t = texture2D(uMap, gl_PointCoord);',
        '  gl_FragColor = vec4(t.rgb, t.a * vA * 0.85);',
        '}'
      ].join('\n')
    }));
    spray.frustumCulled = false;
    spray.renderOrder = 7;
    scene.add(spray);
  }

  function spawnSpray(p, boost) {
    var k = boost || 1;
    var i = sprayHead; sprayHead = (sprayHead + 1) % SPRAY_N;
    var o = i * 3;
    sprayPos[o]     = p.x + rand(-15, 15) * k;
    sprayPos[o + 1] = p.y + rand(-15, 15) * k;
    sprayPos[o + 2] = p.z + rand(-45, 45);
    sprayVel[o]     = rand(-38, 38) * k;
    sprayVel[o + 1] = (rand(2, 64) + 22 * (k - 1)) * k;
    sprayVel[o + 2] = rand(-26, 26) * k;
    sprayBirth[i]   = uTime.value;
    sprayRnd[i * 2]     = rand(0.50, 1.15);
    sprayRnd[i * 2 + 1] = rng();
    sprayDirty = true;
  }

  function flushSpray() {
    if (!spray || !sprayDirty) return;
    var at = spray.geometry.attributes;
    at.position.needsUpdate = at.aVel.needsUpdate = at.aBirth.needsUpdate = at.aRnd.needsUpdate = true;
    sprayDirty = false;
  }

  /* a pill that has been pressed throws a handful of pollen off itself —
     the dock calls this, and it reuses the cursor emitter's pool */
  var burstNdc = { x: 0, y: 0 }, burstAtV = new THREE.Vector3();
  function burstAt(clientX, clientY) {
    if (!spray || !camera || REDUCED) return;
    var r = hero.getBoundingClientRect();
    burstNdc.x =  ((clientX - r.left) / r.width) * 2 - 1;
    burstNdc.y = -((clientY - r.top) / r.height) * 2 + 1;
    raycaster.setFromCamera(burstNdc, camera);
    if (!raycaster.ray.intersectPlane(sprayPlane, burstAtV)) return;
    for (var i = 0; i < 52; i++) spawnSpray(burstAtV, 2.5);
    flushSpray();
  }

  function emitSpray(dt) {
    if (!spray) return;
    if (!mouseLive || !raycaster.ray.intersectPlane(sprayPlane, sprayAt)) {
      sprayLast.x = 9999;                       /* re-entering should not lay a streak */
      return;
    }
    if (sprayLast.x > 9000) { sprayLast.copy(sprayAt); return; }

    var d = sprayAt.distanceTo(sprayLast);
    var n = Math.min(14, Math.floor(d / 7));
    for (var k = 1; k <= n; k++) {
      sprayStep.lerpVectors(sprayLast, sprayAt, k / n);
      spawnSpray(sprayStep);
    }
    if (n > 0) { sprayLast.copy(sprayAt); sprayIdle = 0; }
    else {
      sprayIdle += dt;
      if (sprayIdle > 0.055) { spawnSpray(sprayAt); sprayIdle = 0; }
    }

    flushSpray();
  }

  /* ── butterfly ───────────────────────────────────────────────────────
     Lifted from sakura-branch-hero: the wings are modelled to their real
     outline rather than alpha-cut from a texture, the scale pattern is baked
     once into (span, chord) rather than evaluated per fragment, and the
     flight is a cycle — cruise, approach, settle on a nominated perch with
     the wings held open, take off, round again.

     Two things are different here. The blue is a morpho's structural
     colour; this one is a swallowtail's yellow-green, so the face and edge
     hues are re-solved while the angle-dependence that makes it read as
     diffraction rather than paint is kept. And it lives inside nearGroup, so
     it is modelled in the root's own local units and rides the branch's
     placement, scale and parallax for free — including the perch, which is
     a point on the moss rather than on a blossom. */

  /* ── 鱼群 ────────────────────────────────────────────────────────────
     原作在这个位置放一只降落的蝴蝶。水下换成常见的草缸热带鱼。

     和苔藓叶片同一个路子：几何只上传一次，每条鱼的体型、鳍、花纹、巡游路径
     全部由实例属性驱动，在着色器里算出来，所以 CPU 每帧只写一个 uTime，
     鱼的数量和种类都不影响帧开销。

     体型不是逐条建模的，是把一张矩形网格按 t（0 尾端 → 1 吻端）重新定高：
     一条正弦的躯干、一团高斯的背鳍、一团高斯的臀鳍、一条幂函数的尾鳍，
     背腹分开算 —— 所以同一套着色器既能长出黑裙那种宽臀鳍的菱形身，
     也能长出孔雀鱼那条占体长三分之二的大扇尾。 */

  /* 体长按 1 cm ≈ 8 世界单位换算，尺寸取各物种成鱼的常见区间。
     depth/tail/anal/dorsal 都是「半高 / 体长」—— 着色器里 y = s * halfH 而 s 取 [-1,1]，
     所以这里填的是真实体高比的一半；pattern 见片元着色器里的分支。 */
  var FISH_SPECIES = [
    {
      /* 霓虹灯：3–4 cm，纺锤形，一条蓝绿荧光带贯穿体侧，后半腹部鲜红 */
      key: 'neon', len: [24, 32], depth: 0.15,
      tail: 0.13, tailLen: 0.16, tailPow: 1.30, anal: 0.07, dorsal: 0.06,
      back: [0.06, 0.14, 0.22], belly: [0.42, 0.50, 0.54], accent: [0.10, 0.82, 0.96],
      pattern: 1, stripes: 0, school: 1, yCenter: -150, bob: [30, 120], spin: [0.05, 0.07]
    },
    {
      /* 孔雀鱼：雄鱼 3–4 cm，尾鳍约占体长三分之二，扇形，体后半彩斑 */
      key: 'guppy', len: [26, 34], depth: 0.13,
      tail: 0.30, tailLen: 0.42, tailPow: 0.80, anal: 0.06, dorsal: 0.11,
      back: [0.34, 0.52, 0.40], belly: [0.52, 0.48, 0.38], accent: [0.96, 0.52, 0.16],
      pattern: 2, stripes: 0, school: 0, yCenter: 20, bob: [40, 150], spin: [0.035, 0.05]
    },
    {
      /* 斑马鱼：约 5 cm，纺锤形，数条深蓝纵纹从背延伸到臀鳍与尾鳍 */
      key: 'zebra', len: [34, 42], depth: 0.12,
      tail: 0.14, tailLen: 0.17, tailPow: 1.20, anal: 0.08, dorsal: 0.06,
      back: [0.42, 0.44, 0.26], belly: [0.56, 0.53, 0.38], accent: [0.10, 0.22, 0.58],
      pattern: 3, stripes: 5, school: 1, yCenter: 60, bob: [36, 140], spin: [0.075, 0.09]
    },
    {
      /* 黑裙：6–8 cm，扁圆盘形近菱形，银灰身，臀鳍宽大漆黑，后半身压深 */
      key: 'skirt', len: [48, 62], depth: 0.30,
      tail: 0.19, tailLen: 0.18, tailPow: 1.10, anal: 0.24, dorsal: 0.14,
      back: [0.20, 0.22, 0.26], belly: [0.40, 0.43, 0.46], accent: [0.05, 0.05, 0.07],
      pattern: 4, stripes: 2, school: 1, yCenter: -110, bob: [30, 110], spin: [0.045, 0.06]
    },
    {
      /* 鼠鱼：5–6 cm，底栖，腹部平背部弓起，身上散着深色斑点。
         贴着底砂慢慢拱，所以 yCenter 压到造景根部、起伏和转速都最小 */
      key: 'cory', len: [40, 50], depth: 0.18,
      tail: 0.13, tailLen: 0.15, tailPow: 1.20, anal: 0.07, dorsal: 0.15,
      back: [0.34, 0.30, 0.24], belly: [0.46, 0.42, 0.34], accent: [0.10, 0.09, 0.08],
      pattern: 5, stripes: 0, school: 0, yCenter: -330, bob: [10, 34], spin: [0.028, 0.03]
    },
    {
      /* 黑尾：银身通透，尾柄一块醒目的黑斑，尾鳍上下叶带红 */
      key: 'blacktail', len: [36, 46], depth: 0.18,
      tail: 0.17, tailLen: 0.19, tailPow: 1.00, anal: 0.09, dorsal: 0.07,
      back: [0.30, 0.36, 0.38], belly: [0.52, 0.55, 0.54], accent: [0.86, 0.26, 0.18],
      pattern: 6, stripes: 0, school: 1, yCenter: -60, bob: [34, 130], spin: [0.05, 0.065]
    }
  ];

  function speciesByKey(k) {
    for (var i = 0; i < FISH_SPECIES.length; i++) if (FISH_SPECIES[i].key === k) return FISH_SPECIES[i];
    return FISH_SPECIES[0];
  }

  function fishGeometry(mix, opt) {
    var base = new THREE.PlaneGeometry(1, 1, 26, 6);
    var g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    g.setAttribute('uv', base.getAttribute('uv'));

    var count = mix.length;
    var path  = new Float32Array(count * 4);   /* 相位 / 角速度 / 巡游半径 / 深度 */
    var body  = new Float32Array(count * 4);   /* 体长 / 起伏幅度 / 巡游高度 / z 摆幅 */
    var shape = new Float32Array(count * 4);   /* 体高 / 尾鳍 / 臀鳍 / 背鳍 */
    var fin   = new Float32Array(count * 4);   /* 尾鳍长度 / 尾鳍幂 / 花纹号 / 条纹数 */
    var cBack = new Float32Array(count * 3);
    var cBelly= new Float32Array(count * 3);
    var cAcc  = new Float32Array(count * 3);
    /* 历次惊散累计游出去的相位超前量。新的一次惊散覆盖共享 uniform 之前，
       把旧的超前量烙进这里（见 bakeScare），鱼的位置才不会跳。 */
    var dart  = new Float32Array(count);

    /* 群游的物种先分几个「群」，同群共享轨道与转向，个体只在上面做小扰动 ——
       否则每条鱼各走各的半径和深度，看着就是均匀铺开的一片，不成群。
       独游的（鼠鱼、孔雀）各自单飞。 */
    var shoals = {};
    for (var m = 0; m < count; m++) {
      var k = mix[m].key;
      if (!mix[m].school || shoals[k]) continue;
      var nShoal = 3 + Math.floor(rng() * 3);
      shoals[k] = [];
      for (var q = 0; q < nShoal; q++) {
        shoals[k].push({
          phase:  rng() * TAU,
          radius: opt.radius[0] + rng() * opt.radius[1],
          depth:  opt.depth[0] + rng() * opt.depth[1],
          spin:   (mix[m].spin[0] + rng() * mix[m].spin[1]) * (rng() < 0.5 ? -1 : 1)
        });
      }
    }

    for (var i = 0; i < count; i++) {
      var sp = mix[i];
      var sh = sp.school ? shoals[sp.key][Math.floor(rng() * shoals[sp.key].length)] : null;
      if (sh) {
        path[i * 4]     = sh.phase + (rng() - 0.5) * 0.85;
        path[i * 4 + 1] = sh.spin * (0.94 + rng() * 0.12);
        path[i * 4 + 2] = sh.radius + (rng() - 0.5) * 190;
        path[i * 4 + 3] = sh.depth + (rng() - 0.5) * 170;
      } else {
        path[i * 4]     = rng() * TAU;
        path[i * 4 + 1] = (sp.spin[0] + rng() * sp.spin[1]) * (rng() < 0.5 ? -1 : 1);
        path[i * 4 + 2] = opt.radius[0] + rng() * opt.radius[1];
        path[i * 4 + 3] = opt.depth[0] + rng() * opt.depth[1];
      }

      /* 同种个体差异要小：真鱼群里体型基本一致。取均值 ± 不到四分之一的
         原区间半宽（约 ±5%），大小的远近感全部交给透视投影。 */
      var lenMid = (sp.len[0] + sp.len[1]) * 0.5;
      body[i * 4]     = (lenMid + (rng() - 0.5) * (sp.len[1] - sp.len[0]) * 0.45) * opt.scale;
      body[i * 4 + 1] = sp.bob[0] + rng() * sp.bob[1];
      body[i * 4 + 2] = sp.yCenter + opt.yShift + (rng() - 0.5) * 70;
      body[i * 4 + 3] = opt.zSpan[0] + rng() * opt.zSpan[1];

      shape[i * 4]     = sp.depth;
      shape[i * 4 + 1] = sp.tail;
      shape[i * 4 + 2] = sp.anal;
      shape[i * 4 + 3] = sp.dorsal;

      fin[i * 4]     = sp.tailLen;
      fin[i * 4 + 1] = sp.tailPow;
      fin[i * 4 + 2] = sp.pattern;
      fin[i * 4 + 3] = sp.stripes;

      cBack[i * 3] = sp.back[0];   cBack[i * 3 + 1] = sp.back[1];   cBack[i * 3 + 2] = sp.back[2];
      cBelly[i * 3] = sp.belly[0]; cBelly[i * 3 + 1] = sp.belly[1]; cBelly[i * 3 + 2] = sp.belly[2];
      cAcc[i * 3] = sp.accent[0];  cAcc[i * 3 + 1] = sp.accent[1];  cAcc[i * 3 + 2] = sp.accent[2];
    }

    g.setAttribute('aPath',  new THREE.InstancedBufferAttribute(path, 4));
    g.setAttribute('aBody',  new THREE.InstancedBufferAttribute(body, 4));
    g.setAttribute('aShape', new THREE.InstancedBufferAttribute(shape, 4));
    g.setAttribute('aFin',   new THREE.InstancedBufferAttribute(fin, 4));
    g.setAttribute('aBack',  new THREE.InstancedBufferAttribute(cBack, 3));
    g.setAttribute('aBelly', new THREE.InstancedBufferAttribute(cBelly, 3));
    g.setAttribute('aAcc',   new THREE.InstancedBufferAttribute(cAcc, 3));
    g.setAttribute('aDart',  new THREE.InstancedBufferAttribute(dart, 1));
    g.instanceCount = count;
    return g;
  }

  /** 按配比抽一群鱼出来 */
  function fishMix(spec, total) {
    var out = [], k, n, i;
    for (k in spec) {
      if (!spec.hasOwnProperty(k)) continue;
      n = Math.round(total * spec[k]);
      for (i = 0; i < n; i++) out.push(speciesByKey(k));
    }
    return out;
  }

  /**
   * 造一群鱼。同一套着色器供两层使用：
   * 主鱼群游在造景之间，近景那几条大鱼 z 在镜头跟前 —— 同一块画布，远近全靠深度。
   * 两层共用一个 camera 对象，所以视差与朝向天然同步。
   */
  function buildFish(uni, host, opt) {
    var mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: uTime, uScareP: uScareP, uScareT: uScareT,
        uKeyDir: uni.uKeyDir, uKeyCol: uni.uKeyCol, uAmbCol: uni.uAmbCol,
        uHazeCol: uni.uHazeCol, uHaze: { value: opt.haze }
      },
      side: THREE.DoubleSide,
      vertexShader: [
        'attribute vec4 aPath;',
        'attribute vec4 aBody;',
        'attribute vec4 aShape;',
        'attribute vec4 aFin;',
        'attribute vec3 aBack;',
        'attribute vec3 aBelly;',
        'attribute vec3 aAcc;',
        'attribute float aDart;',
        'uniform float uTime;',
        'uniform vec3 uScareP;',
        'uniform float uScareT;',
        'varying vec2 vUv;',
        'varying vec3 vN;',
        'varying float vDepth;',
        'varying vec4 vFin;',
        'varying vec3 cB, cL, cA;',
        'varying float vHalf;',
        /* 巡游轨迹：一个压扁的椭圆，叠一层不同频率的上下起伏，
           所以鱼群不会排成一个整齐的圆环 */
        'vec3 pathAt(float a, vec4 p, vec4 b){',
        '  return vec3(cos(a) * p.z, b.z + sin(a * 1.7 + p.x) * b.y, p.w + sin(a) * p.z * b.w);',
        '}',
        'void main(){',
        '  vUv = uv; vFin = aFin; cB = aBack; cL = aBelly; cA = aAcc;',
        /* 巡游不是匀速的：真实的鱼「一冲一滑」，间或近乎悬停。
           两个不可通约的慢正弦叠出速度包络 spd（约 0.17~1.8 倍），
           对时间积分得到相位 prog —— 摆尾也直接用 prog，
           冲刺时自然摆得又快又猛，悬停时几乎不摆。 */
        '  float wD = 0.31 + fract(aPath.x * 7.31) * 0.23;',
        '  float ph1 = uTime * wD + aPath.x * 3.7;',
        '  float ph2 = uTime * wD * 2.7 + aPath.x * 1.3;',
        '  float prog = uTime + 0.55 * (sin(ph1) / wD + 0.5 * sin(ph2) / (wD * 2.7));',
        '  float spd = 1.0 + 0.55 * (cos(ph1) + 0.5 * cos(ph2));',
        /* 点击惊散：只惊到落点附近的某几条 —— 每条鱼有自己的胆量：
           约四分之一根本不理会，其余各有一圈大小不一的警戒半径。
           受惊的不闪现、不瞬移：给相位一段 1-e^{-kt} 的单调超前，
           等价于"猛加速游开、再缓回巡航"，位置连续、方向沿自己的轨道。
           距离判定用点击那一刻的位置回代（prog 是时间的显式函数），
           否则鱼游远后影响量变小，超前量会缩回去 —— 看着像倒带。 */
        '  float skit = fract(aPath.x * 13.77);',
        '  float since = uTime - uScareT;',
        '  float infl = 0.0;',
        '  if (uScareT >= 0.0 && since > 0.0 && skit > 0.25) {',
        '    float p1c = uScareT * wD + aPath.x * 3.7;',
        '    float p2c = uScareT * wD * 2.7 + aPath.x * 1.3;',
        '    float progC = uScareT + 0.55 * (sin(p1c) / wD + 0.5 * sin(p2c) / (wD * 2.7));',
        '    vec3 dvc = pathAt(progC * aPath.y + aPath.x + aDart, aPath, aBody) - uScareP;',
        '    dvc.z *= 0.45;',
        '    infl = smoothstep(mix(220.0, 560.0, skit), 60.0, length(dvc));',
        '  }',
        '  float dart = aDart + infl * (1.0 - exp(-max(since, 0.0) * 1.3)) * 1.1 * sign(aPath.y);',
        '  float ang = prog * aPath.y + aPath.x + dart;',
        '  vec3 C = pathAt(ang, aPath, aBody);',
        '  spd += infl * 2.0 * exp(-max(since, 0.0) * 1.3);',
        /* 朝向由轨迹切线给出，鱼头始终指着它要去的方向 */
        '  vec3 C2 = pathAt(ang + 0.02 * sign(aPath.y), aPath, aBody);',
        '  vec3 T = normalize(C2 - C);',
        '  vec3 R = normalize(cross(vec3(0.0, 1.0, 0.0), T));',
        '  vec3 U = normalize(cross(T, R));',
        '  float t = uv.x;',                 /* 0 尾端 → 1 吻端 */
        '  float s = uv.y * 2.0 - 1.0;',     /* -1 腹 → +1 背 */
        /* 躯干：一条正弦，尾柄处收细但不收到零 —— 归零的话身体和尾鳍之间
           会被掐成一个点，整条鱼看着像风筝而不是鱼。尾柄留三成体高。 */
        '  float trunk = pow(sin(3.14159 * clamp((t - 0.02) / 0.98, 0.0, 1.0)), 0.62);',
        '  float peduncle = mix(0.30, 1.0, smoothstep(0.04, 0.32, t));',
        '  float body = trunk * aShape.x * peduncle;',
        /* 尾鳍：幂函数向尾端展开。孔雀鱼靠 tailLen 拉长、tailPow 压平成大扇尾 */
        '  float tailFin = aShape.y * pow(max(0.0, 1.0 - t / max(aFin.x, 0.001)), aFin.y);',
        /* 叉尾：上下叶伸长、中间凹进去。用尾鳍幂次顺带区分 —— 幂次低的是
           孔雀那种铺开的扇尾（不叉），幂次高的是灯科鱼的叉尾。 */
        '  float forkAmt = smoothstep(0.90, 1.35, aFin.y);',
        '  tailFin *= 1.0 + 0.62 * forkAmt * smoothstep(0.15, 1.0, abs(s));',
        /* 背鳍与臀鳍各一团高斯，背腹分开加 —— 黑裙的宽臀鳍就是这么来的 */
        '  float dors = aShape.w * exp(-pow((t - 0.60) / 0.13, 2.0));',
        '  float anal = aShape.z * exp(-pow((t - 0.32) / 0.15, 2.0));',
        '  float halfH = body + tailFin + (s > 0.0 ? dors : anal);',   /* half 是 GLSL 保留字 */
        '  vHalf = halfH;',
        /* 摆尾：越靠尾巴摆幅越大，头几乎不动。相位走 prog、幅度跟 spd ——
           速度和摆尾耦合起来，滑行才像滑行、冲刺才像冲刺 */
        '  float sw = sin(t * 4.6 - prog * (3.2 + abs(aPath.y) * 26.0) - aPath.x)',
        '           * pow(1.0 - t, 1.6) * 0.22 * (0.40 + 0.60 * smoothstep(0.15, 1.5, spd));',
        '  vec3 local = vec3(t - 0.5, s * halfH, sw);',
        '  vec3 world = C + (T * local.x + U * local.y + R * local.z) * aBody.x;',
        '  vN = normalize(normalMatrix * R);',
        '  vec4 mv = modelViewMatrix * vec4(world, 1.0);',
        '  vDepth = -mv.z;',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'precision highp float;',
        'uniform vec3 uKeyDir, uKeyCol, uAmbCol, uHazeCol;',
        'uniform float uHaze;',
        'varying vec2 vUv;',
        'varying vec3 vN;',
        'varying float vDepth;',
        'varying vec4 vFin;',
        'varying vec3 cB, cL, cA;',
        'varying float vHalf;',
        'void main(){',
        '  float t = vUv.x;',
        '  float s = vUv.y * 2.0 - 1.0;',
        '  float pat = vFin.z;',
        '  float glow = 0.0;',
        /* 底色：背深腹浅 */
        '  vec3 col = mix(cL, cB, smoothstep(-0.62, 0.42, s));',
        /* 1 霓虹灯：一条蓝绿荧光带压在体侧上半，后半腹部鲜红 */
        '  if (pat < 1.5) {',
        '    float band = exp(-pow((s - 0.18) / 0.22, 2.0));',
        '    float bandM = band * smoothstep(0.12, 0.40, t);',
        '    col = mix(col, cA, bandM * 0.92);',
        '    glow = bandM * 0.85;',
        '    float red = smoothstep(0.44, 0.20, t) * smoothstep(0.35, -0.30, s);',
        '    col = mix(col, vec3(0.86, 0.16, 0.12), red * 0.85);',
        /* 2 孔雀鱼：体后半与尾鳍铺彩斑，前半近乎素色 */
        '  } else if (pat < 2.5) {',
        '    float m = smoothstep(0.72, 0.18, t);',
        '    float mottle = sin(t * 46.0) * sin(s * 17.0 + t * 9.0);',
        '    col = mix(col, cA, m * (0.42 + 0.46 * smoothstep(-0.2, 0.6, mottle)));',
        '    glow = m * 0.22;',
        '    float spot = smoothstep(0.80, 0.99, sin(t * 62.0) * sin(s * 26.0));',
        '    col = mix(col, vec3(0.10, 0.16, 0.26), spot * smoothstep(0.5, 0.05, t) * 0.7);',
        /* 3 斑马鱼：数条深蓝纵纹，沿体长方向一路拉到尾鳍 */
        '  } else if (pat < 3.5) {',
        '    float stripe = sin((s * 0.5 + 0.5) * 3.14159 * vFin.w * 2.0 - 0.6);',
        '    col = mix(col, cA, smoothstep(0.15, 0.85, stripe) * 0.82);',
        /* 4 黑裙：后半身压深，两道竖纹，臀鳍与尾柄漆黑 */
        '  } else if (pat < 4.5) {',
        '    col = mix(col, cA, smoothstep(0.60, 0.16, t) * 0.55);',
        '    float bar = smoothstep(0.55, 0.95, sin((t - 0.62) * 3.14159 * 6.0));',
        '    col = mix(col, cA, bar * smoothstep(0.95, 0.55, t) * 0.8);',
        '    float skirt = smoothstep(0.0, -0.55, s) * smoothstep(0.62, 0.10, t);',
        '    col = mix(col, cA, skirt * 0.9);',
        /* 5 鼠鱼：背部压深，身上散着深色斑点，腹部平白 */
        '  } else if (pat < 5.5) {',
        '    float spot = smoothstep(0.62, 0.95, sin(t * 38.0) * sin(s * 21.0 + t * 5.0));',
        '    col = mix(col, cA, spot * 0.72);',
        '    col = mix(col, cB, smoothstep(0.05, 0.85, s) * 0.5);',
        /* 6 黑尾：尾柄一块黑斑，尾鳍上下叶带红 */
        '  } else {',
        '    float knot = exp(-pow((t - 0.17) / 0.055, 2.0));',
        '    col = mix(col, vec3(0.05, 0.06, 0.08), knot * 0.9);',
        '    float lobe = smoothstep(0.14, 0.0, t) * smoothstep(0.30, 0.85, abs(s));',
        '    col = mix(col, cA, lobe * 0.8);',
        '    glow = lobe * 0.30;',
        '  }',
        /* 鳍膜比躯干薄：靠近轮廓边缘和尾端都透一些 */
        '  float finFade = smoothstep(0.0, 0.14, t);',
        '  float edge = smoothstep(1.0, 0.72, abs(s));',
        '  col = mix(col * 0.66 + uHazeCol * 0.22, col, finFade);',
        '  vec3 N = normalize(vN);',
        '  float d = abs(dot(N, uKeyDir));',
        '  col *= uKeyCol * (0.30 + 0.62 * d) + uAmbCol * 1.6;',
        '  col += cA * glow * 0.95;',
        /* 鱼也要吃水：远处的鱼跟造景一样化进水色，否则会浮在画面上 */
        '  float haze = clamp(vDepth / 2600.0, 0.0, 1.0) * uHaze;',
        '  col = mix(col, uHazeCol, haze);',
        '  float a = mix(0.42, 1.0, finFade) * mix(0.55, 1.0, edge);',
        '  gl_FragColor = vec4(col, a);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}'
      ].join('\n'),
      transparent: true,
      depthWrite: true
    });

    var school = new THREE.Mesh(fishGeometry(fishMix(opt.mix, opt.count), opt), mat);
    school.frustumCulled = false;   /* 位置全在着色器里，包围盒不作数 */
    school.renderOrder = 5;
    host.add(school);
    fishSchools.push(school);
    return school;
  }

  function layout() {
    W = hero.clientWidth; H = hero.clientHeight;
    renderer.setSize(W, H, false);
    camDrop = NARROW.matches ? 105 : 260;
    camDolly = NARROW.matches ? 60 : 150;
    camera.fov = 2 * Math.atan((H / 2) / DIST) * 180 / Math.PI;
    camera.aspect = W / H;
    camera.updateProjectionMatrix();

    var narrow = NARROW.matches;
    var s = stageEl.getBoundingClientRect();
    var h = hero.getBoundingClientRect();
    var u = s.width / (narrow ? 760 : 1600);
    var ox = s.left - h.left, oy = s.top - h.top;
    function wx(px) { return ox + px * u - W / 2; }
    function wy(py) { return H / 2 - (oy + py * u); }

    var A = narrow ? ARCH_N : ARCH, F = narrow ? FAR_N : FAR;
    /* wider than the stage: grow the roots to cover, pinned at a landmark */
    var cover = Math.max(1, W / s.width);

    function place(group, box, pinFx, pinFy, z) {
      var boxH = box.w / box.aspect;
      var scale = box.w * u * cover / BOXW;
      var k = (DIST - z) / DIST;                          /* undo the perspective shrink */
      var lx = (pinFx - 0.5) * BOXW, ly = (0.5 - pinFy) * (BOXW / box.aspect);
      var px = wx(box.left + pinFx * box.w), py = wy(box.top + pinFy * boxH);
      group.scale.setScalar(scale * k);
      group.position.set((px - lx * scale) * k, (py - ly * scale) * k, z);
      return { x: px, y: py, s: scale, boxH: boxH * u * cover };
    }

    /* the near root pins at the arch's apex; the far one at its crest */
    place(nearGroup, A, 0.732, 0.06, 0);
    place(farGroup,  F, 0.410, 0.32, F.z);
    var M = narrow ? MID_N : MID;
    place(midGroup, M, 0.5, 0.5, M.z);

    var aw = A.w * u * cover, ah = aw / A.aspect;
    var cx = wx(A.left + 0.5 * A.w), cy = wy(A.top + 0.5 * (A.w / A.aspect));

    shadowMesh.scale.set(aw * 1.02, ah * 0.72, 1);
    shadowMesh.position.set(cx, cy - ah * 0.40, -70);

    glowMesh.scale.set(aw * 1.15, ah * 1.5, 1);
    glowMesh.position.set(cx - aw * 0.06, cy - ah * 0.18, -320);

    /* mimic three's own sizeAttenuation: gl_PointSize = size * (scale / -z)
       with scale = half the drawing buffer height */
    /* The pulse leaves from the low left of the frame, in front of the root,
       and has to reach the far corner — resolved here because both depend on
       where layout() has just put everything. */
    nearGroup.updateMatrixWorld(true);
    uScanO.value.set(-5.2, -0.9, 1.8);
    nearGroup.localToWorld(uScanO.value);
    scanMax = Math.hypot(W, H) * 1.3 + 900;

    motes.material.uniforms.uSize.value = Math.max(4, 7 * u);
    var half = renderer.getDrawingBufferSize(new THREE.Vector2()).y * 0.5;
    motes.material.uniforms.uScale.value = half;
    if (spray) {
      spray.material.uniforms.uScale.value = half;
      spray.material.uniforms.uSize.value = Math.max(7, 13 * u);
    }
    for (var bi = 0; bi < bubbleMats.length; bi++) {
      bubbleMats[bi].uniforms.uScale.value = half;
      /* 实测：uSize 11 在 dpr=1 下只有 ~2.5 设备像素，看不见。
         目标屏幕上 6~12px：uSize ≈ 想要的像素 / (uScale/mv.z ≈ 0.35) */
      bubbleMats[bi].uniforms.uSize.value = Math.max(16, 28 * u);
    }
  }

  /* ── cursor → the plane the root stands in, in each root's own space ── */
  var raycaster = new THREE.Raycaster();
  var crownPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  var hitWorld = new THREE.Vector3();
  var tmpLocal = new THREE.Vector3();
  var mouseLive = false;

  function updateMouse(dt) {
    if (ndc.x > 2 || REDUCED) { mouseLive = false; }
    else {
      raycaster.setFromCamera(ndc, camera);
      mouseLive = !!raycaster.ray.intersectPlane(crownPlane, hitWorld);
    }
    [[nearGroup, uMouseNear], [midGroup, uMouseMid], [farGroup, uMouseFar]].forEach(function (pair) {
      var g = pair[0], u2 = pair[1];
      if (!g) return;
      if (!mouseLive) { u2.value.set(9999, 9999, 9999); return; }
      tmpLocal.copy(hitWorld);
      g.worldToLocal(tmpLocal);
      if (u2.value.x > 999) u2.value.copy(tmpLocal);
      else u2.value.lerp(tmpLocal, 1 - Math.pow(0.0002, dt));
    });
  }

  /* ── 自适应降档 ──────────────────────────────────────────────────────
     入场稳定后采样 3 秒，撑不到 42fps 的机器把画布分辨率一次性降到 1.2 倍。
     只降一次、不回升 —— 来回抖比稳定的低一档难受得多。 */
  var governed = false, perfT0 = 0, perfN = 0;
  function govern(fps) {
    governed = true;
    if (fps >= 42) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.2));
    layout();
  }

  /* ── frame ─────────────────────────────────────────────────────────── */
  var frames = 0;
  function renderFrame() {
    var dt = Math.min(clock.getDelta(), 0.05);
    if (!REDUCED) uTime.value += dt;

    if (!governed && uTime.value > 4.0) {     /* 跳过入场扫描那几秒 */
      if (!perfT0) perfT0 = performance.now();
      perfN++;
      if (performance.now() - perfT0 > 3000) govern(perfN / ((performance.now() - perfT0) / 1000));
    }

    camera.position.x = -smooth.x * 26;
    /* 往下沉，不是往上浮：内容向上滚过去，造景就该从画面上方移出去。
       落点压在造景底（y≈-400）之上，别让相机钻进底砂里。 */
    camera.position.y =  smooth.y * 16 - scrollS * camDrop;
    camera.position.z =  DIST - scrollS * camDolly;
    camera.lookAt(camera.position.x * 0.42, camera.position.y * 0.42, 0);

    if (!REDUCED) {
      nearGroup.rotation.y = smooth.x * 0.055;
      nearGroup.rotation.x = smooth.y * 0.026;
      midGroup.rotation.y  = smooth.x * 0.042;
      farGroup.rotation.y  = smooth.x * 0.030;
    }

    if (scanning) {
      scanT += dt / SCAN_DUR;
      var e = Math.min(1, scanT);
      uScanR.value = (1 - Math.pow(1 - e, 1.35)) * scanMax;
      /* the cage snaps on, rides the front, then burns off behind it */
      uWire.value = Math.min(1, e / 0.06) * (1 - sstep(0.72, 1.0, e));
      if (e >= 1) {
        scanning = false;
        uScanOn.value = 0;
        uWire.value = 0;
        for (var wi = 0; wi < wireMeshes.length; wi++) {
          var wm = wireMeshes[wi];
          if (wm.parent) wm.parent.remove(wm);
          wm.geometry.dispose(); wm.material.dispose();
        }
        wireMeshes.length = 0;
      }
    }


    updateMouse(dt);
    emitSpray(dt);

    renderer.render(scene, camera);
    if (++frames === 2) window.__ready = true;
  }

  /* ── 指针 ───────────────────────────────────────────────────────────
     原作在页面 UI 段里把指针写进 ndc，供苔藓着色器做平面 raycast。
     移植后由本模块自己绑定。 */
  function onPointerMove(e) {
    if (e.pointerType === "touch") return;
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    /* 相机取景于 hero 而非窗口：窄屏下 hero 更高，指针必须换算回画布自己的框，
       否则苔藓分开的位置会偏。 */
    var r = hero.getBoundingClientRect();
    ndc.x =  ((e.clientX - r.left) / r.width) * 2 - 1;
    ndc.y = -((e.clientY - r.top) / r.height) * 2 + 1;
  }
  function onPointerLeave() {
    pointer.x = pointer.y = 0;
    ndc.x = 10;
  }
  /* 新的一次惊散会覆盖共享的 uScareP/uScareT，而受惊鱼的相位超前量
     是拿这两个 uniform 现算的 —— 直接覆盖，上一批受惊鱼的超前量瞬间
     清零，就地闪回（点空白处也一样，因为重置对所有鱼生效）。
     所以覆盖之前，先把每条鱼此刻已经游出去的量算出来、烙进 aDart。
     这里的数学必须和顶点着色器里的逐行一致。 */
  function jsSmooth(e0, e1, x) {
    var t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  }
  function jsFract(x) { return x - Math.floor(x); }
  function bakeScare() {
    var t0 = uScareT.value;
    var since = uTime.value - t0;
    if (t0 < 0 || since <= 0) return;
    var P = uScareP.value;
    for (var f = 0; f < fishSchools.length; f++) {
      var g = fishSchools[f].geometry;
      var path = g.getAttribute('aPath'), body = g.getAttribute('aBody');
      var dartA = g.getAttribute('aDart');
      var changed = false;
      for (var i = 0; i < g.instanceCount; i++) {
        var px = path.getX(i), spin = path.getY(i), rad = path.getZ(i), dep = path.getW(i);
        var skit = jsFract(px * 13.77);
        if (skit <= 0.25) continue;
        var wD = 0.31 + jsFract(px * 7.31) * 0.23;
        var progC = t0 + 0.55 * (Math.sin(t0 * wD + px * 3.7) / wD
                  + 0.5 * Math.sin(t0 * wD * 2.7 + px * 1.3) / (wD * 2.7));
        var a = progC * spin + px + dartA.getX(i);
        var dx = Math.cos(a) * rad - P.x;
        var dy = body.getZ(i) + Math.sin(a * 1.7 + px) * body.getY(i) - P.y;
        var dz = (dep + Math.sin(a) * rad * body.getW(i) - P.z) * 0.45;
        var infl = jsSmooth(220 + 340 * skit, 60, Math.sqrt(dx * dx + dy * dy + dz * dz));
        if (infl <= 0) continue;
        dartA.setX(i, dartA.getX(i) + infl * (1 - Math.exp(-since * 1.3)) * 1.1 * Math.sign(spin));
        changed = true;
      }
      if (changed) dartA.needsUpdate = true;
    }
  }

  /* 点击（或触点）→ 惊散鱼群：落点打在造景所在的 z=0 平面上 */
  var scareHit = new THREE.Vector3();
  function onPointerDown(e) {
    if (!renderer || REDUCED) return;
    var r = hero.getBoundingClientRect();
    ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    ndc.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    if (!raycaster.ray.intersectPlane(crownPlane, scareHit)) return;
    bakeScare();
    uScareP.value.copy(scareHit);
    uScareT.value = uTime.value;
  }
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerdown", onPointerDown, { passive: true });
  window.addEventListener("pointerleave", onPointerLeave, { passive: true });
  window.addEventListener("scroll", readScroll, { passive: true });
  window.addEventListener("resize", readScroll);

  /* ── boot ──────────────────────────────────────────────────────────
     原作先让入场动画跑两帧再建场景（长根与着色器编译要占几百毫秒主线程）。
     这里没有入场动画，但同样让出两帧，避免挂载瞬间卡住首屏。 */
  requestAnimationFrame(function () {
    requestAnimationFrame(function () {
      try { build(); }
      catch (err) { console.error("[aquascape] build failed", err); }
    });
  });

  return {
    dispose: function () {
      if (raf) cancelAnimationFrame(raf);
      looping = false;
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("scroll", readScroll);
      window.removeEventListener("resize", readScroll);
      window.removeEventListener("resize", layout);
      [scene].forEach(function (sc) {
        if (!sc) return;
        sc.traverse(function (o) {
          if (o.geometry) o.geometry.dispose();
          var m = o.material;
          if (Array.isArray(m)) m.forEach(function (x) { x.dispose(); });
          else if (m) m.dispose();
        });
      });
      if (renderer) renderer.dispose();
    },
  };
}
