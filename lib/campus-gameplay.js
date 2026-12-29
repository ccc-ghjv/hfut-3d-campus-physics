/*!
 * HFUT-3D v3.0 — Anime-Grade Cursed Energy & Spatial Destruction Arsenal
 * 7 Iconic Anime-Inspired Skills:
 *   1. 虚式·「茈」 (Hollow Purple) — Hold to converge Lapse Blue + Reversal Red -> piercing spatial erasure orb!
 *   2. 术式反转·「赫」 (Reversal Red) — Plant pulsing crimson energy seals -> sequential repulsive shockwaves!
 *   3. 切断世界之斩 (World-Cutting Slash) — Rotatable spatial rift -> impact frame + 0.16s pause -> intact diagonal slide collapse!
 *   4. 术式顺转·「苍」 (Lapse Blue · Max) — Cobalt lightning gravity vortex tearing facades into orbit -> implosion!
 *   5. 念力·万象天引 (Telekinesis / Tether) — Levitate & fling rubble slabs OR link structures with cursed tension chains!
 *   6. 灶·「开」 / 天碍震星 (Fuga / Meteor & Pendulum) — Blazing flame meteor strike + colossal iron wrecking pendulum!
 *   7. 领域展开·「伏魔御厨子」 (Malevolent Shrine) — Open 160m crimson domain raining hundreds of 解/捌 slashes!
 * Global Ultimates:
 *   - T: 领域展开·「无量空处」 (Unlimited Void Bullet-Time 1.0× / 0.18× / 0.05×)
 *   - Quake: 地鸣·「空裂」 (Atmosphere-Cracking Tremor Shockwave)
 *   - C: 物理工坊 (Giant Domino Chain & Climbable Crate Pyramid)
 */
