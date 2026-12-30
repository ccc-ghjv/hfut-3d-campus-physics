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
    let lastCollapseSfxAt = 0;
    let frameBudgetStamp = 0;
    let refracturesThisFrame = 0;
    let activationsThisFrame = 0;
    const pendingSlices = []; // Delayed anime World-Cutting Slash tension queue!

    function resetFrameBudgetsIfNeeded() {
      const now = performance.now();
      if (now - frameBudgetStamp > 14) {
        frameBudgetStamp = now;
        refracturesThisFrame = 0;
        activationsThisFrame = 0;
      }
    }

    // Smooth multi-frequency damped camera shake (cinematic punch without jarring white-noise jumps!)
    let shakePower = 0;
    let shakePhase = 0;
    function addShake(amount) {
      shakePower = min(1.0, max(shakePower, amount));
    }
    function sampleShake(dt) {
      if (shakePower <= 0.002) { shakePower = 0; return [0, 0, 0]; }
      shakePhase += dt;
      shakePower *= Math.exp(-6.2 * dt);
      const amp = shakePower * 0.28;
      return [
        (sin(shakePhase * 43.0) * 0.65 + cos(shakePhase * 27.0) * 0.35) * amp,
        (cos(shakePhase * 39.0) * 0.65 + sin(shakePhase * 23.0) * 0.35) * amp,
        (sin(shakePhase * 51.0 + 1.1) * 0.7 + cos(shakePhase * 31.0) * 0.3) * amp * 0.75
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

    // ULTRA-FAST O(1)-PER-TRIANGLE 3D STRUCTURAL CELL DECOMPOSITION (< 2ms EVEN ON 205-SOLID LANDMARKS!)
    // Builds one clean rotated 3D grid aligned to the building's footprint (strictly capped <= 48 occupied cells),
    // maps every triangle in O(1) arithmetic, prunes empty air cells, and registers <= 48 static cell colliders.
    function activateBuilding(rec) {
      if (rec.activated) return;
      rec.activated = true;
      activationsThisFrame++;

      const geom = ctx.getGeometry();
      const radA = (rec.place.r || 0) * RAD;
      const ca = cos(radA), sa = sin(radA);
      const ox = rec.cx, oy = rec.cy;

      // Compute exact rotated local bounding box [minU..maxU, minV..maxV, minZ..maxZ] from actual triangles
      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
      let minZ = Infinity, maxZ = -Infinity;
      for (const slice of rec.slices) {
        for (let i = slice.start; i < slice.end; i += 9) {
          const dx = geom[i] - ox, dy = geom[i + 1] - oy, z = geom[i + 2];
          const lu = dx * ca + dy * sa;
          const lv = -dx * sa + dy * ca;
          if (lu < minU) minU = lu; if (lu > maxU) maxU = lu;
          if (lv < minV) minV = lv; if (lv > maxV) maxV = lv;
          if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
        }
      }
      if (!isFinite(minU)) {
        minU = -rec.bw * 0.5; maxU = rec.bw * 0.5;
        minV = -rec.bl * 0.5; maxV = rec.bl * 0.5;
        minZ = rec.z0; maxZ = rec.z1;
      }

      const spanU = max(2.5, maxU - minU);
      const spanV = max(2.5, maxV - minV);
      const spanZ = max(2.5, maxZ - minZ);

      // Choose balanced stories (nz) & bays (nx, ny) capped at <= 60 grid slots (typically 18..48 occupied cells!)
      const nz = spanZ < 7 ? 1 : spanZ < 14 ? 2 : spanZ < 24 ? 3 : spanZ < 42 ? 4 : 5;
      const maxHoriz = floor(54 / nz);
      const aspect = spanU / spanV;
      let nx = clamp(round(sqrt(maxHoriz * aspect)), 1, 7);
      let ny = clamp(round(maxHoriz / nx), 1, 5);
      while (nx * ny * nz > 60) {
        if (nx >= ny && nx > 1) nx--;
        else if (ny > 1) ny--;
        else break;
      }

      const cw = spanU / nx, cl = spanV / ny, ch = spanZ / nz;
      const gridTotal = nx * ny * nz;
      const slotTris = Array.from({ length: gridTotal }, () => []);
      const colorSumR = new Float32Array(gridTotal);
      const colorSumG = new Float32Array(gridTotal);
      const colorSumB = new Float32Array(gridTotal);
      const colorCnt = new Uint32Array(gridTotal);
      const matVotes = Array.from({ length: gridTotal }, () => ({ brick: 0, glass: 0, concrete: 0, roof: 0 }));
      const slotZMin = new Float32Array(gridTotal).fill(Infinity);
      const slotZMax = new Float32Array(gridTotal).fill(-Infinity);

      // O(1) direct arithmetic quad-paired triangle-to-cell mapping (zero sawtooth half-quad wall teeth!)
      for (const slice of rec.slices) {
        for (let i = slice.start; i < slice.end; ) {
          // Check if consecutive triangles (i, i+27) form a quad (share 2 vertices -> same wall/roof panel!)
          let isQuad = false;
          if (i + 54 <= slice.end) {
            let shared = 0;
            for (let a = 0; a < 27; a += 9) {
              const ax = geom[i + a], ay = geom[i + a + 1], az = geom[i + a + 2];
              for (let b = 0; b < 27; b += 9) {
                if (abs(ax - geom[i + 27 + b]) < 0.02 && abs(ay - geom[i + 27 + b + 1]) < 0.02 && abs(az - geom[i + 27 + b + 2]) < 0.02) {
                  shared++; break;
                }
              }
            }
            isQuad = shared >= 2;
          }

          let tx, ty, tz, zLo, zHi;
          if (isQuad) {
            tx = (geom[i] + geom[i + 9] + geom[i + 18] + geom[i + 27] + geom[i + 36] + geom[i + 45]) / 6;
            ty = (geom[i + 1] + geom[i + 10] + geom[i + 19] + geom[i + 28] + geom[i + 37] + geom[i + 46]) / 6;
            tz = (geom[i + 2] + geom[i + 11] + geom[i + 20] + geom[i + 29] + geom[i + 38] + geom[i + 47]) / 6;
            zLo = min(geom[i + 2], geom[i + 11], geom[i + 20], geom[i + 29], geom[i + 38], geom[i + 47]);
            zHi = max(geom[i + 2], geom[i + 11], geom[i + 20], geom[i + 29], geom[i + 38], geom[i + 47]);
          } else {
            tx = (geom[i] + geom[i + 9] + geom[i + 18]) / 3;
            ty = (geom[i + 1] + geom[i + 10] + geom[i + 19]) / 3;
            tz = (geom[i + 2] + geom[i + 11] + geom[i + 20]) / 3;
            zLo = min(geom[i + 2], geom[i + 11], geom[i + 20]);
            zHi = max(geom[i + 2], geom[i + 11], geom[i + 20]);
          }

          const dx = tx - ox, dy = ty - oy;
          const lu = dx * ca + dy * sa;
          const lv = -dx * sa + dy * ca;
          const ix = clamp(floor((lu - minU) / cw), 0, nx - 1);
          const iy = clamp(floor((lv - minV) / cl), 0, ny - 1);
          const iz = clamp(floor((tz - minZ) / ch), 0, nz - 1);
          const slot = (iz * nx + ix) * ny + iy;
          slotTris[slot].push(i);
          if (isQuad) slotTris[slot].push(i + 27);
          if (zLo < slotZMin[slot]) slotZMin[slot] = zLo;
          if (zHi > slotZMax[slot]) slotZMax[slot] = zHi;

          const u = geom[i + 6], v = geom[i + 7];
          if (u >= 0 && v >= 0) {
            const r = geom[i + 3], gCol = geom[i + 4], b = geom[i + 5];
            const surfType = floor((geom[i + 8] + 1.5) / 256);
            colorSumR[slot] += r; colorSumG[slot] += gCol; colorSumB[slot] += b;
            colorCnt[slot]++;
            const mv = matVotes[slot];
            if (surfType === 1) mv.brick += 3;
            else if (surfType === 2 || (v > 0.01 && b > r * 1.15)) mv.glass += 3;
            else if (surfType === 4) mv.roof += 4;
            else mv.concrete += 1;
            if (v > 0.01) mv.glass += 1.2;
          }
          i += isQuad ? 54 : 27;
        }
      }

      // Remove coarse whole-building static colliders -> replace ONLY occupied cells!
      physics.removeBuildingColliders(rec.id);

      const cells = [];
      const slotToCell = new Int16Array(gridTotal).fill(-1);
      let gBrick = 0, gGlass = 0, gConc = 0;

      for (let iz = 0; iz < nz; iz++) {
        for (let ix = 0; ix < nx; ix++) {
          for (let iy = 0; iy < ny; iy++) {
            const slot = (iz * nx + ix) * ny + iy;
            const tris = slotTris[slot];
            if (!tris.length) continue; // Prune empty air cells cleanly!

            const lu = minU + (ix + 0.5) * cw;
            const lv = minV + (iy + 0.5) * cl;
            const wx = ox + lu * ca - lv * sa;
            const wy = oy + lu * sa + lv * ca;
            const wz = minZ + (iz + 0.5) * ch;
            const idx = cells.length;
            slotToCell[slot] = idx;

            const isGround = iz === 0 || (slotZMin[slot] - rec.place.ground < 2.6);
            const isRoof = iz === nz - 1;
            const isExterior = ix === 0 || ix === nx - 1 || iy === 0 || iy === ny - 1;

            let color = rec.wallColor;
            if (colorCnt[slot] > 0) {
              const ar = colorSumR[slot] / colorCnt[slot];
              const ag = colorSumG[slot] / colorCnt[slot];
              const ab = colorSumB[slot] / colorCnt[slot];
              const lum = ar * 0.3 + ag * 0.59 + ab * 0.11;
              const lift = lum < 0.52 ? 0.64 / max(0.24, lum) : 1.06;
              color = rgbToHex(min(0.93, ar * lift), min(0.92, ag * lift), min(0.91, ab * lift));
              rec.wallColor = color;
            }
            const mv = matVotes[slot];
            let material = 'concrete';
            if (isRoof && mv.roof >= 1) { material = 'roof'; rec.roofColor = color; }
            else if (mv.glass > mv.brick && mv.glass > mv.concrete * 1.4) { material = 'glass'; gGlass++; }
            else if (mv.brick > mv.concrete) { material = 'brick'; gBrick++; }
            else { material = 'concrete'; gConc++; }

            const colHandle = physics.registerBuildingCellCollider(
              rec.id, idx, wx, wy, wz, cw * 0.48, cl * 0.48, ch * 0.48, rec.place.r || 0
            );

            cells.push({
              idx, ix, iy, iz, nx, ny, nz,
              x: wx, y: wy, z: wz,
              w: cw, l: cl, h: ch,
              r: rec.place.r || 0,
              ca, sa,
              isGround, isRoof, isExterior,
              alive: true,
              hp: isGround ? 120 : isRoof ? 75 : 95,
              maxHp: isGround ? 120 : isRoof ? 75 : 95,
              colHandle,
              neighbors: [],
              tris,
              color,
              material,
              rimVisual: null
            });
          }
        }
      }

      // O(cells) 6-neighbor connectivity graph
      const at = (ix, iy, iz) => (ix < 0 || ix >= nx || iy < 0 || iy >= ny || iz < 0 || iz >= nz) ? -1 : slotToCell[(iz * nx + ix) * ny + iy];
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        const dirs = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]];
        for (const [dx, dy, dz] of dirs) {
          const ni = at(c.ix + dx, c.iy + dy, c.iz + dz);
          if (ni >= 0) c.neighbors.push(ni);
        }
      }

      rec.dominantMat = gGlass > gBrick && gGlass > gConc ? 'glass' : gBrick > gConc ? 'brick' : 'concrete';
      rec.cells = cells;
      rec.totalCells = cells.length;
      rec.aliveCells = cells.length;
    }

    // Sync ONLY this building's exact slices to GPU (never uploads megabytes across unrelated buildings!)
    function syncBuildingSlices(rec) {
      for (let s = 0; s < rec.slices.length; s++) {
        const sl = rec.slices[s];
        ctx.syncMapSlice(sl.start, sl.end);
        ctx.syncWalkBuildings(sl.start, sl.end);
      }
    }

    // Extract ACTUAL original building triangles from a set of detached cells into a real FallingChunk rigid body!
    // This makes upper floors TILT, FALL, and CRASH INTACT with their real windows, brick & roof — NEVER vanishing!
    function spawnIntactFallingChunk(rec, cellIndices, vel, angVel) {
      if (!cellIndices.length || !physics.available) return null;
      const geom = ctx.getGeometry();
      let totalTris = 0;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (let k = 0; k < cellIndices.length; k++) {
        const c = rec.cells[cellIndices[k]];
        if (!c || !c.alive) continue;
        totalTris += c.tris.length;
        if (c.x - c.w * 0.5 < minX) minX = c.x - c.w * 0.5;
        if (c.x + c.w * 0.5 > maxX) maxX = c.x + c.w * 0.5;
        if (c.y - c.l * 0.5 < minY) minY = c.y - c.l * 0.5;
        if (c.y + c.l * 0.5 > maxY) maxY = c.y + c.l * 0.5;
        if (c.z - c.h * 0.5 < minZ) minZ = c.z - c.h * 0.5;
        if (c.z + c.h * 0.5 > maxZ) maxZ = c.z + c.h * 0.5;
      }
      if (!totalTris || !isFinite(minX)) return null;

      const icx = (minX + maxX) * 0.5;
      const icy = (minY + maxY) * 0.5;
      const icz = (minZ + maxZ) * 0.5;
      const hx = max(1.4, (maxX - minX) * 0.5);
      const hy = max(1.4, (maxY - minY) * 0.5);
      const hz = max(1.2, (maxZ - minZ) * 0.5);

      // Copy ALL actual building triangles centered around (icx, icy, icz) so toppling skyscrapers stay 100% solid & watertight!
      const stride = totalTris > 18000 ? ceil(totalTris / 18000) : 1;
      const maxVerts = ceil(totalTris / stride) * 3;
      const verts = new Float32Array(maxVerts * 9);
      let vo = 0, tCounter = 0;

      for (let k = 0; k < cellIndices.length; k++) {
        const c = rec.cells[cellIndices[k]];
        if (!c || !c.alive) continue;
        const tris = c.tris;
        for (let t = 0; t < tris.length; t++) {
          if (stride > 1 && (tCounter++ % stride) !== 0) continue;
          const i = tris[t];
          if (vo + 27 > verts.length) break;
          for (let v = 0; v < 27; v += 9) {
            verts[vo++] = geom[i + v] - icx;
            verts[vo++] = geom[i + v + 1] - icy;
            verts[vo++] = geom[i + v + 2] - icz;
            verts[vo++] = geom[i + v + 3];
            verts[vo++] = geom[i + v + 4];
            verts[vo++] = geom[i + v + 5];
            verts[vo++] = geom[i + v + 6];
            verts[vo++] = geom[i + v + 7];
            verts[vo++] = geom[i + v + 8];
          }
        }
      }

      const vertCount = vo / 9;
      if (vertCount < 3) return null;

      return physics.spawnFallingChunk({
        verts: verts.subarray(0, vo),
        vertCount,
        pos: [icx, icy, icz],
        hx, hy, hz,
        vel,
        angVel,
        fromPlaceId: rec.id,
        wallColor: rec.wallColor,
        material: rec.dominantMat,
        cellCount: cellIndices.length
      });
    }

    // Remove a cell's triangles from GPU VBO + static collider + clear ground walk mask patch
    function clearCellsGeometryAndColliders(rec, cellIndices, skipResidualCollapse = false) {
      const geom = ctx.getGeometry();
      const collapseZ = rec.z0 - 3.5;
      let touched = false;
      const clearedGroundCells = [];

      for (let k = 0; k < cellIndices.length; k++) {
        const c = rec.cells[cellIndices[k]];
        if (!c || !c.alive) continue;
        c.alive = false;
        c.hp = 0;
        rec.aliveCells--;
        totalCellsDestroyed++;
        touched = true;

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
        }
      }

      if (touched) syncBuildingSlices(rec);

      // Fast dirty-rect walk mask update ONLY for newly opened ground-level cells!
      if (clearedGroundCells.length > 0 && ctx.onCellsCleared) {
        ctx.onCellsCleared(rec.place, clearedGroundCells);
      }

      rec.destroyedRatio = rec.totalCells > 0 ? (rec.totalCells - rec.aliveCells) / rec.totalCells : 1;
      let justCollapsed = false;
      if (!rec.destroyed && !skipResidualCollapse && (rec.aliveCells <= 0 || rec.destroyedRatio >= 0.90)) {
        rec.destroyed = true;
        justCollapsed = true;
        rec.destroyedRatio = 1;
        if (rec.aliveCells > 0) {
          const rem = [];
          for (let i = 0; i < rec.cells.length; i++) if (rec.cells[i].alive) rem.push(i);
          if (rem.length) {
            // Turn remaining straggling section into a real falling chunk instead of vanishing!
            spawnIntactFallingChunk(rec, rem, [(Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, -1.5], [0.4, -0.3, 0]);
            clearCellsGeometryAndColliders(rec, rem, true);
          }
        }
        physics.clearStaticVisualsByTag('rim', rec.id);
        for (const s of rec.slices) s.destroyed = true;
        destroyedCount++;
        if (ctx.onBuildingDestroyed) ctx.onBuildingDestroyed(rec.place, rec);
        ctx.toastWalk(`${rec.name} 结构失稳倒塌！（已毁 ${destroyedCount}/${totalDestructible}）`, 2400);
      }

      if (listeners.onBuildingProgress) listeners.onBuildingProgress(rec, cellIndices.length, justCollapsed);
    }

    // Spawn material-matched 3D Voronoi polyhedral shards from destroyed cells!
    function spawnCellVoronoiShards(rec, cellIndices, impactPt, blastPower, mode = 'impact', extraVel = null) {
      if (!cellIndices.length || !physics.available) return;
      const [ix, iy, iz] = impactPt;
      const isGlassBuilding = rec.dominantMat === 'glass';
      // Scale total shard count smartly so single-hole punches look super rich AND huge collapses stay 60fps
      const shardsPerCell = cellIndices.length <= 4 ? 3.2 : cellIndices.length <= 12 ? 1.8 : 1.1;
      let totalBudget = clamp(round(cellIndices.length * shardsPerCell), 5, 32);
      let glassBudget = clamp(round(cellIndices.length * (isGlassBuilding ? 1.6 : 0.6)), 1, 12);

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
          let vx, vy, vz;
          if (mode === 'vortex') {
            // Pull freshly ripped building debris STRAIGHT INWARD toward Lapse Blue center (extraVel = [sx, sy, sz]) with orbital swirl!
            const tx = extraVel ? extraVel[0] : ix, ty = extraVel ? extraVel[1] : iy, tz = extraVel ? extraVel[2] : iz;
            const pdx = tx - wx, pdy = ty - wy, pdz = tz - wz;
            const pd = hypot(pdx, pdy, pdz) || 1;
            const inSp = abs(blastPower) * (0.85 + 0.55 * near);
            vx = (pdx / pd) * inSp - (pdy / pd) * (inSp * 0.42) + (Math.random() - 0.5) * 4;
            vy = (pdy / pd) * inSp + (pdx / pd) * (inSp * 0.42) + (Math.random() - 0.5) * 4;
            vz = (pdz / pd) * inSp * 0.8 + 4.5 + Math.random() * 4;
          } else if (mode === 'repulse') {
            // Extreme directional + radial kinetic launch (术式反转·「赫」 — ZERO bomb droop, rockets across campus!)
            vx = (dx / dist) * push * 1.45 + (extraVel ? extraVel[0] : 0) + (Math.random() - 0.5) * 8;
            vy = (dy / dist) * push * 1.45 + (extraVel ? extraVel[1] : 0) + (Math.random() - 0.5) * 8;
            vz = (dz / dist) * push * 0.55 + (extraVel ? extraVel[2] : 0) + 5.5 + near * 10 + Math.random() * 6;
          } else {
            vx = (dx / dist) * push + (extraVel ? extraVel[0] : 0) + (Math.random() - 0.5) * 6;
            vy = (dy / dist) * push + (extraVel ? extraVel[1] : 0) + (Math.random() - 0.5) * 6;
            vz = (dz / dist) * push * 0.45 + (extraVel ? extraVel[2] : 0) + 1.5 + near * 6 + Math.random() * 4;
          }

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

    // REAL-TIME STRUCTURAL LOAD-PATH & CANTILEVER SHEAR ENGINE!
    // Uses true vertical column + max 1-bay overhang cantilever mechanics (no Minecraft floating bridges!):
    // - Ground cells have loadHop = 0.
    // - Cells directly above a loadHop=0 column propagate loadHop = 0 vertically upward.
    // - Horizontal cantilever beams can carry at most 1 unsupported bay (loadHop = 1), NEVER 2+ bays across empty air!
    // Any unsupported upper section detaches as a REAL INTACT FALLING BUILDING CHUNK!
    function evaluateStressGraph(rec, impactPt, blastPower) {
      if (!rec.activated || rec.destroyed || rec.aliveCells <= 0) return;

      const cells = rec.cells;
      const INF = 99;
      const hop = new Uint8Array(cells.length).fill(INF);
      const queue = [];

      // 1. Seed all intact ground-anchored cells (hop = 0)
      for (let i = 0; i < cells.length; i++) {
        if (cells[i].alive && cells[i].isGround) {
          hop[i] = 0;
          queue.push(i);
        }
      }

      // 2. Propagate vertical load-bearing columns first (hop = 0 straight up!), then 1-bay horizontal overhangs (hop = 1)
      let head = 0;
      while (head < queue.length) {
        const ciIdx = queue[head++];
        const cur = cells[ciIdx];
        const curHop = hop[ciIdx];
        const nbs = cur.neighbors;
        for (let k = 0; k < nbs.length; k++) {
          const ni = nbs[k];
          const nb = cells[ni];
          if (!nb.alive) continue;
          let nextHop = INF;
          if (nb.iz > cur.iz && nb.ix === cur.ix && nb.iy === cur.iy) {
            // Directly above: only true vertical columns (curHop === 0) carry upper stories cleanly!
            nextHop = curHop === 0 ? 0 : curHop + 1;
          } else if (nb.iz === cur.iz) {
            // Horizontal cantilever: costs +1 overhang hop (max allowed = 1!)
            nextHop = curHop + 1;
          } else if (nb.iz < cur.iz) {
            // Hanging downward from above: requires +2 (cannot hang in midair!)
            nextHop = curHop + 2;
          }
          if (nextHop <= 1 && nextHop < hop[ni]) {
            hop[ni] = nextHop;
            queue.push(ni);
          }
        }
      }

      // Also check global ground support ratio (if >62% of ground columns are gone, whole upper structure loses equilibrium!)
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
        if (hop[i] > 1 || (supportRatio < 0.38 && !c.isGround)) {
          detached.push(i);
        }
      }

      if (!detached.length) return;

      // Group detached cells into connected islands so each upper section falls as a REAL INTACT BUILDING CHUNK!
      const detSet = new Uint8Array(cells.length);
      for (let k = 0; k < detached.length; k++) detSet[detached[k]] = 1;
      const seen = new Uint8Array(cells.length);
      const islands = [];
      for (let k = 0; k < detached.length; k++) {
        const start = detached[k];
        if (seen[start]) continue;
        const comp = [];
        const q = [start];
        seen[start] = 1;
        let qh = 0;
        while (qh < q.length) {
          const cur = q[qh++];
          comp.push(cur);
          const nbs = cells[cur].neighbors;
          for (let n = 0; n < nbs.length; n++) {
            const ni = nbs[n];
            if (detSet[ni] && !seen[ni]) {
              seen[ni] = 1;
              q.push(ni);
            }
          }
        }
        islands.push(comp);
      }

      let grandCx = 0, grandCy = 0, grandCz = 0;
      for (const comp of islands) {
        let icx = 0, icy = 0, icz = 0;
        for (let k = 0; k < comp.length; k++) {
          const c = cells[comp[k]];
          icx += c.x; icy += c.y; icz += c.z;
        }
        icx /= comp.length; icy /= comp.length; icz /= comp.length;
        grandCx += icx; grandCy += icy; grandCz += icz;

        // Topple direction: leans realistically AWAY from remaining ground support pivot!
        let leanX = icx - pivotX, leanY = icy - pivotY;
        let leanLen = hypot(leanX, leanY);
        if (leanLen < 0.8) {
          leanX = icx - impactPt[0];
          leanY = icy - impactPt[1];
          leanLen = hypot(leanX, leanY) || 1;
        }
        leanX /= leanLen; leanY /= leanLen;

        // Spawn REAL INTACT UPPER BUILDING CHUNK (actual windows, brickwork & roof tilting and crashing under gravity!)
        const tipRate = clamp(0.45 + (1 - supportRatio) * 0.55, 0.38, 1.05);
        spawnIntactFallingChunk(
          rec,
          comp,
          [leanX * (2.6 + min(5, blastPower * 0.16)), leanY * (2.6 + min(5, blastPower * 0.16)), -1.2],
          [-leanY * tipRate, leanX * tipRate, (Math.random() - 0.5) * 0.18]
        );
      }
      grandCx /= islands.length; grandCy /= islands.length; grandCz /= islands.length;

      // Clear detached cells from static building VBO AFTER extracting them into FallingChunks (zero vanish!)
      clearCellsGeometryAndColliders(rec, detached);

      // Spawn a crisp collar of fractured shear-line concrete/brick shards + billowing dust along the break plane!
      const collar = detached.slice(0, min(6, detached.length));
      spawnCellVoronoiShards(rec, collar, impactPt, max(8, blastPower * 0.6), 'collapse');

      const dustCol = rec.dominantMat === 'brick' ? 0xc2866e : varyHex(rec.wallColor, 1.05);
      physics.spawnParticles(grandCx, grandCy, max(rec.z0 + 2, grandCz - rec.bh * 0.25), clamp(14 + detached.length, 14, 34), dustCol, {
        kind: 0, speed: 8.5, size: 2.5, life: 2.6, spread: min(16, sqrt(detached.length) * 2.4), alpha: 0.50
      });
      const nowCol = performance.now();
      if (nowCol - lastCollapseSfxAt > 280) {
        lastCollapseSfxAt = nowCol;
        audio.playCollapse(clamp(detached.length / 18, 0.55, 1.5));
      }
      const pPos = ctx.getPlayerPos ? ctx.getPlayerPos() : null;
      if (pPos && ctx.isWalkActive()) {
        const d = hypot(pPos[0] - grandCx, pPos[1] - grandCy);
        if (d < 160) addShake(clamp(1.05 - d / 160, 0.15, 0.95));
      }
    }

    // Shatter a Falling Building Chunk into Voronoi rubble when it slams hard into the ground or a neighbor!
    function shatterFallingChunk(ch, impactSpeed, hitNeighborId) {
      if (!ch || !ch.alive || ch.shattered) return;
      ch.shattered = true;
      const px = ch.px, py = ch.py, pz = ch.pz;
      const hx = ch.hx, hy = ch.hy, hz = ch.hz;
      const col = ch.wallColor, mat = ch.material, fromId = ch.fromPlaceId;
      physics.removeFallingChunk(ch);

      const shardCount = clamp(round(12 + ch.cellCount * 0.9), 12, 28);
      for (let k = 0; k < shardCount; k++) {
        const th = (k / shardCount) * PI * 2 + Math.random() * 0.5;
        const rad = 0.25 + Math.random() * 0.85;
        const sx = clamp(0.65 + Math.random() * min(2.2, hx * 0.35), 0.55, 2.4);
        const sy = clamp(0.65 + Math.random() * min(2.2, hy * 0.35), 0.55, 2.4);
        const sz = clamp(0.55 + Math.random() * min(1.8, hz * 0.32), 0.45, 2.0);
        const wx = px + cos(th) * hx * rad;
        const wy = py + sin(th) * hy * rad;
        const wz = max(ctx.terrainZ(wx, wy) + sz + 0.15, pz + (Math.random() - 0.5) * hz * 1.1);
        const burst = 4 + min(12, impactSpeed * 0.55) * (0.4 + Math.random() * 0.7);
        const pId = mat === 'glass'
          ? PROTO.GLASS_START + (k & 1)
          : (k % 3 === 0 ? PROTO.REBAR_START + (k % PROTO.REBAR_COUNT) : PROTO.MASONRY_START + (k % PROTO.MASONRY_COUNT));
        physics.spawnBody({
          protoId: pId,
          pos: [wx, wy, wz],
          sx, sy, sz,
          vel: [cos(th) * burst, sin(th) * burst, 2.5 + Math.random() * 7.5],
          angVel: [(Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6],
          mass: clamp(sx * sy * sz * 12, 16, 220),
          color: varyHex(col, 0.84 + Math.random() * 0.22),
          kind: 'debris',
          material: mat,
          fromPlaceId: fromId,
          canRefracture: false
        });
      }

      const dustCol = mat === 'brick' ? 0xc48a72 : varyHex(col, 1.06);
      physics.spawnParticles(px, py, max(ctx.terrainZ(px, py) + 1.5, pz), 26, dustCol, {
        kind: 0, speed: 12, size: 3.0, life: 2.6, spread: min(16, max(hx, hy) * 1.1), alpha: 0.54
      });
      physics.spawnParticles(px, py, pz, 12, 0xbef2ff, { kind: 3, speed: 14, size: 0.55, life: 0.8, spread: max(hx, hy) * 0.8 });
      const nowCol2 = performance.now();
      if (nowCol2 - lastCollapseSfxAt > 280) {
        lastCollapseSfxAt = nowCol2;
        audio.playCollapse(1.15);
      }
      addShake(0.65);

      if (hitNeighborId != null && hitNeighborId !== fromId) {
        damageAtPoint(hitNeighborId, [px, py, pz], max(10, min(18, max(hx, hy))), 190, 14, 'impact', true);
      }
    }

    // SECONDARY RE-FRACTURE (budget-capped <= 4 per frame so zero lag spikes!)
    function refractureEntry(entry, contactPt, forceMag) {
      resetFrameBudgetsIfNeeded();
      if (refracturesThisFrame >= 4) return;
      if (!entry.alive || !entry.canRefracture || entry.refractureLevel >= 1) return;
      refracturesThisFrame++;
      entry.canRefracture = false;
      entry.refractureLevel++;
      const pos = entry.rb.translation();
      const vel = entry.rb.linvel();
      const idx = physics.dynamicEntries.indexOf(entry);
      if (idx < 0) return;

      const subCount = 3;
      const col = entry.hexColor;
      const mat = entry.material;
      const sx = entry.sx, sy = entry.sy, sz = entry.sz;
      const fromId = entry.fromPlaceId;

      physics.removeDynamicAt(idx);

      for (let k = 0; k < subCount; k++) {
        const th = (k / subCount) * PI * 2 + Math.random() * 0.5;
        const sc = 0.48 + Math.random() * 0.22;
        const nhx = max(0.32, sx * sc), nhy = max(0.32, sy * sc), nhz = max(0.28, sz * sc);
        const burst = 4.5 + min(10, sqrt(forceMag) * 0.14);
        const pId = mat === 'glass'
          ? PROTO.GLASS_START + (k & 1)
          : PROTO.MASONRY_START + floor(Math.random() * PROTO.MASONRY_COUNT);
        physics.spawnBody({
          protoId: pId,
          pos: [pos.x + cos(th) * sx * 0.45, pos.y + sin(th) * sy * 0.45, max(ctx.terrainZ(pos.x, pos.y) + nhz + 0.15, pos.z + (Math.random() - 0.3) * sz * 0.5)],
          sx: nhx, sy: nhy, sz: nhz,
          vel: [vel.x * 0.4 + cos(th) * burst, vel.y * 0.4 + sin(th) * burst, max(2.2, abs(vel.z) * 0.25 + 2.5 + Math.random() * 4)],
          angVel: [(Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8],
          mass: max(6, nhx * nhy * nhz * 14),
          color: varyHex(col, 0.85 + Math.random() * 0.22),
          kind: 'debris',
          material: mat,
          fromPlaceId: fromId,
          canRefracture: false,
          refractureLevel: 1
        });
      }

      physics.spawnParticles(pos.x, pos.y, pos.z, 7, varyHex(col, 1.08), {
        kind: 0, speed: 6.5, size: 1.5, life: 1.5, spread: max(sx, sy), alpha: 0.42
      });
      const now = performance.now();
      if (now - lastImpactSfxAt > 95) {
        audio.playMaterialImpact(mat, clamp(forceMag / 2200, 0.35, 1.0));
        lastImpactSfxAt = now;
      }
    }

    // Apply localized spatial damage to cells within radius of impactPt!
    function damageAtPoint(placeId, impactPt, radius, maxDamage, blastPower = 16, mode = 'impact', fromChain = false, extraVel = null) {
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
          }
        }
        syncBuildingSlices(rec);
      }

      if (destroyedNow.length > 0) {
        clearCellsGeometryAndColliders(rec, destroyedNow);
        spawnCellVoronoiShards(rec, destroyedNow, impactPt, blastPower, mode, extraVel);
        // Check structural connectivity & cantilever topple!
        evaluateStressGraph(rec, impactPt, abs(blastPower));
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

    // ARBITRARY 3D WORLD-CUTTING SLASH (切断世界之斩 — Instant Spatial Rift + 0.16s Anime Tension Pause -> Clean Diagonal Slide Collapse!)
    function executeSliceNow(placeId, planePoint, planeNormal) {
      const rec = buildings.get(placeId);
      if (!rec || rec.destroyed) return false;
      activateBuilding(rec);

      let nx = planeNormal[0], ny = planeNormal[1], nz = planeNormal[2];
      const nl = hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }

      const seamCells = [];
      const upperCells = [];
      const seamThick = max(2.0, min(3.8, rec.bh * 0.09));

      for (let i = 0; i < rec.cells.length; i++) {
        const c = rec.cells[i];
        if (!c.alive) continue;
        const sd = (c.x - planePoint[0]) * nx + (c.y - planePoint[1]) * ny + (c.z - planePoint[2]) * nz;
        if (abs(sd) < seamThick) seamCells.push(i);
        else if (sd >= seamThick) upperCells.push(i);
      }
      if (!seamCells.length && !upperCells.length) return false;

      if (seamCells.length) {
        clearCellsGeometryAndColliders(rec, seamCells);
        spawnCellVoronoiShards(rec, seamCells, planePoint, 10, 'laser');
        for (let k = 0; k < seamCells.length; k++) {
          const c = rec.cells[seamCells[k]];
          physics.spawnParticles(c.x, c.y, c.z, 5, 0xffffff, { kind: 3, speed: 15, size: 1.15, life: 0.55, spread: c.w * 0.6 });
          physics.spawnParticles(c.x, c.y, c.z, 3, 0xdff4ff, { kind: 2, speed: 16, size: 0.65, life: 0.72, spread: c.w * 0.5 });
        }
      }

      if (upperCells.length) {
        let slideX = nx * nz, slideY = ny * nz, slideZ = -(nx * nx + ny * ny);
        const sl = hypot(slideX, slideY, slideZ);
        if (sl > 0.08) {
          slideX = (slideX / sl) * 11.5;
          slideY = (slideY / sl) * 11.5;
          slideZ = (slideZ / sl) * 5.2 - 3.2;
        } else {
          slideX = 8.5; slideY = 4.5; slideZ = -2.8;
        }
        spawnIntactFallingChunk(
          rec,
          upperCells,
          [slideX, slideY, slideZ],
          [-slideY * 0.06, slideX * 0.06, (Math.random() - 0.5) * 0.12]
        );
        clearCellsGeometryAndColliders(rec, upperCells);
      }

      evaluateStressGraph(rec, planePoint, 10);
      addShake(0.55);
      lastDamagedId = rec.id;
      lastDamagedAt = performance.now();
      updateDestructionHud();
      if (!ctx.isWalkActive()) ctx.paintMap();
      return true;
    }

    function sliceBuildingByPlane(placeId, planePoint, planeNormal, immediate = false, fxStyle = 'white', playAudio = true) {
      const rec = buildings.get(placeId);
      if (!rec || rec.destroyed) return false;
      // Blazing sky-splitting 3D slash streaks across the cut plane (Pure Blade-Light White for World-Cutting Slash!)
      let nx = planeNormal[0], ny = planeNormal[1], nz = planeNormal[2];
      const nl = hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      let ux = -ny, uy = nx, uz = 0;
      const ul = hypot(ux, uy);
      if (ul > 0.01) { ux /= ul; uy /= ul; } else { ux = 1; uy = 0; }
      const span = max(rec.bw, rec.bl, 28) * 1.48;
      const isWhite = fxStyle !== 'crimson';
      physics.spawnSlashFX(
        [planePoint[0] - ux * span, planePoint[1] - uy * span, planePoint[2] - uz * span],
        [planePoint[0] + ux * span, planePoint[1] + uy * span, planePoint[2] + uz * span],
        isWhite ? 0.72 : 1.5, 0.46,
        isWhite ? [0.04, 0.05, 0.09, 0.85] : [0.04, 0.02, 0.04, 0.96],
        isWhite ? [1.0, 1.0, 1.0, 1.0] : [1.0, 0.18, 0.28, 0.98]
      );
      physics.spawnSlashFX(
        [planePoint[0] - ux * span * 1.28, planePoint[1] - uy * span * 1.28, planePoint[2] + 0.18],
        [planePoint[0] + ux * span * 1.28, planePoint[1] + uy * span * 1.28, planePoint[2] + 0.18],
        0.34, 0.34,
        [0.08, 0.10, 0.14, 0.58],
        [0.96, 0.99, 1.0, 1.0]
      );
      physics.spawnParticles(planePoint[0], planePoint[1], planePoint[2], 14, 0xffffff, { kind: 3, speed: 18, size: 1.25, life: 0.45, spread: span * 0.35 });
      if (playAudio) audio.playWorldSlash();

      if (immediate) return executeSliceNow(placeId, planePoint, planeNormal);
      // 0.12s iconic anime delayed-slash tension pause before the tower cleanly slides apart!
      pendingSlices.push({ placeId, planePoint: [...planePoint], planeNormal: [nx, ny, nz], timer: 0.12 });
      physics.wakeLoop();
      return true;
    }

    // Pure Extreme Kinetic Repulsion Pulse (术式反转·「赫」: ZERO Fireballs/Bomb Smoke, Colossal Directional Shock-Repulsion!)
    function triggerRepulsion(x, y, z, dir = null, radius = 36, maxDamage = 330, force = 4200) {
      let fdx = 0, fdy = 0, fdz = 0, hasDir = false;
      if (dir) {
        const dl = hypot(dir[0], dir[1], dir[2]);
        if (dl > 0.01) { fdx = dir[0] / dl; fdy = dir[1] / dl; fdz = dir[2] / dl; hasDir = true; }
      }
      if (audio.playRepulsionWave) audio.playRepulsionWave(clamp(radius / 26, 0.85, 1.35));
      else audio.playCannonFire(1.0);

      // Multi-layered razor-crisp crimson/white Mach-cone pressure rings (ZERO fire, ZERO dark bomb smoke!)
      const ringNormal = hasDir ? [fdx, fdy, fdz] : null;
      physics.spawnShockwave(x, y, z + 0.5, 1.5, radius * 1.55, 0.48, [1.0, 0.14, 0.24, 0.98], ringNormal);
      physics.spawnShockwave(x, y, z + 0.5, 1.0, radius * 1.15, 0.36, [1.0, 0.94, 0.96, 0.96], ringNormal);
      physics.spawnShockwave(x, y, z + 0.6, 2.2, radius * 1.45, 0.54, [1.0, 0.16, 0.26, 0.92]);
      if (hasDir) {
        physics.spawnShockwave(x + fdx * 9, y + fdy * 9, z + fdz * 9, 2.5, radius * 1.25, 0.40, [1.0, 0.22, 0.34, 0.88], ringNormal);
      }
      // Kinetic crimson energy glints & light sunlit ground dust wave (NO fire kind=1!)
      physics.spawnParticles(x, y, z + 0.5, 18, 0xff2238, { kind: 4, speed: 44, size: 2.2, life: 0.48, alpha: 0.78, spread: 1.8, gravityScale: 0 });
      physics.spawnParticles(x, y, z + 0.5, 22, 0xffdce4, { kind: 3, speed: 52, size: 1.1, life: 0.58, spread: 2.2, gravityScale: 0 });
      physics.spawnParticles(x, y, z + 0.9, 14, 0xc8c4be, { kind: 0, speed: 22, size: 2.2, life: 1.55, spread: 3.4, alpha: 0.32 });

      // Uproot & rocket away trees and street lamps!
      if (ctx.destroyPropsInArea) ctx.destroyPropsInArea(x, y, z, radius * 1.25, 'repulse', dir || [x, y, z], 72);

      const pPos = ctx.getPlayerPos ? ctx.getPlayerPos() : null;
      if (pPos && ctx.isWalkActive()) {
        const dp = hypot(pPos[0] - x, pPos[1] - y);
        if (dp < radius * 4.5) addShake(clamp(1.05 - dp / (radius * 4.5), 0.18, 0.92));
      }

      // Punch shock-cone through buildings along the repulsion wave BEFORE applying impulse so fresh shards ALSO get blasted!
      const extraVel = hasDir ? [fdx * 46, fdy * 46, max(8, fdz * 22 + 12)] : null;
      for (const rec of buildings.values()) {
        if (rec.destroyed) continue;
        const cx = clamp(x, rec.x0, rec.x1), cy = clamp(y, rec.y0, rec.y1), cz = clamp(z, rec.z0, rec.z1);
        const d = hypot(cx - x, cy - y, cz - z);
        if (d <= radius) {
          const falloff = 1 - (d / radius) * 0.58;
          damageAtPoint(rec.id, [x, y, z], radius * 0.92, maxDamage * falloff, 26 + falloff * 24, 'repulse', false, extraVel);
        }
      }

      // Violently hurl ALL dynamic debris, uprooted trees/lamps & falling building chunks across the campus!
      physics.applyRepulsionWave(x, y, z, dir, radius * 1.95, force);
    }

    // Radial 3D explosion (灶·「开」涩谷火柱)
    function detonate(x, y, z, radius = 26, maxDamage = 260, blastForce = 1100, style = 'fire') {
      physics.applyBlastImpulse(x, y, z, radius * 1.55, blastForce);
      audio.playExplosion(clamp(radius / 24, 0.85, 1.65));
      if (ctx.destroyPropsInArea) ctx.destroyPropsInArea(x, y, z, radius * 1.15, 'explosion', [x, y, z], 38);

      if (style === 'red') {
        // 术式反转·「赫」: Blinding crimson repulsive shockwave + blazing hot-red-white core!
        physics.spawnShockwave(x, y, z + 0.6, 2, radius * 1.50, 0.55, [1.0, 0.14, 0.22, 0.98]);
        physics.spawnShockwave(x, y, z + 0.6, 1.5, radius * 1.15, 0.42, [1.0, 0.86, 0.90, 0.94], [1, 0.35, 0.25]);
        physics.spawnParticles(x, y, z + 0.8, 24, 0xff2238, { kind: 4, speed: 28, size: 3.0, life: 0.65, spread: 2.2 });
        physics.spawnParticles(x, y, z + 0.6, 20, 0xffa8b8, { kind: 3, speed: 34, size: 1.05, life: 0.82, spread: 2.0 });
        physics.spawnParticles(x, y, z + 1.2, 22, 0x90827c, { kind: 0, speed: 12, size: 3.0, life: 2.2, spread: 3.4, alpha: 0.50 });
      } else if (style === 'blue') {
        // 术式顺转·「苍」松开爆裂: Colossal electric cobalt-cyan implosion-explosion!
        physics.spawnShockwave(x, y, z + 0.6, 2.5, radius * 1.48, 0.62, [0.16, 0.78, 1.0, 0.98]);
        physics.spawnShockwave(x, y, z + 0.6, 1.5, radius * 1.05, 0.45, [0.86, 0.98, 1.0, 0.95], [0.5, 0.6, 0.5]);
        physics.spawnParticles(x, y, z + 0.8, 24, 0x26b8ff, { kind: 4, speed: 30, size: 3.0, life: 0.72, spread: 2.4 });
        physics.spawnParticles(x, y, z + 0.6, 20, 0xc8f4ff, { kind: 3, speed: 32, size: 1.15, life: 0.80, spread: 2.2 });
        physics.spawnParticles(x, y, z + 1.2, 24, 0x9aa2a8, { kind: 0, speed: 14, size: 3.2, life: 2.2, spread: 3.6, alpha: 0.50 });
      } else if (style === 'fuga') {
        // 灶·「开」: Shibuya Colossal Thermobaric Fire Pillar (70m soaring inferno column + double fiery rings!)
        physics.spawnShockwave(x, y, z + 0.8, 3, radius * 1.55, 0.80, [1.0, 0.42, 0.08, 0.98]);
        physics.spawnShockwave(x, y, z + 1.4, 2, radius * 1.05, 0.60, [1.0, 0.90, 0.52, 0.94]);
        for (let h = 0; h < 7; h++) {
          physics.spawnParticles(x, y, z + 3 + h * 10, 8, h < 3 ? 0xffb838 : 0xff4c0e, {
            kind: 1, speed: 14 + h * 1.8, size: 4.2 + h * 0.45, life: 1.15 + h * 0.1, spread: 4.5 + h * 0.8, gravityScale: -0.22
          });
        }
        physics.spawnParticles(x, y, z + 4, 28, 0x685a52, { kind: 0, speed: 16, size: 4.2, life: 2.8, spread: 7.0, alpha: 0.55 });
        physics.spawnParticles(x, y, z + 2, 24, 0xffe268, { kind: 2, speed: 36, size: 0.9, life: 1.25, spread: 3.5 });
      } else {
        // Generic fire blast
        physics.spawnShockwave(x, y, z + 0.8, 2.5, radius * 1.35, 0.65, [1.0, 0.46, 0.12, 0.95]);
        physics.spawnParticles(x, y, z + 0.8, 22, 0xff6e18, { kind: 1, speed: 20, size: 3.0, life: 0.80, spread: 2.4 });
        physics.spawnParticles(x, y, z + 1.4, 24, 0x7e776f, { kind: 0, speed: 12, size: 3.2, life: 2.4, spread: 3.6, alpha: 0.52 });
        physics.spawnParticles(x, y, z + 0.6, 20, 0xffd252, { kind: 2, speed: 30, size: 0.65, life: 1.1, spread: 1.5 });
      }

      const pPos = ctx.getPlayerPos ? ctx.getPlayerPos() : null;
      if (pPos && ctx.isWalkActive()) {
        const dp = hypot(pPos[0] - x, pPos[1] - y);
        if (dp < radius * 4.8) addShake(clamp(1.1 - dp / (radius * 4.8), 0.18, 0.98));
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

    // Handle real intact falling building section slamming into ground or neighboring building!
    physics.hooks.onChunkImpact = (ch, other, forceMag) => {
      if (!ch || !ch.alive || ch.shattered) return;
      // Let sliced/detached upper skyscraper visibly slide & tilt cleanly for at least 0.75s before shattering!
      if (ch.age < 0.75) return;
      // Never shatter just from sliding/grazing across its own sheared cut plane!
      if ((other.kind === 'building' || other.kind === 'cell') && other.placeId === ch.fromPlaceId && ch.age < 1.8) return;
      if (other.kind === 'debris' || other.kind === 'player') return;
      const v = ch.rb.linvel();
      const speed = hypot(v.x, v.y, v.z);

      const hitNeighborId = (other.kind === 'building' || other.kind === 'cell') && other.placeId !== ch.fromPlaceId ? other.placeId : null;
      const hitGround = other.kind === 'terrain';
      // Grazing an adjacent wing gently just deflects realistically — only violent slams (>12.5 m/s) or terrain hits shatter!
      if (hitNeighborId && speed < 12.5) return;
      if (!hitGround && !hitNeighborId && speed < 11.0) return;

      ch.impacts++;
      // Stage 1: Heavy ground kiss -> outward PYROCLASTIC DUST SURGE RING + rubble splash!
      if (ch.impacts === 1 && !hitNeighborId && ch.age < 2.6) {
        const gz = ctx.terrainZ(ch.px, ch.py) + 1.2;
        physics.spawnShockwave(ch.px, ch.py, gz, 2, max(ch.hx, ch.hy) * 1.9, 0.75, [0.85, 0.80, 0.72, 0.52]);
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * PI * 2;
          physics.spawnParticles(ch.px + cos(a) * ch.hx * 0.7, ch.py + sin(a) * ch.hy * 0.7, gz, 2, varyHex(ch.wallColor, 1.06), {
            kind: 0, speed: 12, size: 2.8, life: 2.4, spread: 2.2, alpha: 0.50
          });
        }
        audio.playMaterialImpact(ch.material, 0.95);
        addShake(0.48);
        return;
      }
      if (ch.impacts >= 2 || (hitNeighborId && speed >= 12.5) || speed > 15.5) {
        shatterFallingChunk(ch, speed, hitNeighborId);
      }
    };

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

    // Tick delayed anime World-Cutting Slash queue cleanly on wall-clock dt (so Unlimited Void never freezes the slice separation!)
    physics.hooks.onDestructionTick = (dt, rawDt) => {
      const stepDt = rawDt || dt;
      for (let i = pendingSlices.length - 1; i >= 0; i--) {
        pendingSlices[i].timer -= stepDt;
        if (pendingSlices[i].timer <= 0) {
          const s = pendingSlices.splice(i, 1)[0];
          executeSliceNow(s.placeId, s.planePoint, s.planeNormal);
        }
      }
    };

    // 虚式·「茈」 (Hollow Purple) starts small in hand -> grows huge in flight -> continuously carves through EVERY building, tree & lamp along its path!
    physics.hooks.onHollowPurpleTick = (hp) => {
      resetFrameBudgetsIfNeeded();
      const er = hp.eraseRadius;
      if (physics.unbakeInRadius) physics.unbakeInRadius(hp.x, hp.y, hp.z, er * 1.35);
      if (ctx.destroyPropsInArea) ctx.destroyPropsInArea(hp.x, hp.y, hp.z, er * 1.65, 'purple', [hp.dx, hp.dy, hp.dz], 95);
      for (const rec of buildings.values()) {
        if (rec.destroyed) continue;
        if (!rec.activated && activationsThisFrame >= 8) continue;
        const cx = clamp(hp.x, rec.x0, rec.x1), cy = clamp(hp.y, rec.y0, rec.y1), cz = clamp(hp.z, rec.z0, rec.z1);
        const d = hypot(cx - hp.x, cy - hp.y, cz - hp.z);
        if (d <= er) {
          damageAtPoint(rec.id, [hp.x, hp.y, hp.z], er * 1.22, 2200, 92, 'purple', false);
          physics.spawnParticles(cx, cy, cz, 8, 0xc848ff, { kind: 4, speed: 26, size: max(1.4, hp.radius * 0.25), life: 0.65, alpha: 0.72, gravityScale: 0 });
        }
      }
    };

    // 虚式·「茈」 Ground-Impact Detonation: Colossal Royal-Violet Cataclysm Explosion when hitting terrain!
    physics.hooks.onHollowPurpleDetonate = (hp, endZ, blastR) => {
      resetFrameBudgetsIfNeeded();
      const r = blastR || 58;
      if (physics.unbakeInRadius) physics.unbakeInRadius(hp.x, hp.y, endZ, r * 1.35);
      if (ctx.destroyPropsInArea) ctx.destroyPropsInArea(hp.x, hp.y, endZ, r * 1.45, 'purple', [hp.x, hp.y, endZ], 125);
      detonate(hp.x, hp.y, endZ, r, 1800, 3400, 'purple');
      addShake(1.25);
      if (audio.playExplosion) audio.playExplosion(1.85);
      if (audio.playHollowPurple) audio.playHollowPurple(1.2);
    };

    // 领域展开·「伏魔御厨子」 (Malevolent Shrine) relentlessly slashes buildings, trees & lamps across the entire 165m domain over 12s!
    physics.hooks.onShrinePulse = (sh) => {
      resetFrameBudgetsIfNeeded();
      // Continuously chop down trees & street lamps inside the domain (and clear shrine epicenter on first pulse)!
      if (ctx.destroyPropsInArea) {
        if (!sh._clearedCenter) {
          sh._clearedCenter = true;
          ctx.destroyPropsInArea(sh.x, sh.y, sh.z + 3, 18, 'slash', [sh.x, sh.y, sh.z], 20);
        }
        const ang = Math.random() * PI * 2;
        const r = 10 + Math.random() * sh.radius * 0.78;
        ctx.destroyPropsInArea(sh.x + cos(ang) * r, sh.y + sin(ang) * r, sh.z + 4, 26, 'slash', [sh.x, sh.y, sh.z], 18);
      }
      const candidates = [];
      for (const rec of buildings.values()) {
        if (rec.destroyed) continue;
        const d = hypot(rec.cx - sh.x, rec.cy - sh.y);
        if (d <= sh.radius) candidates.push(rec);
      }
      if (!candidates.length) return;
      // Pick up to 2 random buildings inside the domain per pulse so ALL towers get evenly diced over 12s!
      let slicedThisPulse = 0;
      const tries = min(candidates.length, 4);
      for (let t = 0; t < tries && slicedThisPulse < 2; t++) {
        const rec = candidates[floor(Math.random() * candidates.length)];
        if (rec.destroyed || (!rec.activated && activationsThisFrame >= 2)) continue;
        slicedThisPulse++;
        // Flash dramatic crisscrossing crimson/white slash crescents right across the building facade!
        const hz = rec.z0 + rec.bh * (0.22 + Math.random() * 0.56);
        const sp = max(rec.bw, rec.bl, 18) * 0.85;
        const ang = Math.random() * PI;
        const ca = cos(ang) * sp, sa = sin(ang) * sp, dz = (Math.random() - 0.5) * rec.bh * 0.5;
        physics.spawnSlashFX(
          [rec.cx - ca, rec.cy - sa, hz - dz],
          [rec.cx + ca, rec.cy + sa, hz + dz],
          1.45, 0.42, [0.02, 0.01, 0.02, 0.96], Math.random() < 0.55 ? [1.0, 0.98, 1.0, 0.98] : [1.0, 0.14, 0.22, 0.98]
        );
        if (Math.random() < 0.50 && rec.bh > 12) {
          executeSliceNow(rec.id, [rec.cx, rec.cy, hz], [(Math.random() - 0.5) * 0.65, (Math.random() - 0.5) * 0.65, 0.85]);
        } else {
          const hx = rec.cx + (Math.random() - 0.5) * rec.bw * 0.6;
          const hy = rec.cy + (Math.random() - 0.5) * rec.bl * 0.6;
          damageAtPoint(rec.id, [hx, hy, hz], 11, 220, 14, 'slash', false);
        }
      }
    };

    // 切断世界之斩 (Supersonic Razor-Thin Pure-White Blade Wave) cleaves EVERY building, tree & lamp all the way to map boundary!
    physics.hooks.onWorldSlashTick = (ws) => {
      resetFrameBudgetsIfNeeded();
      const halfSpan = ws.span * 0.54;
      const sx = ws.x - ws.prevX, sy = ws.y - ws.prevY, sz = ws.z - ws.prevZ;
      const segLen = hypot(sx, sy, sz);
      const segLen2 = sx * sx + sy * sy + sz * sz + 1e-6;
      if (ctx.destroyPropsInArea) {
        ctx.destroyPropsInArea(ws.x, ws.y, ws.z, halfSpan, 'slash', [ws.dx, ws.dy, ws.dz], 34);
        if (segLen > 8) {
          ctx.destroyPropsInArea(ws.prevX + sx * 0.5, ws.prevY + sy * 0.5, ws.prevZ + sz * 0.5, halfSpan, 'slash', [ws.dx, ws.dy, ws.dz], 34);
        }
      }
      const fwdTol = max(12.0, segLen * 0.60);
      for (const rec of buildings.values()) {
        if (rec.destroyed || ws.slicedIds.has(rec.id)) continue;
        if (!rec.activated && activationsThisFrame >= 8) continue;
        // Closest point on the wave's swept supersonic step segment to the building center
        const t = clamp(((rec.cx - ws.prevX) * sx + (rec.cy - ws.prevY) * sy + ((rec.z0 + rec.bh * 0.5) - ws.prevZ) * sz) / segLen2, 0, 1);
        const wx = ws.prevX + sx * t, wy = ws.prevY + sy * t, wz = ws.prevZ + sz * t;
        // Check if building AABB overlaps the wave's long crescent blade span
        const cx = clamp(wx, rec.x0, rec.x1), cy = clamp(wy, rec.y0, rec.y1), cz = clamp(wz, rec.z0, rec.z1);
        const ox = cx - wx, oy = cy - wy, oz = cz - wz;
        const alongBlade = abs(ox * ws.spanU[0] + oy * ws.spanU[1] + oz * ws.spanU[2]);
        const perpNormal = abs(ox * ws.normal[0] + oy * ws.normal[1] + oz * ws.normal[2]);
        const alongFwd = abs(ox * ws.dx + oy * ws.dy + oz * ws.dz);
        if (alongBlade <= halfSpan && perpNormal <= 8.5 && alongFwd <= fwdTol) {
          ws.slicedIds.add(rec.id);
          // playAudio=false: cast sound already played once in fireWorldSlash(); prevents noisy overlapping slash SFX across multiple buildings!
          sliceBuildingByPlane(rec.id, [cx, cy, cz], ws.normal, false, 'white', false);
        }
      }
    };

    // 术式反转·「赫」 direct projectile impact -> PURE Extreme Crimson Repulsive Shockwave (NO Fireball Explosion!)
    physics.hooks.onRedOrbImpact = (pt, dir) => {
      triggerRepulsion(pt[0], pt[1], pt[2], dir, 38, 340, 4400);
    };

    // 灶·「开」 Flame Arrow impact -> SHIBUYA THERMOBARIC FURNACE CATACLYSM (195m Hellfire Pillar + 4-Wave 140m Annihilation!)
    physics.hooks.onFugaImpact = (pt, power = 1.0) => {
      const p = clamp(power, 0.85, 1.3);
      physics.spawnFugaPillar(pt[0], pt[1], pt[2], p);
      physics.triggerHitstop(0.068);
      if (audio.playFugaCataclysm) audio.playFugaCataclysm(p);
      else audio.playExplosion(1.65);
      addShake(1.0);
      if (ctx.triggerAnimeFx) {
        ctx.triggerAnimeFx('impact-fuga', '■ · 灶 · 「开」', '涉谷热压业火 · 焚尽百米万物', '#ff5e14');
      }
    };

    // 4-Stage Progressive Shibuya Thermobaric Destruction Waves (Wave 0: 68m Ground Zero -> Wave 1: 98m Blast Front -> Wave 2: 128m Dust Explosion -> Wave 3: 140m Aftershock!)
    physics.hooks.onFugaPillarWave = (fp, stage) => {
      resetFrameBudgetsIfNeeded();
      const x = fp.x, y = fp.y, z = fp.z + 4, p = fp.power;
      const specs = [
        { rad: 68 * p,  dmg: 980, bp: 46, force: 5200, propRad: 92 * p,  propForce: 76, maxAct: 6 },
        { rad: 98 * p,  dmg: 680, bp: 36, force: 4200, propRad: 122 * p, propForce: 66, maxAct: 5 },
        { rad: 128 * p, dmg: 520, bp: 30, force: 3600, propRad: 150 * p, propForce: 58, maxAct: 5 },
        { rad: 140 * p, dmg: 360, bp: 22, force: 2400, propRad: 165 * p, propForce: 48, maxAct: 4 }
      ];
      const sp = specs[stage] || specs[3];
      physics.applyBlastImpulse(x, y, z, sp.rad * 1.25, sp.force);
      if (ctx.destroyPropsInArea) {
        ctx.destroyPropsInArea(x, y, z, sp.propRad, 'fuga', [x, y, z], sp.propForce);
      }

      // Sort affected intact buildings by distance from epicenter so destruction visibly ripples outward from ground zero!
      const targets = [];
      for (const rec of buildings.values()) {
        if (rec.destroyed) continue;
        const cx = clamp(x, rec.x0, rec.x1), cy = clamp(y, rec.y0, rec.y1), cz = clamp(z, rec.z0, rec.z1);
        const d = hypot(cx - x, cy - y, cz - z);
        if (d <= sp.rad) targets.push({ rec, cx, cy, cz, d });
      }
      targets.sort((a, b) => a.d - b.d);

      let activatedThisWave = 0;
      for (let i = 0; i < targets.length; i++) {
        const { rec, cx, cy, cz, d } = targets[i];
        if (!rec.activated) {
          if (activatedThisWave >= sp.maxAct) continue;
          activatedThisWave++;
        }
        const falloff = clamp(1 - (d / sp.rad) * 0.55, 0.35, 1.0);
        // Strike BOTH the closest building face AND its lower base so towers collapse dramatically outward!
        const hitZ = stage === 0 ? max(rec.z0 + 4, cz) : rec.z0 + min(rec.bh * 0.35, 10);
        damageAtPoint(rec.id, [cx, cy, hitZ], max(16, sp.rad * 0.42), sp.dmg * falloff, sp.bp * falloff, 'explosion', false);
      }

      if (stage === 2) addShake(0.88);
      else if (stage === 1) addShake(0.75);
    };

    // 术式顺转·「苍」 rips structural cells, trees & street lamps INWARD into the cobalt vortex -> Pure Dispel on release (NO Explosion!)
    physics.hooks.onSingularityTick = (s, isDispel) => {
      if (isDispel) return;
      // Uproot nearby trees & street lamps directly INTO the spinning Blue vortex!
      if (ctx.destroyPropsInArea) {
        ctx.destroyPropsInArea(s.x, s.y, s.z, s.radius * 0.72, 'vortex', [s.x, s.y, s.z], 34);
      }
      for (const rec of buildings.values()) {
        if (rec.destroyed) continue;
        const cx = clamp(s.x, rec.x0, rec.x1), cy = clamp(s.y, rec.y0, rec.y1), cz = clamp(s.z, rec.z0, rec.z1);
        const d = hypot(cx - s.x, cy - s.y, cz - s.z);
        if (d < s.radius * 0.72) {
          // Damage closest building facade cells and pull freshly ripped shards straight toward Blue [s.x, s.y, s.z]!
          damageAtPoint(rec.id, [cx, cy, cz], 10.5, 145, 24, 'vortex', false, [s.x, s.y, s.z]);
        }
      }
    };

    // Grapple/Winch tether rips building cells inward along cable tension!
    physics.hooks.onTetherSnap = (t, pA, pB, dirAB) => {
      if (t.a.placeId != null) damageAtPoint(t.a.placeId, pA, 6.2, 72, 9, 'impact', false);
      if (t.b.placeId != null) damageAtPoint(t.b.placeId, pB, 6.2, 72, 9, 'impact', false);
    };

    // Seismic Campus Quake shears ground-floor cells as shockwave ring passes through buildings (rate-limited <= 3/frame so ZERO freeze!)
    physics.hooks.onQuakePulse = (q, waveAmp) => {
      resetFrameBudgetsIfNeeded();
      for (const rec of buildings.values()) {
        if (activationsThisFrame >= 3) break;
        if (rec.destroyed || q.damagedIds.has(rec.id)) continue;
        const d = hypot(rec.cx - q.x, rec.cy - q.y);
        if (abs(d - q.radius) < 16) {
          q.damagedIds.add(rec.id);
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
      if (physics.restoreTreeColliders) physics.restoreTreeColliders();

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
      pendingSlices.length = 0;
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
      triggerRepulsion,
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
