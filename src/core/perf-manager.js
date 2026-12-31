'use strict';
(function (root) {
  const STORAGE_KEY = 'hfut3d_perf_v1';

  const PERF_TIERS = {
    eco: {
      id: 'eco',
      label: '极速',
      title: '极速省电',
      desc: '最低渲染开销 · 关闭倒影与柔影、降分辨率，老旧电脑/手机最流畅',
      mapMaxDpr: 0.85,
      mapMaxPx: 620000,
      walkMaxDpr: 0.8,
      walkMaxPx: 540000,
      drsMin: 0.52,
      radarMs: 140,
      pickMs: 150,
      miniDpr: 1.0,
      defaults: {
        autoDrs: true,
        waterMirror: false,
        detailShading: false,
        foliage: true,
        fpsCap30: false,
        lowFx: true,
      },
    },
    fast: {
      id: 'fast',
      label: '流畅',
      title: '流畅优先',
      desc: '关闭水面二次倒影与高耗柔影，兼顾清晰度与稳定高帧率',
      mapMaxDpr: 1.0,
      mapMaxPx: 1020000,
      walkMaxDpr: 1.0,
      walkMaxPx: 920000,
      drsMin: 0.62,
      radarMs: 95,
      pickMs: 110,
      miniDpr: 1.25,
      defaults: {
        autoDrs: true,
        waterMirror: false,
        detailShading: false,
        foliage: true,
        fpsCap30: false,
        lowFx: true,
      },
    },
    balanced: {
      id: 'balanced',
      label: '均衡',
      title: '均衡推荐',
      desc: '清晰建筑细节 + 半频水面倒影 + 动态分辨率护航（默认推荐）',
      mapMaxDpr: 1.25,
      mapMaxPx: 1550000,
      walkMaxDpr: 1.22,
      walkMaxPx: 1480000,
      drsMin: 0.7,
      radarMs: 65,
      pickMs: 85,
      miniDpr: 1.5,
      defaults: {
        autoDrs: true,
        waterMirror: true,
        detailShading: true,
        foliage: true,
        fpsCap30: false,
        lowFx: false,
      },
    },
    ultra: {
      id: 'ultra',
      label: '极致',
      title: '极致画质',
      desc: '高分 HiDPI + 全频湖面倒影 + 4 采样柔影与精细墙面纹理',
      mapMaxDpr: 1.55,
      mapMaxPx: 2300000,
      walkMaxDpr: 1.5,
      walkMaxPx: 2250000,
      drsMin: 0.78,
      radarMs: 50,
      pickMs: 75,
      miniDpr: 2.0,
      defaults: {
        autoDrs: true,
        waterMirror: true,
        detailShading: true,
        foliage: true,
        fpsCap30: false,
        lowFx: false,
      },
    },
  };

  const TIER_ORDER = ['eco', 'fast', 'balanced', 'ultra'];

  function detectRecommendedTier(env = {}) {
    const coarse = !!env.coarsePointer;
    const width = Number(env.innerWidth) || 1280;
    const cores = Number(env.hardwareConcurrency) || 0;
    const mem = Number(env.deviceMemory) || 0;
    const saveData = !!env.saveData;
    if (env.softwareRenderer || saveData || (cores > 0 && cores <= 2) || (mem > 0 && mem <= 2)) return 'eco';
    if (coarse || width <= 860 || (cores > 0 && cores <= 4) || (mem > 0 && mem <= 4)) return 'fast';
    return 'balanced';
  }

  function detectSoftwareWebGL() {
    try {
      if (typeof document === 'undefined') return false;
      const cv = document.createElement('canvas');
      const gl = cv.getContext('webgl2') || cv.getContext('webgl');
      if (!gl) return false;
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : String(gl.getParameter(gl.RENDERER) || '');
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      return /swiftshader|llvmpipe|softpipe|mesa offscreen|microsoft basic render/i.test(renderer);
    } catch {
      return false;
    }
  }

  function computeRenderDpr(cssW, cssH, deviceDpr, maxDpr, maxPx, drsScale = 1.0) {
    const w = Math.max(1, Number(cssW) || 1);
    const h = Math.max(1, Number(cssH) || 1);
    const dpr = Math.max(0.5, Number(deviceDpr) || 1);
    const pxCapDpr = Math.sqrt(Math.max(100000, Number(maxPx) || 1000000) / (w * h));
    const base = Math.min(dpr, Math.max(0.5, Number(maxDpr) || 1), pxCapDpr);
    const scale = Math.max(0.45, Math.min(1.0, Number(drsScale) || 1.0));
    return Math.max(0.45, base * scale);
  }

  function stepDrs(state, rawMs, dt, minScale, autoDrs) {
    const next = {
      scale: state.scale ?? 1.0,
      smoothMs: state.smoothMs ?? 16.6,
      badSec: state.badSec ?? 0,
      goodSec: state.goodSec ?? 0,
      cooldownSec: Math.max(0, (state.cooldownSec ?? 0) - dt),
      changed: false,
    };
    if (!autoDrs) {
      if (next.scale !== 1.0) {
        next.scale = 1.0;
        next.badSec = 0;
        next.goodSec = 0;
        next.cooldownSec = 0;
        next.changed = true;
      }
      return next;
    }
    if (!(rawMs > 4 && rawMs < 120)) return next;
    next.smoothMs = next.smoothMs * 0.88 + rawMs * 0.12;
    if (next.cooldownSec > 0) return next;
    if (next.smoothMs > 23.5) {
      next.badSec += dt;
      next.goodSec = 0;
      if (next.badSec >= 0.55 && next.scale > minScale) {
        const drop = next.smoothMs > 36 ? 0.12 : 0.08;
        next.scale = Math.max(minScale, Math.round((next.scale - drop) * 100) / 100);
        next.badSec = 0;
        next.cooldownSec = 3.0;
        next.changed = true;
      }
    } else if (next.smoothMs < 14.5) {
      next.goodSec += dt;
      next.badSec = 0;
      if (next.goodSec >= 3.5 && next.scale < 1.0) {
        next.scale = Math.min(1.0, Math.round((next.scale + 0.06) * 100) / 100);
        next.goodSec = 0;
        next.cooldownSec = 3.0;
        next.changed = true;
      }
    } else {
      next.badSec = Math.max(0, next.badSec - dt * 0.5);
    }
    return next;
  }

  function createPerfManager() {
    const listeners = new Set();
    const env = {
      coarsePointer: typeof root.matchMedia === 'function' && root.matchMedia('(pointer: coarse)').matches,
      innerWidth: typeof root.innerWidth === 'number' ? root.innerWidth : 1280,
      hardwareConcurrency: typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : 8,
      deviceMemory: typeof navigator !== 'undefined' ? navigator.deviceMemory : 8,
      saveData: typeof navigator !== 'undefined' && navigator.connection ? !!navigator.connection.saveData : false,
      softwareRenderer: detectSoftwareWebGL(),
    };

    const recommended = detectRecommendedTier(env);
    let tierId = recommended;
    let options = { ...PERF_TIERS[tierId].defaults };

    // Restore persisted user settings if present
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const saved = JSON.parse(raw);
          if (saved && PERF_TIERS[saved.tier]) {
            tierId = saved.tier;
            options = { ...PERF_TIERS[tierId].defaults };
            if (saved.options && typeof saved.options === 'object') {
              for (const k of Object.keys(options)) {
                if (typeof saved.options[k] === 'boolean') options[k] = saved.options[k];
              }
            }
          }
        }
      }
    } catch {
      // Ignore storage read errors in restricted environments
    }

    function persist() {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(STORAGE_KEY, JSON.stringify({ tier: tierId, options }));
        }
      } catch {
        // Ignore storage write errors
      }
    }

    function applyBodyClasses() {
      if (typeof document === 'undefined' || !document.body) return;
      document.body.classList.toggle('perfLowFx', !!options.lowFx);
      document.body.dataset.perfTier = tierId;
    }

    function notify(reason) {
      applyBodyClasses();
      persist();
      for (const fn of listeners) {
        try {
          fn(api, reason);
        } catch {
          // isolate subscriber failures
        }
      }
    }

    const api = {
      tiers: PERF_TIERS,
      order: TIER_ORDER,
      recommended,
      get tier() {
        return tierId;
      },
      get preset() {
        return PERF_TIERS[tierId];
      },
      get options() {
        return options;
      },
      get shadowFastUniform() {
        if (!options.detailShading) return tierId === 'eco' ? 2.0 : 1.0;
        return 0.0;
      },
      get detailUniform() {
        return options.detailShading ? 1.0 : 0.0;
      },
      get mirrorMode() {
        if (!options.waterMirror) return 'off';
        return tierId === 'ultra' ? 'full' : 'half';
      },
      setTier(id, resetOptions = true) {
        if (!PERF_TIERS[id]) return api.preset;
        tierId = id;
        if (resetOptions) {
          options = { ...PERF_TIERS[id].defaults };
        }
        notify('tier');
        return PERF_TIERS[id];
      },
      cycleTier() {
        const next = TIER_ORDER[(TIER_ORDER.indexOf(tierId) + 1) % TIER_ORDER.length];
        return api.setTier(next, true);
      },
      setOption(key, value) {
        if (!(key in options)) return;
        const boolVal = !!value;
        if (options[key] === boolVal) return;
        options[key] = boolVal;
        notify('option');
      },
      resetRecommended() {
        tierId = recommended;
        options = { ...PERF_TIERS[recommended].defaults };
        notify('reset');
        return PERF_TIERS[recommended];
      },
      subscribe(fn) {
        if (typeof fn === 'function') listeners.add(fn);
        return () => listeners.delete(fn);
      },
      computeRenderDpr,
      stepDrs,
      applyBodyClasses,
    };

    applyBodyClasses();
    return api;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      PERF_TIERS,
      TIER_ORDER,
      detectRecommendedTier,
      computeRenderDpr,
      stepDrs,
      createPerfManager,
    };
  }
  if (typeof window !== 'undefined') {
    window.CAMPUS_PERF = createPerfManager();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
