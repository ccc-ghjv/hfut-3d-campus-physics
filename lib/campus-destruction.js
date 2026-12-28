/*!
 * HFUT-3D Campus Destructible Buildings System
 * Adds per-building structural integrity, real-time impact denting & scorch marks,
 * true geometric demolition, material-matched fractured rigid-body collapse chunks
 * (powered by cannon-es), chain-reaction collisions, demolition weapons, camera shake,
 * procedural Web Audio SFX, and instant 1-click campus rebuild.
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
    const r = clamp(round(((hex >> 16) & 255) * factor), 18, 252);
    const g = clamp(round(((hex >> 8) & 255) * factor), 18, 252);
    const b = clamp(round((hex & 255) * factor), 18, 252);
    return (r << 16) | (g << 8) | b;
  }

  // Lightweight procedural Web Audio synthesizer (zero external audio files)
  function createSoundEngine() {
    let ac = null;
    let noiseBuf = null;
    let muted = false;

    function ensure() {
      if (muted) return null;
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!ac) {
        try { ac = new AudioCtx(); } catch { return null; }
      }
      if (ac.state === 'suspended') {
        try { Promise.resolve(ac.resume()).catch(() => {}); } catch {}
      }
      if (!noiseBuf && ac) {
        const len = ac.sampleRate * 1.6;
        noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      }
      return ac;
    }

    function playFire(kind) {
      const c = ensure();
      if (!c) return;
      const now = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = kind === 'explosive' ? 'sawtooth' : 'triangle';
      const f0 = kind === 'meteor' ? 190 : kind === 'explosive' ? 240 : 155;
      const f1 = kind === 'meteor' ? 48 : 38;
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f1, now + 0.16);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain); gain.connect(c.destination);
      osc.start(now); osc.stop(now + 0.19);
    }

    function playImpact(intensity = 0.5) {
      const c = ensure();
      if (!c || !noiseBuf) return;
      const now = c.currentTime;
      const vol = clamp(intensity, 0.12, 1.0) * 0.22;
      const src = c.createBufferSource();
      src.buffer = noiseBuf;
      const filter = c.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(320 + intensity * 420, now);
      filter.Q.value = 1.2;
      const gain = c.createGain();
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      src.connect(filter); filter.connect(gain); gain.connect(c.destination);
      src.start(now, Math.random() * 0.5, 0.2);
    }

    function playExplosion(scale = 1.0) {
      const c = ensure();
      if (!c || !noiseBuf) return;
      const now = c.currentTime;
      const dur = 0.55 + scale * 0.35;

      // Sub-bass boom
      const osc = c.createOscillator();
      const og = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(115, now);
      osc.frequency.exponentialRampToValueAtTime(24, now + dur * 0.8);
      og.gain.setValueAtTime(min(0.32, 0.24 * scale), now);
      og.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.85);
      osc.connect(og); og.connect(c.destination);
      osc.start(now); osc.stop(now + dur);

      // Filtered blast roar
      const src = c.createBufferSource();
      src.buffer = noiseBuf;
      const flt = c.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(980, now);
      flt.frequency.exponentialRampToValueAtTime(140, now + dur);
      const ng = c.createGain();
      ng.gain.setValueAtTime(min(0.34, 0.26 * scale), now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(flt); flt.connect(ng); ng.connect(c.destination);
      src.start(now, 0, dur + 0.05);
    }

    function playCollapse() {
      const c = ensure();
      if (!c || !noiseBuf) return;
      const now = c.currentTime;
      const dur = 1.35;

      // Deep masonry rumble
      const src = c.createBufferSource();
      src.buffer = noiseBuf;
      const flt = c.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(520, now);
      flt.frequency.exponentialRampToValueAtTime(95, now + dur);
      const g = c.createGain();
      g.gain.setValueAtTime(0.02, now);
      g.gain.linearRampToValueAtTime(0.32, now + 0.09);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(flt); flt.connect(g); g.connect(c.destination);
      src.start(now, 0, dur + 0.05);

      // Cascading fracture cracks
      for (let i = 0; i < 4; i++) {
        const t = now + 0.06 + i * 0.14 + Math.random() * 0.06;
        const cs = c.createBufferSource();
        cs.buffer = noiseBuf;
        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(600 + Math.random() * 700, t);
        bp.Q.value = 1.8;
        const cg = c.createGain();
        cg.gain.setValueAtTime(0.14 - i * 0.025, t);
        cg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        cs.connect(bp); bp.connect(cg); cg.connect(c.destination);
        cs.start(t, Math.random() * 0.6, 0.18);
      }
    }

    return {
      playFire,
      playImpact,
      playExplosion,
      playCollapse,
      get muted() { return muted; },
      toggleMute() { muted = !muted; return muted; }
    };
  }

  function create(physics, ctx) {
    const CANNON = physics.CANNON;
    const sound = createSoundEngine();

    // Per-campus building destructibility registry: ownerId -> BuildingRecord
    const buildings = new Map();
    let intactFacade = null;
    let totalDestructible = 0;
    let destroyedCount = 0;
    let lastSoundTime = 0;
    let lastDamagedId = -1;
    let lastDamagedAt = 0;

    // Camera shake state (consumed by walk camera)
    let shakePower = 0;
    let shakeTime = 0;

    function addShake(amount) {
      shakePower = min(1.0, max(shakePower, amount));
      shakeTime = 0.55;
    }

    function sampleShake(dt) {
      if (shakePower <= 0.002) { shakePower = 0; return [0, 0, 0]; }
      shakeTime = max(0, shakeTime - dt);
      shakePower *= Math.exp(-5.5 * dt);
      const amp = shakePower * 0.38;
      return [
        (Math.random() - 0.5) * amp,
        (Math.random() - 0.5) * amp,
        (Math.random() - 0.5) * amp * 0.85
      ];
    }

    function sampleBuildingPalette(slices, geom, z1) {
      const wallColors = [];
      const roofColors = [];
      let brickVotes = 0, stoneVotes = 0;

      for (const s of slices) {
        const triCount = floor((s.end - s.start) / 27);
        if (triCount <= 0) continue;
        const step = max(1, floor(triCount / 14));
        for (let t = 0; t < triCount; t += step) {
          const i = s.start + t * 27;
          const u = geom[i + 6], v = geom[i + 7];
          if (u < 0 || v < 0) continue; // skip signage overlays
          const r = geom[i + 3], g = geom[i + 4], b = geom[i + 5];
          const avgZ = (geom[i + 2] + geom[i + 11] + geom[i + 20]) / 3;
          const type = floor((geom[i + 8] + 1.5) / 256);
          const hex = rgbToHex(r, g, b);
          if (type === 1) brickVotes++;
          else if (type === 3 || type === 5) stoneVotes++;

          if (type === 4 || avgZ > z1 - 1.4) {
            roofColors.push(hex);
          } else if (type !== 2) {
            wallColors.push(hex);
          }
        }
      }

      if (!wallColors.length) wallColors.push(0xc8bfb0, 0xb8aea0);
      if (!roofColors.length) roofColors.push(0x6d757a, wallColors[0]);
      const wallMatId = brickVotes >= stoneVotes && brickVotes > 0 ? 256 : (stoneVotes > 0 ? 768 : 0);
      return { wallColors, roofColors, glassColor: 0x385869, wallMatId };
    }

    function initCampus() {
      buildings.clear();
      destroyedCount = 0;
      totalDestructible = 0;
      lastDamagedId = -1;
      shakePower = 0;

      const geom = ctx.getGeometry();
      const facadeEnd = ctx.getFacadeEnd();
      const siteBounds = ctx.getSiteBounds();
      if (!geom || !facadeEnd) {
        intactFacade = null;
        updateTargetHud(null);
        return;
      }

      // Snapshot pristine building geometry for instant 1-click rebuild
      intactFacade = new Float32Array(geom.subarray(0, facadeEnd));

      // Group siteBounds by owner place id
      const slicesByOwner = new Map();
      for (const b of siteBounds) {
        b.destroyed = false;
        if (!b.p || GROUND_TYPES.has(b.p.t)) continue;
        const id = b.p.id;
        if (!slicesByOwner.has(id)) slicesByOwner.set(id, []);
        slicesByOwner.get(id).push(b);
      }

      for (const [ownerId, slices] of slicesByOwner.entries()) {
        const owner = slices[0].p;
        const bodies = physics.buildingBodies.get(ownerId) || [];
        if (!bodies.length) continue;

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
        const bw = max(2, x1 - x0);
        const bl = max(2, y1 - y0);
        const bh = max(2, z1 - z0);
        const vol = bw * bl * bh;
        let maxHp = clamp(round(80 + Math.pow(vol, 0.33) * 14), 100, 620);
        if (owner.t === 'gate') maxHp = round(maxHp * 0.65);

        const intactSolids = bodies.map(b => ({ ...b.userData.solid }));
        const intactSliceBounds = slices.map(s => ({
          start: s.start, end: s.end,
          x0: s.x0, y0: s.y0, z0: s.z0,
          x1: s.x1, y1: s.y1, z1: s.z1
        }));
        const palette = sampleBuildingPalette(slices, geom, z1);

        buildings.set(ownerId, {
          id: ownerId,
          place: owner,
          name: owner.name || anonymousName(owner),
          slices,
          intactSliceBounds,
          intactSolids,
          solids: intactSolids.map(s => ({ ...s })),
          x0, y0, z0, x1, y1, z1,
          cx: (x0 + x1) * 0.5,
          cy: (y0 + y1) * 0.5,
          cz: (z0 + z1) * 0.5,
          bw, bl, bh,
          maxHp,
          hp: maxHp,
          destroyed: false,
          palette,
          hitCount: 0,
          partialStage: 0,
          smokeUntil: 0,
          nextSmokeAt: 0,
          lastImpactPt: null
        });
        totalDestructible++;
      }

      updateDestructionHud();
      updateTargetHud(null);
    }

    function anonymousName(p) {
      return ({
        home: '住宅楼', dorm: '住宿楼', lab: '科研配楼', teach: '教学配楼',
        hall: '综合配楼', food: '餐饮配楼', lib: '图书馆配楼', sport: '场馆配楼', gate: '校门'
      })[p.t] || '校园建筑';
    }

    function pickColor(arr, fallback = 0xb8afa0) {
      if (!arr || !arr.length) return fallback;
      return arr[floor(Math.random() * arr.length)];
    }

    // Scorch, carve jagged cracks & slightly dent/sag vertices near an impact point in real time
    function applyLocalFacadeDamage(rec, pt, radius) {
      const geom = ctx.getGeometry();
      const [ix, iy, iz] = pt;
      const r2 = radius * radius;
      const dentR = radius * 0.58;
      const crackR = max(radius * 1.85, 7.5);
      const crackR2 = crackR * crackR;
      const hpRatio = rec.hp / rec.maxHp;
      const sagAmount = hpRatio < 0.65 ? min(0.45, (0.65 - hpRatio) * 0.55) : 0;
      const sagMinZ = rec.z0 + max(1.2, rec.bh * 0.35);

      const baseAng = (rec.id * 1.6180339 + rec.hitCount * 2.399963) % (PI * 2);
      const crackDirs = [];
      for (let k = 0; k < 3; k++) {
        const a = baseAng + k * 2.094395 + sin(ix * 0.37 + k * 1.7) * 0.25;
        const vz = sin(a * 1.7 + k * 1.3) * 0.72;
        const vx = cos(a), vy = sin(a);
        const vl = hypot(vx, vy, vz) || 1;
        crackDirs.push([vx / vl, vy / vl, vz / vl]);
      }

      let anyChanged = false;

      for (const s of rec.slices) {
        if (s.destroyed) continue;
        if (ix + crackR < s.x0 || ix - crackR > s.x1 ||
            iy + crackR < s.y0 || iy - crackR > s.y1 ||
            iz + crackR < s.z0 || iz - crackR > s.z1) continue;
        let sliceChanged = false;
        for (let i = s.start; i < s.end; i += 9) {
          const dx = geom[i] - ix, dy = geom[i + 1] - iy, dz = geom[i + 2] - iz;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > crackR2) continue;
          const d = sqrt(d2);

          if (d2 <= r2) {
            const f = 1 - d / radius;
            // Scorch / crack darkening
            const dark = clamp(1 - f * 0.56, 0.36, 1);
            geom[i + 3] *= dark;
            geom[i + 4] *= dark * 0.96;
            geom[i + 5] *= dark * 0.92;
            // Slight inward crater dent close to hit center (keep base anchored)
            if (d < dentR && geom[i + 2] > rec.z0 + 0.6) {
              const dent = (1 - d / dentR) * 0.55;
              const tx = rec.cx - geom[i], ty = rec.cy - geom[i + 1];
              const tl = hypot(tx, ty) || 1;
              geom[i] += (tx / tl) * dent;
              geom[i + 1] += (ty / tl) * dent;
              geom[i + 2] -= dent * 0.35;
            }
            sliceChanged = true;
          }

          // Deterministic jagged fracture streaks radiating from impactPt
          if (d > 0.35) {
            const ux = dx / d, uy = dy / d, uz = dz / d;
            for (let k = 0; k < 3; k++) {
              const cd = crackDirs[k];
              const dot = ux * cd[0] + uy * cd[1] + uz * cd[2];
              if (dot > 0.35) {
                const perp = sqrt(max(0, 1 - dot * dot)) * d;
                const jagged = sin(d * 2.3 + k * 1.9 + rec.hitCount) * 0.42;
                const crackWidth = 0.52 + (1 - d / crackR) * 0.48;
                if (abs(perp + jagged) < crackWidth) {
                  geom[i + 3] *= 0.46;
                  geom[i + 4] *= 0.44;
                  geom[i + 5] *= 0.42;
                  if (geom[i + 2] > rec.z0 + 0.6) {
                    const tx = rec.cx - geom[i], ty = rec.cy - geom[i + 1];
                    const tl = hypot(tx, ty) || 1;
                    geom[i] += (tx / tl) * 0.16;
                    geom[i + 1] += (ty / tl) * 0.16;
                  }
                  sliceChanged = true;
                  break;
                }
              }
            }
          }

          // Upper structural sag when integrity drops below 65%
          if (sagAmount > 0 && geom[i + 2] > sagMinZ) {
            const fall = 1 - (d / crackR) * 0.65;
            const drop = sagAmount * fall;
            const tx = rec.cx - geom[i], ty = rec.cy - geom[i + 1];
            const tl = hypot(tx, ty) || 1;
            geom[i] += (tx / tl) * drop * 0.35;
            geom[i + 1] += (ty / tl) * drop * 0.35;
            geom[i + 2] = max(rec.z0 + 0.5, geom[i + 2] - drop);
            sliceChanged = true;
          }
        }
        if (sliceChanged) {
          ctx.syncMapSlice(s.start, s.end);
          ctx.syncWalkBuildings(s.start, s.end);
          anyChanged = true;
        }
      }
      if (anyChanged && !ctx.isWalkActive()) ctx.paintMap();
    }

    // Spawn small fractured masonry & glass shards directly off a hit point
    function spawnImpactShards(rec, pt, awayDir, count = 6, power = 14) {
      if (!physics.world) return;
      const [ix, iy, iz] = pt;
      const dl = hypot(awayDir[0], awayDir[1], awayDir[2]) || 1;
      const ax = awayDir[0] / dl, ay = awayDir[1] / dl, az = awayDir[2] / dl;
      const mat = physics.materials.crateMat;

      for (let k = 0; k < count; k++) {
        const sx = 0.55 + Math.random() * 1.1;
        const sy = 0.55 + Math.random() * 1.1;
        const sz = 0.45 + Math.random() * 0.95;
        const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
        const isGlass = Math.random() < 0.22;
        const baseCol = isGlass ? rec.palette.glassColor : pickColor(rec.palette.wallColors);
        const col = varyHex(baseCol, 0.86 + Math.random() * 0.24);
        const sp = power * (0.45 + Math.random() * 0.85);
        const jx = (Math.random() - 0.5) * 1.6;
        const jy = (Math.random() - 0.5) * 1.6;
        const jz = (Math.random() - 0.3) * 1.4;

        const body = new CANNON.Body({
          mass: max(10, sx * sy * sz * 18),
          material: mat,
          shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)),
          position: new CANNON.Vec3(ix + ax * 1.1 + jx * 0.4, iy + ay * 1.1 + jy * 0.4, max(rec.z0 + 0.6, iz + jz * 0.4)),
          velocity: new CANNON.Vec3(ax * sp + jx * 5, ay * sp + jy * 5, max(2.5, az * sp + 4 + Math.random() * 6)),
          angularVelocity: new CANNON.Vec3((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10),
          linearDamping: 0.06,
          angularDamping: 0.18
        });
        body.userData = { kind: 'debris', fromPlaceId: rec.id, canChainDamage: false };

        physics.addDynamicEntry({
          body,
          kind: 'debris',
          shapeType: 'box',
          hx, hy, hz,
          rgb: physics.hexToRgb(col),
          hexColor: col,
          matId: isGlass ? 0 : rec.palette.wallMatId,
          age: 0,
          maxAge: 140,
          noImpactParticles: true
        });
      }
      physics.spawnParticles(ix, iy, iz, 12, pickColor(rec.palette.wallColors), 10, 0.7, 1.0, 0.25);
    }

    // Full structural collapse of a building into multi-tier rigid-body masonry chunks!
    function collapseBuilding(rec, impactPt, blastPower = 18) {
      if (rec.destroyed) return;
      rec.destroyed = true;
      rec.hp = 0;
      destroyedCount++;
      lastDamagedId = rec.id;
      lastDamagedAt = performance.now();

      const geom = ctx.getGeometry();
      const collapseZ = rec.z0 - 2.2;

      // 1. Collapse original building triangles out of view in GPU VBOs (zero-lag subdata update)
      for (const s of rec.slices) {
        s.destroyed = true;
        for (let i = s.start; i < s.end; i += 9) {
          geom[i] = rec.cx;
          geom[i + 1] = rec.cy;
          geom[i + 2] = collapseZ;
        }
        ctx.syncMapSlice(s.start, s.end);
        ctx.syncWalkBuildings(s.start, s.end);
      }

      // 2. Remove static cannon-es building colliders
      physics.removeBuildingColliders(rec.id);

      // 3. Notify host map & walk mode to clear walking mask, picking, ceiling index, labels
      if (ctx.onBuildingDestroyed) ctx.onBuildingDestroyed(rec.place, rec);

      // 4. Spawn multi-layer fractured 3D building chunks matching the building's true solids & colors
      const targetChunks = clamp(round(18 + sqrt(rec.bw * rec.bl) * 0.45 + rec.bh * 0.28), 18, 46);
      // Weight each solid by volume to allocate chunk count proportionally
      const weighted = rec.solids.map(s => {
        const h = max(0.8, s.z - (s.base || 0));
        return { s, vol: max(1, s.w * s.l * h), h };
      });
      weighted.sort((a, b) => b.vol - a.vol);
      const topSolids = weighted.slice(0, 8);
      const totalVol = topSolids.reduce((acc, o) => acc + o.vol, 0) || 1;
      const mat = physics.materials.crateMat;
      const [ix, iy, iz] = impactPt || [rec.cx, rec.cy, rec.cz];

      let spawned = 0;
      for (const { s, vol, h } of topSolids) {
        const share = max(2, round(targetChunks * (vol / totalVol)));
        // Choose grid subdivisions (nx, ny, nz) matching box aspect ratio
        const ratioXY = s.w / max(1, s.l);
        const nz = clamp(round(h / max(3.6, h / 4)), 2, 4);
        const horiz = max(1, round(share / nz));
        let nx = max(1, round(sqrt(horiz * ratioXY)));
        let ny = max(1, round(horiz / nx));
        while (nx * ny * nz > share + 4 && (nx > 1 || ny > 1)) {
          if (nx >= ny && nx > 1) nx--;
          else if (ny > 1) ny--;
        }

        const cellW = s.w / nx;
        const cellL = s.l / ny;
        const cellH = h / nz;
        const radA = (s.r || 0) * RAD;
        const ca = cos(radA), sa = sin(radA);
        const baseWorldZ = rec.place.ground + (s.base || 0);

        for (let izIdx = 0; izIdx < nz; izIdx++) {
          for (let ixIdx = 0; ixIdx < nx; ixIdx++) {
            for (let iyIdx = 0; iyIdx < ny; iyIdx++) {
              if (spawned >= targetChunks) break;
              // Slight size randomization so rubble looks naturally fractured instead of uniform cubes
              const w = clamp(cellW * (0.72 + Math.random() * 0.24), 1.1, 11.5);
              const l = clamp(cellL * (0.72 + Math.random() * 0.24), 1.1, 11.5);
              const ch = clamp(cellH * (0.70 + Math.random() * 0.26), 0.9, 8.5);
              const hx = w * 0.5, hy = l * 0.5, hz = ch * 0.5;

              const lu = (ixIdx + 0.5) * cellW - s.w * 0.5;
              const lv = (iyIdx + 0.5) * cellL - s.l * 0.5;
              const wx = s.x + lu * ca - lv * sa;
              const wy = s.y + lu * sa + lv * ca;
              const wz = baseWorldZ + (izIdx + 0.5) * cellH;

              const isRoof = izIdx === nz - 1;
              const isGlass = !isRoof && Math.random() < 0.18;
              const baseHex = isRoof
                ? pickColor(rec.palette.roofColors)
                : isGlass
                  ? rec.palette.glassColor
                  : pickColor(rec.palette.wallColors);
              // Scorch chunks near impact point
              const dx = wx - ix, dy = wy - iy, dz = wz - iz;
              const dist = hypot(dx, dy, dz) || 1;
              const nearFactor = clamp(1 - dist / max(18, rec.bw * 0.7), 0, 1);
              const shadeFactor = (0.85 + Math.random() * 0.26) * (1 - nearFactor * 0.32);
              const col = varyHex(baseHex, shadeFactor);

              // Realistic topple + blast outward velocity
              const blast = blastPower * (0.28 + 0.72 * nearFactor);
              const vx = (dx / dist) * blast + (Math.random() - 0.5) * 6;
              const vy = (dy / dist) * blast + (Math.random() - 0.5) * 6;
              const vz = (dz / dist) * blast * 0.45 + 1.5 + nearFactor * 7 + Math.random() * 3.5;

              const mass = clamp(w * l * ch * 2.2, 22, 420);
              const body = new CANNON.Body({
                mass,
                material: mat,
                shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)),
                position: new CANNON.Vec3(wx, wy, max(ctx.terrainZ(wx, wy) + hz + 0.15, wz)),
                velocity: new CANNON.Vec3(vx, vy, vz),
                angularVelocity: new CANNON.Vec3(
                  (Math.random() - 0.5) * 4.5,
                  (Math.random() - 0.5) * 4.5,
                  (Math.random() - 0.5) * 4.5
                ),
                linearDamping: 0.09,
                angularDamping: 0.25
              });
              if (s.r) body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 0, 1), radA);
              body.userData = {
                kind: 'debris',
                fromPlaceId: rec.id,
                canChainDamage: mass >= 55
              };

              physics.addDynamicEntry({
                body,
                kind: 'debris',
                shapeType: 'box',
                hx, hy, hz,
                rgb: physics.hexToRgb(col),
                hexColor: col,
                matId: isRoof ? 1024 : (isGlass ? 0 : rec.palette.wallMatId),
                age: 0,
                maxAge: 260,
                noImpactParticles: true
              });
              spawned++;
            }
          }
        }
      }

      // 5. Billowing collapse dust plume around the building footprint
      const dustCount = clamp(round(28 + (rec.bw + rec.bl) * 0.22), 28, 56);
      const dustCol = varyHex(pickColor(rec.palette.wallColors, 0xd1c8b8), 1.08);
      for (let k = 0; k < dustCount; k++) {
        const px = rec.x0 + Math.random() * rec.bw;
        const py = rec.y0 + Math.random() * rec.bl;
        const pz = rec.z0 + Math.random() * min(rec.bh * 0.55, 14);
        physics.spawnParticles(px, py, pz, 1, k % 3 === 0 ? 0xdbd5ca : dustCol, 7 + Math.random() * 8, 1.3 + Math.random() * 1.4, 1.6 + Math.random() * 1.1, 0.08);
      }

      // 6. Camera shake + collapse rumble sound + notification
      const playerPos = ctx.getPlayerPos ? ctx.getPlayerPos() : null;
      if (playerPos && ctx.isWalkActive()) {
        const d = hypot(playerPos[0] - rec.cx, playerPos[1] - rec.cy);
        const shake = clamp(1.15 - d / 140, 0.15, 1.0);
        addShake(shake);
      }
      sound.playCollapse();
      ctx.toastWalk(`${rec.name} 已坍塌！(已摧毁 ${destroyedCount}/${totalDestructible})`, 2600);
      updateDestructionHud();
      if (!ctx.isWalkActive()) ctx.paintMap();
    }

    // Two-stage partial structural collapse (<= 55% and <= 25% HP)
    function partialCollapse(rec, impactPt, stage) {
      if (rec.destroyed) return;
      const geom = ctx.getGeometry();
      const [ix, iy, iz] = impactPt || [rec.cx, rec.cy, rec.cz];
      const aliveSlices = rec.slices.filter(s => !s.destroyed);
      let debrisOrigin = [ix, iy, iz];

      if (aliveSlices.length > 1) {
        // Keep the largest slice as primary; collapse the secondary slice closest to impactPt
        aliveSlices.sort((a, b) => {
          const va = (a.x1 - a.x0) * (a.y1 - a.y0) * (a.z1 - a.z0);
          const vb = (b.x1 - b.x0) * (b.y1 - b.y0) * (b.z1 - b.z0);
          return vb - va;
        });
        const primary = aliveSlices[0];
        const pcx = (primary.x0 + primary.x1) * 0.5;
        const pcy = (primary.y0 + primary.y1) * 0.5;
        let targetSlice = aliveSlices[1];
        let bestDist = Infinity;
        for (let i = 1; i < aliveSlices.length; i++) {
          const s = aliveSlices[i];
          const scx = (s.x0 + s.x1) * 0.5, scy = (s.y0 + s.y1) * 0.5, scz = (s.z0 + s.z1) * 0.5;
          const d = hypot(scx - ix, scy - iy, scz - iz);
          if (d < bestDist) {
            bestDist = d;
            targetSlice = s;
          }
        }
        const scx = (targetSlice.x0 + targetSlice.x1) * 0.5;
        const scy = (targetSlice.y0 + targetSlice.y1) * 0.5;
        const scz = (targetSlice.z0 + targetSlice.z1) * 0.5;
        debrisOrigin = [scx, scy, scz];

        targetSlice.destroyed = true;
        const collapseZ = rec.z0 - 2.2;
        for (let i = targetSlice.start; i < targetSlice.end; i += 9) {
          geom[i] = scx;
          geom[i + 1] = scy;
          geom[i + 2] = collapseZ;
        }
        ctx.syncMapSlice(targetSlice.start, targetSlice.end);
        ctx.syncWalkBuildings(targetSlice.start, targetSlice.end);

        // Remove spatially overlapping colliders for the collapsed secondary slice
        const bodies = (physics.buildingBodies.get(rec.id) || []).slice();
        if (bodies.length > 1) {
          let remaining = bodies.length;
          for (const b of bodies) {
            if (remaining <= 1) break;
            const bx = b.position.x, by = b.position.y, bz = b.position.z;
            const insideTarget = bx >= targetSlice.x0 - 1.2 && bx <= targetSlice.x1 + 1.2 &&
                                 by >= targetSlice.y0 - 1.2 && by <= targetSlice.y1 + 1.2 &&
                                 bz >= targetSlice.z0 - 1.2 && bz <= targetSlice.z1 + 1.2;
            if (!insideTarget) continue;
            const distTarget = hypot(bx - scx, by - scy);
            const distPrimary = hypot(bx - pcx, by - pcy);
            const insidePrimary = bx >= primary.x0 && bx <= primary.x1 && by >= primary.y0 && by <= primary.y1;
            if (!insidePrimary || distTarget < distPrimary) {
              physics.replaceBuildingCollider(b, null);
              remaining--;
            }
          }
        }
      } else if (rec.bh >= 14) {
        // Tall single-slice building: shear upper portion down to cutZ
        const cutZ = rec.z0 + rec.bh * (stage === 1 ? 0.72 : 0.45);
        debrisOrigin = [ix, iy, cutZ];
        for (const s of aliveSlices) {
          if (s.z1 > cutZ) {
            for (let i = s.start; i < s.end; i += 9) {
              if (geom[i + 2] > cutZ) {
                geom[i + 2] = cutZ;
                geom[i + 3] *= 0.80;
                geom[i + 4] *= 0.78;
                geom[i + 5] *= 0.75;
              }
            }
            s.z1 = min(s.z1, cutZ);
            ctx.syncMapSlice(s.start, s.end);
            ctx.syncWalkBuildings(s.start, s.end);
          }
        }
        const bodies = (physics.buildingBodies.get(rec.id) || []).slice();
        for (const oldBody of bodies) {
          const ud = oldBody.userData;
          if (!ud || !ud.solid) continue;
          if (ud.topZ > cutZ + 0.3) {
            const currentCount = (physics.buildingBodies.get(rec.id) || []).length;
            if (ud.baseZ >= cutZ - 0.4 && currentCount > 1) {
              physics.replaceBuildingCollider(oldBody, null);
            } else {
              const newTopLocal = max((ud.solid.base || 0) + 0.5, cutZ - ud.solid.owner.ground);
              const shortenedSolid = { ...ud.solid, z: newTopLocal };
              physics.replaceBuildingCollider(oldBody, shortenedSolid);
            }
          }
        }
      }

      // Spawn 6-12 material-matched fractured debris chunks
      const chunkCount = clamp(round(6 + min(6, rec.bh * 0.12)), 6, 12);
      const [ox, oy, oz] = debrisOrigin;
      const mat = physics.materials.crateMat;
      if (physics.world) {
        for (let k = 0; k < chunkCount; k++) {
          const sx = 0.9 + Math.random() * 1.8;
          const sy = 0.9 + Math.random() * 1.8;
          const sz = 0.7 + Math.random() * 1.4;
          const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
          const isGlass = Math.random() < 0.2;
          const baseCol = isGlass ? rec.palette.glassColor : pickColor(rec.palette.wallColors);
          const col = varyHex(baseCol, 0.84 + Math.random() * 0.24);
          const ang = (k / chunkCount) * PI * 2 + Math.random() * 0.5;
          const radOut = 1.2 + Math.random() * min(10, max(3, rec.bw * 0.28));
          const px = clamp(ox + cos(ang) * radOut, rec.x0 + 0.5, rec.x1 - 0.5);
          const py = clamp(oy + sin(ang) * radOut, rec.y0 + 0.5, rec.y1 - 0.5);
          const pz = max(rec.z0 + hz + 0.5, oz - 1 + (Math.random() - 0.3) * 4);
          const sp = 5 + Math.random() * 10;

          const body = new CANNON.Body({
            mass: max(18, sx * sy * sz * 14),
            material: mat,
            shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)),
            position: new CANNON.Vec3(px, py, pz),
            velocity: new CANNON.Vec3(cos(ang) * sp, sin(ang) * sp, 2 + Math.random() * 5),
            angularVelocity: new CANNON.Vec3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6),
            linearDamping: 0.08,
            angularDamping: 0.22
          });
          body.userData = { kind: 'debris', fromPlaceId: rec.id, canChainDamage: false };
          physics.addDynamicEntry({
            body,
            kind: 'debris',
            shapeType: 'box',
            hx, hy, hz,
            rgb: physics.hexToRgb(col),
            hexColor: col,
            matId: isGlass ? 0 : rec.palette.wallMatId,
            age: 0,
            maxAge: 200,
            noImpactParticles: true
          });
        }
      }

      // Dust plumes, medium fracture sound & subtle shake
      const dustCol = varyHex(pickColor(rec.palette.wallColors, 0xd1c8b8), 1.06);
      physics.spawnParticles(ox, oy, max(rec.z0 + 1, oz), 16, dustCol, 9, 1.25, 1.45, 0.1);
      sound.playImpact(0.92);
      const playerPos = ctx.getPlayerPos ? ctx.getPlayerPos() : null;
      if (playerPos && ctx.isWalkActive()) {
        const d = hypot(playerPos[0] - rec.cx, playerPos[1] - rec.cy);
        if (d < 120) addShake(clamp(0.45 - d / 260, 0.12, 0.38));
      }
      if (!ctx.isWalkActive()) ctx.paintMap();
    }

    function damageBuilding(placeId, amount, impactPt, awayDir = [0, 0, 1], blastPower = 15) {
      const rec = buildings.get(placeId);
      if (!rec || rec.destroyed || amount <= 0) return false;
      rec.hp = max(0, rec.hp - amount);
      rec.hitCount++;
      lastDamagedId = placeId;
      const now = performance.now();
      lastDamagedAt = now;
      rec.smokeUntil = now + 7500;
      rec.lastImpactPt = impactPt ? [impactPt[0], impactPt[1], impactPt[2]] : [rec.cx, rec.cy, rec.cz];

      if (rec.hp <= 0) {
        collapseBuilding(rec, impactPt, blastPower);
        return true;
      }

      // Progressive facade damage + impact shards
      const scorchR = clamp(3.8 + amount * 0.028, 3.8, 10.5);
      applyLocalFacadeDamage(rec, impactPt, scorchR);
      const shardCount = clamp(round(3 + amount / 38), 3, 10);
      spawnImpactShards(rec, impactPt, awayDir, shardCount, clamp(10 + amount * 0.05, 10, 22));

      // Two-stage partial structural collapse
      const eligible = rec.bh >= 10 || rec.slices.length > 1 || rec.intactSolids.length > 1;
      if (eligible) {
        const hpRatio = rec.hp / rec.maxHp;
        if (hpRatio <= 0.55 && rec.partialStage < 1) {
          rec.partialStage = 1;
          partialCollapse(rec, impactPt, 1);
        }
        if (hpRatio <= 0.25 && rec.partialStage < 2) {
          rec.partialStage = 2;
          partialCollapse(rec, impactPt, 2);
        }
      }

      if (now - lastSoundTime > 90) {
        sound.playImpact(clamp(amount / 180, 0.25, 1.0));
        lastSoundTime = now;
      }
      updateDestructionHud();
      return false;
    }

    // Radial demolition explosion: damages ALL buildings within radius & blasts all physics bodies!
    function detonate(x, y, z, radius = 34, maxDamage = 340, blastForce = 980) {
      physics.blastWave(x, y, z, radius, blastForce);
      sound.playExplosion(clamp(radius / 30, 0.7, 1.4));

      // Fireball & smoke core
      physics.spawnParticles(x, y, z + 1.0, 20, 0xff7b29, 20, 1.25, 0.75, 0.18);
      physics.spawnParticles(x, y, z + 1.6, 16, 0xffd15c, 15, 0.9, 0.55, 0.12);
      physics.spawnParticles(x, y, z + 2.0, 22, 0x8f8880, 13, 1.6, 1.65, 0.06);

      const playerPos = ctx.getPlayerPos ? ctx.getPlayerPos() : null;
      if (playerPos && ctx.isWalkActive()) {
        const dp = hypot(playerPos[0] - x, playerPos[1] - y);
        if (dp < radius * 3.5) addShake(clamp(1.1 - dp / (radius * 3.5), 0.12, 0.95));
      }

      // Damage every intact building overlapping the blast sphere
      const targets = [];
      for (const rec of buildings.values()) {
        if (rec.destroyed) continue;
        // Closest point on building AABB to explosion center
        const cx = clamp(x, rec.x0, rec.x1);
        const cy = clamp(y, rec.y0, rec.y1);
        const cz = clamp(z, rec.z0, rec.z1);
        const d = hypot(cx - x, cy - y, cz - z);
        if (d <= radius) {
          targets.push({ rec, pt: [cx, cy, cz], d });
        }
      }
      for (const { rec, pt, d } of targets) {
        const falloff = 1 - (d / radius) * 0.78;
        const dmg = maxDamage * falloff;
        const away = [rec.cx - x, rec.cy - y, (rec.cz - z) * 0.4 + 4];
        damageBuilding(rec.id, dmg, pt, away, 14 + falloff * 14);
      }
    }

    // Hook into cannon-es collision events from CampusPhysics!
    physics.hooks.onImpact = (body, other, contactPt, impactSpeed) => {
      const ud = body.userData || {};
      const od = other?.userData || {};

      // Explosive shells & meteors detonate on FIRST hard collision with anything (building, ground, crate)
      if (ud.explosive && !ud.detonated && impactSpeed > 3.5) {
        ud.detonated = true;
        const [cx, cy, cz] = contactPt;
        const bRadius = ud.blastRadius || 32;
        const bForce = ud.blastForce || 950;
        const bDamage = ud.blastDamage || 330;
        detonate(cx, cy, cz, bRadius, bDamage, bForce);
        // Retire the spent explosive shell right after detonation (meteor boulder stays rolling!)
        if (ud.kind === 'explosive') {
          const idx = physics.dynamicEntries.findIndex(e => e.body === body);
          if (idx >= 0) physics.removeDynamicAt(idx);
        }
        return;
      }

      // Direct kinetic collision against an intact building
      if (od.kind === 'building' && od.placeId !== undefined) {
        // Prevent a collapsing building's own debris from re-triggering itself
        if (ud.kind === 'debris' && ud.fromPlaceId === od.placeId) return;
        if (ud.kind === 'debris' && !ud.canChainDamage) return;

        const minSpeed = ud.kind === 'debris' ? 8.5 : 4.5;
        if (impactSpeed < minSpeed) return;

        // Kinetic energy-inspired structural damage
        const massFactor = sqrt(max(10, body.mass)) * 0.65;
        const scale = ud.damageScale || (ud.kind === 'debris' ? 0.55 : 1.0);
        const dmg = clamp(impactSpeed * massFactor * scale, 18, 460);
        const away = [-body.velocity.x, -body.velocity.y, abs(body.velocity.z) * 0.3 + 4];
        damageBuilding(od.placeId, dmg, contactPt, away, clamp(impactSpeed * 0.45, 10, 24));
      } else if (impactSpeed > 7.5) {
        const now = performance.now();
        if (now - lastSoundTime > 120) {
          sound.playImpact(clamp(impactSpeed / 38, 0.15, 0.65));
          lastSoundTime = now;
        }
      }
    };

    physics.hooks.onCampusReset = () => {
      initCampus();
    };

    physics.hooks.onAfterStep = () => {
      const now = performance.now();
      for (const rec of buildings.values()) {
        if (!rec.destroyed && rec.smokeUntil > now) {
          if (now >= rec.nextSmokeAt) {
            rec.nextSmokeAt = now + 280;
            const pt = rec.lastImpactPt || [rec.cx, rec.cy, rec.cz];
            const sx = pt[0] + (Math.random() - 0.5) * 3.0;
            const sy = pt[1] + (Math.random() - 0.5) * 3.0;
            const sz = max(rec.z0 + 1.0, pt[2] + Math.random() * 2.0);
            physics.spawnParticles(sx, sy, sz, 1, 0x7a736b, 2.6, 0.85, 1.25, -0.06);
          }
        } else if (rec.smokeUntil > 0 && (rec.destroyed || now >= rec.smokeUntil)) {
          rec.smokeUntil = 0;
        }
      }
    };

    // Demolition weapons launcher (First-Person)
    function fireWalkWeapon(eyePos, dir, toolOverride) {
      const tool = toolOverride || physics.currentTool;
      const dl = hypot(dir[0], dir[1], dir[2]) || 1;
      const dx = dir[0] / dl, dy = dir[1] / dl, dz = dir[2] / dl;
      const spawnPos = [eyePos[0] + dx * 2.3, eyePos[1] + dy * 2.3, eyePos[2] + dz * 2.3];

      if (tool === 'ball') {
        sound.playFire('ball');
        physics.fireBall(spawnPos, [dx, dy, dz], 52, {
          radius: 0.78, mass: 135, color: 0x303e47, damageScale: 1.05
        });
      } else if (tool === 'explosive') {
        sound.playFire('explosive');
        const entry = physics.fireBall(spawnPos, [dx, dy, dz], 58, {
          kind: 'explosive',
          radius: 0.68, mass: 85, color: 0xd94326, matId: -260,
          explosive: true, blastRadius: 34, blastForce: 1050
        });
        if (entry) entry.body.userData.blastDamage = 350;
      } else if (tool === 'meteor') {
        // Raycast aimed point to drop a giant flaming meteor boulder right from the sky!
        sound.playFire('meteor');
        const hit = ctx.raycastWalk ? ctx.raycastWalk(eyePos, [dx, dy, dz]) : null;
        const tx = hit ? hit[0] : eyePos[0] + dx * 42;
        const ty = hit ? hit[1] : eyePos[1] + dy * 42;
        const tz = hit ? hit[2] : ctx.terrainZ(tx, ty);
        const startPos = [tx - dx * 22, ty - dy * 22, tz + 68];
        const aimDir = [tx - startPos[0], ty - startPos[1], tz - startPos[2]];
        const entry = physics.fireBall(startPos, aimDir, 72, {
          kind: 'boulder',
          radius: 2.35, mass: 950, color: 0x8f4326, matId: 768,
          explosive: true, blastRadius: 46, blastForce: 1650, damageScale: 2.2
        });
        if (entry) entry.body.userData.blastDamage = 650;
        physics.spawnParticles(startPos[0], startPos[1], startPos[2], 14, 0xff8a30, 10, 1.4, 0.8, 0.1);
      } else if (tool === 'crate') {
        physics.spawnCrate(spawnPos[0], spawnPos[1], spawnPos[2], 1.7, null, [dx * 20, dy * 20, dz * 20 + 3.5]);
      } else if (tool === 'stack') {
        physics.spawnCrateStack(eyePos[0] + dx * 9, eyePos[1] + dy * 9);
      }
    }

    // Demolition weapons launcher (3D Overview Map)
    function fireMapWeapon(x, y, hitPlace, toolOverride, targetZ) {
      const tool = toolOverride || physics.currentTool;
      const gz = ctx.terrainZ(x, y);
      const owner = hitPlace ? ctx.parentSite(hitPlace) : null;
      const rec = owner ? buildings.get(owner.id) : null;
      const topZ = Number.isFinite(targetZ) ? targetZ : (rec && !rec.destroyed ? rec.z1 : gz);

      if (tool === 'ball') {
        sound.playFire('ball');
        const sx = x - 36, sy = y + 28, sz = topZ + 40;
        const vx = (x - sx) * 1.65, vy = (y - sy) * 1.65, vz = (topZ - 2 - sz) * 1.25;
        physics.fireBall([sx, sy, sz], [vx, vy, vz], hypot(vx, vy, vz), {
          radius: 1.45, mass: 320, color: 0x2f3e46, damageScale: 1.3
        });
      } else if (tool === 'explosive') {
        sound.playFire('explosive');
        const sx = x - 28, sy = y + 22, sz = topZ + 44;
        const vx = (x - sx) * 1.85, vy = (y - sy) * 1.85, vz = (topZ - 2 - sz) * 1.45;
        const entry = physics.fireBall([sx, sy, sz], [vx, vy, vz], hypot(vx, vy, vz), {
          kind: 'explosive',
          radius: 1.25, mass: 180, color: 0xe04628, matId: -260,
          explosive: true, blastRadius: 42, blastForce: 1350
        });
        if (entry) entry.body.userData.blastDamage = 440;
      } else if (tool === 'meteor') {
        sound.playFire('meteor');
        const sx = x - 18, sy = y + 14, sz = topZ + 82;
        const vx = (x - sx) * 1.5, vy = (y - sy) * 1.5, vz = (topZ - sz) * 1.4;
        const entry = physics.fireBall([sx, sy, sz], [vx, vy, vz], hypot(vx, vy, vz), {
          kind: 'boulder',
          radius: 3.1, mass: 1400, color: 0x994224, matId: 768,
          explosive: true, blastRadius: 56, blastForce: 2100, damageScale: 2.6
        });
        if (entry) entry.body.userData.blastDamage = 760;
      } else if (tool === 'crate') {
        physics.spawnCrate(x, y, topZ + 12, 3.2);
      } else if (tool === 'stack') {
        physics.spawnCrateStack(x, y, Number.isFinite(targetZ) ? targetZ : gz, 3, 4, 2.4);
      }
    }

    // 1-click full campus reconstruction!
    function rebuildAll() {
      const geom = ctx.getGeometry();
      const facadeEnd = ctx.getFacadeEnd();
      if (intactFacade && geom && facadeEnd) {
        geom.set(intactFacade, 0);
        ctx.syncMapSlice(0, facadeEnd);
        ctx.syncWalkBuildings(0, facadeEnd);
      }

      physics.clearDynamic();

      for (const rec of buildings.values()) {
        const wasDestroyed = rec.destroyed;
        const needsRestore = wasDestroyed || rec.hitCount > 0 || rec.partialStage > 0;
        rec.hp = rec.maxHp;
        rec.destroyed = false;
        rec.hitCount = 0;
        rec.partialStage = 0;
        rec.smokeUntil = 0;
        rec.nextSmokeAt = 0;
        rec.lastImpactPt = null;
        for (let i = 0; i < rec.slices.length; i++) {
          const s = rec.slices[i];
          const orig = rec.intactSliceBounds[i];
          s.destroyed = false;
          if (orig) {
            s.z0 = orig.z0;
            s.z1 = orig.z1;
          }
        }
        if (needsRestore) {
          physics.removeBuildingColliders(rec.id);
          for (const solid of rec.intactSolids) {
            physics.addBuildingBody({ ...solid });
          }
        }
      }
      destroyedCount = 0;
      lastDamagedId = -1;
      shakePower = 0;

      if (ctx.onCampusRebuilt) ctx.onCampusRebuilt();
      updateDestructionHud();
      updateTargetHud(null);
      ctx.toastWalk('校园建筑已全部重建恢复', 1800);
      if (ctx.isWalkActive()) ctx.requestWalk();
      else ctx.paintMap();
    }

    function getBuildingStatus(place) {
      if (!place) return null;
      const owner = ctx.parentSite(place);
      return buildings.get(owner.id) || null;
    }

    function isDestroyed(place) {
      if (!place) return false;
      const owner = ctx.parentSite(place);
      const rec = buildings.get(owner.id);
      return !!(rec && rec.destroyed);
    }

    function getDestroyedRecords() {
      const out = [];
      for (const rec of buildings.values()) {
        if (rec.destroyed) out.push(rec);
      }
      return out;
    }

    function updateTargetHud(aimPlace) {
      if (typeof document === 'undefined') return;
      const box = document.getElementById('walkTargetHp');
      if (!box) return;
      if (!physics.modeActive) { box.hidden = true; return; }

      let rec = aimPlace ? getBuildingStatus(aimPlace) : null;
      if (!rec && lastDamagedId >= 0 && performance.now() - lastDamagedAt < 3500) {
        rec = buildings.get(lastDamagedId) || null;
      }
      if (!rec) { box.hidden = true; return; }

      box.hidden = false;
      const pct = rec.destroyed ? 0 : clamp(round((rec.hp / rec.maxHp) * 100), 1, 100);
      const nameEl = document.getElementById('walkTargetName');
      const pctEl = document.getElementById('walkTargetPct');
      const fillEl = document.getElementById('walkTargetFill');
      if (nameEl) nameEl.textContent = rec.name;
      if (pctEl) pctEl.textContent = rec.destroyed ? '已坍塌' : `结构 ${pct}%`;
      if (fillEl) {
        fillEl.style.transform = `scaleX(${pct / 100})`;
        fillEl.style.background = pct > 55 ? '#6ad49e' : pct > 25 ? '#f2ae4b' : '#e64d3b';
      }
    }

    function updateDestructionHud() {
      if (typeof document === 'undefined') return;
      const statsEl = document.getElementById('walkPhysStats');
      if (statsEl) {
        statsEl.textContent = `已摧毁 ${destroyedCount}/${totalDestructible} · 碎片 ${physics.dynamicEntries.length}`;
      }
      const mapStatsEl = document.getElementById('mapPhysStats');
      if (mapStatsEl) {
        mapStatsEl.textContent = `已摧毁 ${destroyedCount}/${totalDestructible} · 刚体 ${physics.dynamicEntries.length}`;
      }
    }

    physics.hooks.onHudUpdate = updateDestructionHud;

    return {
      initCampus,
      damageBuilding,
      collapseBuilding,
      detonate,
      fireWalkWeapon,
      fireMapWeapon,
      rebuildAll,
      getBuildingStatus,
      isDestroyed,
      getDestroyedRecords,
      updateTargetHud,
      sampleShake,
      sound,
      get destroyedCount() { return destroyedCount; },
      get totalDestructible() { return totalDestructible; },
      get buildings() { return buildings; }
    };
  }

  global.CampusDestruction = { create };
})(typeof window !== 'undefined' ? window : globalThis);
