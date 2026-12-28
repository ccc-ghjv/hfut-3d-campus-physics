/*!
 * HFUT-3D Campus Physics Engine (powered by open-source cannon-es v0.20.0)
 * Provides 3D rigid-body simulation, terrain Heightfield collision, static building
 * & tree colliders, player rigid-body collision/pushing/climbing, interactive physics
 * projectiles/crates/shockwaves, and dual WebGL + Canvas2D dynamic mesh rendering.
 */
(function (global) {
  'use strict';

  const { sin, cos, abs, min, max, hypot, sqrt, floor, ceil, PI } = Math;
  const RAD = PI / 180;
  const SUN_LEN = hypot(-0.53, 0.81, 1.0);
  const SUN_X = -0.53 / SUN_LEN;
  const SUN_Y = 0.81 / SUN_LEN;
  const SUN_Z = 1.0 / SUN_LEN;
  const GROUND_TYPES = new Set(['park', 'water', 'track', 'court', 'plaza']);

  // Prebuilt unit box mesh (centered at 0, half-extents 1, 12 triangles = 36 verts)
  // Each entry: [vx, vy, vz, nx, ny, nz]
  const BOX_VERTS = (() => {
    const faces = [
      // +X
      [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1], [1, 0, 0]],
      // -X
      [[-1, 1, -1], [-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 0, 0]],
      // +Y
      [[1, 1, -1], [-1, 1, -1], [-1, 1, 1], [1, 1, 1], [0, 1, 0]],
      // -Y
      [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1], [0, -1, 0]],
      // +Z (top)
      [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1], [0, 0, 1]],
      // -Z (bottom)
      [[-1, 1, -1], [1, 1, -1], [1, -1, -1], [-1, -1, -1], [0, 0, -1]]
    ];
    const out = [];
    for (const [a, b, c, d, n] of faces) {
      out.push([...a, ...n], [...b, ...n], [...c, ...n]);
      out.push([...c, ...n], [...d, ...n], [...a, ...n]);
    }
    return out;
  })();

  // Prebuilt unit subdivided icosphere (80 triangles = 240 verts) for cannonballs/boulders
  const SPHERE_VERTS = (() => {
    const t = (1 + sqrt(5)) / 2;
    const raw = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]
    ].map(([x, y, z]) => {
      const l = hypot(x, y, z);
      return [x / l, y / l, z / l];
    });
    let tris = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
      [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
      [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]
    ];
    const mid = (a, b) => {
      const x = a[0] + b[0], y = a[1] + b[1], z = a[2] + b[2];
      const l = hypot(x, y, z) || 1;
      return [x / l, y / l, z / l];
    };
    const subdivided = [];
    for (const [i, j, k] of tris) {
      const a = raw[i], b = raw[j], c = raw[k];
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      subdivided.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    const out = [];
    for (const [a, b, c] of subdivided) {
      const nx = (a[0] + b[0] + c[0]) / 3;
      const ny = (a[1] + b[1] + c[1]) / 3;
      const nz = (a[2] + b[2] + c[2]) / 3;
      const nl = hypot(nx, ny, nz) || 1;
      const n = [nx / nl, ny / nl, nz / nl];
      out.push([...a, ...n], [...b, ...n], [...c, ...n]);
    }
    return out;
  })();

  // Low-poly octahedron (8 triangles = 24 verts) for dust/spark particles
  const OCTA_VERTS = (() => {
    const p = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    const idx = [
      [4, 0, 2], [4, 2, 1], [4, 1, 3], [4, 3, 0],
      [5, 2, 0], [5, 1, 2], [5, 3, 1], [5, 0, 3]
    ];
    const out = [];
    for (const [i, j, k] of idx) {
      const a = p[i], b = p[j], c = p[k];
      const nx = a[0] + b[0] + c[0], ny = a[1] + b[1] + c[1], nz = a[2] + b[2] + c[2];
      const nl = hypot(nx, ny, nz) || 1;
      const n = [nx / nl, ny / nl, nz / nl];
      out.push([...a, ...n], [...b, ...n], [...c, ...n]);
    }
    return out;
  })();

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

  function create(ctx) {
    const CANNON = global.CANNON;
    const available = !!(CANNON && CANNON.World);

    let world = null;
    let groundMat = null, buildingMat = null, projectileMat = null, crateMat = null, playerMat = null;
    let terrainBody = null;
    let playerBody = null;

    // Static building bodies keyed by parentSite(p).id
    const buildingBodies = new Map();
    const treeBodies = [];
    // Dynamic rigid bodies rendered & simulated
    const dynamicEntries = [];
    // Lightweight visual particles (dust, sparks, shockwave shards)
    const particles = [];

    const MAX_DYNAMIC_BODIES = 260;
    const MAX_PARTICLES = 180;

    let collisionCount = 0;
    let mapRaf = 0;
    let lastMapTime = 0;
    let meshDirty = true;
    let hudDirty = true;
    let modeActive = false;
    let mapModeActive = false;
    let currentTool = 'ball'; // 'ball' | 'crate' | 'stack' | 'blast'
    let stepping = false;
    const pendingBodyOps = [];

    // Extension hooks (used by Commit 3 destruction system & optional audio)
    const hooks = {
      onImpact: null,
      onCampusReset: null,
      onAfterStep: null,
      onHudUpdate: null
    };

    // Reusable dynamic geometry buffers (stride 9 floats for verts, 3 int8 for normals)
    let dynVerts = new Float32Array(9 * 36 * 64);
    let dynNormals = new Int8Array(3 * 36 * 64);
    let dynFloatCount = 0;
    let dynVertCount = 0;
    const tmpMat = new Float32Array(9);

    function ensureDynCapacity(neededVerts) {
      const neededFloats = neededVerts * 9;
      if (neededFloats > dynVerts.length) {
        let cap = dynVerts.length;
        while (cap < neededFloats) cap *= 2;
        const nv = new Float32Array(cap);
        nv.set(dynVerts.subarray(0, dynFloatCount));
        dynVerts = nv;
        const nn = new Int8Array(cap / 3);
        nn.set(dynNormals.subarray(0, dynVertCount * 3));
        dynNormals = nn;
      }
    }

    function createWorld() {
      if (!available) return;
      world = new CANNON.World({
        gravity: new CANNON.Vec3(0, 0, -17.8)
      });
      world.broadphase = new CANNON.SAPBroadphase(world);
      world.allowSleep = true;
      world.solver.iterations = 7;
      world.defaultContactMaterial.friction = 0.55;
      world.defaultContactMaterial.restitution = 0.24;

      groundMat = new CANNON.Material('ground');
      buildingMat = new CANNON.Material('building');
      projectileMat = new CANNON.Material('projectile');
      crateMat = new CANNON.Material('crate');
      playerMat = new CANNON.Material('player');

      world.addContactMaterial(new CANNON.ContactMaterial(projectileMat, groundMat, { friction: 0.35, restitution: 0.44 }));
      world.addContactMaterial(new CANNON.ContactMaterial(projectileMat, buildingMat, { friction: 0.32, restitution: 0.42 }));
      world.addContactMaterial(new CANNON.ContactMaterial(projectileMat, crateMat, { friction: 0.38, restitution: 0.45 }));
      world.addContactMaterial(new CANNON.ContactMaterial(crateMat, groundMat, { friction: 0.68, restitution: 0.16 }));
      world.addContactMaterial(new CANNON.ContactMaterial(crateMat, crateMat, { friction: 0.62, restitution: 0.14 }));
      world.addContactMaterial(new CANNON.ContactMaterial(crateMat, buildingMat, { friction: 0.60, restitution: 0.18 }));
      world.addContactMaterial(new CANNON.ContactMaterial(playerMat, groundMat, { friction: 0.0, restitution: 0.0 }));
      world.addContactMaterial(new CANNON.ContactMaterial(playerMat, crateMat, { friction: 0.15, restitution: 0.05 }));
      world.addContactMaterial(new CANNON.ContactMaterial(playerMat, projectileMat, { friction: 0.1, restitution: 0.35 }));
    }

    function localPt(p, u, v) {
      const a = p.r * RAD;
      const c = cos(a), s = sin(a);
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

      const maxTopByOwner = new Map();

      for (const p of places) {
        const { name, t, w, l, z } = p;
        if (GROUND_TYPES.has(t)) continue;
        const owner = ctx.parentSite(p);
        if (p.crafted && p.solids && p.solids.length) {
          for (const b of p.solids) {
            pushSolid(owner, b.x, b.y, b.w, b.l, b.z, b.r, b.base || 0);
            const prev = maxTopByOwner.get(owner.id) || 0;
            if (b.z > prev) maxTopByOwner.set(owner.id, b.z);
          }
          if (ci === 1 && (p.id === 22 || p.id === 23)) {
            pushSolid(owner, p.x, p.y, p.w - 0.45, p.l - 0.36, 75.9, p.r, 9.72);
          }
          continue;
        }
        if (t === 'gate') {
          for (const k of [-0.45, -0.23, 0.23, 0.45]) addLocal(p, w * k, 0, w * 0.095, l + 0.5, z * 0.8, 0);
          // Archway lintel above clearance so projectiles can fly under or smash the top beam
          addLocal(p, 0, 0, w, l + 0.4, z, z * 0.72);
          continue;
        }
        if (name === '主教学楼') {
          addLocal(p, 0, 0, 43.1, 30, 37.5);
          for (const e of [-1, 1]) {
            addLocal(p, e * 59.4, -2, 75.7, 22, 32.5);
            addLocal(p, e * 104.25, -0.24, 14.1, 27.6, 33);
            addLocal(p, e * 17.64, 20.65, 3, 11.6, 2.55);
          }
          addLocal(p, 0, 16.12, 26.8, 2.66, 36.71);
          for (const k of [-12.65, -4.24, 4.24, 12.65]) addLocal(p, k, 20.54, 1.65, 1.79, 11.67);
          addLocal(p, 0, -15.29, 33.26, 2.58, 36.64);
          for (const x of [-12.42, -4.14, 4.14, 12.42]) addLocal(p, x, -19.05, 1.57, 1.81, 11.25);
          for (const e of [-1, 1]) addLocal(p, e * 16.96, -20.7, 2.34, 10.75, 2.26);
        } else if (t === 'lib' && ci === 2) {
          if (name) {
            addLocal(p, 0, 1.52, 54.9, 55, 24);
            addLocal(p, 0, -4.1, 40, 22.2, 42, 22);
            addLocal(p, 0, 29.59, 19, 2.46, 12.7);
            for (const side of [-1, 1]) addLocal(p, 15 * side, 28.6, 4, 2.9, 18.9);
          }
        } else if (t === 'lib' && ci === 1) {
          addLocal(p, 0, 0, w, l, z);
          if (p.y > 610) addLocal(p, 0, l * 0.5, 14, 0.72, 6.4);
        } else if (name === '产学研综合楼') {
          addLocal(p, 0, 0, w, l, 14.9);
          addLocal(p, 0, 0, w * 0.69, l * 0.69, z + 5, 14.9);
        } else if (z > 0.5) {
          addLocal(p, 0, 0, w, l, z);
          if (name && !['sport', 'home', 'dorm'].includes(t) && w >= 8) {
            addLocal(p, 0, l * 0.5, min(t === 'lib' ? 24 : t === 'food' ? 15 : 9, w * 0.42) + 1.48, 2.38, z * 0.85);
          }
        }
      }

      // Catch elevated skybridges or upper overhangs in siteBounds (e.g. twin tower crossings)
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

    function queueAddBody(body) {
      if (!world || !body) return;
      body._removed = false;
      if (stepping) {
        body._queuedAdd = true;
        pendingBodyOps.push({ type: 'add', body });
      } else {
        body._queuedAdd = false;
        world.addBody(body);
      }
    }

    function queueRemoveBody(body) {
      if (!world || !body || body._removed) return;
      body._removed = true;
      body.collisionResponse = false;
      if (stepping) {
        if (body._queuedAdd) {
          body._queuedAdd = false;
          return;
        }
        pendingBodyOps.push({ type: 'remove', body });
      } else {
        if (world.bodies.includes(body)) world.removeBody(body);
      }
    }

    function flushPendingBodyOps() {
      if (!world || !pendingBodyOps.length) {
        pendingBodyOps.length = 0;
        return;
      }
      for (let i = 0; i < pendingBodyOps.length; i++) {
        const op = pendingBodyOps[i];
        const b = op.body;
        if (!b) continue;
        if (op.type === 'add') {
          if (!b._removed && b._queuedAdd) {
            b._queuedAdd = false;
            world.addBody(b);
          } else {
            b._queuedAdd = false;
          }
        } else if (op.type === 'remove') {
          if (world.bodies.includes(b)) world.removeBody(b);
        }
      }
      pendingBodyOps.length = 0;
    }

    function createBuildingBody(s) {
      const baseZ = s.owner.ground + (s.base || 0);
      const topZ = s.owner.ground + s.z;
      const h = max(0.3, topZ - baseZ);
      const hx = max(0.15, s.w * 0.5);
      const hy = max(0.15, s.l * 0.5);
      const hz = h * 0.5;
      const body = new CANNON.Body({
        mass: 0,
        material: buildingMat,
        position: new CANNON.Vec3(s.x, s.y, baseZ + hz)
      });
      body.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)));
      if (s.r) body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 0, 1), s.r * RAD);
      body.userData = {
        kind: 'building',
        place: s.owner,
        placeId: s.owner.id,
        solid: s,
        hx, hy, hz,
        baseZ, topZ
      };
      return body;
    }

    function addBuildingBody(s) {
      if (!world || !s || !s.owner) return null;
      const body = createBuildingBody(s);
      queueAddBody(body);
      if (!buildingBodies.has(s.owner.id)) buildingBodies.set(s.owner.id, []);
      buildingBodies.get(s.owner.id).push(body);
      return body;
    }

    function replaceBuildingCollider(oldBody, newSolid) {
      if (!world) return null;
      const ownerId = newSolid?.owner?.id ?? oldBody?.userData?.placeId;
      if (oldBody) {
        queueRemoveBody(oldBody);
        if (ownerId !== undefined && buildingBodies.has(ownerId)) {
          const list = buildingBodies.get(ownerId);
          const idx = list.indexOf(oldBody);
          if (idx >= 0) list.splice(idx, 1);
          if (!list.length) buildingBodies.delete(ownerId);
        }
      }
      let newBody = null;
      if (newSolid && newSolid.owner) {
        newBody = addBuildingBody(newSolid);
      }
      for (const entry of dynamicEntries) {
        entry.body.wakeUp();
      }
      return newBody;
    }

    function initCampus() {
      stopMapLoop();
      stepping = false;
      pendingBodyOps.length = 0;
      buildingBodies.clear();
      treeBodies.length = 0;
      dynamicEntries.length = 0;
      particles.length = 0;
      dynFloatCount = 0;
      dynVertCount = 0;
      collisionCount = 0;
      meshDirty = true;
      hudDirty = true;

      if (!available) return;
      createWorld();

      const relief = ctx.getRelief();
      const campus = ctx.getCampus();
      if (relief && relief.heights) {
        // Build exact Z-up CANNON.Heightfield from campus relief grid
        const { cols, rows, step, offset, heights } = relief;
        const matrix = new Array(cols);
        for (let i = 0; i < cols; i++) {
          const col = new Array(rows);
          for (let j = 0; j < rows; j++) {
            col[j] = heights[i + j * cols];
          }
          matrix[i] = col;
        }
        const hfShape = new CANNON.Heightfield(matrix, { elementSize: step });
        terrainBody = new CANNON.Body({ mass: 0, material: groundMat });
        terrainBody.addShape(hfShape);
        terrainBody.position.set(-offset, -offset, 0);
        terrainBody.userData = { kind: 'terrain' };
        world.addBody(terrainBody);
      }

      // Safety catch plane below campus
      const catchPlane = new CANNON.Body({ mass: 0, material: groundMat, position: new CANNON.Vec3(0, 0, -18) });
      catchPlane.addShape(new CANNON.Plane());
      catchPlane.userData = { kind: 'terrain' };
      world.addBody(catchPlane);

      // Static building colliders
      const solids = collectCampusBuildingSolids();
      for (const s of solids) addBuildingBody(s);

      // Static tree trunk colliders (lightweight boxes aligned vertically)
      const trees = ctx.getTrees() || [];
      for (const t of trees) {
        const x = t[0], y = t[1], s = t[2];
        const gz = ctx.terrainZ(x, y);
        const r = max(0.32, s * 0.08);
        const h = 2.6 + s * 1.1;
        const tb = new CANNON.Body({
          mass: 0,
          material: buildingMat,
          position: new CANNON.Vec3(x, y, gz + h * 0.5)
        });
        tb.addShape(new CANNON.Box(new CANNON.Vec3(r, r, h * 0.5)));
        tb.userData = { kind: 'tree', x, y, r, h };
        world.addBody(tb);
        treeBodies.push(tb);
      }

      // Kinematic player collider body (synced when walk mode is active)
      playerBody = new CANNON.Body({
        mass: 0,
        type: CANNON.Body.KINEMATIC,
        material: playerMat,
        position: new CANNON.Vec3(campus.w * 0.5, campus.h * 0.5, -50)
      });
      playerBody.addShape(new CANNON.Sphere(0.58), new CANNON.Vec3(0, 0, 0.58));
      playerBody.addShape(new CANNON.Sphere(0.55), new CANNON.Vec3(0, 0, 1.55));
      playerBody.userData = { kind: 'player' };
      world.addBody(playerBody);

      if (hooks.onCampusReset) hooks.onCampusReset();
      updateHud();
    }

    function trimDynamicBudget(extraNeeded = 1) {
      const isProjectile = e => e.kind === 'ball' || e.kind === 'explosive' || e.kind === 'boulder';
      while (dynamicEntries.length + extraNeeded > MAX_DYNAMIC_BODIES) {
        // Prefer evicting oldest sleeping debris, then other sleeping non-projectiles, before active projectiles
        let idx = dynamicEntries.findIndex(e => e.body.sleepState === CANNON.Body.SLEEPING && e.kind === 'debris');
        if (idx < 0) idx = dynamicEntries.findIndex(e => e.body.sleepState === CANNON.Body.SLEEPING && !isProjectile(e));
        if (idx < 0) idx = dynamicEntries.findIndex(e => e.body.sleepState === CANNON.Body.SLEEPING);
        if (idx < 0) idx = dynamicEntries.findIndex(e => e.kind === 'debris');
        if (idx < 0) idx = dynamicEntries.findIndex(e => !isProjectile(e));
        if (idx < 0) idx = 0;
        removeDynamicAt(idx);
      }
    }

    function removeDynamicAt(idx) {
      const entry = dynamicEntries[idx];
      if (!entry) return;
      if (world && entry.body) queueRemoveBody(entry.body);
      dynamicEntries.splice(idx, 1);
      meshDirty = true;
      hudDirty = true;
    }

    function addDynamicEntry(entry) {
      if (!world) return null;
      trimDynamicBudget(1);
      const body = entry.body;
      body.allowSleep = true;
      if (entry.kind === 'debris') {
        body.sleepSpeedLimit = 0.34;
        body.sleepTimeLimit = 0.65;
      } else {
        if (body.sleepSpeedLimit === undefined || body.sleepSpeedLimit < 0.15) body.sleepSpeedLimit = 0.24;
        if (body.sleepTimeLimit === undefined || body.sleepTimeLimit < 0.2) body.sleepTimeLimit = 0.75;
      }
      body.userData = body.userData || {};
      body.userData.entry = entry;
      body.userData.kind = entry.kind;

      body.addEventListener('collide', (ev) => {
        const other = ev.body;
        if (body._removed || (other && other._removed)) return;
        const contact = ev.contact;
        let impactSpeed = 0;
        if (contact && typeof contact.getImpactVelocityAlongNormal === 'function') {
          impactSpeed = abs(contact.getImpactVelocityAlongNormal());
        } else {
          impactSpeed = body.velocity.length();
        }
        if (impactSpeed < 1.2) return;

        collisionCount++;
        hudDirty = true;

        // Compute approximate world contact point
        let cx = body.position.x, cy = body.position.y, cz = body.position.z;
        if (contact && contact.ri) {
          const isA = contact.bi === body;
          const r = isA ? contact.ri : contact.rj;
          cx += r.x; cy += r.y; cz += r.z;
        }

        // Spawn crisp collision sparks/dust on medium-high impacts
        if (impactSpeed > 5.5 && !entry.noImpactParticles) {
          const n = min(7, 2 + floor(impactSpeed * 0.18));
          const col = other?.userData?.kind === 'building' ? 0xd9cfc0 : entry.hexColor;
          spawnParticles(cx, cy, cz, n, col, min(14, impactSpeed * 0.42), 0.35 + min(0.45, impactSpeed * 0.015));
        }

        if (hooks.onImpact) {
          hooks.onImpact(body, other, [cx, cy, cz], impactSpeed, contact);
        }
      });

      queueAddBody(body);
      dynamicEntries.push(entry);
      meshDirty = true;
      hudDirty = true;
      wakeLoop();
      return entry;
    }

    function spawnParticles(x, y, z, count, hexColor, speed = 8, size = 0.45, life = 0.85, gravityScale = 0.65) {
      const rgb = hexToRgb(hexColor);
      for (let i = 0; i < count; i++) {
        if (particles.length >= MAX_PARTICLES) particles.shift();
        const th = Math.random() * PI * 2;
        const el = (Math.random() - 0.15) * PI * 0.7;
        const sp = speed * (0.35 + Math.random() * 0.85);
        particles.push({
          x, y, z,
          vx: cos(th) * cos(el) * sp,
          vy: sin(th) * cos(el) * sp,
          vz: max(1.5, sin(el) * sp + speed * 0.35),
          size: size * (0.65 + Math.random() * 0.8),
          r: rgb[0], g: rgb[1], b: rgb[2],
          age: 0,
          life: life * (0.65 + Math.random() * 0.65),
          gravityScale,
          spin: (Math.random() - 0.5) * 8,
          ang: Math.random() * PI * 2
        });
      }
      meshDirty = true;
      wakeLoop();
    }

    function fireBall(origin, dir, speed = 44, opts = {}) {
      if (!world) return null;
      const radius = opts.radius || 0.72;
      const mass = opts.mass || 95;
      const hexColor = opts.color ?? 0x2f3b44;
      const dl = hypot(dir[0], dir[1], dir[2]) || 1;
      const dx = dir[0] / dl, dy = dir[1] / dl, dz = dir[2] / dl;
      const body = new CANNON.Body({
        mass,
        material: projectileMat,
        shape: new CANNON.Sphere(radius),
        position: new CANNON.Vec3(origin[0], origin[1], origin[2]),
        velocity: new CANNON.Vec3(dx * speed, dy * speed, dz * speed),
        linearDamping: 0.04,
        angularDamping: 0.18
      });
      body.userData = {
        kind: opts.kind || 'ball',
        explosive: !!opts.explosive,
        blastRadius: opts.blastRadius || 0,
        blastForce: opts.blastForce || 0,
        damageScale: opts.damageScale || 1,
        detonated: false
      };
      return addDynamicEntry({
        body,
        kind: opts.kind || 'ball',
        shapeType: 'sphere',
        hx: radius, hy: radius, hz: radius,
        rgb: hexToRgb(hexColor),
        hexColor,
        matId: opts.matId ?? 0,
        age: 0,
        maxAge: opts.maxAge ?? 45
      });
    }

    function spawnCrate(x, y, z, size = 1.6, hexColor = null, vel = null) {
      if (!world) return null;
      const palette = [0xc58e52, 0xb87b44, 0xd4a468, 0x9b744d, 0x6f8791];
      const col = hexColor ?? palette[floor(Math.random() * palette.length)];
      const sx = Array.isArray(size) ? size[0] : size;
      const sy = Array.isArray(size) ? size[1] : size;
      const sz = Array.isArray(size) ? size[2] : size;
      const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
      const mass = max(12, sx * sy * sz * 12);
      const body = new CANNON.Body({
        mass,
        material: crateMat,
        shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)),
        position: new CANNON.Vec3(x, y, z),
        linearDamping: 0.08,
        angularDamping: 0.24
      });
      if (vel) body.velocity.set(vel[0], vel[1], vel[2]);
      return addDynamicEntry({
        body,
        kind: 'crate',
        shapeType: 'box',
        hx, hy, hz,
        rgb: hexToRgb(col),
        hexColor: col,
        matId: 768,
        age: 0,
        maxAge: 180
      });
    }

    function spawnCrateStack(x, y, baseZ = null, cols = 3, layers = 4, size = 1.55) {
      if (!world) return;
      const gz = baseZ ?? ctx.terrainZ(x, y);
      const gap = size + 0.06;
      for (let layer = 0; layer < layers; layer++) {
        const count = max(1, cols - floor(layer / 2));
        for (let i = 0; i < count; i++) {
          const ox = (i - (count - 1) * 0.5) * gap;
          spawnCrate(x + ox, y, gz + size * 0.52 + layer * (size + 0.04), size);
        }
      }
      spawnParticles(x, y, gz + 0.5, 8, 0xd8c8a8, 4, 0.35, 0.55);
    }

    function blastWave(x, y, z, radius = 24, force = 620) {
      if (!world) return;
      for (const entry of dynamicEntries) {
        const b = entry.body;
        if (b._removed) continue;
        const dx = b.position.x - x, dy = b.position.y - y, dz = b.position.z - z;
        const dist = hypot(dx, dy, dz);
        if (dist > radius) continue;
        const falloff = 1 - dist / radius;
        const inv = 1 / max(0.5, dist);
        const mag = force * falloff * falloff * min(2.2, sqrt(b.mass / 20));
        b.wakeUp();
        b.applyImpulse(new CANNON.Vec3(
          dx * inv * mag,
          dy * inv * mag,
          (dz * inv + 0.65) * mag
        ));
        b.angularVelocity.x += (Math.random() - 0.5) * 9 * falloff;
        b.angularVelocity.y += (Math.random() - 0.5) * 9 * falloff;
        b.angularVelocity.z += (Math.random() - 0.5) * 9 * falloff;
      }
      spawnParticles(x, y, z + 0.8, 22, 0xff9d47, 18, 0.85, 0.9, 0.35);
      spawnParticles(x, y, z + 1.2, 18, 0xc9c2b5, 13, 1.2, 1.35, 0.15);
      meshDirty = true;
      wakeLoop();
    }

    function clearDynamic() {
      if (!world) return;
      for (const entry of dynamicEntries) queueRemoveBody(entry.body);
      dynamicEntries.length = 0;
      particles.length = 0;
      dynFloatCount = 0;
      dynVertCount = 0;
      meshDirty = true;
      hudDirty = true;
      updateHud();
      if (ctx.isWalkActive()) ctx.requestWalk();
      else ctx.paintMap();
    }

    function removeBuildingColliders(placeId) {
      const list = buildingBodies.get(placeId);
      if (!list || !world) return [];
      for (const b of list) queueRemoveBody(b);
      buildingBodies.delete(placeId);
      // Wake nearby sleeping bodies so debris resting on or beside the building falls naturally!
      for (const entry of dynamicEntries) {
        entry.body.wakeUp();
      }
      return list;
    }

    function syncPlayer(x, y, feetZ, vx = 0, vy = 0, vz = 0) {
      if (!playerBody) return;
      playerBody.position.set(x, y, feetZ);
      playerBody.velocity.set(vx, vy, vz);
    }

    function hidePlayer() {
      if (!playerBody) return;
      playerBody.position.set(0, 0, -80);
      playerBody.velocity.set(0, 0, 0);
    }

    // Resolve horizontal collision between player cylinder and dynamic rigid bodies.
    // Movable crates/rubble get pushed physically; heavy obstacles deflect smoothly.
    function resolvePlayerStep(u, v, feetZ, dx, dy) {
      let rx = u, ry = v;
      const pRadius = 0.54;
      const pTop = feetZ + 1.95;
      const moveLen = hypot(dx, dy);

      for (const entry of dynamicEntries) {
        const b = entry.body;
        if (b._removed) continue;
        const bx = b.position.x, by = b.position.y, bz = b.position.z;
        const maxR = max(entry.hx, entry.hy, entry.hz) * 1.45;
        if (abs(rx - bx) > maxR + pRadius || abs(ry - by) > maxR + pRadius) continue;

        const stepClear = feetZ + (entry.kind === 'debris' ? 0.56 : 0.34);

        if (entry.shapeType === 'sphere') {
          const topZ = bz + entry.hz;
          const botZ = bz - entry.hz;
          if (topZ <= stepClear || botZ >= pTop) continue;
          const ox = rx - bx, oy = ry - by;
          const d = hypot(ox, oy);
          const minD = entry.hx + pRadius;
          if (d < minD && d > 1e-5) {
            const nx = ox / d, ny = oy / d;
            const pen = minD - d;
            b.wakeUp();
            const push = min(140, b.mass * 4.5 + moveLen * 45);
            b.applyImpulse(new CANNON.Vec3(-nx * push, -ny * push, push * 0.08));
            if (b.mass > 40) {
              rx += nx * pen * 0.72;
              ry += ny * pen * 0.72;
            }
            collisionCount++;
            hudDirty = true;
          }
        } else {
          // Oriented box: compute exact worldHalfZ from row-major M (world = M * local)
          const m = quatToMat3(b.quaternion, tmpMat);
          const worldHalfZ = abs(m[6]) * entry.hx + abs(m[7]) * entry.hy + abs(m[8]) * entry.hz;
          const topZ = bz + worldHalfZ;
          const botZ = bz - worldHalfZ;
          if (topZ <= stepClear || botZ >= pTop) continue;

          const ox = rx - bx, oy = ry - by, oz = (feetZ + 0.95) - bz;
          // Local coordinates = M^T * offset
          const lx = m[0] * ox + m[3] * oy + m[6] * oz;
          const ly = m[1] * ox + m[4] * oy + m[7] * oz;
          const lz = m[2] * ox + m[5] * oy + m[8] * oz;
          const cx = max(-entry.hx, min(entry.hx, lx));
          const cy = max(-entry.hy, min(entry.hy, ly));
          const cz = max(-entry.hz, min(entry.hz, lz));
          const dlx = lx - cx, dly = ly - cy, dlz = lz - cz;
          const dist = hypot(dlx, dly, dlz);
          if (dist < pRadius) {
            // World normal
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
            if (b.mass <= 260) {
              b.wakeUp();
              const push = min(220, max(28, b.mass * 2.8) + moveLen * 65);
              b.applyImpulse(new CANNON.Vec3(-nx * push, -ny * push, push * 0.06));
            }
            const resist = b.mass <= 35 ? 0.32 : b.mass <= 120 ? 0.68 : 0.96;
            rx += nx * pen * resist;
            ry += ny * pen * resist;
            collisionCount++;
            hudDirty = true;
          }
        }
      }
      return [rx, ry];
    }

    // Raycast downward from (sx, sy, rayStartZ) against local AABB [-hx,hx] x [-hy,hy] x [-hz,hz]
    function raycastBoxTopZ(sx, sy, rayStartZ, bx, by, bz, m, hx, hy, hz) {
      const ox = sx - bx, oy = sy - by, oz = rayStartZ - bz;
      // local = M^T * world
      const lx = m[0] * ox + m[3] * oy + m[6] * oz;
      const ly = m[1] * ox + m[4] * oy + m[7] * oz;
      const lz = m[2] * ox + m[5] * oy + m[8] * oz;
      // localDown = M^T * [0, 0, -1]
      const dx = -m[6], dy = -m[7], dz = -m[8];

      let tMin = 0;
      let tMax = 1e6;

      if (abs(dx) < 1e-8) {
        if (lx < -hx || lx > hx) return -Infinity;
      } else {
        const inv = 1 / dx;
        let t1 = (-hx - lx) * inv;
        let t2 = (hx - lx) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return -Infinity;
      }

      if (abs(dy) < 1e-8) {
        if (ly < -hy || ly > hy) return -Infinity;
      } else {
        const inv = 1 / dy;
        let t1 = (-hy - ly) * inv;
        let t2 = (hy - ly) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return -Infinity;
      }

      if (abs(dz) < 1e-8) {
        if (lz < -hz || lz > hz) return -Infinity;
      } else {
        const inv = 1 / dz;
        let t1 = (-hz - lz) * inv;
        let t2 = (hz - lz) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return -Infinity;
      }

      return rayStartZ - tMin;
    }

    // Highest dynamic physics top surface directly under player's feet (for jumping onto crates & rubble!)
    function supportZ(x, y, feetZ) {
      let best = -Infinity;
      const pRadius = 0.34;
      const rayStartZ = feetZ + 0.65;
      const maxTopZ = feetZ + 0.58;
      const off = pRadius * 0.7;

      for (const entry of dynamicEntries) {
        const b = entry.body;
        if (b._removed) continue;
        const bx = b.position.x, by = b.position.y, bz = b.position.z;
        const reach = max(entry.hx, entry.hy, entry.hz) * 1.45 + pRadius;
        if (abs(x - bx) > reach || abs(y - by) > reach) continue;

        if (entry.shapeType === 'sphere') {
          const R = entry.hx;
          if (bz + R < best || bz - R > maxTopZ) continue;
          const d = max(0, hypot(x - bx, y - by) - pRadius);
          if (d < R) {
            const zTop = bz + sqrt(R * R - d * d);
            if (zTop <= maxTopZ && zTop > best) best = zTop;
          }
          continue;
        }

        if (entry.shapeType !== 'box') continue;
        const m = quatToMat3(b.quaternion, tmpMat);
        const worldHalfZ = abs(m[6]) * entry.hx + abs(m[7]) * entry.hy + abs(m[8]) * entry.hz;
        if (bz + worldHalfZ < best || bz - worldHalfZ > maxTopZ) continue;

        const pts = [
          [x, y],
          [x + off, y],
          [x - off, y],
          [x, y + off],
          [x, y - off]
        ];
        for (let i = 0; i < pts.length; i++) {
          const zTop = raycastBoxTopZ(pts[i][0], pts[i][1], rayStartZ, bx, by, bz, m, entry.hx, entry.hy, entry.hz);
          if (zTop <= maxTopZ && zTop > best) best = zTop;
        }
      }
      return best;
    }

    function hasActiveBodies() {
      if (particles.length > 0) return true;
      for (const e of dynamicEntries) {
        if (e.body.sleepState !== CANNON.Body.SLEEPING) return true;
      }
      return false;
    }

    function step(dt) {
      if (!world) return false;
      const clampedDt = min(0.05, max(0.001, dt));
      let active = hasActiveBodies();

      if (active) {
        try {
          stepping = true;
          world.step(1 / 60, clampedDt, 3);
        } finally {
          stepping = false;
          flushPendingBodyOps();
        }
        meshDirty = true;
      }

      // Update dynamic body lifetimes & out-of-bounds cleanup
      for (let i = dynamicEntries.length - 1; i >= 0; i--) {
        const e = dynamicEntries[i];
        e.age += clampedDt;
        const p = e.body.position;
        if (p.z < -25 || e.age > e.maxAge) {
          removeDynamicAt(i);
          continue;
        }
        // Subtle water drag if fallen into campus lake
        if (e.body.sleepState !== CANNON.Body.SLEEPING) {
          active = true;
        }
      }

      // Update particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.age += clampedDt;
        if (pt.age >= pt.life) {
          particles.splice(i, 1);
          meshDirty = true;
          continue;
        }
        pt.vz -= 17.8 * pt.gravityScale * clampedDt;
        pt.x += pt.vx * clampedDt;
        pt.y += pt.vy * clampedDt;
        pt.z += pt.vz * clampedDt;
        pt.ang += pt.spin * clampedDt;
        const gz = ctx.terrainZ(pt.x, pt.y) + 0.08;
        if (pt.z < gz) {
          pt.z = gz;
          pt.vz = abs(pt.vz) * 0.25;
          pt.vx *= 0.72;
          pt.vy *= 0.72;
        }
        meshDirty = true;
        active = true;
      }

      if (hooks.onAfterStep) hooks.onAfterStep(clampedDt);
      if (meshDirty) rebuildDynamicMesh();
      if (hudDirty) updateHud();
      return active;
    }

    function rebuildDynamicMesh() {
      meshDirty = false;
      let totalVerts = 0;
      for (const e of dynamicEntries) {
        totalVerts += e.shapeType === 'sphere' ? SPHERE_VERTS.length : BOX_VERTS.length;
      }
      totalVerts += particles.length * OCTA_VERTS.length;

      if (totalVerts === 0) {
        dynFloatCount = 0;
        dynVertCount = 0;
        return;
      }

      ensureDynCapacity(totalVerts);
      let fi = 0;
      let ni = 0;
      const out = dynVerts;
      const nout = dynNormals;

      for (const e of dynamicEntries) {
        const b = e.body;
        const px = b.position.x, py = b.position.y, pz = b.position.z;
        const m = quatToMat3(b.quaternion, tmpMat);
        const hx = e.hx, hy = e.hy, hz = e.hz;
        const cr = e.rgb[0], cg = e.rgb[1], cb = e.rgb[2];
        const matId = e.matId;
        const tmpl = e.shapeType === 'sphere' ? SPHERE_VERTS : BOX_VERTS;

        for (let k = 0; k < tmpl.length; k++) {
          const v = tmpl[k];
          const lx = v[0] * hx, ly = v[1] * hy, lz = v[2] * hz;
          const wx = px + m[0] * lx + m[1] * ly + m[2] * lz;
          const wy = py + m[3] * lx + m[4] * ly + m[5] * lz;
          const wz = pz + m[6] * lx + m[7] * ly + m[8] * lz;

          const nx = m[0] * v[3] + m[1] * v[4] + m[2] * v[5];
          const ny = m[3] * v[3] + m[4] * v[4] + m[5] * v[5];
          const nz = m[6] * v[3] + m[7] * v[4] + m[8] * v[5];

          const ndotl = nx * SUN_X + ny * SUN_Y + nz * SUN_Z;
          const shade = max(0.56, min(1.12, 0.76 + 0.30 * ndotl));

          out[fi++] = wx;
          out[fi++] = wy;
          out[fi++] = wz;
          out[fi++] = min(1, cr * shade);
          out[fi++] = min(1, cg * shade);
          out[fi++] = min(1, cb * shade);
          out[fi++] = 0;
          out[fi++] = 0;
          out[fi++] = matId;

          nout[ni++] = Math.round(nx * 127);
          nout[ni++] = Math.round(ny * 127);
          nout[ni++] = Math.round(nz * 127);
        }
      }

      // Render particles as spinning octahedra
      for (const pt of particles) {
        const fade = 1 - pt.age / pt.life;
        const sc = pt.size * (0.45 + 0.85 * fade);
        const ca = cos(pt.ang), sa = sin(pt.ang);
        for (let k = 0; k < OCTA_VERTS.length; k++) {
          const v = OCTA_VERTS[k];
          const rx = (v[0] * ca - v[1] * sa) * sc;
          const ry = (v[0] * sa + v[1] * ca) * sc;
          const rz = v[2] * sc;
          const nx = v[3] * ca - v[4] * sa;
          const ny = v[3] * sa + v[4] * ca;
          const nz = v[5];
          const shade = 0.8 + 0.25 * (nx * SUN_X + ny * SUN_Y + nz * SUN_Z);
          out[fi++] = pt.x + rx;
          out[fi++] = pt.y + ry;
          out[fi++] = pt.z + rz;
          out[fi++] = min(1, pt.r * shade);
          out[fi++] = min(1, pt.g * shade);
          out[fi++] = min(1, pt.b * shade);
          out[fi++] = 0;
          out[fi++] = 0;
          out[fi++] = -260;

          nout[ni++] = Math.round(nx * 127);
          nout[ni++] = Math.round(ny * 127);
          nout[ni++] = Math.round(nz * 127);
        }
      }

      dynFloatCount = fi;
      dynVertCount = fi / 9;
    }

    function stopMapLoop() {
      if (mapRaf) {
        cancelAnimationFrame(mapRaf);
        mapRaf = 0;
      }
    }

    function wakeLoop() {
      if (ctx.isWalkActive()) {
        ctx.requestWalk();
        return;
      }
      if (mapRaf) return;
      lastMapTime = performance.now();
      const tick = (now) => {
        mapRaf = 0;
        if (ctx.isWalkActive()) return;
        const dt = min(0.05, max(0.001, (now - lastMapTime) / 1000));
        lastMapTime = now;
        const active = step(dt);
        ctx.paintMap();
        if (active) mapRaf = requestAnimationFrame(tick);
      };
      mapRaf = requestAnimationFrame(tick);
    }

    function updateHud() {
      hudDirty = false;
      if (hooks.onHudUpdate) {
        hooks.onHudUpdate();
        return;
      }
      if (typeof document === 'undefined') return;
      const statsEl = document.getElementById('walkPhysStats');
      if (statsEl) {
        statsEl.textContent = `cannon-es · 刚体 ${dynamicEntries.length} · 碰撞 ${collisionCount}`;
      }
      const mapStatsEl = document.getElementById('mapPhysStats');
      if (mapStatsEl) {
        mapStatsEl.textContent = `物理刚体 ${dynamicEntries.length} · 碰撞 ${collisionCount}`;
      }
    }

    function setTool(tool) {
      currentTool = tool;
      if (typeof document === 'undefined') return;
      for (const el of document.querySelectorAll('[data-phys-tool]')) {
        el.classList.toggle('on', el.dataset.physTool === tool);
      }
    }

    function toggleWalkMode(force) {
      modeActive = force !== undefined ? !!force : !modeActive;
      if (typeof document === 'undefined') return modeActive;
      const btn = document.getElementById('walkPhysBtn');
      const bar = document.getElementById('walkPhysBar');
      const dot = document.getElementById('walkDot');
      if (btn) {
        btn.classList.toggle('on', modeActive);
        btn.setAttribute('aria-pressed', String(modeActive));
      }
      if (bar) bar.hidden = !modeActive;
      if (dot) dot.classList.toggle('physAim', modeActive);
      return modeActive;
    }

    function toggleMapMode(force) {
      mapModeActive = force !== undefined ? !!force : !mapModeActive;
      if (typeof document === 'undefined') return mapModeActive;
      const btn = document.getElementById('mapPhysBtn');
      const bar = document.getElementById('mapPhysBar');
      if (btn) {
        btn.classList.toggle('on', mapModeActive);
        btn.setAttribute('aria-pressed', String(mapModeActive));
      }
      if (bar) bar.hidden = !mapModeActive;
      return mapModeActive;
    }

    // Execute current tool from First-Person camera
    function triggerWalkTool(eyePos, dir) {
      if (!available || !world) return;
      const dl = hypot(dir[0], dir[1], dir[2]) || 1;
      const dx = dir[0] / dl, dy = dir[1] / dl, dz = dir[2] / dl;
      const spawnPos = [eyePos[0] + dx * 2.1, eyePos[1] + dy * 2.1, eyePos[2] + dz * 2.1];

      if (currentTool === 'ball') {
        fireBall(spawnPos, [dx, dy, dz], 46, { radius: 0.72, mass: 110, color: 0x35444d });
      } else if (currentTool === 'explosive') {
        fireBall(spawnPos, [dx, dy, dz], 58, {
          kind: 'explosive',
          radius: 0.68, mass: 85, color: 0xd94326, matId: -260,
          explosive: true, blastRadius: 34, blastForce: 1050
        });
      } else if (currentTool === 'meteor') {
        const tx = eyePos[0] + dx * 42;
        const ty = eyePos[1] + dy * 42;
        const tz = ctx.terrainZ(tx, ty);
        const startPos = [tx - dx * 22, ty - dy * 22, tz + 68];
        const aimDir = [tx - startPos[0], ty - startPos[1], tz - startPos[2]];
        fireBall(startPos, aimDir, 72, {
          kind: 'boulder',
          radius: 2.35, mass: 950, color: 0x8f4326, matId: 768,
          explosive: true, blastRadius: 46, blastForce: 1650, damageScale: 2.2
        });
      } else if (currentTool === 'crate') {
        spawnCrate(spawnPos[0], spawnPos[1], spawnPos[2], 1.65, null, [dx * 18, dy * 18, dz * 18 + 3]);
      } else if (currentTool === 'stack') {
        const tx = eyePos[0] + dx * 9;
        const ty = eyePos[1] + dy * 9;
        spawnCrateStack(tx, ty);
      } else if (currentTool === 'blast') {
        const tx = eyePos[0] + dx * 12;
        const ty = eyePos[1] + dy * 12;
        const tz = max(ctx.terrainZ(tx, ty) + 1, eyePos[2] + dz * 12);
        blastWave(tx, ty, tz, 28, 720);
      }
    }

    // Execute current tool from 3D Overview Map click at world point (x, y, targetZ)
    function triggerMapTool(x, y, hitPlace, targetZ) {
      if (!available || !world) return;
      const gz = ctx.terrainZ(x, y);
      const topZ = Number.isFinite(targetZ) ? targetZ : (hitPlace ? hitPlace.ground + hitPlace.z : gz);

      if (currentTool === 'ball') {
        // Launch heavy cannonball arcing from above onto clicked point
        const startX = x - 34, startY = y + 26, startZ = topZ + 38;
        const vx = (x - startX) * 1.45, vy = (y - startY) * 1.45, vz = (topZ - startZ) * 1.1;
        fireBall([startX, startY, startZ], [vx, vy, vz], hypot(vx, vy, vz), { radius: 1.35, mass: 260, color: 0x35444d });
      } else if (currentTool === 'explosive') {
        const startX = x - 28, startY = y + 22, startZ = topZ + 44;
        const vx = (x - startX) * 1.85, vy = (y - startY) * 1.85, vz = (topZ - 2 - startZ) * 1.45;
        fireBall([startX, startY, startZ], [vx, vy, vz], hypot(vx, vy, vz), {
          kind: 'explosive',
          radius: 1.25, mass: 180, color: 0xe04628, matId: -260,
          explosive: true, blastRadius: 42, blastForce: 1350
        });
      } else if (currentTool === 'meteor') {
        const startX = x - 18, startY = y + 14, startZ = topZ + 82;
        const vx = (x - startX) * 1.5, vy = (y - startY) * 1.5, vz = (topZ - startZ) * 1.4;
        fireBall([startX, startY, startZ], [vx, vy, vz], hypot(vx, vy, vz), {
          kind: 'boulder',
          radius: 3.1, mass: 1400, color: 0x994224, matId: 768,
          explosive: true, blastRadius: 56, blastForce: 2100, damageScale: 2.6
        });
      } else if (currentTool === 'crate') {
        spawnCrate(x, y, topZ + 12, 3.2);
      } else if (currentTool === 'stack') {
        spawnCrateStack(x, y, Number.isFinite(targetZ) ? targetZ : gz, 3, 4, 2.4);
      } else if (currentTool === 'blast') {
        blastWave(x, y, topZ + 1.5, 42, 1100);
      }
    }

    return {
      available,
      CANNON,
      hooks,
      initCampus,
      step,
      wakeLoop,
      stopMapLoop,
      hasActiveBodies,
      fireBall,
      spawnCrate,
      spawnCrateStack,
      blastWave,
      spawnParticles,
      clearDynamic,
      addDynamicEntry,
      removeDynamicAt,
      removeBuildingColliders,
      addBuildingBody,
      replaceBuildingCollider,
      syncPlayer,
      hidePlayer,
      resolvePlayerStep,
      supportZ,
      setTool,
      toggleWalkMode,
      toggleMapMode,
      triggerWalkTool,
      triggerMapTool,
      updateHud,
      get world() { return world; },
      get buildingBodies() { return buildingBodies; },
      get dynamicEntries() { return dynamicEntries; },
      get dynVerts() { return dynVerts; },
      get dynNormals() { return dynNormals; },
      get dynFloatCount() { return dynFloatCount; },
      get dynVertCount() { return dynVertCount; },
      get modeActive() { return modeActive; },
      get mapModeActive() { return mapModeActive; },
      get currentTool() { return currentTool; },
      get collisionCount() { return collisionCount; },
      get materials() { return { groundMat, buildingMat, projectileMat, crateMat, playerMat }; },
      hexToRgb
    };
  }

  global.CampusPhysics = { create };
})(typeof window !== 'undefined' ? window : globalThis);
