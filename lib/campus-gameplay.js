/*!
 * HFUT-3D v3.7 — Canonical Jujutsu Kaisen Cursed Technique Sandbox (Gojo Satoru vs Ryomen Sukuna)
 * Left 3 — 五条悟 (Gojo Satoru):
 *   1. 术式顺转·「苍」 (Lapse Blue) — Hold left-click to continuously attract & steer cobalt gravity vortex (pure suction, static-only raycast!)
 *   2. 术式反转·「赫」 (Reversal Red) — Left-click fires extreme kinetic repulsion orb; Right-click plants & detonates seals!
 *   3. 虚式·「茈」 (Hollow Purple) — Hold left-click to converge Blue + Red -> release piercing spatial-erasure singularity!
 * Right 3 — 两面宿傩 (Ryomen Sukuna):
 *   4. 切断世界之斩 (World-Cutting Slash) — Left-click fires sweeping PURE-WHITE crescent blade wave; Right-click cycles cut angle!
 *   5. 灶·「开」 (Fuga — Furnace) — Hold left-click to draw 32° flaming recurve bow -> release 175m Shibuya hellfire pillar + 4-wave dust explosion!
 *   6. 领域展开·「伏魔御厨子」 (Malevolent Shrine) — Rises behind player with 12s 解/捌 slash storm!
 */
