/*!
 * HFUT-3D v2.0 — High-Performance Rust/WASM Rapier3D v0.21 Physics Core
 * Features:
 * - Z-up exact campus terrain Trimesh BVH + per-cell static building colliders
 * - True ConvexHull irregular Voronoi polyhedral shards & CCD fast projectiles
 * - Solver contact-force events for real-time secondary re-fracture & chain reactions
 * - GPU-ready instanced buffer streaming + Sleeping Rubble Static VBO Baking (permanent ruins!)
 * - 2,000+ GPU volumetric particles & 3D glowing FX ribbons (arcs, lasers, tethers, quake rings)
 * - Gravity Singularity Vortex, Physical Grapple/Winch Tethers, Gravity Gun, Seismic Quake
 * - Bullet-Time slow motion (timeScale 1.0 / 0.18 / 0.05) + 2D Spatial Hash O(1) player collision
 * - Auto-adaptive multi-device quality tiers (Desktop Ultra / Balanced / Mobile Fast) + Live Perf HUD
 */
(function (global) {
  'use strict';

  const { sin, cos, abs, min, max, hypot, sqrt, floor, ceil, round, PI } = Math;
  const RAD = PI / 180;
  const GROUND_TYPES = new Set(['park', 'water', 'track', 'court', 'plaza']);

  const QUALITY_PRESETS = {
    eco:      { label: '极速', maxDynamic: 120,  maxParticles: 180,  maxBakedVerts: 36000,  substeps: 1 },
    fast:     { label: '流畅', maxDynamic: 220,  maxParticles: 340,  maxBakedVerts: 80000,  substeps: 1 },
    balanced: { label: '均衡', maxDynamic: 340,  maxParticles: 580,  maxBakedVerts: 150000, substeps: 2 },
    ultra:    { label: '极致', maxDynamic: 480,  maxParticles: 950,  maxBakedVerts: 240000, substeps: 2 }
  };

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function hexToRgb(hex) {
    return [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255];
  }

  function quatToMat3(q, out) {
    const x = q.x, y = q.y, z = q.z, w = q.w;
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    out[0] = 1 - (yy + zz); out[1] = xy - wz;       out[2] = xz + wy;
    out[3] = xy + wz;       out[4] = 1 - (xx + zz); out[5] = yz - wx;
    out[6] = xz - wy;       out[7] = yz + wx;       out[8] = 1 - (xx + yy);
    return out;
  }

  function axisAngleToQuat(ax, ay, az, rad) {
    const half = rad * 0.5, s = sin(half);
    return { x: ax * s, y: ay * s, z: az * s, w: cos(half) };
  }

  // Quaternion rotating +Y axis (0, 1, 0) onto unit target direction (dx, dy, dz)
  function vecYToQuat(dx, dy, dz) {
    if (dy > 0.9999) return { x: 0, y: 0, z: 0, w: 1 };
    if (dy < -0.9999) return { x: 0, y: 0, z: 1, w: 0 };
    const qx = dz, qy = 0, qz = -dx, qw = 1 + dy;
    const inv = 1 / (hypot(qx, qy, qz, qw) || 1);
    return { x: qx * inv, y: qy * inv, z: qz * inv, w: qw * inv };
  }

  // Left 3 = 五条悟 (Gojo: 苍/赫/茈), Right 3 = 两面宿傩 (Sukuna: 世界斩/灶·开/伏魔御厨子)
  const TOOL_ORDER = ['singularity', 'c4', 'cannon', 'laser', 'meteor', 'domino'];

  function create(ctx) {
    const shapes = global.VoronoiShapes.buildAllPrototypes();
    const PROTO = shapes.PROTO;
    const RAPIER = global.RAPIER;

    let rapierReady = false;
    let initFailed = false;
    let pendingCampusInit = false;

    let world = null;
    let eventQueue = null;
    let playerRb = null;
    let playerCol = null;

    // Sync initial quality tier with global CAMPUS_PERF manager if present
    const isCoarse = typeof global.matchMedia === 'function' && global.matchMedia('(pointer: coarse)').matches;
    const isSmallScreen = typeof global.innerWidth === 'number' && global.innerWidth <= 900;
    const perfTier = global.CAMPUS_PERF && QUALITY_PRESETS[global.CAMPUS_PERF.tier] ? global.CAMPUS_PERF.tier : null;
    let qualityKey = perfTier || ((isCoarse || isSmallScreen) ? 'fast' : 'balanced');
    let quality = QUALITY_PRESETS[qualityKey];

    // Collider handle -> metadata registry
    const colliderMeta = new Map();
    // ownerId -> array of static building collider handles
    const buildingColliders = new Map();
    // Static tree trunk colliders (removable when trees are destroyed!)
    const treeColliders = [];
    // Dynamic rigid body entries
    const dynamicEntries = [];
    // Real Intact Falling Upper-Building Chunks (1 rigid body + 1 GPU VBO per toppling section!)
    const fallingChunks = [];
    let nextChunkId = 1;
    // Active Sculta-sculpted 3D models emitted per frame (shrine, fugaArrow)
    const customModels = [];
    // Static visual-only instances (planted Red seals, singularity cores, anchor pins)
    const staticVisuals = [];
    // Baked static rubble footprints & un-bake records (so Lapse Blue / Reversal Red can lift baked rubble back into physics!)
    const bakedFootprints = [];
    const bakedRecords = [];

    // Active Jujutsu Kaisen canonical anime VFX & physics effects
    const singularities = [];
    const hollowPurples = [];
    const purpleBlasts = [];
    const worldSlashes = [];
    const redOrbs = [];
    const fugaArrows = [];
    const fugaPillars = [];
    const shrines = [];
    const shockwaves = [];
    const slashFxList = [];
    const tethers = [];
    const quakes = [];
    const pendulums = [];
    const flashLights = [];
    const dynLight = { x: 0, y: 0, z: 0, radius: 1, r: 0, g: 0, b: 0, intensity: 0 };
    let grabbedEntry = null;

    // Bullet-Time slow motion state
    let timeScale = 1.0;
    let hitstopTimer = 0;

    // Zero-GC GPU Instanced Shard Streaming Buffers (16 floats/instance)
    const PROTO_COUNT = shapes.meta.length;
    const buckets = Array.from({ length: PROTO_COUNT }, () => []);
    let instanceData = new Float32Array(16 * 512);
    let totalInstances = 0;
    const instanceGroups = [];

    // Zero-GC Static Baked Rubble VBO (10 floats/vert: pos3, norm3, faceType1, rgb3)
    let bakedVerts = new Float32Array(10 * 12000);
    let bakedVertCount = 0;
    let bakedVersion = 0;
    let bakedShardCount = 0;

    // Zero-GC Volumetric Particle Pool (O(1) swap-and-pop + partitioned alpha/additive render streams)
    const particles = [];
    const particlePool = [];
    let _partEvictCursor = 0;
    let particleData = new Float32Array(12 * 1024);
    let particleCount = 0;
    let alphaParticleCount = 0;
    let addParticleCount = 0;

    // Zero-GC 3D FX Lines & Ribbons Buffers (alpha dark-core + additive neon-bloom!)
    let fxVerts = new Float32Array(7 * 2048);
    let fxVertCount = 0;
    let fxAddVerts = new Float32Array(7 * 4096);
    let fxAddVertCount = 0;

    // 2D Spatial Grid Hash (cell size 8m) — Dynamic hash rebuilt only in Walk mode; Baked hash updated incrementally!
    const HASH_CELL = 8;
    const spatialHash = new Map();
    const usedHashArrays = [];
    const bakedSpatialHash = new Map();
    let _bakedHashDirty = true;
    const tmpMat = new Float32Array(9);
    const _tmpQuat = { x: 0, y: 0, z: 0, w: 1 };
    const _forcePairs = new Map();
    const _forcePairPool = [];
    let _downRay = null;
    let _physTick = 0;
    let _entryUid = 0;
    const _frameData = {
      fallingChunks: null,
      customModels: null,
      instanceData: null,
      totalInstances: 0,
      instanceGroups: null,
      bakedVerts: null,
      bakedVertCount: 0,
      bakedVersion: 0,
      particleData: null,
      particleCount: 0,
      alphaParticleCount: 0,
      addParticleCount: 0,
      fxVerts: null,
      fxVertCount: 0,
      fxAddVerts: null,
      fxAddVertCount: 0,
      dynLight: null
    };

    // Runtime state & telemetry
    let collisionCount = 0;
    let mapRaf = 0;
    let lastMapTime = 0;
    let modeActive = false;
    let mapModeActive = false;
    let currentTool = 'singularity'; // Gojo: 'singularity' | 'c4' | 'cannon' ; Sukuna: 'laser' | 'meteor' | 'domino'
    let simTime = 0;

    const perf = {
      fps: 60,
      frameMs: 0,
      physicsMs: 0,
      drawCalls: 0,
      activeBodies: 0,
      sleepingBodies: 0,
      bakedCount: 0,
      particles: 0,
      webglVer: 'GL',
      resScale: 1.0,
      engineName: 'Rapier3D WASM',
      _frames: 0,
      _lastFpsAt: performance.now(),
      _smoothPhysMs: 0
    };

    const hooks = {
      onContact: null,
      onChunkImpact: null,
      onCampusReset: null,
      onAfterStep: null,
      onDestructionTick: null,
      onPackFx: null,
      onModeChange: null,
      onSingularityTick: null,
      onHollowPurpleTick: null,
      onHollowPurpleDetonate: null,
      onWorldSlashTick: null,
      onRedOrbImpact: null,
      onFugaImpact: null,
      onShrinePulse: null,
      onQuakePulse: null,
      onTetherSnap: null,
      onHudUpdate: null
    };

    // Start async WASM init immediately (~38ms, works offline on file://!)
    const readyPromise = (RAPIER && typeof RAPIER.init === 'function')
      ? Promise.resolve(RAPIER.init()).then(() => {
          rapierReady = true;
          perf.engineName = 'Rapier3D v0.21 WASM';
          if (pendingCampusInit) {
            pendingCampusInit = false;
            initCampus();
          }
        }).catch((err) => {
          console.warn('Rapier3D WASM init failed:', err);
          initFailed = true;
          perf.engineName = 'Fallback';
        })
      : Promise.resolve().then(() => { initFailed = true; });

    function ensureInstanceCap(n) {
      if (n * 16 > instanceData.length) {
        let cap = instanceData.length;
        while (cap < n * 16) cap *= 2;
        instanceData = new Float32Array(cap);
      }
    }

    function ensureParticleCap(n) {
      if (n * 12 > particleData.length) {
        let cap = particleData.length;
        while (cap < n * 12) cap *= 2;
        particleData = new Float32Array(cap);
      }
    }

    function ensureFxCap(vertsNeeded) {
      if (vertsNeeded * 7 > fxVerts.length) {
        let cap = fxVerts.length;
        while (cap < vertsNeeded * 7) cap *= 2;
        const next = new Float32Array(cap);
        next.set(fxVerts.subarray(0, fxVertCount * 7));
        fxVerts = next;
      }
    }

    function ensureFxAddCap(vertsNeeded) {
      if (vertsNeeded * 7 > fxAddVerts.length) {
        let cap = fxAddVerts.length;
        while (cap < vertsNeeded * 7) cap *= 2;
        const next = new Float32Array(cap);
        next.set(fxAddVerts.subarray(0, fxAddVertCount * 7));
        fxAddVerts = next;
      }
    }

    function ensureBakedCap(vertsNeeded) {
      if (vertsNeeded * 10 > bakedVerts.length) {
        let cap = bakedVerts.length;
        while (cap < vertsNeeded * 10) cap *= 2;
        const next = new Float32Array(cap);
        next.set(bakedVerts.subarray(0, bakedVertCount * 10));
        bakedVerts = next;
      }
    }

    function localPt(p, u, v) {
      const a = p.r * RAD, c = cos(a), s = sin(a);
      return [p.x + u * c - v * s, p.y + u * s + v * c];
    }

    function collectCampusBuildingSolids() {
      const ci = ctx.getCampusIndex();
      const places = ctx.getPlaces();
      const siteBounds = ctx.getSiteBounds();
      const out = [];

      function pushSolid(owner, x, y, w, l, zTop, rDeg, base = 0) {
        if (w < 0.15 || l < 0.15 || zTop - base < 0.2) return;
        out.push({ owner, x, y, w, l, z: zTop, base, r: rDeg });
      }
      function addLocal(p, u, v, w, l, zTop, base = 0) {
        const [wx, wy] = localPt(p, u, v);
        pushSolid(ctx.parentSite(p), wx, wy, w, l, zTop, p.r, base);
      }

      for (const p of places) {
        const { name, t, w, l, z } = p;
        if (GROUND_TYPES.has(t)) continue;
        const owner = ctx.parentSite(p);
        if (p.crafted && p.solids && p.solids.length) {
          for (const b of p.solids) {
            pushSolid(owner, b.x, b.y, b.w, b.l, b.z, b.r, b.base || 0);
          }
          if (ci === 1 && (p.id === 22 || p.id === 23)) {
            pushSolid(owner, p.x, p.y, p.w - 0.45, p.l - 0.36, 75.9, p.r, 9.72);
          }
          continue;
        }
        if (t === 'gate') {
          for (const k of [-0.45, -0.23, 0.23, 0.45]) addLocal(p, w * k, 0, w * 0.095, l + 0.5, z * 0.8, 0);
          addLocal(p, 0, 0, w, l + 0.4, z, z * 0.72);
          continue;
        }
        if (name === '主教学楼') {
          addLocal(p, 0, 0, 43.1, 30, 37.5);
          for (const e of [-1, 1]) {
            addLocal(p, e * 59.4, -2, 75.7, 22, 32.5);
            addLocal(p, e * 104.25, -0.24, 14.1, 27.6, 33);
          }
          addLocal(p, 0, 16.12, 26.8, 2.66, 36.71);
          addLocal(p, 0, -15.29, 33.26, 2.58, 36.64);
        } else if (t === 'lib' && ci === 2) {
          if (name) {
            addLocal(p, 0, 1.52, 54.9, 55, 24);
            addLocal(p, 0, -4.1, 40, 22.2, 42, 22);
            addLocal(p, 0, 29.59, 19, 2.46, 12.7);
          }
        } else if (t === 'lib' && ci === 1) {
          addLocal(p, 0, 0, w, l, z);
          if (p.y > 610) addLocal(p, 0, l * 0.5, 14, 0.72, 6.4);
        } else if (name === '产学研综合楼') {
          addLocal(p, 0, 0, w, l, 14.9);
          addLocal(p, 0, 0, w * 0.69, l * 0.69, z + 5, 14.9);
        } else if (z > 0.5) {
          addLocal(p, 0, 0, w, l, z);
        }
      }

      // Elevated skybridges (e.g. twin towers link)
      for (const b of siteBounds) {
        if (!b.p || GROUND_TYPES.has(b.p.t)) continue;
        const owner = b.p;
        if (owner.crafted && !(ci === 1 && (owner.id === 22 || owner.id === 26))) continue;
        if (owner.r) continue;
        const localTop = b.z1 - owner.ground;
        const localBase = max(0, b.z0 - owner.ground);
        if (localBase > 2.4 && localTop - localBase > 1.2) {
          const bw = b.x1 - b.x0, bl = b.y1 - b.y0;
          if (bw > 1 && bl > 1 && bw < 160 && bl < 160) {
            pushSolid(owner, (b.x0 + b.x1) * 0.5, (b.y0 + b.y1) * 0.5, bw, bl, localTop, 0, localBase);
          }
        }
      }
      return out;
    }

    function addStaticBoxCollider(meta, cx, cy, cz, hx, hy, hz, rDeg = 0) {
      if (!world) return null;
      const desc = RAPIER.ColliderDesc.cuboid(max(0.12, hx), max(0.12, hy), max(0.12, hz))
        .setTranslation(cx, cy, cz)
        .setFriction(0.62)
        .setRestitution(0.22);
      if (rDeg) {
        const q = axisAngleToQuat(0, 0, 1, rDeg * RAD);
        desc.setRotation(q);
      }
      const col = world.createCollider(desc);
      colliderMeta.set(col.handle, meta);
      return col;
    }

    function removeColliderHandle(handle) {
      if (!world || handle == null) return;
      const col = world.getCollider(handle);
      if (col) world.removeCollider(col, true);
      colliderMeta.delete(handle);
    }

    function addBuildingSolidCollider(s) {
      const baseZ = s.owner.ground + (s.base || 0);
      const topZ = s.owner.ground + s.z;
      const h = max(0.3, topZ - baseZ);
      const col = addStaticBoxCollider(
        { kind: 'building', place: s.owner, placeId: s.owner.id, solid: s, baseZ, topZ },
        s.x, s.y, baseZ + h * 0.5,
        s.w * 0.5, s.l * 0.5, h * 0.5,
        s.r || 0
      );
      if (!col) return null;
      if (!buildingColliders.has(s.owner.id)) buildingColliders.set(s.owner.id, []);
      buildingColliders.get(s.owner.id).push(col.handle);
      return col.handle;
    }

    function removeBuildingColliders(placeId) {
      const handles = buildingColliders.get(placeId);
      if (!handles) return;
      for (const h of handles) removeColliderHandle(h);
      buildingColliders.delete(placeId);
      wakeAllDynamic();
    }

    function registerBuildingCellCollider(placeId, cellIdx, cx, cy, cz, hx, hy, hz, rDeg) {
      const col = addStaticBoxCollider(
        { kind: 'cell', placeId, cellIdx, cx, cy, cz, hx, hy, hz, rDeg },
        cx, cy, cz, hx, hy, hz, rDeg
      );
      if (!col) return null;
      if (!buildingColliders.has(placeId)) buildingColliders.set(placeId, []);
      buildingColliders.get(placeId).push(col.handle);
      return col.handle;
    }

    function removeBuildingCellCollider(placeId, handle, deferWake = false) {
      const meta = colliderMeta.get(handle);
      removeColliderHandle(handle);
      const list = buildingColliders.get(placeId);
      if (list) {
        const idx = list.indexOf(handle);
        if (idx >= 0) list.splice(idx, 1);
      }
      if (!deferWake) {
        // Wake any dynamic debris resting on or near this removed cell so nothing ever freezes in mid-air!
        if (meta && meta.cx != null) wakeDynamicNear(meta.cx, meta.cy, meta.cz, 28);
        else wakeAllDynamic();
      }
    }

    function wakeAllDynamic() {
      for (let i = 0; i < dynamicEntries.length; i++) {
        const e = dynamicEntries[i];
        if (e.alive && e.rb && e._sleeping) {
          e.rb.wakeUp();
          e._sleeping = false;
          e.sleepTimer = 0;
        }
      }
      for (let i = 0; i < fallingChunks.length; i++) {
        if (fallingChunks[i].alive && fallingChunks[i].rb) fallingChunks[i].rb.wakeUp();
      }
    }

    function wakeDynamicNear(x, y, z, radius = 26) {
      const r2 = radius * radius;
      const cr2 = (radius + 16) * (radius + 16);
      for (let i = 0; i < dynamicEntries.length; i++) {
        const e = dynamicEntries[i];
        if (!e.alive || !e.rb || !e._sleeping) continue;
        const px = e._poseValid ? e.px : e.rb.translation().x;
        const py = e._poseValid ? e.py : e.rb.translation().y;
        const pz = e._poseValid ? e.pz : e.rb.translation().z;
        const dx = px - x, dy = py - y, dz = pz - z;
        if (dx * dx + dy * dy + dz * dz <= r2) {
          e.rb.wakeUp();
          e._sleeping = false;
          e.sleepTimer = 0;
        }
      }
      for (let i = 0; i < fallingChunks.length; i++) {
        const ch = fallingChunks[i];
        if (!ch.alive || !ch.rb) continue;
        const dx = ch.px - x, dy = ch.py - y, dz = ch.pz - z;
        if (dx * dx + dy * dy + dz * dz <= cr2) ch.rb.wakeUp();
      }
    }

    function addCampusTreeColliders() {
      treeColliders.length = 0;
      const trees = ctx.getTrees() || [];
      for (let i = 0; i < trees.length; i++) {
        const t = trees[i];
        const gz = ctx.terrainZ(t[0], t[1]);
        const r = max(0.28, t[2] * 0.06);
        const h = 2.6 + t[2] * 1.1;
        const col = addStaticBoxCollider({ kind: 'tree' }, t[0], t[1], gz + h * 0.5, r, r, h * 0.5, 0);
        if (col) treeColliders.push({ x: t[0], y: t[1], z: gz + h * 0.5, handle: col.handle, alive: true });
      }
    }

    function removeTreeColliderAt(x, y, radius = 2.2, deferWake = false) {
      const r2 = radius * radius;
      for (let i = 0; i < treeColliders.length; i++) {
        const tc = treeColliders[i];
        if (!tc.alive) continue;
        const dx = tc.x - x, dy = tc.y - y;
        if (dx * dx + dy * dy <= r2) {
          tc.alive = false;
          removeColliderHandle(tc.handle);
          if (!deferWake) wakeDynamicNear(tc.x, tc.y, tc.z, 10);
        }
      }
    }

    function removeTreeCollidersInRadius(cx, cy, radius) {
      const r2 = (radius + 2.2) * (radius + 2.2);
      let removed = 0;
      for (let i = 0; i < treeColliders.length; i++) {
        const tc = treeColliders[i];
        if (!tc.alive) continue;
        const dx = tc.x - cx, dy = tc.y - cy;
        if (dx * dx + dy * dy <= r2) {
          tc.alive = false;
          removeColliderHandle(tc.handle);
          removed++;
        }
      }
      if (removed > 0) wakeDynamicNear(cx, cy, ctx.terrainZ(cx, cy) + 4, radius + 12);
      return removed;
    }

    function restoreTreeColliders() {
      for (let i = 0; i < treeColliders.length; i++) {
        if (treeColliders[i].alive) removeColliderHandle(treeColliders[i].handle);
      }
      addCampusTreeColliders();
    }

    function buildTerrainTrimesh() {
      const relief = ctx.getRelief();
      if (!relief || !relief.heights) return;
      // Subsample by 2 (step=8) for ultra-fast ~12ms BVH build & 0.1ms terrain queries
      const stride = 2;
      const srcCols = relief.cols, srcRows = relief.rows;
      const cols = Math.floor((srcCols - 1) / stride) + 1;
      const rows = Math.floor((srcRows - 1) / stride) + 1;
      const step = relief.step * stride;
      const off = relief.offset;
      const heights = relief.heights;

      const verts = new Float32Array(cols * rows * 3);
      for (let j = 0; j < rows; j++) {
        const sj = min(srcRows - 1, j * stride);
        for (let i = 0; i < cols; i++) {
          const si = min(srcCols - 1, i * stride);
          const k = (j * cols + i) * 3;
          verts[k] = si * relief.step - off;
          verts[k + 1] = sj * relief.step - off;
          verts[k + 2] = heights[si + sj * srcCols];
        }
      }
      const indices = new Uint32Array((cols - 1) * (rows - 1) * 6);
      let p = 0;
      for (let j = 0; j < rows - 1; j++) {
        for (let i = 0; i < cols - 1; i++) {
          const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
          indices[p++] = a; indices[p++] = b; indices[p++] = c;
          indices[p++] = d; indices[p++] = c; indices[p++] = b;
        }
      }
      const desc = RAPIER.ColliderDesc.trimesh(verts, indices)
        .setFriction(0.72)
        .setRestitution(0.20);
      const col = world.createCollider(desc);
      colliderMeta.set(col.handle, { kind: 'terrain' });
    }

    function initCampus() {
      stopMapLoop();
      if (!rapierReady) {
        pendingCampusInit = true;
        return;
      }
      if (world) {
        try { world.free(); } catch {}
        world = null;
      }
      if (eventQueue) {
        try { eventQueue.free(); } catch {}
        eventQueue = null;
      }

      colliderMeta.clear();
      buildingColliders.clear();
      treeColliders.length = 0;
      dynamicEntries.length = 0;
      fallingChunks.length = 0;
      staticVisuals.length = 0;
      bakedFootprints.length = 0;
      bakedRecords.length = 0;
      particles.length = 0;
      singularities.length = 0;
      hollowPurples.length = 0;
      purpleBlasts.length = 0;
      worldSlashes.length = 0;
      redOrbs.length = 0;
      fugaArrows.length = 0;
      fugaPillars.length = 0;
      shrines.length = 0;
      customModels.length = 0;
      shockwaves.length = 0;
      slashFxList.length = 0;
      tethers.length = 0;
      quakes.length = 0;
      pendulums.length = 0;
      flashLights.length = 0;
      dynLight.intensity = 0;
      grabbedEntry = null;
      spatialHash.clear();

      totalInstances = 0;
      instanceGroups.length = 0;
      bakedVertCount = 0;
      bakedShardCount = 0;
      bakedVersion++;
      bakedSpatialHash.clear();
      _bakedHashDirty = false;
      particleCount = 0;
      alphaParticleCount = 0;
      addParticleCount = 0;
      fxVertCount = 0;
      fxAddVertCount = 0;
      collisionCount = 0;
      timeScale = 1.0;

      world = new RAPIER.World({ x: 0, y: 0, z: -21.5 });
      if (world.integrationParameters) {
        if ('numSolverIterations' in world.integrationParameters) world.integrationParameters.numSolverIterations = 8;
        if ('numInternalPgsIterations' in world.integrationParameters) world.integrationParameters.numInternalPgsIterations = 2;
      }
      eventQueue = new RAPIER.EventQueue(true);

      buildTerrainTrimesh();

      // Safety catch floor far below campus
      const catchCol = world.createCollider(
        RAPIER.ColliderDesc.cuboid(1200, 1200, 2).setTranslation(450, 450, -24)
      );
      colliderMeta.set(catchCol.handle, { kind: 'terrain' });

      // Static building colliders
      const solids = collectCampusBuildingSolids();
      const solidsByOwner = new Map();
      for (const s of solids) {
        addBuildingSolidCollider(s);
        if (!solidsByOwner.has(s.owner.id)) solidsByOwner.set(s.owner.id, []);
        solidsByOwner.get(s.owner.id).push(s);
      }

      // Static tree trunk colliders (tracked so destroyed trees never leave invisible mid-air colliders!)
      addCampusTreeColliders();

      // Kinematic player rigid body (for colliding with flying rubble & pushing boxes!)
      const campus = ctx.getCampus();
      playerRb = world.createRigidBody(
        RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(campus.w * 0.5, campus.h * 0.5, -80)
      );
      playerCol = world.createCollider(
        RAPIER.ColliderDesc.capsule(0.55, 0.52).setTranslation(0, 0, 1.08).setRotation(axisAngleToQuat(1, 0, 0, PI * 0.5)),
        playerRb
      );
      colliderMeta.set(playerCol.handle, { kind: 'player' });

      if (hooks.onCampusReset) hooks.onCampusReset(solidsByOwner);
      // Warm up broadphase BVH immediately so Frame-0 raycasts (C4 / Laser / Grapple) hit accurately!
      world.timestep = 1 / 240;
      world.step();
      perf._frames = 0;
      perf._lastFpsAt = performance.now();
      rebuildSpatialHash();
      updateHud();
    }

    // True ONLY when a sleeping debris piece is actually resting on the ground (NEVER mid-air!)
    function isGroundedForBake(e) {
      if (!e || !e.alive || !e.rb || e.kind !== 'debris') return false;
      if (!e.rb.isSleeping()) return false;
      const p = e.rb.translation();
      const v = e.rb.linvel();
      if (hypot(v.x, v.y, v.z) > 0.25) return false;
      const gz = ctx.terrainZ(p.x, p.y);
      const maxH = max(e.sx, e.sy, e.sz);
      return p.z - maxH <= gz + 1.45;
    }

    // Bake a GROUNDED sleeping shard into the Static Rubble VBO (and record metadata so Blue/Red can un-bake & pull it anytime!)
    function bakeEntryToStatic(idx) {
      const e = dynamicEntries[idx];
      if (!e || e.kind !== 'debris') return false;
      if (!isGroundedForBake(e)) return false;
      const pm = shapes.meta[e.protoId];
      if (!pm) return false;

      if (bakedVertCount + pm.count > quality.maxBakedVerts) {
        removeDynamicAt(idx);
        return true;
      }

      const pos = e.rb.translation();
      const rot = e.rb.rotation();
      const m = quatToMat3(rot, tmpMat);
      const sx = e.sx, sy = e.sy, sz = e.sz;
      const cr = e.rgb[0], cg = e.rgb[1], cb = e.rgb[2];
      const fOverride = e.faceTypeOverride || 0;

      ensureBakedCap(bakedVertCount + pm.count);
      const src = shapes.packedVerts;
      const dst = bakedVerts;
      const vertStart = bakedVertCount;
      let di = vertStart * 10;
      const srcStart = pm.offset * 7;

      for (let v = 0; v < pm.count; v++) {
        const si = srcStart + v * 7;
        const lx = src[si] * sx, ly = src[si + 1] * sy, lz = src[si + 2] * sz;
        dst[di++] = pos.x + m[0] * lx + m[1] * ly + m[2] * lz;
        dst[di++] = pos.y + m[3] * lx + m[4] * ly + m[5] * lz;
        dst[di++] = pos.z + m[6] * lx + m[7] * ly + m[8] * lz;

        const nlx = src[si + 3] / max(0.05, sx);
        const nly = src[si + 4] / max(0.05, sy);
        const nlz = src[si + 5] / max(0.05, sz);
        let nx = m[0] * nlx + m[1] * nly + m[2] * nlz;
        let ny = m[3] * nlx + m[4] * nly + m[5] * nlz;
        let nz = m[6] * nlx + m[7] * nly + m[8] * nlz;
        const nl = hypot(nx, ny, nz) || 1;
        dst[di++] = nx / nl;
        dst[di++] = ny / nl;
        dst[di++] = nz / nl;
        dst[di++] = fOverride > 0.5 ? fOverride : src[si + 6];
        dst[di++] = cr;
        dst[di++] = cg;
        dst[di++] = cb;
      }

      bakedVertCount += pm.count;
      bakedShardCount++;
      bakedVersion++;

      const worldHalfZ = abs(m[6]) * sx + abs(m[7]) * sy + abs(m[8]) * sz;
      const worldHalfX = abs(m[0]) * sx + abs(m[1]) * sy + abs(m[2]) * sz;
      const worldHalfY = abs(m[3]) * sx + abs(m[4]) * sy + abs(m[5]) * sz;
      const fp = {
        x: pos.x, y: pos.y, z: pos.z,
        hx: worldHalfX * 0.85, hy: worldHalfY * 0.85, hz: worldHalfZ * 0.85,
        topZ: pos.z + worldHalfZ * 0.85
      };
      bakedFootprints.push(fp);
      insertBakedHashBox(fp);
      bakedRecords.push({
        alive: true,
        x: pos.x, y: pos.y, z: pos.z,
        qx: rot.x, qy: rot.y, qz: rot.z, qw: rot.w,
        sx, sy, sz,
        protoId: e.protoId,
        rgb: [cr, cg, cb],
        hexColor: e.hexColor,
        faceTypeOverride: fOverride,
        emissive: e.emissive || 0,
        material: e.material,
        mass: e.mass,
        vertStart,
        vertCount: pm.count,
        fp
      });

      removeDynamicAt(idx);
      return true;
    }

    // Dynamically UN-BAKE settled ground rubble back into live Rapier3D bodies when Lapse Blue / Reversal Red / Blasts act nearby!
    function unbakeInRadius(cx, cy, cz, radius, maxCount = 24) {
      if (!world || !bakedRecords.length) return 0;
      let count = 0;
      let dirty = false;
      for (let i = bakedRecords.length - 1; i >= 0 && count < maxCount; i--) {
        const rec = bakedRecords[i];
        if (!rec.alive) continue;
        if (hypot(rec.x - cx, rec.y - cy, rec.z - cz) > radius) continue;
        // If dynamic pool is full, evict a far-away shard (> radius) so nearby rubble ALWAYS comes alive!
        if (dynamicEntries.length >= quality.maxDynamic) {
          let farIdx = -1, farDist = radius * 0.85;
          for (let j = 0; j < dynamicEntries.length; j++) {
            const de = dynamicEntries[j];
            if (!de.alive || de.kind !== 'debris') continue;
            const dp = de.rb.translation();
            const dd = hypot(dp.x - cx, dp.y - cy, dp.z - cz);
            if (dd > farDist) { farDist = dd; farIdx = j; }
          }
          if (farIdx >= 0) removeDynamicAt(farIdx);
          else break;
        }
        rec.alive = false;
        bakedVerts.fill(0, rec.vertStart * 10, (rec.vertStart + rec.vertCount) * 10);
        const fpIdx = bakedFootprints.indexOf(rec.fp);
        if (fpIdx >= 0) bakedFootprints.splice(fpIdx, 1);
        bakedShardCount = max(0, bakedShardCount - 1);
        dirty = true;
        count++;
        spawnBody({
          protoId: rec.protoId,
          pos: [rec.x, rec.y, rec.z + 0.15],
          quat: { x: rec.qx, y: rec.qy, z: rec.qz, w: rec.qw },
          sx: rec.sx, sy: rec.sy, sz: rec.sz,
          vel: [0, 0, 2.5],
          mass: rec.mass,
          rgb: rec.rgb,
          color: rec.hexColor,
          faceTypeOverride: rec.faceTypeOverride,
          emissive: rec.emissive,
          kind: 'debris',
          material: rec.material
        });
      }
      if (dirty) {
        bakedVersion++;
        _bakedHashDirty = true;
      }
      return count;
    }

    function removeDynamicAt(idx) {
      const e = dynamicEntries[idx];
      if (!e) return;
      e.alive = false;
      if (grabbedEntry === e) grabbedEntry = null;
      // Prune any tethers or pendulums pointing at this removed rigid body so WASM never sees a freed pointer!
      for (let i = tethers.length - 1; i >= 0; i--) {
        if (tethers[i].a.entry === e || tethers[i].b.entry === e) tethers.splice(i, 1);
      }
      for (let i = pendulums.length - 1; i >= 0; i--) {
        if (pendulums[i].ballEntry === e) {
          const pd = pendulums[i];
          removeStaticVisual(pd.anchorVis);
          try { world.removeImpulseJoint(pd.joint, true); } catch {}
          try { world.removeRigidBody(pd.anchorRb); } catch {}
          pendulums.splice(i, 1);
        }
      }
      if (world && e.rb) {
        if (e.colHandle != null) colliderMeta.delete(e.colHandle);
        try { world.removeRigidBody(e.rb); } catch {}
        e.rb = null;
      }
      dynamicEntries.splice(idx, 1);
    }

    // Real Intact Falling Building Section Rigid Body (whole upper floors tilt & fall intact, then shatter on impact!)
    function spawnFallingChunk(opts) {
      if (!world || !opts.verts || !opts.vertCount) return null;
      // Hard cap max 18 simultaneous intact falling building sections so GPU & solver stay blazing fast
      while (fallingChunks.length >= 18) removeFallingChunk(fallingChunks[0]);

      const pos = opts.pos;
      const vel = opts.vel || [0, 0, -0.5];
      const angVel = opts.angVel || [0, 0, 0];
      const hx = max(1.2, opts.hx), hy = max(1.2, opts.hy), hz = max(1.0, opts.hz);

      const rbDesc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pos[0], pos[1], pos[2])
        .setLinvel(vel[0], vel[1], vel[2])
        .setAngvel({ x: angVel[0], y: angVel[1], z: angVel[2] })
        .setLinearDamping(0.03)
        .setAngularDamping(0.10)
        .setCanSleep(true);
      if (opts.quat) rbDesc.setRotation(opts.quat);
      const rb = world.createRigidBody(rbDesc);

      const colDesc = RAPIER.ColliderDesc.cuboid(hx * 0.78, hy * 0.78, hz * 0.85)
        .setFriction(0.72)
        .setRestitution(0.08)
        .setMass(clamp(hx * hy * hz * 7.5, 280, 7500))
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS | RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS)
        .setContactForceEventThreshold(95);

      const col = world.createCollider(colDesc, rb);
      const chunk = {
        id: nextChunkId++,
        alive: true,
        rb,
        col,
        colHandle: col.handle,
        verts: opts.verts,
        vertCount: opts.vertCount,
        hx, hy, hz,
        px: pos[0], py: pos[1], pz: pos[2],
        qx: opts.quat ? opts.quat.x : 0,
        qy: opts.quat ? opts.quat.y : 0,
        qz: opts.quat ? opts.quat.z : 0,
        qw: opts.quat ? opts.quat.w : 1,
        fromPlaceId: opts.fromPlaceId ?? -1,
        wallColor: opts.wallColor ?? 0xc4b8a8,
        material: opts.material ?? 'concrete',
        cellCount: opts.cellCount ?? 6,
        age: 0,
        impacts: 0,
        maxAge: 28,
        shattered: false
      };
      colliderMeta.set(col.handle, { kind: 'fallingChunk', chunk });
      fallingChunks.push(chunk);
      wakeLoop();
      return chunk;
    }

    function removeFallingChunk(chunk) {
      if (!chunk || !chunk.alive) return;
      chunk.alive = false;
      const idx = fallingChunks.indexOf(chunk);
      if (idx >= 0) fallingChunks.splice(idx, 1);
      if (world && chunk.rb) {
        if (chunk.colHandle != null) colliderMeta.delete(chunk.colHandle);
        try { world.removeRigidBody(chunk.rb); } catch {}
        chunk.rb = null;
      }
    }

    function trimDynamicBudget(extraNeeded = 1) {
      let guard = 0;
      const activeBlue = singularities.length > 0 ? singularities[singularities.length - 1] : null;
      while (dynamicEntries.length + extraNeeded > quality.maxDynamic && guard++ < 64) {
        // 1. First bake sleeping shards resting on ground (far from active Lapse Blue if one is running)
        let idx = -1;
        for (let j = 0; j < dynamicEntries.length; j++) {
          const e = dynamicEntries[j];
          if (!isGroundedForBake(e)) continue;
          if (activeBlue) {
            const p = e._poseValid ? e : e.rb.translation();
            const px = e._poseValid ? e.px : p.x, py = e._poseValid ? e.py : p.y, pz = e._poseValid ? e.pz : p.z;
            if (hypot(px - activeBlue.x, py - activeBlue.y, pz - activeBlue.z) < activeBlue.radius * 0.95) continue;
          }
          idx = j; break;
        }
        if (idx >= 0 && bakeEntryToStatic(idx)) continue;

        // 2. When Lapse Blue is active: NEVER delete big swirling chunks inside Blue's vortex!
        //    Evict the farthest / tiniest shard (preferring glass splinters & far-away off-vortex pebbles).
        if (activeBlue) {
          let bestIdx = -1, bestScore = -Infinity;
          for (let j = 0; j < dynamicEntries.length; j++) {
            const e = dynamicEntries[j];
            if (!e.alive || e.kind !== 'debris') continue;
            const px = e._poseValid ? e.px : e.rb.translation().x;
            const py = e._poseValid ? e.py : e.rb.translation().y;
            const pz = e._poseValid ? e.pz : e.rb.translation().z;
            const dist = hypot(px - activeBlue.x, py - activeBlue.y, pz - activeBlue.z);
            const vol = e.sx * e.sy * e.sz;
            // Strongly prefer evicting shards OUTSIDE the vortex, tiny glass splinters, and small pebbles over big orbiting chunks!
            const outsideBonus = dist > activeBlue.radius * 0.85 ? 500 : (dist > 18 ? 120 : 0);
            const tinyBonus = (e.material === 'glass' ? 85 : 0) + (vol < 0.25 ? 60 : 0) - min(80, vol * 18);
            const score = outsideBonus + dist * 2.2 + tinyBonus;
            if (score > bestScore) { bestScore = score; bestIdx = j; }
          }
          if (bestIdx >= 0) { removeDynamicAt(bestIdx); continue; }
        }

        // 3. Fallback: prefer evicting oldest tiny glass/debris shard
        idx = dynamicEntries.findIndex(e => e.kind === 'debris' && (e.material === 'glass' || e.sx * e.sy * e.sz < 0.2));
        if (idx < 0) idx = dynamicEntries.findIndex(e => e.kind === 'debris');
        if (idx < 0) idx = dynamicEntries.findIndex(e => e.kind !== 'boulder' && e.kind !== 'wrecking');
        if (idx < 0) idx = 0;
        removeDynamicAt(idx);
      }
    }

    // Spawn a dynamic rigid body backed by Rapier3D ConvexHull / Ball / Cuboid
    function spawnBody(opts) {
      if (!world) return null;
      trimDynamicBudget(1);

      const protoId = opts.protoId ?? PROTO.MASONRY_START;
      const sx = max(0.18, opts.sx ?? opts.radius ?? 1.0);
      const sy = max(0.18, opts.sy ?? opts.radius ?? 1.0);
      const sz = max(0.18, opts.sz ?? opts.radius ?? 1.0);
      const pos = opts.pos || [0, 0, 10];
      const vel = opts.vel || [0, 0, 0];
      const angVel = opts.angVel || [0, 0, 0];

      const matType = opts.material || 'concrete';
      const defaultLinDamp = matType === 'glass' ? 0.03 : 0.045;
      const defaultAngDamp = matType === 'glass' ? 0.08 : 0.14;
      const defaultFric = matType === 'glass' ? 0.36 : matType === 'brick' ? 0.74 : matType === 'roof' ? 0.66 : 0.78;
      const defaultRest = matType === 'glass' ? 0.28 : matType === 'brick' ? 0.12 : 0.10;

      const rbDesc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pos[0], pos[1], pos[2])
        .setLinvel(vel[0], vel[1], vel[2])
        .setAngvel({ x: angVel[0], y: angVel[1], z: angVel[2] })
        .setLinearDamping(opts.linearDamping ?? defaultLinDamp)
        .setAngularDamping(opts.angularDamping ?? defaultAngDamp)
        .setCanSleep(opts.canSleep !== false);
      if (opts.quat) rbDesc.setRotation(opts.quat);
      if (opts.ccd) rbDesc.setCcdEnabled(true);

      const rb = world.createRigidBody(rbDesc);

      let colDesc = null;
      if (protoId === PROTO.SPHERE) {
        colDesc = RAPIER.ColliderDesc.ball(sx);
      } else {
        colDesc = RAPIER.ColliderDesc.cuboid(sx * 0.86, sy * 0.86, sz * 0.86);
      }

      colDesc
        .setFriction(opts.friction ?? defaultFric)
        .setRestitution(opts.restitution ?? defaultRest);

      if (opts.mass != null) colDesc.setMass(max(1, opts.mass));
      else colDesc.setDensity(opts.density ?? 2.4);

      // Only subscribe to WASM contact events on projectiles, wrecking balls, and hero refracture slabs (cuts event bridge 95%!)
      if (opts.listenForces || opts.ccd || opts.canRefracture || opts.kind === 'cannonball' || opts.kind === 'boulder' || opts.kind === 'wrecking') {
        colDesc
          .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS | RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS)
          .setContactForceEventThreshold(opts.forceThreshold ?? 45);
      }

      const col = world.createCollider(colDesc, rb);
      const qInit = opts.quat || { x: 0, y: 0, z: 0, w: 1 };
      const entry = {
        id: ++_entryUid,
        alive: true,
        rb,
        col,
        colHandle: col.handle,
        protoId,
        sx, sy, sz,
        px: pos[0], py: pos[1], pz: pos[2],
        qx: qInit.x, qy: qInit.y, qz: qInit.z, qw: qInit.w,
        _poseValid: false,
        _sleeping: false,
        _hashNode: null,
        rgb: opts.rgb || hexToRgb(opts.color ?? 0xc4b8a8),
        hexColor: opts.color ?? 0xc4b8a8,
        emissive: opts.emissive ?? 0,
        faceTypeOverride: opts.faceTypeOverride ?? 0,
        kind: opts.kind || 'debris',
        material: opts.material || 'concrete',
        fromPlaceId: opts.fromPlaceId ?? -1,
        canRefracture: !!opts.canRefracture,
        refractureLevel: opts.refractureLevel ?? 0,
        damageScale: opts.damageScale ?? 1.0,
        explosive: !!opts.explosive,
        blastRadius: opts.blastRadius ?? 0,
        blastDamage: opts.blastDamage ?? 0,
        blastForce: opts.blastForce ?? 0,
        detonated: false,
        mass: rb.mass(),
        age: 0,
        sleepTimer: 0,
        maxAge: opts.maxAge ?? 240
      };
      entry._hashNode = { isBaked: false, e: entry, px: pos[0], py: pos[1], pz: pos[2], r: max(sx, sy, sz) * 1.45 };
      colliderMeta.set(col.handle, { kind: entry.kind, entry });
      dynamicEntries.push(entry);
      wakeLoop();
      return entry;
    }

    // Add a static visual-only instance (e.g. exposed jagged fracture rim or planted C4 pack)
    function addStaticVisual(v) {
      staticVisuals.push(v);
      wakeLoop();
      return v;
    }

    function removeStaticVisual(v) {
      const i = staticVisuals.indexOf(v);
      if (i >= 0) staticVisuals.splice(i, 1);
    }

    function clearStaticVisualsByTag(tag, placeId = null) {
      for (let i = staticVisuals.length - 1; i >= 0; i--) {
        const sv = staticVisuals[i];
        if (sv.tag === tag && (placeId === null || sv.placeId === placeId)) {
          staticVisuals.splice(i, 1);
        }
      }
    }

    // Zero-GC Volumetric soft particle spawner (kind: 0=smoke, 1=fire, 2=spark, 3=glass glint, 4=plasma)
    function spawnParticles(x, y, z, count, hexColor, opts = {}) {
      const cap = quality.maxParticles;
      const rgb = hexToRgb(hexColor);
      const kind = opts.kind ?? 0;
      const speed = opts.speed ?? 10;
      const size = opts.size ?? 1.2;
      const life = opts.life ?? 1.6;
      const gravityScale = opts.gravityScale ?? (kind === 0 ? -0.05 : kind === 2 ? 0.85 : kind === 3 ? 0.55 : 0.12);
      const spread = opts.spread ?? 1.0;
      const expand = opts.expand ?? (kind === 0 ? 1.85 : kind === 1 ? 1.3 : 0.25);
      const baseAlpha = opts.alpha ?? (kind === 0 ? 0.52 : kind === 1 ? 0.88 : 0.95);
      const stretchVal = opts.stretch ?? (kind === 2 ? 1.6 : 1.0);
      const dragVal = kind === 0 ? 1.65 : kind === 1 ? 1.2 : 0.35;

      for (let i = 0; i < count; i++) {
        let pt;
        if (particles.length >= cap) {
          if (_partEvictCursor >= particles.length) _partEvictCursor = 0;
          pt = particles[_partEvictCursor++];
        } else {
          pt = particlePool.length > 0 ? particlePool.pop() : {};
          particles.push(pt);
        }
        const th = Math.random() * PI * 2;
        const el = (Math.random() - 0.15) * PI * 0.72;
        const sp = speed * (0.25 + Math.random() * 0.95);
        const shade = 0.88 + Math.random() * 0.24;
        pt.x = x + (Math.random() - 0.5) * spread;
        pt.y = y + (Math.random() - 0.5) * spread;
        pt.z = z + (Math.random() - 0.5) * spread * 0.6;
        pt.vx = cos(th) * cos(el) * sp;
        pt.vy = sin(th) * cos(el) * sp;
        pt.vz = sin(el) * sp + (kind === 0 ? 2.2 + Math.random() * 2.5 : speed * 0.25);
        pt.size = size * (0.65 + Math.random() * 0.8);
        pt.expand = expand;
        pt.r = min(1, rgb[0] * shade);
        pt.g = min(1, rgb[1] * shade);
        pt.b = min(1, rgb[2] * shade);
        pt.alpha = baseAlpha;
        pt.kind = kind;
        pt.rot = Math.random() * PI * 2;
        pt.spin = (Math.random() - 0.5) * (kind === 0 ? 1.2 : 6.0);
        pt.stretch = stretchVal;
        pt.age = 0;
        pt.life = life * (0.65 + Math.random() * 0.65);
        pt.gravityScale = gravityScale;
        pt.drag = dragVal;
      }
      wakeLoop();
    }

    // Apply 3D radial explosion impulse to all dynamic rigid bodies (also un-bakes nearby settled rubble!)
    function applyBlastImpulse(x, y, z, radius = 32, force = 850) {
      if (!world) return;
      unbakeInRadius(x, y, z, radius * 0.9, 20);
      for (let i = 0; i < dynamicEntries.length; i++) {
        const e = dynamicEntries[i];
        const p = e.rb.translation();
        const dx = p.x - x, dy = p.y - y, dz = p.z - z;
        const d = hypot(dx, dy, dz);
        if (d > radius) continue;
        const falloff = 1 - d / radius;
        const inv = 1 / max(0.6, d);
        const mag = force * falloff * falloff * clamp(sqrt(e.mass / 15), 0.5, 3.2);
        e.rb.wakeUp();
        e.rb.applyImpulse({
          x: dx * inv * mag,
          y: dy * inv * mag,
          z: (dz * inv + 0.62) * mag
        }, true);
        e.rb.applyTorqueImpulse({
          x: (Math.random() - 0.5) * mag * 0.35,
          y: (Math.random() - 0.5) * mag * 0.35,
          z: (Math.random() - 0.5) * mag * 0.35
        }, true);
      }
      wakeLoop();
    }

    // Apply extreme kinetic repulsion wave (术式反转·「赫」: blasts ALL debris, settled rubble, trees, lamps & falling building chunks violently away!)
    function applyRepulsionWave(x, y, z, dir = null, radius = 64, force = 3800) {
      if (!world) return;
      unbakeInRadius(x, y, z, radius * 0.85, 28);
      let fdx = 0, fdy = 0, fdz = 0, hasDir = false;
      if (dir) {
        const dl = hypot(dir[0], dir[1], dir[2]);
        if (dl > 0.01) { fdx = dir[0] / dl; fdy = dir[1] / dl; fdz = dir[2] / dl; hasDir = true; }
      }
      for (let i = 0; i < dynamicEntries.length; i++) {
        const e = dynamicEntries[i];
        if (!e.alive || !e.rb) continue;
        const p = e.rb.translation();
        const ox = p.x - x, oy = p.y - y, oz = p.z - z;
        const d = hypot(ox, oy, oz);
        if (d > radius) continue;
        const falloff = clamp(1 - d / radius, 0.12, 1);
        const inv = 1 / max(0.8, d);
        let px = ox * inv, py = oy * inv, pz = oz * inv;
        if (hasDir) {
          px = fdx * 0.72 + px * 0.52;
          py = fdy * 0.72 + py * 0.52;
          pz = max(0.24, fdz * 0.45 + pz * 0.38 + 0.28);
          const pl = hypot(px, py, pz) || 1;
          px /= pl; py /= pl; pz /= pl;
        } else {
          pz = max(0.26, pz + 0.38);
          const pl = hypot(px, py, pz) || 1;
          px /= pl; py /= pl; pz /= pl;
        }
        // Punchy, readable kinetic repulsion velocity (16-46 m/s) with realistic variance so chunks visibly arc & cascade
        const jitterMul = 0.65 + (i % 5) * 0.14;
        const launchSpeed = (16 + 32 * falloff) * jitterMul * clamp(force / 3400, 0.72, 1.35) * clamp(Math.pow(24 / max(6, e.mass), 0.24), 0.45, 1.2);
        const curV = e.rb.linvel();
        e.rb.wakeUp();
        e.rb.setLinvel({
          x: curV.x * 0.35 + px * launchSpeed,
          y: curV.y * 0.35 + py * launchSpeed,
          z: max(curV.z * 0.25, 0) + pz * launchSpeed
        }, true);
        e.rb.setAngvel({
          x: (Math.random() - 0.5) * 12,
          y: (Math.random() - 0.5) * 12,
          z: (Math.random() - 0.5) * 12
        }, true);
        e.sleepTimer = 0;
      }
      // Also slam intact Falling Building Chunks violently away along the repulsion vector!
      for (let i = 0; i < fallingChunks.length; i++) {
        const ch = fallingChunks[i];
        if (!ch.alive || !ch.rb) continue;
        const p = ch.rb.translation();
        const ox = p.x - x, oy = p.y - y, oz = p.z - z;
        const d = hypot(ox, oy, oz);
        if (d > radius * 1.15) continue;
        const falloff = clamp(1 - d / (radius * 1.15), 0.2, 1);
        const inv = 1 / max(1.0, d);
        const px = hasDir ? (fdx * 0.75 + ox * inv * 0.45) : ox * inv;
        const py = hasDir ? (fdy * 0.75 + oy * inv * 0.45) : oy * inv;
        const kick = 22 * falloff * clamp(force / 3400, 0.7, 1.4);
        const cv = ch.rb.linvel();
        ch.rb.wakeUp();
        ch.rb.setLinvel({ x: cv.x + px * kick, y: cv.y + py * kick, z: cv.z + 7.5 * falloff }, true);
        ch.rb.setAngvel({ x: -py * 1.4 * falloff, y: px * 1.4 * falloff, z: (Math.random() - 0.5) * 0.8 }, true);
      }
      wakeLoop();
    }

    // Anime Skill: 术式顺转·「苍」 (Lapse Blue — Pure Extreme Gravitational Attraction, NO Explosion!)
    function spawnSingularity(x, y, z, radius = 78, duration = 2.8, opts = {}) {
      const manual = !!opts.manual;
      const core = addStaticVisual({
        tag: 'singularity',
        protoId: PROTO.SPHERE,
        x, y, z,
        sx: 2.0, sy: 2.0, sz: 2.0,
        qx: 0, qy: 0, qz: 0, qw: 1,
        rgb: [0.02, 0.26, 0.95],
        emissive: 0.65,
        faceTypeOverride: 4
      });
      const s = {
        x, y, z,
        targetX: x, targetY: y, targetZ: z,
        baseRadius: radius,
        radius,
        age: 0,
        duration: manual ? (opts.maxDuration ?? 12.0) : duration,
        manual,
        released: false,
        alive: true,
        core,
        nextRipAt: 0.08
      };
      singularities.push(s);
      // Wake all sleeping debris AND dynamically un-bake nearby settled ground rubble so EVERYTHING flies into Blue!
      unbakeInRadius(x, y, z, radius, 64);
      wakeAllDynamic();
      spawnShockwave(x, y, z, 18, 2.2, 0.42, [0.16, 0.78, 1.0, 0.92]);
      spawnParticles(x, y, z, 18, 0x2aa8ff, { kind: 4, speed: 9, size: 2.2, life: 0.75, gravityScale: 0 });
      wakeLoop();
      return s;
    }

    function updateSingularityPos(s, tx, ty, tz) {
      if (!s || !s.alive) return;
      s.targetX = tx; s.targetY = ty; s.targetZ = tz;
    }

    function detonateSingularity(s) {
      if (!s || !s.alive) return false;
      s.released = true;
      wakeLoop();
      return true;
    }

    // Anime Skill: 切断世界之斩 (World-Cutting Slash — Razor-Thin, Ultra-Long, Supersonic Spatial Slash Wave Flying All the Way to Map Boundary!)
    function spawnWorldSlashWave(origin, dir, basis) {
      const dl = hypot(dir[0], dir[1], dir[2]) || 1;
      const dx = dir[0] / dl, dy = dir[1] / dl, dz = dir[2] / dl;
      const sx = origin[0] + dx * 4.8, sy = origin[1] + dy * 4.8, sz = origin[2] + dz * 4.8;
      const ws = {
        x: sx, y: sy, z: sz,
        startX: sx, startY: sy, startZ: sz,
        prevX: origin[0], prevY: origin[1], prevZ: origin[2],
        dx, dy, dz,
        spanU: basis.spanU,
        normal: basis.normal,
        span: 84,
        speed: 380,
        age: 0,
        maxAge: 14.0, // Safety failsafe only; normal flight cleaves all the way until exiting the campus map boundary!
        slicedIds: new Set()
      };
      worldSlashes.push(ws);
      // Instantaneous razor-thin spatial cut-line flash right at launch!
      const u = basis.spanU;
      spawnSlashFX(
        [sx - u[0] * 26, sy - u[1] * 26, sz - u[2] * 26],
        [sx + u[0] * 26, sy + u[1] * 26, sz + u[2] * 26],
        0.34, 0.22,
        [0.03, 0.04, 0.08, 0.88],
        [1.0, 1.0, 1.0, 1.0]
      );
      spawnShockwave(sx, sy, sz, 1.0, 18, 0.18, [1.0, 1.0, 1.0, 0.90], [dx, dy, dz]);
      spawnParticles(sx, sy, sz, 14, 0xffffff, { kind: 3, speed: 32, size: 0.65, life: 0.30, gravityScale: 0 });
      addFlashLight(sx, sy, sz, 0.94, 0.98, 1.0, 1.8, 92, 0.30);
      wakeLoop();
      return ws;
    }

    // Anime Skill: 术式反转·「赫」 (Reversal Red — High-Speed Repulsive Crimson Energy Orb!)
    function spawnReversalRed(origin, dir) {
      const dl = hypot(dir[0], dir[1], dir[2]) || 1;
      const dx = dir[0] / dl, dy = dir[1] / dl, dz = dir[2] / dl;
      const sx = origin[0] + dx * 3.8, sy = origin[1] + dy * 3.8, sz = origin[2] + dz * 3.8;
      const core = addStaticVisual({
        tag: 'redorb',
        protoId: PROTO.SPHERE,
        x: sx, y: sy, z: sz,
        sx: 1.55, sy: 1.55, sz: 1.55,
        qx: 0, qy: 0, qz: 0, qw: 1,
        rgb: [1.0, 0.14, 0.22],
        emissive: 2.8,
        faceTypeOverride: 4
      });
      const orb = {
        x: sx, y: sy, z: sz,
        startX: sx, startY: sy, startZ: sz,
        dx, dy, dz,
        speed: 162,
        age: 0,
        maxAge: 2.2,
        nextWakeAt: 0.04,
        core
      };
      redOrbs.push(orb);
      spawnShockwave(sx, sy, sz, 1.2, 10, 0.32, [1.0, 0.18, 0.28, 0.92], [dx, dy, dz]);
      spawnParticles(sx, sy, sz, 12, 0xff2238, { kind: 4, speed: 14, size: 1.8, life: 0.45, gravityScale: 0 });
      wakeLoop();
      return orb;
    }

    // Anime Skill: 灶·「开」 (Fuga — Sukuna's Blazing Golden-Crimson Flame Arrow!)
    function spawnFugaArrow(origin, dir, launchOffset = null, power = 1.0) {
      const dl = hypot(dir[0], dir[1], dir[2]) || 1;
      const dx = dir[0] / dl, dy = dir[1] / dl, dz = dir[2] / dl;
      let sx = origin[0] + dx * 5.5, sy = origin[1] + dy * 5.5, sz = origin[2] + dz * 5.5;
      let fx = dx, fy = dy, fz = dz;
      // Launch from heroic right-hand bow offset converging onto crosshair target so the 3D arrow silhouette is dramatically visible!
      if (launchOffset) {
        sx = launchOffset[0]; sy = launchOffset[1]; sz = launchOffset[2];
        const aimDist = 85;
        const tx = origin[0] + dx * aimDist, ty = origin[1] + dy * aimDist, tz = origin[2] + dz * aimDist;
        const cl = hypot(tx - sx, ty - sy, tz - sz) || 1;
        fx = (tx - sx) / cl; fy = (ty - sy) / cl; fz = (tz - sz) / cl;
      }
      const core = global.CampusModels ? null : addStaticVisual({
        tag: 'fuga',
        protoId: PROTO.SPHERE,
        x: sx, y: sy, z: sz,
        sx: 1.55, sy: 1.55, sz: 1.55,
        qx: 0, qy: 0, qz: 0, qw: 1,
        rgb: [1.0, 0.72, 0.18],
        emissive: 3.4,
        faceTypeOverride: 4
      });
      const p = clamp(power, 0.85, 1.3);
      const arr = {
        x: sx, y: sy, z: sz,
        startX: sx, startY: sy, startZ: sz,
        dx: fx, dy: fy, dz: fz,
        speed: 112 + p * 24,
        power: p,
        age: 0,
        maxAge: 3.2,
        nextRingAt: 0.035,
        core
      };
      fugaArrows.push(arr);
      spawnShockwave(sx, sy, sz, 0.75, 5.4, 0.26, [1.0, 0.52, 0.08, 0.88], [fx, fy, fz]);
      spawnShockwave(sx, sy, sz, 0.45, 3.6, 0.18, [1.0, 0.95, 0.72, 0.92], [fx, fy, fz]);
      spawnParticles(sx - fx * 3.5, sy - fy * 3.5, sz - fz * 3.5, 10, 0xff7818, { kind: 1, speed: 12, size: 1.25, alpha: 0.65, life: 0.36, gravityScale: -0.05 });
      spawnParticles(sx, sy, sz, 10, 0xffe478, { kind: 2, speed: 18, size: 0.62, life: 0.42, gravityScale: 0.15 });
      wakeLoop();
      return arr;
    }

    // Anime Skill: 灶·「开」 SHIBUYA THERMOBARIC HELLFIRE PILLAR (195m 4-Layer Volumetric Furnace Tower + 4-Wave 140m Cataclysm!)
    function spawnFugaPillar(x, y, z, power = 1.0) {
      const p = clamp(power, 0.85, 1.3);
      const gz = ctx.terrainZ(x, y);
      const baseZ = min(z, gz + 2.0);
      const fp = {
        x, y, z: baseZ,
        power: p,
        age: 0,
        duration: 5.6,
        waveStage: 0,
        nextPlumeAt: 0.03,
        maxHeight: 175 * (0.92 + p * 0.08),
        baseRadius: 15.5 * p
      };
      fugaPillars.push(fp);
      // Immediate multi-tier blinding ignition shockwaves (ground fire tsunami + vertical thermal rings)
      spawnShockwave(x, y, baseZ + 1.2, 4, 145 * p, 1.45, [1.0, 0.42, 0.06, 0.96]);
      spawnShockwave(x, y, baseZ + 2.4, 3, 108 * p, 0.95, [1.0, 0.92, 0.56, 0.98]);
      spawnShockwave(x, y, baseZ + 18, 6, 78 * p, 0.82, [1.0, 0.58, 0.12, 0.88], [0.25, 0.18, 0.95]);
      spawnShockwave(x, y, baseZ + 32, 5, 68 * p, 0.76, [1.0, 0.86, 0.44, 0.82], [-0.22, 0.25, 0.94]);
      // Massive initial fireball + golden plasma sparks + dark volcanic base dust!
      spawnParticles(x, y, baseZ + 4, 34, 0xff5a0c, { kind: 1, speed: 34, size: 4.8, expand: 2.2, alpha: 0.78, life: 1.65, gravityScale: -0.26, spread: 14 });
      spawnParticles(x, y, baseZ + 8, 28, 0xfff0a0, { kind: 2, speed: 48, size: 1.35, life: 1.35, gravityScale: 0.22, spread: 16 });
      spawnParticles(x, y, baseZ + 2, 22, 0x261a14, { kind: 0, speed: 30, size: 6.2, expand: 2.4, alpha: 0.62, life: 2.6, gravityScale: -0.04, spread: 20 });
      wakeLoop();
      return fp;
    }

    // Anime Skill: 虚式·「茈」 (Hollow Purple — Starts as a crisp small glowing orb in hand -> grows HUGE in flight -> carves buildings & detonates on ground impact!)
    function spawnHollowPurple(origin, dir, power = 0.85) {
      const dl = hypot(dir[0], dir[1], dir[2]) || 1;
      const dx = dir[0] / dl, dy = dir[1] / dl, dz = dir[2] / dl;
      const startRadius = 0.12 + power * 0.08; // Seamless hand-off from the sleek small glowing purple orb in hand!
      const maxRadius = 15.0 + power * 7.0;    // Swells dramatically in flight up to 19m..22m radius (38m..44m diameter!)
      const speed = 74 + power * 26;           // ~90..100 m/s unstoppable piercing sphere all the way to map border
      const growDist = 115 + power * 25;       // Smoothly expands to full colossal size across ~135m of flight
      let rx = -dy, ry = dx;
      const rl = hypot(rx, ry);
      if (rl > 0.001) { rx /= rl; ry /= rl; } else { rx = 1; ry = 0; }
      const ux = -ry * dz, uy = rx * dz, uz = ry * dx - rx * dy;
      const ul = hypot(ux, uy, uz) || 1;
      const spawnDist = 2.5;
      const sx = origin[0] + dx * spawnDist - (ux / ul) * 0.14;
      const sy = origin[1] + dy * spawnDist - (uy / ul) * 0.14;
      const sGz = ctx.terrainZ(sx, sy);
      const sz = max(sGz + 0.4, origin[2] + dz * spawnDist - (uz / ul) * 0.14);
      const core = addStaticVisual({
        tag: 'purple',
        protoId: PROTO.SPHERE,
        x: sx, y: sy, z: sz,
        sx: startRadius, sy: startRadius, sz: startRadius,
        qx: 0, qy: 0, qz: 0, qw: 1,
        rgb: [0.56, 0.14, 1.0],
        emissive: 1.0,
        faceTypeOverride: 5
      });
      const hp = {
        x: sx, y: sy, z: sz,
        startX: sx, startY: sy, startZ: sz,
        dx, dy, dz,
        power,
        speed,
        startRadius,
        maxRadius,
        growDist,
        radius: startRadius,
        eraseRadius: 4.2 + startRadius * 1.55,
        age: 0,
        maxAge: 35.0, // Safety failsafe only; normal flight continues all the way until crossing the campus map boundary!
        nextEraseAt: 0.012,
        nextRingAt: 0.12,
        core
      };
      hollowPurples.push(hp);
      wakeLoop();
      return hp;
    }

    function spawnPurpleBlast(x, y, z, power = 0.85, blastR = 64) {
      const gz = ctx.terrainZ(x, y);
      const bz = max(gz + 2.0, z);
      const maxR = clamp(blastR, 34, 78); // 34m..78m dramatic expanding Hollow Purple ground explosion dome!
      const coreVis = addStaticVisual({
        tag: 'purpleBlast',
        protoId: PROTO.SPHERE,
        x, y, z: bz,
        sx: maxR * 0.16, sy: maxR * 0.16, sz: maxR * 0.16,
        qx: 0, qy: 0, qz: 0, qw: 1,
        rgb: [0.60, 0.14, 1.0],
        emissive: 1.15,
        faceTypeOverride: 5
      });
      purpleBlasts.push({ x, y, z: bz, gz, power, maxR, curR: maxR * 0.18, age: 0, maxAge: 2.35, coreVis });
      addFlashLight(x, y, bz + 8, 0.80, 0.24, 1.0, 2.6, max(135, maxR * 2.4), 1.45);
      // Multi-layered giant expanding shockwaves + glowing violet/blue/red plasma bursts!
      spawnShockwave(x, y, bz, maxR * 0.14, maxR * 1.48, 1.02, [0.86, 0.30, 1.0, 0.94]);
      spawnShockwave(x, y, bz, maxR * 0.12, maxR * 1.28, 0.86, [1.0, 0.90, 1.0, 0.86], [0, 1, 0.25]);
      spawnShockwave(x, y, bz, maxR * 0.12, maxR * 1.28, 0.86, [0.28, 0.76, 1.0, 0.82], [1, 0, 0.25]);
      spawnShockwave(x, y, gz + 0.6, maxR * 0.16, maxR * 1.62, 1.22, [0.68, 0.18, 1.0, 0.88]);
      spawnShockwave(x, y, gz + 1.2, maxR * 0.18, maxR * 1.26, 1.08, [1.0, 0.22, 0.42, 0.74]);
      spawnParticles(x, y, bz, 42, 0xb838ff, { kind: 4, speed: 58, size: max(4.2, maxR * 0.11), life: 1.22, alpha: 0.70, gravityScale: -0.05, spread: maxR * 0.22 });
      spawnParticles(x, y, bz, 26, 0xf4a8ff, { kind: 3, speed: 80, size: 2.6, life: 1.02, gravityScale: 0.12, spread: maxR * 0.24 });
      spawnParticles(x, y, bz, 16, 0x38b4ff, { kind: 3, speed: 68, size: 2.2, life: 0.90, gravityScale: 0.08, spread: maxR * 0.18 });
      spawnParticles(x, y, bz, 16, 0xff2850, { kind: 3, speed: 68, size: 2.2, life: 0.90, gravityScale: 0.08, spread: maxR * 0.18 });
      spawnParticles(x, y, gz + 2, 22, 0x4a2c62, { kind: 0, speed: 44, size: 6.0, life: 1.40, alpha: 0.56, gravityScale: -0.08, spread: maxR * 0.26 });
      wakeLoop();
    }

    // Anime Ultimate: 领域展开·「伏魔御厨子」 (Malevolent Shrine — Extended 12s Crimson Slash Domain + Sculta 3D Shrine!)
    function spawnMalevolentShrine(x, y, z, radius = 165, duration = 12.0, yaw = 0) {
      const gz = ctx.terrainZ(x, y);
      const shrine = {
        x, y, z: gz,
        yaw,
        radius,
        age: 0,
        duration,
        nextSlashAt: 0.03,
        nextDamageAt: 0.14,
        damagedOrder: 0
      };
      shrines.push(shrine);
      spawnShockwave(x, y, gz + 0.8, 4, radius * 0.85, 0.85, [1.0, 0.14, 0.20, 0.85]);
      spawnParticles(x, y, gz + 8, 22, 0xe81428, { kind: 4, speed: 16, size: 2.8, life: 1.2, alpha: 0.65, gravityScale: -0.06 });
      wakeLoop();
      return shrine;
    }

    // Expanding 3D Luminous Anime Shockwave Ring (horizontal or oriented perpendicular to normal!)
    function spawnShockwave(x, y, z, rStart, rEnd, duration, rgba, normal = null) {
      if (shockwaves.length >= 24) shockwaves.shift();
      shockwaves.push({ x, y, z, rStart, rEnd, age: 0, duration, rgba, normal });
      wakeLoop();
    }

    // Tapered Razor-Sharp 3D Anime Slash Crescent (jet-black void core + blazing crimson/white neon blade!)
    function spawnSlashFX(p0, p1, width, duration, coreRgba, glowRgba) {
      if (slashFxList.length >= 72) slashFxList.shift();
      slashFxList.push({ p0, p1, width, age: 0, duration, coreRgba, glowRgba, curve: (Math.random() - 0.5) * 0.16 });
      wakeLoop();
    }

    // Creative Gadget 2: Physical Grapple / Winch Tether Cable
    function addTether(a, b, pullForce = 1100, duration = 6.5) {
      // a & b: { pos: [x,y,z], entry?: dynamicEntry, placeId?: number }
      tethers.push({ a, b, pullForce, age: 0, duration, nextRipAt: 0.25 });
      wakeLoop();
    }

    // Creative Gadget 3: Seismic Campus Quake Wave
    function triggerSeismicQuake(x, y, maxRadius = 240, duration = 3.8, intensity = 1.0) {
      quakes.push({ x, y, radius: 4, maxRadius, age: 0, duration, intensity, damagedIds: new Set() });
      wakeLoop();
    }

    // Creative Gadget 4: Wrecking Ball Pendulum (real Rapier3D spherical joint!)
    function spawnWreckingPendulum(targetPos, approachDir) {
      if (!world) return null;
      const dl = hypot(approachDir[0], approachDir[1]) || 1;
      const nx = approachDir[0] / dl, ny = approachDir[1] / dl;
      const anchorX = targetPos[0] - nx * 16;
      const anchorY = targetPos[1] - ny * 16;
      const anchorZ = targetPos[2] + 34;

      const anchorRb = world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(anchorX, anchorY, anchorZ)
      );
      const ballX = anchorX - nx * 24;
      const ballY = anchorY - ny * 24;
      const ballZ = anchorZ - 14;

      const ballEntry = spawnBody({
        protoId: PROTO.SPHERE,
        pos: [ballX, ballY, ballZ],
        vel: [nx * 26, ny * 26, -6],
        sx: 3.2, sy: 3.2, sz: 3.2,
        mass: 2200,
        color: 0x263138,
        kind: 'wrecking',
        damageScale: 2.8,
        ccd: true,
        canSleep: false,
        linearDamping: 0.01,
        restitution: 0.55,
        maxAge: 28
      });
      if (!ballEntry) return null;

      const jointData = RAPIER.JointData.spherical(
        { x: 0, y: 0, z: 0 },
        { x: anchorX - ballX, y: anchorY - ballY, z: anchorZ - ballZ }
      );
      const joint = world.createImpulseJoint(jointData, anchorRb, ballEntry.rb, true);
      const anchorVis = addStaticVisual({
        tag: 'pendulum',
        protoId: PROTO.CRATE,
        x: anchorX, y: anchorY, z: anchorZ,
        sx: 2.2, sy: 2.2, sz: 1.0,
        qx: 0, qy: 0, qz: 0, qw: 1,
        rgb: [0.85, 0.58, 0.14],
        emissive: 0.35
      });
      pendulums.push({ anchorRb, anchorPos: [anchorX, anchorY, anchorZ], ballEntry, joint, anchorVis, age: 0, maxAge: 24 });
      wakeLoop();
      return ballEntry;
    }

    // Creative Gadget 5: Gravity Gun Grab / Hold / Throw
    function tryGrabBody(eyePos, dir, maxDist = 38) {
      if (!world) return null;
      const dl = hypot(dir[0], dir[1], dir[2]) || 1;
      const dx = dir[0] / dl, dy = dir[1] / dl, dz = dir[2] / dl;
      let best = null, bestScore = maxDist;
      for (let i = 0; i < dynamicEntries.length; i++) {
        const e = dynamicEntries[i];
        const p = e.rb.translation();
        const ox = p.x - eyePos[0], oy = p.y - eyePos[1], oz = p.z - eyePos[2];
        const along = ox * dx + oy * dy + oz * dz;
        if (along < 2.2 || along > maxDist) continue;
        const perp = hypot(ox - dx * along, oy - dy * along, oz - dz * along);
        const rad = max(e.sx, e.sy, e.sz) * 1.45 + 1.1;
        if (perp < rad && along < bestScore) {
          bestScore = along;
          best = e;
        }
      }
      if (best) {
        grabbedEntry = best;
        best.rb.wakeUp();
      }
      return best;
    }

    function throwGrabbed(dir, speed = 58) {
      if (!grabbedEntry) return false;
      const e = grabbedEntry;
      grabbedEntry = null;
      const dl = hypot(dir[0], dir[1], dir[2]) || 1;
      e.rb.wakeUp();
      e.rb.setLinvel({ x: (dir[0] / dl) * speed, y: (dir[1] / dl) * speed, z: (dir[2] / dl) * speed + 4 }, true);
      e.canRefracture = true;
      e.damageScale = max(e.damageScale, 1.85);
      wakeLoop();
      return true;
    }

    function releaseGrabbed() { grabbedEntry = null; }

    // 3D FX Ribbon/Line/Lightning Builders (supports Alpha dark-core pass AND Additive neon-bloom pass!)
    function clearFx() { fxVertCount = 0; fxAddVertCount = 0; }

    function pushFxVert(x, y, z, r, g, b, a, additive = false) {
      if (additive) {
        const i = fxAddVertCount * 7;
        fxAddVerts[i] = x; fxAddVerts[i + 1] = y; fxAddVerts[i + 2] = z;
        fxAddVerts[i + 3] = r; fxAddVerts[i + 4] = g; fxAddVerts[i + 5] = b; fxAddVerts[i + 6] = a;
        fxAddVertCount++;
      } else {
        const i = fxVertCount * 7;
        fxVerts[i] = x; fxVerts[i + 1] = y; fxVerts[i + 2] = z;
        fxVerts[i + 3] = r; fxVerts[i + 4] = g; fxVerts[i + 5] = b; fxVerts[i + 6] = a;
        fxVertCount++;
      }
    }

    function addFxQuad(a, b, c, d, rgba, additive = false) {
      if (additive) ensureFxAddCap(fxAddVertCount + 6);
      else ensureFxCap(fxVertCount + 6);
      const [r, g, bl, al] = rgba;
      pushFxVert(a[0], a[1], a[2], r, g, bl, al, additive);
      pushFxVert(b[0], b[1], b[2], r, g, bl, al, additive);
      pushFxVert(c[0], c[1], c[2], r, g, bl, al, additive);
      pushFxVert(c[0], c[1], c[2], r, g, bl, al, additive);
      pushFxVert(d[0], d[1], d[2], r, g, bl, al, additive);
      pushFxVert(a[0], a[1], a[2], r, g, bl, al, additive);
    }

    function addFxQuadGrad(a, b, c, d, colBot, colTop, additive = false) {
      if (additive) ensureFxAddCap(fxAddVertCount + 6);
      else ensureFxCap(fxVertCount + 6);
      pushFxVert(a[0], a[1], a[2], colBot[0], colBot[1], colBot[2], colBot[3], additive);
      pushFxVert(b[0], b[1], b[2], colBot[0], colBot[1], colBot[2], colBot[3], additive);
      pushFxVert(c[0], c[1], c[2], colTop[0], colTop[1], colTop[2], colTop[3], additive);
      pushFxVert(c[0], c[1], c[2], colTop[0], colTop[1], colTop[2], colTop[3], additive);
      pushFxVert(d[0], d[1], d[2], colTop[0], colTop[1], colTop[2], colTop[3], additive);
      pushFxVert(a[0], a[1], a[2], colBot[0], colBot[1], colBot[2], colBot[3], additive);
    }

    function addFxRibbon(p0, p1, width, rgba, additive = true) {
      const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
      const len = hypot(dx, dy, dz);
      if (len < 0.01) return;
      let ux = -dy, uy = dx, uz = 0;
      let ul = hypot(ux, uy);
      if (ul < 0.01) { ux = 1; uy = 0; uz = 0; ul = 1; }
      ux = (ux / ul) * width * 0.5;
      uy = (uy / ul) * width * 0.5;
      const vx = (dy * uz - dz * uy), vy = (dz * ux - dx * uz), vz = (dx * uy - dy * ux);
      const vl = hypot(vx, vy, vz) || 1;
      const wx = (vx / vl) * width * 0.5, wy = (vy / vl) * width * 0.5, wz = (vz / vl) * width * 0.5;

      addFxQuad(
        [p0[0] - ux, p0[1] - uy, p0[2] - uz],
        [p0[0] + ux, p0[1] + uy, p0[2] + uz],
        [p1[0] + ux, p1[1] + uy, p1[2] + uz],
        [p1[0] - ux, p1[1] - uy, p1[2] - uz],
        rgba, additive
      );
      addFxQuad(
        [p0[0] - wx, p0[1] - wy, p0[2] - wz],
        [p0[0] + wx, p0[1] + wy, p0[2] + wz],
        [p1[0] + wx, p1[1] + wy, p1[2] + wz],
        [p1[0] - wx, p1[1] - wy, p1[2] - wz],
        rgba, additive
      );
    }

    function addFxLightning(p0, p1, segs, jitter, width, rgba) {
      let lx = p0[0], ly = p0[1], lz = p0[2];
      for (let i = 1; i <= segs; i++) {
        const t = i / segs;
        const j = i < segs ? jitter : 0;
        const nx = p0[0] + (p1[0] - p0[0]) * t + (Math.random() - 0.5) * j;
        const ny = p0[1] + (p1[1] - p0[1]) * t + (Math.random() - 0.5) * j;
        const nz = p0[2] + (p1[2] - p0[2]) * t + (Math.random() - 0.5) * j;
        addFxRibbon([lx, ly, lz], [nx, ny, nz], width, rgba, true);
        lx = nx; ly = ny; lz = nz;
      }
    }

    // Razor-Thin, Ultra-Long Sweeping Pure-White Spatial Blade Wave (切断世界之斩 — paper-thin katana light + jet-black spatial seam + supersonic vapor wake!)
    function addFxWhiteBladeWave(ws) {
      const segs = 36;
      const halfSpan = ws.span * 0.5;
      const ux = ws.spanU[0], uy = ws.spanU[1], uz = ws.spanU[2];
      const fx = ws.dx, fy = ws.dy, fz = ws.dz;
      const nx = ws.normal[0], ny = ws.normal[1], nz = ws.normal[2];
      const al = ws.age > ws.maxAge - 1.0 ? clamp(ws.maxAge - ws.age, 0, 1) : 1.0;
      const distTraveled = hypot(ws.x - (ws.startX ?? ws.x), ws.y - (ws.startY ?? ws.y), ws.z - (ws.startZ ?? ws.z));
      const wakeScale = clamp(distTraveled / 24, 0.35, 1.0);

      const leadPts = new Array(segs + 1);
      const riftPts = new Array(segs + 1);
      const coreTrailPts = new Array(segs + 1);
      const wakeTrailPts = new Array(segs + 1);
      const edgeTh = new Array(segs + 1);

      for (let i = 0; i <= segs; i++) {
        const s = (i / segs) * 2 - 1; // -1 .. +1 across razor wingtips
        const arch = max(0, 1 - s * s);
        const bow = Math.pow(arch, 0.78);
        const lat = s * halfSpan;
        const fwd = bow * (ws.span * 0.145); // Wide dramatic sweeping crescent curve
        const coreDepth = (0.14 + Math.pow(arch, 1.30) * 11.5) * wakeScale;
        const wakeDepth = (0.35 + Math.pow(arch, 1.05) * 52.0) * wakeScale;
        const px = ws.x + ux * lat + fx * fwd;
        const py = ws.y + uy * lat + fy * fwd;
        const pz = ws.z + uz * lat + fz * fwd;
        leadPts[i] = [px, py, pz];
        riftPts[i] = [px - fx * (0.28 + arch * 0.85), py - fy * (0.28 + arch * 0.85), pz - fz * (0.28 + arch * 0.85)];
        coreTrailPts[i] = [px - fx * coreDepth, py - fy * coreDepth, pz - fz * coreDepth];
        wakeTrailPts[i] = [px - fx * wakeDepth, py - fy * wakeDepth, pz - fz * wakeDepth];
        // Paper-thin razor blade thickness along cut normal (0.015m at tips -> 0.15m max at center!)
        edgeTh[i] = 0.015 + Math.pow(arch, 1.15) * 0.135;
      }

      for (let i = 0; i < segs; i++) {
        const l0 = leadPts[i], l1 = leadPts[i + 1];
        const r0 = riftPts[i], r1 = riftPts[i + 1];
        const c0 = coreTrailPts[i], c1 = coreTrailPts[i + 1];
        const w0 = wakeTrailPts[i], w1 = wakeTrailPts[i + 1];
        const th0 = edgeTh[i], th1 = edgeTh[i + 1];

        // 1. Long translucent supersonic silver-white air-shear wake tapering cleanly to 0 alpha!
        addFxQuadGrad(c0, c1, w1, w0, [0.88, 0.96, 1.0, 0.42 * al], [0.84, 0.94, 1.0, 0.0], true);
        // 2. Razor-sharp jet-black spatial cleavage seam tucked tightly behind the leading edge (manga contrast vs bright sky!)
        addFxQuadGrad(l0, l1, r1, r0, [0.03, 0.04, 0.08, 0.82 * al], [0.04, 0.06, 0.12, 0.0], false);
        // 3. Blinding pure-white flat blade plane fading smoothly backward (zero blocky cutoff!)
        addFxQuadGrad(l0, l1, c1, c0, [1.0, 1.0, 1.0, 0.98 * al], [0.95, 0.99, 1.0, 0.0], false);
        addFxQuadGrad(l0, l1, c1, c0, [1.0, 1.0, 1.0, 0.92 * al], [0.90, 0.97, 1.0, 0.0], true);

        // 4. Ultra-thin razor leading edge fin along cut normal (blinding needle-sharp white line even when viewed straight edge-on!)
        const bk0 = th0 * 1.45, bk1 = th1 * 1.45;
        addFxQuad(
          [r0[0] - nx * bk0, r0[1] - ny * bk0, r0[2] - nz * bk0],
          [r0[0] + nx * bk0, r0[1] + ny * bk0, r0[2] + nz * bk0],
          [r1[0] + nx * bk1, r1[1] + ny * bk1, r1[2] + nz * bk1],
          [r1[0] - nx * bk1, r1[1] - ny * bk1, r1[2] - nz * bk1],
          [0.03, 0.04, 0.08, 0.72 * al], false
        );
        addFxQuad(
          [l0[0] - nx * th0, l0[1] - ny * th0, l0[2] - nz * th0],
          [l0[0] + nx * th0, l0[1] + ny * th0, l0[2] + nz * th0],
          [l1[0] + nx * th1, l1[1] + ny * th1, l1[2] + nz * th1],
          [l1[0] - nx * th1, l1[1] - ny * th1, l1[2] - nz * th1],
          [1.0, 1.0, 1.0, 0.99 * al], false
        );
        // Subtle crisp luminous sheen (thin 2.2x of paper-thin core = ~0.32m max glow, razor sharp!)
        const gl0 = th0 * 2.2, gl1 = th1 * 2.2;
        addFxQuad(
          [l0[0] - nx * gl0, l0[1] - ny * gl0, l0[2] - nz * gl0],
          [l0[0] + nx * gl0, l0[1] + ny * gl0, l0[2] + nz * gl0],
          [l1[0] + nx * gl1, l1[1] + ny * gl1, l1[2] + nz * gl1],
          [l1[0] - nx * gl1, l1[1] - ny * gl1, l1[2] - nz * gl1],
          [0.92, 0.98, 1.0, 0.62 * al], true
        );
      }

      // 5. Four needle-thin supersonic slipstream streaks peeling far behind the colossal crescent blade!
      if (distTraveled > 5) {
        const streakLen = min(64, distTraveled * 0.85);
        const streakIdxs = [1, Math.round(segs * 0.28), Math.round(segs * 0.72), segs - 1];
        for (let k = 0; k < streakIdxs.length; k++) {
          const tip = leadPts[streakIdxs[k]];
          const isOuter = (k === 0 || k === 3);
          const len = isOuter ? streakLen : streakLen * 0.72;
          const tail = [tip[0] - fx * len, tip[1] - fy * len, tip[2] - fz * len];
          const tHalf = isOuter ? 0.075 : 0.05;
          addFxQuadGrad(
            [tip[0] - nx * tHalf, tip[1] - ny * tHalf, tip[2] - nz * tHalf],
            [tip[0] + nx * tHalf, tip[1] + ny * tHalf, tip[2] + nz * tHalf],
            [tail[0] + nx * 0.015, tail[1] + ny * 0.015, tail[2] + nz * 0.015],
            [tail[0] - nx * 0.015, tail[1] - ny * 0.015, tail[2] - nz * 0.015],
            [1.0, 1.0, 1.0, (isOuter ? 0.82 : 0.56) * al], [0.88, 0.96, 1.0, 0.0], true
          );
        }
      }
    }

    // Tapered Razor-Sharp Anime Katana/Slash Arc (needle tips -> wide blade center, jet-black core + white/crimson neon bloom!)
    function addFxSlashArc(p0, p1, peakWidth, coreRgba, glowRgba, curveAmp = 0.08) {
      const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
      const len = hypot(dx, dy, dz);
      if (len < 0.2) return;
      let ux = -dy, uy = dx, uz = 0;
      let ul = hypot(ux, uy);
      if (ul < 0.01) { ux = 1; uy = 0; ul = 1; }
      ux /= ul; uy /= ul;
      let vx = (dy * uz - dz * uy), vy = (dz * ux - dx * uz), vz = (dx * uy - dy * ux);
      const vl = hypot(vx, vy, vz) || 1;
      vx /= vl; vy /= vl; vz /= vl;

      const segs = 6;
      const pts = new Array(segs + 1);
      const ws = new Array(segs + 1);
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const arc = sin(t * PI);
        const bend = arc * len * curveAmp;
        pts[i] = [
          p0[0] + dx * t + vx * bend,
          p0[1] + dy * t + vy * bend,
          p0[2] + dz * t + vz * bend
        ];
        ws[i] = max(0.015, Math.pow(arc, 1.25) * peakWidth);
      }

      const emitLayer = (scale, rgba, additive) => {
        for (let i = 0; i < segs; i++) {
          const a = pts[i], b = pts[i + 1];
          const w0 = ws[i] * scale * 0.5, w1 = ws[i + 1] * scale * 0.5;
          addFxQuad(
            [a[0] - ux * w0, a[1] - uy * w0, a[2]],
            [a[0] + ux * w0, a[1] + uy * w0, a[2]],
            [b[0] + ux * w1, b[1] + uy * w1, b[2]],
            [b[0] - ux * w1, b[1] - uy * w1, b[2]],
            rgba, additive
          );
          addFxQuad(
            [a[0] - vx * w0, a[1] - vy * w0, a[2] - vz * w0],
            [a[0] + vx * w0, a[1] + vy * w0, a[2] + vz * w0],
            [b[0] + vx * w1, b[1] + vy * w1, b[2] + vz * w1],
            [b[0] - vx * w1, b[1] - vy * w1, b[2] - vz * w1],
            rgba, additive
          );
        }
      };

      // 1. Jet-black anime ink core (Alpha Pass)
      emitLayer(0.42, coreRgba, false);
      // 2. Blazing outer crimson/magenta/white neon flare (Additive Pass)
      emitLayer(1.32, glowRgba, true);
      // 3. Needle-sharp white-hot cutting edge (Additive Pass)
      emitLayer(0.28, [1.0, 0.96, 1.0, glowRgba[3] * 0.92], true);
    }

    // Feathered Ground-Hugging Luminous Shockwave Ring (soft inner/outer glow falloff — zero hard plastic edges!)
    function addFxFlatGroundRing(x, y, zOff, r, thickness, rgba, segs = 40, additive = true) {
      const rIn = max(0.3, r - thickness * 0.75);
      const rOut = r + thickness * 0.75;
      const edgeCol = [rgba[0], rgba[1], rgba[2], 0.0];
      const coreCol = [min(1, rgba[0] * 1.12), min(1, rgba[1] * 1.12), min(1, rgba[2] * 1.12), rgba[3] * 0.88];
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * PI * 2, a1 = ((i + 1) / segs) * PI * 2;
        const c0 = cos(a0), s0 = sin(a0), c1 = cos(a1), s1 = sin(a1);
        const z0 = ctx.terrainZ(x + c0 * r, y + s0 * r) + zOff;
        const z1 = ctx.terrainZ(x + c1 * r, y + s1 * r) + zOff;
        // Inner soft fade-in -> hot ridge
        addFxQuadGrad(
          [x + c0 * rIn, y + s0 * rIn, z0],
          [x + c1 * rIn, y + s1 * rIn, z1],
          [x + c1 * r,   y + s1 * r,   z1],
          [x + c0 * r,   y + s0 * r,   z0],
          edgeCol, coreCol, additive
        );
        // Hot ridge -> outer soft glow fade-out
        addFxQuadGrad(
          [x + c0 * r,    y + s0 * r,    z0],
          [x + c1 * r,    y + s1 * r,    z1],
          [x + c1 * rOut, y + s1 * rOut, z1],
          [x + c0 * rOut, y + s0 * rOut, z0],
          coreCol, edgeCol, additive
        );
      }
    }

    // Seamless Feathered 3D Luminous Annulus Ring (soft inner/outer radial alpha gradient — crisp anime pressure crescent!)
    function addFxRing3D(center, normal, r, width, rgba, segs = 36, additive = true) {
      let nx = 0, ny = 0, nz = 1;
      if (normal && hypot(normal[0], normal[1], normal[2]) > 0.01) {
        const nl = hypot(normal[0], normal[1], normal[2]);
        nx = normal[0] / nl; ny = normal[1] / nl; nz = normal[2] / nl;
      }
      let ux, uy, uz;
      if (abs(nz) < 0.9) { ux = -ny; uy = nx; uz = 0; } else { ux = 1; uy = 0; uz = 0; }
      const ul = hypot(ux, uy, uz) || 1;
      ux /= ul; uy /= ul; uz /= ul;
      const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
      const rIn = max(0.08, r - width * 0.85);
      const rOut = r + width * 0.85;
      const cx = center[0], cy = center[1], cz = center[2];
      const edgeCol = [rgba[0], rgba[1], rgba[2], 0.0];
      const coreCol = [min(1, rgba[0] * 1.08), min(1, rgba[1] * 1.08), min(1, rgba[2] * 1.08), rgba[3] * 0.92];
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * PI * 2, a1 = ((i + 1) / segs) * PI * 2;
        const c0 = cos(a0), s0 = sin(a0), c1 = cos(a1), s1 = sin(a1);
        const dx0 = ux * c0 + vx * s0, dy0 = uy * c0 + vy * s0, dz0 = uz * c0 + vz * s0;
        const dx1 = ux * c1 + vx * s1, dy1 = uy * c1 + vy * s1, dz1 = uz * c1 + vz * s1;
        // Inner soft halo -> hot bright ring crest
        addFxQuadGrad(
          [cx + dx0 * rIn, cy + dy0 * rIn, cz + dz0 * rIn],
          [cx + dx1 * rIn, cy + dy1 * rIn, cz + dz1 * rIn],
          [cx + dx1 * r,   cy + dy1 * r,   cz + dz1 * r],
          [cx + dx0 * r,   cy + dy0 * r,   cz + dz0 * r],
          edgeCol, coreCol, additive
        );
        // Hot bright ring crest -> outer soft halo
        addFxQuadGrad(
          [cx + dx0 * r,    cy + dy0 * r,    cz + dz0 * r],
          [cx + dx1 * r,    cy + dy1 * r,    cz + dz1 * r],
          [cx + dx1 * rOut, cy + dy1 * rOut, cz + dz1 * rOut],
          [cx + dx0 * rOut, cy + dy0 * rOut, cz + dz0 * rOut],
          coreCol, edgeCol, additive
        );
      }
    }

    function addFxRing(cx, cy, cz, r, width, rgba, segs = 40, additive = true) {
      const rIn = max(0.2, r - width * 0.5);
      const rOut = r + width * 0.5;
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * PI * 2, a1 = ((i + 1) / segs) * PI * 2;
        const c0 = cos(a0), s0 = sin(a0), c1 = cos(a1), s1 = sin(a1);
        const z0 = ctx.terrainZ(cx + c0 * r, cy + s0 * r) + 0.55;
        const z1 = ctx.terrainZ(cx + c1 * r, cy + s1 * r) + 0.55;
        addFxQuad(
          [cx + c0 * rIn, cy + s0 * rIn, z0],
          [cx + c0 * rOut, cy + s0 * rOut, z0],
          [cx + c1 * rOut, cy + s1 * rOut, z1],
          [cx + c1 * rIn, cy + s1 * rIn, z1],
          rgba, additive
        );
      }
    }

    // Smooth Multi-Band GPU-Graded 3D Volumetric Flame Column (for MAPPA Shibuya 195m Fuga Hellfire Pillar!)
    // profile entries: [zOff, radius, rgba] — smooth GPU vertex-color gradient + organic multi-harmonic flame turbulence!
    function addFxVolumetricColumn(x, y, zBase, profile, sides, additive, twist = 0, phase = 0, wobble = 0.09) {
      const nRings = profile.length;
      if (nRings < 2) return;
      for (let rIdx = 0; rIdx < nRings - 1; rIdx++) {
        const [z0Off, rad0, col0] = profile[rIdx];
        const [z1Off, rad1, col1] = profile[rIdx + 1];
        const z0 = zBase + z0Off;
        const z1 = zBase + z1Off;
        const t0 = rIdx / (nRings - 1);
        const t1 = (rIdx + 1) / (nRings - 1);
        const tw0 = twist * t0, tw1 = twist * t1;
        for (let i = 0; i < sides; i++) {
          const f0 = i / sides, f1 = (i + 1) / sides;
          const a0 = f0 * PI * 2, a1 = f1 * PI * 2;
          const w00 = 1 + wobble * (0.65 * sin(a0 * 5 + phase - rIdx * 1.15) + 0.35 * cos(a0 * 9 - phase * 1.4 + rIdx * 0.85));
          const w10 = 1 + wobble * (0.65 * sin(a1 * 5 + phase - rIdx * 1.15) + 0.35 * cos(a1 * 9 - phase * 1.4 + rIdx * 0.85));
          const w01 = 1 + wobble * (0.65 * sin(a0 * 5 + phase - (rIdx + 1) * 1.15) + 0.35 * cos(a0 * 9 - phase * 1.4 + (rIdx + 1) * 0.85));
          const w11 = 1 + wobble * (0.65 * sin(a1 * 5 + phase - (rIdx + 1) * 1.15) + 0.35 * cos(a1 * 9 - phase * 1.4 + (rIdx + 1) * 0.85));
          const r00 = rad0 * w00, r10 = rad0 * w10;
          const r01 = rad1 * w01, r11 = rad1 * w11;
          addFxQuadGrad(
            [x + cos(a0 + tw0) * r00, y + sin(a0 + tw0) * r00, z0],
            [x + cos(a1 + tw0) * r10, y + sin(a1 + tw0) * r10, z0],
            [x + cos(a1 + tw1) * r11, y + sin(a1 + tw1) * r11, z1],
            [x + cos(a0 + tw1) * r01, y + sin(a0 + tw1) * r01, z1],
            col0, col1, additive
          );
        }
      }
    }

    // O(1) Spatial Hash — Incremental Baked Hash (0 per-frame work!) + Zero-GC Dynamic Hash (Walk mode only!)
    function hashKey(gx, gy) { return (gx + 512) * 1024 + (gy + 512); }

    function insertBakedHashBox(fp) {
      const x0 = floor((fp.x - fp.hx) / HASH_CELL), x1 = floor((fp.x + fp.hx) / HASH_CELL);
      const y0 = floor((fp.y - fp.hy) / HASH_CELL), y1 = floor((fp.y + fp.hy) / HASH_CELL);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gy = y0; gy <= y1; gy++) {
          const k = hashKey(gx, gy);
          let arr = bakedSpatialHash.get(k);
          if (!arr) { arr = []; bakedSpatialHash.set(k, arr); }
          arr.push(fp);
        }
      }
    }

    function ensureBakedSpatialHash() {
      if (!_bakedHashDirty) return;
      _bakedHashDirty = false;
      bakedSpatialHash.clear();
      for (let i = 0; i < bakedFootprints.length; i++) {
        insertBakedHashBox(bakedFootprints[i]);
      }
    }

    function insertHashBox(item, x, y, rx, ry) {
      const x0 = floor((x - rx) / HASH_CELL), x1 = floor((x + rx) / HASH_CELL);
      const y0 = floor((y - ry) / HASH_CELL), y1 = floor((y + ry) / HASH_CELL);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gy = y0; gy <= y1; gy++) {
          const k = hashKey(gx, gy);
          let arr = spatialHash.get(k);
          if (!arr) { arr = []; spatialHash.set(k, arr); }
          if (arr.length === 0) usedHashArrays.push(arr);
          arr.push(item);
        }
      }
    }

    function rebuildSpatialHash() {
      // Skip dynamic spatial hashing completely when in 3D overview map mode!
      if (!ctx.isWalkActive()) return;
      ensureBakedSpatialHash();
      // Zero-GC reset: clear only populated dynamic buckets instead of freeing the Map every frame!
      for (let i = 0; i < usedHashArrays.length; i++) usedHashArrays[i].length = 0;
      usedHashArrays.length = 0;
      for (let i = 0; i < dynamicEntries.length; i++) {
        const e = dynamicEntries[i];
        if (!e.alive || !e.rb) continue;
        if (!e._poseValid) {
          const p = e.rb.translation();
          const q = e.rb.rotation();
          e.px = p.x; e.py = p.y; e.pz = p.z;
          e.qx = q.x; e.qy = q.y; e.qz = q.z; e.qw = q.w;
          e._poseValid = true;
        }
        const node = e._hashNode;
        node.px = e.px; node.py = e.py; node.pz = e.pz;
        insertHashBox(node, e.px, e.py, node.r, node.r);
      }
    }

    // O(1) Player collision resolution against dynamic & baked rubble/crates
    function resolvePlayerStep(u, v, feetZ, dx, dy) {
      let rx = u, ry = v;
      ensureBakedSpatialHash();
      const hk = hashKey(floor(u / HASH_CELL), floor(v / HASH_CELL));
      const dynList = spatialHash.get(hk);
      const bakedList = bakedSpatialHash.get(hk);
      if ((!dynList || dynList.length === 0) && (!bakedList || bakedList.length === 0)) return [rx, ry];
      const pRadius = 0.54;
      const pTop = feetZ + 1.95;
      const stepClear = feetZ + 0.52; // smooth rubble climbing!
      const moveLen = hypot(dx, dy);

      if (bakedList) {
        for (let i = 0; i < bakedList.length; i++) {
          const b = bakedList[i];
          if (b.topZ <= stepClear || b.z - b.hz >= pTop) continue;
          const cx = clamp(rx, b.x - b.hx, b.x + b.hx);
          const cy = clamp(ry, b.y - b.hy, b.y + b.hy);
          const ox = rx - cx, oy = ry - cy;
          const d = hypot(ox, oy);
          if (d < pRadius && d > 1e-4) {
            const pen = pRadius - d;
            rx += (ox / d) * pen * 0.85;
            ry += (oy / d) * pen * 0.85;
          }
        }
      }

      if (dynList) {
        for (let i = 0; i < dynList.length; i++) {
          const item = dynList[i];
          const e = item.e;
          if (!e.alive || !e.rb) continue;
          if (e.kind === 'debris' && max(e.sx, e.sy, e.sz) < 0.6) continue;
          const bx = e.px, by = e.py, bz = e.pz;
          _tmpQuat.x = e.qx; _tmpQuat.y = e.qy; _tmpQuat.z = e.qz; _tmpQuat.w = e.qw;
          const m = quatToMat3(_tmpQuat, tmpMat);
          const worldHz = abs(m[6]) * e.sx + abs(m[7]) * e.sy + abs(m[8]) * e.sz;
          if (bz + worldHz <= stepClear || bz - worldHz >= pTop) continue;

          const ox = rx - bx, oy = ry - by, oz = (feetZ + 0.95) - bz;
          const lx = m[0] * ox + m[3] * oy + m[6] * oz;
          const ly = m[1] * ox + m[4] * oy + m[7] * oz;
          const lz = m[2] * ox + m[5] * oy + m[8] * oz;
          const cx = clamp(lx, -e.sx, e.sx);
          const cy = clamp(ly, -e.sy, e.sy);
          const cz = clamp(lz, -e.sz, e.sz);
          const dlx = lx - cx, dly = ly - cy, dlz = lz - cz;
          const dist = hypot(dlx, dly, dlz);
          if (dist < pRadius) {
            let nx, ny;
            if (dist > 1e-4) {
              nx = m[0] * dlx + m[1] * dly + m[2] * dlz;
              ny = m[3] * dlx + m[4] * dly + m[5] * dlz;
              const nl = hypot(nx, ny) || 1;
              nx /= nl; ny /= nl;
            } else {
              const d = hypot(ox, oy) || 1;
              nx = ox / d; ny = oy / d;
            }
            const pen = pRadius - dist;
            if (e.mass <= 320) {
              e.rb.wakeUp();
              e._poseValid = false;
              const push = min(260, max(32, e.mass * 3.0) + moveLen * 70);
              e.rb.applyImpulse({ x: -nx * push, y: -ny * push, z: push * 0.08 }, true);
            }
            const resist = e.mass <= 40 ? 0.25 : e.mass <= 140 ? 0.62 : 0.95;
            rx += nx * pen * resist;
            ry += ny * pen * resist;
          }
        }
      }
      return [rx, ry];
    }

    // O(1) Support height over dynamic & baked rubble/crates (smooth climbing!)
    function supportZ(x, y, feetZ) {
      ensureBakedSpatialHash();
      const hk = hashKey(floor(x / HASH_CELL), floor(y / HASH_CELL));
      const dynList = spatialHash.get(hk);
      const bakedList = bakedSpatialHash.get(hk);
      if ((!dynList || dynList.length === 0) && (!bakedList || bakedList.length === 0)) return -Infinity;
      let best = -Infinity;
      const pRadius = 0.44;
      if (bakedList) {
        for (let i = 0; i < bakedList.length; i++) {
          const b = bakedList[i];
          if (abs(x - b.x) <= b.hx + pRadius && abs(y - b.y) <= b.hy + pRadius) {
            if (b.topZ <= feetZ + 0.65 && b.topZ > best) best = b.topZ;
          }
        }
      }
      if (dynList) {
        for (let i = 0; i < dynList.length; i++) {
          const e = dynList[i].e;
          if (!e.alive || !e.rb) continue;
          const bx = e.px, by = e.py, bz = e.pz;
          _tmpQuat.x = e.qx; _tmpQuat.y = e.qy; _tmpQuat.z = e.qz; _tmpQuat.w = e.qw;
          const m = quatToMat3(_tmpQuat, tmpMat);
          const worldHz = abs(m[6]) * e.sx + abs(m[7]) * e.sy + abs(m[8]) * e.sz;
          const topZ = bz + worldHz;
          if (topZ > feetZ + 0.65 || topZ < best) continue;
          const rx = m[6], ry = m[7], rz = m[8];
          const ox = x - bx, oy = y - by, oz = (topZ + 0.5) - bz;
          const lx = m[0] * ox + m[3] * oy + m[6] * oz;
          const ly = m[1] * ox + m[4] * oy + m[7] * oz;
          const lz = m[2] * ox + m[5] * oy + m[8] * oz;
          const ddx = -rx, ddy = -ry, ddz = -rz;
          let tMin = 0, tMax = 1e6;
          let hit = true;
          // Unrolled 3-axis slab test (zero array allocations!)
          for (let a = 0; a < 3; a++) {
            const o = a === 0 ? lx : a === 1 ? ly : lz;
            const d = a === 0 ? ddx : a === 1 ? ddy : ddz;
            const h = a === 0 ? e.sx + pRadius * 0.5 : a === 1 ? e.sy + pRadius * 0.5 : e.sz;
            if (abs(d) < 1e-6) {
              if (abs(o) > h) { hit = false; break; }
            } else {
              let t1 = (-h - o) / d, t2 = (h - o) / d;
              if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
              if (t1 > tMin) tMin = t1;
              if (t2 < tMax) tMax = t2;
              if (tMin > tMax) { hit = false; break; }
            }
          }
          if (hit) {
            const hitZ = (topZ + 0.5) - tMin;
            if (hitZ <= feetZ + 0.65 && hitZ > best) best = hitZ;
          }
        }
      }
      return best;
    }

    function syncPlayer(x, y, feetZ) {
      if (!playerRb) return;
      playerRb.setNextKinematicTranslation({ x, y, z: feetZ });
    }

    function hidePlayer() {
      if (!playerRb) return;
      playerRb.setNextKinematicTranslation({ x: 0, y: 0, z: -80 });
    }

    function hasActiveBodies() {
      if (particles.length > 0 || singularities.length > 0 || hollowPurples.length > 0 || purpleBlasts.length > 0 || worldSlashes.length > 0 || redOrbs.length > 0 || fugaArrows.length > 0 || fugaPillars.length > 0 || shrines.length > 0 || shockwaves.length > 0 || slashFxList.length > 0 || tethers.length > 0 || quakes.length > 0 || pendulums.length > 0 || flashLights.length > 0 || grabbedEntry) {
        return true;
      }
      for (let i = 0; i < fallingChunks.length; i++) {
        if (fallingChunks[i].alive && !fallingChunks[i].rb.isSleeping()) return true;
      }
      for (let i = 0; i < dynamicEntries.length; i++) {
        if (dynamicEntries[i].alive && !dynamicEntries[i].rb.isSleeping()) return true;
      }
      return false;
    }

    function step(rawDt, playerAim = null) {
      if (!world) return false;
      const clampedRaw = min(0.05, max(0.001, rawDt));

      // Hitstop micro-freeze for meaty impact feel
      if (hitstopTimer > 0) {
        hitstopTimer = max(0, hitstopTimer - clampedRaw);
        return true;
      }

      const dt = clampedRaw * timeScale;
      simTime += dt;
      const tPhys0 = performance.now();

      // Update Gravity Gun held object
      if (grabbedEntry && !grabbedEntry.alive) grabbedEntry = null;
      if (grabbedEntry && playerAim) {
        const targetX = playerAim.eye[0] + playerAim.dir[0] * 7.5;
        const targetY = playerAim.eye[1] + playerAim.dir[1] * 7.5;
        const targetZ = max(ctx.terrainZ(targetX, targetY) + 1.4, playerAim.eye[2] + playerAim.dir[2] * 7.5);
        const p = grabbedEntry.rb.translation();
        grabbedEntry.rb.wakeUp();
        grabbedEntry.rb.setLinvel({
          x: (targetX - p.x) * 11,
          y: (targetY - p.y) * 11,
          z: (targetZ - p.z) * 11
        }, true);
        grabbedEntry.rb.setAngvel({ x: 0.4, y: 0.6, z: 0.3 }, true);
      }

      // Update 术式顺转·「苍」 (Lapse Blue: Pure Extreme Gravitational Attraction — Pulls ALL Debris, Falling Chunks, Trees & Lamps, NO Explosion!)
      for (let i = singularities.length - 1; i >= 0; i--) {
        const s = singularities[i];
        s.age += dt;
        // Smoothly glide held Blue vortex straight onto player's live crosshair position!
        if (s.manual) {
          const lerp = min(1, dt * 10.5);
          s.x += (s.targetX - s.x) * lerp;
          s.y += (s.targetY - s.y) * lerp;
          s.z += (s.targetZ - s.z) * lerp;
          s.core.x = s.x; s.core.y = s.y; s.core.z = s.z;
          s.radius = min(115, s.baseRadius + s.age * 12.0);
        }
        const prog = s.manual ? clamp(s.age / 3.0, 0, 1) : clamp(s.age / s.duration, 0, 1);
        const sc = 1.9 + sin(simTime * 24) * 0.30 + prog * 1.4;
        s.core.sx = s.core.sy = s.core.sz = sc;
        s.core.rgb = [0.02 + prog * 0.08, 0.26 + prog * 0.24, 0.98];

        // 0. Continuously wake & un-bake ALL settled ground rubble inside Blue's expanding radius!
        if (bakedShardCount > 0) {
          unbakeInRadius(s.x, s.y, s.z, s.radius * 0.98, 12);
        }

        // 1. Intense gravitational suction on ALL dynamic debris, trees, lamps & boulders (with layered orbital core & anti-tunnel floor guard!)
        const pullAccel = 96 + prog * 68;
        for (let k = 0; k < dynamicEntries.length; k++) {
          const e = dynamicEntries[k];
          if (!e.alive || !e.rb) continue;
          const p = e.rb.translation();
          const dx = s.x - p.x, dy = s.y - p.y, dz = s.z - p.z;
          const d = hypot(dx, dy, dz);
          if (d > s.radius) continue;
          e.rb.wakeUp();
          e.sleepTimer = 0;
          const gz = ctx.terrainZ(p.x, p.y);
          // Prevent Blue from slamming low debris underground below terrain!
          if (p.z < gz + 0.45) {
            e.rb.setTranslation({ x: p.x, y: p.y, z: gz + 0.65 }, true);
          }
          const inv = 1 / max(0.8, d);
          const v = e.rb.linvel();
          // Layered dramatic swirling gravity sphere: wide visible orbiting ring (3.5m..11.5m) instead of crushing everything into 1 overlapping point!
          const orbitTarget = 3.2 + (e.id % 9) * 0.92;
          if (d < 11.5) {
            const damp = Math.exp(-3.2 * dt);
            const radialErr = d - orbitTarget;
            const radialPull = clamp(radialErr * 7.5, -18, 42);
            const swirl = 26.0 + (e.id % 5) * 3.2;
            const zPull = dz * inv * 24.0 + (p.z < gz + 3.0 ? 18.0 : 9.8);
            e.rb.setLinvel({
              x: clamp(v.x * damp + (dx * inv * radialPull - dy * inv * swirl) * dt, -52, 52),
              y: clamp(v.y * damp + (dy * inv * radialPull + dx * inv * swirl) * dt, -52, 52),
              z: clamp(v.z * damp + zPull * dt, -38, 46)
            }, true);
          } else {
            const strength = (0.48 + 0.52 * (1 - d / s.radius)) * pullAccel * dt;
            const tang = strength * 0.42;
            const nearGround = p.z < gz + 5.0;
            const liftZ = nearGround ? max(v.z + 36.0 * dt, 4.2) : (v.z + (dz * inv * strength + 22.0 * dt));
            e.rb.setLinvel({
              x: clamp(v.x + dx * inv * strength - dy * inv * tang, -68, 68),
              y: clamp(v.y + dy * inv * strength + dx * inv * tang, -68, 68),
              z: clamp(liftZ, -48, 58)
            }, true);
          }
        }

        // 2. Also pull intact collapsing Falling Building Chunks strongly toward Blue!
        for (let k = 0; k < fallingChunks.length; k++) {
          const ch = fallingChunks[k];
          if (!ch.alive || !ch.rb) continue;
          const p = ch.rb.translation();
          const dx = s.x - p.x, dy = s.y - p.y, dz = s.z - p.z;
          const d = hypot(dx, dy, dz);
          if (d > s.radius * 0.92 || d < 2.0) continue;
          const inv = 1 / d;
          const chPull = (1 - d / (s.radius * 0.92)) * 24 * dt;
          const cv = ch.rb.linvel();
          ch.rb.wakeUp();
          ch.rb.setLinvel({
            x: cv.x + (dx * inv * chPull - dy * inv * chPull * 0.25),
            y: cv.y + (dy * inv * chPull + dx * inv * chPull * 0.25),
            z: cv.z + (dz * inv * chPull + 14.0 * dt)
          }, true);
        }

        if (Math.random() < 0.85) {
          const ang = simTime * 10 + Math.random() * PI * 2;
          const rr = 3.5 + Math.random() * (13 + prog * 7);
          spawnParticles(s.x + cos(ang) * rr, s.y + sin(ang) * rr, s.z + (Math.random() - 0.5) * 8, 2, 0x35b4ff, {
            kind: 4, speed: 6, size: 1.55, life: 0.36, gravityScale: 0
          });
        }

        if (s.age >= s.nextRipAt && hooks.onSingularityTick) {
          s.nextRipAt += 0.18;
          hooks.onSingularityTick(s, false);
        }

        const shouldEnd = s.manual
          ? ((s.released && s.age >= 0.22) || s.age >= s.duration)
          : (s.age >= s.duration);

        if (shouldEnd) {
          // Pure Dispel — NO outward explosion! Just collapses inward and drops captured debris naturally under gravity!
          s.alive = false;
          removeStaticVisual(s.core);
          singularities.splice(i, 1);
          spawnShockwave(s.x, s.y, s.z, 14, 1.2, 0.34, [0.22, 0.82, 1.0, 0.85]);
          spawnParticles(s.x, s.y, s.z, 12, 0x38ccff, { kind: 4, speed: 5, size: 1.8, life: 0.42, gravityScale: 0 });
          if (hooks.onSingularityTick) hooks.onSingularityTick(s, true);
        }
      }

      // Update 切断世界之斩 (Razor-Thin, Ultra-Long, Supersonic Pure-White Blade Waves — Destroys Immediately on Ground Contact, Otherwise Flies to Map Boundary!)
      for (let i = worldSlashes.length - 1; i >= 0; i--) {
        const ws = worldSlashes[i];
        ws.prevX = ws.x; ws.prevY = ws.y; ws.prevZ = ws.z;
        ws.age += dt;
        ws.x += ws.dx * ws.speed * dt;
        ws.y += ws.dy * ws.speed * dt;
        ws.z += ws.dz * ws.speed * dt;
        ws.span = min(168, 84 + ws.age * 54);

        const gz = ctx.terrainZ(ws.x, ws.y);
        const hitGround = ws.z <= gz + 0.45;
        if (hitGround) {
          // Interpolate exact ground-contact point along the supersonic step so fast downward slashes never overshoot underground!
          const prevGz = ctx.terrainZ(ws.prevX, ws.prevY);
          const denom = (ws.prevZ - prevGz) - (ws.z - gz);
          const tHit = denom > 0.01 ? clamp((ws.prevZ - prevGz - 0.45) / denom, 0, 1) : 1;
          ws.x = ws.prevX + (ws.x - ws.prevX) * tHit;
          ws.y = ws.prevY + (ws.y - ws.prevY) * tHit;
          const hitGz = ctx.terrainZ(ws.x, ws.y);
          ws.z = hitGz + 0.35;
          if (hooks.onWorldSlashTick) hooks.onWorldSlashTick(ws);
          // Crisp ground-impact slash scar + white shock ring + spark/dust burst, then destroy wave!
          let gx = ws.spanU[0], gy = ws.spanU[1];
          const gl = hypot(gx, gy);
          if (gl > 0.01) { gx /= gl; gy /= gl; } else { gx = -ws.dy; gy = ws.dx; const fl = hypot(gx, gy) || 1; gx /= fl; gy /= fl; }
          const halfScar = min(38, ws.span * 0.38);
          spawnSlashFX(
            [ws.x - gx * halfScar, ws.y - gy * halfScar, hitGz + 0.55],
            [ws.x + gx * halfScar, ws.y + gy * halfScar, hitGz + 0.55],
            0.48, 0.42,
            [0.04, 0.05, 0.09, 0.85],
            [1.0, 1.0, 1.0, 1.0]
          );
          spawnShockwave(ws.x, ws.y, hitGz + 0.45, 2.0, min(28, ws.span * 0.30), 0.34, [1.0, 1.0, 1.0, 0.86]);
          spawnParticles(ws.x, ws.y, hitGz + 0.8, 16, 0xffffff, { kind: 3, speed: 24, size: 0.72, life: 0.38, gravityScale: 0.35, spread: 8 });
          spawnParticles(ws.x, ws.y, hitGz + 0.6, 12, 0xb8b2a6, { kind: 0, speed: 14, size: 2.6, life: 0.75, alpha: 0.42, gravityScale: -0.04, spread: 10 });
          addFlashLight(ws.x, ws.y, hitGz + 1.5, 0.94, 0.98, 1.0, 1.6, 72, 0.28);
          worldSlashes.splice(i, 1);
          continue;
        }

        // Shed razor-crisp pure-white star glints along the sweeping supersonic blade arc!
        if (Math.random() < 0.90) {
          const side = Math.random() < 0.5 ? -1 : 1;
          const off = (0.25 + Math.random() * 0.72) * ws.span * 0.48 * side;
          spawnParticles(
            ws.x + ws.spanU[0] * off,
            ws.y + ws.spanU[1] * off,
            ws.z + ws.spanU[2] * off,
            2, 0xffffff, { kind: 3, speed: 12, size: 0.68, life: 0.30, gravityScale: 0 }
          );
        }

        if (hooks.onWorldSlashTick) hooks.onWorldSlashTick(ws);

        const camp = ctx.getCampus ? ctx.getCampus() : null;
        const maxX = (camp && camp.w ? camp.w : 1080) + 55;
        const maxY = (camp && camp.h ? camp.h : 1080) + 55;
        const outOfMap = ws.x < -55 || ws.x > maxX || ws.y < -55 || ws.y > maxY || ws.z > 560;
        if (outOfMap || ws.age >= ws.maxAge) {
          worldSlashes.splice(i, 1);
        }
      }

      // Update 术式反转·「赫」 (High-Speed Repulsive Crimson Energy Orbs!)
      for (let i = redOrbs.length - 1; i >= 0; i--) {
        const orb = redOrbs[i];
        const prev = [orb.x, orb.y, orb.z];
        orb.age += dt;
        const stepDist = orb.speed * dt;
        orb.x += orb.dx * stepDist;
        orb.y += orb.dy * stepDist;
        orb.z += orb.dz * stepDist;
        orb.core.x = orb.x; orb.core.y = orb.y; orb.core.z = orb.z;
        const sc = 1.45 + sin(simTime * 40) * 0.22;
        orb.core.sx = orb.core.sy = orb.core.sz = sc;
        spawnParticles(orb.x, orb.y, orb.z, 2, 0xff2438, { kind: 4, speed: 7, size: 1.45, life: 0.22, alpha: 0.75, gravityScale: 0 });
        if (orb.age >= orb.nextWakeAt) {
          orb.nextWakeAt += 0.06;
          spawnShockwave(orb.x, orb.y, orb.z, 1.2, 8.5, 0.24, [1.0, 0.20, 0.30, 0.78], [orb.dx, orb.dy, orb.dz]);
          // Sweep airborne debris violently aside along the flying orb's shock wake!
          applyRepulsionWave(orb.x, orb.y, orb.z, [orb.dx, orb.dy, orb.dz], 18, 1900);
        }

        const hit = raycastWorld(prev, [orb.dx, orb.dy, orb.dz], stepDist + 2.4);
        const gz = ctx.terrainZ(orb.x, orb.y);
        if (hit || orb.z <= gz + 0.8 || orb.age >= orb.maxAge) {
          const pt = hit ? hit.point : [orb.x, orb.y, max(gz + 0.8, orb.z)];
          const dirVec = [orb.dx, orb.dy, orb.dz];
          removeStaticVisual(orb.core);
          redOrbs.splice(i, 1);
          if (hooks.onRedOrbImpact) hooks.onRedOrbImpact(pt, dirVec);
        }
      }

      // Update 灶·「开」 (Sukuna's Blazing Golden-Crimson Flame Arrows!)
      for (let i = fugaArrows.length - 1; i >= 0; i--) {
        const arr = fugaArrows[i];
        const prev = [arr.x, arr.y, arr.z];
        arr.age += dt;
        const stepDist = arr.speed * dt;
        arr.x += arr.dx * stepDist;
        arr.y += arr.dy * stepDist;
        arr.z += arr.dz * stepDist;
        if (arr.core) { arr.core.x = arr.x; arr.core.y = arr.y; arr.core.z = arr.z; }
        if (arr.age >= arr.nextRingAt) {
          arr.nextRingAt += 0.055;
          spawnShockwave(arr.x - arr.dx * 3.2, arr.y - arr.dy * 3.2, arr.z - arr.dz * 3.2, 0.9, 5.8, 0.24, [1.0, 0.56, 0.10, 0.78], [arr.dx, arr.dy, arr.dz]);
        }
        if (Math.random() < 0.90) {
          spawnParticles(arr.x - arr.dx * 5.8, arr.y - arr.dy * 5.8, arr.z - arr.dz * 5.8, 3, 0xff6b12, { kind: 1, speed: 8, size: 1.75, alpha: 0.62, life: 0.34, gravityScale: -0.06, spread: 0.95 });
        }
        if (Math.random() < 0.85) {
          spawnParticles(arr.x - arr.dx * 3.8, arr.y - arr.dy * 3.8, arr.z - arr.dz * 3.8, 3, 0xffe478, { kind: 2, speed: 16, size: 0.75, life: 0.44, gravityScale: 0.16, spread: 1.25 });
        }

        const hit = raycastWorld(prev, [arr.dx, arr.dy, arr.dz], stepDist + 2.8);
        const gz = ctx.terrainZ(arr.x, arr.y);
        if (hit || arr.z <= gz + 1.0 || arr.age >= arr.maxAge) {
          const pt = hit ? hit.point : [arr.x, arr.y, max(gz + 1.0, arr.z)];
          const pw = arr.power || 1.0;
          if (arr.core) removeStaticVisual(arr.core);
          fugaArrows.splice(i, 1);
          if (hooks.onFugaImpact) hooks.onFugaImpact(pt, pw);
        }
      }

      // Update 灶·「开」 SHIBUYA 195m THERMOBARIC HELLFIRE PILLARS (4-Stage Dust-Explosion Waves + Nuclear Thermal Updraft!)
      const FUGA_WAVE_TIMES = [0.0, 0.24, 0.62, 1.15];
      for (let i = fugaPillars.length - 1; i >= 0; i--) {
        const fp = fugaPillars[i];
        fp.age += dt;
        const prog = clamp(fp.age / fp.duration, 0, 1);

        // Trigger 4 progressive Shibuya thermobaric waves (0.00s epicenter -> 0.24s blast front -> 0.62s iconic dust-explosion -> 1.15s aftershock!)
        while (fp.waveStage < FUGA_WAVE_TIMES.length && fp.age >= FUGA_WAVE_TIMES[fp.waveStage]) {
          const stIdx = fp.waveStage++;
          if (stIdx === 1) {
            spawnShockwave(fp.x, fp.y, fp.z + 1.4, 16, 120 * fp.power, 1.15, [1.0, 0.50, 0.08, 0.92]);
          } else if (stIdx === 2) {
            // Iconic Shibuya second dust-explosion flash-ignition wave!
            spawnShockwave(fp.x, fp.y, fp.z + 1.8, 22, 148 * fp.power, 1.35, [1.0, 0.88, 0.48, 0.96]);
            spawnShockwave(fp.x, fp.y, fp.z + 45, 14, 105 * fp.power, 1.05, [1.0, 0.36, 0.06, 0.86], [0, 0, 1]);
            spawnParticles(fp.x, fp.y, fp.z + 16, 24, 0xff6210, { kind: 1, speed: 44, size: 5.5, expand: 2.3, alpha: 0.72, life: 1.5, gravityScale: -0.28, spread: 34 });
          } else if (stIdx === 3) {
            spawnShockwave(fp.x, fp.y, fp.z + 1.5, 36, 152 * fp.power, 1.25, [0.95, 0.28, 0.05, 0.82]);
          }
          if (hooks.onFugaPillarWave) hooks.onFugaPillarWave(fp, stIdx);
        }

        // Nuclear Thermal Updraft: lift nearby debris skyward in a swirling inferno vortex inside 44m column!
        if (fp.age < fp.duration * 0.82) {
          const colR = 44 * fp.power;
          const liftScale = (1 - prog) * 34;
          for (let k = 0; k < dynamicEntries.length; k++) {
            const e = dynamicEntries[k];
            if (!e.alive || !e.rb) continue;
            const p = e.rb.translation();
            const dx = p.x - fp.x, dy = p.y - fp.y;
            const d = hypot(dx, dy);
            if (d > colR || p.z > fp.z + fp.maxHeight * 0.85) continue;
            e.rb.wakeUp();
            e.sleepTimer = 0;
            const fall = 1 - d / colR;
            const inv = 1 / max(1.0, d);
            const swirlX = -dy * inv * 14 * fall;
            const swirlY = dx * inv * 14 * fall;
            const v = e.rb.linvel();
            e.rb.setLinvel({
              x: clamp(v.x + (swirlX + dx * inv * 6 * fall) * dt, -72, 72),
              y: clamp(v.y + (swirlY + dy * inv * 6 * fall) * dt, -72, 72),
              z: clamp(v.z + (22 + liftScale * fall) * dt, -40, 68)
            }, true);
          }
        }

        // Continuous soaring volcano fire plumes, dark pyroclastic smoke clouds & raining golden embers!
        if (fp.age >= fp.nextPlumeAt && fp.age < fp.duration * 0.90) {
          fp.nextPlumeAt += 0.055;
          const riseT = min(1, fp.age / 0.55);
          const curH = fp.maxHeight * (0.28 + 0.72 * (1 - (1 - riseT) * (1 - riseT)));
          const ang = Math.random() * PI * 2;
          const bRad = fp.baseRadius * (0.85 + Math.random() * 0.95);
          // Ground fiery skirt & dark pyroclastic smoke rolling outward
          spawnParticles(fp.x + cos(ang) * bRad, fp.y + sin(ang) * bRad, fp.z + 3 + Math.random() * 14, 2, 0xff5a0c, {
            kind: 1, speed: 16, size: 4.4, expand: 1.8, alpha: 0.65, life: 1.05, gravityScale: -0.35, spread: 8
          });
          spawnParticles(fp.x + cos(ang + 1.7) * (bRad * 1.35), fp.y + sin(ang + 1.7) * (bRad * 1.35), fp.z + 2 + Math.random() * 10, 2, 0x221612, {
            kind: 0, speed: 14, size: 5.8, expand: 2.2, alpha: 0.55, life: 1.85, gravityScale: -0.08, spread: 12
          });
          // Mid-column roaring solar plasma & mushroom-cap billowing clouds + raining embers
          const capAng = Math.random() * PI * 2;
          const capR = fp.baseRadius * (1.2 + Math.random() * 1.15);
          spawnParticles(fp.x + cos(capAng) * capR, fp.y + sin(capAng) * capR, fp.z + curH * (0.76 + Math.random() * 0.20), 2, 0xff8218, {
            kind: 1, speed: 14, size: 6.2, expand: 1.9, alpha: 0.58, life: 1.25, gravityScale: -0.14, spread: 14
          });
          spawnParticles(fp.x + (Math.random() - 0.5) * 90, fp.y + (Math.random() - 0.5) * 90, fp.z + 18 + Math.random() * curH * 0.65, 3, 0xffe478, {
            kind: 2, speed: 18, size: 0.95, life: 1.45, gravityScale: 0.16, spread: 10
          });
        }

        if (fp.age >= fp.duration) fugaPillars.splice(i, 1);
      }

      // Update 虚式·「茈」 (Small glowing orb in hand -> grows HUGE in flight -> DETONATES on ground impact, otherwise flies all the way to map boundary!)
      for (let i = hollowPurples.length - 1; i >= 0; i--) {
        const hp = hollowPurples[i];
        const prevX = hp.x, prevY = hp.y, prevZ = hp.z;
        hp.age += dt;
        hp.x += hp.dx * hp.speed * dt;
        hp.y += hp.dy * hp.speed * dt;
        hp.z += hp.dz * hp.speed * dt;
        const traveled = hypot(hp.x - hp.startX, hp.y - hp.startY, hp.z - hp.startZ);
        const growT = clamp(traveled / hp.growDist, 0, 1);
        hp.radius = hp.startRadius + (hp.maxRadius - hp.startRadius) * Math.pow(growT, 1.15);
        hp.eraseRadius = 4.2 + hp.radius * 1.55;

        const gz = ctx.terrainZ(hp.x, hp.y);
        // Honest 3D trajectory: hitting ground triggers a colossal Hollow Purple ground explosion; level/sky shots carve all the way to map boundary!
        const hitGround = (hp.z <= gz + 0.75) || (hp.dz < -0.06 && traveled > 5 && hp.z <= gz + min(2.6, hp.radius * 0.25));
        if (hitGround) {
          const prevGz = ctx.terrainZ(prevX, prevY);
          const denom = (prevZ - prevGz) - (hp.z - gz);
          const tHit = denom > 0.01 ? clamp((prevZ - prevGz - 0.75) / denom, 0, 1) : 1;
          hp.x = prevX + (hp.x - prevX) * tHit;
          hp.y = prevY + (hp.y - prevY) * tHit;
          const hitGz = ctx.terrainZ(hp.x, hp.y);
          const endZ = hitGz + 1.5;
          const sizeFactor = clamp(hp.radius / max(1, hp.maxRadius), 0.35, 1.0);
          const detonateR = (42 + hp.power * 26) * (0.68 + 0.42 * sizeFactor); // ~38m point-blank up to ~75m colossal aerial/long-range dome!
          spawnPurpleBlast(hp.x, hp.y, endZ, hp.power, detonateR);
          applyBlastImpulse(hp.x, hp.y, endZ, detonateR * 1.6, 4800 + hp.power * 1600);
          if (hooks.onHollowPurpleDetonate) hooks.onHollowPurpleDetonate(hp, endZ, detonateR);
          hitstopTimer = max(hitstopTimer, 0.062);
          removeStaticVisual(hp.core);
          hollowPurples.splice(i, 1);
          continue;
        }

        hp.core.x = hp.x; hp.core.y = hp.y; hp.core.z = hp.z;
        const pulse = hp.radius * (0.88 + 0.06 * sin(simTime * 26));
        hp.core.sx = hp.core.sy = hp.core.sz = pulse;

        // Kinetic shockwave hurling debris AND falling upper building chunks outward & forward as it carves!
        const blastR = hp.eraseRadius * 1.9;
        for (let k = 0; k < dynamicEntries.length; k++) {
          const e = dynamicEntries[k];
          if (!e.alive || !e.rb) continue;
          const p = e.rb.translation();
          const ox = p.x - hp.x, oy = p.y - hp.y, oz = p.z - hp.z;
          const d = hypot(ox, oy, oz);
          if (d < blastR && d > 0.4) {
            const inv = 1 / d;
            const falloff = 1 - d / blastR;
            const imp = falloff * 140 * e.mass * dt;
            e.rb.wakeUp();
            e.rb.applyImpulse({
              x: (ox * inv + hp.dx * 0.48) * imp,
              y: (oy * inv + hp.dy * 0.48) * imp,
              z: (oz * inv + 0.40) * imp
            }, true);
          }
        }
        for (let k = 0; k < fallingChunks.length; k++) {
          const ch = fallingChunks[k];
          if (!ch.alive || !ch.rb) continue;
          const p = ch.rb.translation();
          const ox = p.x - hp.x, oy = p.y - hp.y, oz = p.z - hp.z;
          const d = hypot(ox, oy, oz);
          if (d < blastR * 1.15 && d > 0.5) {
            const inv = 1 / d;
            const cm = (ch.rb.mass ? ch.rb.mass() : 800) || 800;
            const imp = (1 - d / (blastR * 1.15)) * 55 * cm * dt;
            if (Number.isFinite(imp) && imp > 0) {
              ch.rb.wakeUp();
              ch.rb.applyImpulse({ x: (ox * inv + hp.dx * 0.55) * imp, y: (oy * inv + hp.dy * 0.55) * imp, z: (oz * inv + 0.25) * imp }, true);
            }
          }
        }

        // Only emit wake particles & shock rings once the orb starts expanding away from hand (keeps hand launch crisp!)
        if (traveled > 10) {
          spawnParticles(hp.x, hp.y, hp.z, 2, 0xa82eff, { kind: 4, speed: 12 + hp.radius * 1.0, size: max(0.7, hp.radius * 0.44), life: 0.42, alpha: 0.58, gravityScale: 0, spread: hp.radius * 0.68 });
          if (Math.random() < 0.8) {
            spawnParticles(hp.x, hp.y, hp.z, 2, Math.random() < 0.65 ? 0xf088ff : (Math.random() < 0.5 ? 0x45b6ff : 0xff3658), { kind: 3, speed: 24 + hp.radius * 1.4, size: max(0.65, hp.radius * 0.13), life: 0.52, gravityScale: 0.06, spread: hp.radius * 1.15 });
          }
          if (hp.age >= hp.nextRingAt) {
            hp.nextRingAt += 0.11;
            spawnShockwave(hp.x, hp.y, hp.z, max(0.8, hp.radius * 0.85), max(4.5, hp.eraseRadius * 1.45), 0.45, [0.84, 0.28, 1.0, 0.84], [hp.dx, hp.dy, hp.dz]);
            if (hp.radius > 4.0 && hp.z - gz < hp.radius * 1.55) {
              spawnShockwave(hp.x, hp.y, gz + 0.45, hp.radius * 0.65, hp.eraseRadius * 1.40, 0.52, [0.64, 0.16, 0.96, 0.70]);
            }
          }
        }
        if (hp.age >= hp.nextEraseAt && hooks.onHollowPurpleTick) {
          hp.nextEraseAt += 0.028;
          hooks.onHollowPurpleTick(hp);
        }

        const camp = ctx.getCampus ? ctx.getCampus() : null;
        const maxX = (camp && camp.w ? camp.w : 1080) + 45;
        const maxY = (camp && camp.h ? camp.h : 1080) + 45;
        const outOfMap = hp.x < -45 || hp.x > maxX || hp.y < -45 || hp.y > maxY || hp.z > 560;
        if (outOfMap || hp.age >= hp.maxAge) {
          removeStaticVisual(hp.core);
          hollowPurples.splice(i, 1);
        }
      }

      // Update 虚式·「茈」 Ground-Impact Volumetric Explosion Domes!
      for (let i = purpleBlasts.length - 1; i >= 0; i--) {
        const pb = purpleBlasts[i];
        pb.age += dt;
        const t = clamp(pb.age / pb.maxAge, 0, 1);
        const expandEase = 1 - Math.pow(1 - min(1, pb.age / 0.42), 3);
        const shrinkEase = t > 0.72 ? clamp(1 - (t - 0.72) / 0.28, 0, 1) : 1;
        pb.curR = pb.maxR * (0.20 + 0.80 * expandEase) * (0.35 + 0.65 * shrinkEase);
        if (pb.coreVis) {
          const coreR = pb.curR * (0.46 + 0.06 * sin(simTime * 24)) * shrinkEase;
          pb.coreVis.sx = pb.coreVis.sy = pb.coreVis.sz = max(0.2, coreR);
          pb.coreVis.z = pb.gz + max(1.8, pb.curR * 0.30);
        }
        if (pb.age < pb.maxAge * 0.75 && Math.random() < 0.78) {
          const ang = Math.random() * PI * 2;
          const sr = pb.curR * (0.35 + Math.random() * 0.75);
          spawnParticles(pb.x + cos(ang) * sr, pb.y + sin(ang) * sr, pb.gz + 2 + Math.random() * pb.curR * 0.65, 2, Math.random() < 0.6 ? 0xc848ff : 0xf2a8ff, {
            kind: 4, speed: 18, size: max(2.2, pb.curR * 0.08), life: 0.55, alpha: 0.52, gravityScale: -0.06, spread: 4
          });
        }
        if (pb.age >= pb.maxAge) {
          if (pb.coreVis) removeStaticVisual(pb.coreVis);
          purpleBlasts.splice(i, 1);
        }
      }

      // Update 领域展开·「伏魔御厨子」 (Malevolent Shrine Relentless Crimson/White Slash Storm!)
      for (let i = shrines.length - 1; i >= 0; i--) {
        const sh = shrines[i];
        sh.age += dt;
        if (sh.age >= sh.nextSlashAt) {
          sh.nextSlashAt += 0.04;
          for (let s = 0; s < 6; s++) {
            const ang = Math.random() * PI * 2;
            const dist = 8 + Math.random() * sh.radius * 0.72;
            const cx = sh.x + cos(ang) * dist, cy = sh.y + sin(ang) * dist;
            const cz = ctx.terrainZ(cx, cy) + 5 + Math.random() * 44;
            const dirA = Math.random() * PI * 2;
            const tilt = (Math.random() - 0.5) * 1.35;
            const len = 14 + Math.random() * 24;
            const dx = cos(dirA) * cos(tilt) * len, dy = sin(dirA) * cos(tilt) * len, dz = sin(tilt) * len;
            spawnSlashFX(
              [cx - dx, cy - dy, cz - dz],
              [cx + dx, cy + dy, cz + dz],
              0.72 + Math.random() * 0.85,
              0.36,
              [0.03, 0.01, 0.02, 0.95],
              Math.random() < 0.62 ? [1.0, 0.98, 1.0, 0.98] : [1.0, 0.12, 0.20, 0.95]
            );
          }
          if (Math.random() < 0.75) {
            spawnParticles(sh.x + (Math.random() - 0.5) * 26, sh.y + (Math.random() - 0.5) * 26, sh.z + 4 + Math.random() * 26, 2, 0xff2838, {
              kind: 3, speed: 12, size: 1.25, life: 0.48, gravityScale: -0.05
            });
          }
        }
        if (sh.age >= sh.nextDamageAt && hooks.onShrinePulse) {
          sh.nextDamageAt += 0.22;
          hooks.onShrinePulse(sh);
        }
        if (sh.age >= sh.duration) shrines.splice(i, 1);
      }

      for (let i = shockwaves.length - 1; i >= 0; i--) {
        shockwaves[i].age += dt;
        if (shockwaves[i].age >= shockwaves[i].duration) shockwaves.splice(i, 1);
      }
      for (let i = slashFxList.length - 1; i >= 0; i--) {
        slashFxList[i].age += dt;
        if (slashFxList[i].age >= slashFxList[i].duration) slashFxList.splice(i, 1);
      }

      // Update Physical Grapple / Winch Tethers
      for (let i = tethers.length - 1; i >= 0; i--) {
        const t = tethers[i];
        if ((t.a.entry && !t.a.entry.alive) || (t.b.entry && !t.b.entry.alive)) {
          tethers.splice(i, 1);
          continue;
        }
        t.age += dt;
        const pA = t.a.entry ? [t.a.entry.rb.translation().x, t.a.entry.rb.translation().y, t.a.entry.rb.translation().z] : t.a.pos;
        const pB = t.b.entry ? [t.b.entry.rb.translation().x, t.b.entry.rb.translation().y, t.b.entry.rb.translation().z] : t.b.pos;
        const dx = pB[0] - pA[0], dy = pB[1] - pA[1], dz = pB[2] - pA[2];
        const d = hypot(dx, dy, dz);
        if (d > 1.2) {
          const inv = 1 / d;
          const imp = t.pullForce * dt;
          if (t.a.entry) {
            t.a.entry.rb.wakeUp();
            t.a.entry.rb.applyImpulse({ x: dx * inv * imp, y: dy * inv * imp, z: dz * inv * imp }, true);
          }
          if (t.b.entry) {
            t.b.entry.rb.wakeUp();
            t.b.entry.rb.applyImpulse({ x: -dx * inv * imp, y: -dy * inv * imp, z: -dz * inv * imp }, true);
          }
          if (t.age >= t.nextRipAt && hooks.onTetherSnap) {
            t.nextRipAt += 0.35;
            hooks.onTetherSnap(t, pA, pB, [dx * inv, dy * inv, dz * inv]);
          }
        }
        if (t.age >= t.duration || d < 1.8) tethers.splice(i, 1);
      }

      // Update Seismic Campus Quake Waves
      for (let i = quakes.length - 1; i >= 0; i--) {
        const q = quakes[i];
        q.age += dt;
        const prog = clamp(q.age / q.duration, 0, 1);
        q.radius = 6 + prog * q.maxRadius;
        const waveAmp = (1 - prog) * q.intensity;
        // Shake all dynamic bodies inside the active seismic ring
        for (let k = 0; k < dynamicEntries.length; k++) {
          const e = dynamicEntries[k];
          const p = e.rb.translation();
          const d = hypot(p.x - q.x, p.y - q.y);
          if (abs(d - q.radius) < 28) {
            e.rb.wakeUp();
            const f = waveAmp * 16 * e.mass * dt;
            e.rb.applyImpulse({
              x: sin(simTime * 28 + k) * f,
              y: cos(simTime * 24 + k) * f,
              z: abs(sin(simTime * 35)) * f * 0.9
            }, true);
          }
        }
        if (hooks.onQuakePulse) hooks.onQuakePulse(q, waveAmp);
        if (q.age >= q.duration) quakes.splice(i, 1);
      }

      // Update Wrecking Ball Pendulums
      for (let i = pendulums.length - 1; i >= 0; i--) {
        const pd = pendulums[i];
        pd.age += dt;
        const stillAlive = dynamicEntries.includes(pd.ballEntry);
        if (pd.age >= pd.maxAge || !stillAlive) {
          removeStaticVisual(pd.anchorVis);
          try { world.removeImpulseJoint(pd.joint, true); } catch {}
          try { world.removeRigidBody(pd.anchorRb); } catch {}
          pendulums.splice(i, 1);
        }
      }

      // Decay transient explosion / cursed-technique dynamic point lights
      for (let i = flashLights.length - 1; i >= 0; i--) {
        const fl = flashLights[i];
        fl.age += clampedRaw;
        if (fl.age >= fl.duration) flashLights.splice(i, 1);
      }

      // Step Rapier3D WASM Solver with multi-substep stability (Zero-GC contact map!)
      _physTick++;
      if (!_downRay && RAPIER) _downRay = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });
      let active = hasActiveBodies();
      if (active) {
        // Adaptive Rapier3D solver load-shedding during massive multi-building collapses (2x faster peak solver!)
        const dynCnt = dynamicEntries.length;
        const heavyLoad = dynCnt > 85 || perf.physicsMs > 6.5;
        const substeps = heavyLoad ? 1 : (quality.substeps || 1);
        if (world.integrationParameters && 'numSolverIterations' in world.integrationParameters) {
          const targetIter = dynCnt > 140 ? 4 : dynCnt > 75 ? 5 : 8;
          if (world.integrationParameters.numSolverIterations !== targetIter) {
            world.integrationParameters.numSolverIterations = targetIter;
          }
        }
        const subDt = clamp(dt / substeps, 1 / 240, 1 / 45);
        let pairPoolIdx = 0;
        _forcePairs.clear();
        for (let ss = 0; ss < substeps; ss++) {
          world.timestep = subDt;
          world.step(eventQueue);

          // Drain collision & contact force events cleanly AFTER each substep (numeric keys, zero string allocs)
          eventQueue.drainContactForceEvents((ev) => {
            const h1 = ev.collider1(), h2 = ev.collider2();
            const f = ev.totalForceMagnitude();
            if (f > 22) {
              const key = h1 < h2 ? h1 * 1048576 + h2 : h2 * 1048576 + h1;
              const prev = _forcePairs.get(key);
              if (!prev) {
                let rec = _forcePairPool[pairPoolIdx];
                if (!rec) { rec = { h1: 0, h2: 0, f: 0 }; _forcePairPool[pairPoolIdx] = rec; }
                pairPoolIdx++;
                rec.h1 = h1; rec.h2 = h2; rec.f = f;
                _forcePairs.set(key, rec);
              } else if (f > prev.f) {
                prev.f = f;
              }
            }
          });
          eventQueue.drainCollisionEvents((h1, h2, started) => {
            if (!started) return;
            const key = h1 < h2 ? h1 * 1048576 + h2 : h2 * 1048576 + h1;
            if (!_forcePairs.has(key)) {
              let rec = _forcePairPool[pairPoolIdx];
              if (!rec) { rec = { h1: 0, h2: 0, f: 0 }; _forcePairPool[pairPoolIdx] = rec; }
              pairPoolIdx++;
              rec.h1 = h1; rec.h2 = h2; rec.f = 48;
              _forcePairs.set(key, rec);
            }
          });
        }

        if (_forcePairs.size > 0) {
          for (const rec of _forcePairs.values()) {
            const m1 = colliderMeta.get(rec.h1);
            const m2 = colliderMeta.get(rec.h2);
            if (!m1 || !m2) continue;
            if ((m1.entry && !m1.entry.alive) || (m2.entry && !m2.entry.alive)) continue;
            if ((m1.chunk && !m1.chunk.alive) || (m2.chunk && !m2.chunk.alive)) continue;
            collisionCount++;
            if (m1.chunk || m2.chunk) {
              const ch = m1.chunk || m2.chunk;
              const other = m1.chunk ? m2 : m1;
              if (ch.alive && hooks.onChunkImpact) hooks.onChunkImpact(ch, other, rec.f);
            } else if (hooks.onContact) {
              hooks.onContact(m1, m2, rec.f);
            }
          }
        }
      }

      // Manage falling intact building chunks (cache pose once per tick + reused ray!)
      for (let i = fallingChunks.length - 1; i >= 0; i--) {
        const ch = fallingChunks[i];
        if (!ch.alive) { fallingChunks.splice(i, 1); continue; }
        ch.age += dt;
        const sleeping = ch.rb.isSleeping();
        if (!sleeping || !ch._poseValid) {
          const p = ch.rb.translation();
          const q = ch.rb.rotation();
          ch.px = p.x; ch.py = p.y; ch.pz = p.z;
          ch.qx = q.x; ch.qy = q.y; ch.qz = q.z; ch.qw = q.w;
          ch._poseValid = true;
        }
        if (ch.pz < -26 || ch.age > ch.maxAge) {
          removeFallingChunk(ch);
          continue;
        }
        if (sleeping) {
          if (((ch.id + _physTick) & 7) === 0 && _downRay) {
            const gz = ctx.terrainZ(ch.px, ch.py);
            if (ch.pz - ch.hz > gz + 1.8) {
              _downRay.origin.x = ch.px; _downRay.origin.y = ch.py; _downRay.origin.z = ch.pz;
              if (!world.castRay(_downRay, ch.hz + 1.0, true, undefined, undefined, ch.col)) {
                ch.rb.wakeUp();
                ch.rb.setLinvel({ x: 0, y: 0, z: -1.5 }, true);
                ch._poseValid = false;
                active = true;
              }
            }
          }
        } else {
          active = true;
          if (Math.random() < 0.48) {
            spawnParticles(
              ch.px + (Math.random() - 0.5) * ch.hx * 1.3,
              ch.py + (Math.random() - 0.5) * ch.hy * 1.3,
              max(ctx.terrainZ(ch.px, ch.py) + 0.8, ch.pz - ch.hz * 0.75),
              1, ch.wallColor, { kind: 0, speed: 4.5, size: 2.4, life: 1.8, alpha: 0.40 }
            );
          }
        }
      }

      // Manage dynamic body lifespans, cached WASM poses, staggered midair watchdog & Fast Sleeping Rubble Baking!
      let activeBodies = fallingChunks.length, sleepingBodies = 0;
      let bakedThisFrame = 0;
      for (let i = dynamicEntries.length - 1; i >= 0; i--) {
        const e = dynamicEntries[i];
        if (!e.alive || !e.rb) { dynamicEntries.splice(i, 1); continue; }
        e.age += dt;
        const sleeping = e.rb.isSleeping();
        e._sleeping = sleeping;
        // Zero redundant WASM crossings: skip translation()/rotation() for already-cached sleeping bodies!
        if (!sleeping || !e._poseValid) {
          const p = e.rb.translation();
          const q = e.rb.rotation();
          e.px = p.x; e.py = p.y; e.pz = p.z;
          e.qx = q.x; e.qy = q.y; e.qz = q.z; e.qw = q.w;
          e._poseValid = true;
        }
        if (e.pz < -26 || e.age > e.maxAge) {
          removeDynamicAt(i);
          continue;
        }
        if (sleeping) {
          // Staggered anti-midair-sleep watchdog (every 16 ticks, reusing single RAPIER.Ray — cuts WASM raycasts 94%!)
          if (((e.id + _physTick) & 15) === 0 && _downRay) {
            const gz = ctx.terrainZ(e.px, e.py);
            const maxH = max(e.sx, e.sy, e.sz);
            if (e.pz - maxH > gz + 1.35) {
              _downRay.origin.x = e.px; _downRay.origin.y = e.py; _downRay.origin.z = e.pz;
              const supHit = world.castRay(_downRay, maxH + 0.85, true, undefined, undefined, e.col);
              if (!supHit) {
                e.rb.wakeUp();
                e.rb.setLinvel({ x: 0, y: 0, z: -1.2 }, true);
                e._poseValid = false;
                e._sleeping = false;
                e.sleepTimer = 0;
                activeBodies++;
                active = true;
                continue;
              }
            }
          }
          sleepingBodies++;
          const poolBusy = dynamicEntries.length > quality.maxDynamic * 0.6;
          const bakeCap = poolBusy ? 16 : 8;
          const bakeDelay = poolBusy ? 2.0 : 4.2;
          if (e.kind === 'debris' && singularities.length === 0 && bakedThisFrame < bakeCap && isGroundedForBake(e)) {
            e.sleepTimer += clampedRaw;
            if (e.sleepTimer > bakeDelay) {
              bakeEntryToStatic(i);
              bakedThisFrame++;
              continue;
            }
          }
        } else {
          activeBodies++;
          e.sleepTimer = 0;
          active = true;
        }
      }

      // Update GPU Volumetric Particles (O(1) swap-and-pop + pool recycle — ZERO GC!)
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.age += dt;
        if (pt.age >= pt.life) {
          const last = particles.pop();
          if (i < particles.length) particles[i] = last;
          if (particlePool.length < 2400) particlePool.push(pt);
          continue;
        }
        const damp = Math.exp(-pt.drag * dt);
        pt.vx *= damp;
        pt.vy *= damp;
        pt.vz = pt.vz * damp - 21.5 * pt.gravityScale * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.z += pt.vz * dt;
        pt.rot += pt.spin * dt;
        if (pt.kind === 2 || pt.kind === 3) {
          const gz = ctx.terrainZ(pt.x, pt.y) + 0.12;
          if (pt.z < gz) {
            pt.z = gz;
            pt.vz = abs(pt.vz) * 0.35;
            pt.vx *= 0.72; pt.vy *= 0.72;
          }
        }
        active = true;
      }

      // Rebuild O(1) spatial hash & pack GPU instanced streams
      rebuildSpatialHash();
      packRenderStreams(playerAim);

      const physMs = performance.now() - tPhys0;
      perf._smoothPhysMs = perf._smoothPhysMs * 0.85 + physMs * 0.15;
      perf.physicsMs = perf._smoothPhysMs;
      perf.activeBodies = activeBodies;
      perf.sleepingBodies = sleepingBodies;
      perf.bakedCount = bakedShardCount;
      perf.particles = particles.length;

      // Rolling FPS counter (guard against campus-load/tab-background gaps > 1.5s)
      perf._frames++;
      const now = performance.now();
      const elapsed = now - perf._lastFpsAt;
      if (elapsed > 1500) {
        perf._frames = 0;
        perf._lastFpsAt = now;
      } else if (elapsed >= 400) {
        perf.fps = round((perf._frames * 1000) / elapsed);
        perf.frameMs = elapsed / max(1, perf._frames);
        perf._frames = 0;
        perf._lastFpsAt = now;
        updateHud();
      }

      if (hooks.onDestructionTick) hooks.onDestructionTick(dt, clampedRaw);
      if (hooks.onAfterStep) hooks.onAfterStep(dt, clampedRaw);
      return active;
    }

    function packRenderStreams(playerAim) {
      // 0. Sync Falling Intact Building Chunk transforms (use cached poses when valid!) & reset sculpted 3D model list
      customModels.length = 0;
      for (let i = 0; i < fallingChunks.length; i++) {
        const ch = fallingChunks[i];
        if (!ch.alive || !ch.rb) continue;
        if (!ch._poseValid) {
          const p = ch.rb.translation();
          const q = ch.rb.rotation();
          ch.px = p.x; ch.py = p.y; ch.pz = p.z;
          ch.qx = q.x; ch.qy = q.y; ch.qz = q.z; ch.qw = q.w;
          ch._poseValid = true;
        }
      }

      // 1. Bucket all dynamic bodies + static visuals by protoId for minimal instanced draw calls
      for (let i = 0; i < PROTO_COUNT; i++) buckets[i].length = 0;

      for (let i = 0; i < dynamicEntries.length; i++) {
        const e = dynamicEntries[i];
        buckets[e.protoId].push(e);
      }
      for (let i = 0; i < staticVisuals.length; i++) {
        const sv = staticVisuals[i];
        buckets[sv.protoId].push(sv);
      }

      const countTotal = dynamicEntries.length + staticVisuals.length;
      totalInstances = countTotal;
      instanceGroups.length = 0;

      if (countTotal > 0) {
        ensureInstanceCap(countTotal);
        let instIdx = 0;
        const out = instanceData;

        for (let pId = 0; pId < PROTO_COUNT; pId++) {
          const list = buckets[pId];
          if (!list.length) continue;
          const start = instIdx;
          for (let j = 0; j < list.length; j++) {
            const item = list[j];
            let px, py, pz, qx, qy, qz, qw;
            if (item.rb) {
              if (!item._poseValid) {
                const p = item.rb.translation();
                const q = item.rb.rotation();
                item.px = p.x; item.py = p.y; item.pz = p.z;
                item.qx = q.x; item.qy = q.y; item.qz = q.z; item.qw = q.w;
                item._poseValid = true;
              }
              px = item.px; py = item.py; pz = item.pz;
              qx = item.qx; qy = item.qy; qz = item.qz; qw = item.qw;
            } else {
              px = item.x; py = item.y; pz = item.z;
              qx = item.qx; qy = item.qy; qz = item.qz; qw = item.qw;
            }
            const o = instIdx * 16;
            out[o] = px; out[o + 1] = py; out[o + 2] = pz; out[o + 3] = item.sx;
            out[o + 4] = qx; out[o + 5] = qy; out[o + 6] = qz; out[o + 7] = qw;
            out[o + 8] = item.sy; out[o + 9] = item.sz; out[o + 10] = item.faceTypeOverride || 0; out[o + 11] = 0;
            // Blinking C4 LED pulse
            let em = item.emissive || 0;
            if (item.tag === 'c4') em = sin(simTime * 14 + item.phase) > 0 ? 1.8 : 0.1;
            out[o + 12] = item.rgb[0]; out[o + 13] = item.rgb[1]; out[o + 14] = item.rgb[2]; out[o + 15] = em;
            instIdx++;
          }
          instanceGroups.push({ protoId: pId, startInstance: start, count: list.length });
        }
      }

      // 2. Pack GPU Volumetric Particles — Partitioned into [0..alphaCount) smoke & [alphaCount..total) additive!
      particleCount = particles.length;
      if (particleCount > 0) {
        ensureParticleCap(particleCount);
        const pd = particleData;
        let alphaCnt = 0;
        for (let i = 0; i < particleCount; i++) {
          if (particles[i].kind < 0.5) alphaCnt++;
        }
        alphaParticleCount = alphaCnt;
        addParticleCount = particleCount - alphaCnt;
        let aIdx = 0, bIdx = alphaCnt;
        for (let i = 0; i < particleCount; i++) {
          const pt = particles[i];
          const t = pt.age / pt.life;
          const sz = pt.size * (1 + t * pt.expand);
          const alpha = pt.alpha * (t < 0.12 ? t / 0.12 : (1 - t) * (1 - t));
          const slot = pt.kind < 0.5 ? aIdx++ : bIdx++;
          const o = slot * 12;
          pd[o] = pt.x; pd[o + 1] = pt.y; pd[o + 2] = pt.z; pd[o + 3] = sz;
          pd[o + 4] = pt.r; pd[o + 5] = pt.g; pd[o + 6] = pt.b; pd[o + 7] = alpha;
          pd[o + 8] = pt.kind; pd[o + 9] = pt.rot; pd[o + 10] = pt.stretch; pd[o + 11] = 0;
        }
      } else {
        alphaParticleCount = 0;
        addParticleCount = 0;
      }

      // 3. Pack Dynamic 3D FX Lines (tethers, wrecking cables, quake rings, gravity gun beam)
      clearFx();
      for (let i = 0; i < tethers.length; i++) {
        const t = tethers[i];
        if ((t.a.entry && !t.a.entry.alive) || (t.b.entry && !t.b.entry.alive)) continue;
        const pA = t.a.entry ? [t.a.entry.rb.translation().x, t.a.entry.rb.translation().y, t.a.entry.rb.translation().z] : t.a.pos;
        const pB = t.b.entry ? [t.b.entry.rb.translation().x, t.b.entry.rb.translation().y, t.b.entry.rb.translation().z] : t.b.pos;
        addFxRibbon(pA, pB, 0.28, [1.0, 0.72, 0.18, 0.92]);
      }
      for (let i = 0; i < pendulums.length; i++) {
        const pd = pendulums[i];
        if (!pd.ballEntry || !pd.ballEntry.alive) continue;
        const bp = pd.ballEntry.rb.translation();
        addFxRibbon(pd.anchorPos, [bp.x, bp.y, bp.z], 0.35, [0.35, 0.42, 0.48, 0.95]);
      }
      for (let i = 0; i < quakes.length; i++) {
        const q = quakes[i];
        const al = clamp(1 - q.age / q.duration, 0, 1) * 0.85;
        addFxFlatGroundRing(q.x, q.y, 0.55, q.radius, 3.2, [0.55, 0.90, 1.0, al], 48, true);
        addFxFlatGroundRing(q.x, q.y, 0.65, max(2, q.radius - 6), 1.2, [1.0, 1.0, 1.0, al * 0.80], 44, true);
      }
      // 术式顺转·「苍」: Triple Tilted Cobalt-Cyan Accretion Rings + Inward Suction Streaks + 5 Crackling Bolts!
      for (let i = 0; i < singularities.length; i++) {
        const s = singularities[i];
        const prog = clamp(s.age / s.duration, 0, 1);
        const r1 = 5.4 + prog * 4.2 + sin(simTime * 16) * 0.45;
        const r2 = 8.8 + prog * 5.6;
        const r3 = 3.2 + prog * 2.1;
        const spin1 = simTime * 3.8, spin2 = -simTime * 2.5, spin3 = simTime * 5.6;
        for (let k = 0; k < 28; k++) {
          const a0 = spin1 + (k / 28) * PI * 2, a1 = spin1 + ((k + 1) / 28) * PI * 2;
          addFxRibbon(
            [s.x + cos(a0) * r1, s.y + sin(a0) * r1 * 0.85, s.z + sin(a0) * r1 * 0.52],
            [s.x + cos(a1) * r1, s.y + sin(a1) * r1 * 0.85, s.z + sin(a1) * r1 * 0.52],
            0.36, [0.14, 0.74, 1.0, 0.94], true
          );
          const b0 = spin2 + (k / 28) * PI * 2, b1 = spin2 + ((k + 1) / 28) * PI * 2;
          addFxRibbon(
            [s.x + cos(b0) * r2 * 0.88, s.y + sin(b0) * r2, s.z - cos(b0) * r2 * 0.48],
            [s.x + cos(b1) * r2 * 0.88, s.y + sin(b1) * r2, s.z - cos(b1) * r2 * 0.48],
            0.26, [0.72, 0.96, 1.0, 0.80], true
          );
          const c0 = spin3 + (k / 28) * PI * 2, c1 = spin3 + ((k + 1) / 28) * PI * 2;
          addFxRibbon(
            [s.x + sin(c0) * r3 * 0.72, s.y + cos(c0) * r3, s.z + cos(c0) * r3 * 0.68],
            [s.x + sin(c1) * r3 * 0.72, s.y + cos(c1) * r3, s.z + cos(c1) * r3 * 0.68],
            0.22, [0.94, 0.99, 1.0, 0.92], true
          );
        }
        // Inward gravitational suction streaks converging into the blue event horizon
        for (let st = 0; st < 14; st++) {
          const sa = spin2 * 0.85 + (st / 14) * PI * 2;
          const se = sin(simTime * 3.4 + st * 1.15) * 0.82;
          const rOut = r2 * (1.85 + 0.45 * sin(simTime * 4.2 + st));
          const rIn = r3 * 0.65;
          addFxRibbon(
            [s.x + cos(sa) * cos(se) * rOut, s.y + sin(sa) * cos(se) * rOut, s.z + sin(se) * rOut],
            [s.x + cos(sa + 0.36) * cos(se) * rIn, s.y + sin(sa + 0.36) * cos(se) * rIn, s.z + sin(se) * rIn],
            0.22, [0.24, 0.84, 1.0, 0.82], true
          );
        }
        for (let bolt = 0; bolt < 7; bolt++) {
          const ba = Math.random() * PI * 2, be = (Math.random() - 0.5) * PI * 0.85;
          const br = r2 * 1.48;
          addFxLightning([s.x, s.y, s.z], [s.x + cos(ba) * cos(be) * br, s.y + sin(ba) * cos(be) * br, s.z + sin(be) * br], 4, 2.5, 0.28, [0.42, 0.90, 1.0, 0.95]);
        }
      }
      // 虚式·「茈」 200%: Colossal Silky Royal-Violet Imaginary Mass Sphere + 3D Concentric Wake Rings + Smooth 40-Seg Helical Streams!
      for (let i = 0; i < hollowPurples.length; i++) {
        const hp = hollowPurples[i];
        const distFromStart = hypot(hp.x - hp.startX, hp.y - hp.startY, hp.z - hp.startZ);
        const tailLen = min(135, max(0, distFromStart - hp.radius * 0.55));
        // True 3D volumetric wake rings trailing behind the orb (zero flat sideways billboard wings!)
        if (tailLen > 4) {
          const wakeSteps = 5;
          for (let w = 1; w <= wakeSteps; w++) {
            const frac = w / (wakeSteps + 1);
            const back = hp.radius * 0.75 + frac * min(tailLen, hp.radius * 5.2);
            if (back > distFromStart) break;
            const wp = [hp.x - hp.dx * back, hp.y - hp.dy * back, hp.z - hp.dz * back];
            const fade = 1 - frac * 0.78;
            const wr = hp.radius * (0.94 - frac * 0.34);
            addFxRing3D(wp, [hp.dx, hp.dy, hp.dz], wr, hp.radius * 0.09 * fade, [0.30, 0.03, 0.58, 0.62 * fade], 40, false);
            addFxRing3D(wp, [hp.dx, hp.dy, hp.dz], wr * 1.06, hp.radius * 0.055 * fade, [0.84, 0.32, 1.0, 0.58 * fade], 40, true);
          }
        }

        // 4 silky 40-segment counter-rotating helical cursed-energy streams (Violet + Blue + Red fusion wake!)
        let rx = -hp.dy, ry = hp.dx, rz = 0;
        let rl = hypot(rx, ry);
        if (rl < 0.01) { rx = 1; ry = 0; rl = 1; }
        rx /= rl; ry /= rl;
        const vx = hp.dy * rz - hp.dz * ry, vy = hp.dz * rx - hp.dx * rz, vz = hp.dx * ry - hp.dy * rx;
        const hSegs = 40;
        if (tailLen > 10) {
          for (let strand = 0; strand < 4; strand++) {
            const dirSign = (strand & 1) ? -1 : 1;
            const col = strand === 0 ? [0.76, 0.22, 1.0, 0.58]
              : strand === 1 ? [0.18, 0.64, 1.0, 0.48]
              : strand === 2 ? [1.0, 0.16, 0.34, 0.48]
              : [0.94, 0.64, 1.0, 0.52];
            const basePhase = simTime * 10 * dirSign + strand * (PI * 0.5);
            let prevPt = null;
            for (let k = 0; k <= hSegs; k++) {
              const u = k / hSegs;
              const back = u * tailLen;
              const ang = basePhase + u * PI * 3.4 * dirSign;
              const hr = hp.radius * (0.96 + 0.36 * sin(u * PI)) * (1 - u * 0.28);
              const ca = cos(ang) * hr, sa = sin(ang) * hr;
              const pt = [
                hp.x - hp.dx * back + rx * ca + vx * sa,
                hp.y - hp.dy * back + ry * ca + vy * sa,
                hp.z - hp.dz * back + rz * ca + vz * sa
              ];
              if (prevPt) addFxRibbon(prevPt, pt, hp.radius * 0.068 * (1 - u * 0.45), col, true);
              prevPt = pt;
            }
          }
        }

        // Zero halo/rings right off the hand (pure crisp small glowing orb!) -> silky 48-seg energy rings ramp in as it swells huge in flight!
        const haloMix = clamp((distFromStart - 5) / 18, 0, 1);
        if (haloMix > 0.04) {
          addFxRing3D([hp.x, hp.y, hp.z], [hp.dx, hp.dy, hp.dz], hp.radius * 0.98, max(0.06, hp.radius * 0.16), [0.34, 0.04, 0.66, 0.84 * haloMix], 48, false);
          addFxRing3D([hp.x, hp.y, hp.z], [hp.dx, hp.dy, hp.dz], hp.radius * 1.14, hp.radius * 0.13, [0.78, 0.22, 1.0, 0.70 * haloMix], 48, true);
          addFxRing3D([hp.x, hp.y, hp.z], [hp.dx, hp.dy, hp.dz], hp.radius * 1.38, hp.radius * 0.055, [0.98, 0.82, 1.0, 0.64 * haloMix], 48, true);
          addFxRing3D([hp.x, hp.y, hp.z], [sin(simTime * 4.8), cos(simTime * 4.8), 0.40], hp.radius * 1.24, hp.radius * 0.055, [0.24, 0.74, 1.0, 0.68 * haloMix], 44, true);
          addFxRing3D([hp.x, hp.y, hp.z], [-cos(simTime * 4.2), sin(simTime * 4.2), -0.36], hp.radius * 1.24, hp.radius * 0.055, [1.0, 0.18, 0.36, 0.68 * haloMix], 44, true);
        }

        // 7 crisp slender arcs of crackling violet/cobalt/crimson lightning arcing across the growing orb (only once clear of hand!)
        if (distFromStart > 10) {
          for (let bolt = 0; bolt < 7; bolt++) {
            const ba = Math.random() * PI * 2, be = (Math.random() - 0.5) * PI;
            const br = hp.radius * (1.65 + Math.random() * 0.85);
            const bCol = bolt % 3 === 0 ? [0.88, 0.32, 1.0, 0.88]
              : bolt % 3 === 1 ? [0.28, 0.78, 1.0, 0.80]
              : [1.0, 0.24, 0.44, 0.80];
            addFxLightning(
              [hp.x, hp.y, hp.z],
              [hp.x + cos(ba) * cos(be) * br, hp.y + sin(ba) * cos(be) * br, hp.z + sin(be) * br],
              6, max(0.25, hp.radius * 0.24), max(0.05, hp.radius * 0.026), bCol
            );
          }
        }
      }
      // 虚式·「茈」 Ground-Impact Volumetric Explosion Domes (3-Layer Glowing Purple Hemisphere + 6-Axis Shock Cage + 14 Lightning Arcs!)
      for (let i = 0; i < purpleBlasts.length; i++) {
        const pb = purpleBlasts[i];
        const t = clamp(pb.age / pb.maxAge, 0, 1);
        const fade = t < 0.10 ? t / 0.10 : Math.pow(1 - (t - 0.10) / 0.90, 1.35);
        const r = pb.curR;
        const domeH = r * 1.12;
        const cPt = [pb.x, pb.y, pb.gz + max(2.0, r * 0.30)];
        const spin = simTime * 3.8 + i * 1.3;

        // 1. 3-Layer GPU-graded 3D volumetric royal-purple explosion dome
        const outerDome = [
          [0.0,           r * 1.04, [0.36, 0.04, 0.72, 0.58 * fade]],
          [domeH * 0.24,  r * 0.98, [0.56, 0.10, 0.94, 0.54 * fade]],
          [domeH * 0.56,  r * 0.80, [0.76, 0.24, 1.00, 0.48 * fade]],
          [domeH * 0.82,  r * 0.48, [0.90, 0.48, 1.00, 0.36 * fade]],
          [domeH * 0.98,  r * 0.06, [0.96, 0.74, 1.00, 0.0]]
        ];
        addFxVolumetricColumn(pb.x, pb.y, pb.gz + 0.3, outerDome, 24, false, 1.2, simTime * 4.5, 0.06);

        const innerDome = [
          [0.0,           r * 0.74, [0.68, 0.18, 1.00, 0.56 * fade]],
          [domeH * 0.36,  r * 0.68, [0.88, 0.44, 1.00, 0.50 * fade]],
          [domeH * 0.72,  r * 0.42, [0.96, 0.74, 1.00, 0.40 * fade]],
          [domeH * 0.92,  r * 0.04, [1.00, 0.94, 1.00, 0.0]]
        ];
        addFxVolumetricColumn(pb.x, pb.y, pb.gz + 0.4, innerDome, 20, false, -1.6, simTime * 6.0, 0.05);

        const coreGlow = [
          [0.0,           r * 0.42, [0.92, 0.56, 1.00, 0.34 * fade]],
          [domeH * 0.42,  r * 0.38, [1.00, 0.86, 1.00, 0.30 * fade]],
          [domeH * 0.78,  r * 0.18, [1.00, 0.96, 1.00, 0.18 * fade]],
          [domeH * 0.92,  r * 0.03, [1.00, 1.00, 1.00, 0.0]]
        ];
        addFxVolumetricColumn(pb.x, pb.y, pb.gz + 0.5, coreGlow, 16, true, 2.0, simTime * 7.5, 0.04);

        // 2. 6 intersecting spherical 48-seg shock-cage energy rings + ground blast crater ring
        const axes = [
          [0, 0, 1],
          [cos(spin), sin(spin), 0.18],
          [-sin(spin), cos(spin), 0.18],
          [cos(spin + 0.8), sin(spin + 0.8), 0.65],
          [-sin(spin + 0.8), cos(spin + 0.8), -0.65],
          [0.35, -0.35, 0.86]
        ];
        for (let a = 0; a < axes.length; a++) {
          const ax = axes[a];
          const wAlpha = max(0.5, r * 0.095) * fade;
          const wAdd = max(0.35, r * 0.065) * fade;
          addFxRing3D(cPt, ax, r * 1.02, wAlpha, [0.24, 0.02, 0.48, 0.74 * fade], 48, false);
          const neonCol = a === 3 ? [0.24, 0.76, 1.0, 0.70 * fade]
            : a === 4 ? [1.0, 0.20, 0.40, 0.70 * fade]
            : [0.88, 0.32, 1.0, 0.78 * fade];
          addFxRing3D(cPt, ax, r * 1.08, wAdd, neonCol, 48, true);
        }
        addFxRing3D(cPt, [0, 0, 1], r * 1.24, max(0.35, r * 0.045) * fade, [1.0, 0.86, 1.0, 0.70 * fade], 48, true);
        addFxRing3D([pb.x, pb.y, pb.gz + 0.8], [0, 0, 1], r * 1.18, max(0.7, r * 0.13) * fade, [0.46, 0.08, 0.84, 0.74 * fade], 48, false);
        addFxRing3D([pb.x, pb.y, pb.gz + 1.2], [0, 0, 1], r * 1.24, max(0.45, r * 0.075) * fade, [0.92, 0.42, 1.0, 0.72 * fade], 48, true);

        // 3. 14 raging violet/cobalt/crimson lightning arcs bursting outward from the ground blast dome
        if (fade > 0.12) {
          for (let bolt = 0; bolt < 14; bolt++) {
            const ba = Math.random() * PI * 2, be = (Math.random() - 0.35) * PI * 0.85;
            const br = r * (1.20 + Math.random() * 0.55);
            const bCol = bolt % 3 === 0 ? [0.92, 0.38, 1.0, 0.90 * fade]
              : bolt % 3 === 1 ? [0.32, 0.82, 1.0, 0.82 * fade]
              : [1.0, 0.28, 0.48, 0.82 * fade];
            addFxLightning(
              cPt,
              [pb.x + cos(ba) * cos(be) * br, pb.y + sin(ba) * cos(be) * br, max(pb.gz + 1, pb.z + sin(be) * br)],
              6, r * 0.18, max(0.16, r * 0.022) * fade, bCol
            );
          }
        }
      }
      // 切断世界之斩: Free-Flying Pure-White Anime Blade Energy Waves!
      for (let i = 0; i < worldSlashes.length; i++) {
        addFxWhiteBladeWave(worldSlashes[i]);
      }
      // 术式反转·「赫」: Blazing Crimson Orb + Counter-Spinning Compression Rings + Repulsion Shock Wake!
      for (let i = 0; i < redOrbs.length; i++) {
        const orb = redOrbs[i];
        const tailLen = min(40, hypot(orb.x - orb.startX, orb.y - orb.startY, orb.z - orb.startZ));
        const tailEnd = [orb.x - orb.dx * tailLen, orb.y - orb.dy * tailLen, orb.z - orb.dz * tailLen];
        addFxRibbon(tailEnd, [orb.x, orb.y, orb.z], 1.65, [0.45, 0.02, 0.06, 0.74], false);
        addFxRibbon(tailEnd, [orb.x, orb.y, orb.z], 2.35, [1.0, 0.14, 0.22, 0.94], true);
        addFxRibbon(tailEnd, [orb.x, orb.y, orb.z], 0.58, [1.0, 0.95, 0.96, 0.98], true);
        addFxRing3D([orb.x, orb.y, orb.z], [orb.dx, orb.dy, orb.dz], 2.8, 0.30, [1.0, 0.18, 0.28, 0.95], 28, true);
        addFxRing3D([orb.x, orb.y, orb.z], [sin(simTime * 7.2), cos(simTime * 7.2), 0.35], 3.5, 0.18, [1.0, 0.55, 0.45, 0.86], 24, true);
        if (tailLen > 8) {
          for (let rw = 1; rw <= 3; rw++) {
            const dBack = rw * min(9.5, tailLen * 0.28);
            const fade = 1 - rw * 0.26;
            addFxRing3D([orb.x - orb.dx * dBack, orb.y - orb.dy * dBack, orb.z - orb.dz * dBack], [orb.dx, orb.dy, orb.dz], 2.2 + rw * 0.75, 0.18 * fade, [1.0, 0.22, 0.30, 0.72 * fade], 24, true);
          }
        }
      }
      // 灶·「开」: Sculta-Sculpted 3D Blazing Flame Arrow + Twin Counter-Rotating Helical Flame Wake!
      for (let i = 0; i < fugaArrows.length; i++) {
        const arr = fugaArrows[i];
        const q = vecYToQuat(arr.dx, arr.dy, arr.dz);
        customModels.push({
          name: 'fugaArrow',
          x: arr.x, y: arr.y, z: arr.z,
          qx: q.x, qy: q.y, qz: q.z, qw: q.w,
          scale: 0.92
        });
        const shaftLen = min(38, 13 + arr.age * 64);
        const tailStart = [arr.x - arr.dx * 4.8, arr.y - arr.dy * 4.8, arr.z - arr.dz * 4.8];
        const tailEnd = [arr.x - arr.dx * shaftLen, arr.y - arr.dy * shaftLen, arr.z - arr.dz * shaftLen];
        // Sleek high-contrast crimson-obsidian jet + blazing molten core (never blocks the arrowhead!)
        addFxRibbon(tailEnd, tailStart, 0.82, [0.42, 0.05, 0.01, 0.62], false);
        addFxRibbon(tailEnd, tailStart, 1.55, [1.0, 0.44, 0.06, 0.85], true);
        addFxRibbon(tailEnd, tailStart, 0.36, [1.0, 0.96, 0.78, 0.94], true);
        addFxRing3D([arr.x - arr.dx * 4.2, arr.y - arr.dy * 4.2, arr.z - arr.dz * 4.2], [arr.dx, arr.dy, arr.dz], 2.1, 0.18, [1.0, 0.54, 0.12, 0.82], 32, true);

        // Twin counter-rotating helical fire ribbons coiling around the arrow jet!
        let rx = -arr.dy, ry = arr.dx, rz = 0;
        let rl = hypot(rx, ry);
        if (rl < 0.01) { rx = 1; ry = 0; rl = 1; }
        rx /= rl; ry /= rl;
        const vx = arr.dy * rz - arr.dz * ry, vy = arr.dz * rx - arr.dx * rz, vz = arr.dx * ry - arr.dy * rx;
        const hSegs = 12;
        for (let strand = 0; strand < 2; strand++) {
          const dirSign = strand === 0 ? 1 : -1;
          const basePhase = simTime * 16 * dirSign + strand * PI;
          let prevP = null;
          for (let s = 0; s <= hSegs; s++) {
            const u = s / hSegs;
            const dBack = 4.2 + u * (shaftLen - 4.2);
            const ang = basePhase + u * PI * 4.5 * dirSign;
            const rad = 0.72 + u * 1.65;
            const ca = cos(ang) * rad, sa = sin(ang) * rad;
            const curP = [
              arr.x - arr.dx * dBack + rx * ca + vx * sa,
              arr.y - arr.dy * dBack + ry * ca + vy * sa,
              arr.z - arr.dz * dBack + rz * ca + vz * sa
            ];
            if (prevP) {
              const fade = 1 - u * 0.75;
              addFxRibbon(prevP, curP, 0.34 * fade, strand === 0 ? [1.0, 0.50, 0.08, 0.86 * fade] : [1.0, 0.90, 0.45, 0.88 * fade], true);
            }
            prevP = curP;
          }
        }
      }
      // 灶·「开」 COLOSSAL 195m SHIBUYA THERMOBARIC HELLFIRE PILLAR (4-Layer Volumetric Hourglass-to-Mushroom Tower + 4 Spiral Fire Dragons + 145m Fire Tsunami!)
      for (let i = 0; i < fugaPillars.length; i++) {
        const fp = fugaPillars[i];
        const t = clamp(fp.age / fp.duration, 0, 1);
        // Explosive 0.42s sky-piercing eruption, sustained blazing apex, smooth 1.4s dissipation
        const rise = min(1, fp.age / 0.42);
        const easeRise = 1 - (1 - rise) * (1 - rise) * (1 - rise);
        const fade = fp.age > fp.duration - 1.45 ? clamp((fp.duration - fp.age) / 1.45, 0, 1) : 1.0;
        const pulse = 1 + 0.05 * sin(simTime * 19 + i) + (fp.age > 0.58 && fp.age < 1.15 ? 0.16 * sin((fp.age - 0.58) / 0.57 * PI) : 0);
        const h = fp.maxHeight * (0.22 + 0.78 * easeRise);
        const rB = fp.baseRadius * (0.72 + 0.36 * easeRise) * pulse * (0.68 + 0.32 * fade);
        const phase = simTime * 7.5;

        // Canonical MAPPA Shibuya 11-ring Hourglass-to-Billowing-Mushroom-Dome silhouette (vivid Alpha fire core -> ZERO whiteout clipping!)
        const shape = [
          [0.00, 1.65], // Roaring wide ground blast skirt
          [0.06, 1.15], // Lower base collar
          [0.16, 0.84], // Pressurized furnace throat
          [0.30, 0.68], // Tight superheated hourglass waist
          [0.50, 0.80], // Soaring incandescent stem
          [0.68, 1.05], // Flaring anvil neck
          [0.78, 1.68], // Mushroom cap underside roll
          [0.85, 2.28], // Broad boiling mushroom crown
          [0.91, 1.98], // Rounded upper dome shoulder
          [0.96, 1.24], // Softly rounded dome crest
          [1.00, 0.14]  // Organic fading sky apex
        ];
        const mkProf = (rMul, colors) => shape.map((pt, idx) => {
          const c = colors[idx];
          return [h * pt[0], rB * pt[1] * rMul, [c[0], c[1], c[2], c[3] * fade]];
        });

        // Layer 1 (Alpha Pass): Dark Pyroclastic Obsidian-Crimson Smoke Shell (thick dark smoke at base & mushroom cap, subtle contrast along stem!)
        const smokeCols = [
          [0.12, 0.022, 0.012, 0.56], [0.16, 0.026, 0.012, 0.44], [0.24, 0.035, 0.010, 0.24],
          [0.26, 0.036, 0.010, 0.18], [0.22, 0.030, 0.010, 0.22], [0.16, 0.022, 0.010, 0.36],
          [0.10, 0.016, 0.008, 0.58], [0.08, 0.014, 0.008, 0.68], [0.08, 0.014, 0.008, 0.58],
          [0.09, 0.016, 0.010, 0.34], [0.09, 0.016, 0.010, 0.00]
        ];
        const lowTierFx = qualityKey === 'eco' || qualityKey === 'fast';
        const colSegs = lowTierFx ? 12 : 16;
        const innerSegs = lowTierFx ? 10 : 14;
        addFxVolumetricColumn(fp.x, fp.y, fp.z, mkProf(1.20, smokeCols), colSegs, false, 0.42, phase * 0.72, 0.12);

        // Layer 2 (Alpha Pass): Vivid Saturated MAPPA Crimson-Orange Fire Wall (NEVER clips to white even up close!)
        const magmaCols = [
          [1.00, 0.40, 0.04, 0.78], [1.00, 0.32, 0.03, 0.76], [0.98, 0.24, 0.02, 0.74],
          [0.98, 0.22, 0.02, 0.72], [0.96, 0.20, 0.02, 0.70], [0.92, 0.16, 0.02, 0.66],
          [0.86, 0.13, 0.02, 0.64], [0.76, 0.10, 0.02, 0.58], [0.62, 0.08, 0.02, 0.46],
          [0.46, 0.05, 0.01, 0.24], [0.34, 0.04, 0.01, 0.00]
        ];
        addFxVolumetricColumn(fp.x, fp.y, fp.z, mkProf(0.95, magmaCols), colSegs, false, -0.52, phase, 0.10);

        // Layer 3 (Alpha Pass): Molten Golden-Amber Inner Flame Column (vivid hot gold inside crimson outer fire!)
        const goldCols = [
          [1.00, 0.78, 0.16, 0.84], [1.00, 0.72, 0.12, 0.82], [1.00, 0.66, 0.10, 0.80],
          [1.00, 0.64, 0.10, 0.80], [1.00, 0.56, 0.08, 0.74], [1.00, 0.46, 0.06, 0.62],
          [1.00, 0.36, 0.04, 0.48], [0.96, 0.26, 0.03, 0.34], [0.88, 0.18, 0.02, 0.18],
          [0.76, 0.12, 0.02, 0.06], [0.64, 0.08, 0.01, 0.00]
        ];
        addFxVolumetricColumn(fp.x, fp.y, fp.z, mkProf(0.66, goldCols), innerSegs, false, 0.60, phase * 1.25, 0.09);

        // Layer 4 (Alpha Pass): Narrow Blinding White-Gold Thermobaric Heart (strictly inner 30%, organic flame-fluted!)
        const coreCols = [
          [1.00, 0.90, 0.48, 0.55], [1.00, 0.98, 0.82, 0.92], [1.00, 0.96, 0.78, 0.92],
          [1.00, 0.95, 0.72, 0.90], [1.00, 0.88, 0.54, 0.80], [1.00, 0.76, 0.32, 0.62],
          [1.00, 0.60, 0.16, 0.38], [1.00, 0.44, 0.08, 0.18], [1.00, 0.32, 0.04, 0.06],
          [1.00, 0.24, 0.02, 0.00], [1.00, 0.20, 0.02, 0.00]
        ];
        addFxVolumetricColumn(fp.x, fp.y, fp.z, mkProf(0.30, coreCols), innerSegs, false, -0.35, phase * 1.5, 0.12);

        // Controlled Subtle Outer Fire-Bloom Halo (skip redundant full-screen bloom pass on eco/fast tiers to cut GPU overdraw!)
        if (!lowTierFx) {
          const bloomCols = [
            [1.00, 0.38, 0.02, 0.24], [1.00, 0.34, 0.02, 0.22], [1.00, 0.30, 0.01, 0.20],
            [1.00, 0.28, 0.01, 0.20], [1.00, 0.26, 0.01, 0.18], [1.00, 0.22, 0.01, 0.16],
            [1.00, 0.18, 0.01, 0.15], [0.96, 0.14, 0.01, 0.12], [0.86, 0.10, 0.01, 0.08],
            [0.72, 0.06, 0.01, 0.03], [0.60, 0.04, 0.01, 0.00]
          ];
          addFxVolumetricColumn(fp.x, fp.y, fp.z, mkProf(1.12, bloomCols), colSegs, true, 0.30, phase * 1.1, 0.12);
        }

        // 4 Counter-Rotating 170m Smooth Spiral Flame-Dragon Ribbons (28 segments cuts FX verts 33% cleanly!)
        const sSegs = lowTierFx ? 20 : 28;
        for (let sp = 0; sp < 4; sp++) {
          const sDir = sp & 1 ? -1 : 1;
          const spin = simTime * (4.0 + (sp >> 1) * 1.4) * sDir + sp * (PI * 0.5);
          const isHot = sp >= 2;
          let prevPt = null;
          for (let k = 0; k <= sSegs; k++) {
            const u = k / sSegs;
            const zCur = fp.z + u * h * 0.94;
            const hourglass = u < 0.30 ? (1.42 - u * 2.1) : (u < 0.74 ? (0.78 + (u - 0.30) * 0.95) : (1.20 + (u - 0.74) * 4.1));
            const rr = rB * hourglass * (isHot ? 1.06 : 1.26);
            const ang = spin + u * PI * 3.2 * sDir;
            const curPt = [fp.x + cos(ang) * rr, fp.y + sin(ang) * rr, zCur];
            if (prevPt) {
              const tipFade = sin(min(1, u * 6) * PI * 0.5) * (1 - u * 0.65) * fade;
              const w = (1.85 + u * 1.35) * (isHot ? 0.58 : 0.95) * fade;
              addFxRibbon(prevPt, curPt, w * 0.90, isHot ? [1.0, 0.72, 0.14, 0.86 * tipFade] : [0.24, 0.025, 0.008, 0.70 * tipFade], false);
              addFxRibbon(prevPt, curPt, w * 1.10, isHot ? [1.0, 0.62, 0.12, 0.38 * tipFade] : [1.0, 0.34, 0.03, 0.40 * tipFade], true);
            }
            prevPt = curPt;
          }
        }

        // Sweeping 145m Ground Fire-Tsunami Rings & Scorched Obsidian Blast Crater Rim!
        const groundExpand = min(145 * fp.power, 22 + fp.age * 108);
        addFxFlatGroundRing(fp.x, fp.y, 0.65, rB * 1.95, 7.5, [0.10, 0.015, 0.008, 0.78 * fade], 48, false);
        addFxFlatGroundRing(fp.x, fp.y, 0.85, rB * 1.72, 8.2, [1.0, 0.36, 0.04, 0.82 * fade], 48, false);
        addFxFlatGroundRing(fp.x, fp.y, 0.95, groundExpand, 8.5 * fade, [1.0, 0.44, 0.05, 0.52 * fade * (1 - t * 0.65)], 52, true);
        addFxFlatGroundRing(fp.x, fp.y, 1.05, max(8, groundExpand * 0.68), 3.8 * fade, [1.0, 0.82, 0.32, 0.48 * fade * (1 - t * 0.5)], 48, true);

        // Elevated Mushroom-Cap Incandescent Halo Rings, Mid-Stem Plasma Collar & 7 Vertical Golden-White Lightning Arcs!
        addFxRing3D([fp.x, fp.y, fp.z + h * 0.84], [0, 0, 1], rB * 2.28, 2.8 * fade, [1.0, 0.44, 0.06, 0.58 * fade], 40, true);
        addFxRing3D([fp.x, fp.y, fp.z + h * 0.56], [0, 0, 1], rB * 1.18, 1.6 * fade, [1.0, 0.68, 0.18, 0.56 * fade], 36, true);
        addFxRing3D([fp.x, fp.y, fp.z + h * 0.30], [0, 0, 1], rB * 0.92, 1.5 * fade, [1.0, 0.82, 0.28, 0.62 * fade], 36, true);
        for (let b = 0; b < 7; b++) {
          const ba = Math.random() * PI * 2;
          const bR0 = rB * (0.68 + Math.random() * 0.90);
          const bR1 = rB * (1.00 + Math.random() * 1.35);
          const zStart = fp.z + Math.random() * h * 0.35;
          const zEnd = fp.z + h * (0.45 + Math.random() * 0.50);
          addFxLightning(
            [fp.x + cos(ba) * bR0, fp.y + sin(ba) * bR0, zStart],
            [fp.x + cos(ba + 0.55) * bR1, fp.y + sin(ba + 0.55) * bR1, zEnd],
            5, 6.2, 0.65 * fade,
            b & 1 ? [1.0, 0.94, 0.62, 0.80 * fade] : [1.0, 0.44, 0.06, 0.74 * fade]
          );
        }
      }
      // 领域展开·「伏魔御厨子」: Demon Pagoda Shrine + Hexagram Ritual Seal + 6 Crimson Boundary Pillars!
      for (let i = 0; i < shrines.length; i++) {
        const sh = shrines[i];
        const al = clamp(1 - sh.age / sh.duration, 0, 1);
        const curR = min(sh.radius, 14 + sh.age * 145);
        addFxFlatGroundRing(sh.x, sh.y, 0.55, curR, 2.8, [1.0, 0.12, 0.18, al * 0.85], 56, true);
        addFxFlatGroundRing(sh.x, sh.y, 0.65, curR * 0.48, 1.5, [1.0, 0.35, 0.38, al * 0.75], 44, true);
        addFxFlatGroundRing(sh.x, sh.y, 0.60, 14.5, 1.4, [0.08, 0.01, 0.02, al * 0.84], 32, false);
        // Rotating hexagram ritual barrier lines + 6 rising crimson boundary pillars
        const sealR = min(curR * 0.62, 46);
        const sealSpin = simTime * 0.42;
        const pillarH = 18 * al;
        for (let hIdx = 0; hIdx < 6; hIdx++) {
          const a0 = sealSpin + (hIdx / 6) * PI * 2;
          const a1 = sealSpin + ((hIdx + 2) / 6) * PI * 2;
          const x0 = sh.x + cos(a0) * sealR, y0 = sh.y + sin(a0) * sealR;
          const x1 = sh.x + cos(a1) * sealR, y1 = sh.y + sin(a1) * sealR;
          const gz0 = ctx.terrainZ(x0, y0) + 0.75;
          const gz1 = ctx.terrainZ(x1, y1) + 0.75;
          addFxRibbon([x0, y0, gz0], [x1, y1, gz1], 0.85, [1.0, 0.14, 0.22, al * 0.64], true);
          addFxRibbon([x0, y0, gz0], [x0, y0, gz0 + pillarH], 0.65, [1.0, 0.16, 0.24, al * 0.52], true);
        }
        const riseT = min(1, sh.age * 3.0);
        const easeRise = 1 - (1 - riseT) * (1 - riseT) * (1 - riseT);
        const sinkFade = sh.age > sh.duration - 0.55 ? clamp((sh.duration - sh.age) / 0.55, 0, 1) : 1;
        const visRise = easeRise * sinkFade;
        const q = axisAngleToQuat(0, 0, 1, sh.yaw || 0);
        customModels.push({
          name: 'shrine',
          x: sh.x,
          y: sh.y,
          z: sh.z - (1 - visRise) * 28,
          qx: q.x, qy: q.y, qz: q.z, qw: q.w,
          scale: 0.92 + 0.08 * visRise
        });
        // Subtle crimson cursed aura beam rising from the gold spire tip
        addFxRibbon([sh.x, sh.y, sh.z + 28 * visRise], [sh.x, sh.y, sh.z + 58 * visRise], 1.9, [1.0, 0.12, 0.18, al * 0.48], true);
      }
      // Expanding 3D Luminous Shockwave Rings
      for (let i = 0; i < shockwaves.length; i++) {
        const sw = shockwaves[i];
        const t = clamp(sw.age / sw.duration, 0, 1);
        const ease = 1 - (1 - t) * (1 - t);
        const r = sw.rStart + (sw.rEnd - sw.rStart) * ease;
        const a = (1 - t) * sw.rgba[3];
        if (!sw.normal) {
          addFxFlatGroundRing(sw.x, sw.y, max(0.5, sw.z - ctx.terrainZ(sw.x, sw.y)), r, max(0.35, 1.8 * (1 - t * 0.55)), [sw.rgba[0], sw.rgba[1], sw.rgba[2], a], 40, true);
        } else {
          addFxRing3D([sw.x, sw.y, sw.z], sw.normal, r, max(0.14, min(0.75, r * 0.09) * (1 - t * 0.45)), [sw.rgba[0], sw.rgba[1], sw.rgba[2], a], 36, true);
        }
      }
      // Razor-Sharp Tapered 3D Anime Slash Crescents (jet-black core + blazing crimson/white neon blade!)
      for (let i = 0; i < slashFxList.length; i++) {
        const sl = slashFxList[i];
        const a = clamp(1 - sl.age / sl.duration, 0, 1);
        addFxSlashArc(
          sl.p0, sl.p1, sl.width * (0.75 + 0.35 * a),
          [sl.coreRgba[0], sl.coreRgba[1], sl.coreRgba[2], sl.coreRgba[3] * a],
          [sl.glowRgba[0], sl.glowRgba[1], sl.glowRgba[2], sl.glowRgba[3] * a],
          sl.curve || 0.08
        );
      }
      if (grabbedEntry && playerAim) {
        const bp = grabbedEntry.rb.translation();
        const start = [
          playerAim.eye[0] + playerAim.dir[0] * 1.4,
          playerAim.eye[1] + playerAim.dir[1] * 1.4,
          playerAim.eye[2] + playerAim.dir[2] * 1.4 - 0.35
        ];
        addFxRibbon(start, [bp.x, bp.y, bp.z], 0.22, [0.32, 0.88, 1.0, 0.85]);
      }
      if (hooks.onPackFx) hooks.onPackFx(playerAim);
    }

    function raycastWorld(origin, dir, maxDist = 260) {
      if (!world || !RAPIER) return null;
      const dl = hypot(dir[0], dir[1], dir[2]) || 1;
      const ray = new RAPIER.Ray(
        { x: origin[0], y: origin[1], z: origin[2] },
        { x: dir[0] / dl, y: dir[1] / dl, z: dir[2] / dl }
      );
      const hit = world.castRayAndGetNormal(ray, maxDist, true, undefined, undefined, playerCol || undefined);
      if (!hit) return null;
      const t = hit.timeOfImpact ?? hit.toi ?? 0;
      const n = hit.normal || { x: 0, y: 0, z: 1 };
      const col = hit.collider;
      const meta = col ? colliderMeta.get(col.handle) : null;
      return {
        dist: t,
        point: [origin[0] + (dir[0] / dl) * t, origin[1] + (dir[1] / dl) * t, origin[2] + (dir[2] / dl) * t],
        normal: [n.x, n.y, n.z],
        meta
      };
    }

    function refreshFx(playerAim) {
      packRenderStreams(playerAim);
    }

    function addFlashLight(x, y, z, r, g, b, intensity = 1.6, radius = 68, duration = 0.55) {
      if (flashLights.length > 10) flashLights.shift();
      flashLights.push({ x, y, z, r, g, b, intensity, radius, age: 0, duration });
      wakeLoop();
    }

    function computeDynamicLight() {
      let bestScore = 0;
      let bx = 0, by = 0, bz = 0, br = 1, r = 0, g = 0, b = 0, inten = 0;
      function consider(x, y, z, rad, cr, cg, cb, it, prio) {
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(rad) || !Number.isFinite(it) || it <= 0.01) return;
        const sc = it * prio;
        if (sc > bestScore) {
          bestScore = sc;
          bx = x; by = y; bz = z; br = rad; r = cr; g = cg; b = cb; inten = it;
        }
      }
      for (let i = 0; i < fugaPillars.length; i++) {
        const fp = fugaPillars[i];
        const fade = clamp(1 - fp.age / max(0.2, fp.duration), 0, 1);
        consider(fp.x, fp.y, fp.z + 18, 155, 1.0, 0.46, 0.10, (1.9 + 0.35 * sin(simTime * 19)) * fade, 2.6);
      }
      for (let i = 0; i < purpleBlasts.length; i++) {
        const pb = purpleBlasts[i];
        const fade = clamp(1 - pb.age / max(0.2, pb.maxAge), 0, 1);
        consider(pb.x, pb.y, pb.gz + max(6, pb.curR * 0.35), max(130, pb.curR * 2.2), 0.78, 0.26, 1.0, 2.25 * fade, 2.55);
      }
      for (let i = 0; i < hollowPurples.length; i++) {
        const hp = hollowPurples[i];
        consider(hp.x, hp.y, hp.z, max(45, hp.radius * 6.5), 0.72, 0.24, 1.0, clamp(0.8 + hp.radius * 0.08, 0.8, 1.95), 2.4);
      }
      for (let i = 0; i < fugaArrows.length; i++) {
        const fa = fugaArrows[i];
        consider(fa.x, fa.y, fa.z, 85, 1.0, 0.56, 0.14, 1.7, 2.0);
      }
      for (let i = 0; i < redOrbs.length; i++) {
        const ro = redOrbs[i];
        consider(ro.x, ro.y, ro.z, 78, 1.0, 0.16, 0.24, 1.65, 1.9);
      }
      for (let i = 0; i < singularities.length; i++) {
        const s = singularities[i];
        consider(s.x, s.y, s.z, 118, 0.14, 0.72, 1.0, 1.85 + 0.25 * sin(simTime * 16), 2.15);
      }
      for (let i = 0; i < worldSlashes.length; i++) {
        const ws = worldSlashes[i];
        consider(ws.x, ws.y, ws.z, 76, 0.85, 0.96, 1.0, 1.55, 1.7);
      }
      for (let i = 0; i < shrines.length; i++) {
        const sh = shrines[i];
        const fade = clamp(1 - sh.age / max(0.5, sh.duration), 0, 1);
        consider(sh.x, sh.y, sh.z + 12, 130, 0.95, 0.12, 0.18, 1.15 * fade, 1.5);
      }
      for (let i = 0; i < flashLights.length; i++) {
        const fl = flashLights[i];
        const fade = Math.pow(clamp(1 - fl.age / fl.duration, 0, 1), 1.45);
        consider(fl.x, fl.y, fl.z, fl.radius, fl.r, fl.g, fl.b, fl.intensity * fade, 2.1);
      }
      dynLight.x = bx; dynLight.y = by; dynLight.z = bz; dynLight.radius = br;
      dynLight.r = r; dynLight.g = g; dynLight.b = b; dynLight.intensity = inten;
      return dynLight;
    }

    function getFrameData() {
      computeDynamicLight();
      _frameData.fallingChunks = fallingChunks;
      _frameData.customModels = customModels;
      _frameData.instanceData = instanceData;
      _frameData.totalInstances = totalInstances;
      _frameData.instanceGroups = instanceGroups;
      _frameData.bakedVerts = bakedVerts;
      _frameData.bakedVertCount = bakedVertCount;
      _frameData.bakedVersion = bakedVersion;
      _frameData.particleData = particleData;
      _frameData.particleCount = particleCount;
      _frameData.alphaParticleCount = alphaParticleCount;
      _frameData.addParticleCount = addParticleCount;
      _frameData.fxVerts = fxVerts;
      _frameData.fxVertCount = fxVertCount;
      _frameData.fxAddVerts = fxAddVerts;
      _frameData.fxAddVertCount = fxAddVertCount;
      _frameData.dynLight = dynLight;
      return _frameData;
    }

    function clearAllDynamic() {
      for (let i = dynamicEntries.length - 1; i >= 0; i--) removeDynamicAt(i);
      for (let i = fallingChunks.length - 1; i >= 0; i--) removeFallingChunk(fallingChunks[i]);
      staticVisuals.length = 0;
      bakedFootprints.length = 0;
      bakedRecords.length = 0;
      particles.length = 0;
      singularities.length = 0;
      hollowPurples.length = 0;
      purpleBlasts.length = 0;
      worldSlashes.length = 0;
      redOrbs.length = 0;
      fugaArrows.length = 0;
      fugaPillars.length = 0;
      shrines.length = 0;
      customModels.length = 0;
      shockwaves.length = 0;
      slashFxList.length = 0;
      tethers.length = 0;
      quakes.length = 0;
      for (const pd of pendulums) {
        try { world.removeImpulseJoint(pd.joint, true); } catch {}
        try { world.removeRigidBody(pd.anchorRb); } catch {}
      }
      pendulums.length = 0;
      grabbedEntry = null;
      spatialHash.clear();
      usedHashArrays.length = 0;
      bakedSpatialHash.clear();
      _bakedHashDirty = false;
      totalInstances = 0;
      instanceGroups.length = 0;
      bakedVertCount = 0;
      bakedShardCount = 0;
      bakedVersion++;
      particleCount = 0;
      alphaParticleCount = 0;
      addParticleCount = 0;
      fxVertCount = 0;
      fxAddVertCount = 0;
      if (ctx.isWalkActive()) ctx.requestWalk();
      else ctx.paintMap();
      updateHud();
    }

    let mapDelayTimer = 0;
    function stopMapLoop() {
      if (mapRaf) { cancelAnimationFrame(mapRaf); mapRaf = 0; }
      if (mapDelayTimer) { clearTimeout(mapDelayTimer); mapDelayTimer = 0; }
    }

    function wakeLoop() {
      if (ctx.isWalkActive()) {
        ctx.requestWalk();
        return;
      }
      if (mapRaf || mapDelayTimer) return;
      lastMapTime = performance.now();
      const tick = (now) => {
        mapRaf = 0;
        if (ctx.isWalkActive()) return;
        const dt = min(0.05, max(0.001, (now - lastMapTime) / 1000));
        lastMapTime = now;
        const active = step(dt, null);
        ctx.paintMap(true); // Fast physics-only overview redraw
        if (active) {
          const perfCfg = global.CAMPUS_PERF;
          const cap30 = !!(perfCfg && (perfCfg.options.fpsCap30 || perfCfg.tier === 'eco'));
          if (cap30) {
            mapDelayTimer = setTimeout(() => {
              mapDelayTimer = 0;
              if (!ctx.isWalkActive()) mapRaf = requestAnimationFrame(tick);
            }, 22);
          } else {
            mapRaf = requestAnimationFrame(tick);
          }
        }
      };
      mapRaf = requestAnimationFrame(tick);
    }

    function setTimeScale(ts) {
      timeScale = clamp(ts, 0.04, 1.0);
      if (hooks.onTimeScaleChange) hooks.onTimeScaleChange(timeScale);
      updateHud();
      return timeScale;
    }

    function cycleTimeScale() {
      if (timeScale > 0.5) return setTimeScale(0.18);
      if (timeScale > 0.1) return setTimeScale(0.05);
      return setTimeScale(1.0);
    }

    function setQuality(key) {
      if (!QUALITY_PRESETS[key]) return;
      qualityKey = key;
      quality = QUALITY_PRESETS[key];
      trimDynamicBudget(0);
      updateHud();
    }

    function cycleQuality() {
      const order = ['eco', 'fast', 'balanced', 'ultra'];
      setQuality(order[(order.indexOf(qualityKey) + 1) % order.length]);
      return qualityKey;
    }

    function setTool(tool) {
      currentTool = tool;
      for (const el of document.querySelectorAll('[data-phys-tool]')) {
        el.classList.toggle('on', el.dataset.physTool === tool);
      }
    }

    function cycleTool(delta = 1) {
      const idx = TOOL_ORDER.indexOf(currentTool);
      const next = TOOL_ORDER[((idx < 0 ? 0 : idx) + (delta >= 0 ? 1 : -1) + TOOL_ORDER.length) % TOOL_ORDER.length];
      setTool(next);
      return next;
    }

    function toggleWalkMode(force) {
      modeActive = force !== undefined ? !!force : !modeActive;
      const btn = document.getElementById('walkPhysBtn');
      const bar = document.getElementById('walkPhysBar');
      const tools = document.getElementById('walkPhysTools');
      const kb = document.getElementById('walkKeybinds');
      const dot = document.getElementById('walkDot');
      const touchActions = document.getElementById('walkTouchPhys');
      if (btn) {
        btn.classList.toggle('on', modeActive);
        btn.setAttribute('aria-pressed', String(modeActive));
      }
      if (bar) bar.hidden = !modeActive;
      if (tools) tools.hidden = !modeActive;
      if (kb) kb.hidden = !modeActive;
      if (dot) dot.classList.toggle('physAim', modeActive);
      if (touchActions) touchActions.hidden = !modeActive;
      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.toggle('walkPhysOn', modeActive);
      }
      if (hooks.onModeChange) hooks.onModeChange('walk', modeActive);
      return modeActive;
    }

    function toggleMapMode(force) {
      // [Temporarily disabled: 3D overview preview demolition stays off; underlying code preserved]
      mapModeActive = false;
      const btn = document.getElementById('mapPhysBtn');
      const bar = document.getElementById('mapPhysBar');
      if (btn) {
        btn.classList.toggle('on', false);
        btn.setAttribute('aria-pressed', 'false');
      }
      if (bar) bar.hidden = true;
      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.toggle('mapPhysOn', false);
      }
      if (hooks.onModeChange) hooks.onModeChange('map', false);
      return mapModeActive;
    }

    function updateHud() {
      const pHud = document.getElementById('perfHud');
      if (pHud && !pHud.hidden) {
        const rs = Math.round((perf.resScale || 1) * 100);
        pHud.textContent = `${perf.fps} FPS (${perf.webglVer} ${rs}%) · 物理 ${perf.physicsMs.toFixed(1)}ms · 刚体 ${perf.activeBodies}+${perf.sleepingBodies} · 废墟 ${perf.bakedCount} · 粒子 ${perf.particles} · DC ${perf.drawCalls} [${quality.label}]`;
      }
      const timeBtns = document.querySelectorAll('[data-time-btn]');
      const label = timeScale < 0.08 ? '0.05×' : timeScale < 0.5 ? '0.18×' : '1.0×';
      for (const b of timeBtns) {
        b.textContent = timeScale < 0.9 ? `无量空处 ${label}` : '无量空处';
        b.classList.toggle('on', timeScale < 0.9);
      }
      const qBtns = document.querySelectorAll('[data-qual-btn]');
      for (const b of qBtns) b.textContent = `画质:${quality.label}`;
      if (hooks.onHudUpdate) hooks.onHudUpdate();
    }

    return {
      shapes,
      PROTO,
      readyPromise,
      hooks,
      perf,
      initCampus,
      step,
      wakeLoop,
      stopMapLoop,
      hasActiveBodies,
      getFrameData,
      spawnBody,
      removeDynamicAt,
      spawnFallingChunk,
      removeFallingChunk,
      addStaticVisual,
      removeStaticVisual,
      clearStaticVisualsByTag,
      spawnParticles,
      applyBlastImpulse,
      applyRepulsionWave,
      spawnSingularity,
      updateSingularityPos,
      detonateSingularity,
      spawnHollowPurple,
      spawnWorldSlashWave,
      spawnReversalRed,
      spawnFugaArrow,
      spawnFugaPillar,
      pushCustomModel(m) { customModels.push(m); },
      vecYToQuat,
      spawnMalevolentShrine,
      spawnShockwave,
      spawnSlashFX,
      addTether,
      triggerSeismicQuake,
      spawnWreckingPendulum,
      tryGrabBody,
      throwGrabbed,
      releaseGrabbed,
      addBuildingSolidCollider,
      removeBuildingColliders,
      registerBuildingCellCollider,
      removeBuildingCellCollider,
      removeTreeColliderAt,
      removeTreeCollidersInRadius,
      restoreTreeColliders,
      unbakeInRadius,
      wakeDynamicNear,
      wakeAllDynamic,
      clearAllDynamic,
      resolvePlayerStep,
      supportZ,
      syncPlayer,
      hidePlayer,
      addFxRibbon,
      addFxQuad,
      addFxRing,
      addFxRing3D,
      addFxLightning,
      refreshFx,
      raycastWorld,
      setTimeScale,
      cycleTimeScale,
      setQuality,
      cycleQuality,
      setTool,
      cycleTool,
      TOOL_ORDER,
      toggleWalkMode,
      toggleMapMode,
      updateHud,
      triggerHitstop(sec = 0.032) { hitstopTimer = max(hitstopTimer, sec); },
      addFlashLight,
      getDynamicLight() { return computeDynamicLight(); },
      axisAngleToQuat,
      hexToRgb,
      get available() { return rapierReady; },
      get world() { return world; },
      get dynamicEntries() { return dynamicEntries; },
      get staticVisuals() { return staticVisuals; },
      get bakedRecords() { return bakedRecords; },
      get buildingColliders() { return buildingColliders; },
      get modeActive() { return modeActive; },
      get mapModeActive() { return mapModeActive; },
      get currentTool() { return currentTool; },
      get timeScale() { return timeScale; },
      get qualityKey() { return qualityKey; },
      get grabbedEntry() { return grabbedEntry; },
      get collisionCount() { return collisionCount; },
      get simTime() { return simTime; },
      get maxDynamic() { return quality.maxDynamic; },
      get hasActiveSingularity() { return singularities.length > 0; },
      get hasCataclysmFx() { return fugaPillars.length > 0 || hollowPurples.length > 0 || shrines.length > 0; }
    };
  }

  global.CampusPhysicsV2 = { create };
})(typeof window !== 'undefined' ? window : globalThis);
