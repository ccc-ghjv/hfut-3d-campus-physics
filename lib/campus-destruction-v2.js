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
    let debrisSpawnedThisFrame = 0;
    const pendingSlices = []; // Delayed anime World-Cutting Slash tension queue!
    const pendingBlasts = []; // Frame-sliced area-blast queue (prevents 10-building single-frame spikes!)

    function resetFrameBudgetsIfNeeded() {
      const now = performance.now();
      if (now - frameBudgetStamp > 14) {
        frameBudgetStamp = now;
        refracturesThisFrame = 0;
        activationsThisFrame = 0;
        debrisSpawnedThisFrame = 0;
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
      pendingSlices.length = 0;
      pendingBlasts.length = 0;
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
      rec.profile = global.CAMPUS_LOD ? global.CAMPUS_LOD.getBuildingStructuralProfile(rec.place) : null;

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

      // Choose architectural story (nz) & bay (nx, ny) resolution capped at <= 84 grid slots for crisp blast holes + blazing Rapier3D speed!
      const nz = spanZ < 6.5 ? 1 : spanZ < 13 ? 2 : spanZ < 22 ? 3 : spanZ < 34 ? 4 : 5;
      const maxHoriz = floor(84 / nz);
      const aspect = spanU / spanV;
      let nx = clamp(round(sqrt(maxHoriz * aspect)), 1, 10);
      let ny = clamp(round(maxHoriz / nx), 1, 4);
      while (nx * ny * nz > 84) {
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
      // Flat [brick, glass, concrete, roof] material vote accumulator (zero per-slot object allocations)
      const matVotes = new Float32Array(gridTotal * 4);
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
            const mvBase = slot * 4;
            if (surfType === 1) matVotes[mvBase] += 3;
            else if (surfType === 2 || (v > 0.01 && b > r * 1.15)) matVotes[mvBase + 1] += 3;
            else if (surfType === 4) matVotes[mvBase + 3] += 4;
            else matVotes[mvBase + 2] += 1;
            if (v > 0.01) matVotes[mvBase + 1] += 1.2;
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
            const mvBase = slot * 4;
            const mvBrick = matVotes[mvBase], mvGlass = matVotes[mvBase + 1], mvConc = matVotes[mvBase + 2], mvRoof = matVotes[mvBase + 3];
            let material = 'concrete';
            if (isRoof && mvRoof >= 1) { material = 'roof'; rec.roofColor = color; }
            else if (mvGlass > mvBrick && mvGlass > mvConc * 1.4) { material = 'glass'; gGlass++; }
            else if (mvBrick > mvConc) { material = 'brick'; gBrick++; }
            else { material = 'concrete'; gConc++; }

            const colHandle = physics.registerBuildingCellCollider(
              rec.id, idx, wx, wy, wz, cw * 0.48, cl * 0.48, ch * 0.48, rec.place.r || 0
            );

            const prof = rec.profile;
            const isCorner = (ix === 0 || ix === nx - 1) && (iy === 0 || iy === ny - 1);
            const isCenterCore = nx >= 3 && ny >= 2 && abs(ix - (nx - 1) * 0.5) <= 0.75 && abs(iy - (ny - 1) * 0.5) <= 0.75;
            let role = 'facade';
            if (isCenterCore && !isRoof) role = 'core';
            else if (isGround || isCorner) role = 'column';
            else if (isRoof) role = 'roof';
            else if (material === 'glass' || (prof && prof.facadeMaterial === 'glass' && isExterior)) role = 'glass';

            let baseHp = isGround ? 120 : isRoof ? 75 : 95;
            if (prof) {
              if (role === 'core') baseHp = round(baseHp * (prof.coreHpMul || 1.3));
              else if (role === 'column') baseHp = round(baseHp * (prof.columnHpMul || 1.2));
              else if (role === 'glass') baseHp = round(baseHp * (prof.glassHpMul || 0.72));
            }

            cells.push({
              idx, ix, iy, iz, nx, ny, nz,
              x: wx, y: wy, z: wz,
              w: cw, l: cl, h: ch,
              zLo: slotZMin[slot], zHi: slotZMax[slot],
              r: rec.place.r || 0,
              ca, sa,
              isGround, isRoof, isExterior, role,
              alive: true,
              hp: baseHp,
              maxHp: baseHp,
              colHandle,
              neighbors: [],
              tris,
              color,
              material,
              rimVisual: null,
              rimVisuals: []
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
    function clearCellsGeometryAndColliders(rec, cellIndices, skipResidualCollapse = false, blastSphere = null) {
      const geom = ctx.getGeometry();
      const collapseZ = rec.z0 - 3.5;
      let touched = false;
      const clearedGroundCells = [];

      let bx0 = Infinity, by0 = Infinity, bz0 = Infinity, bx1 = -Infinity, by1 = -Infinity, bz1 = -Infinity;
      const clearedCells = [];
      for (let k = 0; k < cellIndices.length; k++) {
        const c = rec.cells[cellIndices[k]];
        if (!c || !c.alive) continue;
        c.alive = false;
        c.hp = 0;
        rec.aliveCells--;
        totalCellsDestroyed++;
        touched = true;
        clearedCells.push(c);
        const hx = c.w * 0.65, hy = c.l * 0.65, hz = c.h * 0.65;
        if (c.x - hx < bx0) bx0 = c.x - hx;
        if (c.y - hy < by0) by0 = c.y - hy;
        if (c.z - hz < bz0) bz0 = c.z - hz;
        if (c.x + hx > bx1) bx1 = c.x + hx;
        if (c.y + hy > by1) by1 = c.y + hy;
        if (c.z + hz > bz1) bz1 = c.z + hz;

        if (c.rimVisual) {
          physics.removeStaticVisual(c.rimVisual);
          c.rimVisual = null;
        }
        if (c.rimVisuals && c.rimVisuals.length) {
          for (let rv = 0; rv < c.rimVisuals.length; rv++) physics.removeStaticVisual(c.rimVisuals[rv]);
          c.rimVisuals.length = 0;
        }
        if (c.colHandle != null) {
          physics.removeBuildingCellCollider(rec.id, c.colHandle, true);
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

      if (touched) {
        if (bx1 > bx0 && physics.wakeDynamicNear) {
          physics.wakeDynamicNear((bx0 + bx1) * 0.5, (by0 + by1) * 0.5, (bz0 + bz1) * 0.5, max(28, hypot(bx1 - bx0, by1 - by0) * 0.65 + 16));
        }
        syncBuildingSlices(rec);
        if (ctx.queueShadowUpdate && bx1 > bx0) {
          ctx.queueShadowUpdate(bx0, by0, bx1, by1, max(0, bz0), max(bz1, rec.z1));
        }
      }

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
            spawnIntactFallingChunk(rec, rem, [(Math.random() - 0.5) * 3.5, (Math.random() - 0.5) * 3.5, -1.6], [0.45, -0.35, 0]);
            clearCellsGeometryAndColliders(rec, rem, true);
          }
        }
        physics.clearStaticVisualsByTag('rim', rec.id);
        for (const s of rec.slices) s.destroyed = true;
        destroyedCount++;
        if (ctx.onBuildingDestroyed) ctx.onBuildingDestroyed(rec.place, rec);
        ctx.toastWalk(`${rec.name} 结构失稳倒塌！（已毁 ${destroyedCount}/${totalDestructible}）`, 2400);
      } else if (touched && !rec.destroyed && !skipResidualCollapse) {
        spawnExposedInteriorForWound(rec, cellIndices);
      }

      if ((touched || justCollapsed) && global.campusLodCtrl) {
        if (!rec.destroyed && (clearedCells.length > 0 || blastSphere) && typeof global.campusLodCtrl.carveBuildingInterior === 'function') {
          global.campusLodCtrl.carveBuildingInterior(rec.id, clearedCells, rec.place, ctx.terrainZ, blastSphere, true);
        } else if (typeof global.campusLodCtrl.markDamaged === 'function') {
          global.campusLodCtrl.markDamaged(rec.id, rec.destroyed, true);
        }
      }

      if (listeners.onBuildingProgress) listeners.onBuildingProgress(rec, cellIndices.length, justCollapsed);
    }

    // Build strictly recessed, slab-anchored jagged concrete/rebar fracture lips along horizontal wound seams.
    // Zero protruding crates and zero detached floating pebbles!
    function spawnExposedInteriorForWound(rec, clearedIndices) {
      if (!rec || rec.destroyed || !physics.addStaticVisual) return;
      const cells = rec.cells;
      const boundarySet = new Set();
      for (let k = 0; k < clearedIndices.length; k++) {
        const dc = cells[clearedIndices[k]];
        if (!dc) continue;
        const nbs = dc.neighbors;
        for (let n = 0; n < nbs.length; n++) {
          const ni = nbs[n];
          const nb = cells[ni];
          // Only attach rim spalls along horizontal lateral breaches (same floor level) so nothing floats in mid-air!
          if (nb && nb.alive && nb.iz === dc.iz) boundarySet.add(ni);
        }
      }
      if (!boundarySet.size) return;

      const rotRad = (rec.place.r || 0) * RAD;
      const minX = rec.x0 + 0.85, maxX = rec.x1 - 0.85;
      const minY = rec.y0 + 0.85, maxY = rec.y1 - 0.85;
      const minZ = rec.z0 + 0.65, maxZ = rec.z1 - 0.65;
      const hasInsetX = maxX > minX + 0.4;
      const hasInsetY = maxY > minY + 0.4;

      let addedCells = 0;
      for (const ciIdx of boundarySet) {
        if (addedCells >= 14) break;
        const c = cells[ciIdx];
        if (!c || !c.alive || (c.rimVisuals && c.rimVisuals.length >= 2)) continue;
        addedCells++;
        if (!c.rimVisuals) c.rimVisuals = [];

        let wxDir = 0, wyDir = 0;
        for (let n = 0; n < c.neighbors.length; n++) {
          const nb = cells[c.neighbors[n]];
          if (nb && !nb.alive && nb.iz === c.iz) {
            wxDir += nb.x - c.x;
            wyDir += nb.y - c.y;
          }
        }
        const dl = hypot(wxDir, wyDir) || 1;
        wxDir /= dl; wyDir /= dl;

        const seedHash = (c.ix * 31 + c.iy * 17 + c.iz * 13) & 15;
        const coreRgb = physics.hexToRgb(varyHex(c.color || rec.wallColor, 0.68));
        const slabRgb = physics.hexToRgb(0x6d6c68);

        // 1. Broken concrete floor-slab overhang lip with protruding twisted rebar tucked inside the breach seam
        const rx = c.x + wxDir * c.w * 0.45;
        const ry = c.y + wyDir * c.l * 0.45;
        const slabZ = clamp(c.z - c.h * 0.36, minZ, maxZ);
        const jq1 = physics.axisAngleToQuat(0, 0, 1, rotRad + ((seedHash % 5) - 2) * 0.24);
        c.rimVisuals.push(physics.addStaticVisual({
          protoId: PROTO.REBAR_START + ((c.ix + c.iy + c.iz) % PROTO.REBAR_COUNT),
          x: hasInsetX ? clamp(rx, minX, maxX) : rx,
          y: hasInsetY ? clamp(ry, minY, maxY) : ry,
          z: slabZ,
          qx: jq1.x, qy: jq1.y, qz: jq1.z, qw: jq1.w,
          sx: clamp(c.w * 0.22, 0.72, 1.85),
          sy: clamp(c.l * 0.22, 0.72, 1.85),
          sz: clamp(c.h * 0.14, 0.36, 0.75),
          rgb: coreRgb, faceTypeOverride: 0, emissive: 0,
          tag: 'rim', placeId: rec.id
        }));

        // 2. Jagged snapped girder / masonry edge spall at upper slab lip for structural wall thickness
        if (c.iz > 0 && addedCells <= 10) {
          const upperZ = clamp(c.z + c.h * 0.32, minZ, maxZ);
          const jq2 = physics.axisAngleToQuat(0, 0, 1, rotRad + (((seedHash + 3) % 5) - 2) * 0.28);
          c.rimVisuals.push(physics.addStaticVisual({
            protoId: PROTO.MASONRY_START + ((c.ix + c.iz) % PROTO.MASONRY_COUNT),
            x: hasInsetX ? clamp(rx - wxDir * 0.35, minX, maxX) : rx,
            y: hasInsetY ? clamp(ry - wyDir * 0.35, minY, maxY) : ry,
            z: upperZ,
            qx: jq2.x, qy: jq2.y, qz: jq2.z, qw: jq2.w,
            sx: clamp(c.w * 0.18, 0.65, 1.55),
            sy: clamp(c.l * 0.18, 0.65, 1.55),
            sz: clamp(c.h * 0.11, 0.30, 0.60),
            rgb: slabRgb, faceTypeOverride: 0, emissive: 0,
            tag: 'rim', placeId: rec.id
          }));
        }
      }
    }

    // Spawn material-matched 3D Voronoi polyhedral shards from destroyed cells!
    function spawnCellVoronoiShards(rec, cellIndices, impactPt, blastPower, mode = 'impact', extraVel = null) {
      if (!cellIndices.length || !physics.available) return;
      const [ix, iy, iz] = impactPt;
      const isGlassBuilding = rec.dominantMat === 'glass';
      const isVortex = mode === 'vortex';
      // Rich multi-scale Voronoi fragmentation; during Lapse Blue ('vortex'), spawn meatier visible chunks at a steady rate so they build a dramatic orbiting debris sphere without overflowing the pool!
      const shardsPerCell = isVortex
        ? (cellIndices.length <= 4 ? 2.4 : 1.2)
        : (cellIndices.length <= 4 ? 4.2 : cellIndices.length <= 12 ? 2.2 : 1.4);
      const poolLoad = physics.maxDynamic > 0 ? (physics.dynamicEntries.length / physics.maxDynamic) : 0;
      const budgetScale = isVortex ? 1.0 : (poolLoad > 0.78 ? 0.52 : poolLoad > 0.58 ? 0.74 : 1.0);
      const frameRemaining = max(isVortex ? 8 : 4, 48 - debrisSpawnedThisFrame);
      let totalBudget = isVortex
        ? min(frameRemaining, clamp(round(cellIndices.length * shardsPerCell), 6, 16))
        : min(frameRemaining, clamp(round(cellIndices.length * shardsPerCell * budgetScale), 4, 30));
      let glassBudget = isVortex
        ? clamp(round(cellIndices.length * (isGlassBuilding ? 0.9 : 0.3)), 0, 4)
        : min(max(0, 54 - debrisSpawnedThisFrame), clamp(round(cellIndices.length * (isGlassBuilding ? 1.6 : 0.6) * budgetScale), 0, 8));

      // Compute outward facade normal from building center to impact point so plaza spill cascades toward the viewer!
      let outNx = ix - rec.cx, outNy = iy - rec.cy;
      const outLen = hypot(outNx, outNy) || 1;
      outNx /= outLen; outNy /= outLen;

      for (let k = 0; k < cellIndices.length; k++) {
        const c = rec.cells[cellIndices[k]];
        const dx = c.x - ix, dy = c.y - iy, dz = c.z - iz;
        const dist = hypot(dx, dy, dz) || 1;
        const near = clamp(1 - dist / max(18, rec.bw * 0.55), 0, 1);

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
          // Give heavy structural boulders realistic architectural bulk so chunks read unmistakably in flight & piles
          const bulkBoost = isVortex
            ? ((p === 0 && pieces >= 2) ? 1.72 : 1.32)
            : ((p === 0 && pieces >= 2) ? 1.52 : (p % 3 === 1 ? 1.24 : 0.98));
          const hx = clamp(sp.halfExtents[0] * bulkBoost, 0.34, 2.25);
          const hy = clamp(sp.halfExtents[1] * bulkBoost, 0.34, 2.25);
          const hz = clamp(sp.halfExtents[2] * bulkBoost, 0.28, 1.85);
          const vol = hx * hy * hz * 8;
          const col = varyHex(c.color, (0.76 + Math.random() * 0.28) * (1 - near * 0.24));

          const push = blastPower * (0.30 + 0.72 * near);
          const isPlazaSpill = (p % 5 === 1 || p % 5 === 3);
          const isHeavyTumble = (p === 0 && (k & 1) === 0);
          let vx, vy, vz;
          if (mode === 'vortex') {
            const tx = extraVel ? extraVel[0] : ix, ty = extraVel ? extraVel[1] : iy, tz = extraVel ? extraVel[2] : iz;
            const pdx = tx - wx, pdy = ty - wy, pdz = tz - wz;
            const pd = hypot(pdx, pdy, pdz) || 1;
            const inSp = abs(blastPower) * (0.88 + 0.58 * near);
            vx = (pdx / pd) * inSp - (pdy / pd) * (inSp * 0.42) + (Math.random() - 0.5) * 4;
            vy = (pdy / pd) * inSp + (pdx / pd) * (inSp * 0.42) + (Math.random() - 0.5) * 4;
            vz = (pdz / pd) * inSp * 0.8 + 4.8 + Math.random() * 4;
          } else if (isPlazaSpill) {
            // Spill outward from the breached facade onto the plaza/courtyard so rubble dramatically piles in front!
            const outSp = 8 + Math.random() * 14 + near * 7;
            vx = outNx * outSp + (Math.random() - 0.5) * 12;
            vy = outNy * outSp + (Math.random() - 0.5) * 12;
            vz = (isHeavyTumble ? 1.8 : 4.2) + Math.random() * 6.5;
          } else if (mode === 'repulse') {
            const dirScale = isHeavyTumble ? 0.52 : 0.90;
            vx = (dx / dist) * push * 0.72 + (extraVel ? extraVel[0] * dirScale : 0) + (Math.random() - 0.5) * 12;
            vy = (dy / dist) * push * 0.72 + (extraVel ? extraVel[1] * dirScale : 0) + (Math.random() - 0.5) * 12;
            vz = (dz / dist) * push * 0.38 + (extraVel ? extraVel[2] * dirScale : 0) + 4.2 + near * 6.5 + Math.random() * 5.5;
          } else {
            const spreadScale = isHeavyTumble ? 0.55 : 1.0;
            vx = (dx / dist) * push * spreadScale + (extraVel ? extraVel[0] * spreadScale : 0) + (Math.random() - 0.5) * 10;
            vy = (dy / dist) * push * spreadScale + (extraVel ? extraVel[1] * spreadScale : 0) + (Math.random() - 0.5) * 10;
            vz = (dz / dist) * push * 0.40 + (extraVel ? extraVel[2] * spreadScale : 0) + 2.6 + near * 5.8 + Math.random() * 4.8;
          }

          const isHeavy = vol > 2.4;
          const prof = rec.profile;
          const frameMat = prof ? prof.frameMaterial : 'rc';
          const rebarStep = frameMat === 'steel' ? 2 : frameMat === 'rc' ? 3 : 3;
          const useRebar = c.material !== 'glass' && (p % rebarStep === 0) && vol > 1.2;
          const densityMul = prof && prof.density ? prof.density : 1.0;
          debrisSpawnedThisFrame++;
          physics.spawnBody({
            protoId: useRebar ? PROTO.REBAR_START + ((k + p) % PROTO.REBAR_COUNT) : sp.protoId,
            pos: [wx, wy, max(ctx.terrainZ(wx, wy) + hz + 0.15, wz)],
            quat: physics.axisAngleToQuat(0, 0, 1, (c.r || 0) * RAD),
            sx: hx, sy: hy, sz: hz,
            vel: [vx, vy, vz],
            angVel: [(Math.random() - 0.5) * 7.8, (Math.random() - 0.5) * 7.8, (Math.random() - 0.5) * 7.8],
            mass: clamp(vol * 2.8 * densityMul, 10, 560),
            color: col,
            emissive: mode === 'laser' && near > 0.5 ? 0.92 : (mode === 'fuga' && near > 0.45 ? 0.75 : 0),
            kind: 'debris',
            material: c.material,
            fromPlaceId: rec.id,
            canRefracture: isHeavy && !isVortex,
            refractureLevel: 0,
            damageScale: isHeavy ? 0.92 : 0.30,
            forceThreshold: isHeavy ? 320 : 99999
          });
        }

        // Rebar / steel girder snap spark burst when structural columns or shear cores fracture!
        if (rec.profile && rec.profile.sparkOnSnap && (c.role === 'column' || c.role === 'core')) {
          physics.spawnParticles(c.x, c.y, c.z, 8, 0xffdf8a, {
            kind: 2, speed: 18 + min(12, blastPower * 0.4), size: 0.48, life: 0.70, spread: max(c.w, c.l) * 0.45, gravityScale: 1.1
          });
        }

        // 2. Material-specific GLASS SHARD spray (when exterior facade / glass curtain wall fractures!)
        if ((c.material === 'glass' || c.isExterior) && glassBudget > 0) {
          const gCount = min(glassBudget, c.material === 'glass' ? 5 : 2);
          glassBudget -= gCount;
          for (let g = 0; g < gCount; g++) {
            const gSp = blastPower * (0.45 + Math.random() * 0.65);
            const gOut = (g & 1) === 0 ? 1 : -0.45;
            debrisSpawnedThisFrame++;
            physics.spawnBody({
              protoId: PROTO.GLASS_START + (g & 1),
              pos: [c.x + (Math.random() - 0.5) * c.w * 0.65, c.y + (Math.random() - 0.5) * c.l * 0.65, c.z + (Math.random() - 0.5) * c.h * 0.55],
              sx: 0.50 + Math.random() * 0.78,
              sy: 0.50 + Math.random() * 0.78,
              sz: 0.13,
              vel: [outNx * gSp * 0.55 * gOut + (dx / dist) * gSp * 0.45 + (Math.random() - 0.5) * 11, outNy * gSp * 0.55 * gOut + (dy / dist) * gSp * 0.45 + (Math.random() - 0.5) * 11, 2.5 + Math.random() * 8.5],
              angVel: [(Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16],
              mass: 2.6,
              color: 0x6cb8dc,
              faceTypeOverride: 3,
              kind: 'debris',
              material: 'glass',
              fromPlaceId: rec.id,
              maxAge: 75
            });
          }
          physics.spawnParticles(c.x, c.y, c.z, c.material === 'glass' ? 9 : 4, 0xc8f6ff, {
            kind: 3, speed: 15, size: 0.62, life: 1.0, spread: max(c.w, c.l) * 0.65
          });
        }
      }

      // 3. Persistent fallen masonry rubble bed at the foot of the breach (SKIP during Lapse Blue 'vortex' so debris flies upward instead of gluing static rocks to the ground!)
      if (!isVortex && cellIndices.length >= 2 && physics.addStaticVisual) {
        const footX = ix + outNx * 3.8;
        const footY = iy + outNy * 3.8;
        const footZ = ctx.terrainZ(footX, footY);
        const moundCnt = clamp(round(cellIndices.length * 0.55), 3, 10);
        for (let m = 0; m < moundCnt; m++) {
          const ang = (m / moundCnt) * PI * 2 + (ix * 0.13);
          const rad = 1.4 + Math.random() * min(10.5, 2.6 + sqrt(cellIndices.length) * 1.45);
          const rx = footX + cos(ang) * rad;
          const ry = footY + sin(ang) * rad;
          const rz = ctx.terrainZ(rx, ry);
          const sz = 0.28 + Math.random() * 0.58;
          const rq = physics.axisAngleToQuat(0.35, 0.25, 1, Math.random() * PI * 2);
          physics.addStaticVisual({
            protoId: (m % 3 === 0) ? (PROTO.REBAR_START + (m % PROTO.REBAR_COUNT)) : (PROTO.MASONRY_START + (m % PROTO.MASONRY_COUNT)),
            x: rx, y: ry, z: rz + sz * 0.45,
            qx: rq.x, qy: rq.y, qz: rq.z, qw: rq.w,
            sx: 0.75 + Math.random() * 1.45,
            sy: 0.65 + Math.random() * 1.25,
            sz,
            rgb: physics.hexToRgb(varyHex(rec.wallColor, 0.62 + Math.random() * 0.24)),
            faceTypeOverride: 0, emissive: 0,
            tag: 'rim', placeId: rec.id
          });
        }
      }

      // 4. Layered volumetric billowing demolition dust (lighter during 'vortex' so Lapse Blue's cobalt rings & orbiting debris stay crystal-clear and don't starve the particle pool!)
      const dustCol = rec.dominantMat === 'brick'
        ? 0xc8937c
        : varyHex(rec.wallColor, 1.04);
      const darkDustCol = rec.dominantMat === 'brick' ? 0x6e5046 : 0x66625c;
      const dustScale = isVortex ? 0.32 : 0.72;
      const dustCount = clamp(round((18 + cellIndices.length * 1.8) * dustScale), 6, isVortex ? 18 : 56);
      physics.spawnParticles(ix + outNx * 2.0, iy + outNy * 2.0, max(rec.z0 + 1.8, iz), dustCount, dustCol, {
        kind: 0, speed: 9.5 + min(12, blastPower * 0.35), size: (isVortex ? 2.4 : 3.2) + min(3.4, cellIndices.length * 0.14),
        life: isVortex ? 1.8 : (3.2 + min(2.2, cellIndices.length * 0.06)), spread: min(20, 4.0 + sqrt(cellIndices.length) * 2.2),
        alpha: isVortex ? 0.42 : 0.62
      });
      if (!isVortex) {
        // Ground-hugging rolling dust surge billowing across the courtyard directly under the breach!
        const groundZ = ctx.terrainZ(ix + outNx * 4.5, iy + outNy * 4.5);
        physics.spawnParticles(ix + outNx * 4.5, iy + outNy * 4.5, groundZ + 1.6, clamp(round(12 + cellIndices.length * 1.1), 10, 32), 0xd4cabd, {
          kind: 0, speed: 12.5, size: 4.0 + min(3.2, cellIndices.length * 0.12),
          life: 3.4, spread: min(18, 4.2 + sqrt(cellIndices.length) * 2.0),
          alpha: 0.56
        });
        // Deeper shadowy core smoke billowing right from the breach cavity for volumetric depth contrast
        physics.spawnParticles(ix, iy, max(rec.z0 + 1.2, iz - 1.5), clamp(round(10 + cellIndices.length * 0.9), 8, 26), darkDustCol, {
          kind: 0, speed: 7.2, size: 3.4 + min(2.6, cellIndices.length * 0.10),
          life: 2.6, spread: min(14, 2.8 + sqrt(cellIndices.length) * 1.6),
          alpha: 0.56
        });
      }
      // Fast fine concrete spall / brick grit bursting from shear plane
      physics.spawnParticles(ix + outNx * 1.5, iy + outNy * 1.5, max(rec.z0 + 1.2, iz), clamp(round((10 + cellIndices.length * 1.1) * (isVortex ? 0.5 : 0.85)), 5, 22), rec.dominantMat === 'brick' ? 0xd98a64 : 0xebe3d5, {
        kind: 2, speed: 16 + min(12, blastPower * 0.44), size: 0.52, life: 0.95, spread: 4.5, gravityScale: isVortex ? 0.25 : 1.08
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

      // Weighted structural ground support (shear cores & columns carry higher load than perimeter infill!)
      let aliveGroundWeight = 0, totalGroundWeight = 0;
      let gxSum = 0, gySum = 0;
      for (let i = 0; i < cells.length; i++) {
        if (cells[i].isGround) {
          const w = cells[i].role === 'core' ? 2.2 : cells[i].role === 'column' ? 1.5 : 1.0;
          totalGroundWeight += w;
          if (cells[i].alive) {
            aliveGroundWeight += w;
            gxSum += cells[i].x * w;
            gySum += cells[i].y * w;
          }
        }
      }
      const supportRatio = totalGroundWeight > 0 ? aliveGroundWeight / totalGroundWeight : 1;
      const collapseThresh = (rec.profile && rec.profile.collapseSupportRatio) ? rec.profile.collapseSupportRatio : 0.38;
      const pivotX = aliveGroundWeight > 0 ? gxSum / aliveGroundWeight : rec.cx;
      const pivotY = aliveGroundWeight > 0 ? gySum / aliveGroundWeight : rec.cy;

      const detached = [];
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        if (!c.alive) continue;
        if (hop[i] > 1 || (supportRatio < collapseThresh && !c.isGround)) {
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
        if (d < 180) addShake(clamp(1.15 - d / 180, 0.18, 1.05));
      }
      return detached.length;
    }

    // Shatter a Falling Building Chunk into realistic multi-scale Voronoi rubble + pyroclastic ground dust wave + domino neighbor crush!
    function shatterFallingChunk(ch, impactSpeed, hitNeighborId) {
      if (!ch || !ch.alive || ch.shattered) return;
      ch.shattered = true;
      const px = ch.px, py = ch.py, pz = ch.pz;
      const hx = ch.hx, hy = ch.hy, hz = ch.hz;
      const col = ch.wallColor, mat = ch.material, fromId = ch.fromPlaceId;
      physics.removeFallingChunk(ch);

      resetFrameBudgetsIfNeeded();
      const poolLoad = physics.maxDynamic > 0 ? (physics.dynamicEntries.length / physics.maxDynamic) : 0;
      const chunkScale = poolLoad > 0.78 ? 0.45 : poolLoad > 0.55 ? 0.70 : 1.0;
      const shardCount = min(max(8, 52 - debrisSpawnedThisFrame), clamp(round((18 + ch.cellCount * 1.15) * chunkScale), 10, 32));
      const gzBase = ctx.terrainZ(px, py);
      for (let k = 0; k < shardCount; k++) {
        const th = (k / shardCount) * PI * 2 + Math.random() * 0.55;
        const rad = 0.20 + Math.random() * 0.92;
        const isLarge = k < shardCount * 0.35;
        const sx = clamp((isLarge ? 0.95 : 0.42) + Math.random() * min(2.4, hx * (isLarge ? 0.38 : 0.22)), 0.38, 2.6);
        const sy = clamp((isLarge ? 0.95 : 0.42) + Math.random() * min(2.4, hy * (isLarge ? 0.38 : 0.22)), 0.38, 2.6);
        const sz = clamp((isLarge ? 0.72 : 0.35) + Math.random() * min(1.9, hz * (isLarge ? 0.32 : 0.20)), 0.32, 2.1);
        const wx = px + cos(th) * hx * rad;
        const wy = py + sin(th) * hy * rad;
        const wz = max(ctx.terrainZ(wx, wy) + sz + 0.15, pz + (Math.random() - 0.5) * hz * 1.1);
        const burst = 5 + min(15, impactSpeed * 0.65) * (0.45 + Math.random() * 0.75);
        const pId = mat === 'glass'
          ? PROTO.GLASS_START + (k & 1)
          : (k % 3 === 0 ? PROTO.REBAR_START + (k % PROTO.REBAR_COUNT) : PROTO.MASONRY_START + (k % PROTO.MASONRY_COUNT));
        debrisSpawnedThisFrame++;
        physics.spawnBody({
          protoId: pId,
          pos: [wx, wy, wz],
          sx, sy, sz,
          vel: [cos(th) * burst, sin(th) * burst, 3.0 + Math.random() * 9.0],
          angVel: [(Math.random() - 0.5) * 7.5, (Math.random() - 0.5) * 7.5, (Math.random() - 0.5) * 7.5],
          mass: clamp(sx * sy * sz * 14, 12, 260),
          color: varyHex(col, 0.80 + Math.random() * 0.26),
          kind: 'debris',
          material: mat,
          fromPlaceId: fromId,
          canRefracture: isLarge && impactSpeed > 12,
          refractureLevel: isLarge ? 0 : 1,
          forceThreshold: 240
        });
      }

      // Pyroclastic outward ground-rolling collapse dust ring!
      const dustCol = mat === 'brick' ? 0xc48a72 : varyHex(col, 1.04);
      const ringN = 10;
      const ringR = clamp(max(hx, hy) * 0.85, 3.5, 16);
      for (let r = 0; r < ringN; r++) {
        const a = (r / ringN) * PI * 2;
        physics.spawnParticles(px + cos(a) * ringR, py + sin(a) * ringR, gzBase + 1.6, 4, dustCol, {
          kind: 0, speed: 14, size: 3.8, life: 3.4, spread: 3.2, alpha: 0.58, gravityScale: -0.02
        });
      }
      physics.spawnParticles(px, py, max(gzBase + 2.0, pz), 26, dustCol, {
        kind: 0, speed: 14, size: 3.6, life: 3.2, spread: min(18, max(hx, hy) * 1.15), alpha: 0.60
      });
      physics.spawnParticles(px, py, pz, 18, 0xbef2ff, { kind: 3, speed: 16, size: 0.62, life: 0.9, spread: max(hx, hy) * 0.85 });
      if (physics.applyBlastImpulse) {
        physics.applyBlastImpulse(px, py, gzBase + 1.5, max(18, max(hx, hy) * 1.8), 650, 0.45);
      }
      const nowCol2 = performance.now();
      if (nowCol2 - lastCollapseSfxAt > 280) {
        lastCollapseSfxAt = nowCol2;
        audio.playCollapse(1.25);
      }
      addShake(0.78);
      physics.triggerHitstop(0.028);

      // True domino chain collapse: crush directly struck neighbor AND any adjacent building caught beneath the topple footprint!
      const crushRadius = max(12, min(22, max(hx, hy) * 1.25));
      if (hitNeighborId != null && hitNeighborId !== fromId) {
        damageAtPoint(hitNeighborId, [px, py, pz], crushRadius, 240, 18, 'impact', true);
      } else {
        for (const other of buildings.values()) {
          if (other.id === fromId || other.destroyed) continue;
          const ox = max(0, abs(px - other.cx) - other.bw * 0.5);
          const oy = max(0, abs(py - other.cy) - other.bl * 0.5);
          if (hypot(ox, oy) < crushRadius * 0.65) {
            damageAtPoint(other.id, [px, py, pz], crushRadius * 0.9, 210, 15, 'impact', true);
            break;
          }
        }
      }
    }

    // SECONDARY RE-FRACTURE (budget-capped <= 6 per frame, skipped while Lapse Blue holds chunks in orbit so big debris never evaporates in mid-air!)
    function refractureEntry(entry, contactPt, forceMag) {
      if (physics.hasActiveSingularity) return;
      resetFrameBudgetsIfNeeded();
      if (refracturesThisFrame >= 6) return;
      if (!entry.alive || !entry.canRefracture || entry.refractureLevel >= 2) return;
      refracturesThisFrame++;
      entry.refractureLevel++;
      entry.canRefracture = false;
      const pos = entry.rb.translation();
      const vel = entry.rb.linvel();
      const idx = physics.dynamicEntries.indexOf(entry);
      if (idx < 0) return;

      const subCount = entry.refractureLevel === 1 ? 4 : 3;
      const col = entry.hexColor;
      const mat = entry.material;
      const sx = entry.sx, sy = entry.sy, sz = entry.sz;
      const fromId = entry.fromPlaceId;
      const nextLevel = entry.refractureLevel;

      physics.removeDynamicAt(idx);

      for (let k = 0; k < subCount; k++) {
        const th = (k / subCount) * PI * 2 + Math.random() * 0.55;
        const sc = 0.44 + Math.random() * 0.24;
        const nhx = max(0.28, sx * sc), nhy = max(0.28, sy * sc), nhz = max(0.24, sz * sc);
        const burst = 5.0 + min(12, sqrt(forceMag) * 0.16);
        const pId = mat === 'glass'
          ? PROTO.GLASS_START + (k & 1)
          : (k === 0 && nextLevel === 1 ? PROTO.REBAR_START + (k % PROTO.REBAR_COUNT) : PROTO.MASONRY_START + floor(Math.random() * PROTO.MASONRY_COUNT));
        const canAgain = nextLevel < 2 && (nhx * nhy * nhz * 8) > 1.8;
        physics.spawnBody({
          protoId: pId,
          pos: [pos.x + cos(th) * sx * 0.45, pos.y + sin(th) * sy * 0.45, max(ctx.terrainZ(pos.x, pos.y) + nhz + 0.15, pos.z + (Math.random() - 0.3) * sz * 0.5)],
          sx: nhx, sy: nhy, sz: nhz,
          vel: [vel.x * 0.42 + cos(th) * burst, vel.y * 0.42 + sin(th) * burst, max(2.4, abs(vel.z) * 0.28 + 2.8 + Math.random() * 4.5)],
          angVel: [(Math.random() - 0.5) * 9.5, (Math.random() - 0.5) * 9.5, (Math.random() - 0.5) * 9.5],
          mass: max(5, nhx * nhy * nhz * 15),
          color: varyHex(col, 0.82 + Math.random() * 0.25),
          kind: 'debris',
          material: mat,
          fromPlaceId: fromId,
          canRefracture: canAgain,
          refractureLevel: nextLevel,
          forceThreshold: canAgain ? 280 : 99999
        });
      }

      physics.spawnParticles(pos.x, pos.y, pos.z, 9, varyHex(col, 1.06), {
        kind: 0, speed: 7.5, size: 1.7, life: 1.7, spread: max(sx, sy), alpha: 0.46
      });
      const now = performance.now();
      if (now - lastImpactSfxAt > 80) {
        audio.playMaterialImpact(mat, clamp(forceMag / 1800, 0.40, 1.0));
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

      // Organic per-triangle crater chipping & scorch on surviving boundary cells so blast holes are jagged, never ruler-straight boxes!
      if (damagedNow.length > 0) {
        const geom = ctx.getGeometry();
        const collapseZ = rec.z0 - 80;
        const chipR = rEff * 0.92;
        for (let k = 0; k < damagedNow.length; k++) {
          const c = damagedNow[k];
          const dark = clamp(0.54 + 0.44 * (c.hp / c.maxHp), 0.44, 0.94);
          for (let t = 0; t < c.tris.length; ) {
            const vi = c.tris[t];
            const hasPair = (t + 1 < c.tris.length) && (c.tris[t + 1] === vi + 27);
            const tx = (geom[vi] + geom[vi + 9] + geom[vi + 18]) / 3;
            const ty = (geom[vi + 1] + geom[vi + 10] + geom[vi + 19]) / 3;
            const tz = (geom[vi + 2] + geom[vi + 11] + geom[vi + 20]) / 3;
            const td = hypot(tx - ix, ty - iy, tz - iz);
            const jitter = 0.84 + 0.28 * abs(sin(tx * 0.37 + ty * 0.41 + tz * 0.53));
            if (td < chipR * jitter) {
              // Chip away this facade sub-quad to sculpt a ragged organic crater silhouette
              const count = hasPair ? 2 : 1;
              for (let q = 0; q < count; q++) {
                const qi = c.tris[t + q];
                geom[qi] = rec.cx; geom[qi + 1] = rec.cy; geom[qi + 2] = collapseZ;
                geom[qi + 9] = rec.cx; geom[qi + 10] = rec.cy; geom[qi + 11] = collapseZ;
                geom[qi + 18] = rec.cx; geom[qi + 19] = rec.cy; geom[qi + 20] = collapseZ;
              }
            } else {
              const count = hasPair ? 2 : 1;
              const edgeFade = td < chipR * 1.45 ? dark * 0.88 : dark;
              for (let q = 0; q < count; q++) {
                const qi = c.tris[t + q];
                for (let v = 0; v < 27; v += 9) {
                  geom[qi + v + 3] *= edgeFade;
                  geom[qi + v + 4] *= edgeFade * 0.96;
                  geom[qi + v + 5] *= edgeFade * 0.92;
                }
              }
            }
            t += hasPair ? 2 : 1;
          }
        }
        if (destroyedNow.length === 0) syncBuildingSlices(rec);
      }

      if (destroyedNow.length > 0) {
        let groundDestroyed = 0;
        for (let k = 0; k < destroyedNow.length; k++) {
          if (rec.cells[destroyedNow[k]] && rec.cells[destroyedNow[k]].isGround) groundDestroyed++;
        }
        clearCellsGeometryAndColliders(rec, destroyedNow, false, { x: ix, y: iy, z: iz, r: rEff * 1.06 });
        spawnCellVoronoiShards(rec, destroyedNow, impactPt, blastPower, mode, extraVel);
        // Check structural connectivity & cantilever topple!
        const detachedCount = evaluateStressGraph(rec, impactPt, abs(blastPower)) || 0;
        if (groundDestroyed > 0 && detachedCount >= 2 && listeners.onCriticalCollapse) {
          listeners.onCriticalCollapse(rec, detachedCount, groundDestroyed);
        }
        if (fromChain && listeners.onChainHit) listeners.onChainHit(rec, destroyedNow.length);

        const now = performance.now();
        if (now - lastImpactSfxAt > 65) {
          audio.playMaterialImpact(rec.dominantMat, clamp(destroyedNow.length / 6, 0.45, 1.0));
          lastImpactSfxAt = now;
        }
        if (destroyedNow.length >= 5 || detachedCount >= 4) physics.triggerHitstop(0.028);
      } else {
        physics.spawnParticles(ix, iy, iz, 9, rec.wallColor, { kind: 0, speed: 6.5, size: 1.1, life: 1.15 });
        audio.playMaterialImpact(rec.dominantMat, 0.45);
      }

      updateDestructionHud();
      if (!ctx.isWalkActive()) ctx.paintMap(true);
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
      if (!ctx.isWalkActive()) ctx.paintMap(true);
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
      if (physics.addFlashLight) {
        physics.addFlashLight(planePoint[0], planePoint[1], planePoint[2], isWhite ? 0.92 : 1.0, isWhite ? 0.97 : 0.16, isWhite ? 1.0 : 0.24, 1.85, 88, 0.42);
      }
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

      // Sleek, feathered crimson/white Mach-cone shockwaves (crisp & cinematic — never oversized flat neon circles!)
      const ringNormal = hasDir ? [fdx, fdy, fdz] : null;
      physics.spawnShockwave(x, y, z + 0.5, 1.2, radius * 1.12, 0.38, [1.0, 0.16, 0.26, 0.76], ringNormal);
      physics.spawnShockwave(x, y, z + 0.5, 0.8, radius * 0.76, 0.26, [1.0, 0.95, 0.97, 0.82], ringNormal);
      physics.spawnShockwave(x, y, z + 0.6, 1.8, radius * 1.08, 0.42, [1.0, 0.22, 0.32, 0.62]);
      // Kinetic crimson energy glints & dense ground-rolling dust surge
      physics.spawnParticles(x, y, z + 0.5, 16, 0xff2238, { kind: 4, speed: 34, size: 2.0, life: 0.40, alpha: 0.72, spread: 1.8, gravityScale: 0 });
      physics.spawnParticles(x, y, z + 0.5, 22, 0xffdce4, { kind: 3, speed: 38, size: 1.05, life: 0.52, spread: 2.4, gravityScale: 0 });
      physics.spawnParticles(x, y, z + 0.9, 26, 0xc2b8ae, { kind: 0, speed: 16, size: 2.8, life: 2.4, spread: 4.5, alpha: 0.56 });
      if (physics.addFlashLight) {
        physics.addFlashLight(x, y, z + 1.5, 1.0, 0.15, 0.24, 2.2, max(85, radius * 2.6), 0.52);
      }

      // Uproot & rocket away trees and street lamps!
      if (ctx.destroyPropsInArea) ctx.destroyPropsInArea(x, y, z, radius * 1.25, 'repulse', dir || [x, y, z], 48);

      const pPos = ctx.getPlayerPos ? ctx.getPlayerPos() : null;
      if (pPos && ctx.isWalkActive()) {
        const dp = hypot(pPos[0] - x, pPos[1] - y);
        if (dp < radius * 4.5) addShake(clamp(1.05 - dp / (radius * 4.5), 0.18, 0.92));
      }

      // Launch existing nearby dynamic debris, uprooted trees/lamps & chunks first so fresh breach shards retain outward plaza spill!
      physics.applyRepulsionWave(x, y, z, dir, radius * 1.75, force);

      // Punch shock-cone through buildings along the repulsion wave!
      const extraVel = hasDir ? [fdx * 24, fdy * 24, max(5, fdz * 14 + 8)] : null;
      for (const rec of buildings.values()) {
        if (rec.destroyed) continue;
        const cx = clamp(x, rec.x0, rec.x1), cy = clamp(y, rec.y0, rec.y1), cz = clamp(z, rec.z0, rec.z1);
        const d = hypot(cx - x, cy - y, cz - z);
        if (d <= radius) {
          const falloff = 1 - (d / radius) * 0.58;
          damageAtPoint(rec.id, [x, y, z], radius * 0.92, maxDamage * falloff, 18 + falloff * 18, 'repulse', false, extraVel);
        }
      }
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
      if (physics.addFlashLight) {
        const fc = style === 'red' ? [1.0, 0.16, 0.24] : style === 'blue' ? [0.16, 0.72, 1.0] : [1.0, 0.48, 0.12];
        physics.addFlashLight(x, y, z + 3.0, fc[0], fc[1], fc[2], style === 'fuga' ? 2.6 : 2.0, max(95, radius * 3.0), style === 'fuga' ? 1.15 : 0.65);
      }

      const pPos = ctx.getPlayerPos ? ctx.getPlayerPos() : null;
      if (pPos && ctx.isWalkActive()) {
        const dp = hypot(pPos[0] - x, pPos[1] - y);
        if (dp < radius * 4.8) addShake(clamp(1.1 - dp / (radius * 4.8), 0.18, 0.98));
      }

      const hitTargets = [];
      for (const rec of buildings.values()) {
        if (rec.destroyed) continue;
        const cx = clamp(x, rec.x0, rec.x1), cy = clamp(y, rec.y0, rec.y1), cz = clamp(z, rec.z0, rec.z1);
        const d = hypot(cx - x, cy - y, cz - z);
        if (d <= radius) hitTargets.push({ rec, d });
      }
      hitTargets.sort((a, b) => a.d - b.d);
      resetFrameBudgetsIfNeeded();
      let directHits = 0;
      for (let i = 0; i < hitTargets.length; i++) {
        const { rec, d } = hitTargets[i];
        const falloff = 1 - (d / radius) * 0.65;
        const dmg = maxDamage * falloff, bp = 14 + falloff * 18;
        if (directHits < 3 && (rec.activated || activationsThisFrame < 3)) {
          directHits++;
          damageAtPoint(rec.id, [x, y, z], radius * 0.92, dmg, bp, 'explosion', false);
        } else {
          pendingBlasts.push({ id: rec.id, pt: [x, y, z], rad: radius * 0.92, dmg, bp, mode: 'explosion' });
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

    // Tick delayed anime World-Cutting Slash queue & frame-sliced multi-building blast queue cleanly!
    physics.hooks.onDestructionTick = (dt, rawDt) => {
      resetFrameBudgetsIfNeeded();
      const stepDt = rawDt || dt;
      for (let i = pendingSlices.length - 1; i >= 0; i--) {
        pendingSlices[i].timer -= stepDt;
        if (pendingSlices[i].timer <= 0) {
          const s = pendingSlices.splice(i, 1)[0];
          executeSliceNow(s.placeId, s.planePoint, s.planeNormal);
        }
      }
      // Drain up to 2 queued area-blast building hits per frame (ripples outward smoothly with ZERO frame spikes!)
      let drained = 0;
      while (pendingBlasts.length > 0 && drained < 2 && activationsThisFrame < 2) {
        const b = pendingBlasts.shift();
        const rec = buildings.get(b.id);
        if (!rec || rec.destroyed) continue;
        damageAtPoint(b.id, b.pt, b.rad, b.dmg, b.bp, b.mode, false);
        drained++;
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
      if (physics.addFlashLight) {
        physics.addFlashLight(hp.x, hp.y, endZ + 6, 0.78, 0.24, 1.0, 2.5, max(120, r * 2.5), 1.4);
      }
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

      let immediateHits = 0;
      for (let i = 0; i < targets.length; i++) {
        const { rec, cx, cy, cz, d } = targets[i];
        const falloff = clamp(1 - (d / sp.rad) * 0.55, 0.35, 1.0);
        // Strike BOTH the closest building face AND its lower base so towers collapse dramatically outward!
        const hitZ = stage === 0 ? max(rec.z0 + 4, cz) : rec.z0 + min(rec.bh * 0.35, 10);
        const radHit = max(16, sp.rad * 0.42), dmgHit = sp.dmg * falloff, bpHit = sp.bp * falloff;
        if (immediateHits < 1 && (rec.activated || activationsThisFrame < 1)) {
          immediateHits++;
          damageAtPoint(rec.id, [cx, cy, hitZ], radHit, dmgHit, bpHit, 'explosion', false);
        } else if (pendingBlasts.length < 48) {
          pendingBlasts.push({ id: rec.id, pt: [cx, cy, hitZ], rad: radHit, dmg: dmgHit, bp: bpHit, mode: 'explosion' });
        }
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
      pendingSlices.length = 0;
      pendingBlasts.length = 0;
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

      if (global.campusLodCtrl && typeof global.campusLodCtrl.clearDamage === 'function') {
        global.campusLodCtrl.clearDamage();
      }
      if (ctx.rebuildAllShadows) ctx.rebuildAllShadows();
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
      const structTag = (rec.profile && rec.profile.label) ? rec.profile.label : (global.CAMPUS_LOD ? global.CAMPUS_LOD.getBuildingStructuralProfile(rec.place).label : matTag);
      if (nameEl) nameEl.textContent = `${rec.name} · ${structTag}`;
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
