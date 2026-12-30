/*!
 * HFUT-3D v3.1 — Multi-Material Procedural Web Audio Engine + Pure-Vocal Original Anime Voice System
 * Features offline Base64 Web Audio decoding (zero-CORS file:// compatible), cinematic SFX ducking
 * when iconic Japanese seiyuu lines play, anti-overlap crossfading, and Bullet-Time pitch shift.
 */
(function (global) {
  'use strict';

  const { min, max } = Math;
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  function base64DataUriToArrayBuffer(uri) {
    const idx = uri.indexOf(',');
    const b64 = idx >= 0 ? uri.slice(idx + 1) : uri;
    const bin = atob(b64);
    const len = bin.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  function create() {
    let ac = null;
    let sfxBus = null;
    let voiceBus = null;
    let noiseBuf = null;
    let muted = false;
    let timeScale = 1.0;

    // Pure-vocal anime voice buffers & official anime SFX buffers
    const rawVoices = global.CAMPUS_VOICES || {};
    const rawSfx = global.CAMPUS_SFX || {};
    const voiceBuffers = new Map();
    const sfxBuffers = new Map();
    const decodingPromises = new Map();
    const sfxDecodePromises = new Map();
    let activeVoiceNode = null;
    let activeVoiceGain = null;
    let activeHtmlAudio = null;
    let duckRestoreTimer = 0;
    const lastPlayedAt = new Map();

    function ensure() {
      if (muted) return null;
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!ac) {
        try {
          ac = new AudioCtx();
          sfxBus = ac.createGain();
          sfxBus.gain.value = 1.0;
          sfxBus.connect(ac.destination);

          voiceBus = ac.createGain();
          voiceBus.gain.value = 1.15;
          // Gentle speech presence EQ so seiyuu vocals cut cleanly above collapsing rubble!
          const presence = ac.createBiquadFilter();
          presence.type = 'peaking';
          presence.frequency.value = 2800;
          presence.Q.value = 1.0;
          presence.gain.value = 1.4;
          voiceBus.connect(presence);
          presence.connect(ac.destination);
        } catch { return null; }
      }
      if (ac.state === 'suspended') {
        try { Promise.resolve(ac.resume()).catch(() => {}); } catch {}
      }
      if (!noiseBuf && ac) {
        const len = ac.sampleRate * 2.0;
        noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ac && decodingPromises.size === 0 && Object.keys(rawVoices).length > 0) {
        preloadVoices();
      }
      return ac;
    }

    function decodeOneVoice(key) {
      if (!ac || !rawVoices[key]) return Promise.resolve(null);
      if (voiceBuffers.has(key)) return Promise.resolve(voiceBuffers.get(key));
      if (decodingPromises.has(key)) return decodingPromises.get(key);
      const p = (async () => {
        try {
          const ab = base64DataUriToArrayBuffer(rawVoices[key]);
          const buf = await ac.decodeAudioData(ab);
          voiceBuffers.set(key, buf);
          return buf;
        } catch (err) {
          return null;
        }
      })();
      decodingPromises.set(key, p);
      return p;
    }

    function decodeOneSfx(key) {
      if (!ac || !rawSfx[key]) return Promise.resolve(null);
      if (sfxBuffers.has(key)) return Promise.resolve(sfxBuffers.get(key));
      if (sfxDecodePromises.has(key)) return sfxDecodePromises.get(key);
      const p = (async () => {
        try {
          const ab = base64DataUriToArrayBuffer(rawSfx[key]);
          const buf = await ac.decodeAudioData(ab);
          sfxBuffers.set(key, buf);
          return buf;
        } catch {
          return null;
        }
      })();
      sfxDecodePromises.set(key, p);
      return p;
    }

    function preloadVoices() {
      if (!ac) return Promise.resolve([]);
      return Promise.all([
        ...Object.keys(rawVoices).map(k => decodeOneVoice(k)),
        ...Object.keys(rawSfx).map(k => decodeOneSfx(k))
      ]);
    }

    function playAnimeSfx(key, opts = {}) {
      if (muted || !rawSfx[key]) return false;
      const c = ensure();
      if (!c) return false;
      if (!sfxBuffers.has(key)) {
        decodeOneSfx(key);
        return false;
      }
      const buf = sfxBuffers.get(key);
      const src = c.createBufferSource();
      const g = c.createGain();
      src.buffer = buf;
      src.playbackRate.value = opts.rate ?? pitchFactor();
      g.gain.setValueAtTime(clamp(opts.volume ?? 0.78, 0.1, 1.3), c.currentTime);
      src.connect(g);
      g.connect(sfxOut(c));
      src.start(c.currentTime);
      return true;
    }

    function stopCurrentVoice(fadeSec = 0.045) {
      if (activeVoiceNode && ac && activeVoiceGain) {
        try {
          const now = ac.currentTime;
          activeVoiceGain.gain.cancelScheduledValues(now);
          activeVoiceGain.gain.setValueAtTime(max(0.001, activeVoiceGain.gain.value), now);
          activeVoiceGain.gain.exponentialRampToValueAtTime(0.0008, now + fadeSec);
          activeVoiceNode.stop(now + fadeSec + 0.01);
        } catch {}
      }
      activeVoiceNode = null;
      activeVoiceGain = null;
      if (activeHtmlAudio) {
        try { activeHtmlAudio.pause(); activeHtmlAudio.currentTime = 0; } catch {}
        activeHtmlAudio = null;
      }
    }

    function duckSfxForVoice(durationSec = 1.6) {
      if (!ac || !sfxBus) return;
      const now = ac.currentTime;
      try {
        sfxBus.gain.cancelScheduledValues(now);
        sfxBus.gain.setValueAtTime(sfxBus.gain.value, now);
        sfxBus.gain.linearRampToValueAtTime(0.52, now + 0.06);
        clearTimeout(duckRestoreTimer);
        duckRestoreTimer = setTimeout(() => {
          if (!ac || !sfxBus) return;
          const t = ac.currentTime;
          sfxBus.gain.cancelScheduledValues(t);
          sfxBus.gain.setValueAtTime(sfxBus.gain.value, t);
          sfxBus.gain.linearRampToValueAtTime(1.0, t + 0.35);
        }, Math.round(clamp(durationSec, 0.4, 4.8) * 1000));
      } catch {}
    }

    /**
     * Play a pure-vocal Japanese anime skill voice line.
     * Uses decoded Web Audio AudioBuffer with instant HTMLAudio fallback on very first click.
     */
    function playVoice(key, opts = {}) {
      if (muted || !rawVoices[key]) return false;
      const nowMs = performance.now();
      const cooldownMs = opts.cooldownMs ?? 120;
      if (cooldownMs > 0 && nowMs - (lastPlayedAt.get(key) || 0) < cooldownMs) return false;
      lastPlayedAt.set(key, nowMs);

      const c = ensure();
      const vol = clamp(opts.volume ?? 1.0, 0.1, 1.4);
      // Keep voice lines natural & badass (subtle 0.94 cinematic weight in bullet-time, never slow whale distortion!)
      const rate = opts.rate ?? (timeScale < 0.5 && !opts.ignoreSlow ? 0.94 : 1.0);

      stopCurrentVoice(opts.fadePrev ?? 0.045);

      if (c && voiceBuffers.has(key)) {
        const buf = voiceBuffers.get(key);
        const src = c.createBufferSource();
        const g = c.createGain();
        src.buffer = buf;
        src.playbackRate.value = rate;
        g.gain.setValueAtTime(vol, c.currentTime);
        src.connect(g);
        g.connect(voiceBus || c.destination);
        src.onended = () => {
          if (activeVoiceNode === src) { activeVoiceNode = null; activeVoiceGain = null; }
        };
        activeVoiceNode = src;
        activeVoiceGain = g;
        src.start(c.currentTime);
        duckSfxForVoice(buf.duration / rate);
        return true;
      }

      // Instant fallback while decodeAudioData finishes on very first click!
      if (c) decodeOneVoice(key);
      try {
        const a = new Audio(rawVoices[key]);
        a.volume = clamp(vol * 0.95, 0, 1);
        a.playbackRate = rate;
        activeHtmlAudio = a;
        a.onended = () => { if (activeHtmlAudio === a) activeHtmlAudio = null; };
        Promise.resolve(a.play()).catch(() => {});
        duckSfxForVoice(1.8);
        return true;
      } catch {
        return false;
      }
    }

    // Helper: route all procedural SFX into sfxBus so vocals duck explosions cleanly!
    function sfxOut(c) { return sfxBus || c.destination; }

    // Slow-motion pitch factor: smoothly drops pitch in bullet time (0.45..1.0)
    function pitchFactor() {
      return clamp(0.42 + 0.58 * Math.sqrt(clamp(timeScale, 0.04, 1.0)), 0.42, 1.0);
    }

    function playCannonFire(charge = 0.5) {
      const c = ensure();
      if (!c) return;
      const now = c.currentTime, pf = pitchFactor();
      const osc = c.createOscillator(), g = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime((135 + charge * 75) * pf, now);
      osc.frequency.exponentialRampToValueAtTime(28 * pf, now + 0.22 / pf);
      g.gain.setValueAtTime(0.18 + charge * 0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.25 / pf);
      osc.connect(g); g.connect(sfxOut(c));
      osc.start(now); osc.stop(now + 0.26 / pf);

      if (noiseBuf) {
        const n = c.createBufferSource(), flt = c.createBiquadFilter(), ng = c.createGain();
        n.buffer = noiseBuf;
        n.playbackRate.value = pf;
        flt.type = 'lowpass';
        flt.frequency.setValueAtTime((900 + charge * 700) * pf, now);
        flt.frequency.exponentialRampToValueAtTime(160 * pf, now + 0.2 / pf);
        ng.gain.setValueAtTime(0.16 + charge * 0.1, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.22 / pf);
        n.connect(flt); flt.connect(ng); ng.connect(sfxOut(c));
        n.start(now, 0, 0.24 / pf);
      }
    }

    function playGlassShatter(intensity = 0.8) {
      const c = ensure();
      if (!c) return;
      const now = c.currentTime, pf = pitchFactor();
      const shards = 5 + Math.floor(intensity * 4);
      for (let i = 0; i < shards; i++) {
        const t = now + i * 0.018 / pf + Math.random() * 0.025;
        const osc = c.createOscillator(), g = c.createGain();
        osc.type = 'sine';
        const freq = (2400 + Math.random() * 4400) * pf;
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.84, t + 0.09 / pf);
        g.gain.setValueAtTime(0.045 * clamp(intensity, 0.3, 1.0), t);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.11 / pf);
        osc.connect(g); g.connect(sfxOut(c));
        osc.start(t); osc.stop(t + 0.12 / pf);
      }
      if (noiseBuf) {
        const src = c.createBufferSource(), hp = c.createBiquadFilter(), g = c.createGain();
        src.buffer = noiseBuf;
        src.playbackRate.value = pf;
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(3200 * pf, now);
        g.gain.setValueAtTime(0.14 * intensity, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.26 / pf);
        src.connect(hp); hp.connect(g); g.connect(sfxOut(c));
        src.start(now, Math.random() * 0.3, 0.28 / pf);
      }
    }

    function playMaterialImpact(material = 'concrete', intensity = 0.6) {
      if (material === 'glass') { playGlassShatter(intensity); return; }
      const c = ensure();
      if (!c || !noiseBuf) return;
      const now = c.currentTime, pf = pitchFactor();
      const src = c.createBufferSource(), flt = c.createBiquadFilter(), g = c.createGain();
      src.buffer = noiseBuf;
      src.playbackRate.value = pf;
      flt.type = 'bandpass';
      const baseF = material === 'brick' ? 760 : material === 'roof' ? 1150 : 380;
      flt.frequency.setValueAtTime((baseF + intensity * 380) * pf, now);
      flt.Q.value = material === 'brick' ? 1.6 : 1.0;
      g.gain.setValueAtTime(clamp(intensity, 0.15, 1.0) * 0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.20 / pf);
      src.connect(flt); flt.connect(g); g.connect(sfxOut(c));
      src.start(now, Math.random() * 0.5, 0.22 / pf);
    }

    function playCollapse(scale = 1.0) {
      const c = ensure();
      if (!c || !noiseBuf) return;
      const now = c.currentTime, pf = pitchFactor();
      const dur = (1.1 + scale * 0.5) / pf;
      const src = c.createBufferSource(), flt = c.createBiquadFilter(), g = c.createGain();
      src.buffer = noiseBuf;
      src.playbackRate.value = pf * 0.85;
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(520 * pf, now);
      flt.frequency.exponentialRampToValueAtTime(80 * pf, now + dur);
      g.gain.setValueAtTime(0.03, now);
      g.gain.linearRampToValueAtTime(min(0.36, 0.25 * scale), now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(flt); flt.connect(g); g.connect(sfxOut(c));
      src.start(now, 0, min(1.95, dur));

      // Secondary cracking snaps
      for (let i = 0; i < 4; i++) {
        const t = now + (0.05 + i * 0.15 + Math.random() * 0.06) / pf;
        const s2 = c.createBufferSource(), bp = c.createBiquadFilter(), g2 = c.createGain();
        s2.buffer = noiseBuf; s2.playbackRate.value = pf;
        bp.type = 'bandpass'; bp.frequency.setValueAtTime((550 + Math.random() * 750) * pf, t); bp.Q.value = 1.8;
        g2.gain.setValueAtTime(0.14 - i * 0.025, t);
        g2.gain.exponentialRampToValueAtTime(0.001, t + 0.16 / pf);
        s2.connect(bp); bp.connect(g2); g2.connect(sfxOut(c));
        s2.start(t, Math.random() * 0.4, 0.18 / pf);
      }
    }

    function playExplosion(scale = 1.0) {
      const c = ensure();
      if (!c || !noiseBuf) return;
      const now = c.currentTime, pf = pitchFactor();
      const dur = (0.55 + scale * 0.35) / pf;

      const osc = c.createOscillator(), og = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(125 * pf, now);
      osc.frequency.exponentialRampToValueAtTime(22 * pf, now + dur * 0.78);
      og.gain.setValueAtTime(min(0.36, 0.25 * scale), now);
      og.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.85);
      osc.connect(og); og.connect(sfxOut(c));
      osc.start(now); osc.stop(now + dur);

      const src = c.createBufferSource(), flt = c.createBiquadFilter(), ng = c.createGain();
      src.buffer = noiseBuf; src.playbackRate.value = pf;
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(1100 * pf, now);
      flt.frequency.exponentialRampToValueAtTime(120 * pf, now + dur);
      ng.gain.setValueAtTime(min(0.36, 0.26 * scale), now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(flt); flt.connect(ng); ng.connect(sfxOut(c));
      src.start(now, 0, min(1.95, dur));
    }

    function playC4Plant() {
      const c = ensure();
      if (!c) return;
      const now = c.currentTime;
      const osc = c.createOscillator(), g = c.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(1320, now);
      osc.frequency.setValueAtTime(1760, now + 0.045);
      g.gain.setValueAtTime(0.07, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(g); g.connect(sfxOut(c));
      osc.start(now); osc.stop(now + 0.12);
    }

    function playLaserSlice() {
      const c = ensure();
      if (!c) return;
      const now = c.currentTime, pf = pitchFactor();
      const osc = c.createOscillator(), flt = c.createBiquadFilter(), g = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(680 * pf, now);
      osc.frequency.exponentialRampToValueAtTime(140 * pf, now + 0.34 / pf);
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime(1600 * pf, now);
      flt.frequency.exponentialRampToValueAtTime(420 * pf, now + 0.34 / pf);
      flt.Q.value = 3.2;
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.36 / pf);
      osc.connect(flt); flt.connect(g); g.connect(sfxOut(c));
      osc.start(now); osc.stop(now + 0.38 / pf);
    }

    function playBlackHole(phase) {
      const c = ensure();
      if (!c) return;
      const now = c.currentTime, pf = pitchFactor();
      if (phase === 'vortex') {
        if (playAnimeSfx('sfx_blue', { volume: 0.68 })) return;
        const osc = c.createOscillator(), g = c.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(52 * pf, now);
        osc.frequency.linearRampToValueAtTime(118 * pf, now + 0.9);
        g.gain.setValueAtTime(0.02, now);
        g.gain.linearRampToValueAtTime(0.20, now + 0.25);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
        osc.connect(g); g.connect(sfxOut(c));
        osc.start(now); osc.stop(now + 1.0);
      } else {
        playExplosion(1.55);
      }
    }

    function playGrapple() {
      const c = ensure();
      if (!c) return;
      const now = c.currentTime;
      const osc = c.createOscillator(), g = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.14);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(g); g.connect(sfxOut(c));
      osc.start(now); osc.stop(now + 0.17);
    }

    function playQuake() {
      const c = ensure();
      if (!c || !noiseBuf) return;
      const now = c.currentTime;
      const src = c.createBufferSource(), lp = c.createBiquadFilter(), g = c.createGain();
      src.buffer = noiseBuf;
      src.playbackRate.value = 0.55;
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(140, now);
      g.gain.setValueAtTime(0.03, now);
      g.gain.linearRampToValueAtTime(0.32, now + 0.35);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.85);
      src.connect(lp); lp.connect(g); g.connect(sfxOut(c));
      src.start(now, 0, 1.9);
    }

    function playTimeShift(slow) {
      const c = ensure();
      if (!c) return;
      const now = c.currentTime;
      const osc = c.createOscillator(), g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(slow ? 520 : 180, now);
      osc.frequency.exponentialRampToValueAtTime(slow ? 92 : 540, now + 0.34);
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc.connect(g); g.connect(sfxOut(c));
      osc.start(now); osc.stop(now + 0.40);
    }

    // Hollow Purple (虚式·茈): official anime spatial-erasure SFX + sub-bass reinforcement!
    function playHollowPurple(charge = 0.8) {
      const c = ensure();
      if (!c) return;
      const now = c.currentTime, pf = pitchFactor();
      if (playAnimeSfx('sfx_purple', { volume: 0.85 })) {
        const sub = c.createOscillator(), sg = c.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(125 * pf, now);
        sub.frequency.exponentialRampToValueAtTime(26 * pf, now + 0.75 / pf);
        sg.gain.setValueAtTime(0.18, now);
        sg.gain.exponentialRampToValueAtTime(0.001, now + 0.8 / pf);
        sub.connect(sg); sg.connect(sfxOut(c));
        sub.start(now); sub.stop(now + 0.85 / pf);
        return;
      }
      // Fallback procedural sub-bass void drop
      const sub = c.createOscillator(), sg = c.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(160 * pf, now);
      sub.frequency.exponentialRampToValueAtTime(28 * pf, now + 0.85 / pf);
      sg.gain.setValueAtTime(0.01, now);
      sg.gain.linearRampToValueAtTime(0.34, now + 0.04);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.9 / pf);
      sub.connect(sg); sg.connect(sfxOut(c));
      sub.start(now); sub.stop(now + 0.95 / pf);

      // Electric crystalline harmonic shimmer (Blue + Red colliding!)
      for (const f0 of [440, 659, 988]) {
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(f0 * pf, now);
        o.frequency.exponentialRampToValueAtTime(f0 * 0.42 * pf, now + 0.52 / pf);
        g.gain.setValueAtTime(0.065 * (0.6 + charge * 0.4), now);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 0.56 / pf);
        o.connect(g); g.connect(sfxOut(c));
        o.start(now); o.stop(now + 0.6 / pf);
      }
      if (noiseBuf) {
        const n = c.createBufferSource(), bp = c.createBiquadFilter(), ng = c.createGain();
        n.buffer = noiseBuf; n.playbackRate.value = pf;
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1800 * pf, now);
        bp.frequency.exponentialRampToValueAtTime(180 * pf, now + 0.72 / pf);
        bp.Q.value = 1.6;
        ng.gain.setValueAtTime(0.24, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.76 / pf);
        n.connect(bp); bp.connect(ng); ng.connect(sfxOut(c));
        n.start(now, 0, 0.8 / pf);
      }
    }

    // World-Cutting Slash (切断世界之斩): official anime space-rending slash SFX (throttled so multi-building cleaves never stack noisy duplicates!)
    let lastWorldSlashAt = 0;
    function playWorldSlash() {
      const nowMs = performance.now();
      if (nowMs - lastWorldSlashAt < 360) return;
      lastWorldSlashAt = nowMs;
      const c = ensure();
      if (!c) return;
      if (playAnimeSfx('sfx_slash', { volume: 0.82 })) return;
      const now = c.currentTime, pf = pitchFactor();
      // High-frequency metallic blade slice ("SHINGGG!")
      for (const f0 of [2600, 3900]) {
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(f0 * pf, now);
        o.frequency.exponentialRampToValueAtTime(420 * pf, now + 0.24 / pf);
        g.gain.setValueAtTime(0.09, now);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 0.26 / pf);
        o.connect(g); g.connect(sfxOut(c));
        o.start(now); o.stop(now + 0.28 / pf);
      }
      // Delayed deep spatial snap at +0.16s (right as the building begins sliding apart!)
      const t2 = now + 0.16 / pf;
      const sub = c.createOscillator(), sg = c.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(110 * pf, t2);
      sub.frequency.exponentialRampToValueAtTime(24 * pf, t2 + 0.36 / pf);
      sg.gain.setValueAtTime(0.26, t2);
      sg.gain.exponentialRampToValueAtTime(0.001, t2 + 0.38 / pf);
      sub.connect(sg); sg.connect(sfxOut(c));
      sub.start(t2); sub.stop(t2 + 0.4 / pf);
    }

    // Malevolent Shrine (领域展开·伏魔御厨子): ominous gong + frantic overlapping blade slashes!
    function playMalevolentShrine() {
      const c = ensure();
      if (!c) return;
      const now = c.currentTime, pf = pitchFactor();
      // Ominous temple bell / deep demonic resonance
      for (const f0 of [72, 108, 194]) {
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'sawtooth';
        const lp = c.createBiquadFilter();
        lp.type = 'lowpass'; lp.frequency.value = 340 * pf;
        o.frequency.setValueAtTime(f0 * pf, now);
        o.frequency.exponentialRampToValueAtTime(f0 * 0.72 * pf, now + 1.4 / pf);
        g.gain.setValueAtTime(0.10, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 1.45 / pf);
        o.connect(lp); lp.connect(g); g.connect(sfxOut(c));
        o.start(now); o.stop(now + 1.5 / pf);
      }
      // Rapid slash flurry ticks
      for (let i = 0; i < 10; i++) {
        const t = now + (0.18 + i * 0.09 + Math.random() * 0.04) / pf;
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime((1800 + Math.random() * 2200) * pf, t);
        o.frequency.exponentialRampToValueAtTime(320 * pf, t + 0.07 / pf);
        g.gain.setValueAtTime(0.06, t);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.08 / pf);
        o.connect(g); g.connect(sfxOut(c));
        o.start(t); o.stop(t + 0.09 / pf);
      }
    }

    // Reversal Red (术式反转·「赫」): official anime Reversal Red release SFX + pure kinetic sub-punch!
    function playRepulsionWave(intensity = 1.0) {
      const c = ensure();
      if (!c) return;
      if (playAnimeSfx('sfx_red', { volume: clamp(0.76 * intensity, 0.45, 0.95) })) return;
      const now = c.currentTime, pf = pitchFactor();
      // Deep gravity-inversion sub-bass punch
      const sub = c.createOscillator(), sg = c.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(195 * pf, now);
      sub.frequency.exponentialRampToValueAtTime(24 * pf, now + 0.42 / pf);
      sg.gain.setValueAtTime(0.32 * clamp(intensity, 0.5, 1.3), now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.48 / pf);
      sub.connect(sg); sg.connect(sfxOut(c));
      sub.start(now); sub.stop(now + 0.50 / pf);
      // Crisp supersonic pressure-wave crack + air-burst sweep
      if (noiseBuf) {
        const src = c.createBufferSource(), bp = c.createBiquadFilter(), ng = c.createGain();
        src.buffer = noiseBuf;
        src.playbackRate.value = pf * 1.15;
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2800 * pf, now);
        bp.frequency.exponentialRampToValueAtTime(220 * pf, now + 0.36 / pf);
        bp.Q.value = 0.85;
        ng.gain.setValueAtTime(0.24 * clamp(intensity, 0.5, 1.3), now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.40 / pf);
        src.connect(bp); bp.connect(ng); ng.connect(sfxOut(c));
        src.start(now, 0, 0.42 / pf);
      }
      // Harmonic crimson energy chime resonance
      const hi = c.createOscillator(), hg = c.createGain();
      hi.type = 'triangle';
      hi.frequency.setValueAtTime(740 * pf, now);
      hi.frequency.exponentialRampToValueAtTime(160 * pf, now + 0.28 / pf);
      hg.gain.setValueAtTime(0.09 * clamp(intensity, 0.5, 1.2), now);
      hg.gain.exponentialRampToValueAtTime(0.0008, now + 0.30 / pf);
      hi.connect(hg); hg.connect(sfxOut(c));
      hi.start(now); hi.stop(now + 0.32 / pf);
    }

    // Fuga Bow Draw (灶·「开」拉弓点火): roaring furnace flame ignition!
    function playFugaDraw() {
      const c = ensure();
      if (!c) return;
      const now = c.currentTime, pf = pitchFactor();
      if (noiseBuf) {
        const src = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
        src.buffer = noiseBuf;
        src.playbackRate.value = pf * 0.9;
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(320 * pf, now);
        bp.frequency.exponentialRampToValueAtTime(1450 * pf, now + 0.55 / pf);
        bp.Q.value = 1.4;
        g.gain.setValueAtTime(0.01, now);
        g.gain.linearRampToValueAtTime(0.18, now + 0.18 / pf);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.72 / pf);
        src.connect(bp); bp.connect(g); g.connect(sfxOut(c));
        src.start(now, 0, 0.75 / pf);
      }
      const o = c.createOscillator(), og = c.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(110 * pf, now);
      o.frequency.exponentialRampToValueAtTime(290 * pf, now + 0.5 / pf);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600 * pf;
      og.gain.setValueAtTime(0.06, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.55 / pf);
      o.connect(lp); lp.connect(og); og.connect(sfxOut(c));
      o.start(now); o.stop(now + 0.58 / pf);
    }

    // Fuga Shibuya Thermobaric Cataclysm (灶·「开」涉谷核爆火柱): 90ms anime vacuum-drop -> colossal sub-bass nuclear detonation + 4.4s roaring inferno!
    function playFugaCataclysm(power = 1.0) {
      const c = ensure();
      if (!c) return;
      const now = c.currentTime, pf = pitchFactor();
      const inten = clamp(power, 0.75, 1.35);

      // 1. Eerie 90ms anime air-suction vacuum drop right before detonation!
      const vac = c.createOscillator(), vg = c.createGain();
      vac.type = 'sine';
      vac.frequency.setValueAtTime(340 * pf, now);
      vac.frequency.exponentialRampToValueAtTime(42 * pf, now + 0.085 / pf);
      vg.gain.setValueAtTime(0.14 * inten, now);
      vg.gain.exponentialRampToValueAtTime(0.001, now + 0.09 / pf);
      vac.connect(vg); vg.connect(sfxOut(c));
      vac.start(now); vac.stop(now + 0.095 / pf);

      // 2. Earth-shattering nuclear thermobaric detonation at +0.085s
      const tBoom = now + 0.085 / pf;
      for (const [f0, f1, dur, amp] of [[115, 18, 1.65, 0.38], [68, 14, 2.2, 0.30]]) {
        const sub = c.createOscillator(), sg = c.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(f0 * pf, tBoom);
        sub.frequency.exponentialRampToValueAtTime(f1 * pf, tBoom + dur / pf);
        sg.gain.setValueAtTime(amp * inten, tBoom);
        sg.gain.exponentialRampToValueAtTime(0.001, tBoom + (dur + 0.1) / pf);
        sub.connect(sg); sg.connect(sfxOut(c));
        sub.start(tBoom); sub.stop(tBoom + (dur + 0.14) / pf);
      }

      // 3. Colossal sustained 4.2s roaring furnace inferno + secondary dust-explosion surge at +0.58s!
      if (noiseBuf) {
        const n1 = c.createBufferSource(), lp1 = c.createBiquadFilter(), g1 = c.createGain();
        n1.buffer = noiseBuf;
        n1.loop = true;
        n1.playbackRate.value = pf * 0.72;
        lp1.type = 'lowpass';
        lp1.frequency.setValueAtTime(1900 * pf, tBoom);
        lp1.frequency.exponentialRampToValueAtTime(360 * pf, tBoom + 3.8 / pf);
        g1.gain.setValueAtTime(0.01, tBoom);
        g1.gain.linearRampToValueAtTime(0.32 * inten, tBoom + 0.08 / pf);
        g1.gain.setValueAtTime(0.24 * inten, tBoom + 0.65 / pf);
        g1.gain.exponentialRampToValueAtTime(0.001, tBoom + 4.3 / pf);
        n1.connect(lp1); lp1.connect(g1); g1.connect(sfxOut(c));
        n1.start(tBoom); n1.stop(tBoom + 4.35 / pf);

        // Secondary thermobaric dust-explosion roar at +0.60s!
        const t2 = tBoom + 0.56 / pf;
        const n2 = c.createBufferSource(), bp2 = c.createBiquadFilter(), g2 = c.createGain();
        n2.buffer = noiseBuf;
        n2.playbackRate.value = pf * 0.95;
        bp2.type = 'bandpass';
        bp2.frequency.setValueAtTime(980 * pf, t2);
        bp2.frequency.exponentialRampToValueAtTime(160 * pf, t2 + 1.4 / pf);
        bp2.Q.value = 0.7;
        g2.gain.setValueAtTime(0.26 * inten, t2);
        g2.gain.exponentialRampToValueAtTime(0.001, t2 + 1.5 / pf);
        n2.connect(bp2); bp2.connect(g2); g2.connect(sfxOut(c));
        n2.start(t2, 0.2, 1.55 / pf);
      }
    }

    // Air Crack / Tremor (震震果实): sharp glass-air crack + tectonic bass rumble!
    function playTremorCrack() {
      playGlassShatter(1.0);
      playQuake();
    }

    return {
      playVoice,
      stopVoice: stopCurrentVoice,
      preloadVoices() { ensure(); return preloadVoices(); },
      get voiceKeys() { return Object.keys(rawVoices); },
      get sfxKeys() { return Object.keys(rawSfx); },
      get voiceReadyCount() { return voiceBuffers.size; },
      get sfxReadyCount() { return sfxBuffers.size; },
      getVoiceDuration(k) { const b = voiceBuffers.get(k); return b ? b.duration : 0; },
      playCannonFire,
      playGlassShatter,
      playMaterialImpact,
      playCollapse,
      playExplosion,
      playC4Plant,
      playLaserSlice,
      playBlackHole,
      playGrapple,
      playQuake,
      playTimeShift,
      playHollowPurple,
      playWorldSlash,
      playMalevolentShrine,
      playRepulsionWave,
      playFugaDraw,
      playFugaCataclysm,
      playTremorCrack,
      setTimeScale(ts) { timeScale = ts; },
      get muted() { return muted; },
      setMuted(flag) { muted = !!flag; if (muted) stopCurrentVoice(0.02); return muted; },
      toggleMute() { muted = !muted; if (muted) stopCurrentVoice(0.02); return muted; }
    };
  }

  global.CampusAudioV2 = { create };
})(typeof window !== 'undefined' ? window : globalThis);
