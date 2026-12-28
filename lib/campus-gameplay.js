/*!
 * HFUT-3D v2.0 — Creative Physics Arsenal, Bullet-Time & 3 Playable Modes
 * 7 Creative Tools:
 *   1. Charged AP Cannon (hold to charge + live 3D parabolic ballistic trajectory preview)
 *   2. Remote C4 Demolition (stick blinking C4 charges on pillars + sequential 0.14s detonation)
 *   3. 3D Plasma Laser Plane Slicer (rotatable holographic cut plane slices buildings in half)
 *   4. Gravity Singularity Black Hole (orbital debris vortex -> supernova blast)
 *   5. Grapple Winch Tether & Gravity Gun (levitate/fling rubble OR anchor high-tension pull cables)
 *   6. Orbital Meteor & Wrecking Ball Pendulum + Seismic Campus Quake
 *   7. Giant Physics Domino Chain & Climbable Crate Pyramid Builder
 * 3 Playable Modes:
 *   - Free Sandbox ('sandbox')
 *   - Precision Demolition Missions ('precision') — per-campus engineered target + no-collateral challenge!
 *   - 60s Chain-Reaction Rampage ('rampage') — timed arcade combo multiplier score attack!
 */
(function (global) {
  'use strict';

  const { sin, cos, abs, min, max, hypot, sqrt, floor, round, PI } = Math;
  const RAD = PI / 180;

  const TOOL_META = {
    cannon:      { key: '1', name: '蓄力穿甲炮', short: '穿甲炮', tip: '点按速射 · 按住蓄力并显示3D弹道抛物线' },
    c4:          { key: '2', name: '遥控 C4 爆破', short: '遥控C4', tip: '点击柱子/墙面粘附 C4 · 按 V / 右键 / 引爆按钮依次起爆' },
    laser:       { key: '3', name: '激光切面刀', short: '激光切', tip: '按 Z / 滚轮 / 切角按钮旋转切面 · 点击斜切整栋大楼' },
    singularity: { key: '4', name: '引力黑洞', short: '黑洞', tip: '投放引力奇点将建筑撕裂卷入轨道，蓄能后超新星爆发' },
    grapple:     { key: '5', name: '绞盘索/重力枪', short: '重力索', tip: '对碎片点击悬浮并抛射 · 对建筑连点两点拉设高压绞盘索' },
    meteor:      { key: '6', name: '陨石/摆锤', short: '陨石锤', tip: '主开火召唤天降陨石 · 按 V / 次按钮投放巨型拆迁摆锤' },
    domino:      { key: '7', name: '多米诺工坊', short: '多米诺', tip: '一键铺设10块巨型多米诺骨牌 · 按 C 堆叠可攀爬箱塔' }
  };

  // Curated per-campus precision engineering demolition missions
  const PRECISION_MISSIONS = [
    {
      campusIdx: 0,
      title: '屯溪路 · 主楼精密定向爆破',
      targetName: '主教学楼',
      protectNames: ['东教学楼', '西教学楼'],
      targetPct: 68,
      maxCollateralPct: 12,
      maxActions: 8,
      hint: '推荐用 [2] 遥控C4 贴在主楼底层承重柱上依次引爆，或用 [3] 激光斜切！严禁误伤东/西教学楼'
    },
    {
      campusIdx: 1,
      title: '翡翠湖 · 双塔零误伤拆迁',
      targetName: '翡翠科教楼A座',
      protectNames: ['翡翠科教楼B座'],
      targetPct: 68,
      maxCollateralPct: 12,
      maxActions: 8,
      hint: '精准拆毁「翡翠科教楼A座」≥68%，切勿波及紧邻的「翡翠科教楼B座」！'
    },
    {
      campusIdx: 2,
      title: '宣城 · 湖畔图书馆爆破工程',
      targetName: '图书馆',
      protectNames: ['行政楼', '教学楼'],
      targetPct: 68,
      maxCollateralPct: 15,
      maxActions: 8,
      hint: '将「图书馆」精准拆毁 ≥68%，注意控制爆破半径保护周边楼宇！'
    },
    {
      campusIdx: 3,
      title: '六安路 · 老教学楼历史拆解',
      targetName: '原教学楼',
      protectNames: ['原图书馆'],
      targetPct: 68,
      maxCollateralPct: 15,
      maxActions: 8,
      hint: '精准拆毁「原教学楼」≥68%，确保「原图书馆」完好无损！'
    }
  ];

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  function create(physics, destruction, audio, ctx) {
    const PROTO = physics.PROTO;

    // Planted remote C4 charges
    const c4Charges = [];
    const detonateQueue = [];
    let nextDetonateAt = 0;

    // Charge-to-fire AP Cannon state
    let charging = false;
    let chargeVal = 0;
    let chargeOrigin = null;
    let chargeDir = null;

    // Laser Plane Slicer angle presets (degrees tilt around camera view axis)
    const LASER_ANGLES = [0, 32, -32, 55, -55];
    let laserAngleIdx = 1; // Default dramatic 32° diagonal slice!
    let laserFlashTimer = 0;
    let lastLaserPlane = null;

    // Grapple anchor A pending state
    let pendingAnchor = null;

    // Playable Game Mode state
    let gameMode = 'sandbox'; // 'sandbox' | 'precision' | 'rampage'
    const precision = {
      active: false,
      mission: null,
      targetRec: null,
      protectRecs: [],
      actionsUsed: 0,
      status: 'idle', // 'idle' | 'playing' | 'won' | 'failed'
      rank: '',
      failReason: ''
    };
    const rampage = {
      active: false,
      timeLeft: 60,
      score: 0,
      combo: 1,
      comboTimer: 0,
      chainCount: 0,
      bestScore: 0,
      finished: false
    };
    try {
      rampage.bestScore = Number(localStorage.getItem('hfut3d_rampage_best') || 0) || 0;
    } catch {}

    // Helper: compute orthonormal plane vectors for the current laser angle & player look direction
    function computeLaserBasis(dir) {
      const dl = hypot(dir[0], dir[1], dir[2]) || 1;
      const fx = dir[0] / dl, fy = dir[1] / dl, fz = dir[2] / dl;
      // Camera right vector
      let rx = -fy, ry = fx, rz = 0;
      const rl = hypot(rx, ry);
      if (rl > 0.01) { rx /= rl; ry /= rl; } else { rx = 1; ry = 0; }
      // Camera up vector = cross(right, forward) -> ensure +Z upward
      let ux = ry * fz - rz * fy;
      let uy = rz * fx - rx * fz;
      let uz = rx * fy - ry * fx;
      if (uz < 0) { ux = -ux; uy = -uy; uz = -uz; }
      const ul = hypot(ux, uy, uz) || 1;
      ux /= ul; uy /= ul; uz /= ul;

      const tilt = LASER_ANGLES[laserAngleIdx] * RAD;
      const ct = cos(tilt), st = sin(tilt);
      // Plane normal (tilted up vector)
      const nx = ux * ct + rx * st;
      const ny = uy * ct + ry * st;
      const nz = uz * ct + rz * st;
      // Plane span U (tilted right vector)
      const tx = rx * ct - ux * st;
      const ty = ry * ct - uy * st;
      const tz = rz * ct - uz * st;
      return {
        normal: [nx, ny, nz],
        spanU: [tx, ty, tz],
        spanV: [fx, fy, fz],
        angleDeg: LASER_ANGLES[laserAngleIdx]
      };
    }

    // Unified aim raycast combining Rapier3D bodies/cells + HTML building geometry + terrain
    function aimHit(origin, dir, maxDist = 280) {
      const dl = hypot(dir[0], dir[1], dir[2]) || 1;
      const nd = [dir[0] / dl, dir[1] / dl, dir[2] / dl];

      // 1. Rapier3D raycast (hits buildings, structural cells, dynamic rubble, terrain!)
      const rHit = physics.raycastWorld ? physics.raycastWorld(origin, nd, maxDist) : null;
      // 2. Precise triangle mesh raycast for exact building place identification
      const mHit = ctx.raycastSurface ? ctx.raycastSurface(origin, nd, maxDist) : null;

      if (mHit && (!rHit || mHit.dist <= rHit.dist + 1.2)) {
        return {
          point: mHit.point,
          normal: rHit ? rHit.normal : [-nd[0], -nd[1], max(0.2, -nd[2])],
          dist: mHit.dist,
          place: mHit.place,
          placeId: mHit.place ? ctx.parentSite(mHit.place).id : null,
          entry: null
        };
      }
      if (rHit) {
        const meta = rHit.meta || {};
        return {
          point: rHit.point,
          normal: rHit.normal,
          dist: rHit.dist,
          place: meta.place || null,
          placeId: meta.placeId != null ? meta.placeId : null,
          entry: meta.entry || null
        };
      }
      // Fallback: terrain raycast
      const fallbackPt = ctx.raycastWalk ? ctx.raycastWalk(origin, nd) : null;
      if (fallbackPt) {
        return {
          point: fallbackPt,
          normal: [0, 0, 1],
          dist: hypot(fallbackPt[0] - origin[0], fallbackPt[1] - origin[1], fallbackPt[2] - origin[2]),
          place: null,
          placeId: null,
          entry: null
        };
      }
      return null;
    }

    function recordActionUsed() {
      if (gameMode === 'precision' && precision.status === 'playing') {
        precision.actionsUsed++;
        evaluatePrecisionState();
      }
    }

    // ================= TOOL 1: CHARGED AP CANNON =================
    function beginCharge(origin, dir) {
      if (!physics.available) return;
      charging = true;
      chargeVal = 0.28;
      chargeOrigin = origin;
      chargeDir = dir;
      updateChargeHud();
      physics.wakeLoop();
    }

    function updateChargeAim(origin, dir) {
      chargeOrigin = origin;
      chargeDir = dir;
    }

    function releaseCharge(origin, dir) {
      const power = charging ? clamp(chargeVal, 0.32, 1.0) : 0.42;
      charging = false;
      chargeVal = 0;
      updateChargeHud();
      fireCannon(origin || chargeOrigin, dir || chargeDir, power);
    }

    function cancelCharge() {
      if (!charging) return;
      charging = false;
      chargeVal = 0;
      updateChargeHud();
    }

    function fireCannon(origin, dir, power = 0.55) {
      if (!physics.available || !origin || !dir) return null;
      const dl = hypot(dir[0], dir[1], dir[2]) || 1;
      const dx = dir[0] / dl, dy = dir[1] / dl, dz = dir[2] / dl;
      const speed = 56 + power * 68;
      const radius = 0.62 + power * 0.58;
      const mass = 120 + power * 420;
      const isOvercharged = power > 0.72;

      const entry = physics.spawnBody({
        protoId: PROTO.SPHERE,
        pos: [origin[0] + dx * 2.4, origin[1] + dy * 2.4, origin[2] + dz * 2.4],
        vel: [dx * speed, dy * speed, dz * speed + (1.6 - power * 0.8)],
        sx: radius, sy: radius, sz: radius,
        mass,
        color: isOvercharged ? 0xff7028 : 0x35434c,
        emissive: isOvercharged ? 1.15 : 0.15,
        kind: 'cannonball',
        damageScale: 1.2 + power * 1.9,
        explosive: isOvercharged,
        blastRadius: isOvercharged ? 16 + power * 8 : 0,
        blastDamage: isOvercharged ? 175 + power * 95 : 0,
        blastForce: isOvercharged ? 980 : 0,
        ccd: true,
        canSleep: false,
        linearDamping: 0.015,
        restitution: 0.35,
        forceThreshold: 25,
        maxAge: 18
      });

      // Muzzle flash & smoke puff
      const mx = origin[0] + dx * 2.0, my = origin[1] + dy * 2.0, mz = origin[2] + dz * 2.0;
      physics.spawnParticles(mx, my, mz, isOvercharged ? 14 : 7, 0xffaa38, { kind: 1, speed: 9, size: 0.9, life: 0.28, gravityScale: 0 });
      physics.spawnParticles(mx, my, mz, 8, 0xc8c4be, { kind: 0, speed: 5, size: 1.1, life: 0.75, alpha: 0.36 });
      audio.playCannonFire(power);
      destruction.addShake(0.10 + power * 0.16);
      recordActionUsed();
      return entry;
    }

    // ================= TOOL 2: REMOTE SEQUENTIAL C4 =================
    function plantC4At(point, normal, placeId) {
      if (!physics.available) return null;
      const nx = normal[0], ny = normal[1], nz = normal[2];
      // Orient C4 brick so its blinking LED points outward along surface normal
      let q = { x: 0, y: 0, z: 0, w: 1 };
      if (abs(nz) < 0.92) {
        const ax = -ny, ay = nx;
        const al = hypot(ax, ay) || 1;
        const ang = Math.acos(clamp(nz, -1, 1));
        q = physics.axisAngleToQuat(ax / al, ay / al, 0, ang);
      }
      const px = point[0] + nx * 0.35;
      const py = point[1] + ny * 0.35;
      const pz = point[2] + nz * 0.35;
      const vis = physics.addStaticVisual({
        tag: 'c4',
        placeId: placeId ?? -1,
        protoId: PROTO.C4,
        x: px, y: py, z: pz,
        sx: 0.72, sy: 0.72, sz: 0.72,
        qx: q.x, qy: q.y, qz: q.z, qw: q.w,
        rgb: [0.95, 0.16, 0.12],
        emissive: 1.4,
        phase: c4Charges.length * 1.1
      });
      c4Charges.push({ pos: [px, py, pz], placeId, vis });
      audio.playC4Plant();
      physics.spawnParticles(px, py, pz, 5, 0xff4538, { kind: 2, speed: 4, size: 0.35, life: 0.35 });
      recordActionUsed();
      updateC4Hud();
      ctx.toastWalk(`已布设第 ${c4Charges.length} 枚遥控 C4 · 按 V / 右键 / 引爆键依次起爆`, 1700);
      physics.wakeLoop();
      return vis;
    }

    function detonateAllC4() {
      if (!c4Charges.length) {
        ctx.toastWalk('当前未布设 C4 · 先点击建筑柱子或墙面贴装 C4', 1500);
        return false;
      }
      const count = c4Charges.length;
      while (c4Charges.length) detonateQueue.push(c4Charges.shift());
      nextDetonateAt = 0; // First charge blows immediately, rest every 0.15s!
      updateC4Hud();
      ctx.toastWalk(`正在按序列依次起爆 ${count} 枚 C4！`, 1800);
      physics.wakeLoop();
      return true;
    }

    function clearAllC4() {
      for (const c of c4Charges) physics.removeStaticVisual(c.vis);
      for (const c of detonateQueue) physics.removeStaticVisual(c.vis);
      c4Charges.length = 0;
      detonateQueue.length = 0;
      updateC4Hud();
    }

    // ================= TOOL 3: 3D PLASMA LASER PLANE SLICER =================
    function cycleLaserAngle(stepDir = 1) {
      laserAngleIdx = (laserAngleIdx + stepDir + LASER_ANGLES.length) % LASER_ANGLES.length;
      const deg = LASER_ANGLES[laserAngleIdx];
      const label = deg === 0 ? '水平 0°' : (deg > 0 ? `右斜 +${deg}°` : `左斜 ${deg}°`);
      ctx.toastWalk(`激光切割面角度：${label}`, 1200);
      updateToolSubHud();
      if (ctx.isWalkActive()) ctx.requestWalk();
      return deg;
    }

    function fireLaserSlice(origin, dir, targetPoint = null, targetPlaceId = null) {
      if (!physics.available) return false;
      let hitPt = targetPoint, placeId = targetPlaceId;
      if (!hitPt || placeId == null) {
        const hit = aimHit(origin, dir, 240);
        if (!hit || hit.placeId == null) {
          ctx.toastWalk('请将激光切面瞄准建筑物后触发切割', 1500);
          return false;
        }
        hitPt = hit.point;
        placeId = hit.placeId;
      }
      const basis = computeLaserBasis(dir);
      const ok = destruction.sliceBuildingByPlane(placeId, hitPt, basis.normal);
      if (ok) {
        lastLaserPlane = { point: hitPt, basis };
        laserFlashTimer = 0.42;
        recordActionUsed();
        ctx.toastWalk(`等离子切面刀已沿 ${basis.angleDeg}° 切开建筑！`, 1600);
        physics.wakeLoop();
      }
      return ok;
    }

    // ================= TOOL 4: GRAVITY SINGULARITY BLACK HOLE =================
    function fireSingularity(origin, dir, targetPoint = null) {
      if (!physics.available) return false;
      let pt = targetPoint;
      if (!pt) {
        const hit = aimHit(origin, dir, 220);
        if (hit) {
          pt = [hit.point[0], hit.point[1], max(ctx.terrainZ(hit.point[0], hit.point[1]) + 11, hit.point[2] + 6)];
        } else {
          const dl = hypot(dir[0], dir[1], dir[2]) || 1;
          pt = [origin[0] + (dir[0] / dl) * 38, origin[1] + (dir[1] / dl) * 38, max(ctx.terrainZ(origin[0], origin[1]) + 14, origin[2] + (dir[2] / dl) * 38)];
        }
      } else {
        pt = [pt[0], pt[1], max(ctx.terrainZ(pt[0], pt[1]) + 13, pt[2] + 6)];
      }
      physics.spawnSingularity(pt[0], pt[1], pt[2], 58, 3.2);
      audio.playBlackHole('vortex');
      recordActionUsed();
      ctx.toastWalk('引力黑洞已展开！3.2 秒后超新星逆向爆发！', 2200);
      return true;
    }

    // ================= TOOL 5: GRAPPLE WINCH & GRAVITY GUN =================
    function triggerGrapple(origin, dir, targetPoint = null, targetPlaceId = null) {
      if (!physics.available) return false;
      // 1. If already holding an object with Gravity Gun -> FLING IT!
      if (physics.grabbedEntry) {
        physics.throwGrabbed(dir, 64);
        audio.playCannonFire(0.65);
        ctx.toastWalk('重力枪高速抛射！', 1100);
        recordActionUsed();
        return true;
      }

      // 2. Try grabbing a nearby dynamic rubble slab / crate with Gravity Gun (walk mode)
      if (origin && dir && !targetPoint) {
        const grabbed = physics.tryGrabBody(origin, dir, 44);
        if (grabbed) {
          audio.playGrapple();
          ctx.toastWalk('重力枪已抓取残骸 · 再次点击高速抛射，按 V 放下', 1800);
          return true;
        }
      }

      // 3. Otherwise place Winch Tether Anchor A -> Anchor B!
      let anchor = null;
      if (targetPoint) {
        anchor = { pos: targetPoint, placeId: targetPlaceId };
      } else {
        const hit = aimHit(origin, dir, 220);
        if (!hit) { ctx.toastWalk('请瞄准建筑或地面设置绞盘锚点', 1400); return false; }
        anchor = { pos: hit.point, placeId: hit.placeId, entry: hit.entry };
      }

      if (!pendingAnchor) {
        pendingAnchor = anchor;
        audio.playGrapple();
        ctx.toastWalk('绞盘锚点 A 已锁定 · 请瞄准另一座建筑或地面点击拉设高压绞盘索', 2000);
        physics.wakeLoop();
      } else {
        physics.addTether(pendingAnchor, anchor, 1350, 6.0);
        pendingAnchor = null;
        audio.playGrapple();
        recordActionUsed();
        ctx.toastWalk('高压物理绞盘索已收紧拉扯！', 1700);
      }
      return true;
    }

    // ================= TOOL 6: ORBITAL METEOR & WRECKING BALL PENDULUM =================
    function fireMeteor(origin, dir, targetPoint = null) {
      if (!physics.available) return null;
      let pt = targetPoint;
      if (!pt) {
        const hit = aimHit(origin, dir, 260);
        if (hit) pt = hit.point;
        else {
          const dl = hypot(dir[0], dir[1], dir[2]) || 1;
          pt = [origin[0] + (dir[0] / dl) * 55, origin[1] + (dir[1] / dl) * 55, ctx.terrainZ(origin[0], origin[1])];
        }
      }
      const spawnZ = pt[2] + 92;
      const sx = pt[0] - 22 + (Math.random() - 0.5) * 10;
      const sy = pt[1] - 18 + (Math.random() - 0.5) * 10;
      const dx = pt[0] - sx, dy = pt[1] - sy, dz = pt[2] - spawnZ;
      const dl = hypot(dx, dy, dz) || 1;
      const spd = 76;

      const meteor = physics.spawnBody({
        protoId: PROTO.SPHERE,
        pos: [sx, sy, spawnZ],
        vel: [(dx / dl) * spd, (dy / dl) * spd, (dz / dl) * spd],
        angVel: [3, -4, 2],
        sx: 3.6, sy: 3.6, sz: 3.6,
        mass: 2600,
        color: 0xff6222,
        emissive: 1.5,
        kind: 'boulder',
        damageScale: 2.8,
        explosive: true,
        blastRadius: 34,
        blastDamage: 320,
        blastForce: 1550,
        ccd: true,
        canSleep: false,
        linearDamping: 0.005,
        maxAge: 22
      });
      physics.spawnParticles(sx, sy, spawnZ, 18, 0xff8830, { kind: 1, speed: 12, size: 3.0, life: 0.85, gravityScale: 0 });
      audio.playCannonFire(1.0);
      recordActionUsed();
      ctx.toastWalk('天降炽热陨石已锁定坠落！', 1600);
      return meteor;
    }

    function fireWreckingBall(origin, dir, targetPoint = null) {
      if (!physics.available) return null;
      let pt = targetPoint;
      let approach = dir ? [dir[0], dir[1]] : [1, 0];
      if (!pt) {
        const hit = aimHit(origin, dir, 180);
        if (hit) pt = hit.point;
        else pt = [origin[0] + dir[0] * 32, origin[1] + dir[1] * 32, origin[2] + 8];
      }
      const ball = physics.spawnWreckingPendulum([pt[0], pt[1], max(ctx.terrainZ(pt[0], pt[1]) + 6, pt[2])], approach);
      if (ball) {
        audio.playGrapple();
        recordActionUsed();
        ctx.toastWalk('巨型高空钢球摆锤已释放撞击！', 1700);
      }
      return ball;
    }

    function triggerQuake(centerPos = null) {
      if (!physics.available) return;
      const pPos = centerPos || (ctx.getPlayerPos ? ctx.getPlayerPos() : null) || [ctx.getCampus().w * 0.5, ctx.getCampus().h * 0.5, 0];
      physics.triggerSeismicQuake(pPos[0], pPos[1], 280, 4.2, 1.15);
      audio.playQuake();
      destruction.addShake(0.85);
      recordActionUsed();
      ctx.toastWalk('全校区 7.5 级地震波扩散中！高层建筑产生剧烈共振！', 2400);
    }

    // ================= TOOL 7: DOMINO CHAIN & CLIMBABLE CRATE PYRAMID =================
    function spawnDominoChain(startPos, forwardDir, count = 10) {
      if (!physics.available) return;
      const fl = hypot(forwardDir[0], forwardDir[1]) || 1;
      const fx = forwardDir[0] / fl, fy = forwardDir[1] / fl;
      const yaw = Math.atan2(fy, fx);
      const q = physics.axisAngleToQuat(0, 0, 1, yaw);
      const spacing = 3.2;

      for (let i = 0; i < count; i++) {
        const x = startPos[0] + fx * (4.2 + i * spacing);
        const y = startPos[1] + fy * (4.2 + i * spacing);
        const gz = ctx.terrainZ(x, y);
        const hueCol = [0xd8623e, 0xe2983b, 0x4ca68a, 0x4a7fb5, 0x8d63a8][i % 5];
        const b = physics.spawnBody({
          protoId: PROTO.CRATE,
          pos: [x, y, gz + 3.05],
          quat: q,
          sx: 0.48, sy: 1.65, sz: 3.0,
          vel: i === 0 ? [fx * 9.5, fy * 9.5, 0.5] : [0, 0, 0], // First slab tips automatically!
          mass: 110,
          color: hueCol,
          kind: 'crate',
          damageScale: 1.25,
          useCuboid: true,
          friction: 0.55,
          restitution: 0.22
        });
        if (i === 0 && b) {
          b.rb.applyTorqueImpulse({ x: -fy * 220, y: fx * 220, z: 0 }, true);
        }
      }
      audio.playMaterialImpact('concrete', 0.55);
      ctx.toastWalk(`已铺设 ${count} 块巨型多米诺骨牌并推倒首牌！`, 1800);
    }

    function spawnCratePyramid(cx, cy) {
      if (!physics.available) return;
      const gz = ctx.terrainZ(cx, cy);
      const sz = 0.85; // half-extent -> 1.7m wooden crates (easy to jump/climb!)
      const layers = [
        [[-sz * 2.1, 0], [0, 0], [sz * 2.1, 0], [-sz * 1.05, sz * 2.1], [sz * 1.05, sz * 2.1]],
        [[-sz * 1.05, sz * 0.6], [sz * 1.05, sz * 0.6], [0, sz * 1.9]],
        [[0, sz * 1.0]]
      ];
      for (let row = 0; row < layers.length; row++) {
        for (const [ox, oy] of layers[row]) {
          physics.spawnBody({
            protoId: PROTO.CRATE,
            pos: [cx + ox, cy + oy, gz + sz + row * (sz * 2.02) + 0.08],
            sx: sz, sy: sz, sz: sz,
            mass: 36,
            color: row === 2 ? 0xd98a3c : 0xc0935d,
            kind: 'crate',
            useCuboid: true,
            friction: 0.72,
            restitution: 0.12
          });
        }
      }
      audio.playMaterialImpact('brick', 0.45);
      ctx.toastWalk('已在前方搭建 3 层可攀爬物理木箱塔！', 1600);
    }

    // ================= UNIFIED PRIMARY / SECONDARY TRIGGERS =================
    function fireWalkPrimary(origin, dir, holdPower = null) {
      const tool = physics.currentTool;
      if (tool === 'cannon') return fireCannon(origin, dir, holdPower ?? 0.5);
      if (tool === 'c4') {
        const hit = aimHit(origin, dir, 180);
        if (!hit) { ctx.toastWalk('请瞄准建筑柱子或墙面贴装 C4', 1300); return null; }
        return plantC4At(hit.point, hit.normal, hit.placeId);
      }
      if (tool === 'laser') return fireLaserSlice(origin, dir);
      if (tool === 'singularity') return fireSingularity(origin, dir);
      if (tool === 'grapple') return triggerGrapple(origin, dir);
      if (tool === 'meteor') return fireMeteor(origin, dir);
      if (tool === 'domino') return spawnDominoChain([origin[0], origin[1]], [dir[0], dir[1]], 10);
      return null;
    }

    function fireWalkSecondary(origin, dir) {
      const tool = physics.currentTool;
      if (c4Charges.length > 0 && (tool === 'c4' || tool !== 'grapple')) {
        return detonateAllC4();
      }
      if (tool === 'laser') return cycleLaserAngle(1);
      if (tool === 'grapple') {
        if (physics.grabbedEntry) { physics.releaseGrabbed(); ctx.toastWalk('已放下物体', 900); return true; }
        if (pendingAnchor) { pendingAnchor = null; ctx.toastWalk('已取消绞盘锚点', 900); return true; }
        return false;
      }
      if (tool === 'meteor') return fireWreckingBall(origin, dir);
      if (tool === 'domino') {
        const fl = hypot(dir[0], dir[1]) || 1;
        return spawnCratePyramid(origin[0] + (dir[0] / fl) * 7, origin[1] + (dir[1] / fl) * 7);
      }
      return detonateAllC4();
    }

    function fireMapClick(wx, wy, wz, place, camDir) {
      const tool = physics.currentTool;
      const placeId = place ? ctx.parentSite(place).id : null;
      const pt = [wx, wy, wz];
      const approach = camDir || [0, -1, -0.8];

      if (tool === 'cannon') {
        const origin = [wx - approach[0] * 55, wy - approach[1] * 55, wz - approach[2] * 55 + 16];
        const dir = [wx - origin[0], wy - origin[1], wz - origin[2]];
        return fireCannon(origin, dir, 0.85);
      }
      if (tool === 'c4') return plantC4At(pt, [0, 0, 1], placeId);
      if (tool === 'laser') {
        if (placeId == null) { ctx.toastWalk('请点击一座建筑进行 3D 激光斜切', 1500); return false; }
        return fireLaserSlice([wx, wy, wz + 20], [1, 0.4, 0], pt, placeId);
      }
      if (tool === 'singularity') return fireSingularity(null, null, pt);
      if (tool === 'grapple') return triggerGrapple(null, null, pt, placeId);
      if (tool === 'meteor') return fireMeteor(null, null, pt);
      if (tool === 'domino') return spawnDominoChain([wx, wy], [1, 0], 10);
      return null;
    }

    // ================= 3 PLAYABLE MODES (SANDBOX / PRECISION / RAMPAGE) =================
    function setGameMode(mode) {
      if (!['sandbox', 'precision', 'rampage'].includes(mode)) return;
      gameMode = mode;
      precision.active = false;
      precision.status = 'idle';
      rampage.active = false;
      rampage.finished = false;

      for (const el of document.querySelectorAll('[data-game-mode]')) {
        el.classList.toggle('on', el.dataset.gameMode === mode);
      }

      if (mode === 'sandbox') {
        updateModeHud();
        ctx.toastWalk('自由沙盒模式 · 7 大创意工具 + 子弹时间 + 地震波任意畅玩', 2200);
        return;
      }

      // Reset campus cleanly when entering Precision or Rampage!
      destruction.rebuildAll();
      clearAllC4();
      pendingAnchor = null;

      if (mode === 'precision') {
        startPrecisionMission();
      } else if (mode === 'rampage') {
        startRampage();
      }
    }

    function startPrecisionMission() {
      const ci = ctx.getCampusIndex();
      const base = PRECISION_MISSIONS[ci] || PRECISION_MISSIONS[0];
      // Find target & protected building records in current campus
      let targetRec = null;
      const protectRecs = [];
      for (const rec of destruction.buildings.values()) {
        if (rec.name === base.targetName) targetRec = rec;
        else if (base.protectNames.includes(rec.name)) protectRecs.push(rec);
      }
      if (!targetRec) {
        // Fallback to largest building in campus
        let bestVol = 0;
        for (const rec of destruction.buildings.values()) {
          const v = rec.bw * rec.bl * rec.bh;
          if (v > bestVol) { bestVol = v; targetRec = rec; }
        }
      }
      precision.active = true;
      precision.mission = base;
      precision.targetRec = targetRec;
      precision.protectRecs = protectRecs;
      precision.actionsUsed = 0;
      precision.status = 'playing';
      precision.rank = '';
      precision.failReason = '';

      physics.setTool('c4');
      updateModeHud();
      ctx.toastWalk(`定向爆破任务启动：${base.hint}`, 3600);
    }

    function evaluatePrecisionState() {
      if (gameMode !== 'precision' || !precision.active || precision.status !== 'playing') return;
      const m = precision.mission;
      const targetPct = precision.targetRec ? round(precision.targetRec.destroyedRatio * 100) : 0;
      let maxCollat = 0, hurtName = '';
      for (const pr of precision.protectRecs) {
        const pct = round(pr.destroyedRatio * 100);
        if (pct > maxCollat) { maxCollat = pct; hurtName = pr.name; }
      }
      if (maxCollat >= m.maxCollateralPct) {
        precision.status = 'failed';
        precision.failReason = `误伤保护建筑「${hurtName}」(${maxCollat}%)`;
        ctx.toastWalk(`任务失败：${precision.failReason} · 点击「重建」重试`, 3600);
      } else if (targetPct >= m.targetPct) {
        precision.status = 'won';
        precision.rank = (precision.actionsUsed <= 4 && maxCollat === 0) ? 'S 级传奇爆破师'
          : (precision.actionsUsed <= m.maxActions && maxCollat <= 4) ? 'A 级高级工程师'
            : 'B 级爆破合格';
        ctx.toastWalk(`定向爆破成功！评级：${precision.rank}（目标毁损 ${targetPct}%，误伤 ${maxCollat}%）`, 4200);
      }
      updateModeHud();
    }

    function startRampage() {
      rampage.active = true;
      rampage.timeLeft = 60.0;
      rampage.score = 0;
      rampage.combo = 1;
      rampage.comboTimer = 0;
      rampage.chainCount = 0;
      rampage.finished = false;
      physics.setTool('cannon');
      updateModeHud();
      ctx.toastWalk('60 秒连锁拆迁狂潮开始！引发建筑连锁倒塌叠高倍率！', 2800);
      physics.wakeLoop();
    }

    // Listen to Destruction Engine progress & chain-reaction events!
    destruction.listeners.onBuildingProgress = (rec) => {
      if (gameMode === 'precision') evaluatePrecisionState();
      if (gameMode === 'rampage' && rampage.active && !rampage.finished) {
        rampage.score += round(45 * rampage.combo);
        if (rec.destroyed) {
          rampage.score += round(650 * rampage.combo);
          rampage.combo = min(8, rampage.combo + 1);
          rampage.comboTimer = 6.5;
        }
        updateModeHud();
      }
    };

    destruction.listeners.onChainHit = (rec, cellsHit) => {
      if (gameMode === 'rampage' && rampage.active && !rampage.finished) {
        rampage.chainCount++;
        rampage.combo = min(8, rampage.combo + 1);
        rampage.comboTimer = 7.0;
        rampage.score += round(cellsHit * 120 * rampage.combo);
        ctx.toastWalk(`连锁倒塌命中「${rec.name}」！倍率 ×${rampage.combo}`, 1400);
        updateModeHud();
      }
    };

    // ================= PER-FRAME UPDATE & 3D FX PREVIEW PACKING =================
    physics.hooks.onAfterStep = (dt, rawDt) => {
      // 1. Update AP Cannon charge bar
      if (charging) {
        chargeVal = clamp(chargeVal + rawDt * 0.72, 0, 1);
        updateChargeHud();
      }

      // 2. Process sequential C4 detonation queue (0.14s staggered boom!)
      if (detonateQueue.length > 0) {
        nextDetonateAt -= dt;
        if (nextDetonateAt <= 0) {
          const c = detonateQueue.shift();
          physics.removeStaticVisual(c.vis);
          destruction.detonate(c.pos[0], c.pos[1], c.pos[2], 21, 275, 1180);
          nextDetonateAt = 0.14;
        }
      }

      // 3. Decay laser flash visual
      if (laserFlashTimer > 0) laserFlashTimer = max(0, laserFlashTimer - rawDt);

      // 4. Update 60s Chain-Reaction Rampage clock & combo decay
      if (gameMode === 'rampage' && rampage.active && !rampage.finished) {
        rampage.timeLeft = max(0, rampage.timeLeft - rawDt);
        if (rampage.comboTimer > 0) {
          rampage.comboTimer -= rawDt;
          if (rampage.comboTimer <= 0) rampage.combo = 1;
        }
        if (rampage.timeLeft <= 0) {
          rampage.finished = true;
          rampage.active = false;
          if (rampage.score > rampage.bestScore) {
            rampage.bestScore = rampage.score;
            try { localStorage.setItem('hfut3d_rampage_best', String(rampage.bestScore)); } catch {}
          }
          ctx.toastWalk(`时间到！最终得分 ${rampage.score}（历史最高 ${rampage.bestScore}）`, 4500);
        }
        updateModeHud();
      }
    };

    // Pack live 3D aiming previews into physics FX buffer!
    physics.hooks.onPackFx = (playerAim) => {
      // A. Charged AP Cannon 3D Parabolic Trajectory Arc Preview!
      if (charging && chargeOrigin && chargeDir) {
        const dl = hypot(chargeDir[0], chargeDir[1], chargeDir[2]) || 1;
        const dx = chargeDir[0] / dl, dy = chargeDir[1] / dl, dz = chargeDir[2] / dl;
        const spd = 56 + chargeVal * 68;
        let px = chargeOrigin[0] + dx * 2.4;
        let py = chargeOrigin[1] + dy * 2.4;
        let pz = chargeOrigin[2] + dz * 2.4;
        let vx = dx * spd, vy = dy * spd, vz = dz * spd + (1.6 - chargeVal * 0.8);
        const stepT = 0.08;
        const col = chargeVal > 0.72 ? [1.0, 0.36, 0.14, 0.90] : [1.0, 0.78, 0.24, 0.78];

        for (let s = 0; s < 20; s++) {
          const nx = px + vx * stepT;
          const ny = py + vy * stepT;
          const nz = pz + vz * stepT - 0.5 * 17.8 * stepT * stepT;
          vz -= 17.8 * stepT;
          physics.addFxRibbon([px, py, pz], [nx, ny, nz], 0.14 + chargeVal * 0.12, col);
          const gz = ctx.terrainZ(nx, ny);
          if (nz <= gz + 0.2) {
            physics.addFxRing(nx, ny, gz, 2.2 + chargeVal * 2.8, 0.45, col, 24);
            break;
          }
          px = nx; py = ny; pz = nz;
        }
      }

      // B. 3D Holographic Rotating Laser Slice Plane Reticle (when Laser Slicer active in Walk mode)
      if (physics.modeActive && physics.currentTool === 'laser' && playerAim) {
        const hit = aimHit(playerAim.eye, playerAim.dir, 140);
        if (hit && hit.placeId != null) {
          const basis = computeLaserBasis(playerAim.dir);
          drawLaserPlaneFx(hit.point, basis, [0.16, 0.92, 1.0, 0.34], [1.0, 0.52, 0.18, 0.85], 11);
        }
      }

      // C. Post-slice glowing molten laser flash!
      if (laserFlashTimer > 0 && lastLaserPlane) {
        const a = clamp(laserFlashTimer / 0.42, 0, 1);
        drawLaserPlaneFx(lastLaserPlane.point, lastLaserPlane.basis, [1.0, 0.48, 0.12, a * 0.55], [1.0, 0.92, 0.52, a * 0.95], 18);
      }

      // D. Pending Grapple Anchor A live targeting cable
      if (pendingAnchor && playerAim) {
        const target = [
          playerAim.eye[0] + playerAim.dir[0] * 14,
          playerAim.eye[1] + playerAim.dir[1] * 14,
          playerAim.eye[2] + playerAim.dir[2] * 14
        ];
        physics.addFxRibbon(pendingAnchor.pos, target, 0.16, [1.0, 0.82, 0.22, 0.65]);
      }
    };

    function drawLaserPlaneFx(center, basis, fillRgba, borderRgba, halfSize) {
      const u = basis.spanU, v = basis.spanV;
      const p0 = [center[0] - u[0] * halfSize - v[0] * halfSize, center[1] - u[1] * halfSize - v[1] * halfSize, center[2] - u[2] * halfSize - v[2] * halfSize];
      const p1 = [center[0] + u[0] * halfSize - v[0] * halfSize, center[1] + u[1] * halfSize - v[1] * halfSize, center[2] + u[2] * halfSize - v[2] * halfSize];
      const p2 = [center[0] + u[0] * halfSize + v[0] * halfSize, center[1] + u[1] * halfSize + v[1] * halfSize, center[2] + u[2] * halfSize + v[2] * halfSize];
      const p3 = [center[0] - u[0] * halfSize + v[0] * halfSize, center[1] - u[1] * halfSize + v[1] * halfSize, center[2] - u[2] * halfSize + v[2] * halfSize];
      physics.addFxQuad(p0, p1, p2, p3, fillRgba);
      physics.addFxRibbon(p0, p1, 0.22, borderRgba);
      physics.addFxRibbon(p1, p2, 0.22, borderRgba);
      physics.addFxRibbon(p2, p3, 0.22, borderRgba);
      physics.addFxRibbon(p3, p0, 0.22, borderRgba);
    }

    function hasLiveFxPreview() {
      return charging || detonateQueue.length > 0 || laserFlashTimer > 0 || !!pendingAnchor ||
        (physics.modeActive && physics.currentTool === 'laser') ||
        (gameMode === 'rampage' && rampage.active);
    }

    // ================= HUD SYNCHRONIZATION =================
    function updateChargeHud() {
      const wrap = document.getElementById('walkChargeWrap');
      const fill = document.getElementById('walkChargeFill');
      if (!wrap || !fill) return;
      wrap.hidden = !charging;
      if (charging) {
        fill.style.transform = `scaleX(${clamp(chargeVal, 0, 1)})`;
        fill.style.background = chargeVal > 0.72 ? '#ff552b' : '#f7b731';
      }
    }

    function updateC4Hud() {
      const n = c4Charges.length;
      for (const b of document.querySelectorAll('[data-detonate-btn]')) {
        b.hidden = n === 0;
        b.textContent = `引爆 C4 (${n})`;
      }
    }

    function updateToolSubHud() {
      const deg = LASER_ANGLES[laserAngleIdx];
      for (const b of document.querySelectorAll('[data-laser-rot]')) {
        b.hidden = physics.currentTool !== 'laser';
        b.textContent = `切角 ${deg}°`;
      }
      for (const b of document.querySelectorAll('[data-wreck-btn]')) {
        b.hidden = physics.currentTool !== 'meteor';
      }
    }

    function updateModeHud() {
      const card = document.getElementById('gameModeHud');
      if (!card) return;
      const visible = (physics.modeActive || physics.mapModeActive) && gameMode !== 'sandbox';
      card.hidden = !visible;
      if (!visible) return;

      const titleEl = document.getElementById('gmTitle');
      const bodyEl = document.getElementById('gmBody');
      const badgeEl = document.getElementById('gmBadge');
      if (!titleEl || !bodyEl || !badgeEl) return;

      if (gameMode === 'precision' && precision.mission) {
        const m = precision.mission;
        const tPct = precision.targetRec ? round(precision.targetRec.destroyedRatio * 100) : 0;
        let maxCol = 0;
        for (const pr of precision.protectRecs) maxCol = max(maxCol, round(pr.destroyedRatio * 100));
        titleEl.textContent = m.title;
        if (precision.status === 'won') {
          badgeEl.textContent = precision.rank;
          badgeEl.className = 'gmBadge win';
          bodyEl.textContent = `目标毁损 ${tPct}% · 误伤 ${maxCol}% · 消耗 ${precision.actionsUsed} 次`;
        } else if (precision.status === 'failed') {
          badgeEl.textContent = '任务失败';
          badgeEl.className = 'gmBadge fail';
          bodyEl.textContent = precision.failReason + ' · 点「重建」重试';
        } else {
          badgeEl.textContent = `${tPct}% / ${m.targetPct}%`;
          badgeEl.className = 'gmBadge';
          bodyEl.textContent = `目标「${precision.targetRec ? precision.targetRec.name : m.targetName}」· 误伤上限 ${maxCol}/${m.maxCollateralPct}% · 动作 ${precision.actionsUsed}`;
        }
      } else if (gameMode === 'rampage') {
        titleEl.textContent = '60秒连锁拆迁狂潮';
        if (rampage.finished) {
          badgeEl.textContent = `总分 ${rampage.score}`;
          badgeEl.className = 'gmBadge win';
          bodyEl.textContent = `连锁触发 ${rampage.chainCount} 次 · 历史最高 ${rampage.bestScore}`;
        } else {
          badgeEl.textContent = `${rampage.timeLeft.toFixed(1)}s · ×${rampage.combo}`;
          badgeEl.className = rampage.combo >= 3 ? 'gmBadge hot' : 'gmBadge';
          bodyEl.textContent = `得分 ${rampage.score} · 连锁 ${rampage.chainCount} · 最高 ${rampage.bestScore}`;
        }
      }
    }

    const origSetTool = physics.setTool;
    physics.setTool = (tool) => {
      cancelCharge();
      if (tool !== 'grapple') pendingAnchor = null;
      origSetTool(tool);
      updateToolSubHud();
      if (ctx.isWalkActive()) ctx.requestWalk();
    };

    physics.hooks.onModeChange = () => {
      cancelCharge();
      updateToolSubHud();
      updateC4Hud();
      updateModeHud();
    };

    // Reset gameplay state whenever campus resets or rebuilds
    const origReset = physics.hooks.onCampusReset;
    physics.hooks.onCampusReset = (solids) => {
      cancelCharge();
      clearAllC4();
      pendingAnchor = null;
      laserFlashTimer = 0;
      if (origReset) origReset(solids);
      if (gameMode === 'precision') startPrecisionMission();
      else if (gameMode === 'rampage') startRampage();
      else updateModeHud();
    };

    function onRebuild() {
      cancelCharge();
      clearAllC4();
      pendingAnchor = null;
      laserFlashTimer = 0;
      if (gameMode === 'precision') startPrecisionMission();
      else if (gameMode === 'rampage') startRampage();
      else updateModeHud();
    }

    function toggleBulletTime() {
      const ts = physics.cycleTimeScale();
      audio.setTimeScale(ts);
      audio.playTimeShift(ts < 0.9);
      const label = ts < 0.08 ? '0.05× 超级子弹时间' : ts < 0.5 ? '0.18× 电影慢动作' : '1.0× 正常流速';
      ctx.toastWalk(`时间流速：${label}`, 1500);
      return ts;
    }

    return {
      TOOL_META,
      beginCharge,
      updateChargeAim,
      releaseCharge,
      cancelCharge,
      fireWalkPrimary,
      fireWalkSecondary,
      fireMapClick,
      detonateAllC4,
      cycleLaserAngle,
      fireWreckingBall,
      triggerQuake,
      spawnDominoChain,
      spawnCratePyramid,
      setGameMode,
      toggleBulletTime,
      hasLiveFxPreview,
      onRebuild,
      updateModeHud,
      updateToolSubHud,
      updateC4Hud,
      get gameMode() { return gameMode; },
      get charging() { return charging; },
      get c4Count() { return c4Charges.length; },
      get laserAngleDeg() { return LASER_ANGLES[laserAngleIdx]; },
      get precision() { return precision; },
      get rampage() { return rampage; }
    };
  }

  global.CampusGameplay = { create, TOOL_META };
})(typeof window !== 'undefined' ? window : globalThis);
