const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  parseEnvContent,
  loadEnvFile,
  createRateLimiter,
  isAllowedOrigin,
  isGenieConfigured,
} = require('../server.js');

const ROOT = path.resolve(__dirname, '..');

test('parseEnvContent parses standard, quoted, exported, and commented entries', () => {
  const sample = [
    '# Comment line',
    'GEMINI_API_KEY="abc-123"',
    "PORT='4000'",
    'export CUSTOM_FLAG=true # trailing comment',
    'MULTILINE="line1\\nline2"',
    'INVALID-KEY=ignored',
    '',
  ].join('\n');

  const out = parseEnvContent(sample);
  assert.equal(out.GEMINI_API_KEY, 'abc-123');
  assert.equal(out.PORT, '4000');
  assert.equal(out.CUSTOM_FLAG, 'true');
  assert.equal(out.MULTILINE, 'line1\nline2');
  assert.equal(out['INVALID-KEY'], undefined);
});

test('loadEnvFile loads missing keys without overwriting existing env values', () => {
  const tmpFile = path.join(os.tmpdir(), `hfut-env-test-${Date.now()}.env`);
  fs.writeFileSync(tmpFile, 'GEMINI_API_KEY=from-file\nPORT=4123\n', 'utf8');
  try {
    const target = { GEMINI_API_KEY: 'already-set' };
    loadEnvFile(tmpFile, target);
    assert.equal(target.GEMINI_API_KEY, 'already-set');
    assert.equal(target.PORT, '4123');
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
  assert.deepEqual(loadEnvFile(path.join(os.tmpdir(), 'definitely-missing-env-file'), {}), {});
});

test('createRateLimiter enforces sliding window limit per IP and recovers after window', () => {
  const check = createRateLimiter({ windowMs: 60_000, max: 3 });
  assert.equal(check('1.1.1.1', 1000).allowed, true);
  assert.equal(check('1.1.1.1', 2000).allowed, true);
  assert.equal(check('1.1.1.1', 3000).allowed, true);

  const blocked = check('1.1.1.1', 4000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 57);

  // Separate client IP is unaffected
  assert.equal(check('2.2.2.2', 4000).allowed, true);

  // Recovers once oldest entry leaves sliding window
  assert.equal(check('1.1.1.1', 62_000).allowed, true);
});

test('isAllowedOrigin accepts same-origin and blocks cross-origin / cross-site requests', () => {
  assert.equal(
    isAllowedOrigin({
      headers: { host: 'localhost:3000', origin: 'http://localhost:3000' },
    }),
    true,
  );
  assert.equal(
    isAllowedOrigin({
      headers: {
        host: '127.0.0.1:3000',
        'x-forwarded-host': 'campus.example.com',
        origin: 'https://campus.example.com',
      },
    }),
    true,
  );
  assert.equal(
    isAllowedOrigin({
      headers: { host: 'localhost:3000', origin: 'https://evil.example.org' },
    }),
    false,
  );
  assert.equal(
    isAllowedOrigin({
      headers: { host: 'localhost:3000', 'sec-fetch-site': 'cross-site' },
    }),
    false,
  );
});

test('HFUT-3D-9.html defers heavy libraries and references only existing local assets', () => {
  const html = fs.readFileSync(path.join(ROOT, 'HFUT-3D-9.html'), 'utf8');
  assert.match(html, /rel="icon"/, 'inline SVG favicon should be declared');
  assert.doesNotMatch(html, /<script\s+src="lib\/rapier3d\.umd\.js"/, 'rapier3d should be lazy-loaded');
  assert.doesNotMatch(html, /<script\s+src="lib\/genie-world-client\.js"/, 'genie client should be lazy-loaded');

  const refs = [...html.matchAll(/(?:src|href)="(src\/[^"]+|styles\/[^"]+|lib\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(refs.length >= 8, 'core scripts and stylesheet should be referenced');
  for (const rel of refs) {
    assert.equal(fs.existsSync(path.join(ROOT, rel)), true, `missing referenced asset: ${rel}`);
  }

  // Verify every lazy-loaded script listed in app-ui.js exists on disk
  const appUi = fs.readFileSync(path.join(ROOT, 'src/ui/app-ui.js'), 'utf8');
  const lazyScripts = [...appUi.matchAll(/'(lib\/[^']+\.js)'/g)].map((m) => m[1]);
  assert.ok(lazyScripts.length >= 9, 'expected 9 lazy physics/audio scripts');
  for (const rel of lazyScripts) {
    assert.equal(fs.existsSync(path.join(ROOT, rel)), true, `missing lazy script: ${rel}`);
  }
  assert.equal(fs.existsSync(path.join(ROOT, 'lib/genie-world-client.js')), true);
});

const {
  PERF_TIERS,
  TIER_ORDER,
  detectRecommendedTier,
  computeRenderDpr,
  stepDrs,
  createPerfManager,
} = require('../src/core/perf-manager.js');

test('detectRecommendedTier selects eco/fast/balanced based on hardware & pointer profile', () => {
  assert.equal(detectRecommendedTier({ saveData: true, innerWidth: 1920, hardwareConcurrency: 12 }), 'eco');
  assert.equal(detectRecommendedTier({ hardwareConcurrency: 2, deviceMemory: 8, innerWidth: 1440 }), 'eco');
  assert.equal(detectRecommendedTier({ hardwareConcurrency: 8, deviceMemory: 2, innerWidth: 1440 }), 'eco');
  assert.equal(detectRecommendedTier({ coarsePointer: true, innerWidth: 390, hardwareConcurrency: 6 }), 'fast');
  assert.equal(detectRecommendedTier({ innerWidth: 1440, hardwareConcurrency: 4, deviceMemory: 8 }), 'fast');
  assert.equal(detectRecommendedTier({ innerWidth: 1440, hardwareConcurrency: 8, deviceMemory: 8 }), 'balanced');
});

test('computeRenderDpr enforces maxDpr, maxPx pixel budget, and DRS scale bounds', () => {
  // High-res 4K viewport on 2x display should be strictly bounded by maxPx
  const ecoDpr = computeRenderDpr(1920, 1080, 2, PERF_TIERS.eco.mapMaxDpr, PERF_TIERS.eco.mapMaxPx, 1.0);
  const ultraDpr = computeRenderDpr(1920, 1080, 2, PERF_TIERS.ultra.mapMaxDpr, PERF_TIERS.ultra.mapMaxPx, 1.0);
  assert.ok(ecoDpr < ultraDpr, 'eco tier should render at strictly lower DPR than ultra');
  assert.ok(1920 * ecoDpr * 1080 * ecoDpr <= PERF_TIERS.eco.mapMaxPx * 1.02, 'eco pixel count should obey maxPx budget');

  // DRS scale lowers effective DPR without dropping below 0.45 floor
  const scaled = computeRenderDpr(1280, 720, 2, 1.5, 2500000, 0.6);
  assert.ok(scaled < 1.0 && scaled >= 0.45);
});

test('stepDrs reduces scale under sustained high frame time and recovers when frames are fast', () => {
  let state = { scale: 1.0, smoothMs: 28, badSec: 0, goodSec: 0 };
  for (let i = 0; i < 6; i++) {
    state = stepDrs(state, 35, 0.1, 0.55, true);
  }
  assert.ok(state.scale < 1.0, 'DRS should drop scale when frame time exceeds 21.5ms');
  assert.ok(state.scale >= 0.55, 'DRS should respect minScale floor');

  // Disabling autoDrs resets scale back to 1.0 immediately
  const reset = stepDrs(state, 35, 0.1, 0.55, false);
  assert.equal(reset.scale, 1.0);
  assert.equal(reset.changed, true);
});

test('createPerfManager cycles tiers, toggles options, and computes shader uniforms accurately', () => {
  const pm = createPerfManager();
  assert.deepEqual(pm.order, TIER_ORDER);

  pm.setTier('eco');
  assert.equal(pm.tier, 'eco');
  assert.equal(pm.shadowFastUniform, 2.0);
  assert.equal(pm.detailUniform, 0.0);
  assert.equal(pm.mirrorMode, 'off');

  pm.setTier('fast');
  assert.equal(pm.shadowFastUniform, 1.0);
  assert.equal(pm.mirrorMode, 'off');

  pm.setTier('balanced');
  assert.equal(pm.shadowFastUniform, 0.0);
  assert.equal(pm.detailUniform, 1.0);
  assert.equal(pm.mirrorMode, 'half');

  pm.setTier('ultra');
  assert.equal(pm.mirrorMode, 'full');

  // Individual option override works without changing tier
  pm.setOption('waterMirror', false);
  assert.equal(pm.tier, 'ultra');
  assert.equal(pm.mirrorMode, 'off');
});

const {
  LOD_DISTANCES,
  computeBuildingLod,
  getBuildingStructuralProfile,
  buildBuildingInteriorVerts,
  createFrameStreamer,
  createCampusLodController,
} = require('../src/core/lod-streamer.js');

test('computeBuildingLod scales with distance, tier, footprint, and promotes damaged buildings', () => {
  assert.equal(computeBuildingLod(40, 30, false, 'balanced'), 0);
  assert.equal(computeBuildingLod(200, 20, false, 'balanced'), 1);
  assert.equal(computeBuildingLod(500, 20, false, 'balanced'), 2);
  // Eco tier drops to mid/far sooner than ultra
  assert.ok(LOD_DISTANCES.eco.interiorDist < LOD_DISTANCES.ultra.interiorDist);
  assert.equal(computeBuildingLod(160, 20, false, 'eco'), 2);
  assert.equal(computeBuildingLod(160, 20, false, 'ultra'), 0);
  // Breached buildings stay LOD 0 at extended distance so interior structure is visible
  assert.equal(computeBuildingLod(320, 40, true, 'eco'), 0);
});

test('getBuildingStructuralProfile classifies steel towers, brick heritage, libraries, stadiums, and dorms', () => {
  const tower = getBuildingStructuralProfile({ name: '产学研综合楼', t: 'lab', w: 73, l: 56, z: 86 });
  assert.equal(tower.frameMaterial, 'steel');
  assert.equal(tower.facadeMaterial, 'glass');
  assert.equal(tower.sparkOnSnap, true);
  assert.ok(tower.coreHpMul > 1.4);

  const mainHall = getBuildingStructuralProfile({ name: '主教学楼', t: 'teach', w: 222, l: 30, z: 37 });
  assert.equal(mainHall.frameMaterial, 'brick');
  assert.equal(mainHall.facadeMaterial, 'masonry');
  assert.equal(mainHall.interiorKind, 'classroom');
  assert.equal(mainHall.sparkOnSnap, false);

  const lib = getBuildingStructuralProfile({ name: '图书馆', t: 'lib', w: 71, l: 49, z: 27 });
  assert.equal(lib.interiorKind, 'library');

  const arena = getBuildingStructuralProfile({ name: '体育馆', t: 'sport', w: 81, l: 36, z: 18 });
  assert.equal(arena.frameMaterial, 'steel');
  assert.equal(arena.interiorKind, 'arena');

  const dorm = getBuildingStructuralProfile({ name: '学生公寓1号北楼', t: 'dorm', w: 76, l: 15, z: 24 });
  assert.equal(dorm.interiorKind, 'dorm');
});

test('buildBuildingInteriorVerts generates valid 9-float multi-story interior geometry anchored to terrain', () => {
  const place = { id: 0, name: '主教学楼', t: 'teach', x: 422, y: 134, w: 60, l: 24, z: 24, r: 15 };
  const profile = getBuildingStructuralProfile(place);
  const verts = buildBuildingInteriorVerts(place, () => 10, profile);
  assert.ok(verts instanceof Float32Array);
  assert.equal(verts.length % 27, 0, 'interior mesh must consist of whole 9-float triangles');
  assert.ok(verts.length >= 27 * 40, 'multi-story interior should contain slabs, columns, core, and furnishings');
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < verts.length; i += 9) {
    assert.ok(Number.isFinite(verts[i]) && Number.isFinite(verts[i + 1]) && Number.isFinite(verts[i + 2]));
    assert.equal(verts[i + 6], 0, 'interior U must be 0');
    assert.equal(verts[i + 7], 0, 'interior V must be 0');
    assert.equal(verts[i + 8], 0, 'interior id must be 0');
    if (verts[i + 2] < minZ) minZ = verts[i + 2];
    if (verts[i + 2] > maxZ) maxZ = verts[i + 2];
  }
  assert.ok(minZ >= 10, 'interior should sit on or above terrainZ');
  assert.ok(maxZ <= 34.5, 'interior should stay inside building height');
  // Non-buildings produce empty mesh
  assert.equal(buildBuildingInteriorVerts({ id: 1, name: '西操场', t: 'track', x: 0, y: 0, w: 90, l: 160, z: 0 }, () => 0).length, 0);
});

test('createFrameStreamer deduplicates keys and executes tasks progressively', () => {
  const streamer = createFrameStreamer({ budgetMs: 0.001 });
  const order = [];
  assert.equal(streamer.enqueue('a', () => order.push('a')), true);
  assert.equal(streamer.enqueue('a', () => order.push('dup')), false);
  assert.equal(streamer.enqueue('b', () => order.push('b')), true);
  assert.equal(streamer.enqueue('c', () => order.push('c')), true);
  assert.equal(streamer.pending, 3);
  streamer.flushSync();
  assert.deepEqual(order, ['a', 'b', 'c']);
  assert.equal(streamer.pending, 0);
});

test('createCampusLodController immediately promotes damaged buildings and packs interiors', () => {
  const ctrl = createCampusLodController();
  ctrl.resetCampus(1);
  const samplePlaces = [
    { id: 0, name: '主教学楼', t: 'teach', x: 422, y: 134, w: 80, l: 28, z: 32, r: 0 },
    { id: 2, name: '图书馆', t: 'lib', x: 373, y: 480, w: 60, l: 42, z: 24, r: 0 },
  ];
  let callbackVerts = 0;
  ctrl.setOnInteriorUpdated((v) => { callbackVerts = v.length; });

  ctrl.markDamaged(0, false);
  assert.equal(ctrl.hasPendingDamage(), true);
  const stats = ctrl.update(422, 360, samplePlaces, () => 2, 'balanced', { overview: true });
  assert.ok(stats.lod0 >= 1, 'damaged building should be promoted to LOD 0');
  assert.ok(stats.interiorBuildings >= 1);
  assert.ok(ctrl.getPackedInteriors().length > 0);
  assert.equal(callbackVerts, ctrl.getPackedInteriors().length);

  // Destroying the building removes its interior cleanly
  ctrl.markDamaged(0, true);
  ctrl.update(900, 900, samplePlaces, () => 2, 'eco', { overview: true });
  assert.equal(ctrl.getStats().interiorBuildings, 0);
  assert.equal(ctrl.getPackedInteriors().length, 0);
});

test('carveBuildingInterior removes interior geometry inside destroyed cells and restores on clearDamage', () => {
  const ctrl = createCampusLodController();
  ctrl.resetCampus(2);
  const place = { id: 7, name: '主教学楼', t: 'teach', x: 100, y: 100, w: 60, l: 24, z: 24, r: 0 };
  ctrl.update(100, 110, [place], () => 4, 'balanced', { syncBuild: true });
  const intactLen = ctrl.getPackedInteriors().length;
  assert.ok(intactLen > 27 * 40, 'intact segmented interior should have substantial geometry');

  // Carve a localized central blast cavity (leaving left/right wings intact!)
  ctrl.carveBuildingInterior(
    7,
    [{ x: 100, y: 100, z: 16, w: 18, l: 26, h: 12, ca: 1, sa: 0 }],
    place,
    () => 4
  );
  const carvedLen = ctrl.getPackedInteriors().length;
  assert.ok(carvedLen > 0, 'surviving wings must retain interior geometry');
  assert.ok(carvedLen < intactLen, 'carving destroyed cells must remove interior triangles inside blast volume');
  assert.equal(carvedLen % 27, 0, 'carved mesh must remain whole 9-float triangles');

  // Rebuilding restores the exact pristine interior vertex count
  ctrl.clearDamage();
  assert.equal(ctrl.getPackedInteriors().length, intactLen, 'clearDamage should restore pristine interior');
});

test('carveBuildingInterior spherical blast clears wide-landmark center core without stripping outer wings', () => {
  const ctrl = createCampusLodController();
  ctrl.resetCampus(3);
  const mainPlace = { id: 0, name: '主教学楼', t: 'teach', x: 422, y: 134, w: 222, l: 30, z: 37, r: 0 };
  ctrl.update(422, 175, [mainPlace], () => 7, 'ultra', { syncBuild: true });
  const intactLen = ctrl.getPackedInteriors().length;
  assert.ok(intactLen > 27 * 200, 'wide landmark interior should have finely segmented bay geometry');

  const blast = { x: 422, y: 146, z: 24, r: 26 };
  ctrl.carveBuildingInterior(0, [], mainPlace, () => 7, blast);
  const carved = ctrl.getPackedInteriors();
  assert.ok(carved.length > intactLen * 0.5, 'outer wings must remain intact after central blast');
  assert.ok(carved.length < intactLen, 'spherical blast must remove interior triangles inside crater');
  for (let i = 0; i < carved.length; i += 27) {
    const tx = (carved[i] + carved[i + 9] + carved[i + 18]) / 3;
    const ty = (carved[i + 1] + carved[i + 10] + carved[i + 19]) / 3;
    const tz = (carved[i + 2] + carved[i + 11] + carved[i + 20]) / 3;
    assert.ok(Math.hypot(tx - blast.x, ty - blast.y, tz - blast.z) > blast.r * 0.84, 'no interior triangle centroid should remain inside the blast core');
  }
  // Subsequent repacks reuse the same growable backing ArrayBuffer (zero steady-state GC churn)
  const bufBefore = carved.buffer;
  ctrl.clearDamage();
  assert.equal(ctrl.getPackedInteriors().buffer, bufBefore, 'repackInteriors should reuse backing ArrayBuffer when capacity suffices');
});

test('detectRecommendedTier selects eco automatically on software WebGL renderers', () => {
  assert.equal(detectRecommendedTier({ hardwareConcurrency: 12, deviceMemory: 16, innerWidth: 1920, softwareRenderer: true }), 'eco');
  assert.equal(detectRecommendedTier({ hardwareConcurrency: 12, deviceMemory: 16, innerWidth: 1920, softwareRenderer: false }), 'balanced');
});

test('Genie 4 button stays hidden by default without GEMINI_API_KEY and isGenieConfigured validates key', () => {
  assert.equal(isGenieConfigured({}), false);
  assert.equal(isGenieConfigured({ GEMINI_API_KEY: '   ' }), false);
  assert.equal(isGenieConfigured({ GEMINI_API_KEY: 'AIza-demo' }), true);
  const html = fs.readFileSync(path.join(ROOT, 'HFUT-3D-9.html'), 'utf8');
  assert.match(html, /<button id="enterGenie" hidden\b/, '#enterGenie must start hidden until /api/health confirms genieConfigured');
});

test('buildings.js has zero ceremonial flagpoles or national flags across all 4 campuses', () => {
  const bld = fs.readFileSync(path.join(ROOT, 'src/map/buildings.js'), 'utf8');
  assert.doesNotMatch(bld, /flagSpots|Ceremonial plaza flagpole|crimson banner/i);
});

test('campus-gameplay.js preserves full voice-line completion locks and camera-locked held items', () => {
  const gp = fs.readFileSync(path.join(ROOT, 'lib/campus-gameplay.js'), 'utf8');
  assert.match(gp, /singularity:\s*2\.25/);
  assert.match(gp, /domino:\s*3\.65/);
  assert.match(gp, /function syncHeldPurpleCore/);
  const gi = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
  assert.match(gi, /^DEV_EXPERIENCE\.md$/m);
  assert.match(gi, /^\.aistudio\/$/m);
});

test('LOD damagedOnly skips intact interiors and deferPack coalesces multi-building hits', () => {
  const ctrl = createCampusLodController();
  ctrl.resetCampus(9);
  const p1 = { id: 10, name: '主教学楼', t: 'teach', x: 100, y: 100, w: 60, l: 24, z: 24, r: 0 };
  const p2 = { id: 11, name: '图书馆', t: 'lib', x: 170, y: 100, w: 50, l: 30, z: 22, r: 0 };
  let updates = 0;
  ctrl.setOnInteriorUpdated(() => { updates++; });

  // Intact buildings produce 0 interior vertices under damagedOnly: true
  ctrl.update(100, 110, [p1, p2], () => 4, 'balanced', { overview: false, damagedOnly: true });
  assert.equal(ctrl.getPackedInteriors().length, 0, 'intact buildings must not build/upload hidden interiors');

  // Coalesced deferred carving across 2 buildings triggers repack ONLY ONCE on flushPendingPack()
  updates = 0;
  ctrl.carveBuildingInterior(10, [{ x: 100, y: 100, z: 12, w: 12, l: 12, h: 10, ca: 1, sa: 0 }], p1, () => 4, null, true);
  ctrl.carveBuildingInterior(11, [{ x: 170, y: 100, z: 12, w: 12, l: 12, h: 10, ca: 1, sa: 0 }], p2, () => 4, null, true);
  assert.equal(updates, 0, 'deferred carving should not repack synchronously per building');
  assert.equal(ctrl.flushPendingPack(), true);
  assert.equal(updates, 1, 'flushPendingPack should emit exactly one combined interior repack');
  assert.ok(ctrl.getPackedInteriors().length > 0, 'breached buildings should expose carved interiors');
});

test('walk-engine runs DRS resize BEFORE refresh to prevent black-screen backbuffer wipe', () => {
  const we = fs.readFileSync(path.join(ROOT, 'src/walk/walk-engine.js'), 'utf8');
  const drsIdx = we.indexOf('perfCfg.stepDrs(');
  const renderBlock = we.slice(drsIdx, drsIdx + 420);
  const resizePos = renderBlock.indexOf('if(next.changed)resize()');
  const refreshPos = renderBlock.indexOf('refresh()');
  assert.ok(resizePos > 0 && refreshPos > resizePos, 'DRS resize() MUST execute before refresh() so WebGL backbuffer is never left cleared black');
  assert.match(we, /:not\(#gameModeHud\):not\(#perfPanel\)/, 'openWalk must not mark #perfPanel inert in walk mode');
});

test('app-ui scopes [data-perf-tier] selectors to #perfPanel buttons so body[data-perf-tier] never binds onclick', () => {
  const ui = fs.readFileSync(path.join(ROOT, 'src/ui/app-ui.js'), 'utf8');
  assert.doesNotMatch(ui, /querySelectorAll\(['"]\[data-perf-tier\]['"]\)/, 'bare [data-perf-tier] matches document.body and hijacks all clicks');
  assert.match(ui, /querySelectorAll\(['"]#perfPanel button\[data-perf-tier\]['"]\)/);
  assert.match(ui, /panel\.inert=false/);
});

test('large-scale destruction eliminates runtime Canvas getImageData readbacks and throttles shadow/blast spikes', () => {
  const we = fs.readFileSync(path.join(ROOT, 'src/walk/walk-engine.js'), 'utf8');
  const clearBlock = we.slice(we.indexOf('function clearCellsFromWalk'), we.indexOf('function applyDestroyedToWalk'));
  assert.doesNotMatch(clearBlock, /getImageData/, 'runtime walk mask updates must operate in pure RAM without Canvas getImageData GPU stalls');
  assert.match(we, /function uploadCoalescedRanges\(/, 'walk VBO uploads must coalesce nearby slices instead of full-span uploads');
  const rend = fs.readFileSync(path.join(ROOT, 'src/map/renderer.js'), 'utf8');
  assert.match(rend, /function syncMapShadowIfDirty\(/, 'shadow flushes in walk mode must not redraw hidden overview map');
  const dest = fs.readFileSync(path.join(ROOT, 'lib/campus-destruction-v2.js'), 'utf8');
  assert.match(dest, /const pendingBlasts = \[\]/, 'multi-building area blasts must frame-slice via pendingBlasts queue');
  const phys = fs.readFileSync(path.join(ROOT, 'lib/campus-physics-v2.js'), 'utf8');
  assert.match(phys, /function removeTreeCollidersInRadius\(/, 'mass prop destruction must remove tree colliders in one batched pass');
});

test('3D overview preview demolition mode stays temporarily disabled while walk demolition remains available', () => {
  const html = fs.readFileSync(path.join(ROOT, 'HFUT-3D-9.html'), 'utf8');
  assert.match(html, /<button id="mapPhysBtn" hidden disabled\b/, '#mapPhysBtn must be hidden and disabled in 3D overview');
  assert.match(html, /<button id="walkPhysBtn" class="walkCard"/, 'first-person walk demolition button must stay active');
  const ui = fs.readFileSync(path.join(ROOT, 'src/ui/app-ui.js'), 'utf8');
  assert.doesNotMatch(ui, /^\s*if\(e\.code==='KeyB'.*mapPhysBtn/m, 'overview KeyB shortcut must not trigger map demolition');
  const phys = fs.readFileSync(path.join(ROOT, 'lib/campus-physics-v2.js'), 'utf8');
  assert.match(phys, /function toggleMapMode\(force\)\s*\{\s*\/\/ \[Temporarily disabled[^\n]*\n\s*mapModeActive = false;/);
});

test('flight controls use Ctrl to accelerate and Shift exclusively to descend', () => {
  const we = fs.readFileSync(path.join(ROOT, 'src/walk/walk-engine.js'), 'utf8');
  assert.match(we, /const flyDown=flying&&\(keys\.has\('ShiftLeft'\)\|\|keys\.has\('ShiftRight'\)\)\?1:0/);
  assert.match(we, /const flyBoost=flying&&\([^)]*keys\.has\('ControlLeft'\)\|\|keys\.has\('ControlRight'\)\)/);
  assert.match(we, /const ctrlFlightMove=flying&&e\.ctrlKey&&/);
});

test('build-static produces clean Cloudflare Pages output without leaking server/dev files', () => {
  const { buildStaticSite } = require(path.join(ROOT, 'scripts/build-static.js'));
  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'hfut-pages-'));
  try {
    const res = buildStaticSite(tmpOut);
    assert.ok(res.fileCount >= 22);
    assert.equal(fs.existsSync(path.join(tmpOut, 'index.html')), true);
    assert.equal(fs.existsSync(path.join(tmpOut, '_headers')), true);
    assert.equal(fs.existsSync(path.join(tmpOut, 'lib/rapier3d.umd.js')), true);
    assert.equal(fs.existsSync(path.join(tmpOut, 'server.js')), false, 'server.js must not be exposed in static dist/');
    assert.equal(fs.existsSync(path.join(tmpOut, 'package.json')), false, 'package.json must not be exposed in static dist/');
    const health = JSON.parse(fs.readFileSync(path.join(tmpOut, 'api/health'), 'utf8'));
    assert.equal(health.genieConfigured, false);
  } finally {
    fs.rmSync(tmpOut, { recursive: true, force: true });
  }
});

