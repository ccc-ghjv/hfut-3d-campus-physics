/*!
 * HFUT-3D v2.0 — Real Spatial Structural Cell Fracture & Connectivity Stress Engine
 * Replaces fake "HP bar + whole building vanish" with:
 * 1. Lazy 3D Structural Cell Grid (stories x bays) with exact triangle-to-cell mapping
 * 2. TRUE Localized Hole Punching (blast one wing -> real jagged hole with exposed interior/rebar)
 * 3. Real-Time BFS Ground Connectivity + Cantilever Overhang Shear Toppling (cut bottom pillars -> tower leans & crashes!)
 * 4. 5-Mode Realistic Fracture: Radial Voronoi Distribution, Irregular ConvexHull Polyhedra,
 *    Material-Specific Profiles (Glass / Red Brick / Rebar Concrete / Roof Tiles),
 *    Solver Contact-Force Secondary Re-Fracture, and Arbitrary 3D Laser Plane Slicing!
 * 5. Instant 1-Click Campus Rebuild + Dirty-Rect Walk Mask Synchronization
 */
(function (global) {
  'use strict';

  const { sin, cos, abs, min, max, hypot, sqrt, floor, ceil, round, PI } = Math;
  const RAD = PI / 180;
  const GROUND_TYPES = new Set(['park', 'water', 'track', 'court', 'plaza']);

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  function rgbToHex(r, g, b) {
    return (clamp(round(r * 255), 0, 255) << 16) |
           (clamp(round(g * 255), 0, 255) << 8) |
            clamp(round(b * 255), 0, 255);
  }

  function varyHex(hex, factor) {
    const r = clamp(round(((hex >> 16) & 255) * factor), 20, 252);
    const g = clamp(round(((hex >> 8) & 255) * factor), 20, 252);
    const b = clamp(round((hex & 255) * factor), 20, 252);
    return (r << 16) | (g << 8) | b;
  }

  function create(physics, audio, ctx) {
    const PROTO = physics.PROTO;
    const buildings = new Map();
    let intactFacade = null;
    let totalDestructible = 0;
    let destroyedCount = 0;
    let totalCellsDestroyed = 0;
    let lastDamagedId = -1;
    let lastDamagedAt = 0;
    let lastImpactSfxAt = 0;

    // Camera shake state
    let shakePower = 0;
    function addShake(amount) {
      shakePower = min(1.0, max(shakePower, amount));
    }
    function sampleShake(dt) {
      if (shakePower <= 0.002) { shakePower = 0; return [0, 0, 0]; }
      shakePower *= Math.exp(-5.8 * dt);
      const amp = shakePower * 0.42;
      return [
        (Math.random() - 0.5) * amp,
        (Math.random() - 0.5) * amp,
        (Math.random() - 0.5) * amp * 0.8
      ];
    }

    // Event callback for game modes (Precision Demolition / Chain Rampage scoring!)
    const listeners = {
      onBuildingProgress: null,
      onChainHit: null
    };

    function anonymousName(p) {
      return ({
        home: '住宅楼', dorm: '住宿楼', lab: '科研配楼', teach: '教学配楼',
        hall: '综合配楼', food: '餐饮配楼', lib: '图书馆配楼', sport: '场馆配楼', gate: '校门'
      })[p.t] || '校园建筑';
    }

    function initCampus(solidsByOwner) {
      buildings.clear();
      destroyedCount = 0;
      totalDestructible = 0;
      totalCellsDestroyed = 0;
      lastDamagedId = -1;
      shakePower = 0;

      const geom = ctx.getGeometry();
      const facadeEnd = ctx.getFacadeEnd();
      const siteBounds = ctx.getSiteBounds();
      if (!geom || !facadeEnd) {
        intactFacade = null;
        return;
      }

      intactFacade = new Float32Array(geom.subarray(0, facadeEnd));

      const slicesByOwner = new Map();
      for (const b of siteBounds) {
        b.destroyed = false;
        if (!b.p || GROUND_TYPES.has(b.p.t)) continue;
        if (!slicesByOwner.has(b.p.id)) slicesByOwner.set(b.p.id, []);
        slicesByOwner.get(b.p.id).push(b);
      }

      for (const [ownerId, slices] of slicesByOwner.entries()) {
        const owner = slices[0].p;
        const solids = solidsByOwner ? (solidsByOwner.get(ownerId) || []) : [];
        if (!solids.length) continue;

        let x0 = Infinity, y0 = Infinity, z0 = Infinity;
        let x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
        for (const s of slices) {
          if (s.x0 < x0) x0 = s.x0;
          if (s.y0 < y0) y0 = s.y0;
          if (s.z0 < z0) z0 = s.z0;
          if (s.x1 > x1) x1 = s.x1;
          if (s.y1 > y1) y1 = s.y1;
          if (s.z1 > z1) z1 = s.z1;
        }

        const bw = max(2, x1 - x0), bl = max(2, y1 - y0), bh = max(2, z1 - z0);

        buildings.set(ownerId, {
          id: ownerId,
          place: owner,
          name: owner.name || anonymousName(owner),
          slices,
          intactSolids: solids.map(s => ({ ...s })),
          x0, y0, z0, x1, y1, z1,
          cx: (x0 + x1) * 0.5, cy: (y0 + y1) * 0.5, cz: (z0 + z1) * 0.5,
          bw, bl, bh,
          activated: false,
          cells: [],
          aliveCells: 0,
          totalCells: 0,
          destroyedRatio: 0,
          destroyed: false,
          wallColor: 0xc5bbb0,
          roofColor: 0x626b70,
          dominantMat: 'concrete'
        });
        totalDestructible++;
      }

      updateDestructionHud();
      updateTargetHud(null);
    }

    // LAZY 3D STRUCTURAL CELL DECOMPOSITION (runs once on first hit to a building, < 4ms!)
    // Partitions building solids into a real 3D grid of structural cells AND maps every original
    // WebGL triangle in siteBounds to its spatial cell so we can carve REAL localized holes!
    function activateBuilding(rec) {
      if (rec.activated) return;
      rec.activated = true;

      const geom = ctx.getGeometry();
      const cells = [];

      // Choose adaptive cell size so each building gets ~32..120 crisp structural cells
      const solids = rec.intactSolids;
      let totalVol = 0;
      for (const s of solids) totalVol += max(1, s.w * s.l * max(1, s.z - (s.base || 0)));
      const targetCells = clamp(round(28 + Math.pow(totalVol, 0.28) * 3.4), 24, 118);

      // Remove coarse whole-building static colliders -> replace with per-cell colliders!
      physics.removeBuildingColliders(rec.id);

      let solidGroups = [];
      for (let si = 0; si < solids.length; si++) {
        const s = solids[si];
        const h = max(1.0, s.z - (s.base || 0));
        const vol = max(1, s.w * s.l * h);
        const share = max(2, round(targetCells * (vol / max(1, totalVol))));

        // Preserve architectural aspect ratio (stories along Z, bays along X & Y)
        const targetSize = max(2.8, Math.cbrt(vol / share));
        const nx = clamp(round(s.w / targetSize), 1, 10);
        const ny = clamp(round(s.l / targetSize), 1, 8);
        const nz = clamp(round(h / max(3.0, targetSize * 0.92)), 1, 8);

        const cw = s.w / nx, cl = s.l / ny, ch = h / nz;
        const radA = (s.r || 0) * RAD;
        const ca = cos(radA), sa = sin(radA);
        const baseZ = rec.place.ground + (s.base || 0);
        const gridStart = cells.length;

        for (let iz = 0; iz < nz; iz++) {
          for (let ix = 0; ix < nx; ix++) {
            for (let iy = 0; iy < ny; iy++) {
              const lu = (ix + 0.5) * cw - s.w * 0.5;
              const lv = (iy + 0.5) * cl - s.l * 0.5;
              const wx = s.x + lu * ca - lv * sa;
              const wy = s.y + lu * sa + lv * ca;
              const wz = baseZ + (iz + 0.5) * ch;

              const idx = cells.length;
              const isRoof = iz === nz - 1;
              const isGround = iz === 0 && (s.base || 0) < 1.5;
              const isExterior = ix === 0 || ix === nx - 1 || iy === 0 || iy === ny - 1;

              const colHandle = physics.registerBuildingCellCollider(
                rec.id, idx, wx, wy, wz, cw * 0.49, cl * 0.49, ch * 0.49, s.r || 0
              );

              cells.push({
                idx,
                si, ix, iy, iz, nx, ny, nz,
                x: wx, y: wy, z: wz,
                w: cw, l: cl, h: ch,
                r: s.r || 0,
                ca, sa,
                isGround,
                isRoof,
                isExterior,
                alive: true,
                hp: isGround ? 125 : isRoof ? 75 : 95,
                maxHp: isGround ? 125 : isRoof ? 75 : 95,
                colHandle,
                neighbors: [],
                tris: [], // triangle start offsets in geometry Float32Array!
                color: 0xc4bbb0,
                material: isRoof ? 'roof' : 'concrete',
                rimVisual: null
              });
            }
          }
        }
        solidGroups.push({ s, nx, ny, nz, cw, cl, ch, baseZ, ca, sa, gridStart });
      }

      // Build 6-neighbor intra-solid structural connectivity graph + cross-solid touching bonds!
      for (const g of solidGroups) {
        const at = (ix, iy, iz) => g.gridStart + (iz * g.nx + ix) * g.ny + iy;
        for (let iz = 0; iz < g.nz; iz++) {
          for (let ix = 0; ix < g.nx; ix++) {
            for (let iy = 0; iy < g.ny; iy++) {
              const c = cells[at(ix, iy, iz)];
              if (ix > 0) c.neighbors.push(at(ix - 1, iy, iz));
              if (ix + 1 < g.nx) c.neighbors.push(at(ix + 1, iy, iz));
              if (iy > 0) c.neighbors.push(at(ix, iy - 1, iz));
              if (iy + 1 < g.ny) c.neighbors.push(at(ix, iy + 1, iz));
              if (iz > 0) c.neighbors.push(at(ix, iy, iz - 1));
              if (iz + 1 < g.nz) c.neighbors.push(at(ix, iy, iz + 1));
            }
          }
        }
      }
      // Cross-solid adjacency (e.g. main wings touching central tower or annex!)
      if (solidGroups.length > 1) {
        for (let i = 0; i < cells.length; i++) {
          const a = cells[i];
          for (let j = i + 1; j < cells.length; j++) {
            const b = cells[j];
            if (a.si === b.si) continue;
            const reachXY = (max(a.w, a.l) + max(b.w, b.l)) * 0.56 + 0.8;
            const reachZ = (a.h + b.h) * 0.56 + 0.6;
            if (abs(a.x - b.x) < reachXY && abs(a.y - b.y) < reachXY && abs(a.z - b.z) < reachZ) {
              a.neighbors.push(j);
              b.neighbors.push(i);
            }
          }
        }
      }

      // Map EVERY triangle in rec.slices to its nearest structural cell & sample per-cell material/color!
      const colorSumR = new Float32Array(cells.length);
      const colorSumG = new Float32Array(cells.length);
      const colorSumB = new Float32Array(cells.length);
      const colorCnt = new Uint32Array(cells.length);
      const matVotes = cells.map(() => ({ brick: 0, glass: 0, concrete: 0, roof: 0 }));

      for (const slice of rec.slices) {
        for (let i = slice.start; i < slice.end; i += 27) {
          const tx = (geom[i] + geom[i + 9] + geom[i + 18]) / 3;
          const ty = (geom[i + 1] + geom[i + 10] + geom[i + 19]) / 3;
          const tz = (geom[i + 2] + geom[i + 11] + geom[i + 20]) / 3;

          // Fast O(solids) direct index lookup first
          let bestIdx = -1;
          let bestDist = Infinity;
          for (let gi = 0; gi < solidGroups.length; gi++) {
            const g = solidGroups[gi];
            const dx = tx - g.s.x, dy = ty - g.s.y;
            const lu = dx * g.ca + dy * g.sa;
            const lv = -dx * g.sa + dy * g.ca;
            const lz = tz - g.baseZ;
            const ix = clamp(floor((lu + g.s.w * 0.5) / g.cw), 0, g.nx - 1);
            const iy = clamp(floor((lv + g.s.l * 0.5) / g.cl), 0, g.ny - 1);
            const iz = clamp(floor(lz / g.ch), 0, g.nz - 1);
            const cIdx = g.gridStart + (iz * g.nx + ix) * g.ny + iy;
            const c = cells[cIdx];
            const d2 = (tx - c.x) ** 2 + (ty - c.y) ** 2 + (tz - c.z) ** 2;
            if (d2 < bestDist) {
              bestDist = d2;
              bestIdx = cIdx;
            }
          }
          if (bestIdx < 0) continue;
          cells[bestIdx].tris.push(i);

          // Sample true surface color & material!
          const u = geom[i + 6], v = geom[i + 7];
          if (u >= 0 && v >= 0) {
            const r = geom[i + 3], gCol = geom[i + 4], b = geom[i + 5];
            const surfType = floor((geom[i + 8] + 1.5) / 256);
            colorSumR[bestIdx] += r;
            colorSumG[bestIdx] += gCol;
            colorSumB[bestIdx] += b;
            colorCnt[bestIdx]++;

            const mv = matVotes[bestIdx];
            if (surfType === 1) mv.brick += 3;
            else if (surfType === 2 || (v > 0.01 && b > r * 1.15)) mv.glass += 3;
            else if (surfType === 4) mv.roof += 4;
            else mv.concrete += 1;
            if (v > 0.01) mv.glass += 1.2; // windowed facade produces glass shards too!
          }
        }
      }

      let gBrick = 0, gGlass = 0, gConc = 0;
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        if (colorCnt[i] > 0) {
          const ar = colorSumR[i] / colorCnt[i];
          const ag = colorSumG[i] / colorCnt[i];
          const ab = colorSumB[i] / colorCnt[i];
          // Lift overly dark spandrel/shadow averages into sunlit masonry/concrete tone
          const lum = ar * 0.3 + ag * 0.59 + ab * 0.11;
          const lift = lum < 0.52 ? 0.64 / max(0.24, lum) : 1.06;
          c.color = rgbToHex(min(0.93, ar * lift), min(0.92, ag * lift), min(0.91, ab * lift));
          rec.wallColor = c.color;
        } else {
          c.color = rec.wallColor;
        }
        const mv = matVotes[i];
        if (c.isRoof && mv.roof >= 1) { c.material = 'roof'; rec.roofColor = c.color; }
        else if (mv.glass > mv.brick && mv.glass > mv.concrete * 1.4) { c.material = 'glass'; gGlass++; }
        else if (mv.brick > mv.concrete) { c.material = 'brick'; gBrick++; }
        else { c.material = 'concrete'; gConc++; }
      }
      rec.dominantMat = gGlass > gBrick && gGlass > gConc ? 'glass' : gBrick > gConc ? 'brick' : 'concrete';
      rec.cells = cells;
      rec.totalCells = cells.length;
      rec.aliveCells = cells.length;
    }

    // Remove a cell's triangles from GPU VBO + static collider + clear ground walk mask patch
    function clearCellsGeometryAndColliders(rec, cellIndices) {
      const geom = ctx.getGeometry();
      const collapseZ = rec.z0 - 3.5;
      let minVert = Infinity, maxVert = -1;
      const clearedGroundCells = [];

      for (let k = 0; k < cellIndices.length; k++) {
        const c = rec.cells[cellIndices[k]];
        if (!c || !c.alive) continue;
        c.alive = false;
        c.hp = 0;
        rec.aliveCells--;
        totalCellsDestroyed++;

        if (c.rimVisual) {
          physics.removeStaticVisual(c.rimVisual);
          c.rimVisual = null;
        }
        if (c.colHandle != null) {
          physics.removeBuildingCellCollider(rec.id, c.colHandle);
          c.colHandle = null;
        }
        if (c.isGround) clearedGroundCells.push(c);

        const tris = c.tris;
        for (let t = 0; t < tris.length; t++) {
          const i = tris[t];
          geom[i] = rec.cx; geom[i + 1] = rec.cy; geom[i + 2] = collapseZ;
          geom[i + 9] = rec.cx; geom[i + 10] = rec.cy; geom[i + 11] = collapseZ;
          geom[i + 18] = rec.cx; geom[i + 19] = rec.cy; geom[i + 20] = collapseZ;
          if (i < minVert) minVert = i;
          if (i + 27 > maxVert) maxVert = i + 27;
        }
      }

      if (maxVert > minVert) {
        ctx.syncMapSlice(minVert, maxVert);
        ctx.syncWalkBuildings(minVert, maxVert);
      }

      // Fast dirty-rect walk mask update ONLY for newly opened ground-level cells!
      if (clearedGroundCells.length > 0 && ctx.onCellsCleared) {
        ctx.onCellsCleared(rec.place, clearedGroundCells);
      }

      // Add jagged exposed fracture rim & rebar visual liners on surviving boundary neighbors!
      for (let k = 0; k < cellIndices.length; k++) {
        const c = rec.cells[cellIndices[k]];
        for (let n = 0; n < c.neighbors.length; n++) {
          const nb = rec.cells[c.neighbors[n]];
          if (!nb.alive || nb.rimVisual) continue;
          const dx = c.x - nb.x, dy = c.y - nb.y, dz = c.z - nb.z;
          const protoId = nb.material === 'concrete'
            ? PROTO.REBAR_START + (nb.idx % PROTO.REBAR_COUNT)
            : PROTO.MASONRY_START + (nb.idx % PROTO.MASONRY_COUNT);
          const q = physics.axisAngleToQuat(0, 0, 1, (nb.r || 0) * RAD + (nb.idx % 5) * 0.22);
          nb.rimVisual = physics.addStaticVisual({
            tag: 'rim',
            placeId: rec.id,
            protoId,
            x: nb.x + dx * 0.34,
            y: nb.y + dy * 0.34,
            z: nb.z + dz * 0.34,
            sx: min(nb.w * 0.44, 2.2),
            sy: min(nb.l * 0.44, 2.2),
            sz: min(nb.h * 0.42, 2.0),
            qx: q.x, qy: q.y, qz: q.z, qw: q.w,
            rgb: physics.hexToRgb(varyHex(nb.color, 0.72)),
            faceTypeOverride: 1, // exposed fractured concrete/brick interior!
            emissive: 0
          });
        }
      }

      rec.destroyedRatio = rec.totalCells > 0 ? (rec.totalCells - rec.aliveCells) / rec.totalCells : 1;
      if (!rec.destroyed && (rec.aliveCells <= 0 || rec.destroyedRatio >= 0.86)) {
        rec.destroyed = true;
        rec.destroyedRatio = 1;
        // Collapse any straggling tiny residual cells so building registers cleanly collapsed
        if (rec.aliveCells > 0) {
          const rem = [];
          for (let i = 0; i < rec.cells.length; i++) if (rec.cells[i].alive) rem.push(i);
          if (rem.length) {
            clearCellsGeometryAndColliders(rec, rem);
            spawnCellVoronoiShards(rec, rem, [rec.cx, rec.cy, rec.cz], 10, 'collapse');
          }
        }
        physics.clearStaticVisualsByTag('rim', rec.id);
        for (const s of rec.slices) s.destroyed = true;
        destroyedCount++;
        if (ctx.onBuildingDestroyed) ctx.onBuildingDestroyed(rec.place, rec);
        ctx.toastWalk(`${rec.name} 彻底坍塌！（已毁 ${destroyedCount}/${totalDestructible}）`, 2400);
      }

      if (listeners.onBuildingProgress) listeners.onBuildingProgress(rec);
    }

    // Spawn material-matched 3D Voronoi polyhedral shards from destroyed cells!
    function spawnCellVoronoiShards(rec, cellIndices, impactPt, blastPower, mode = 'impact', extraVel = null) {
      if (!cellIndices.length || !physics.available) return;
      const [ix, iy, iz] = impactPt;
      const isGlassBuilding = rec.dominantMat === 'glass';
      // Scale total shard count smartly so single-hole punches look super rich AND huge collapses stay 60fps
      const shardsPerCell = cellIndices.length <= 4 ? 4 : cellIndices.length <= 14 ? 2.4 : cellIndices.length <= 36 ? 1.5 : 1.05;
      let totalBudget = clamp(round(cellIndices.length * shardsPerCell), 6, 68);
      let glassBudget = clamp(round(cellIndices.length * (isGlassBuilding ? 2.2 : 0.9)), 2, 24);

      for (let k = 0; k < cellIndices.length; k++) {
        const c = rec.cells[cellIndices[k]];
        const dx = c.x - ix, dy = c.y - iy, dz = c.z - iz;
        const dist = hypot(dx, dy, dz) || 1;
        const near = clamp(1 - dist / max(16, rec.bw * 0.55), 0, 1);

        // 1. Primary irregular Voronoi polyhedral chunks (radial density gradient!)
        const pieces = max(1, round(totalBudget / max(1, cellIndices.length - k)));
        totalBudget = max(0, totalBudget - pieces);
        const distSpecs = global.VoronoiShapes.radialFractureDistribution(
          impactPt,
          { cx: c.x, cy: c.y, cz: c.z, w: c.w, l: c.l, h: c.h },
          pieces,
          c.material
        );

        for (let p = 0; p < distSpecs.length; p++) {
          const sp = distSpecs[p];
          const wx = c.x + sp.localPos[0], wy = c.y + sp.localPos[1], wz = c.z + sp.localPos[2];
          const [hx, hy, hz] = sp.halfExtents;
          const vol = hx * hy * hz * 8;
          const col = varyHex(c.color, (0.82 + Math.random() * 0.28) * (1 - near * 0.25));

          const push = blastPower * (0.28 + 0.85 * near);
          const vx = (dx / dist) * push + (extraVel ? extraVel[0] : 0) + (Math.random() - 0.5) * 6;
          const vy = (dy / dist) * push + (extraVel ? extraVel[1] : 0) + (Math.random() - 0.5) * 6;
          const vz = (dz / dist) * push * 0.45 + (extraVel ? extraVel[2] : 0) + 1.5 + near * 6 + Math.random() * 4;

          const isHeavy = vol > 6.5;
          physics.spawnBody({
            protoId: sp.protoId,
            pos: [wx, wy, max(ctx.terrainZ(wx, wy) + hz + 0.15, wz)],
            quat: physics.axisAngleToQuat(0, 0, 1, (c.r || 0) * RAD),
            sx: hx, sy: hy, sz: hz,
            vel: [vx, vy, vz],
            angVel: [(Math.random() - 0.5) * 5.5, (Math.random() - 0.5) * 5.5, (Math.random() - 0.5) * 5.5],
            mass: clamp(vol * 2.1, 8, 380),
            color: col,
            emissive: mode === 'laser' && near > 0.55 ? 0.85 : 0,
            kind: 'debris',
            material: c.material,
            fromPlaceId: rec.id,
            canRefracture: isHeavy,
            refractureLevel: 0,
            damageScale: isHeavy ? 0.72 : 0.25,
            forceThreshold: isHeavy ? 420 : 99999
          });
        }

        // 2. Material-specific GLASS SHARD spray (when exterior facade / glass curtain wall fractures!)
        if ((c.material === 'glass' || c.isExterior) && glassBudget > 0) {
          const gCount = min(glassBudget, c.material === 'glass' ? 3 : 1);
          glassBudget -= gCount;
          for (let g = 0; g < gCount; g++) {
            const gSp = blastPower * (0.65 + Math.random() * 0.75);
            physics.spawnBody({
              protoId: PROTO.GLASS_START + (g & 1),
              pos: [c.x + (Math.random() - 0.5) * c.w * 0.6, c.y + (Math.random() - 0.5) * c.l * 0.6, c.z + (Math.random() - 0.5) * c.h * 0.5],
              sx: 0.45 + Math.random() * 0.65,
              sy: 0.45 + Math.random() * 0.65,
              sz: 0.14,
              vel: [(dx / dist) * gSp + (Math.random() - 0.5) * 9, (dy / dist) * gSp + (Math.random() - 0.5) * 9, 2 + Math.random() * 8],
              angVel: [(Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14],
              mass: 3,
              color: 0x62a8c8,
              faceTypeOverride: 3,
              kind: 'debris',
              material: 'glass',
              fromPlaceId: rec.id,
              maxAge: 75
            });
          }
          // Sparkling cyan glass glint particles
          physics.spawnParticles(c.x, c.y, c.z, c.material === 'glass' ? 6 : 2, 0xbef2ff, {
            kind: 3, speed: 15, size: 0.55, life: 0.9, spread: max(c.w, c.l) * 0.6
          });
        }
      }

      // Volumetric billowing dust cloud tailored to building material (brick red dust vs concrete grey!)
      const dustCol = rec.dominantMat === 'brick'
        ? 0xc48b74
        : varyHex(rec.wallColor, 1.06);
      const dustCount = clamp(round(10 + cellIndices.length * 1.4), 10, 48);
      physics.spawnParticles(ix, iy, max(rec.z0 + 1.2, iz), dustCount, dustCol, {
        kind: 0, speed: 8 + min(10, blastPower * 0.35), size: 1.8 + min(2.4, cellIndices.length * 0.08),
        life: 2.2 + min(1.8, cellIndices.length * 0.04), spread: min(16, 2.5 + sqrt(cellIndices.length) * 1.6),
        alpha: 0.48
      });
    }

    // REAL-TIME BFS STRUCTURAL CONNECTIVITY & CANTILEVER TOPPLE ENGINE!
    // Finds any cells disconnected from ground anchors OR cantilevered over blown-out support columns,
    // and topples them realistically as heavy coherent slabs that SECONDARY-SHATTER on impact!
    function evaluateStressGraph(rec, impactPt, blastPower) {
      if (!rec.activated || rec.destroyed || rec.aliveCells <= 0) return;

      const cells = rec.cells;
      const visited = new Uint8Array(cells.length);
      const queue = [];

      // Seed BFS from all intact ground-anchored cells
      for (let i = 0; i < cells.length; i++) {
        if (cells[i].alive && cells[i].isGround) {
          visited[i] = 1;
          queue.push(i);
        }
      }

      let head = 0;
      while (head < queue.length) {
        const cur = cells[queue[head++]];
        const nbs = cur.neighbors;
        for (let k = 0; k < nbs.length; k++) {
          const ni = nbs[k];
          if (!visited[ni] && cells[ni].alive) {
            visited[ni] = 1;
            queue.push(ni);
          }
        }
      }

      // Also check CANTILEVER SHEAR OVERLOAD:
      // If a story has far fewer supported columns below it (< 36% ground support ratio), shear off unsupported overhang!
      let aliveGroundCount = 0, totalGroundCount = 0;
      let gxSum = 0, gySum = 0;
      for (let i = 0; i < cells.length; i++) {
        if (cells[i].isGround) {
          totalGroundCount++;
          if (cells[i].alive) {
            aliveGroundCount++;
            gxSum += cells[i].x;
            gySum += cells[i].y;
          }
        }
      }
      const supportRatio = totalGroundCount > 0 ? aliveGroundCount / totalGroundCount : 1;
      const pivotX = aliveGroundCount > 0 ? gxSum / aliveGroundCount : rec.cx;
      const pivotY = aliveGroundCount > 0 ? gySum / aliveGroundCount : rec.cy;

      const detached = [];
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        if (!c.alive) continue;
        if (!visited[i]) {
          detached.push(i);
          continue;
        }
        // Cantilever failure: if >62% of ground columns are gone, upper structure loses equilibrium & topples!
        if (supportRatio < 0.38 && !c.isGround) {
          detached.push(i);
        }
      }

      if (!detached.length) return;

      // Compute island centroid & realistic toppling direction (leaning AWAY from remaining ground pivot!)
      let icx = 0, icy = 0, icz = 0;
      for (let k = 0; k < detached.length; k++) {
        const c = cells[detached[k]];
        icx += c.x; icy += c.y; icz += c.z;
      }
      icx /= detached.length; icy /= detached.length; icz /= detached.length;

      let leanX = icx - pivotX, leanY = icy - pivotY;
      let leanLen = hypot(leanX, leanY);
      if (leanLen < 0.5) {
        leanX = icx - impactPt[0];
        leanY = icy - impactPt[1];
        leanLen = hypot(leanX, leanY) || 1;
      }
      leanX /= leanLen; leanY /= leanLen;

      clearCellsGeometryAndColliders(rec, detached);

      // Spawn large coherent heavy slabs that TILT & TOPPLE together, then SECONDARY-SHATTER on impact!
      const toppleBudget = clamp(round(detached.length * 0.72), 4, 34);
      const stride = max(1, floor(detached.length / toppleBudget));
      for (let k = 0; k < detached.length; k += stride) {
        const c = cells[detached[k]];
        const heightGain = clamp((c.z - rec.z0) / max(6, rec.bh), 0.1, 1.0);
        const toppleSpeed = (3.5 + heightGain * 11.5) + min(8, blastPower * 0.25);
        const protoId = c.isRoof
          ? PROTO.ROOF
          : c.material === 'glass'
            ? PROTO.GLASS_START + (c.idx & 1)
            : PROTO.REBAR_START + (c.idx % PROTO.REBAR_COUNT);
        const hx = min(5.5, c.w * 0.52), hy = min(5.5, c.l * 0.52), hz = min(4.8, c.h * 0.52);
        physics.spawnBody({
          protoId,
          pos: [c.x, c.y, c.z],
          quat: physics.axisAngleToQuat(0, 0, 1, (c.r || 0) * RAD),
          sx: hx, sy: hy, sz: hz,
          vel: [leanX * toppleSpeed + (Math.random() - 0.5) * 2.5, leanY * toppleSpeed + (Math.random() - 0.5) * 2.5, -1.5 - Math.random() * 2],
          angVel: [-leanY * 1.4, leanX * 1.4, (Math.random() - 0.5) * 0.8],
          mass: clamp(hx * hy * hz * 14, 45, 520),
          color: varyHex(c.color, 0.92 + Math.random() * 0.14),
          kind: 'debris',
          material: c.material,
          fromPlaceId: rec.id,
          canRefracture: true, // WILL SHATTER INTO SMALLER SHARDS WHEN IT HITS GROUND OR ANOTHER BUILDING!
          refractureLevel: 0,
          damageScale: 1.15,
          forceThreshold: 360
        });
      }

      // Billowing structural collapse dust cloud along the shear line
      const dustCol = rec.dominantMat === 'brick' ? 0xc2866e : varyHex(rec.wallColor, 1.05);
      physics.spawnParticles(icx, icy, icz, clamp(16 + detached.length, 16, 48), dustCol, {
        kind: 0, speed: 9, size: 2.6, life: 2.8, spread: min(18, sqrt(detached.length) * 2.6), alpha: 0.52
      });
      audio.playCollapse(clamp(detached.length / 22, 0.5, 1.5));
      const pPos = ctx.getPlayerPos ? ctx.getPlayerPos() : null;
      if (pPos && ctx.isWalkActive()) {
        const d = hypot(pPos[0] - icx, pPos[1] - icy);
        if (d < 160) addShake(clamp(1.05 - d / 160, 0.15, 0.95));
      }
    }

    // SECONDARY RE-FRACTURE: Large tumbling debris slams into ground or neighbor -> splits into 4-6 jagged Voronoi shards!
    function refractureEntry(entry, contactPt, forceMag) {
      if (!entry.canRefracture || entry.refractureLevel >= 1) return;
      entry.canRefracture = false;
      entry.refractureLevel++;
      const pos = entry.rb.translation();
      const vel = entry.rb.linvel();
      const idx = physics.dynamicEntries.indexOf(entry);
      if (idx < 0) return;

      const subCount = clamp(round(3 + min(3, forceMag / 1400)), 3, 6);
      const col = entry.hexColor;
      const mat = entry.material;
      const sx = entry.sx, sy = entry.sy, sz = entry.sz;
      const fromId = entry.fromPlaceId;

      physics.removeDynamicAt(idx);

      for (let k = 0; k < subCount; k++) {
        const th = (k / subCount) * PI * 2 + Math.random() * 0.5;
        const sc = 0.46 + Math.random() * 0.24;
        const nhx = max(0.32, sx * sc), nhy = max(0.32, sy * sc), nhz = max(0.28, sz * sc);
        const burst = 5 + min(12, sqrt(forceMag) * 0.16);
        const pId = mat === 'glass'
          ? PROTO.GLASS_START + (k & 1)
          : PROTO.MASONRY_START + floor(Math.random() * PROTO.MASONRY_COUNT);
        physics.spawnBody({
          protoId: pId,
          pos: [pos.x + cos(th) * sx * 0.45, pos.y + sin(th) * sy * 0.45, max(ctx.terrainZ(pos.x, pos.y) + nhz + 0.15, pos.z + (Math.random() - 0.3) * sz * 0.5)],
          sx: nhx, sy: nhy, sz: nhz,
          vel: [vel.x * 0.4 + cos(th) * burst, vel.y * 0.4 + sin(th) * burst, max(2.5, abs(vel.z) * 0.28 + 3 + Math.random() * 5)],
          angVel: [(Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9],
          mass: max(6, nhx * nhy * nhz * 14),
          color: varyHex(col, 0.85 + Math.random() * 0.22),
          kind: 'debris',
          material: mat,
          fromPlaceId: fromId,
          canRefracture: false,
          refractureLevel: 1
        });
      }

      physics.spawnParticles(pos.x, pos.y, pos.z, 10, varyHex(col, 1.08), {
        kind: 0, speed: 7, size: 1.6, life: 1.7, spread: max(sx, sy), alpha: 0.44
      });
      const now = performance.now();
      if (now - lastImpactSfxAt > 85) {
        audio.playMaterialImpact(mat, clamp(forceMag / 2200, 0.35, 1.0));
        lastImpactSfxAt = now;
      }
    }

    // Apply localized spatial damage to cells within radius of impactPt!
    function damageAtPoint(placeId, impactPt, radius, maxDamage, blastPower = 16, mode = 'impact', fromChain = false) {
      const rec = buildings.get(placeId);
      if (!rec || rec.destroyed) return false;
      activateBuilding(rec);

      const [ix, iy, iz] = impactPt;
      const destroyedNow = [];
      const damagedNow = [];
      const rEff = max(2.8, radius);

      for (let i = 0; i < rec.cells.length; i++) {
        const c = rec.cells[i];
        if (!c.alive) continue;
        // Distance from impact point to cell box surface (so large cells get hit accurately!)
        const dx = max(0, abs(c.x - ix) - c.w * 0.45);
        const dy = max(0, abs(c.y - iy) - c.l * 0.45);
        const dz = max(0, abs(c.z - iz) - c.h * 0.45);
        const d = hypot(dx, dy, dz);
        if (d > rEff) continue;

        const falloff = 1 - (d / rEff) * 0.72;
        const dmg = maxDamage * falloff;
        c.hp -= dmg;
        if (c.hp <= 0) destroyedNow.push(i);
        else damagedNow.push(c);
      }

      // Guarantee at least the single closest cell takes hit damage on direct projectile strike
      if (!destroyedNow.length && !damagedNow.length) {
        let bestIdx = -1, bestD = Infinity;
        for (let i = 0; i < rec.cells.length; i++) {
          const c = rec.cells[i];
          if (!c.alive) continue;
          const d = hypot(c.x - ix, c.y - iy, c.z - iz);
          if (d < bestD) { bestD = d; bestIdx = i; }
        }
        if (bestIdx >= 0) {
          const c = rec.cells[bestIdx];
          c.hp -= maxDamage;
          if (c.hp <= 0) destroyedNow.push(bestIdx);
          else damagedNow.push(c);
        }
      }

      lastDamagedId = rec.id;
      lastDamagedAt = performance.now();

      // Scorch surviving near-impact triangles for realistic blast bruising!
      if (damagedNow.length > 0) {
        const geom = ctx.getGeometry();
        let minV = Infinity, maxV = -1;
        for (let k = 0; k < damagedNow.length; k++) {
          const c = damagedNow[k];
          const dark = clamp(0.52 + 0.45 * (c.hp / c.maxHp), 0.45, 0.94);
          for (let t = 0; t < c.tris.length; t++) {
            const vi = c.tris[t];
            for (let v = 0; v < 27; v += 9) {
              geom[vi + v + 3] *= dark;
              geom[vi + v + 4] *= dark * 0.97;
              geom[vi + v + 5] *= dark * 0.94;
            }
            if (vi < minV) minV = vi;
            if (vi + 27 > maxV) maxV = vi + 27;
          }
        }
        if (maxV > minV) {
          ctx.syncMapSlice(minV, maxV);
          ctx.syncWalkBuildings(minV, maxV);
        }
      }

      if (destroyedNow.length > 0) {
        clearCellsGeometryAndColliders(rec, destroyedNow);
        spawnCellVoronoiShards(rec, destroyedNow, impactPt, blastPower, mode);
        // Check structural connectivity & cantilever topple!
        evaluateStressGraph(rec, impactPt, blastPower);
        if (fromChain && listeners.onChainHit) listeners.onChainHit(rec, destroyedNow.length);

        const now = performance.now();
        if (now - lastImpactSfxAt > 65) {
          audio.playMaterialImpact(rec.dominantMat, clamp(destroyedNow.length / 6, 0.45, 1.0));
          lastImpactSfxAt = now;
        }
        if (destroyedNow.length >= 6) physics.triggerHitstop(0.025);
      } else {
        physics.spawnParticles(ix, iy, iz, 8, rec.wallColor, { kind: 0, speed: 6, size: 1.0, life: 1.1 });
        audio.playMaterialImpact(rec.dominantMat, 0.4);
      }

      updateDestructionHud();
      if (!ctx.isWalkActive()) ctx.paintMap();
      return destroyedNow.length > 0;
    }

    // ARBITRARY 3D LASER PLANE SLICING (Slices building cleanly along any angled plane!)
    function sliceBuildingByPlane(placeId, planePoint, planeNormal) {
      const rec = buildings.get(placeId);
      if (!rec || rec.destroyed) return false;
      activateBuilding(rec);

      // Ensure normal points upward (+Z) so the upper half slides & falls off!
      let nx = planeNormal[0], ny = planeNormal[1], nz = planeNormal[2];
      const nl = hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }

      const seamCells = [];
      const upperCells = [];
      const seamThick = max(2.2, min(4.2, rec.bh * 0.10));

      for (let i = 0; i < rec.cells.length; i++) {
        const c = rec.cells[i];
        if (!c.alive) continue;
        const sd = (c.x - planePoint[0]) * nx + (c.y - planePoint[1]) * ny + (c.z - planePoint[2]) * nz;
        if (abs(sd) < seamThick) seamCells.push(i);
        else if (sd >= seamThick) upperCells.push(i);
      }

      if (!seamCells.length && !upperCells.length) return false;

      // 1. Vaporize the cut seam into glowing orange-hot sparks & plasma dust!
      if (seamCells.length) {
        clearCellsGeometryAndColliders(rec, seamCells);
        spawnCellVoronoiShards(rec, seamCells, planePoint, 11, 'laser');
        for (let k = 0; k < seamCells.length; k++) {
          const c = rec.cells[seamCells[k]];
          physics.spawnParticles(c.x, c.y, c.z, 6, 0xff6e24, { kind: 2, speed: 15, size: 0.55, life: 0.9, spread: c.w * 0.6 });
          physics.spawnParticles(c.x, c.y, c.z, 3, 0xffa838, { kind: 1, speed: 5, size: 1.4, life: 0.55 });
        }
      }

      // 2. Detach ENTIRE upper half above the cut plane with tangential slide velocity along the slope!
      if (upperCells.length) {
        // Compute downhill tangent vector along cut plane
        let slideX = nx * nz, slideY = ny * nz, slideZ = -(nx * nx + ny * ny);
        const sl = hypot(slideX, slideY, slideZ);
        if (sl > 0.08) {
          slideX = (slideX / sl) * 11;
          slideY = (slideY / sl) * 11;
          slideZ = (slideZ / sl) * 11;
        } else {
          // Pure horizontal cut: give dramatic lateral slide + tilt!
          slideX = 7.5; slideY = 4.5; slideZ = -0.5;
        }
        clearCellsGeometryAndColliders(rec, upperCells);
        const topBudget = clamp(round(upperCells.length * 0.8), 6, 40);
        const stride = max(1, floor(upperCells.length / topBudget));
        for (let k = 0; k < upperCells.length; k += stride) {
          const c = rec.cells[upperCells[k]];
          const hx = min(5.5, c.w * 0.52), hy = min(5.5, c.l * 0.52), hz = min(4.8, c.h * 0.52);
          physics.spawnBody({
            protoId: c.isRoof ? PROTO.ROOF : PROTO.REBAR_START + (c.idx % PROTO.REBAR_COUNT),
            pos: [c.x, c.y, c.z],
            quat: physics.axisAngleToQuat(0, 0, 1, (c.r || 0) * RAD),
            sx: hx, sy: hy, sz: hz,
            vel: [slideX + (Math.random() - 0.5) * 2, slideY + (Math.random() - 0.5) * 2, slideZ],
            angVel: [-slideY * 0.14, slideX * 0.14, (Math.random() - 0.5) * 0.5],
            mass: clamp(hx * hy * hz * 14, 40, 480),
            color: varyHex(c.color, 0.94),
            emissive: 0.25,
            kind: 'debris',
            material: c.material,
            fromPlaceId: rec.id,
            canRefracture: true,
            refractureLevel: 0,
            damageScale: 1.25,
            forceThreshold: 340
          });
        }
      }

      evaluateStressGraph(rec, planePoint, 10);
      audio.playLaserSlice();
      addShake(0.45);
      lastDamagedId = rec.id;
      lastDamagedAt = performance.now();
      updateDestructionHud();
      if (!ctx.isWalkActive()) ctx.paintMap();
      return true;
    }

    // Radial 3D explosion damaging ALL buildings in blast radius (localized cell-by-cell!)
    function detonate(x, y, z, radius = 26, maxDamage = 260, blastForce = 1100) {
      physics.applyBlastImpulse(x, y, z, radius * 1.45, blastForce);
      audio.playExplosion(clamp(radius / 26, 0.75, 1.5));

      // Fiery volumetric blast fireball + rising smoke plume + flying embers!
      physics.spawnParticles(x, y, z + 0.8, 22, 0xff7e24, { kind: 1, speed: 18, size: 2.4, life: 0.75, spread: 2.2 });
      physics.spawnParticles(x, y, z + 1.4, 26, 0x7e776f, { kind: 0, speed: 11, size: 3.0, life: 2.4, spread: 3.5, alpha: 0.54 });
      physics.spawnParticles(x, y, z + 0.6, 24, 0xffd252, { kind: 2, speed: 28, size: 0.55, life: 1.1, spread: 1.5 });

      const pPos = ctx.getPlayerPos ? ctx.getPlayerPos() : null;
      if (pPos && ctx.isWalkActive()) {
        const dp = hypot(pPos[0] - x, pPos[1] - y);
        if (dp < radius * 4.5) addShake(clamp(1.1 - dp / (radius * 4.5), 0.15, 0.98));
      }

      for (const rec of buildings.values()) {
        if (rec.destroyed) continue;
        const cx = clamp(x, rec.x0, rec.x1), cy = clamp(y, rec.y0, rec.y1), cz = clamp(z, rec.z0, rec.z1);
        const d = hypot(cx - x, cy - y, cz - z);
        if (d <= radius) {
          const falloff = 1 - (d / radius) * 0.65;
          damageAtPoint(rec.id, [x, y, z], radius * 0.92, maxDamage * falloff, 14 + falloff * 18, 'explosion', false);
        }
      }
    }

    // Wire Rapier3D Contact & Force Events -> Direct Impact, Explosive Detonation, Secondary Re-Fracture & Chain Reactions!
    physics.hooks.onContact = (m1, m2, forceMag) => {
      // Normalize so A is dynamic entry if present
      let dyn = m1.entry || null, other = m2;
      if (!dyn && m2.entry) { dyn = m2.entry; other = m1; }
      if (!dyn) return;

      const pos = dyn.rb.translation();
      const pt = [pos.x, pos.y, pos.z];

      // 1. Explosive projectiles / meteors detonate on first solid impact
      if (dyn.explosive && !dyn.detonated && forceMag > 40) {
        dyn.detonated = true;
        detonate(pt[0], pt[1], pt[2], dyn.blastRadius || 28, dyn.blastDamage || 260, dyn.blastForce || 1150);
        if (dyn.kind === 'explosive') {
          const idx = physics.dynamicEntries.indexOf(dyn);
          if (idx >= 0) physics.removeDynamicAt(idx);
        }
        return;
      }

      // 2. Dynamic body striking an intact building or structural cell!
      if (other.kind === 'building' || other.kind === 'cell') {
        const targetId = other.placeId;
        if (dyn.kind === 'debris' && dyn.fromPlaceId === targetId) return;
        const speed = hypot(dyn.rb.linvel().x, dyn.rb.linvel().y, dyn.rb.linvel().z);
        const minSpeed = dyn.kind === 'debris' ? 7.5 : 4.5;
        if (speed < minSpeed && forceMag < 380) return;

        const isChain = dyn.kind === 'debris';
        const rad = dyn.kind === 'wrecking' ? 11.5 : dyn.kind === 'boulder' ? 14 : dyn.kind === 'cannonball' ? 6.8 : 5.5;
        const dmg = clamp((speed * sqrt(max(10, dyn.mass)) * 0.62 + forceMag * 0.05) * dyn.damageScale, 35, 380);
        damageAtPoint(targetId, pt, rad, dmg, clamp(speed * 0.45, 10, 26), 'impact', isChain);

        // If a heavy falling debris slab slammed into a neighbor, also secondary-shatter the slab!
        if (dyn.canRefracture && forceMag > 450) {
          refractureEntry(dyn, pt, forceMag);
        }
        return;
      }

      // 3. Heavy tumbling slab slamming into ground or another heavy rigid body -> Secondary Re-Fracture!
      if (dyn.canRefracture && forceMag > 480) {
        refractureEntry(dyn, pt, forceMag);
      } else if (forceMag > 260 && dyn.kind !== 'debris') {
        const now = performance.now();
        if (now - lastImpactSfxAt > 110) {
          audio.playMaterialImpact(dyn.material, clamp(forceMag / 1600, 0.2, 0.7));
          lastImpactSfxAt = now;
        }
      }
    };

    // Gravity Singularity rips structural cells off nearby buildings into the vortex!
    physics.hooks.onSingularityTick = (s, isSupernova) => {
      if (isSupernova) {
        detonate(s.x, s.y, s.z, s.radius * 0.72, 280, 1450);
        audio.playBlackHole('nova');
        return;
      }
      for (const rec of buildings.values()) {
        if (rec.destroyed) continue;
        const cx = clamp(s.x, rec.x0, rec.x1), cy = clamp(s.y, rec.y0, rec.y1), cz = clamp(s.z, rec.z0, rec.z1);
        const d = hypot(cx - s.x, cy - s.y, cz - s.z);
        if (d < s.radius * 0.72) {
          damageAtPoint(rec.id, [cx, cy, cz], 8.5, 120, 6, 'vortex', false);
        }
      }
    };

    // Grapple/Winch tether rips building cells inward along cable tension!
    physics.hooks.onTetherSnap = (t, pA, pB, dirAB) => {
      if (t.a.placeId != null) damageAtPoint(t.a.placeId, pA, 6.2, 72, 9, 'impact', false);
      if (t.b.placeId != null) damageAtPoint(t.b.placeId, pB, 6.2, 72, 9, 'impact', false);
    };

    // Seismic Campus Quake shears ground-floor cells as shockwave ring passes through buildings!
    physics.hooks.onQuakePulse = (q, waveAmp) => {
      for (const rec of buildings.values()) {
        if (rec.destroyed || q.damagedIds.has(rec.id)) continue;
        const d = hypot(rec.cx - q.x, rec.cy - q.y);
        if (abs(d - q.radius) < 16) {
          q.damagedIds.add(rec.id);
          // Tall buildings resonate harder and shear along their lower base!
          const resonance = clamp(rec.bh / 22, 0.55, 2.2) * waveAmp;
          if (resonance > 0.65) {
            const hitX = rec.cx + (Math.random() - 0.5) * rec.bw * 0.5;
            const hitY = rec.cy + (Math.random() - 0.5) * rec.bl * 0.5;
            damageAtPoint(rec.id, [hitX, hitY, rec.z0 + 3.2], 9.5 * resonance, 145 * resonance, 11, 'quake', false);
          }
        }
      }
    };

    physics.hooks.onCampusReset = (solidsByOwner) => {
      initCampus(solidsByOwner);
    };

    // 1-Click Full Campus Reconstruction!
    function rebuildAll() {
      const geom = ctx.getGeometry();
      const facadeEnd = ctx.getFacadeEnd();
      if (intactFacade && geom && facadeEnd) {
        geom.set(intactFacade, 0);
        ctx.syncMapSlice(0, facadeEnd);
        ctx.syncWalkBuildings(0, facadeEnd);
      }

      physics.clearAllDynamic();

      for (const rec of buildings.values()) {
        if (rec.activated || rec.destroyed) {
          physics.removeBuildingColliders(rec.id);
          for (const s of rec.intactSolids) physics.addBuildingSolidCollider(s);
        }
        rec.activated = false;
        rec.cells = [];
        rec.aliveCells = 0;
        rec.totalCells = 0;
        rec.destroyedRatio = 0;
        rec.destroyed = false;
        for (const s of rec.slices) s.destroyed = false;
      }

      destroyedCount = 0;
      totalCellsDestroyed = 0;
      lastDamagedId = -1;
      shakePower = 0;

      if (ctx.onCampusRebuilt) ctx.onCampusRebuilt();
      updateDestructionHud();
      updateTargetHud(null);
      ctx.toastWalk('校园建筑与废墟已全部无损重建', 1800);
      if (ctx.isWalkActive()) ctx.requestWalk();
      else ctx.paintMap();
    }

    function getBuildingStatus(place) {
      if (!place) return null;
      return buildings.get(ctx.parentSite(place).id) || null;
    }

    function isDestroyed(place) {
      if (!place) return false;
      const rec = buildings.get(ctx.parentSite(place).id);
      return !!(rec && rec.destroyed);
    }

    function getDestroyedGroundCells() {
      const out = [];
      for (const rec of buildings.values()) {
        if (!rec.activated) continue;
        for (let i = 0; i < rec.cells.length; i++) {
          const c = rec.cells[i];
          if (!c.alive && c.isGround) out.push(c);
        }
      }
      return out;
    }

    function updateTargetHud(aimPlace) {
      const box = document.getElementById('walkTargetHp');
      if (!box) return;
      if (!physics.modeActive) { box.hidden = true; return; }
      let rec = aimPlace ? getBuildingStatus(aimPlace) : null;
      if (!rec && lastDamagedId >= 0 && performance.now() - lastDamagedAt < 3800) {
        rec = buildings.get(lastDamagedId) || null;
      }
      if (!rec) { box.hidden = true; return; }

      box.hidden = false;
      const pct = rec.destroyed ? 0 : clamp(round((1 - rec.destroyedRatio) * 100), 1, 100);
      const nameEl = document.getElementById('walkTargetName');
      const pctEl = document.getElementById('walkTargetPct');
      const fillEl = document.getElementById('walkTargetFill');
      const matTag = rec.dominantMat === 'glass' ? '玻璃幕墙' : rec.dominantMat === 'brick' ? '砖砌结构' : '钢筋混凝土';
      if (nameEl) nameEl.textContent = `${rec.name} · ${matTag}`;
      if (pctEl) pctEl.textContent = rec.destroyed ? '已坍塌' : `完整 ${pct}%`;
      if (fillEl) {
        fillEl.style.transform = `scaleX(${pct / 100})`;
        fillEl.style.background = pct > 60 ? '#6ad49e' : pct > 28 ? '#f2ae4b' : '#e64d3b';
      }
    }

    function updateDestructionHud() {
      const s1 = document.getElementById('walkPhysStats');
      if (s1) s1.textContent = `毁楼 ${destroyedCount}/${totalDestructible} · 单元 ${totalCellsDestroyed}`;
      const s2 = document.getElementById('mapPhysStats');
      if (s2) s2.textContent = `毁楼 ${destroyedCount}/${totalDestructible} · 碎片 ${physics.dynamicEntries.length + physics.perf.bakedCount}`;
    }

    physics.hooks.onHudUpdate = updateDestructionHud;

    function getDestroyedRecords() {
      const out = [];
      for (const rec of buildings.values()) if (rec.destroyed) out.push(rec);
      return out;
    }

    return {
      initCampus,
      activateBuilding,
      damageAtPoint,
      sliceBuildingByPlane,
      detonate,
      rebuildAll,
      getBuildingStatus,
      isDestroyed,
      getDestroyedRecords,
      getDestroyedGroundCells,
      updateTargetHud,
      sampleShake,
      addShake,
      listeners,
      get buildings() { return buildings; },
      get destroyedCount() { return destroyedCount; },
      get totalDestructible() { return totalDestructible; },
      get totalCellsDestroyed() { return totalCellsDestroyed; }
    };
  }

  global.CampusDestructionV2 = { create };
})(typeof window !== 'undefined' ? window : globalThis);
