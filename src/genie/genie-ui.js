'use strict';
(() => {
  const overlay = document.getElementById('genieWorld');
  const openBtn = document.getElementById('enterGenie');
  if (!overlay || !openBtn) return;

  const videoEl = document.getElementById('genieVideo');
  const startBtn = document.getElementById('genieStartBtn');
  const stopBtn = document.getElementById('genieStopBtn');
  const closeBtn = document.getElementById('genieCloseBtn');
  const promptInput = document.getElementById('geniePrompt');
  const seedToggle = document.getElementById('genieUseSeed');
  const statusEl = document.getElementById('genieStatus');
  const timerEl = document.getElementById('genieTimer');
  const errorEl = document.getElementById('genieError');
  const setupCard = document.getElementById('genieSetupCard');
  const liveHud = document.getElementById('genieLiveHud');
  const steerForm = document.getElementById('genieSteerForm');
  const steerInput = document.getElementById('genieSteerInput');
  const steerBtn = document.getElementById('genieSteerBtn');

  const CAMPUS_PRESETS = [
    {
      label: '屯溪路 · 主楼中轴',
      prompt:
        'Continuous first-person walking POV moving briskly down the sunlit stone central avenue of Hefei University of Technology Tunxi Road campus toward the grand historic red-brick Soviet-era Main Teaching Building with stone portico columns, flanked by tall plane trees swaying in a gentle breeze. Crisp footsteps on granite paving, rustling leaves, and distant birdsong.',
    },
    {
      label: '屯溪路 · 斛兵塘畔',
      prompt:
        'Continuous first-person walking POV strolling along the wooden lakeside boardwalk beside Hubing Pond on campus, sunlit ripples reflecting weeping willows and the historic red-brick campus museum across the water. Natural crunch of footsteps on timber planks and gentle water lapping against the stone bank.',
    },
    {
      label: '翡翠湖 · 励人湖谷',
      prompt:
        'Continuous first-person walking POV crossing a curved stone footbridge over Liren Lake in Emerald Lake campus, modern curved lakeside library and twin glass research towers rising ahead under clear morning sky. Crisp shoes clicking on stone bridge tiles, gentle breeze through reeds, and soft water ripples.',
    },
    {
      label: '宣城 · 敬亭湖畔',
      prompt:
        'Continuous first-person walking POV advancing along the tree-lined stone promenade of Xuancheng campus overlooking Jingting Lake with traditional Hui-style white walls, dark tiled roofs, and distant green hills. Clear footsteps on stone tiles and wind rustling lakeside bamboo.',
    },
  ];

  const KEY_TO_GENIE = {
    KeyW: 'key_w',
    KeyA: 'key_a',
    KeyS: 'key_s',
    KeyD: 'key_d',
    ArrowUp: 'arrow_up',
    ArrowDown: 'arrow_down',
    ArrowLeft: 'arrow_left',
    ArrowRight: 'arrow_right',
  };

  const QUICK_STEERS = {
    KeyE: 'Walk briskly forward onto the sunlit stone courtyard ahead with crisp footsteps.',
    KeyQ: 'A light refreshing spring rain begins falling, creating shimmering puddles and soft raindrop taps on stone.',
    KeyR: 'Warm golden sunset sunlight sweeps across the campus buildings and casts long dramatic shadows.',
    Space: 'Vault smoothly forward with a lively stride over the low garden curb onto the lawn path.',
  };

  let activeSession = null;
  let connecting = false;
  let countdownId = 0;
  let sessionDeadline = 0;
  let genieClientPromise = null;
  let genieAvailable = false;
  const heldKeys = new Set();

  async function syncGenieAvailability() {
    if (window.location.protocol === 'file:') {
      genieAvailable = false;
      openBtn.hidden = true;
      return;
    }
    try {
      const resp = await fetch('/api/health', { cache: 'no-store' });
      if (!resp.ok) {
        genieAvailable = false;
        openBtn.hidden = true;
        return;
      }
      const data = await resp.json().catch(() => null);
      genieAvailable = Boolean(data && data.genieConfigured === true);
      openBtn.hidden = !genieAvailable;
    } catch {
      genieAvailable = false;
      openBtn.hidden = true;
    }
  }

  function ensureGenieClient() {
    if (window.HFUTGenieClient && typeof window.HFUTGenieClient.startGenieWorld === 'function') {
      return Promise.resolve(window.HFUTGenieClient);
    }
    if (genieClientPromise) return genieClientPromise;
    genieClientPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'lib/genie-world-client.js';
      s.async = true;
      s.onload = () => {
        if (window.HFUTGenieClient && typeof window.HFUTGenieClient.startGenieWorld === 'function') {
          resolve(window.HFUTGenieClient);
        } else {
          genieClientPromise = null;
          reject(new Error('Genie 4 客户端模块初始化失败，请刷新重试。'));
        }
      };
      s.onerror = () => {
        genieClientPromise = null;
        s.remove();
        reject(new Error('无法加载 Genie 4 客户端模块，请检查网络后重试。'));
      };
      document.head.appendChild(s);
    });
    return genieClientPromise;
  }

  function setError(msg) {
    if (!msg) {
      errorEl.hidden = true;
      errorEl.textContent = '';
      return;
    }
    errorEl.textContent = msg;
    errorEl.hidden = false;
  }

  function setStatus(msg) {
    statusEl.textContent = msg || '';
  }

  function formatSeconds(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function buildContextPrompt() {
    const idx = typeof ci === 'number' ? ci : 0;
    const preset = CAMPUS_PRESETS[idx] || CAMPUS_PRESETS[0];
    const selName = typeof selected !== 'undefined' && selected && selected.name ? selected.name : '';
    if (selName) {
      return `${preset.prompt} Focusing forward toward the landmark ${selName}.`;
    }
    return preset.prompt;
  }

  function captureCampusSeedJpeg() {
    try {
      const terrainCanvas = document.getElementById('terrain');
      const sceneCanvas = document.getElementById('scene');
      if (!terrainCanvas && !sceneCanvas) return null;
      const off = document.createElement('canvas');
      off.width = 640;
      off.height = 360;
      const ctx = off.getContext('2d');
      ctx.fillStyle = '#e9f0ed';
      ctx.fillRect(0, 0, off.width, off.height);

      const drawCover = (src) => {
        if (!src || !src.width || !src.height) return;
        const srcRatio = src.width / src.height;
        const dstRatio = off.width / off.height;
        let sx = 0, sy = 0, sw = src.width, sh = src.height;
        if (srcRatio > dstRatio) {
          sw = src.height * dstRatio;
          sx = (src.width - sw) * 0.5;
        } else {
          sh = src.width / dstRatio;
          sy = (src.height - sh) * 0.5;
        }
        ctx.drawImage(src, sx, sy, sw, sh, 0, 0, off.width, off.height);
      };

      if (typeof draw === 'function') draw(false);
      drawCover(terrainCanvas);
      drawCover(sceneCanvas);

      for (const q of [0.76, 0.62, 0.48, 0.36, 0.28]) {
        const dataUrl = off.toDataURL('image/jpeg', q);
        const comma = dataUrl.indexOf(',');
        if (comma < 0) continue;
        const b64 = dataUrl.slice(comma + 1);
        const rawBytes = Math.floor((b64.length * 3) / 4);
        if (rawBytes > 0 && rawBytes < 44000) return b64;
      }
      return null;
    } catch {
      return null;
    }
  }

  function releaseAllHeldKeys() {
    if (!activeSession) {
      heldKeys.clear();
      return;
    }
    for (const input of heldKeys) {
      activeSession.sendKey('key_up', input).catch(() => {});
    }
    heldKeys.clear();
    overlay.querySelectorAll('[data-genie-key].pressed').forEach((b) => b.classList.remove('pressed'));
  }

  function stopCountdown() {
    if (countdownId) {
      clearInterval(countdownId);
      countdownId = 0;
    }
    timerEl.textContent = '02:00';
  }

  function startCountdown() {
    stopCountdown();
    sessionDeadline = Date.now() + 120000;
    timerEl.textContent = '02:00';
    countdownId = setInterval(() => {
      const rem = (sessionDeadline - Date.now()) / 1000;
      timerEl.textContent = formatSeconds(rem);
      if (rem <= 0) {
        stopSession('已达到 120 秒单次会话上限，实时世界已自动结束。');
      }
    }, 250);
  }

  async function stopSession(reason) {
    stopCountdown();
    releaseAllHeldKeys();
    const s = activeSession;
    activeSession = null;
    connecting = false;
    startBtn.disabled = false;
    setupCard.hidden = false;
    liveHud.hidden = true;
    stopBtn.hidden = true;
    if (s) {
      setStatus('正在结束会话并停止推流…');
      await s.stop();
    }
    if (videoEl) {
      videoEl.srcObject = null;
    }
    setStatus(reason || '会话已停止');
  }

  async function triggerSteer(text) {
    if (!activeSession) return;
    const rem = activeSession.getCooldownRemaining();
    if (rem > 0) {
      setStatus(`指令冷却中（${(rem / 1000).toFixed(1)}s）`);
      return;
    }
    const clean = String(text || '').trim();
    if (!clean) return;
    setStatus('正在向实时世界发送事件指令…');
    steerBtn.disabled = true;
    try {
      await activeSession.steerWorld(clean);
      setStatus('实时推流中 · WASD 移动 / 方向键转向');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setTimeout(() => {
        steerBtn.disabled = false;
      }, 400);
    }
  }

  async function startSession() {
    if (connecting || activeSession) return;
    const worldPrompt = (promptInput.value || '').trim() || buildContextPrompt();
    setError('');
    connecting = true;
    startBtn.disabled = true;
    setStatus('正在加载实时世界模块并申请临时令牌…');

    try {
      await ensureGenieClient();
      setStatus('正在向服务端申请临时令牌并建立 WebRTC 连接…');
      const resp = await fetch('/api/genie/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.interactionId || !data.authToken) {
        throw new Error(data.error || `服务端返回错误 (${resp.status})`);
      }

      const refB64 = seedToggle.checked ? captureCampusSeedJpeg() : null;
      setStatus('已获取令牌，正在初始化 Genie 4 实时世界（720p · 24fps）…');

      const session = await window.HFUTGenieClient.startGenieWorld({
        videoEl,
        interactionId: data.interactionId,
        authToken: data.authToken,
        worldPrompt,
        referenceImageBase64: refB64,
        onError: (msg) => {
          setError(msg);
          stopSession('实时世界连接中断');
        },
        onEnded: () => {
          stopSession('实时世界会话已结束');
        },
      });

      if (!connecting) {
        await session.stop();
        return;
      }

      activeSession = session;
      connecting = false;
      setupCard.hidden = true;
      liveHud.hidden = false;
      stopBtn.hidden = false;
      setStatus('实时推流中 · WASD 移动 / 方向键转向');
      startCountdown();
      videoEl.play?.().catch(() => {});
    } catch (err) {
      connecting = false;
      startBtn.disabled = false;
      setError(err instanceof Error ? err.message : String(err));
      setStatus('启动失败');
    }
  }

  function setBackgroundInert(inert) {
    for (const el of document.querySelectorAll('body > header,body > main,body > aside,body > footer,body > #expand,body > #control,body > #topoLegend')) {
      el.inert = inert;
    }
  }

  function openOverlay() {
    if (!overlay.hidden) return;
    if (typeof walk !== 'undefined' && walk && walk.active) walk.exit();
    if (typeof stop === 'function') stop();
    promptInput.value = buildContextPrompt();
    if (!genieAvailable) {
      setError('服务端未配置 GEMINI_API_KEY，请在 .env 中填入密钥并重启服务后启用 Genie 4 实时世界。');
      setStatus('未配置 API Key');
    } else {
      setError('');
      setStatus('就绪 · 单次会话最长 120 秒');
      ensureGenieClient().catch(() => {});
    }
    overlay.hidden = false;
    setBackgroundInert(true);
    promptInput.focus({ preventScroll: true });
  }

  async function closeOverlay() {
    if (overlay.hidden) return;
    await stopSession('');
    overlay.hidden = true;
    setBackgroundInert(false);
    openBtn.focus({ preventScroll: true });
  }

  // Populate campus preset buttons
  const presetsHost = document.getElementById('geniePresets');
  if (presetsHost) {
    presetsHost.replaceChildren();
    for (const preset of CAMPUS_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'geniePresetBtn';
      btn.textContent = preset.label;
      btn.onclick = () => {
        promptInput.value = preset.prompt;
      };
      presetsHost.append(btn);
    }
  }

  openBtn.addEventListener('click', openOverlay);
  startBtn.addEventListener('click', startSession);
  stopBtn.addEventListener('click', () => stopSession('已手动停止实时世界'));
  closeBtn.addEventListener('click', closeOverlay);

  steerForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = steerInput.value.trim();
    if (!val) return;
    steerInput.value = '';
    triggerSteer(val);
  });

  overlay.querySelectorAll('[data-genie-steer]').forEach((btn) => {
    btn.addEventListener('click', () => triggerSteer(btn.getAttribute('data-genie-steer')));
  });

  // On-screen WASD / Arrow hold controls
  overlay.querySelectorAll('[data-genie-key]').forEach((btn) => {
    const input = btn.getAttribute('data-genie-key');
    const down = (e) => {
      e.preventDefault();
      if (!activeSession || heldKeys.has(input)) return;
      heldKeys.add(input);
      btn.classList.add('pressed');
      activeSession.sendKey('key_down', input).catch(() => {});
    };
    const up = (e) => {
      e.preventDefault();
      if (!heldKeys.has(input)) return;
      heldKeys.delete(input);
      btn.classList.remove('pressed');
      activeSession?.sendKey('key_up', input).catch(() => {});
    };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointerleave', up);
    btn.addEventListener('pointercancel', up);
  });

  window.addEventListener('keydown', (e) => {
    if (overlay.hidden) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeOverlay();
      return;
    }
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (!activeSession) return;

    const mapped = KEY_TO_GENIE[e.code];
    if (mapped) {
      e.preventDefault();
      if (e.repeat || heldKeys.has(mapped)) return;
      heldKeys.add(mapped);
      activeSession.sendKey('key_down', mapped).catch(() => {});
      return;
    }
    if (!e.repeat && QUICK_STEERS[e.code]) {
      e.preventDefault();
      triggerSteer(QUICK_STEERS[e.code]);
    }
  });

  window.addEventListener('keyup', (e) => {
    if (overlay.hidden || !activeSession) return;
    const mapped = KEY_TO_GENIE[e.code];
    if (mapped && heldKeys.has(mapped)) {
      heldKeys.delete(mapped);
      activeSession.sendKey('key_up', mapped).catch(() => {});
    }
  });

  window.addEventListener('blur', releaseAllHeldKeys);

  // Explicitly call session.complete() on page unload/hide so server billing stops immediately.
  const cleanupOnUnload = () => {
    if (activeSession) {
      activeSession.stop().catch(() => {});
      activeSession = null;
    }
  };
  window.addEventListener('pagehide', cleanupOnUnload);
  window.addEventListener('beforeunload', cleanupOnUnload);

  syncGenieAvailability();
})();
