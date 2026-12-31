/*!
 * HFUT-3D Dynamic Progressive Loader, Distance-Based LOD & Multi-Story Building Interior Generator
 * - Computes distance + footprint + damage-aware LOD tiers (0 = full + interior, 1 = mid, 2 = far)
 * - Classifies each campus building's authentic structural profile (steel, RC, brick, glass/masonry)
 * - Procedurally generates true multi-story interior geometry (slabs, columns, shear cores, stairs,
 *   girders, partition walls, lights, and category-specific furnishings) with 9-float stride
 * - Streams undamaged interiors progressively across frames (zero loading freeze), while promoting
 *   breached/damaged buildings synchronously so blast cavities reveal interiors immediately
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CAMPUS_LOD = api;
    if (!root.campusLodCtrl) {
      root.campusLodCtrl = api.createCampusLodController();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function () {
  'use strict';

  const { sin, cos, abs, min, max, floor, round, hypot, PI } = Math;
  const RAD = PI / 180;

  const NON_BUILDING_TYPES = new Set(['water', 'track', 'court', 'park', 'plaza']);

  const LOD_DISTANCES = Object.freeze({
    eco:      Object.freeze({ interiorDist: 75,  detailDist: 140, maxInteriors: 5,  budgetMs: 2.2, overviewInteriorDist: 120 }),
    fast:     Object.freeze({ interiorDist: 105, detailDist: 195, maxInteriors: 8,  budgetMs: 3.0, overviewInteriorDist: 170 }),
    balanced: Object.freeze({ interiorDist: 145, detailDist: 260, maxInteriors: 12, budgetMs: 4.0, overviewInteriorDist: 230 }),
    ultra:    Object.freeze({ interiorDist: 210, detailDist: 360, maxInteriors: 18, budgetMs: 5.5, overviewInteriorDist: 320 }),
  });

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function nowMs() {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  }

  function computeBuildingLod(dist, footprint, isDamaged = false, tier = 'balanced', overview = false) {
    const cfg = LOD_DISTANCES[tier] || LOD_DISTANCES.balanced;
    const baseInterior = overview ? cfg.overviewInteriorDist : cfg.interiorDist;
    const fp = max(0, Number(footprint) || 0);
    const sizeBoost = clamp(fp * 0.45, 0, 58);

    if (isDamaged && fp >= 6) {
      const dmgRange = max(baseInterior * 2.2, 360) + sizeBoost;
      if (dist <= dmgRange) return 0;
    }
    if (dist <= baseInterior + sizeBoost) return 0;
    if (dist <= cfg.detailDist + sizeBoost * 1.35) return 1;
    return 2;
  }

  function getBuildingStructuralProfile(place) {
    const name = String((place && place.name) || '');
    const t = String((place && place.t) || 'teach');
    const h = Number((place && (place.z != null ? place.z : place.h)) || 0);
    const w = Number((place && place.w) || 0);
    const l = Number((place && (place.l != null ? place.l : place.d)) || 0);

    if (h >= 42 || /产学研|科教楼|双塔|科技楼|逸夫/.test(name)) {
      return {
        frameMaterial: 'steel',
        facadeMaterial: 'glass',
        interiorKind: t === 'lib' ? 'library' : 'lab',
        coreHpMul: 1.55,
        columnHpMul: 1.35,
        glassHpMul: 0.65,
        collapseSupportRatio: 0.34,
        density: 1.15,
        sparkOnSnap: true,
        storyHeight: 4.1,
        maxStories: 10,
        label: '钢框剪力墙·玻璃幕墙',
      };
    }

    if (t === 'sport' || /体育馆|礼堂|报告厅|活动中心/.test(name)) {
      return {
        frameMaterial: 'steel',
        facadeMaterial: 'concrete',
        interiorKind: 'arena',
        coreHpMul: 1.40,
        columnHpMul: 1.30,
        glassHpMul: 0.72,
        collapseSupportRatio: 0.32,
        density: 1.05,
        sparkOnSnap: true,
        storyHeight: 5.4,
        maxStories: 4,
        label: '大跨钢桁架·场馆',
      };
    }

    if (t === 'lib' || /图书|书苑|阅览/.test(name)) {
      return {
        frameMaterial: 'rc',
        facadeMaterial: 'glass',
        interiorKind: 'library',
        coreHpMul: 1.45,
        columnHpMul: 1.25,
        glassHpMul: 0.68,
        collapseSupportRatio: 0.36,
        density: 1.10,
        sparkOnSnap: true,
        storyHeight: 4.0,
        maxStories: 8,
        label: '框剪结构·图书馆',
      };
    }

    if (/主教学楼|东教学楼|西教学楼|原教学楼|原图书馆|校史馆|俱乐部|红楼/.test(name) || (t === 'hall' && h <= 16 && max(w, l) >= 30)) {
      return {
        frameMaterial: 'brick',
        facadeMaterial: 'masonry',
        interiorKind: /图书/.test(name) ? 'library' : 'classroom',
        coreHpMul: 1.22,
        columnHpMul: 1.10,
        glassHpMul: 0.80,
        collapseSupportRatio: 0.44,
        density: 1.22,
        sparkOnSnap: false,
        storyHeight: 3.9,
        maxStories: 7,
        label: '砖混承重·历史建筑',
      };
    }

    if (t === 'food' || /食堂|餐厅/.test(name)) {
      return {
        frameMaterial: 'rc',
        facadeMaterial: 'concrete',
        interiorKind: 'dining',
        coreHpMul: 1.25,
        columnHpMul: 1.18,
        glassHpMul: 0.75,
        collapseSupportRatio: 0.38,
        density: 1.05,
        sparkOnSnap: true,
        storyHeight: 4.2,
        maxStories: 4,
        label: '框架结构·餐饮空间',
      };
    }

    if (t === 'dorm' || t === 'home' || /公寓|宿舍/.test(name)) {
      return {
        frameMaterial: 'rc',
        facadeMaterial: 'concrete',
        interiorKind: 'dorm',
        coreHpMul: 1.32,
        columnHpMul: 1.18,
        glassHpMul: 0.78,
        collapseSupportRatio: 0.40,
        density: 1.08,
        sparkOnSnap: true,
        storyHeight: 3.3,
        maxStories: 8,
        label: '剪力墙·公寓宿舍',
      };
    }

    if (t === 'lab' || /实验|电机|土木|理化|材料|机械|真空|格物|纬地|昇华/.test(name)) {
      return {
        frameMaterial: 'rc',
        facadeMaterial: 'concrete',
        interiorKind: 'lab',
        coreHpMul: 1.42,
        columnHpMul: 1.28,
        glassHpMul: 0.70,
        collapseSupportRatio: 0.36,
        density: 1.15,
        sparkOnSnap: true,
        storyHeight: 3.9,
        maxStories: 8,
        label: '框剪结构·科研实验',
      };
    }

    return {
      frameMaterial: 'rc',
      facadeMaterial: 'concrete',
      interiorKind: 'classroom',
      coreHpMul: 1.30,
      columnHpMul: 1.20,
      glassHpMul: 0.75,
      collapseSupportRatio: 0.38,
      density: 1.08,
      sparkOnSnap: true,
      storyHeight: 3.8,
      maxStories: 8,
      label: '钢筋混凝土框架',
    };
  }

  function buildBuildingInteriorVerts(place, terrainZFn, profile, opts = {}) {
    if (!place || NON_BUILDING_TYPES.has(place.t)) return new Float32Array(0);
    const rawW = Number(place.w) || 0;
    const rawL = Number(place.l != null ? place.l : place.d) || 0;
    const rawH = Number(place.z != null ? place.z : place.h) || 0;
    if (rawW < 5 || rawL < 4 || rawH < 5.5) return new Float32Array(0);

    const prof = profile || getBuildingStructuralProfile(place);
    const inset = clamp(min(rawW, rawL) * 0.085, 0.75, 1.75);
    const iw = rawW - inset * 2;
    const il = rawL - inset * 2;
    const ih = rawH - 0.85;
    if (iw < 3.2 || il < 2.8 || ih < 4.2) return new Float32Array(0);

    const ox = Number(place.x) || 0;
    const oy = Number(place.y) || 0;
    const gz = typeof terrainZFn === 'function' ? terrainZFn(ox, oy) : (Number(place.ground) || 0);
    const rotRad = (Number(place.r) || 0) * RAD;
    const cr = cos(rotRad);
    const sr = sin(rotRad);

    const maxStories = min(prof.maxStories || 8, opts.maxStories || 8);
    const stories = clamp(round(ih / (prof.storyHeight || 3.8)), 2, maxStories);
    const floorH = ih / stories;

    let buf = new Float32Array(8192);
    let len = 0;

    function ensure(extra) {
      if (len + extra <= buf.length) return;
      let nextLen = buf.length * 2;
      while (nextLen < len + extra) nextLen *= 2;
      const grown = new Float32Array(nextLen);
      grown.set(buf.subarray(0, len));
      buf = grown;
    }

    function pushVert(wx, wy, wz, r, g, b) {
      buf[len] = wx;
      buf[len + 1] = wy;
      buf[len + 2] = wz;
      buf[len + 3] = r;
      buf[len + 4] = g;
      buf[len + 5] = b;
      buf[len + 6] = 0;
      buf[len + 7] = 0;
      buf[len + 8] = 0;
      len += 9;
    }

    function pushQuad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, r, g, b) {
      ensure(54);
      pushVert(ax, ay, az, r, g, b);
      pushVert(bx, by, bz, r, g, b);
      pushVert(cx, cy, cz, r, g, b);
      pushVert(cx, cy, cz, r, g, b);
      pushVert(dx, dy, dz, r, g, b);
      pushVert(ax, ay, az, r, g, b);
    }

    function pushBox(lx, ly, lz, bw, bl, bh, hex, topHex = hex) {
      const hw = bw * 0.5;
      const hl = bl * 0.5;
      const x0 = lx - hw, x1 = lx + hw;
      const y0 = ly - hl, y1 = ly + hl;
      const z0 = gz + lz, z1 = z0 + bh;

      const p0x = ox + x0 * cr - y0 * sr, p0y = oy + x0 * sr + y0 * cr;
      const p1x = ox + x1 * cr - y0 * sr, p1y = oy + x1 * sr + y0 * cr;
      const p2x = ox + x1 * cr - y1 * sr, p2y = oy + x1 * sr + y1 * cr;
      const p3x = ox + x0 * cr - y1 * sr, p3y = oy + x0 * sr + y1 * cr;

      const r = ((hex >> 16) & 255) / 255;
      const g = ((hex >> 8) & 255) / 255;
      const b = (hex & 255) / 255;

      const tr = ((topHex >> 16) & 255) / 255;
      const tg = ((topHex >> 8) & 255) / 255;
      const tb = (topHex & 255) / 255;

      // 4 side walls with architectural directional shading contrast
      pushQuad(p0x, p0y, z0, p1x, p1y, z0, p1x, p1y, z1, p0x, p0y, z1, r * 0.80, g * 0.81, b * 0.84);
      pushQuad(p1x, p1y, z0, p2x, p2y, z0, p2x, p2y, z1, p1x, p1y, z1, r * 0.96, g * 0.95, b * 0.94);
      pushQuad(p2x, p2y, z0, p3x, p3y, z0, p3x, p3y, z1, p2x, p2y, z1, r * 0.72, g * 0.73, b * 0.76);
      pushQuad(p3x, p3y, z0, p0x, p0y, z0, p0x, p0y, z1, p3x, p3y, z1, r * 0.89, g * 0.89, b * 0.90);
      // Sunlit floor/top face & deep ceiling soffit ambient occlusion
      pushQuad(p0x, p0y, z1, p1x, p1y, z1, p2x, p2y, z1, p3x, p3y, z1, min(1, tr * 1.04), min(1, tg * 1.03), min(1, tb * 1.02));
      pushQuad(p3x, p3y, z0, p2x, p2y, z0, p1x, p1y, z0, p0x, p0y, z0, r * 0.56, g * 0.57, b * 0.60);
    }

    function pushSegmentedBox(lx, ly, lz, bw, bl, bh, hex, topHex, segX, segY) {
      const sx = max(1, segX | 0);
      const sy = max(1, segY | 0);
      const cw = bw / sx;
      const cl = bl / sy;
      const xStart = lx - bw * 0.5 + cw * 0.5;
      const yStart = ly - bl * 0.5 + cl * 0.5;
      for (let ix = 0; ix < sx; ix++) {
        for (let iy = 0; iy < sy; iy++) {
          pushBox(xStart + ix * cw, yStart + iy * cl, lz, cw, cl, bh, hex, topHex);
        }
      }
    }

    const colHex = prof.frameMaterial === 'steel' ? 0x4a5c6e : prof.frameMaterial === 'brick' ? 0xa56d56 : 0x949ba2;
    const beamHex = prof.frameMaterial === 'steel' ? 0x3e4d5d : 0x7e848c;
    const slabTopHex = prof.interiorKind === 'arena' ? 0xc88c4c : prof.interiorKind === 'library' ? 0xd5c4a6 : 0xcfc9be;
    const slabEdgeHex = 0x7f858b;
    const coreHex = prof.frameMaterial === 'brick' ? 0x966854 : 0x6f7780;
    const partWallHex = 0xe2ddd2;
    const lightHex = 0xfff6dc;

    const alongX = iw >= il;
    const colsX = clamp(floor(iw / 11) + 1, 2, 8);
    const colsY = clamp(floor(il / 10) + 1, 2, 4);
    const colSize = clamp(min(iw, il) * 0.036, 0.38, 0.72);
    const slabSegX = clamp(round(iw / 12.5), 1, 14);
    const slabSegY = clamp(round(il / 10.0), 1, 4);

    // 1. Story-segmented structural column grid (carves cleanly per floor when breached!)
    for (let ix = 0; ix < colsX; ix++) {
      const fx = colsX > 1 ? (ix / (colsX - 1) - 0.5) * (iw - colSize * 1.4) : 0;
      for (let iy = 0; iy < colsY; iy++) {
        const fy = colsY > 1 ? (iy / (colsY - 1) - 0.5) * (il - colSize * 1.4) : 0;
        for (let f = 0; f < stories; f++) {
          pushBox(fx, fy, 0.18 + f * floorH, colSize, colSize, floorH - 0.06, colHex, colHex);
        }
      }
    }

    // 2. Central structural shear core & stairwell landings (story-segmented so blasts punch clean holes!)
    const hasCore = prof.interiorKind !== 'arena' && iw >= 10 && il >= 7;
    const coreW = hasCore ? clamp(iw * 0.14, 2.6, 6.2) : 0;
    const coreL = hasCore ? clamp(il * 0.24, 2.4, 5.2) : 0;
    if (hasCore) {
      for (let f = 0; f < stories; f++) {
        pushBox(0, 0, 0.18 + f * floorH, coreW, coreL, floorH - 0.04, coreHex, 0x949ba3);
        if (f > 0) {
          pushBox(0, 0, f * floorH - 0.18, coreW + 0.14, coreL + 0.14, 0.26, 0x5c636b, 0x828890);
        }
      }
      // Alternating stairwell landing slabs hugging the shear core
      const stairX = coreW * 0.5 + 1.05;
      if (stairX + 0.9 < iw * 0.45) {
        for (let f = 0; f < stories; f++) {
          const zMid = f * floorH + floorH * 0.5;
          pushBox(stairX, (f & 1 ? 0.55 : -0.55), zMid, 1.5, min(2.4, coreL * 0.6), 0.22, 0xa2a8af, 0xccc6b9);
        }
      }
    }

    // 3. Multi-story floor slabs, structural girders, corridor lights, partitions & category furnishings
    const slabThk = 0.26;
    const beamH = 0.34;
    const beamW = 0.32;
    const furnishStride = stories > 5 ? 2 : 1;

    if (prof.interiorKind === 'arena') {
      // Main court slab + stepped spectator bleachers + overhead steel truss beams
      pushSegmentedBox(0, 0, 0.18, iw, il, 0.32, slabEdgeHex, slabTopHex, slabSegX, slabSegY);
      const tierCount = 3;
      const sideSpan = alongX ? il : iw;
      const longSpan = alongX ? iw * 0.82 : il * 0.82;
      if (sideSpan >= 12) {
        for (let tIdx = 0; tIdx < tierCount; tIdx++) {
          const depth = 1.65;
          const rise = 0.95 * (tIdx + 1);
          const off = sideSpan * 0.5 - 1.1 - tIdx * 1.45;
          if (alongX) {
            pushSegmentedBox(0, off, 0.45, longSpan, depth, rise, 0x7b8691, 0x9faab5, slabSegX, 1);
            pushSegmentedBox(0, -off, 0.45, longSpan, depth, rise, 0x7b8691, 0x9faab5, slabSegX, 1);
          } else {
            pushSegmentedBox(off, 0, 0.45, depth, longSpan, rise, 0x7b8691, 0x9faab5, 1, slabSegY);
            pushSegmentedBox(-off, 0, 0.45, depth, longSpan, rise, 0x7b8691, 0x9faab5, 1, slabSegY);
          }
        }
      }
      const trussCount = clamp(floor((alongX ? iw : il) / 9), 3, 7);
      for (let ti = 0; ti < trussCount; ti++) {
        const u = (ti / max(1, trussCount - 1) - 0.5) * ((alongX ? iw : il) - 2.5);
        if (alongX) {
          pushSegmentedBox(u, 0, ih - 1.2, 0.42, il - 0.8, 0.58, beamHex, beamHex, 1, slabSegY);
        } else {
          pushSegmentedBox(0, u, ih - 1.2, iw - 0.8, 0.42, 0.58, beamHex, beamHex, slabSegX, 1);
        }
      }
      return buf.subarray(0, len);
    }

    for (let f = 0; f < stories; f++) {
      const floorZ = 0.22 + f * floorH;
      const ceilZ = floorZ + floorH - slabThk - beamH;

      // Floor slab segmented by structural bay (library upper floors leave an open central atrium void!)
      const hasAtrium = prof.interiorKind === 'library' && f >= 1 && iw >= 18 && il >= 14;
      if (hasAtrium) {
        const ringW = iw * 0.28;
        const ringL = il * 0.28;
        pushSegmentedBox(0, (il - ringL) * 0.5, floorZ, iw, ringL, slabThk, slabEdgeHex, slabTopHex, slabSegX, 1);
        pushSegmentedBox(0, -(il - ringL) * 0.5, floorZ, iw, ringL, slabThk, slabEdgeHex, slabTopHex, slabSegX, 1);
        pushSegmentedBox((iw - ringW) * 0.5, 0, floorZ, ringW, il - ringL * 2, slabThk, slabEdgeHex, slabTopHex, 1, max(1, slabSegY - 1));
        pushSegmentedBox(-(iw - ringW) * 0.5, 0, floorZ, ringW, il - ringL * 2, slabThk, slabEdgeHex, slabTopHex, 1, max(1, slabSegY - 1));
      } else {
        pushSegmentedBox(0, 0, floorZ, iw, il, slabThk, slabEdgeHex, slabTopHex, slabSegX, slabSegY);
      }

      // Main ceiling girders along the primary span (bay-segmented so blasts sever only affected spans)
      if (ceilZ > floorZ + 1.5) {
        if (alongX) {
          pushSegmentedBox(0, il * 0.26, ceilZ, iw - 0.6, beamW, beamH, beamHex, beamHex, slabSegX, 1);
          pushSegmentedBox(0, -il * 0.26, ceilZ, iw - 0.6, beamW, beamH, beamHex, beamHex, slabSegX, 1);
          pushSegmentedBox(0, 0, ceilZ + beamH * 0.4, iw * 0.72, 0.36, 0.12, lightHex, lightHex, max(2, slabSegX - 1), 1);
        } else {
          pushSegmentedBox(iw * 0.26, 0, ceilZ, beamW, il - 0.6, beamH, beamHex, beamHex, 1, slabSegY);
          pushSegmentedBox(-iw * 0.26, 0, ceilZ, beamW, il - 0.6, beamH, beamHex, beamHex, 1, slabSegY);
          pushSegmentedBox(0, 0, ceilZ + beamH * 0.4, 0.36, il * 0.72, 0.12, lightHex, lightHex, 1, max(2, slabSegY - 1));
        }
      }

      // Interior room partitions + category furnishings
      if (f % furnishStride !== 0 && f !== 0 && f !== stories - 1) continue;

      const roomBaseZ = floorZ + slabThk;
      const wallH = max(1.8, floorH - slabThk - beamH - 0.12);
      const longLen = alongX ? iw : il;
      const shortLen = alongX ? il : iw;

      // Cross partition walls dividing bays
      const roomBays = clamp(floor(longLen / 11), 2, 5);
      for (let b = 1; b < roomBays; b++) {
        const u = (b / roomBays - 0.5) * longLen;
        if (hasCore && abs(u) < (alongX ? coreW : coreL) * 0.65) continue;
        const sideWallSpan = shortLen * 0.34;
        const sideOff = shortLen * 0.5 - sideWallSpan * 0.5 - 0.3;
        if (alongX) {
          pushBox(u, sideOff, roomBaseZ, 0.22, sideWallSpan, wallH, partWallHex, partWallHex);
          pushBox(u, -sideOff, roomBaseZ, 0.22, sideWallSpan, wallH, partWallHex, partWallHex);
        } else {
          pushBox(sideOff, u, roomBaseZ, sideWallSpan, 0.22, wallH, partWallHex, partWallHex);
          pushBox(-sideOff, u, roomBaseZ, sideWallSpan, 0.22, wallH, partWallHex, partWallHex);
        }
      }

      // Furnishings by building functional category
      const slotCount = clamp(floor(longLen / 8.5), 1, 5);
      const wingOff = shortLen * 0.28;
      for (let si = 0; si < slotCount; si++) {
        const u = slotCount > 1 ? ((si + 0.5) / slotCount - 0.5) * (longLen - 3.6) : 0;
        if (hasCore && abs(u) < (alongX ? coreW : coreL) * 0.62) continue;

        for (const side of [-1, 1]) {
          const v = side * wingOff;
          const fx = alongX ? u : v;
          const fy = alongX ? v : u;

          if (prof.interiorKind === 'library') {
            // Double-sided timber bookshelves + study desk
            pushBox(fx, fy, roomBaseZ, alongX ? 2.6 : 0.72, alongX ? 0.72 : 2.6, min(2.15, wallH * 0.72), 0x7d4f2c, 0x99653b);
          } else if (prof.interiorKind === 'lab') {
            // Dark chemical-resistant lab workbench + equipment console
            pushBox(fx, fy, roomBaseZ, alongX ? 2.8 : 1.15, alongX ? 1.15 : 2.8, 0.92, 0x3b4652, 0x2a323b);
            if ((si + f) % 2 === 0) {
              pushBox(fx, fy + (alongX ? side * 0.4 : 0), roomBaseZ + 0.92, 0.95, 0.75, 0.85, 0x8795a3, 0xa8b5c2);
            }
          } else if (prof.interiorKind === 'dining') {
            // Long cafeteria table + twin benches
            pushBox(fx, fy, roomBaseZ, alongX ? 2.9 : 1.1, alongX ? 1.1 : 2.9, 0.78, 0xc8995f, 0xd8ae74);
          } else if (prof.interiorKind === 'dorm') {
            // Bunk bed frame + study desk
            pushBox(fx, fy, roomBaseZ, alongX ? 2.0 : 0.95, alongX ? 0.95 : 2.0, 1.85, 0x67798a, 0xb98d5e);
          } else {
            // Classroom desk cluster + chalkboard panel
            pushBox(fx, fy, roomBaseZ, alongX ? 2.5 : 1.25, alongX ? 1.25 : 2.5, 0.76, 0xb68550, 0xc89b66);
            if (si === 0) {
              pushBox(fx + (alongX ? 1.4 : 0), fy + (alongX ? 0 : 1.4), roomBaseZ + 1.0, alongX ? 0.14 : 2.2, alongX ? 2.2 : 0.14, 1.15, 0x244939, 0x244939);
            }
          }
        }
      }
    }

    return buf.subarray(0, len);
  }

  function createFrameStreamer(opts = {}) {
    const defaultBudgetMs = Number(opts.budgetMs) > 0 ? Number(opts.budgetMs) : 3.5;
    const queue = [];
    const queuedKeys = new Set();

    function enqueue(key, fn) {
      if (typeof fn !== 'function') return false;
      if (queuedKeys.has(key)) return false;
      queuedKeys.add(key);
      queue.push({ key, fn });
      return true;
    }

    function step(budgetMs = defaultBudgetMs) {
      if (!queue.length) return 0;
      const start = nowMs();
      let ran = 0;
      while (queue.length) {
        const item = queue.shift();
        queuedKeys.delete(item.key);
        item.fn();
        ran++;
        if (nowMs() - start >= budgetMs) break;
      }
      return ran;
    }

    function flushSync() {
      let ran = 0;
      while (queue.length) {
        const item = queue.shift();
        queuedKeys.delete(item.key);
        item.fn();
        ran++;
      }
      return ran;
    }

    function clear() {
      queue.length = 0;
      queuedKeys.clear();
    }

    return {
      enqueue,
      step,
      flushSync,
      clear,
      get pending() {
        return queue.length;
      },
    };
  }

  function carveVertsByBoxes(verts, boxes) {
    if (!verts || !verts.length || !boxes || !boxes.length) return verts;
    const out = new Float32Array(verts.length);
    let oi = 0;
    const nBoxes = boxes.length;
    const len = verts.length;

    function testPointBoxes(px, py, pz, v0x, v0y, v0z, v1x, v1y, v1z, v2x, v2y, v2z, v3x, v3y, v3z) {
      const noise = abs(sin(px * 0.43 + py * 0.37 + pz * 0.59));
      let minRimDist = 999;
      for (let b = 0; b < nBoxes; b++) {
        const bx = boxes[b];
        const dx = px - bx.x;
        const dy = py - bx.y;
        const dz = pz - bx.z;
        if (bx.sphere) {
          const rJit = bx.r * (0.91 + 0.14 * noise);
          const dist = hypot(dx, dy, dz);
          if (dist <= rJit) return -1;
          const rVert = bx.r * 0.85;
          if (hypot(v0x - bx.x, v0y - bx.y, v0z - bx.z) <= rVert ||
              hypot(v1x - bx.x, v1y - bx.y, v1z - bx.z) <= rVert ||
              hypot(v2x - bx.x, v2y - bx.y, v2z - bx.z) <= rVert ||
              hypot(v3x - bx.x, v3y - bx.y, v3z - bx.z) <= rVert) {
            return -1;
          }
          const rd = dist - rJit;
          if (rd < minRimDist) minRimDist = rd;
          continue;
        }
        const adz = abs(dz);
        const lu = abs(dx * bx.ca + dy * bx.sa);
        const lv = abs(-dx * bx.sa + dy * bx.ca);
        const hw = bx.w * 0.5 + 0.90;
        const hl = bx.l * 0.5 + 0.90;
        const hh = bx.h * 0.5 + 0.65;
        if (lu <= hw && lv <= hl && adz <= hh) return -1;
        const ex = max(0, lu - hw);
        const ey = max(0, lv - hl);
        const ez = max(0, adz - hh);
        const d = hypot(ex, ey, ez);
        if (d < minRimDist) minRimDist = d;
      }
      return minRimDist;
    }

    for (let i = 0; i < len; ) {
      // Interior boxes emit quads as consecutive 54-float pairs (2 triangles sharing vertices 0 & 2)
      const isQuad = (i + 54 <= len) &&
        abs(verts[i] - verts[i + 45]) < 1e-3 &&
        abs(verts[i + 1] - verts[i + 46]) < 1e-3 &&
        abs(verts[i + 2] - verts[i + 47]) < 1e-3 &&
        abs(verts[i + 18] - verts[i + 27]) < 1e-3 &&
        abs(verts[i + 19] - verts[i + 28]) < 1e-3 &&
        abs(verts[i + 20] - verts[i + 29]) < 1e-3;
      const stride = isQuad ? 54 : 27;

      const v0x = verts[i], v0y = verts[i + 1], v0z = verts[i + 2];
      const v1x = verts[i + 9], v1y = verts[i + 10], v1z = verts[i + 11];
      const v2x = verts[i + 18], v2y = verts[i + 19], v2z = verts[i + 20];
      const v3x = isQuad ? verts[i + 36] : v0x;
      const v3y = isQuad ? verts[i + 37] : v0y;
      const v3z = isQuad ? verts[i + 38] : v0z;
      const tx = isQuad ? (v0x + v1x + v2x + v3x) * 0.25 : (v0x + v1x + v2x) / 3;
      const ty = isQuad ? (v0y + v1y + v2y + v3y) * 0.25 : (v0y + v1y + v2y) / 3;
      const tz = isQuad ? (v0z + v1z + v2z + v3z) * 0.25 : (v0z + v1z + v2z) / 3;

      const minRimDist = testPointBoxes(tx, ty, tz, v0x, v0y, v0z, v1x, v1y, v1z, v2x, v2y, v2z, v3x, v3y, v3z);
      if (minRimDist < 0) {
        i += stride;
        continue;
      }

      const scorch = minRimDist < 3.8 ? (0.52 + 0.48 * (minRimDist / 3.8)) : 1.0;
      for (let v = 0; v < stride; v += 9) {
        out[oi]     = verts[i + v];
        out[oi + 1] = verts[i + v + 1];
        out[oi + 2] = verts[i + v + 2];
        out[oi + 3] = verts[i + v + 3] * scorch;
        out[oi + 4] = verts[i + v + 4] * scorch * (scorch < 0.99 ? 0.95 : 1.0);
        out[oi + 5] = verts[i + v + 5] * scorch * (scorch < 0.99 ? 0.90 : 1.0);
        out[oi + 6] = verts[i + v + 6];
        out[oi + 7] = verts[i + v + 7];
        out[oi + 8] = verts[i + v + 8];
        oi += 9;
      }
      i += stride;
    }
    return out.subarray(0, oi);
  }

  function createCampusLodController() {
    let campusSeq = -1;
    const damagedMap = new Map(); // placeId -> { destroyed: boolean }
    const interiorCache = new Map(); // placeId -> Float32Array (live, possibly carved)
    const intactInteriorCache = new Map(); // placeId -> Float32Array (pristine backup for rebuild)
    const carveBoxesByPlace = new Map(); // placeId -> Array<{x,y,z,w,l,h,ca,sa}|{sphere,x,y,z,r}>
    let activeInteriorIds = [];
    let packedCapBuf = new Float32Array(0);
    let packedInteriors = new Float32Array(0);
    let damageDirty = false;
    let packDirty = false;
    let onInteriorUpdated = null;
    const streamer = createFrameStreamer({ budgetMs: 3.5 });

    const stats = {
      lod0: 0,
      lod1: 0,
      lod2: 0,
      interiorBuildings: 0,
      interiorVerts: 0,
      pendingTasks: 0,
    };

    function buildAndCacheInterior(place, terrainZFn, maxStories) {
      const pid = place.id;
      let base = intactInteriorCache.get(pid);
      if (!base) {
        const prof = getBuildingStructuralProfile(place);
        base = buildBuildingInteriorVerts(place, terrainZFn, prof, { maxStories });
        intactInteriorCache.set(pid, base);
      }
      const boxes = carveBoxesByPlace.get(pid);
      const live = (boxes && boxes.length && base.length) ? carveVertsByBoxes(base, boxes) : base;
      interiorCache.set(pid, live);
      return live;
    }

    function repackInteriors() {
      let totalFloats = 0;
      let count = 0;
      for (let i = 0; i < activeInteriorIds.length; i++) {
        const arr = interiorCache.get(activeInteriorIds[i]);
        if (arr && arr.length > 0) {
          totalFloats += arr.length;
          count++;
        }
      }
      if (totalFloats === 0) {
        packedInteriors = packedCapBuf.subarray(0, 0);
      } else {
        if (totalFloats > packedCapBuf.length) {
          let nextCap = max(65536, packedCapBuf.length || 65536);
          while (nextCap < totalFloats) nextCap *= 2;
          packedCapBuf = new Float32Array(nextCap);
        }
        let off = 0;
        for (let i = 0; i < activeInteriorIds.length; i++) {
          const arr = interiorCache.get(activeInteriorIds[i]);
          if (arr && arr.length > 0) {
            packedCapBuf.set(arr, off);
            off += arr.length;
          }
        }
        packedInteriors = packedCapBuf.subarray(0, totalFloats);
      }
      stats.interiorBuildings = count;
      stats.interiorVerts = totalFloats / 9;
      packDirty = false;
      if (typeof onInteriorUpdated === 'function') {
        onInteriorUpdated(packedInteriors, { ...stats });
      }
    }

    function resetCampus(seq) {
      campusSeq = seq;
      damagedMap.clear();
      interiorCache.clear();
      intactInteriorCache.clear();
      carveBoxesByPlace.clear();
      activeInteriorIds = [];
      packedInteriors = packedCapBuf.subarray(0, 0);
      streamer.clear();
      damageDirty = false;
      packDirty = false;
      stats.lod0 = 0;
      stats.lod1 = 0;
      stats.lod2 = 0;
      stats.interiorBuildings = 0;
      stats.interiorVerts = 0;
      stats.pendingTasks = 0;
      if (typeof onInteriorUpdated === 'function') {
        onInteriorUpdated(packedInteriors, { ...stats });
      }
    }

    function markDamaged(placeId, isDestroyed = false, deferPack = false) {
      if (placeId == null) return;
      damagedMap.set(placeId, { destroyed: !!isDestroyed });
      damageDirty = true;
      if (isDestroyed) {
        interiorCache.delete(placeId);
        carveBoxesByPlace.delete(placeId);
        packDirty = true;
        if (!deferPack) repackInteriors();
      }
    }

    function carveBuildingInterior(placeId, cells, place, terrainZFn, blastSphere = null, deferPack = false) {
      if (placeId == null || ((!cells || !cells.length) && !blastSphere)) return;
      const dmg = damagedMap.get(placeId);
      if (dmg && dmg.destroyed) return;
      let list = carveBoxesByPlace.get(placeId);
      if (!list) {
        list = [];
        carveBoxesByPlace.set(placeId, list);
      }
      const newBoxes = [];
      if (cells && cells.length) {
        for (let i = 0; i < cells.length; i++) {
          const c = cells[i];
          if (!c) continue;
          const zLo = (c.zLo != null && isFinite(c.zLo)) ? min(c.z - c.h * 0.5, c.zLo) : (c.z - c.h * 0.5);
          const zHi = (c.zHi != null && isFinite(c.zHi)) ? max(c.z + c.h * 0.5, c.zHi) : (c.z + c.h * 0.5);
          const box = {
            x: c.x, y: c.y, z: (zLo + zHi) * 0.5,
            w: c.w, l: c.l, h: max(c.h, zHi - zLo),
            ca: c.ca != null ? c.ca : 1,
            sa: c.sa != null ? c.sa : 0
          };
          list.push(box);
          newBoxes.push(box);
        }
      }
      if (blastSphere && blastSphere.r > 0) {
        const sp = { sphere: true, x: blastSphere.x, y: blastSphere.y, z: blastSphere.z, r: blastSphere.r };
        list.push(sp);
        newBoxes.push(sp);
      }
      if (!newBoxes.length) return;

      damagedMap.set(placeId, { destroyed: false });
      damageDirty = true;

      if (interiorCache.has(placeId)) {
        const cur = interiorCache.get(placeId);
        const carved = carveVertsByBoxes(cur, newBoxes);
        interiorCache.set(placeId, carved);
        if (!activeInteriorIds.includes(placeId)) {
          activeInteriorIds.push(placeId);
        }
        packDirty = true;
        if (!deferPack) repackInteriors();
      } else if (place) {
        const perfTier = (typeof global !== 'undefined' && global.CAMPUS_PERF) ? global.CAMPUS_PERF.tier : 'balanced';
        const storyCap = perfTier === 'eco' ? 3 : perfTier === 'fast' ? 4 : perfTier === 'ultra' ? 8 : 6;
        buildAndCacheInterior(place, terrainZFn, storyCap);
        if (!activeInteriorIds.includes(placeId)) {
          activeInteriorIds.push(placeId);
        }
        packDirty = true;
        if (!deferPack) repackInteriors();
      }
    }

    function clearDamage() {
      damagedMap.clear();
      carveBoxesByPlace.clear();
      for (const [pid, intact] of intactInteriorCache.entries()) {
        interiorCache.set(pid, intact);
      }
      damageDirty = true;
      packDirty = true;
      repackInteriors();
    }

    function hasPendingDamage() {
      return damageDirty || packDirty || streamer.pending > 0;
    }

    function flushPendingPack() {
      if (packDirty) {
        repackInteriors();
        return true;
      }
      return false;
    }

    function setOnInteriorUpdated(cb) {
      onInteriorUpdated = typeof cb === 'function' ? cb : null;
    }

    function update(camX, camY, places, terrainZFn, tier = 'balanced', opts = {}) {
      if (!Array.isArray(places) || !places.length) return { ...stats };
      const cfg = LOD_DISTANCES[tier] || LOD_DISTANCES.balanced;
      const overview = !!opts.overview;
      const damagedOnly = !!opts.damagedOnly;
      let lod0 = 0, lod1 = 0, lod2 = 0;
      const candidates = [];

      for (let i = 0; i < places.length; i++) {
        const p = places[i];
        if (!p || NON_BUILDING_TYPES.has(p.t)) continue;
        const h = Number(p.z != null ? p.z : p.h) || 0;
        const w = Number(p.w) || 0;
        const l = Number(p.l != null ? p.l : p.d) || 0;
        if (h < 5.5 || w < 5 || l < 4) continue;

        const dmg = damagedMap.get(p.id);
        if (dmg && dmg.destroyed) continue;
        const isDamaged = !!(dmg && !dmg.destroyed);

        const dist = hypot((p.x || 0) - camX, (p.y || 0) - camY);
        const footprint = hypot(w, l);
        const lod = computeBuildingLod(dist, footprint, isDamaged, tier, overview);
        if (lod === 0) {
          lod0++;
          if (!damagedOnly || isDamaged) {
            candidates.push({ place: p, dist, isDamaged });
          }
        } else if (lod === 1) {
          lod1++;
        } else {
          lod2++;
        }
      }

      // Damaged/breached buildings sort first so they are never starved by intact distant structures
      candidates.sort((a, b) => {
        if (a.isDamaged !== b.isDamaged) return a.isDamaged ? -1 : 1;
        return a.dist - b.dist;
      });

      const limit = overview ? min(cfg.maxInteriors, 10) : cfg.maxInteriors;
      const desiredIds = [];
      let intactCount = 0;
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        if (!c.isDamaged) {
          if (intactCount >= limit) continue;
          intactCount++;
        } else if (desiredIds.length >= limit + 8) {
          continue;
        }
        desiredIds.push(c.place.id);

        if (!interiorCache.has(c.place.id)) {
          if (c.isDamaged || opts.syncBuild) {
            // Immediate synchronous build for breached buildings so blast cavities show carved interiors right away!
            buildAndCacheInterior(c.place, terrainZFn, overview ? 6 : 8);
            packDirty = true;
          } else {
            const pRef = c.place;
            const pid = pRef.id;
            const seqSnap = campusSeq;
            const maxSt = overview ? 6 : 8;
            streamer.enqueue(`int_${seqSnap}_${pid}`, () => {
              if (seqSnap !== campusSeq) return;
              const dmgNow = damagedMap.get(pid);
              if (dmgNow && dmgNow.destroyed) return;
              if (!interiorCache.has(pid)) {
                buildAndCacheInterior(pRef, terrainZFn, maxSt);
                packDirty = true;
              }
            });
          }
        }
      }

      // Advance progressive frame-sliced interior streaming within frame budget
      if (streamer.pending > 0) {
        streamer.step(opts.budgetMs || cfg.budgetMs);
      }

      // Detect active interior set change
      let setChanged = desiredIds.length !== activeInteriorIds.length;
      if (!setChanged) {
        for (let i = 0; i < desiredIds.length; i++) {
          if (desiredIds[i] !== activeInteriorIds[i]) { setChanged = true; break; }
        }
      }
      if (setChanged) {
        activeInteriorIds = desiredIds;
        packDirty = true;
      }

      // Evict stale cache entries if cache grows large
      if (interiorCache.size > max(32, limit * 3)) {
        const keep = new Set(desiredIds);
        for (const k of interiorCache.keys()) {
          if (!keep.has(k) && !damagedMap.has(k)) {
            interiorCache.delete(k);
            intactInteriorCache.delete(k);
          }
        }
      }

      stats.lod0 = lod0;
      stats.lod1 = lod1;
      stats.lod2 = lod2;
      stats.pendingTasks = streamer.pending;
      damageDirty = false;

      if (packDirty) {
        repackInteriors();
      }
      return { ...stats };
    }

    function getPackedInteriors() {
      return packedInteriors;
    }

    function getStats() {
      return { ...stats };
    }

    return {
      resetCampus,
      markDamaged,
      carveBuildingInterior,
      clearDamage,
      hasPendingDamage,
      flushPendingPack,
      setOnInteriorUpdated,
      update,
      getPackedInteriors,
      getStats,
    };
  }

  return {
    LOD_DISTANCES,
    computeBuildingLod,
    getBuildingStructuralProfile,
    buildBuildingInteriorVerts,
    createFrameStreamer,
    createCampusLodController,
  };
});