(function (global) {
  'use strict';

  const { sin, cos, abs, min, max, hypot, sqrt, floor, round, PI } = Math;
  const RAD = PI / 180;

  const TOOL_META = {
    cannon:      { key: '1', name: '虚式·「茈」', short: '虚式·茈', tip: '点按瞬发 · 长按左键/Q 融合「苍」与「赫」释放 200% 贯穿空间抹除波' },
    c4:          { key: '2', name: '术式反转·「赫」', short: '反转·赫', tip: '点击承重柱烙印赤红咒核 · 按 V / 右键 /「解放·赫」依次斥力引爆' },
    laser:       { key: '3', name: '切断世界之斩', short: '世界斩', tip: '按 Z / 滚轮旋转空间裂隙角度 · 斩出无视距离的空间断层让整楼斜滑崩塌' },
    singularity: { key: '4', name: '术式顺转·「苍」', short: '顺转·苍', tip: '最大输出负无穷引力涡流，扯碎楼宇卷入深蓝轨道后空间内爆' },
    grapple:     { key: '5', name: '万象天引', short: '万象天引', tip: '点击残骸念力浮空并高速抛射 · 连点两处建筑架设高压「束缚咒锁」' },
    meteor:      { key: '6', name: '灶·「开」', short: '灶·开', tip: '召唤苍穹赤炎天碍震星轰落 · 按 V /「巨神铁锤」甩出高空拆迁钢球' },
    domino:      { key: '7', name: '伏魔御厨子', short: '伏魔御厨子', tip: '开放式领域展开！160米血色结界狂降百道「解」「捌」空间斩击（C 键建多米诺/箱塔）' }
  };

  const PRECISION_MISSIONS = [
    {
      campusIdx: 0,
      title: '屯溪路 · 主楼精密定向拆解',
      targetName: '主教学楼',
      protectNames: ['东教学楼', '西教学楼'],
      targetPct: 68,
      maxCollateralPct: 12,
      maxActions: 8,
      hint: '推荐用 [2] 反转·赫 贴装主楼底层承重柱依次解放，或用 [3] 世界斩 斜切！严禁误伤东/西教学楼'
    },
    {
      campusIdx: 1,
      title: '翡翠湖 · 双塔零误伤精准斩断',
      targetName: '翡翠科教楼A座',
      protectNames: ['翡翠科教楼B座'],
      targetPct: 68,
      maxCollateralPct: 12,
      maxActions: 8,
      hint: '精准拆毁「翡翠科教楼A座」≥68%，切勿波及紧邻的「翡翠科教楼B座」！'
    },
    {
      campusIdx: 2,
      title: '宣城 · 湖畔书苑精密爆破',
      targetName: '图书馆',
      protectNames: ['行政楼', '教学楼'],
      targetPct: 68,
      maxCollateralPct: 15,
      maxActions: 8,
      hint: '将「图书馆」精准拆毁 ≥68%，注意控制术式波及范围！'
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

  // Trigger dramatic non-blocking anime VFX overlay (Impact Frame, Calligraphy Cut-In, Domain Filter, Air Crack!)
  function triggerAnimeFx(kind, title, sub, themeColor) {
    if (ctxRef && ctxRef.triggerAnimeFx) ctxRef.triggerAnimeFx(kind, title, sub, themeColor);
  }
  let ctxRef = null;

  function create(physics, destruction, audio, ctx) {
    ctxRef = ctx;
    const PROTO = physics.PROTO;

    const c4Charges = [];
    const detonateQueue = [];
    let nextDetonateAt = 0;

    let charging = false;
    let chargeVal = 0;
    let chargeStartedAt = 0;
    let chargeOrigin = null;
    let chargeDir = null;

    const LASER_ANGLES = [0, 32, -32, 55, -55];
    let laserAngleIdx = 1;
    let laserFlashTimer = 0;
    let lastLaserPlane = null;

    let pendingAnchor = null;

    let gameMode = 'sandbox';
    const precision = {
      active: false, mission: null, targetRec: null, protectRecs: [],
      actionsUsed: 0, status: 'idle', rank: '', failReason: ''
    };
    const rampage = {
      active: false, timeLeft: 60, score: 0, combo: 1, comboTimer: 0,
      chainCount: 0, bestScore: 0, finished: false
    };
    try {
      rampage.bestScore = Number(localStorage.getItem('hfut3d_rampage_best') || 0) || 0;
    } catch {}

    function computeLaserBasis(dir) {
      const dl = hypot(dir[0], dir[1], dir[2]) || 1;
      const fx = dir[0] / dl, fy = dir[1] / dl, fz = dir[2] / dl;
      let rx = -fy, ry = fx, rz = 0;
      const rl = hypot(rx, ry);
      if (rl > 0.01) { rx /= rl; ry /= rl; } else { rx = 1; ry = 0; }
      let ux = ry * fz - rz * fy;
      let uy = rz * fx - rx * fz;
      let uz = rx * fy - ry * fx;
      if (uz < 0) { ux = -ux; uy = -uy; uz = -uz; }
      const ul = hypot(ux, uy, uz) || 1;
      ux /= ul; uy /= ul; uz /= ul;

      const tilt = LASER_ANGLES[laserAngleIdx] * RAD;
      const ct = cos(tilt), st = sin(tilt);
      return {
        normal: [ux * ct + rx * st, uy * ct + ry * st, uz * ct + rz * st],
        spanU: [rx * ct - ux * st, ry * ct - uy * st, rz * ct - uz * st],
        spanV: [fx, fy, fz],
        angleDeg: LASER_ANGLES[laserAngleIdx]
      };
    }

    function aimHit(origin, dir, maxDist = 280) {
      const dl = hypot(dir[0], dir[1], dir[2]) || 1;
      const nd = [dir[0] / dl, dir[1] / dl, dir[2] / dl];
      const rHit = physics.raycastWorld ? physics.raycastWorld(origin, nd, maxDist) : null;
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
      const fallbackPt = ctx.raycastWalk ? ctx.raycastWalk(origin, nd) : null;
      if (fallbackPt) {
        return {
          point: fallbackPt,
          normal: [0, 0, 1],
          dist: hypot(fallbackPt[0] - origin[0], fallbackPt[1] - origin[1], fallbackPt[2] - origin[2]),
          place: null, placeId: null, entry: null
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

    // ================= SKILL 1: 虚式·「茈」 (HOLLOW PURPLE) =================
    function beginCharge(origin, dir) {
      if (!physics.available) return;
      charging = true;
      chargeVal = 0.22;
      chargeStartedAt = performance.now();
      chargeOrigin = origin;
      chargeDir = dir;
      if (audio.playVoice) audio.playVoice('purple_charge', { cooldownMs: 450 });
      updateChargeHud();
      physics.wakeLoop();
    }

    function updateChargeAim(origin, dir) {
      chargeOrigin = origin;
      chargeDir = dir;
    }

    function releaseCharge(origin, dir) {
      const heldMs = charging ? (performance.now() - chargeStartedAt) : 0;
      const power = charging ? clamp(chargeVal, 0.35, 1.0) : 0.65;
      charging = false;
      chargeVal = 0;
      updateChargeHud();
      fireHollowPurple(origin || chargeOrigin, dir || chargeDir, power, heldMs >= 260);
    }

    function cancelCharge() {
      if (!charging) return;
      charging = false;
      chargeVal = 0;
      updateChargeHud();
    }

    function fireHollowPurple(origin, dir, power = 0.72, spokeCharge = false) {
      if (!physics.available || !origin || !dir) return null;
      const is200 = power >= 0.70;
      const hp = physics.spawnHollowPurple(origin, dir, power);
      audio.playHollowPurple(power);
      if (audio.playVoice) {
        audio.playVoice(spokeCharge ? 'purple_release' : 'purple_full', { cooldownMs: 220, fadePrev: 0.03 });
      }
      destruction.addShake(is200 ? 0.78 : 0.42);
      physics.triggerHitstop(is200 ? 0.045 : 0.02);
      triggerAnimeFx(
        is200 ? 'impact-purple' : 'cutin',
        is200 ? '虚式 · 「茈」 200%' : '虚式 · 「茈」',
        '顺转「苍」× 反转「赫」· 假想质量空间抹除',
        '#c24dff'
      );
      recordActionUsed();
      return hp;
    }

    // ================= SKILL 2: 术式反转·「赫」 (REVERSAL RED SEALS) =================
    function plantRedSealAt(point, normal, placeId) {
      if (!physics.available) return null;
      const nx = normal[0], ny = normal[1], nz = normal[2];
      let q = { x: 0, y: 0, z: 0, w: 1 };
      if (abs(nz) < 0.92) {
        const ax = -ny, ay = nx, al = hypot(ax, ay) || 1;
        q = physics.axisAngleToQuat(ax / al, ay / al, 0, Math.acos(clamp(nz, -1, 1)));
      }
      const px = point[0] + nx * 0.42, py = point[1] + ny * 0.42, pz = point[2] + nz * 0.42;
      const vis = physics.addStaticVisual({
        tag: 'c4',
        placeId: placeId ?? -1,
        protoId: PROTO.SPHERE,
        x: px, y: py, z: pz,
        sx: 0.72, sy: 0.72, sz: 0.72,
        qx: q.x, qy: q.y, qz: q.z, qw: q.w,
        rgb: [1.0, 0.14, 0.22],
        emissive: 2.2,
        faceTypeOverride: 4,
        phase: c4Charges.length * 1.1
      });
      c4Charges.push({ pos: [px, py, pz], placeId, vis });
      audio.playC4Plant();
      if (c4Charges.length === 1 && audio.playVoice) audio.playVoice('red', { cooldownMs: 2600 });
      physics.spawnShockwave(px, py, pz, 0.5, 4.5, 0.35, [1.0, 0.18, 0.28, 0.92], [nx, ny, nz]);
      physics.spawnParticles(px, py, pz, 8, 0xff2840, { kind: 4, speed: 6, size: 0.95, life: 0.45, gravityScale: 0 });
      recordActionUsed();
      updateC4Hud();
      ctx.toastWalk(`已烙印第 ${c4Charges.length} 枚「赫」赤红咒核 · 按 V / 右键 /「解放·赫」依次斥力爆破`, 1700);
      physics.wakeLoop();
      return vis;
    }

    function detonateAllC4() {
      if (!c4Charges.length) {
        ctx.toastWalk('当前尚未烙印「赫」咒核 · 点击建筑承重柱布设', 1500);
        return false;
      }
      const count = c4Charges.length;
      while (c4Charges.length) detonateQueue.push(c4Charges.shift());
      nextDetonateAt = 0;
      updateC4Hud();
      if (audio.playVoice) audio.playVoice('red', { cooldownMs: 400 });
      triggerAnimeFx('cutin', '术式反转 · 「赫」', `解放 ${count} 枚赤红斥力核 · 连环爆碎`, '#ff2e44');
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

    // ================= SKILL 3: 切断世界之斩 (WORLD-CUTTING SLASH) =================
    function cycleLaserAngle(stepDir = 1) {
      laserAngleIdx = (laserAngleIdx + stepDir + LASER_ANGLES.length) % LASER_ANGLES.length;
      const deg = LASER_ANGLES[laserAngleIdx];
      const label = deg === 0 ? '水平断界 0°' : (deg > 0 ? `右斜斩 +${deg}°` : `左斜斩 ${deg}°`);
      ctx.toastWalk(`空间斩切面倾角：${label}`, 1200);
      updateToolSubHud();
      if (ctx.isWalkActive()) ctx.requestWalk();
      return deg;
    }

    function fireWorldSlash(origin, dir, targetPoint = null, targetPlaceId = null) {
      if (!physics.available) return false;
      let hitPt = targetPoint, placeId = targetPlaceId;
      if (!hitPt || placeId == null) {
        const hit = aimHit(origin, dir, 260);
        if (!hit || hit.placeId == null) {
          ctx.toastWalk('请将空间裂隙瞄准建筑物后释放「切断世界之斩」', 1500);
          return false;
        }
        hitPt = hit.point;
        placeId = hit.placeId;
      }
      const basis = computeLaserBasis(dir);
      const ok = destruction.sliceBuildingByPlane(placeId, hitPt, basis.normal, false);
      if (ok) {
        lastLaserPlane = { point: hitPt, basis };
        laserFlashTimer = 0.48;
        physics.triggerHitstop(0.055); // Crisp anime impact freeze!
        if (audio.playVoice) audio.playVoice('slash', { cooldownMs: 320 });
        triggerAnimeFx('impact-slash', '切断世界之斩', `扩张术式 · 空间断裂倾角 ${basis.angleDeg}°`, '#ff2238');
        recordActionUsed();
        physics.wakeLoop();
      }
      return ok;
    }

    // ================= SKILL 4: 术式顺转·「苍」 (LAPSE BLUE · MAXIMUM OUTPUT) =================
    function fireLapseBlue(origin, dir, targetPoint = null) {
      if (!physics.available) return false;
      let pt = targetPoint;
      if (!pt) {
        const hit = aimHit(origin, dir, 220);
        if (hit) pt = [hit.point[0], hit.point[1], max(ctx.terrainZ(hit.point[0], hit.point[1]) + 12, hit.point[2] + 6)];
        else {
          const dl = hypot(dir[0], dir[1], dir[2]) || 1;
          pt = [origin[0] + (dir[0] / dl) * 38, origin[1] + (dir[1] / dl) * 38, max(ctx.terrainZ(origin[0], origin[1]) + 14, origin[2] + (dir[2] / dl) * 38)];
        }
      } else {
        pt = [pt[0], pt[1], max(ctx.terrainZ(pt[0], pt[1]) + 13, pt[2] + 6)];
      }
      physics.spawnSingularity(pt[0], pt[1], pt[2], 62, 3.2);
      audio.playBlackHole('vortex');
      if (audio.playVoice) audio.playVoice('blue', { cooldownMs: 500 });
      triggerAnimeFx('cutin', '术式顺转 · 「苍」', '最大输出 · 负无穷空间收敛', '#1fa8ff');
      recordActionUsed();
      return true;
    }

    // ================= SKILL 5: 万象天引 (TELEKINESIS & CURSED TETHER) =================
    function triggerGrapple(origin, dir, targetPoint = null, targetPlaceId = null) {
      if (!physics.available) return false;
      if (physics.grabbedEntry) {
        physics.throwGrabbed(dir, 68);
        audio.playCannonFire(0.8);
        if (audio.playVoice) audio.playVoice('shinra', { cooldownMs: 450 });
        triggerAnimeFx('cutin', '神罗天征 · 抛射', '高速念力斥力投掷', '#4ce0ff');
        recordActionUsed();
        return true;
      }

      if (origin && dir && !targetPoint) {
        const grabbed = physics.tryGrabBody(origin, dir, 48);
        if (grabbed) {
          audio.playGrapple();
          if (audio.playVoice) audio.playVoice('bansho', { cooldownMs: 650 });
          ctx.toastWalk('万象天引已念力锁控残骸 · 再次点击高速抛射，按 V 解除', 1800);
          return true;
        }
      }

      let anchor = null;
      if (targetPoint) {
        anchor = { pos: targetPoint, placeId: targetPlaceId };
      } else {
        const hit = aimHit(origin, dir, 220);
        if (!hit) { ctx.toastWalk('请瞄准建筑或残骸释放「万象天引」', 1400); return false; }
        anchor = { pos: hit.point, placeId: hit.placeId, entry: hit.entry };
      }

      if (!pendingAnchor) {
        pendingAnchor = anchor;
        audio.playGrapple();
        if (audio.playVoice) audio.playVoice('bansho', { cooldownMs: 1200 });
        ctx.toastWalk('束缚咒锁锚点 A 已锁定 · 点击另一处建筑架设高压拉力锁链', 2000);
        physics.wakeLoop();
      } else {
        physics.addTether(pendingAnchor, anchor, 1450, 6.0);
        pendingAnchor = null;
        audio.playGrapple();
        if (audio.playVoice) audio.playVoice('bansho', { cooldownMs: 650 });
        triggerAnimeFx('cutin', '万象天引 · 束缚咒锁', '双锚高压空间拉扯撕裂', '#ffb830');
        recordActionUsed();
      }
      return true;
    }

    // ================= SKILL 6: 灶·「开」 / 天碍震星 & 巨神摆锤 =================
    function fireFugaMeteor(origin, dir, targetPoint = null) {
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
      const sx = pt[0] - 24 + (Math.random() - 0.5) * 10;
      const sy = pt[1] - 18 + (Math.random() - 0.5) * 10;
      const dx = pt[0] - sx, dy = pt[1] - sy, dz = pt[2] - spawnZ;
      const dl = hypot(dx, dy, dz) || 1;
      const spd = 82;

      const meteor = physics.spawnBody({
        protoId: PROTO.SPHERE,
        pos: [sx, sy, spawnZ],
        vel: [(dx / dl) * spd, (dy / dl) * spd, (dz / dl) * spd],
        angVel: [3, -4, 2],
        sx: 3.8, sy: 3.8, sz: 3.8,
        mass: 2600,
        color: 0xff5a18,
        emissive: 2.2,
        faceTypeOverride: 4,
        kind: 'boulder',
        damageScale: 2.9,
        explosive: true,
        blastRadius: 36,
        blastDamage: 340,
        blastForce: 1650,
        ccd: true,
        canSleep: false,
        linearDamping: 0.005,
        maxAge: 22
      });
      physics.spawnSlashFX([sx, sy, spawnZ], [pt[0], pt[1], pt[2] + 6], 2.2, 0.55, [0.1, 0.02, 0.0, 0.5], [1.0, 0.48, 0.12, 0.95]);
      physics.spawnParticles(sx, sy, spawnZ, 20, 0xff7820, { kind: 1, speed: 14, size: 3.8, life: 0.9, gravityScale: 0 });
      audio.playCannonFire(1.0);
      if (audio.playVoice) audio.playVoice('fuga', { cooldownMs: 450 });
      triggerAnimeFx('cutin', '■ · 灶 · 「开」', '苍穹烈焰天碍震星降临', '#ff6418');
      recordActionUsed();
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
        triggerAnimeFx('cutin', '巨神斩铁摆锤', '高空万钧铁球钟摆强拆', '#f5a623');
        recordActionUsed();
      }
      return ball;
    }

    // ================= SKILL 7: 领域展开·「伏魔御厨子」 (MALEVOLENT SHRINE!) =================
    function fireMalevolentShrine(origin, dir, targetPoint = null) {
      if (!physics.available) return null;
      let pt = targetPoint;
      if (!pt) {
        const hit = aimHit(origin, dir, 220);
        if (hit) pt = hit.point;
        else {
          const dl = hypot(dir[0], dir[1], dir[2]) || 1;
          pt = [origin[0] + (dir[0] / dl) * 48, origin[1] + (dir[1] / dl) * 48, ctx.terrainZ(origin[0], origin[1])];
        }
      }
      const shrine = physics.spawnMalevolentShrine(pt[0], pt[1], pt[2], 155, 4.6);
      audio.playMalevolentShrine();
      if (audio.playVoice) audio.playVoice('shrine', { cooldownMs: 800 });
      destruction.addShake(0.85);
      triggerAnimeFx('domain-shrine', '領域展開 · 伏魔御厨子', '开放式百米血色领域 · 「解」「捌」连斩万物', '#ff1e32');
      recordActionUsed();
      return shrine;
    }

    // ================= GLOBAL ULTIMATE: 地鸣·「震震空裂」 (AIR-CRACK TREMOR) =================
    function triggerQuake(centerPos = null) {
      if (!physics.available) return;
      const pPos = centerPos || (ctx.getPlayerPos ? ctx.getPlayerPos() : null) || [ctx.getCampus().w * 0.5, ctx.getCampus().h * 0.5, 0];
      physics.triggerSeismicQuake(pPos[0], pPos[1], 280, 4.2, 1.2);
      audio.playTremorCrack();
      destruction.addShake(0.92);
      triggerAnimeFx('air-crack', '震震 · 「大气碎裂」', '全校区空震冲击波 · 撼动百米地基', '#e8f8ff');
      recordActionUsed();
    }

    // ================= SANDBOX QUICK BUILDER (`C` key): DOMINO & CRATE TOWER =================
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
          vel: i === 0 ? [fx * 9.5, fy * 9.5, 0.5] : [0, 0, 0],
          mass: 110,
          color: hueCol,
          kind: 'crate',
          damageScale: 1.25,
          useCuboid: true,
          friction: 0.55,
          restitution: 0.22
        });
        if (i === 0 && b) b.rb.applyTorqueImpulse({ x: -fy * 220, y: fx * 220, z: 0 }, true);
      }
      audio.playMaterialImpact('concrete', 0.55);
      ctx.toastWalk(`已铺设 ${count} 块巨型多米诺骨牌并推倒首牌！`, 1600);
    }

    function spawnCratePyramid(cx, cy) {
      if (!physics.available) return;
      const gz = ctx.terrainZ(cx, cy);
      const sz = 0.85;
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
      if (tool === 'cannon') return fireHollowPurple(origin, dir, holdPower ?? 0.65);
      if (tool === 'c4') {
        const hit = aimHit(origin, dir, 180);
        if (!hit) { ctx.toastWalk('请瞄准建筑承重柱或墙面烙印「赫」咒核', 1300); return null; }
        return plantRedSealAt(hit.point, hit.normal, hit.placeId);
      }
      if (tool === 'laser') return fireWorldSlash(origin, dir);
      if (tool === 'singularity') return fireLapseBlue(origin, dir);
      if (tool === 'grapple') return triggerGrapple(origin, dir);
      if (tool === 'meteor') return fireFugaMeteor(origin, dir);
      if (tool === 'domino') return fireMalevolentShrine(origin, dir);
      return null;
    }

    function fireWalkSecondary(origin, dir) {
      const tool = physics.currentTool;
      if (c4Charges.length > 0 && (tool === 'c4' || tool !== 'grapple')) return detonateAllC4();
      if (tool === 'laser') return cycleLaserAngle(1);
      if (tool === 'grapple') {
        if (physics.grabbedEntry) { physics.releaseGrabbed(); ctx.toastWalk('已解除念力锁控', 900); return true; }
        if (pendingAnchor) { pendingAnchor = null; ctx.toastWalk('已取消咒锁锚点', 900); return true; }
        return false;
      }
      if (tool === 'meteor') return fireWreckingBall(origin, dir);
      if (tool === 'domino') return spawnDominoChain([origin[0], origin[1]], [dir[0], dir[1]], 10);
      return detonateAllC4();
    }

    function fireMapClick(wx, wy, wz, place, camDir) {
      const tool = physics.currentTool;
      const placeId = place ? ctx.parentSite(place).id : null;
      const pt = [wx, wy, wz];
      const approach = camDir || [0, -1, -0.8];

      if (tool === 'cannon') {
        const origin = [wx - approach[0] * 65, wy - approach[1] * 65, wz - approach[2] * 65 + 14];
        const dir = [wx - origin[0], wy - origin[1], wz - origin[2]];
        return fireHollowPurple(origin, dir, 0.92);
      }
      if (tool === 'c4') return plantRedSealAt(pt, [0, 0, 1], placeId);
      if (tool === 'laser') {
        if (placeId == null) { ctx.toastWalk('请点击一座建筑释放「切断世界之斩」', 1500); return false; }
        return fireWorldSlash([wx, wy, wz + 20], [1, 0.4, 0], pt, placeId);
      }
      if (tool === 'singularity') return fireLapseBlue(null, null, pt);
      if (tool === 'grapple') return triggerGrapple(null, null, pt, placeId);
      if (tool === 'meteor') return fireFugaMeteor(null, null, pt);
      if (tool === 'domino') return fireMalevolentShrine(null, null, pt);
      return null;
    }

    // ================= 3 PLAYABLE MODES =================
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
        ctx.toastWalk('自由沙盒 · 虚式茈 / 世界斩 / 伏魔御厨子 / 无量空处 任意施展', 2200);
        return;
      }

      destruction.rebuildAll();
      clearAllC4();
      pendingAnchor = null;
      if (mode === 'precision') startPrecisionMission();
      else if (mode === 'rampage') startRampage();
    }

    function startPrecisionMission() {
      const ci = ctx.getCampusIndex();
      const base = PRECISION_MISSIONS[ci] || PRECISION_MISSIONS[0];
      let targetRec = null;
      const protectRecs = [];
      for (const rec of destruction.buildings.values()) {
        if (rec.name === base.targetName) targetRec = rec;
        else if (base.protectNames.includes(rec.name)) protectRecs.push(rec);
      }
      if (!targetRec) {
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
      ctx.toastWalk(`特级定向任务：${base.hint}`, 3600);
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
        precision.rank = (precision.actionsUsed <= 4 && maxCollat === 0) ? '特级咒术师 (S)'
          : (precision.actionsUsed <= m.maxActions && maxCollat <= 4) ? '一级术师 (A)'
            : '准一级 (B)';
        ctx.toastWalk(`精准拆解完成！评级：${precision.rank}（目标 ${targetPct}%，误伤 ${maxCollat}%）`, 4200);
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
      ctx.toastWalk('60 秒涉谷事变狂潮开始！引发楼宇连锁倒塌叠满 ×8 倍率！', 2800);
      physics.wakeLoop();
    }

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
        ctx.toastWalk(`连锁崩塌命中「${rec.name}」！倍率 ×${rampage.combo}`, 1400);
        updateModeHud();
      }
    };

    // ================= PER-FRAME UPDATE & 3D ANIME CHARGE / PREVIEW FX =================
    physics.hooks.onAfterStep = (dt, rawDt) => {
      if (charging) {
        chargeVal = clamp(chargeVal + rawDt * 0.78, 0, 1);
        updateChargeHud();
      }

      if (detonateQueue.length > 0) {
        nextDetonateAt -= dt;
        if (nextDetonateAt <= 0) {
          const c = detonateQueue.shift();
          physics.removeStaticVisual(c.vis);
          destruction.detonate(c.pos[0], c.pos[1], c.pos[2], 23, 290, 1380, 'red');
          nextDetonateAt = 0.14;
        }
      }

      if (laserFlashTimer > 0) laserFlashTimer = max(0, laserFlashTimer - rawDt);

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
          ctx.toastWalk(`狂潮结束！最终得分 ${rampage.score}（最高纪录 ${rampage.bestScore}）`, 4500);
        }
        updateModeHud();
      }
    };

    physics.hooks.onPackFx = (playerAim) => {
      // A. 虚式·「茈」 CONVERGENCE CHARGE FX: Luminous Cobalt「苍」on Left + Crimson「赫」on Right fusing with silky electric rings & crackling purple lightning!
      if (charging && chargeOrigin && chargeDir) {
        const dl = hypot(chargeDir[0], chargeDir[1], chargeDir[2]) || 1;
        const fx = chargeDir[0] / dl, fy = chargeDir[1] / dl, fz = chargeDir[2] / dl;
        let rx = -fy, ry = fx;
        const rl = hypot(rx, ry) || 1;
        rx /= rl; ry /= rl;
        const center = [chargeOrigin[0] + fx * 9.5, chargeOrigin[1] + fy * 9.5, chargeOrigin[2] + fz * 9.5 - 0.55];
        const sep = (1 - chargeVal) * 3.8; // Converge from 3.8m apart straight to 0m fusion!
        const bluePos = [center[0] - rx * sep, center[1] - ry * sep, center[2]];
        const redPos  = [center[0] + rx * sep, center[1] + ry * sep, center[2]];
        const t = physics.simTime;

        // Luminous Blue「苍」 & Red「赫」 energy core orbs (sculpted additive particles, zero boxy rings!)
        if (Math.random() < 0.75) {
          physics.spawnParticles(bluePos[0], bluePos[1], bluePos[2], 1, 0x1e96ff, { kind: 4, speed: 0.4, size: 1.05 + chargeVal * 0.45, life: 0.09, alpha: 0.82, gravityScale: 0 });
          physics.spawnParticles(redPos[0],  redPos[1],  redPos[2],  1, 0xff1e34, { kind: 4, speed: 0.4, size: 1.05 + chargeVal * 0.45, life: 0.09, alpha: 0.82, gravityScale: 0 });
        }
        // Silky fine electric orbital rings around Blue「苍」 and Red「赫」 (0.07m razor-crisp!)
        const orbR = 0.72 + chargeVal * 0.52;
        physics.addFxRing3D(bluePos, [fx, fy, fz], orbR, 0.075, [0.12, 0.68, 1.0, 0.92], 32, true);
        physics.addFxRing3D(bluePos, [cos(t * 5), sin(t * 5), 0.35], orbR * 0.78, 0.05, [0.55, 0.90, 1.0, 0.78], 24, true);
        physics.addFxRing3D(redPos,  [fx, fy, fz], orbR, 0.075, [1.0, 0.14, 0.24, 0.92], 32, true);
        physics.addFxRing3D(redPos,  [-cos(t * 5), sin(t * 5), -0.35], orbR * 0.78, 0.05, [1.0, 0.58, 0.64, 0.78], 24, true);
        // Crackling fusion lightning leaping between Blue & Red!
        physics.addFxLightning(bluePos, redPos, 5, 0.55, 0.08, [0.92, 0.38, 1.0, 0.96]);
        physics.addFxLightning(bluePos, redPos, 4, 0.35, 0.05, [1.0, 0.92, 1.0, 0.90]);

        // Straight slender glowing violet erasure sightline beam when fusing!
        const endPt = [center[0] + fx * (65 + chargeVal * 95), center[1] + fy * (65 + chargeVal * 95), center[2] + fz * (65 + chargeVal * 95)];
        if (chargeVal > 0.48) {
          if (Math.random() < 0.8) {
            physics.spawnParticles(center[0], center[1], center[2], 1, 0xb838ff, { kind: 4, speed: 0.6, size: 1.35 + chargeVal * 0.85, life: 0.09, alpha: 0.85, gravityScale: 0 });
          }
          physics.addFxRing3D(center, [fx, fy, fz], 1.15 + chargeVal * 1.1, 0.085, [0.82, 0.24, 1.0, 0.92], 36, true);
          physics.addFxRibbon(center, endPt, 0.14 + chargeVal * 0.22, [0.78, 0.22, 1.0, 0.78], true);
          physics.addFxRibbon(center, endPt, 0.05, [1.0, 0.95, 1.0, 0.92], true);
        } else {
          physics.addFxRibbon(center, endPt, 0.07, [0.62, 0.36, 1.0, 0.42], true);
        }
      }

      // B. 切断世界之斩: Ominous Dark-Void + Crimson Spatial Rift Plane Reticle!
      if (physics.modeActive && physics.currentTool === 'laser' && playerAim) {
        const hit = aimHit(playerAim.eye, playerAim.dir, 160);
        if (hit && hit.placeId != null) {
          const basis = computeLaserBasis(playerAim.dir);
          drawSlashPlaneFx(hit.point, basis, [0.06, 0.01, 0.04, 0.36], [1.0, 0.16, 0.28, 0.96], 13);
        }
      }

      // C. Post-Slash Blinding White-Crimson Residual Spatial Rift!
      if (laserFlashTimer > 0 && lastLaserPlane) {
        const a = clamp(laserFlashTimer / 0.48, 0, 1);
        drawSlashPlaneFx(lastLaserPlane.point, lastLaserPlane.basis, [0.04, 0.0, 0.02, a * 0.52], [1.0, 0.92, 0.96, a], 22);
      }

      // D. Pending 万象天引 Tether Preview
      if (pendingAnchor && playerAim) {
        const target = [
          playerAim.eye[0] + playerAim.dir[0] * 14,
          playerAim.eye[1] + playerAim.dir[1] * 14,
          playerAim.eye[2] + playerAim.dir[2] * 14
        ];
        physics.addFxRibbon(pendingAnchor.pos, target, 0.22, [1.0, 0.78, 0.24, 0.85], true);
      }
    };

    function drawSlashPlaneFx(center, basis, fillRgba, borderRgba, halfSize) {
      const u = basis.spanU, v = basis.spanV;
      const p0 = [center[0] - u[0] * halfSize - v[0] * halfSize, center[1] - u[1] * halfSize - v[1] * halfSize, center[2] - u[2] * halfSize - v[2] * halfSize];
      const p1 = [center[0] + u[0] * halfSize - v[0] * halfSize, center[1] + u[1] * halfSize - v[1] * halfSize, center[2] + u[2] * halfSize - v[2] * halfSize];
      const p2 = [center[0] + u[0] * halfSize + v[0] * halfSize, center[1] + u[1] * halfSize + v[1] * halfSize, center[2] + u[2] * halfSize + v[2] * halfSize];
      const p3 = [center[0] - u[0] * halfSize + v[0] * halfSize, center[1] - u[1] * halfSize + v[1] * halfSize, center[2] - u[2] * halfSize + v[2] * halfSize];
      physics.addFxQuad(p0, p1, p2, p3, fillRgba, false);
      physics.addFxRibbon(p0, p1, 0.30, borderRgba, true);
      physics.addFxRibbon(p1, p2, 0.30, borderRgba, true);
      physics.addFxRibbon(p2, p3, 0.30, borderRgba, true);
      physics.addFxRibbon(p3, p0, 0.30, borderRgba, true);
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
        fill.style.background = chargeVal >= 0.70 ? 'linear-gradient(90deg,#1fa8ff,#c84dff,#ff2840)' : 'linear-gradient(90deg,#1fa8ff,#8f5bff)';
      }
    }

    function updateC4Hud() {
      const n = c4Charges.length;
      for (const b of document.querySelectorAll('[data-detonate-btn]')) {
        b.hidden = n === 0;
        b.textContent = `解放·赫 (${n})`;
      }
    }

    function updateToolSubHud() {
      const deg = LASER_ANGLES[laserAngleIdx];
      for (const b of document.querySelectorAll('[data-laser-rot]')) {
        b.hidden = physics.currentTool !== 'laser';
        b.textContent = `斩角 ${deg}°`;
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
          bodyEl.textContent = `目标毁损 ${tPct}% · 误伤 ${maxCol}% · 施术 ${precision.actionsUsed} 次`;
        } else if (precision.status === 'failed') {
          badgeEl.textContent = '任务失败';
          badgeEl.className = 'gmBadge fail';
          bodyEl.textContent = precision.failReason + ' · 点「重建」重试';
        } else {
          badgeEl.textContent = `${tPct}% / ${m.targetPct}%`;
          badgeEl.className = 'gmBadge';
          bodyEl.textContent = `目标「${precision.targetRec ? precision.targetRec.name : m.targetName}」· 误伤上限 ${maxCol}/${m.maxCollateralPct}% · 施术 ${precision.actionsUsed}`;
        }
      } else if (gameMode === 'rampage') {
        titleEl.textContent = '60秒涉谷事变狂潮';
        if (rampage.finished) {
          badgeEl.textContent = `总分 ${rampage.score}`;
          badgeEl.className = 'gmBadge win';
          bodyEl.textContent = `连锁触发 ${rampage.chainCount} 次 · 最高纪录 ${rampage.bestScore}`;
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

    physics.hooks.onModeChange = (mode, active) => {
      cancelCharge();
      updateToolSubHud();
      updateC4Hud();
      updateModeHud();
      if (active && audio.playVoice) {
        if (audio.preloadVoices) audio.preloadVoices();
        audio.playVoice('intro', { cooldownMs: 18000, volume: 0.95 });
      }
    };

    physics.hooks.onTimeScaleChange = (ts) => {
      if (ctx.setVoidDomain) ctx.setVoidDomain(ts < 0.9, ts);
    };

    const origReset = physics.hooks.onCampusReset;
    physics.hooks.onCampusReset = (solids) => {
      cancelCharge();
      clearAllC4();
      pendingAnchor = null;
      laserFlashTimer = 0;
      if (ctx.triggerAnimeFx) ctx.triggerAnimeFx('clear-shrine');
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
      if (ctx.triggerAnimeFx) ctx.triggerAnimeFx('clear-shrine');
      if (gameMode === 'precision') startPrecisionMission();
      else if (gameMode === 'rampage') startRampage();
      else updateModeHud();
    }

    function toggleBulletTime() {
      const ts = physics.cycleTimeScale();
      audio.setTimeScale(ts);
      audio.playTimeShift(ts < 0.9);
      const isVoid = ts < 0.9;
      if (ctx.setVoidDomain) ctx.setVoidDomain(isVoid, ts);
      if (isVoid) {
        if (audio.playVoice) audio.playVoice('void', { cooldownMs: 650, ignoreSlow: true });
        triggerAnimeFx('domain-void', '領域展開 · 無量空処', ts < 0.08 ? '0.05× 绝对静止时空' : '0.18× 无下限星海慢放', '#48b8ff');
      } else {
        ctx.toastWalk('无量空处已解除 · 恢复 1.0× 正常流速', 1300);
      }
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
      fireMalevolentShrine,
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
