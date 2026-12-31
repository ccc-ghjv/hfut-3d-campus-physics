const fs = require('fs');
const path = require('path');
const express = require('express');
const compression = require('compression');
const { GoogleGenAI } = require('@google/genai');

function parseEnvContent(text) {
  const parsed = {};
  if (typeof text !== 'string') return parsed;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const cleaned = line.startsWith('export ') ? line.slice(7).trim() : line;
    const eq = cleaned.indexOf('=');
    if (eq <= 0) continue;
    const key = cleaned.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let val = cleaned.slice(eq + 1).trim();
    if (val.length >= 2 && val[0] === '"' && val[val.length - 1] === '"') {
      val = val.slice(1, -1).replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\"/g, '"');
    } else if (val.length >= 2 && val[0] === "'" && val[val.length - 1] === "'") {
      val = val.slice(1, -1);
    } else {
      const hashIdx = val.indexOf(' #');
      if (hashIdx >= 0) val = val.slice(0, hashIdx).trim();
    }
    parsed[key] = val;
  }
  return parsed;
}

function loadEnvFile(filePath, envTarget = process.env) {
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    const parsed = parseEnvContent(content);
    for (const [k, v] of Object.entries(parsed)) {
      if (envTarget[k] === undefined || envTarget[k] === '') {
        envTarget[k] = v;
      }
    }
    return parsed;
  } catch (err) {
    if (err && err.code === 'ENOENT') return {};
    console.warn('[Env] Failed to read .env file:', err instanceof Error ? err.message : String(err));
    return {};
  }
}

loadEnvFile(path.join(__dirname, '.env'));

function createRateLimiter({ windowMs = 10 * 60 * 1000, max = 10, maxKeys = 2000 } = {}) {
  const buckets = new Map();
  return function checkLimit(key, now = Date.now()) {
    const id = String(key || 'unknown');
    if (buckets.size > maxKeys) {
      for (const [k, stamps] of buckets.entries()) {
        const fresh = stamps.filter((t) => now - t < windowMs);
        if (fresh.length) buckets.set(k, fresh);
        else buckets.delete(k);
      }
    }
    const prev = buckets.get(id) || [];
    const active = prev.filter((t) => now - t < windowMs);
    if (active.length >= max) {
      const retryAfterMs = Math.max(1000, windowMs - (now - active[0]));
      buckets.set(id, active);
      return { allowed: false, remaining: 0, retryAfterSec: Math.ceil(retryAfterMs / 1000) };
    }
    active.push(now);
    buckets.set(id, active);
    return { allowed: true, remaining: Math.max(0, max - active.length), retryAfterSec: 0 };
  };
}

function isAllowedOrigin(req) {
  const headers = req && req.headers ? req.headers : {};
  const secFetchSite = String(headers['sec-fetch-site'] || '').toLowerCase();
  if (secFetchSite === 'cross-site') return false;

  const rawHost = String(headers['x-forwarded-host'] || headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const originHeader = headers.origin || headers.referer;
  if (!originHeader || !rawHost) return true;
  try {
    const parsed = new URL(String(originHeader));
    return parsed.host.toLowerCase() === rawHost;
  } catch {
    return false;
  }
}

const FAVICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="9" fill="#17323f"/><path d="M5 30h30M7 27V17h7v10m12 0V17h7v10M13 14h14M15 14v-4h10v4M20 10V5l5 1-5 2M16 18v9m4-9v9m4-9v9M12 27h16" fill="none" stroke="#e9f2f0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const ENTRY_HTML = path.join(__dirname, 'HFUT-3D-9.html');
const genieRateLimit = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 10 });

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(compression({ threshold: 1024 }));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.json({ limit: '1mb' }));

const isProd = process.env.NODE_ENV === 'production';
app.use('/lib', express.static(path.join(__dirname, 'lib'), { etag: true, maxAge: isProd ? '7d' : '1h' }));
app.use('/styles', express.static(path.join(__dirname, 'styles'), { etag: true, maxAge: isProd ? '10m' : 0 }));
app.use('/src', express.static(path.join(__dirname, 'src'), { etag: true, maxAge: isProd ? '10m' : 0 }));

function isGenieConfigured(envTarget = process.env) {
  return Boolean(envTarget && typeof envTarget.GEMINI_API_KEY === 'string' && envTarget.GEMINI_API_KEY.trim());
}

app.get('/api/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    status: 'ok',
    version: '4.0.0',
    genieConfigured: isGenieConfigured(),
  });
});

function createGenieServerClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error('服务器未配置 GEMINI_API_KEY，请在 .env 中配置或选择付费 API Key 后重试。');
    err.status = 500;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

app.post('/api/genie/session', async (req, res) => {
  if (!isAllowedOrigin(req)) {
    res.status(403).json({ error: '仅允许同源页面调用实时世界接口。' });
    return;
  }
  const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
  const rate = genieRateLimit(clientIp);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSec));
    res.status(429).json({
      error: `实时世界请求过于频繁，请 ${rate.retryAfterSec} 秒后重试。`,
    });
    return;
  }

  try {
    const serverAi = createGenieServerClient();
    const interaction = await serverAi.interactions.create({
      model: 'models/genie-4',
      api_version: 'v1beta',
    });
    const tokenResp = await serverAi.interactions.authTokens.create(
      interaction.id,
      { api_version: 'v1beta' },
    );
    res.json({
      interactionId: interaction.id,
      authToken: tokenResp.auth_token,
    });
  } catch (err) {
    const status = Number(err?.status || err?.statusCode) || 500;
    const message = err instanceof Error ? err.message : String(err);
    console.error('[Genie 4] Failed to create session:', message);
    res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
  }
});

app.get('/favicon.ico', (_req, res) => {
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(FAVICON_SVG);
});

app.get(['/', '/index.html', '/HFUT-3D-9.html'], (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(ENTRY_HTML);
});

if (require.main === module) {
  app.listen(PORT, HOST, () => {
    console.log(`HFUT 3D Campus Map running at http://${HOST}:${PORT}`);
  });
}

module.exports = {
  app,
  parseEnvContent,
  loadEnvFile,
  createRateLimiter,
  isAllowedOrigin,
  isGenieConfigured,
};
