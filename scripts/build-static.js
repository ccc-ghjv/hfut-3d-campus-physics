'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'dist');

const STATIC_FILES = [
  ['HFUT-3D-9.html', 'index.html'],
  ['HFUT-3D-9.html', 'HFUT-3D-9.html'],
  ['styles/app.css', 'styles/app.css'],
  ['src/core/perf-manager.js', 'src/core/perf-manager.js'],
  ['src/core/lod-streamer.js', 'src/core/lod-streamer.js'],
  ['src/data/campuses.js', 'src/data/campuses.js'],
  ['src/map/terrain.js', 'src/map/terrain.js'],
  ['src/map/buildings.js', 'src/map/buildings.js'],
  ['src/map/renderer.js', 'src/map/renderer.js'],
  ['src/ui/app-ui.js', 'src/ui/app-ui.js'],
  ['src/walk/walk-engine.js', 'src/walk/walk-engine.js'],
  ['src/genie/genie-ui.js', 'src/genie/genie-ui.js'],
  ['lib/rapier3d.umd.js', 'lib/rapier3d.umd.js'],
  ['lib/voronoi-shapes.js', 'lib/voronoi-shapes.js'],
  ['lib/campus-models.js', 'lib/campus-models.js'],
  ['lib/instanced-renderer.js', 'lib/instanced-renderer.js'],
  ['lib/campus-voices.js', 'lib/campus-voices.js'],
  ['lib/campus-audio-v2.js', 'lib/campus-audio-v2.js'],
  ['lib/campus-physics-v2.js', 'lib/campus-physics-v2.js'],
  ['lib/campus-destruction-v2.js', 'lib/campus-destruction-v2.js'],
  ['lib/campus-gameplay.js', 'lib/campus-gameplay.js'],
];

const CLOUDFLARE_HEADERS = `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin

/
  Cache-Control: public, max-age=0, must-revalidate

/index.html
  Cache-Control: public, max-age=0, must-revalidate

/HFUT-3D-9.html
  Cache-Control: public, max-age=0, must-revalidate

/styles/*
  Cache-Control: public, max-age=600

/src/*
  Cache-Control: public, max-age=600

/lib/*
  Cache-Control: public, max-age=604800

/api/health
  Content-Type: application/json; charset=utf-8
  Cache-Control: no-store
`;

function buildStaticSite(outDir = OUT_DIR) {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  let totalBytes = 0;
  for (const [srcRel, dstRel] of STATIC_FILES) {
    const srcPath = path.join(ROOT, srcRel);
    const dstPath = path.join(outDir, dstRel);
    if (!fs.existsSync(srcPath)) {
      throw new Error(`Missing required static asset: ${srcRel}`);
    }
    fs.mkdirSync(path.dirname(dstPath), { recursive: true });
    fs.copyFileSync(srcPath, dstPath);
    totalBytes += fs.statSync(dstPath).size;
  }

  // Static health response keeps Genie 4 cleanly hidden without 404 console noise on static hosting
  const healthPath = path.join(outDir, 'api', 'health');
  fs.mkdirSync(path.dirname(healthPath), { recursive: true });
  fs.writeFileSync(
    healthPath,
    JSON.stringify({ status: 'ok', version: '4.0.0', genieConfigured: false }) + '\n',
    'utf8'
  );

  fs.writeFileSync(path.join(outDir, '_headers'), CLOUDFLARE_HEADERS, 'utf8');

  return {
    outDir,
    fileCount: STATIC_FILES.length + 2,
    totalBytes,
  };
}

if (require.main === module) {
  const res = buildStaticSite();
  console.log(
    `Built static Cloudflare Pages output in ${path.relative(ROOT, res.outDir)}/ (${res.fileCount} files, ${(res.totalBytes / 1048576).toFixed(2)} MB)`
  );
}

module.exports = { buildStaticSite, STATIC_FILES };