(function (global) {
  'use strict';

  const { sin, cos, abs, min, max, hypot, sqrt, floor, round, PI } = Math;
  const RAD = PI / 180;

  // Left 3 = 五条悟 (1 苍 · 2 赫 · 3 茈), Right 3 = 两面宿傩 (4 世界斩 · 5 灶·开 · 6 伏魔御厨子)
  const TOOL_META = {
    singularity: { key: '1', faction: 'gojo',   name: '术式顺转·「苍」', short: '顺转·苍', cd: 5.0,  voiceLock: 2.25, tip: '按住左键持续吸引并随准星横扫万物，松开收束' },
    c4:          { key: '2', faction: 'gojo',   name: '术式反转·「赫」', short: '反转·赫', cd: 3.2,  voiceLock: 2.70, tip: '左键发射极强斥力弹轰飞万物 · 右键布设并远程解放斥力核' },
    cannon:      { key: '3', faction: 'gojo',   name: '虚式·「茈」',    short: '虚式·茈', cd: 6.0,  voiceLock: 2.00, tip: '点按瞬发 · 长按左键凝出小光球，飞出渐大贯穿楼宇、触地紫爆' },
    laser:       { key: '4', faction: 'sukuna', name: '切断世界之斩',   short: '世界斩',  cd: 2.4,  voiceLock: 0.70, tip: '左键挥出超音速极薄纯白空间斩波 · 右键切换斩角' },
    meteor:      { key: '5', faction: 'sukuna', name: '灶·「开」',      short: '灶·开',   cd: 10.0, voiceLock: 2.25, tip: '长按左键拉开火焰之弓蓄力，松开引爆百米涉谷业火柱' },
    domino:      { key: '6', faction: 'sukuna', name: '伏魔御厨子',     short: '伏魔御厨子', cd: 15.0, voiceLock: 3.65, tip: '开放式领域在背后展开，12 秒「解」「捌」风暴连斩万物' }
  };

  // PvZ-style individual skill cooldowns + global voice-line completion locks (so every anime voice line plays cleanly to completion!)
  const SKILL_COOLDOWNS = {
    singularity: 5.0,
    c4: 3.2,
    cannon: 6.0,
    laser: 2.4,
    meteor: 10.0,
    domino: 15.0,
    quake: 8.0
  };
  const VOICE_LOCK_DURATIONS = {
    singularity: 2.25,     // blue.mp3 = 2.18s (原版无损五条悟：術式順転・蒼)
    c4: 2.70,              // red.mp3 = 2.66s (術式反転・赫！)
    cannon: 2.00,          // purple_full.mp3 = 1.97s (虚式・茈)
    cannon_charge: 0.90,   // purple_charge.mp3 = 0.84s (虚式)
    cannon_release: 1.15,  // purple_release.mp3 = 1.10s (茈！)
    laser: 0.70,           // slash.mp3 = 0.65s (解！)
    meteor: 2.25,          // fuga.mp3 = 2.17s (フーガ・開)
    domino: 3.65,          // shrine.mp3 = 3.59s (領域展開・伏魔御厨子)
    quake: 1.65            // seismic crack SFX settle window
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
      hint: '推荐用 [2] 反转·赫 贴装主楼底层承重柱依次解放，或用 [4] 世界斩 斜切！严禁误伤东/西教学楼'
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
      protectNames: ['行政楼', '敬亭学堂', '新安学堂'],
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
    let chargeTool = null; // 'cannon' (Hollow Purple) | 'singularity' (Held Lapse Blue)
    let chargeVal = 0;
    let chargeStartedAt = 0;
    let chargeOrigin = null;
    let chargeDir = null;
    let chargeBasis = null; // Exact live camera basis { eye, dir, right, up } so held items never drift when turning/moving!
    let heldBlue = null;
    let blueHoldDist = 36;
    let heldPurpleCore = null; // Crisp small glowing purple 3D orb held in hand while charging Hollow Purple
    let lastBowSparkAt = 0;

    function clearHeldPurpleCore() {
      if (heldPurpleCore) {
        physics.removeStaticVisual(heldPurpleCore);
        heldPurpleCore = null;
      }
      if (physics.clearStaticVisualsByTag) physics.clearStaticVisualsByTag('purple_hand');
    }

    function resolveCamBasis(origin, dir, basis) {
      const eye = (basis && basis.eye) || origin;
      const d = (basis && basis.dir) || dir;
      const dl = hypot(d[0], d[1], d[2]) || 1;
      const fx = d[0] / dl, fy = d[1] / dl, fz = d[2] / dl;
      let rx, ry, rz, ux, uy, uz;
      if (basis && basis.right && basis.up) {
        rx = basis.right[0]; ry = basis.right[1]; rz = basis.right[2] || 0;
        ux = basis.up[0]; uy = basis.up[1]; uz = basis.up[2];
      } else {
        rx = -fy; ry = fx; rz = 0;
        const rl = hypot(rx, ry);
        if (rl > 0.001) { rx /= rl; ry /= rl; } else { rx = 1; ry = 0; }
        ux = -ry * fz; uy = rx * fz; uz = ry * fx - rx * fy;
        const ul = hypot(ux, uy, uz) || 1;
        ux /= ul; uy /= ul; uz /= ul;
      }
      return { eye, fx, fy, fz, rx, ry, rz, ux, uy, uz };
    }

    function syncHeldPurpleCore(origin, dir, basis = null) {
      if (!charging || chargeTool !== 'cannon' || !(origin || (basis && basis.eye)) || !(dir || (basis && basis.dir))) {
        clearHeldPurpleCore();
        return;
      }
      const b = resolveCamBasis(origin, dir, basis || chargeBasis);
      const dist = 2.4;
      const px = b.eye[0] + b.fx * dist - b.ux * 0.16;
      const py = b.eye[1] + b.fy * dist - b.uy * 0.16;
      const pz = b.eye[2] + b.fz * dist - b.uz * 0.16;
      const pulse = 1 + 0.035 * sin((physics.simTime || 0) * 24);
      const r = (0.068 + chargeVal * 0.052) * pulse; // Sleek small 0.07m..0.12m glowing purple orb locked in hand below crosshair, ZERO halo!
      if (!heldPurpleCore) {
        heldPurpleCore = physics.addStaticVisual({
          tag: 'purple_hand',
          protoId: physics.PROTO.SPHERE,
          x: px, y: py, z: pz,
          sx: r, sy: r, sz: r,
          qx: 0, qy: 0, qz: 0, qw: 1,
          rgb: [0.58, 0.14, 1.0],
          emissive: 1.0,
          faceTypeOverride: 5
        });
      } else {
        heldPurpleCore.x = px; heldPurpleCore.y = py; heldPurpleCore.z = pz;
        heldPurpleCore.sx = heldPurpleCore.sy = heldPurpleCore.sz = r;
      }
    }

    // ================= PVZ-STYLE COOLDOWN & VOICE-LINE COMPLETION LOCK ENGINE =================
    const ALL_CD_KEYS = ['singularity', 'c4', 'cannon', 'laser', 'meteor', 'domino', 'quake'];
    const cooldowns = {};
    for (const k of ALL_CD_KEYS) {
      cooldowns[k] = { remaining: 0, total: SKILL_COOLDOWNS[k] || 3.0, endsAt: 0 };
    }
    const voiceLock = { remaining: 0, total: 0, endsAt: 0, source: '' };
    const readyFlashes = new Map(); // key -> expiresAtMs
    let cdRaf = 0;
    let lastDenyToastAt = 0;
    let lastSealPlantAt = 0;
    const prevCdText = new WeakMap();

    function hasActiveCooldownVisuals() {
      if (voiceLock.remaining > 0) return true;
      for (const k of ALL_CD_KEYS) {
        if (cooldowns[k].remaining > 0) return true;
      }
      if (readyFlashes.size > 0) return true;
      return false;
    }

    function syncCooldownClock(nowMs = performance.now()) {
      let voiceJustDone = false;
      if (voiceLock.endsAt > 0) {
        const rem = max(0, (voiceLock.endsAt - nowMs) / 1000);
        voiceLock.remaining = rem;
        if (rem <= 0) {
          voiceLock.endsAt = 0;
          voiceLock.total = 0;
          voiceLock.source = '';
          voiceJustDone = true;
        }
      }

      for (const k of ALL_CD_KEYS) {
        const st = cooldowns[k];
        if (st.endsAt > 0) {
          const rem = max(0, (st.endsAt - nowMs) / 1000);
          st.remaining = rem;
          if (rem <= 0) {
            st.endsAt = 0;
            readyFlashes.set(k, nowMs + 460);
          }
        } else if (voiceJustDone) {
          readyFlashes.set(k, nowMs + 340);
        }
      }

      for (const [k, exp] of readyFlashes.entries()) {
        if (nowMs >= exp) readyFlashes.delete(k);
      }
    }

    let lastCdHudMs = 0;
    function ensureCooldownLoop() {
      if (cdRaf || !hasActiveCooldownVisuals()) return;
      const tick = (now) => {
        cdRaf = 0;
        syncCooldownClock(now);
        const stillActive = hasActiveCooldownVisuals();
        if (!stillActive || now - lastCdHudMs >= 60) {
          lastCdHudMs = now;
          updateCooldownHud(now);
        }
        if (stillActive) {
          cdRaf = requestAnimationFrame(tick);
        }
      };
      cdRaf = requestAnimationFrame(tick);
    }

    function pulseDenyCard(tool) {
      const sel = tool === 'quake' ? '[data-quake-btn]' : `[data-phys-tool="${tool}"]`;
      for (const el of document.querySelectorAll(sel)) {
        el.classList.remove('cdDeny');
        void el.offsetWidth;
        el.classList.add('cdDeny');
        setTimeout(() => el.classList.remove('cdDeny'), 260);
      }
      const fireBtn = document.getElementById('walkTouchFire');
      if (fireBtn && tool === physics.currentTool) {
        fireBtn.classList.remove('cdDeny');
        void fireBtn.offsetWidth;
        fireBtn.classList.add('cdDeny');
        setTimeout(() => fireBtn.classList.remove('cdDeny'), 260);
      }
    }

    function canCast(tool, opts = {}) {
      syncCooldownClock();
      if (opts.bypass) return true;
      const st = cooldowns[tool];
      const now = performance.now();
      const label = tool === 'quake' ? '空裂震' : (TOOL_META[tool]?.short || tool);

      if (st && st.remaining > 0.02) {
        pulseDenyCard(tool);
        if (now - lastDenyToastAt > 850) {
          lastDenyToastAt = now;
          ctx.toastWalk(`${label} 冷却中 · 剩余 ${st.remaining.toFixed(1)}s`, 1100);
        }
        return false;
      }
      if (!opts.ignoreVoiceLock && voiceLock.remaining > 0.02) {
        pulseDenyCard(tool);
        if (now - lastDenyToastAt > 850) {
          lastDenyToastAt = now;
          ctx.toastWalk(`台词咏唱中 · 请待 ${voiceLock.remaining.toFixed(1)}s 后施放下一术式`, 1100);
        }
        return false;
      }
      return true;
    }

    function startVoiceLock(durSec, source = '') {
      if (!durSec || durSec <= 0) return;
      const now = performance.now();
      syncCooldownClock(now);
      if (durSec >= voiceLock.remaining) {
        voiceLock.remaining = durSec;
        voiceLock.total = durSec;
        voiceLock.endsAt = now + durSec * 1000;
        voiceLock.source = source;
      }
      updateCooldownHud(now);
      ensureCooldownLoop();
    }

    function startSkillCooldown(tool, voiceSec = null) {
      const now = performance.now();
      syncCooldownClock(now);
      const dur = SKILL_COOLDOWNS[tool];
      if (dur && cooldowns[tool]) {
        cooldowns[tool].total = dur;
        cooldowns[tool].remaining = dur;
        cooldowns[tool].endsAt = now + dur * 1000;
        readyFlashes.delete(tool);
      }
      if (voiceSec !== null && voiceSec > 0) {
        startVoiceLock(voiceSec, tool);
      } else if (voiceSec === null && VOICE_LOCK_DURATIONS[tool]) {
        startVoiceLock(VOICE_LOCK_DURATIONS[tool], tool);
      }
      updateCooldownHud(now);
      ensureCooldownLoop();
    }

    function resetCooldowns() {
      if (cdRaf) { cancelAnimationFrame(cdRaf); cdRaf = 0; }
      voiceLock.remaining = 0;
      voiceLock.total = 0;
      voiceLock.endsAt = 0;
      voiceLock.source = '';
      readyFlashes.clear();
      for (const k of ALL_CD_KEYS) {
        cooldowns[k].remaining = 0;
        cooldowns[k].endsAt = 0;
        cooldowns[k].total = SKILL_COOLDOWNS[k] || 3.0;
      }
      updateCooldownHud();
    }

    function getCooldownState() {
      syncCooldownClock();
      const skills = {};
      for (const k of ALL_CD_KEYS) {
        skills[k] = {
          remaining: +cooldowns[k].remaining.toFixed(2),
          total: cooldowns[k].total,
          pct: cooldowns[k].total > 0 ? +(cooldowns[k].remaining / cooldowns[k].total).toFixed(3) : 0
        };
      }
      return {
        voiceLock: {
          remaining: +voiceLock.remaining.toFixed(2),
          total: voiceLock.total,
          source: voiceLock.source
        },
        skills
      };
    }

    const LASER_ANGLES = [0, 32, -32, 55, -55, 90];
    let laserAngleIdx = 1;
    let laserFlashTimer = 0;
    let lastLaserPlane = null;

    function isHoldTool(tool) {
      return tool === 'cannon' || tool === 'singularity' || tool === 'meteor';
    }

    let gameMode = 'sandbox';
    const scoreState = {
      score: 0,
      combo: 1,
      comboTimer: 0,
      cells: 0,
      buildings: 0,
      props: 0,
      chains: 0,
      lastGain: 0,
      lastGainLabel: '',
      lastGainAt: 0,
      bestSandbox: 0,
      bestPrecision: 0,
      bestRampage: 0
    };
    const precision = {
      active: false, mission: null, targetRec: null, protectRecs: [],
      actionsUsed: 0, status: 'idle', rank: '', failReason: '', bonusAwarded: false
    };
    const rampage = {
      active: false, timeLeft: 60, score: 0, combo: 1, comboTimer: 0,
      chainCount: 0, bestScore: 0, finished: false
    };
    try {
      scoreState.bestSandbox = Number(localStorage.getItem('hfut3d_sandbox_best') || 0) || 0;
      scoreState.bestPrecision = Number(localStorage.getItem('hfut3d_precision_best') || 0) || 0;
      scoreState.bestRampage = Number(localStorage.getItem('hfut3d_rampage_best') || 0) || 0;
      rampage.bestScore = scoreState.bestRampage;
    } catch {}

    function resetLiveScore() {
      scoreState.score = 0;
      scoreState.combo = 1;
      scoreState.comboTimer = 0;
      scoreState.cells = 0;
      scoreState.buildings = 0;
      scoreState.props = 0;
      scoreState.chains = 0;
      scoreState.lastGain = 0;
      scoreState.lastGainLabel = '';
      scoreState.lastGainAt = 0;
    }

    function saveBestForMode() {
      try {
        if (gameMode === 'sandbox' && scoreState.score > scoreState.bestSandbox) {
          scoreState.bestSandbox = scoreState.score;
          localStorage.setItem('hfut3d_sandbox_best', String(scoreState.bestSandbox));
        } else if (gameMode === 'precision' && precision.status === 'won' && scoreState.score > scoreState.bestPrecision) {
          scoreState.bestPrecision = scoreState.score;
          localStorage.setItem('hfut3d_precision_best', String(scoreState.bestPrecision));
        } else if (gameMode === 'rampage' && scoreState.score > scoreState.bestRampage) {
          scoreState.bestRampage = scoreState.score;
          rampage.bestScore = scoreState.bestRampage;
          localStorage.setItem('hfut3d_rampage_best', String(scoreState.bestRampage));
        }
      } catch {}
    }

    let lastCastTool = '';
    let lastCastAt = 0;
    let lastSynergyAt = 0;

    function getSorcererRank(score) {
      if (score >= 30000) return '特级咒术师';
      if (score >= 15000) return '准特级';
      if (score >= 7500) return '一级术师';
      if (score >= 3000) return '二级术师';
      if (score >= 1000) return '三级术师';
      return '四级术师';
    }

    function recordSkillSynergy(tool) {
      const now = performance.now();
      const dt = (now - lastCastAt) / 1000;
      const prev = lastCastTool;
      lastCastTool = tool;
      lastCastAt = now;
      if (!prev || prev === tool || now - lastSynergyAt < 1400) return;

      let syn = null;
      if (prev === 'singularity' && tool === 'c4' && dt <= 6.8) {
        syn = { name: '苍赫·重力弹射', sub: '引力聚拢 × 斥力轰飞 · 术式连携奖励', pts: 600, color: '#e048ff', fx: 'cutin', hitstop: 0.04 };
      } else if (prev === 'laser' && (tool === 'cannon' || tool === 'meteor') && dt <= 5.5) {
        syn = { name: '空间绝灭连携', sub: '世界斩破防 × 终结术式 · 伤害倍增', pts: 800, color: '#ff8a2a', fx: 'cutin', hitstop: 0.045 };
      } else if (prev === 'domino' && tool === 'meteor' && dt <= 12.0) {
        syn = { name: '涉谷终焉·伏魔业火', sub: '伏魔御厨子 × 灶·开 · 涉谷名场面再现！', pts: 1200, color: '#ff4218', fx: 'impact-fuga', hitstop: 0.055 };
      } else if (prev === 'c4' && tool === 'laser' && dt <= 6.0) {
        syn = { name: '赤红破甲斩', sub: '斥力裂解 × 空间追击', pts: 450, color: '#ff5268', fx: 'cutin', hitstop: 0.032 };
      }
      if (!syn) return;
      lastSynergyAt = now;
      addScore(syn.pts * scoreState.combo, `连携·${syn.name}`, true);
      physics.triggerHitstop(syn.hitstop);
      destruction.addShake(0.62);
      ctx.toastWalk(`术式连携触发：【${syn.name}】+${(syn.pts * scoreState.combo).toLocaleString()} 分！`, 2100);
      setTimeout(() => {
        if (physics.modeActive || physics.mapModeActive) {
          triggerAnimeFx(syn.fx, `连携 · ${syn.name}`, syn.sub, syn.color);
        }
      }, 260);
    }

    function addScore(pts, label = '', bumpCombo = false) {
      if (pts <= 0) return;
      if (gameMode === 'rampage' && rampage.finished) return;
      const gained = round(pts);
      scoreState.score += gained;
      if (bumpCombo) {
        scoreState.combo = min(8, scoreState.combo + 1);
      }
      scoreState.comboTimer = max(scoreState.comboTimer, bumpCombo ? 6.5 : 4.8);
      scoreState.lastGain = gained;
      scoreState.lastGainLabel = label;
      scoreState.lastGainAt = performance.now();
      if (gameMode === 'rampage') {
        rampage.score = scoreState.score;
        rampage.combo = scoreState.combo;
        rampage.comboTimer = scoreState.comboTimer;
      }
      saveBestForMode();
      updateModeHud();
    }

    function getPrecisionMissionInfo() {
      const ci = ctx.getCampusIndex();
      return PRECISION_MISSIONS[ci] || PRECISION_MISSIONS[0];
    }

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

    // Static-only raycast for Lapse Blue: IGNORES dynamic flying debris so pulled rubble can NEVER trap Blue in front of your eyes!
    function staticAimDist(origin, nd, maxDist = 110) {
      const mHit = ctx.raycastSurface ? ctx.raycastSurface(origin, nd, maxDist) : null;
      const gPt = ctx.raycastWalk ? ctx.raycastWalk(origin, nd) : null;
      let d = null;
      if (mHit && mHit.dist > 1) d = mHit.dist;
      if (gPt) {
        const gd = hypot(gPt[0] - origin[0], gPt[1] - origin[1], gPt[2] - origin[2]);
        if (gd > 1 && gd <= maxDist && (d === null || gd < d)) d = gd;
      }
      return d;
    }

    function computeBlueHoldPoint(origin, dir, isInitial = false) {
      const dl = hypot(dir[0], dir[1], dir[2]) || 1;
      const fx = dir[0] / dl, fy = dir[1] / dl, fz = dir[2] / dl;
      const sd = staticAimDist(origin, [fx, fy, fz], 110);
      if (isInitial) {
        // Spawn comfortably ahead on target (22m..72m), NEVER stuck right in front of camera face!
        blueHoldDist = (sd !== null && sd >= 18) ? clamp(sd - 3.5, 22, 72) : 36;
      } else {
        // While sweeping/steering: gently adapt depth only to static walls >= 22m away (immune to flying debris!)
        const targetDist = (sd !== null && sd >= 22) ? clamp(sd - 3.5, 22, 72) : blueHoldDist;
        blueHoldDist += (targetDist - blueHoldDist) * 0.14;
      }
      const dist = clamp(blueHoldDist, 22, 72);
      const px = origin[0] + fx * dist;
      const py = origin[1] + fy * dist;
      const gz = ctx.terrainZ(px, py);
      const pz = max(gz + 3.2, origin[2] + fz * dist);
      return [px, py, pz];
    }

    // ================= UNIFIED HOLD-TO-CHANNEL (虚式·「茈」、术式顺转·「苍」、灶·「开」) =================
    function beginCharge(origin, dir, basis = null) {
      if (!physics.available || charging) return false;
      const tool = physics.currentTool;
      if (!canCast(tool)) return false;

      charging = true;
      chargeTool = tool;
      chargeStartedAt = performance.now();
      chargeOrigin = origin;
      chargeDir = dir;
      chargeBasis = basis || null;

      if (tool === 'singularity') {
        chargeVal = 0.20;
        const pt = computeBlueHoldPoint(origin, dir, true);
        heldBlue = physics.spawnSingularity(pt[0], pt[1], pt[2], 78, 12.0, { manual: true });
        audio.playBlackHole('vortex');
        if (audio.playVoice) audio.playVoice('blue', { cooldownMs: 500 });
        startVoiceLock(VOICE_LOCK_DURATIONS.singularity, 'singularity');
        triggerAnimeFx('cutin', '术式顺转 · 「苍」', '极强负无穷引力 · 吸引楼宇碎屑与草木 · 随准星横扫', '#1fa8ff');
        recordSkillSynergy('singularity');
        recordActionUsed();
      } else if (tool === 'meteor') {
        chargeVal = 0.32;
        if (audio.playFugaDraw) audio.playFugaDraw();
        if (audio.playVoice) audio.playVoice('fuga', { cooldownMs: 650 });
        startVoiceLock(VOICE_LOCK_DURATIONS.meteor, 'meteor');
        triggerAnimeFx('cutin', '■ · 灶 · 「开」', '拉弓凝炎 · 松开降下涉谷业火柱', '#ff6418');
      } else {
        chargeVal = 0.22;
        syncHeldPurpleCore(origin, dir, chargeBasis);
        if (audio.playVoice) audio.playVoice('purple_charge', { cooldownMs: 450 });
        startVoiceLock(VOICE_LOCK_DURATIONS.cannon_charge, 'cannon');
      }
      updateChargeHud();
      updateCooldownHud();
      physics.wakeLoop();
      return true;
    }

    function updateChargeAim(origin, dir, basis = null) {
      chargeOrigin = origin;
      chargeDir = dir;
      if (basis) chargeBasis = basis;
      if (charging && chargeTool === 'singularity' && heldBlue && heldBlue.alive && origin && dir) {
        const pt = computeBlueHoldPoint(origin, dir, false);
        physics.updateSingularityPos(heldBlue, pt[0], pt[1], pt[2]);
      } else if (charging && chargeTool === 'cannon' && origin && dir) {
        syncHeldPurpleCore(origin, dir, basis);
      }
    }

    function releaseCharge(origin, dir) {
      if (!charging) return;
      const tool = chargeTool || physics.currentTool;
      const heldMs = performance.now() - chargeStartedAt;
      const power = clamp(chargeVal, 0.35, 1.0);
      charging = false;
      chargeTool = null;
      chargeVal = 0;
      chargeBasis = null;
      clearHeldPurpleCore();
      updateChargeHud();

      if (tool === 'singularity') {
        if (heldBlue && heldBlue.alive) {
          physics.detonateSingularity(heldBlue);
          ctx.toastWalk('术式顺转 · 「苍」 引力解除 · 吸附残骸自然坠落', 1300);
        }
        heldBlue = null;
        startSkillCooldown('singularity', 0);
        return;
      }
      if (tool === 'meteor') {
        const fugaPower = 0.88 + clamp(power, 0, 1) * 0.38;
        fireFugaMeteor(origin || chargeOrigin, dir || chargeDir, null, fugaPower, heldMs >= 200, true);
        return;
      }
      fireHollowPurple(origin || chargeOrigin, dir || chargeDir, power, heldMs >= 260, true);
    }

    function cancelCharge() {
      clearHeldPurpleCore();
      if (!charging) return;
      const wasTool = chargeTool;
      if (chargeTool === 'singularity' && heldBlue && heldBlue.alive) {
        physics.detonateSingularity(heldBlue);
        startSkillCooldown('singularity', 0);
      }
      heldBlue = null;
      charging = false;
      chargeTool = null;
      chargeVal = 0;
      chargeBasis = null;
      updateChargeHud();
      if (wasTool) updateCooldownHud();
    }

    function fireHollowPurple(origin, dir, power = 0.72, spokeCharge = false, fromChargeRelease = false) {
      if (!physics.available || !origin || !dir) return null;
      if (!canCast('cannon', { bypass: fromChargeRelease })) return null;
      const is200 = power >= 0.70;
      const hp = physics.spawnHollowPurple(origin, dir, power);
      audio.playHollowPurple(power);
      if (audio.playVoice) {
        audio.playVoice(spokeCharge ? 'purple_release' : 'purple_full', { cooldownMs: 220, fadePrev: 0.03 });
      }
      startSkillCooldown('cannon', spokeCharge ? VOICE_LOCK_DURATIONS.cannon_release : VOICE_LOCK_DURATIONS.cannon);
      destruction.addShake(is200 ? 1.15 : 0.78);
      physics.triggerHitstop(is200 ? 0.065 : 0.038);
      triggerAnimeFx(
        is200 ? 'impact-purple' : 'cutin',
        is200 ? '虚式 · 「茈」 200%' : '虚式 · 「茈」',
        '顺转「苍」× 反转「赫」· 巨型假想质量空间抹除',
        '#c24dff'
      );
      recordSkillSynergy('cannon');
      recordActionUsed();
      return hp;
    }

    // ================= SKILL 2: 术式反转·「赫」 (REVERSAL RED: EXTREME KINETIC REPULSION, NO FIRE EXPLOSION!) =================
    function fireReversalRedOrb(origin, dir) {
      if (!physics.available || !origin || !dir) return null;
      if (!canCast('c4')) return null;
      const orb = physics.spawnReversalRed(origin, dir);
      if (audio.playRepulsionWave) audio.playRepulsionWave(0.75);
      else audio.playCannonFire(0.95);
      if (audio.playVoice) audio.playVoice('red', { cooldownMs: 420 });
      startSkillCooldown('c4', VOICE_LOCK_DURATIONS.c4);
      destruction.addShake(0.36);
      triggerAnimeFx('cutin', '术式反转 · 「赫」', '无限极强斥力冲击 · 轰飞万物百米', '#ff2640');
      recordSkillSynergy('c4');
      recordActionUsed();
      return orb;
    }
    function plantRedSealAt(point, normal, placeId) {
      if (!physics.available) return null;
      const now = performance.now();
      if (now - lastSealPlantAt < 380) return null;
      lastSealPlantAt = now;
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
      if (!canCast('c4')) return false;
      const count = c4Charges.length;
      while (c4Charges.length) detonateQueue.push(c4Charges.shift());
      nextDetonateAt = 0;
      updateC4Hud();
      if (audio.playVoice) audio.playVoice('red', { cooldownMs: 400 });
      startSkillCooldown('c4', VOICE_LOCK_DURATIONS.c4);
      triggerAnimeFx('cutin', '术式反转 · 「赫」', `解放 ${count} 枚极强赤红斥力核 · 冲击轰飞`, '#ff2e44');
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

    // ================= SKILL 3: 切断世界之斩 (FREE-FLYING PURE-WHITE BLADE ENERGY WAVE!) =================
    function cycleLaserAngle(stepDir = 1) {
      laserAngleIdx = (laserAngleIdx + stepDir + LASER_ANGLES.length) % LASER_ANGLES.length;
      const deg = LASER_ANGLES[laserAngleIdx];
      const label = deg === 0 ? '水平横斩 0°' : deg === 90 ? '垂直纵斩 90°' : (deg > 0 ? `右斜斩 +${deg}°` : `左斜斩 ${deg}°`);
      ctx.toastWalk(`世界斩刀光倾角：${label}`, 1200);
      updateToolSubHud();
      if (ctx.isWalkActive()) ctx.requestWalk();
      return deg;
    }

    function fireWorldSlash(origin, dir, targetPoint = null, targetPlaceId = null) {
      if (!physics.available) return false;
      if (!canCast('laser')) return false;
      const basis = computeLaserBasis(dir || [1, 0, 0]);
      // Map-click direct cleave if targetPlaceId explicitly passed, else ALWAYS fire a free-flying PURE-WHITE crescent wave!
      if (targetPoint && targetPlaceId != null) {
        const ok = destruction.sliceBuildingByPlane(targetPlaceId, targetPoint, basis.normal, false, 'white');
        if (ok) {
          lastLaserPlane = { point: targetPoint, basis };
          laserFlashTimer = 0.36;
          physics.triggerHitstop(0.04);
          if (audio.playVoice) audio.playVoice('slash', { cooldownMs: 280 });
          startSkillCooldown('laser', VOICE_LOCK_DURATIONS.laser);
          triggerAnimeFx('impact-slash', '切断世界之斩', `扩张术式 · 纯白空间斩裂 ${basis.angleDeg}°`, '#ffffff');
          recordActionUsed();
          physics.wakeLoop();
        }
        return ok;
      }
      // First-Person Free-Fire: NO building aim needed — launch razor-thin, ultra-long supersonic pure-white blade wave all the way to map edge!
      const wave = physics.spawnWorldSlashWave(origin, dir, basis);
      audio.playWorldSlash();
      if (audio.playVoice) audio.playVoice('slash', { cooldownMs: 260 });
      startSkillCooldown('laser', VOICE_LOCK_DURATIONS.laser);
      destruction.addShake(0.45);
      physics.triggerHitstop(0.026);
      triggerAnimeFx('impact-slash', '切断世界之斩', `扩张术式 · 超音速极薄空间刃 ${basis.angleDeg}°`, '#ffffff');
      recordSkillSynergy('laser');
      recordActionUsed();
      physics.wakeLoop();
      return !!wave;
    }

    // ================= SKILL 4: 术式顺转·「苍」 (LAPSE BLUE — QUICK TAP OR MAP CLICK, PURE SUCTION!) =================
    function fireLapseBlue(origin, dir, targetPoint = null) {
      if (!physics.available) return false;
      if (!canCast('singularity')) return false;
      let pt = targetPoint;
      if (!pt) {
        pt = computeBlueHoldPoint(origin, dir, true);
      } else {
        pt = [pt[0], pt[1], max(ctx.terrainZ(pt[0], pt[1]) + 4.5, pt[2] + 3.5)];
      }
      physics.spawnSingularity(pt[0], pt[1], pt[2], 78, 3.2, { manual: false });
      audio.playBlackHole('vortex');
      if (audio.playVoice) audio.playVoice('blue', { cooldownMs: 500 });
      startSkillCooldown('singularity', VOICE_LOCK_DURATIONS.singularity);
      triggerAnimeFx('cutin', '术式顺转 · 「苍」', '极强负无穷引力涡流 · 狂吸楼宇残骸与草木', '#1fa8ff');
      recordSkillSynergy('singularity');
      recordActionUsed();
      return true;
    }

    // ================= SKILL 5: 灶·「开」 (SUKUNA'S BLAZING FLAME ARROW -> 195m SHIBUYA HELLFIRE PILLAR!) =================
    function fireFugaMeteor(origin, dir, targetPoint = null, power = 1.0, alreadySpoke = false, fromChargeRelease = false) {
      if (!physics.available) return null;
      if (!canCast('meteor', { bypass: fromChargeRelease })) return null;
      let launchOrigin = origin, launchDir = dir, bowOffset = null;
      if (targetPoint && (!origin || !dir)) {
        launchOrigin = [targetPoint[0] - 58, targetPoint[1] - 42, targetPoint[2] + 64];
        launchDir = [targetPoint[0] - launchOrigin[0], targetPoint[1] - launchOrigin[1], targetPoint[2] - launchOrigin[2]];
      } else if (origin && dir) {
        // Compute heroic right-hand bow offset so the player clearly sees the sculpted 3D flame arrow streak in 3/4 perspective!
        const dl = hypot(dir[0], dir[1], dir[2]) || 1;
        const fx = dir[0] / dl, fy = dir[1] / dl, fz = dir[2] / dl;
        let rx = -fy, ry = fx; // screen-right vector in HFUT (X=east, Y=south, Z=up)
        const rl = hypot(rx, ry) || 1;
        rx /= rl; ry /= rl;
        bowOffset = [origin[0] + fx * 6.5 + rx * 2.8, origin[1] + fy * 6.5 + ry * 2.8, origin[2] + fz * 6.5 - 0.55];
      }
      const arr = physics.spawnFugaArrow(launchOrigin, launchDir, bowOffset, power);
      audio.playCannonFire(1.0);
      if (!alreadySpoke && audio.playVoice) audio.playVoice('fuga', { cooldownMs: 420 });
      startSkillCooldown('meteor', alreadySpoke ? max(0.35, voiceLock.remaining) : VOICE_LOCK_DURATIONS.meteor);
      destruction.addShake(0.42);
      if (!alreadySpoke) triggerAnimeFx('cutin', '■ · 灶 · 「开」', '宿傩炽炎之箭 · 涉谷业火焚天', '#ff6418');
      recordSkillSynergy('meteor');
      recordActionUsed();
      return arr;
    }

    // ================= SKILL 6: 领域展开·「伏魔御厨子」 (MALEVOLENT SHRINE — RISES BEHIND PLAYER + EXTENDED 12s SLASH STORM!) =================
    function fireMalevolentShrine(origin, dir, targetPoint = null) {
      if (!physics.available) return null;
      if (!canCast('domino')) return null;
      let pt = targetPoint;
      let yaw = 0;
      if (!pt && origin && dir) {
        const hLen = hypot(dir[0], dir[1]) || 1;
        const hx = dir[0] / hLen, hy = dir[1] / hLen;
        // Canonical anime placement: Malevolent Shrine rises towering BEHIND the caster, facing forward over their shoulders!
        const sx = origin[0] - hx * 22;
        const sy = origin[1] - hy * 22;
        pt = [sx, sy, ctx.terrainZ(sx, sy)];
        yaw = Math.atan2(-hx, hy);
      }
      if (!pt) return null;
      const shrine = physics.spawnMalevolentShrine(pt[0], pt[1], pt[2], 165, 12.0, yaw);
      audio.playMalevolentShrine();
      if (audio.playVoice) audio.playVoice('shrine', { cooldownMs: 800 });
      startSkillCooldown('domino', VOICE_LOCK_DURATIONS.domino);
      destruction.addShake(0.85);
      triggerAnimeFx('domain-shrine', '領域展開 · 伏魔御厨子', '开放式血色领域 · 「解」「捌」连斩万物', '#ff1e32');
      recordSkillSynergy('domino');
      recordActionUsed();
      return shrine;
    }

    // ================= GLOBAL ULTIMATE: 地鸣·「震震空裂」 (AIR-CRACK TREMOR) =================
    function triggerQuake(centerPos = null) {
      if (!physics.available) return false;
      if (!canCast('quake')) return false;
      const pPos = centerPos || (ctx.getPlayerPos ? ctx.getPlayerPos() : null) || [ctx.getCampus().w * 0.5, ctx.getCampus().h * 0.5, 0];
      physics.triggerSeismicQuake(pPos[0], pPos[1], 280, 4.2, 1.2);
      audio.playTremorCrack();
      startSkillCooldown('quake', VOICE_LOCK_DURATIONS.quake);
      destruction.addShake(0.92);
      triggerAnimeFx('air-crack', '震震 · 「大气碎裂」', '全校区空震冲击波 · 撼动百米地基', '#e8f8ff');
      recordActionUsed();
      return true;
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
      if (tool === 'c4') return fireReversalRedOrb(origin, dir);
      if (tool === 'laser') return fireWorldSlash(origin, dir);
      if (tool === 'singularity') return fireLapseBlue(origin, dir);
      if (tool === 'meteor') return fireFugaMeteor(origin, dir);
      if (tool === 'domino') return fireMalevolentShrine(origin, dir);
      return null;
    }

    function fireWalkSecondary(origin, dir) {
      const tool = physics.currentTool;
      if (tool === 'c4') {
        if (c4Charges.length > 0) return detonateAllC4();
        const hit = aimHit(origin, dir, 180);
        if (hit) return plantRedSealAt(hit.point, hit.normal, hit.placeId);
        return false;
      }
      if (c4Charges.length > 0) return detonateAllC4();
      if (tool === 'laser') return cycleLaserAngle(1);
      return false;
    }

    function fireMapClick(wx, wy, wz, place, camDir) {
      const tool = physics.currentTool;
      const placeId = place ? ctx.parentSite(place).id : null;
      const safeZ = Number.isFinite(wz) ? wz : (ctx.terrainZ ? ctx.terrainZ(wx, wy) : 0);
      const pt = [wx, wy, safeZ];
      const approach = camDir || [0, -1, -0.8];

      if (tool === 'cannon') {
        const origin = [wx - approach[0] * 65, wy - approach[1] * 65, wz - approach[2] * 65 + 14];
        const dir = [wx - origin[0], wy - origin[1], wz - origin[2]];
        return fireHollowPurple(origin, dir, 0.92);
      }
      if (tool === 'c4') {
        const origin = [wx - approach[0] * 60, wy - approach[1] * 60, wz - approach[2] * 60 + 18];
        const dir = [wx - origin[0], wy - origin[1], wz - origin[2]];
        return fireReversalRedOrb(origin, dir);
      }
      if (tool === 'laser') {
        if (placeId != null) return fireWorldSlash([wx, wy, wz + 20], [1, 0.4, 0], pt, placeId);
        const origin = [wx - approach[0] * 50, wy - approach[1] * 50, wz + 16];
        const dir = [wx - origin[0], wy - origin[1], 0];
        return fireWorldSlash(origin, dir);
      }
      if (tool === 'singularity') return fireLapseBlue(null, null, pt);
      if (tool === 'meteor') return fireFugaMeteor(null, null, pt);
      if (tool === 'domino') return fireMalevolentShrine(null, null, pt);
      return null;
    }

    // ================= 3 PLAYABLE MODES =================
    function setGameMode(mode) {
      if (!['sandbox', 'precision', 'rampage'].includes(mode)) return;
      if (mode === 'sandbox' && gameMode === 'sandbox' && !precision.active && !rampage.active) {
        updateModeHud();
        return;
      }
      gameMode = mode;
      precision.active = false;
      precision.status = 'idle';
      rampage.active = false;
      rampage.finished = false;

      for (const el of document.querySelectorAll('[data-game-mode]')) {
        el.classList.toggle('on', el.dataset.gameMode === mode);
      }

      if (mode === 'sandbox') {
        resetCooldowns();
        resetLiveScore();
        updateModeHud();
        ctx.toastWalk('自由沙盒已开启 · 左三为五条悟（苍/赫/茈）· 右三为两面宿傩（世界斩/灶开/伏魔）', 2600);
        return;
      }

      destruction.rebuildAll();
      clearAllC4();
      resetCooldowns();
      resetLiveScore();
      if (mode === 'precision') startPrecisionMission();
      else if (mode === 'rampage') startRampage();
    }

    function startPrecisionMission() {
      const base = getPrecisionMissionInfo();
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
      resetLiveScore();
      precision.active = true;
      precision.mission = base;
      precision.targetRec = targetRec;
      precision.protectRecs = protectRecs;
      precision.actionsUsed = 0;
      precision.status = 'playing';
      precision.rank = '';
      precision.failReason = '';
      precision.bonusAwarded = false;
      physics.setTool('c4');
      updateModeHud();
      ctx.toastWalk(`精准定向任务：${base.hint}`, 3600);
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
        ctx.toastWalk(`任务失败：${precision.failReason} · 按 X 或点「重建」重试`, 3600);
      } else if (targetPct >= m.targetPct) {
        precision.status = 'won';
        const isS = precision.actionsUsed <= 4 && maxCollat === 0;
        const isA = precision.actionsUsed <= m.maxActions && maxCollat <= 4;
        precision.rank = isS ? '特级咒术师 (S)' : isA ? '一级术师 (A)' : '准一级 (B)';
        if (!precision.bonusAwarded) {
          precision.bonusAwarded = true;
          const rankBonus = isS ? 1500 : isA ? 900 : 500;
          const spareBonus = max(0, m.maxActions - precision.actionsUsed) * 100;
          addScore(rankBonus + spareBonus, `${precision.rank} 奖励`, true);
        }
        ctx.toastWalk(`精准拆解完成！评级：${precision.rank} · 总分 ${scoreState.score.toLocaleString()}`, 4200);
      }
      updateModeHud();
    }

    function startRampage() {
      resetLiveScore();
      rampage.active = true;
      rampage.timeLeft = 60.0;
      rampage.score = 0;
      rampage.combo = 1;
      rampage.comboTimer = 0;
      rampage.chainCount = 0;
      rampage.finished = false;
      physics.setTool('cannon');
      updateModeHud();
      ctx.toastWalk('60 秒涉谷事变狂潮开始！连续毁楼与连锁崩塌叠满 ×8 倍率！', 2800);
      physics.wakeLoop();
    }

    destruction.listeners.onBuildingProgress = (rec, cellsCleared = 1, justCollapsed = false) => {
      if (gameMode === 'rampage' && rampage.finished) return;
      const nCells = max(1, cellsCleared | 0);
      scoreState.cells += nCells;
      if (justCollapsed) scoreState.buildings++;

      if (gameMode === 'precision') {
        const isTarget = precision.targetRec && rec.id === precision.targetRec.id;
        if (isTarget && precision.status === 'playing') {
          addScore(nCells * 30 + (justCollapsed ? 500 : 0), justCollapsed ? `${rec.name} 拆解!` : '精准命中', justCollapsed);
        }
        evaluatePrecisionState();
        return;
      }

      const cellPts = nCells * 25 * scoreState.combo;
      const collapsePts = justCollapsed ? 500 * scoreState.combo : 0;
      addScore(cellPts + collapsePts, justCollapsed ? `${rec.name} 崩塌!` : '', justCollapsed);
    };

    destruction.listeners.onChainHit = (rec, cellsHit) => {
      if (gameMode === 'rampage' && rampage.finished) return;
      if (gameMode === 'precision') return;
      scoreState.chains++;
      if (gameMode === 'rampage') rampage.chainCount = scoreState.chains;
      const pts = max(1, cellsHit) * 150 * scoreState.combo;
      addScore(pts, `连锁崩塌「${rec.name}」`, true);
      if (gameMode === 'rampage' && rampage.active && !rampage.finished) {
        ctx.toastWalk(`连锁崩塌命中「${rec.name}」！倍率 ×${scoreState.combo}`, 1400);
      }
    };

    destruction.listeners.onCriticalCollapse = (rec, detachedCount, groundDestroyed) => {
      if (gameMode === 'rampage' && rampage.finished) return;
      if (gameMode === 'precision') {
        if (precision.targetRec && rec.id === precision.targetRec.id && precision.status === 'playing') {
          addScore(detachedCount * 110, '承重柱精准击穿!', true);
        }
        return;
      }
      const bonus = max(1, detachedCount) * 180 * scoreState.combo;
      addScore(bonus, `承重柱击穿 ×2.5`, true);
      physics.triggerHitstop(0.045);
      destruction.addShake(0.82);
      ctx.toastWalk(`承重结构击穿！「${rec.name}」上层 ${detachedCount} 块失稳倾覆 +${bonus.toLocaleString()}`, 1800);
      triggerAnimeFx('cutin', '承重柱击穿！', `「${rec.name}」底层承重失稳 · 上层重力倾覆崩塌`, '#ffae2b');
    };

    function onPropsDestroyed(count) {
      if (!count || count <= 0) return;
      if (gameMode === 'rampage' && rampage.finished) return;
      if (gameMode === 'precision' && precision.status !== 'playing') return;
      scoreState.props += count;
      addScore(count * 35 * scoreState.combo, count >= 4 ? `扫荡草木 ×${count}` : '', false);
    }

    // ================= PER-FRAME UPDATE & 3D ANIME CHARGE / PREVIEW FX =================
    physics.hooks.onAfterStep = (dt, rawDt) => {
      if (charging) {
        if (chargeTool === 'singularity') {
          chargeVal = clamp(chargeVal + rawDt * 0.34, 0, 1);
          if (heldBlue && !heldBlue.alive) {
            charging = false; chargeTool = null; chargeVal = 0; heldBlue = null;
            startSkillCooldown('singularity', 0);
          }
        } else {
          chargeVal = clamp(chargeVal + rawDt * 0.78, 0, 1);
          if (chargeTool === 'cannon' && chargeOrigin && chargeDir) {
            syncHeldPurpleCore(chargeOrigin, chargeDir);
          }
        }
        updateChargeHud();
      } else if (heldPurpleCore) {
        clearHeldPurpleCore();
      }

      if (detonateQueue.length > 0) {
        nextDetonateAt -= dt;
        if (nextDetonateAt <= 0) {
          const c = detonateQueue.shift();
          physics.removeStaticVisual(c.vis);
          if (destruction.triggerRepulsion) {
            destruction.triggerRepulsion(c.pos[0], c.pos[1], c.pos[2], null, 28, 300, 3600);
          } else {
            destruction.detonate(c.pos[0], c.pos[1], c.pos[2], 23, 290, 1380, 'red');
          }
          nextDetonateAt = 0.14;
        }
      }

      if (laserFlashTimer > 0) laserFlashTimer = max(0, laserFlashTimer - rawDt);

      if (scoreState.comboTimer > 0) {
        scoreState.comboTimer -= rawDt;
        if (scoreState.comboTimer <= 0) {
          scoreState.comboTimer = 0;
          if (scoreState.combo > 1) {
            scoreState.combo = 1;
            rampage.combo = 1;
          }
          updateModeHud();
        }
      } else if (scoreState.lastGain > 0 && performance.now() - scoreState.lastGainAt >= 1650) {
        scoreState.lastGain = 0;
        updateModeHud();
      }

      if (gameMode === 'rampage' && rampage.active && !rampage.finished) {
        rampage.timeLeft = max(0, rampage.timeLeft - rawDt);
        rampage.combo = scoreState.combo;
        rampage.comboTimer = scoreState.comboTimer;
        if (rampage.timeLeft <= 0) {
          rampage.finished = true;
          rampage.active = false;
          saveBestForMode();
          ctx.toastWalk(`狂潮结束！最终得分 ${scoreState.score.toLocaleString()}（最高纪录 ${scoreState.bestRampage.toLocaleString()}）`, 4500);
        }
        updateModeHud();
      }
    };

    physics.hooks.onPackFx = (playerAim) => {
      // A. 虚式·「茈」 IN-HAND SMALL GLOWING PURPLE ORB (NO HALO/BLOOM!): Rendered via smooth 3D PROTO.SPHERE (heldPurpleCore), zero obscuring rings or foggy glow!
      if (!(charging && chargeTool === 'cannon') && heldPurpleCore) {
        clearHeldPurpleCore();
      }

      // A2. 灶·「开」 SUKUNA FLAMING BOW DRAW FX: Camera-Locked Heroic 32° Angled Blazing Recurve Bow + Taut Molten Bowstring + 3D Flame Arrow!
      if (charging && chargeTool === 'meteor' && (playerAim || (chargeOrigin && chargeDir))) {
        const b = resolveCamBasis(chargeOrigin, chargeDir, playerAim || chargeBasis);
        const { eye, fx, fy, fz, rx, ry, ux: upX, uy: upY, uz: upZ } = b;

        // Heroic 32° diagonal anime combat cant strictly in true camera-local (right, up, forward) space -> ZERO drift at any pitch/yaw!
        const cantC = 0.84, cantS = 0.54;
        const bUpX = upX * cantC + rx * cantS;
        const bUpY = upY * cantC + ry * cantS;
        const bUpZ = upZ * cantC;
        const bowGrip = [
          eye[0] + fx * 6.4 + rx * 2.15 - upX * 0.25,
          eye[1] + fy * 6.4 + ry * 2.15 - upY * 0.25,
          eye[2] + fz * 6.4 - upZ * 0.25
        ];
        // Aim axis converging from drawn bow hand straight onto the distant crosshair target!
        const aimPt = [eye[0] + fx * 62, eye[1] + fy * 62, eye[2] + fz * 62];
        let ax = aimPt[0] - bowGrip[0], ay = aimPt[1] - bowGrip[1], az = aimPt[2] - bowGrip[2];
        const al = hypot(ax, ay, az) || 1;
        ax /= al; ay /= al; az /= al;

        const pullBack = 0.85 + chargeVal * 1.95;
        const bowHalfH = 2.25 + chargeVal * 0.55;
        const bowBelly = 1.45 + chargeVal * 0.35;
        const segs = 16;
        const bowPts = [];
        for (let k = 0; k <= segs; k++) {
          const s = (k / segs) * 2 - 1; // -1..1 bottom to top limb
          const absS = abs(s);
          // True Japanese Yumi / Sukuna recurve silhouette: deep forward belly + graceful swept tips!
          const curveFwd = (1 - s * s) * bowBelly + (absS > 0.72 ? (absS - 0.72) * 1.15 : 0);
          // Slight lateral turn so the curved bow profile stands out clearly against the sky
          const latShift = (1 - s * s) * 0.32;
          bowPts.push([
            bowGrip[0] + bUpX * (s * bowHalfH) + ax * curveFwd - rx * latShift,
            bowGrip[1] + bUpY * (s * bowHalfH) + ay * curveFwd - ry * latShift,
            bowGrip[2] + bUpZ * (s * bowHalfH) + az * curveFwd
          ]);
        }
        // Render blazing curved Flame Bow limbs (dark crimson contrast shell + molten golden-orange aura + white-hot core!)
        for (let k = 0; k < segs; k++) {
          const midS = abs(((k + 0.5) / segs) * 2 - 1);
          const taper = (1 - midS * 0.62) * (0.18 + chargeVal * 0.10);
          physics.addFxRibbon(bowPts[k], bowPts[k + 1], taper * 1.45, [0.38, 0.04, 0.008, 0.72], false);
          physics.addFxRibbon(bowPts[k], bowPts[k + 1], taper * 2.15, [1.0, 0.44, 0.06, 0.92], true);
          physics.addFxRibbon(bowPts[k], bowPts[k + 1], taper * 0.48, [1.0, 0.96, 0.78, 0.98], true);
        }
        // Taut molten-gold V-shaped bowstring pulled back to nock point
        const nock = [
          bowGrip[0] - ax * pullBack,
          bowGrip[1] - ay * pullBack,
          bowGrip[2] - az * pullBack
        ];
        physics.addFxRibbon(bowPts[0], nock, 0.075, [1.0, 0.88, 0.48, 0.96], true);
        physics.addFxRibbon(bowPts[segs], nock, 0.075, [1.0, 0.88, 0.48, 0.96], true);
        // Nocked 3D Sculta Flame Arrow in dramatic 3/4 view pointing straight at the crosshair!
        if (physics.pushCustomModel && physics.vecYToQuat) {
          const q = physics.vecYToQuat(ax, ay, az);
          physics.pushCustomModel({
            name: 'fugaArrow',
            x: nock[0] + ax * 2.55,
            y: nock[1] + ay * 2.55,
            z: nock[2] + az * 2.55,
            qx: q.x, qy: q.y, qz: q.z, qw: q.w,
            scale: 0.30 + chargeVal * 0.08
          });
        }
        // Crisp sleek glowing runic rings around the blazing arrowhead (never obscuring crosshair!)
        const tipPt = [nock[0] + ax * 4.5, nock[1] + ay * 4.5, nock[2] + az * 4.5];
        physics.addFxRing3D(tipPt, [ax, ay, az], 0.65 + chargeVal * 0.68, 0.055, [1.0, 0.50, 0.08, 0.90], 36, true);
        physics.addFxRing3D(tipPt, [cos(physics.simTime * 5), sin(physics.simTime * 5), 0.35], 0.48 + chargeVal * 0.45, 0.04, [1.0, 0.94, 0.62, 0.86], 28, true);
        physics.addFxLightning(bowPts[0], tipPt, 4, 0.38, 0.05, [1.0, 0.68, 0.14, 0.85]);
        physics.addFxLightning(bowPts[segs], tipPt, 4, 0.38, 0.05, [1.0, 0.68, 0.14, 0.85]);
        const nowBowMs = performance.now();
        if (nowBowMs - lastBowSparkAt >= 24 && Math.random() < 0.85) {
          lastBowSparkAt = nowBowMs;
          physics.spawnParticles(tipPt[0], tipPt[1], tipPt[2], 2, 0xff7014, { kind: 1, speed: 2.8, size: 0.72 + chargeVal * 0.45, life: 0.16, alpha: 0.72, gravityScale: -0.18 });
          physics.spawnParticles(nock[0], nock[1], nock[2], 1, 0xffe478, { kind: 2, speed: 6, size: 0.35, life: 0.22, gravityScale: 0.1 });
        }
      }

      // B. 切断世界之斩: Subtle Delicate Pure-White Blade Angle Sightline (clean visual contrast against the colossal fired wave!)
      if (physics.modeActive && physics.currentTool === 'laser' && playerAim) {
        const basis = computeLaserBasis(playerAim.dir);
        const dl = hypot(playerAim.dir[0], playerAim.dir[1], playerAim.dir[2]) || 1;
        const fx = playerAim.dir[0] / dl, fy = playerAim.dir[1] / dl, fz = playerAim.dir[2] / dl;
        const center = [playerAim.eye[0] + fx * 15, playerAim.eye[1] + fy * 15, playerAim.eye[2] + fz * 15 - 0.25];
        const u = basis.spanU;
        const half = 4.8;
        const p0 = [center[0] - u[0] * half, center[1] - u[1] * half, center[2] - u[2] * half];
        const p1 = [center[0] + u[0] * half, center[1] + u[1] * half, center[2] + u[2] * half];
        physics.addFxRibbon(p0, p1, 0.028, [1.0, 1.0, 1.0, 0.48], true);
        physics.addFxRibbon(p0, p1, 0.012, [0.06, 0.08, 0.14, 0.34], false);
      }

      // C. Post-Slash Pure-White Residual Flash!
      if (laserFlashTimer > 0 && lastLaserPlane) {
        const a = clamp(laserFlashTimer / 0.36, 0, 1);
        drawSlashPlaneFx(lastLaserPlane.point, lastLaserPlane.basis, [0.90, 0.95, 1.0, a * 0.22], [1.0, 1.0, 1.0, a], 20);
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
      if (!physics.modeActive && !physics.mapModeActive) return false;
      return charging || detonateQueue.length > 0 || laserFlashTimer > 0 ||
        (physics.modeActive && physics.currentTool === 'laser') ||
        (gameMode === 'rampage' && rampage.active && !rampage.finished) ||
        scoreState.comboTimer > 0 || scoreState.lastGain > 0;
    }

    // ================= HUD SYNCHRONIZATION =================
    function updateChargeHud() {
      const fireBtn = document.getElementById('walkTouchFire');
      if (fireBtn) fireBtn.classList.toggle('charging', charging);
      const wrap = document.getElementById('walkChargeWrap');
      const fill = document.getElementById('walkChargeFill');
      if (!wrap || !fill) return;
      wrap.hidden = !charging;
      if (charging) {
        fill.style.transform = `scaleX(${clamp(chargeVal, 0, 1)})`;
        if (chargeTool === 'singularity') {
          fill.style.background = 'linear-gradient(90deg,#0f6fff,#38d8ff,#ffffff)';
        } else if (chargeTool === 'meteor') {
          fill.style.background = chargeVal >= 0.72 ? 'linear-gradient(90deg,#ff3b08,#ff9d1c,#fff6c8)' : 'linear-gradient(90deg,#d92e08,#ff7e18)';
        } else {
          fill.style.background = chargeVal >= 0.70 ? 'linear-gradient(90deg,#1fa8ff,#c84dff,#ff2840)' : 'linear-gradient(90deg,#1fa8ff,#8f5bff)';
        }
      }
    }

    function updateC4Hud() {
      const n = c4Charges.length;
      for (const b of document.querySelectorAll('[data-detonate-btn]')) {
        b.hidden = n === 0;
        b.textContent = `解放·赫 (${n})`;
      }
    }

    const TOUCH_FIRE_META = {
      cannon:      { label: '茈',   sub: '按住蓄力', sc: '#b652ff', bg: 'radial-gradient(circle at 35% 30%,#c866ff,#5c13a8)' },
      c4:          { label: '赫',   sub: '点击轰飞', sc: '#ff3347', bg: 'radial-gradient(circle at 35% 30%,#ff4b5c,#9e1120)' },
      laser:       { label: '斩',   sub: '空间斩裂', sc: '#eef6ff', bg: 'radial-gradient(circle at 35% 30%,#f2f8ff,#66829e)', darkText: true },
      singularity: { label: '苍',   sub: '按住横扫', sc: '#28b4ff', bg: 'radial-gradient(circle at 35% 30%,#38c4ff,#0b4ea8)' },
      meteor:      { label: '开',   sub: '按住拉弓', sc: '#ff7a1f', bg: 'radial-gradient(circle at 35% 30%,#ff9824,#b82608)' },
      domino:      { label: '领域', sub: '背后展开', sc: '#e81c30', bg: 'radial-gradient(circle at 35% 30%,#e82238,#5c0510)' }
    };

    function applyPvzCooldownToElement(el, key, nowMs, compact = false) {
      if (!el) return;
      const st = cooldowns[key];
      const ownRem = st ? st.remaining : 0;
      const ownTot = st ? st.total : 1;
      const isCasting = charging && chargeTool === key;
      const isOwnCool = ownRem > 0.02;
      const isVoiceLock = !isOwnCool && !isCasting && voiceLock.remaining > 0.02;
      const isReadyFlash = !isOwnCool && !isVoiceLock && readyFlashes.has(key) && nowMs < readyFlashes.get(key);

      let pct = 0;
      let label = '';
      const useCompact = compact || (typeof window !== 'undefined' && window.innerWidth <= 900);
      if (isOwnCool) {
        pct = clamp(ownRem / max(0.05, ownTot), 0, 1);
        label = ownRem >= 10 ? `${Math.ceil(ownRem)}s` : `${ownRem.toFixed(1)}s`;
      } else if (isVoiceLock) {
        pct = clamp(voiceLock.remaining / max(0.05, voiceLock.total), 0, 1);
        label = useCompact ? `${voiceLock.remaining.toFixed(1)}s` : `咏唱 ${voiceLock.remaining.toFixed(1)}s`;
      }

      el.classList.toggle('cooling', isOwnCool);
      el.classList.toggle('voiceLocked', isVoiceLock);
      el.classList.toggle('casting', isCasting);
      el.classList.toggle('cdReady', isReadyFlash);
      el.style.setProperty('--cd', pct.toFixed(4));

      const readout = el.querySelector('.cdReadout');
      if (readout && prevCdText.get(readout) !== label) {
        prevCdText.set(readout, label);
        readout.textContent = label;
      }
    }

    function updateCooldownHud(nowMs = performance.now()) {
      for (const btn of document.querySelectorAll('#walkPhysBar [data-phys-tool]')) {
        applyPvzCooldownToElement(btn, btn.dataset.physTool, nowMs, false);
      }
      for (const btn of document.querySelectorAll('#mapPhysBar [data-phys-tool]')) {
        applyPvzCooldownToElement(btn, btn.dataset.physTool, nowMs, true);
      }
      for (const btn of document.querySelectorAll('[data-quake-btn]')) {
        applyPvzCooldownToElement(btn, 'quake', nowMs, true);
      }
      const fireBtn = document.getElementById('walkTouchFire');
      if (fireBtn) {
        applyPvzCooldownToElement(fireBtn, physics.currentTool, nowMs, true);
      }
    }

    function updateToolSubHud() {
      const deg = LASER_ANGLES[laserAngleIdx];
      const tool = physics.currentTool;
      for (const b of document.querySelectorAll('[data-laser-rot]')) {
        b.hidden = tool !== 'laser';
        b.textContent = `斩角 ${deg}°`;
      }
      for (const b of document.querySelectorAll('[data-plant-red]')) {
        b.hidden = tool !== 'c4';
      }
      const fireBtn = document.getElementById('walkTouchFire');
      if (fireBtn) {
        const m = TOUCH_FIRE_META[tool] || TOUCH_FIRE_META.cannon;
        const lbl = fireBtn.querySelector('.tfLabel');
        const sub = fireBtn.querySelector('.tfSub');
        if (lbl && sub) {
          lbl.textContent = m.label;
          sub.textContent = m.sub;
        } else {
          const sLbl = document.createElement('span');
          sLbl.className = 'tfLabel';
          sLbl.textContent = m.label;
          const sSub = document.createElement('small');
          sSub.className = 'tfSub';
          sSub.textContent = m.sub;
          const sCur = document.createElement('span');
          sCur.className = 'cdCurtain';
          sCur.setAttribute('aria-hidden', 'true');
          const sRd = document.createElement('span');
          sRd.className = 'cdReadout';
          sRd.setAttribute('aria-hidden', 'true');
          fireBtn.replaceChildren(sLbl, sSub, sCur, sRd);
        }
        fireBtn.style.setProperty('--sc', m.sc || '#38c4ff');
        fireBtn.style.background = m.bg;
        fireBtn.style.color = m.darkText ? '#0d1d29' : '#fff';
      }
      updateCooldownHud();
    }

    function updateModeHud() {
      const card = document.getElementById('gameModeHud');
      if (!card) return;
      const visible = (physics.modeActive || physics.mapModeActive);
      card.hidden = !visible;
      if (!visible) return;

      const titleEl = document.getElementById('gmTitle');
      const bodyEl = document.getElementById('gmBody');
      const badgeEl = document.getElementById('gmBadge');
      const scoreEl = document.getElementById('gmScoreVal');
      const deltaEl = document.getElementById('gmDelta');
      const replayBtn = document.getElementById('gmReplayBtn');
      if (!titleEl || !bodyEl || !badgeEl) return;

      if (scoreEl) scoreEl.textContent = scoreState.score.toLocaleString();
      if (deltaEl) {
        const fresh = scoreState.lastGain > 0 && (performance.now() - scoreState.lastGainAt < 1600);
        deltaEl.hidden = !fresh;
        if (fresh) {
          deltaEl.textContent = scoreState.lastGainLabel
            ? `+${scoreState.lastGain.toLocaleString()} ${scoreState.lastGainLabel}`
            : `+${scoreState.lastGain.toLocaleString()}`;
        }
      }

      if (gameMode === 'sandbox') {
        const rank = getSorcererRank(scoreState.score);
        titleEl.textContent = '自由沙盒';
        badgeEl.textContent = scoreState.combo > 1 ? `×${scoreState.combo} 连击 · ${rank}` : rank;
        badgeEl.className = scoreState.combo >= 3 || scoreState.score >= 15000 ? 'gmBadge hot' : 'gmBadge';
        bodyEl.textContent = `毁楼 ${scoreState.buildings} · 单元 ${scoreState.cells} · 草木 ${scoreState.props} · 最高 ${scoreState.bestSandbox.toLocaleString()}`;
        if (replayBtn) replayBtn.hidden = true;
      } else if (gameMode === 'precision' && precision.mission) {
        const m = precision.mission;
        const tPct = precision.targetRec ? round(precision.targetRec.destroyedRatio * 100) : 0;
        let maxCol = 0;
        for (const pr of precision.protectRecs) maxCol = max(maxCol, round(pr.destroyedRatio * 100));
        titleEl.textContent = m.title;
        if (precision.status === 'won') {
          badgeEl.textContent = precision.rank;
          badgeEl.className = 'gmBadge win';
          bodyEl.textContent = `目标 ${tPct}% · 误伤 ${maxCol}% · 施术 ${precision.actionsUsed} 次 · 最高 ${scoreState.bestPrecision.toLocaleString()}`;
          if (replayBtn) { replayBtn.hidden = false; replayBtn.textContent = '再来一局'; }
        } else if (precision.status === 'failed') {
          badgeEl.textContent = '任务失败';
          badgeEl.className = 'gmBadge fail';
          bodyEl.textContent = `${precision.failReason} · 点击「重试」或按 X`;
          if (replayBtn) { replayBtn.hidden = false; replayBtn.textContent = '重新挑战'; }
        } else {
          badgeEl.textContent = `目标 ${tPct}% / ${m.targetPct}%`;
          badgeEl.className = 'gmBadge';
          bodyEl.textContent = `拆「${precision.targetRec ? precision.targetRec.name : m.targetName}」· 误伤 ${maxCol}/${m.maxCollateralPct}% · 施术 ${precision.actionsUsed}`;
          if (replayBtn) replayBtn.hidden = true;
        }
      } else if (gameMode === 'rampage') {
        titleEl.textContent = '60 秒涉谷狂潮';
        if (rampage.finished) {
          badgeEl.textContent = `${getSorcererRank(scoreState.score)} · 完结`;
          badgeEl.className = 'gmBadge win';
          bodyEl.textContent = `毁楼 ${scoreState.buildings} · 连锁 ${scoreState.chains} 次 · 最高 ${scoreState.bestRampage.toLocaleString()}`;
          if (replayBtn) { replayBtn.hidden = false; replayBtn.textContent = '再来一局'; }
        } else {
          badgeEl.textContent = `${rampage.timeLeft.toFixed(1)}s · ×${scoreState.combo}`;
          badgeEl.className = scoreState.combo >= 3 || rampage.timeLeft <= 10 ? 'gmBadge hot' : 'gmBadge';
          bodyEl.textContent = `毁楼 ${scoreState.buildings} · 连锁 ${scoreState.chains} · 最高 ${scoreState.bestRampage.toLocaleString()}`;
          if (replayBtn) replayBtn.hidden = true;
        }
      }
    }

    const origSetTool = physics.setTool;
    physics.setTool = (tool) => {
      cancelCharge();
      origSetTool(tool);
      updateToolSubHud();
      if (ctx.isWalkActive()) ctx.requestWalk();
    };
    const origCycleTool = physics.cycleTool;
    if (origCycleTool) {
      physics.cycleTool = (delta = 1) => {
        const order = physics.TOOL_ORDER || ['singularity', 'c4', 'cannon', 'laser', 'meteor', 'domino'];
        const idx = order.indexOf(physics.currentTool);
        const next = order[((idx < 0 ? 0 : idx) + (delta >= 0 ? 1 : -1) + order.length) % order.length];
        physics.setTool(next);
        return next;
      };
    }

    physics.hooks.onModeChange = (mode, active) => {
      cancelCharge();
      if (!active && !physics.modeActive && !physics.mapModeActive) {
        rampage.active = false;
      }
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
      resetCooldowns();
      laserFlashTimer = 0;
      if (ctx.triggerAnimeFx) ctx.triggerAnimeFx('clear-shrine');
      if (origReset) origReset(solids);
      if (gameMode === 'precision') startPrecisionMission();
      else if (gameMode === 'rampage') startRampage();
      else { resetLiveScore(); updateModeHud(); }
    };

    function onRebuild() {
      cancelCharge();
      clearAllC4();
      resetCooldowns();
      laserFlashTimer = 0;
      if (ctx.triggerAnimeFx) ctx.triggerAnimeFx('clear-shrine');
      if (gameMode === 'precision') startPrecisionMission();
      else if (gameMode === 'rampage') startRampage();
      else { resetLiveScore(); updateModeHud(); }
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
      SKILL_COOLDOWNS,
      VOICE_LOCK_DURATIONS,
      isHoldTool,
      canCast,
      resetCooldowns,
      getCooldownState,
      updateCooldownHud,
      beginCharge,
      updateChargeAim,
      releaseCharge,
      cancelCharge,
      fireWalkPrimary,
      fireWalkSecondary,
      fireMapClick,
      detonateAllC4,
      cycleLaserAngle,
      fireMalevolentShrine,
      triggerQuake,
      spawnCratePyramid,
      setGameMode,
      getPrecisionMissionInfo,
      onPropsDestroyed,
      toggleBulletTime,
      hasLiveFxPreview,
      onRebuild,
      updateModeHud,
      updateToolSubHud,
      updateC4Hud,
      get gameMode() { return gameMode; },
      get scoreState() { return scoreState; },
      get charging() { return charging; },
      get c4Count() { return c4Charges.length; },
      get laserAngleDeg() { return LASER_ANGLES[laserAngleIdx]; },
      get precision() { return precision; },
      get rampage() { return rampage; }
    };
  }

  global.CampusGameplay = { create, TOOL_META };
})(typeof window !== 'undefined' ? window : globalThis);
