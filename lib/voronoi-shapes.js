/*!
 * HFUT-3D v2.0 — 3D Voronoi Convex Polyhedron Fracture Geometry Generator
 * Generates irregular convex polyhedral fracture templates via real 3D half-space
 * plane clipping, dual exterior/interior cross-section face tagging, protruding
 * rebar geometry, glass shards, and impact-centered radial Voronoi seed distributions.
 */
(function (global) {
  'use strict';

  const { sin, cos, abs, min, max, hypot, sqrt, floor, PI } = Math;

  function makeRng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // Create unit cube as array of convex polygon faces: { verts: [[x,y,z]...], n: [nx,ny,nz], type: 0 }
  function unitCubePolys(sx = 1, sy = 1, sz = 1) {
    return [
      { verts: [[sx, -sy, -sz], [sx, sy, -sz], [sx, sy, sz], [sx, -sy, sz]], n: [1, 0, 0], type: 0 },
      { verts: [[-sx, sy, -sz], [-sx, -sy, -sz], [-sx, -sy, sz], [-sx, sy, sz]], n: [-1, 0, 0], type: 0 },
      { verts: [[sx, sy, -sz], [-sx, sy, -sz], [-sx, sy, sz], [sx, sy, sz]], n: [0, 1, 0], type: 0 },
      { verts: [[-sx, -sy, -sz], [sx, -sy, -sz], [sx, -sy, sz], [-sx, -sy, sz]], n: [0, -1, 0], type: 0 },
      { verts: [[-sx, -sy, sz], [sx, -sy, sz], [sx, sy, sz], [-sx, sy, sz]], n: [0, 0, 1], type: 0 },
      { verts: [[-sx, sy, -sz], [sx, sy, -sz], [sx, -sy, -sz], [-sx, -sy, -sz]], n: [0, 0, -1], type: 0 }
    ];
  }

  // Clip a convex polyhedron against half-space: dot(p, n) <= d
  // Newly created cap face gets faceType (default 1 = fractured interior cross-section!)
  function clipPolyByPlane(faces, nx, ny, nz, d, capType = 1) {
    const eps = 1e-5;
    const outFaces = [];
    const capPoints = [];

    for (let f = 0; f < faces.length; f++) {
      const face = faces[f];
      const vs = face.verts;
      const n = vs.length;
      if (n < 3) continue;
      const dists = new Array(n);
      let allIn = true, allOut = true;
      for (let i = 0; i < n; i++) {
        const v = vs[i];
        const dist = v[0] * nx + v[1] * ny + v[2] * nz - d;
        dists[i] = dist;
        if (dist > eps) allIn = false;
        if (dist < -eps) allOut = false;
      }
      if (allOut) continue;
      if (allIn) {
        outFaces.push(face);
        continue;
      }
      const nextVerts = [];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const a = vs[i], b = vs[j];
        const da = dists[i], db = dists[j];
        const inA = da <= eps, inB = db <= eps;
        if (inA) nextVerts.push(a);
        if (inA !== inB) {
          const t = da / (da - db);
          const p = [
            a[0] + (b[0] - a[0]) * t,
            a[1] + (b[1] - a[1]) * t,
            a[2] + (b[2] - a[2]) * t
          ];
          nextVerts.push(p);
          capPoints.push(p);
        }
      }
      if (nextVerts.length >= 3) {
        outFaces.push({ verts: nextVerts, n: face.n, type: face.type });
      }
    }

    // Build ordered convex cap face from intersection points
    if (capPoints.length >= 3) {
      // Deduplicate near-identical vertices
      const uniq = [];
      for (let i = 0; i < capPoints.length; i++) {
        const p = capPoints[i];
        let dup = false;
        for (let j = 0; j < uniq.length; j++) {
          const q = uniq[j];
          if ((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 < 1e-6) {
            dup = true;
            break;
          }
        }
        if (!dup) uniq.push(p);
      }
      if (uniq.length >= 3) {
        let cx = 0, cy = 0, cz = 0;
        for (const p of uniq) { cx += p[0]; cy += p[1]; cz += p[2]; }
        cx /= uniq.length; cy /= uniq.length; cz /= uniq.length;

        // Orthonormal basis (u, v) on the cut plane
        let ux, uy, uz;
        if (abs(nx) < 0.8) { ux = 0; uy = -nz; uz = ny; }
        else { ux = -nz; uy = 0; uz = nx; }
        const ul = hypot(ux, uy, uz) || 1;
        ux /= ul; uy /= ul; uz /= ul;
        const vx = ny * uz - nz * uy;
        const vy = nz * ux - nx * uz;
        const vz = nx * uy - ny * ux;

        uniq.sort((a, b) => {
          const aa = Math.atan2(
            (a[0] - cx) * vx + (a[1] - cy) * vy + (a[2] - cz) * vz,
            (a[0] - cx) * ux + (a[1] - cy) * uy + (a[2] - cz) * uz
          );
          const bb = Math.atan2(
            (b[0] - cx) * vx + (b[1] - cy) * vy + (b[2] - cz) * vz,
            (b[0] - cx) * ux + (b[1] - cy) * uy + (b[2] - cz) * uz
          );
          return aa - bb;
        });
        outFaces.push({ verts: uniq, n: [nx, ny, nz], type: capType });
      }
    }
    return outFaces;
  }

  // Normalize polyhedron around its centroid so its bounding radius is ~1.0
  function normalizePoly(faces) {
    let cx = 0, cy = 0, cz = 0, count = 0;
    for (const f of faces) {
      for (const v of f.verts) { cx += v[0]; cy += v[1]; cz += v[2]; count++; }
    }
    if (!count) return faces;
    cx /= count; cy /= count; cz /= count;
    let maxExtent = 0.001;
    for (const f of faces) {
      for (const v of f.verts) {
        maxExtent = max(maxExtent, abs(v[0] - cx), abs(v[1] - cy), abs(v[2] - cz));
      }
    }
    const inv = 1 / maxExtent;
    return faces.map(f => ({
      n: f.n,
      type: f.type,
      verts: f.verts.map(v => [(v[0] - cx) * inv, (v[1] - cy) * inv, (v[2] - cz) * inv])
    }));
  }

  // Triangulate convex faces into packed Float32Array [x,y,z, nx,ny,nz, faceType]
  // Also extract unique hull points for Rapier3D ConvexHull colliders!
  function packFaces(faces, extraBoxes = []) {
    let triCount = 0;
    for (const f of faces) if (f.verts.length >= 3) triCount += f.verts.length - 2;
    triCount += extraBoxes.length * 12;

    const data = new Float32Array(triCount * 3 * 7);
    const hullList = [];
    let fi = 0;

    function pushVert(v, n, type) {
      data[fi++] = v[0]; data[fi++] = v[1]; data[fi++] = v[2];
      data[fi++] = n[0]; data[fi++] = n[1]; data[fi++] = n[2];
      data[fi++] = type;
    }

    for (const f of faces) {
      const vs = f.verts;
      if (vs.length < 3) continue;
      // Ensure consistent outward winding against f.n
      const e1x = vs[1][0] - vs[0][0], e1y = vs[1][1] - vs[0][1], e1z = vs[1][2] - vs[0][2];
      const e2x = vs[2][0] - vs[0][0], e2y = vs[2][1] - vs[0][1], e2z = vs[2][2] - vs[0][2];
      const cx = e1y * e2z - e1z * e2y;
      const cy = e1z * e2x - e1x * e2z;
      const cz = e1x * e2y - e1y * e2x;
      const flip = (cx * f.n[0] + cy * f.n[1] + cz * f.n[2]) < 0;

      for (let i = 1; i < vs.length - 1; i++) {
        const a = vs[0], b = flip ? vs[i + 1] : vs[i], c = flip ? vs[i] : vs[i + 1];
        pushVert(a, f.n, f.type);
        pushVert(b, f.n, f.type);
        pushVert(c, f.n, f.type);
      }

      for (const v of vs) {
        let dup = false;
        for (let k = 0; k < hullList.length; k += 3) {
          if ((v[0] - hullList[k]) ** 2 + (v[1] - hullList[k + 1]) ** 2 + (v[2] - hullList[k + 2]) ** 2 < 1e-4) {
            dup = true; break;
          }
        }
        if (!dup) hullList.push(v[0], v[1], v[2]);
      }
    }

    // Add visual-only extra boxes (e.g. protruding dark steel rebar rods or C4 LED!)
    for (const eb of extraBoxes) {
      const { x, y, z, hx, hy, hz, type } = eb;
      const bf = unitCubePolys(hx, hy, hz);
      for (const f of bf) {
        const vs = f.verts.map(v => [v[0] + x, v[1] + y, v[2] + z]);
        pushVert(vs[0], f.n, type); pushVert(vs[1], f.n, type); pushVert(vs[2], f.n, type);
        pushVert(vs[2], f.n, type); pushVert(vs[3], f.n, type); pushVert(vs[0], f.n, type);
      }
    }

    return {
      verts: data.subarray(0, fi),
      vertCount: fi / 7,
      hull: new Float32Array(hullList)
    };
  }

  // Generate an authentic jagged 3D Voronoi cell by clipping a box with 5-8 random Voronoi planes
  function makeVoronoiShard(seed, aspect = [1, 1, 1], withRebar = false, capType = 1, extType = 0) {
    const rand = makeRng(seed);
    let faces = unitCubePolys(aspect[0], aspect[1], aspect[2]);
    if (extType !== 0) {
      for (const f of faces) f.type = extType;
    }
    const cuts = 5 + floor(rand() * 4);
    for (let c = 0; c < cuts; c++) {
      // Random unit normal on sphere
      const u = rand() * 2 - 1;
      const th = rand() * PI * 2;
      const s = sqrt(max(0, 1 - u * u));
      const nx = s * cos(th), ny = s * sin(th), nz = u;
      // Offset plane so we chip off asymmetric jagged facets while keeping substantial volume
      const d = 0.42 + rand() * 0.46;
      const clipped = clipPolyByPlane(faces, nx, ny, nz, d, capType);
      if (clipped.length >= 4) faces = clipped;
    }
    faces = normalizePoly(faces);

    // Optional protruding bent rebar steel rods sticking out of fractured concrete faces!
    const extra = [];
    if (withRebar) {
      const capFaces = faces.filter(f => f.type === capType);
      const count = min(3, capFaces.length);
      for (let i = 0; i < count; i++) {
        const cf = capFaces[i];
        let mx = 0, my = 0, mz = 0;
        for (const v of cf.verts) { mx += v[0]; my += v[1]; mz += v[2]; }
        mx /= cf.verts.length; my /= cf.verts.length; mz /= cf.verts.length;
        const n = cf.n;
        // Align slender rebar rod roughly along dominant normal axis
        const ax = abs(n[0]), ay = abs(n[1]), az = abs(n[2]);
        const len = 0.28 + rand() * 0.22;
        const thick = 0.042;
        extra.push({
          x: mx + n[0] * len * 0.5,
          y: my + n[1] * len * 0.5,
          z: mz + n[2] * len * 0.5,
          hx: ax >= ay && ax >= az ? len : thick,
          hy: ay > ax && ay >= az ? len : thick,
          hz: az > ax && az > ay ? len : thick,
          type: 2 // dark rebar steel!
        });
      }
    }
    return packFaces(faces, extra);
  }

  // Generate sharp thin irregular glass shard polygon plate (faceType = 3)
  function makeGlassShard(seed) {
    const rand = makeRng(seed);
    let faces = unitCubePolys(1.0, 0.9, 0.14);
    for (const f of faces) f.type = 3;
    for (let c = 0; c < 5; c++) {
      const a = (c / 5) * PI * 2 + (rand() - 0.5) * 0.7;
      const nx = cos(a), ny = sin(a), nz = (rand() - 0.5) * 0.2;
      const l = hypot(nx, ny, nz) || 1;
      const clipped = clipPolyByPlane(faces, nx / l, ny / l, nz / l, 0.35 + rand() * 0.45, 3);
      if (clipped.length >= 4) faces = clipped;
    }
    faces = normalizePoly(faces);
    return packFaces(faces);
  }

  // Generate smooth subdivided icosphere (80 triangles) for cannonballs, meteors, black holes
  function makeSphereProto(faceType = 0) {
    const t = (1 + sqrt(5)) / 2;
    const raw = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]
    ].map(([x, y, z]) => {
      const l = hypot(x, y, z);
      return [x / l, y / l, z / l];
    });
    const baseTris = [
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
    const sub1 = [];
    for (const [i, j, k] of baseTris) {
      const a = raw[i], b = raw[j], c = raw[k];
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      sub1.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    const sub = [];
    for (const [a, b, c] of sub1) {
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      sub.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    const data = new Float32Array(sub.length * 3 * 7);
    let fi = 0;
    for (const [a, b, c] of sub) {
      for (const v of [a, b, c]) {
        data[fi++] = v[0]; data[fi++] = v[1]; data[fi++] = v[2];
        data[fi++] = v[0]; data[fi++] = v[1]; data[fi++] = v[2];
        data[fi++] = faceType;
      }
    }
    const hull = new Float32Array(raw.length * 3);
    for (let i = 0; i < raw.length; i++) {
      hull[i * 3] = raw[i][0]; hull[i * 3 + 1] = raw[i][1]; hull[i * 3 + 2] = raw[i][2];
    }
    return { verts: data, vertCount: sub.length * 3, hull };
  }

  // Industrial crate / domino slab with crisp recessed center faces
  function makeCrateProto() {
    const faces = unitCubePolys(1, 1, 1);
    const frameBars = [
      { x: 0, y: 0, z: 0.96, hx: 1.02, hy: 0.14, hz: 0.08, type: 1 },
      { x: 0, y: 0, z: -0.96, hx: 1.02, hy: 0.14, hz: 0.08, type: 1 },
      { x: 0.96, y: 0, z: 0, hx: 0.08, hy: 1.02, hz: 0.14, type: 1 },
      { x: -0.96, y: 0, z: 0, hx: 0.08, hy: 1.02, hz: 0.14, type: 1 }
    ];
    return packFaces(faces, frameBars);
  }

  // Tactical C4 charge brick with glowing emissive LED indicator (faceType = 4)
  function makeC4Proto() {
    const faces = unitCubePolys(1, 0.72, 0.42);
    for (const f of faces) f.type = 2; // dark tactical casing
    const extra = [
      { x: 0, y: 0, z: 0.44, hx: 0.34, hy: 0.34, hz: 0.14, type: 4 }, // bright pulsing red LED beacon!
      { x: -0.58, y: 0, z: 0.38, hx: 0.14, hy: 0.56, hz: 0.12, type: 1 },
      { x: 0.58, y: 0, z: 0.38, hx: 0.14, hy: 0.56, hz: 0.12, type: 1 }
    ];
    return packFaces(faces, extra);
  }

  // Build all 16 unified prototypes once at startup
  const PROTO = {
    MASONRY_START: 0,
    MASONRY_COUNT: 6,    // 0..5: irregular Voronoi masonry/brick chunks
    REBAR_START: 6,
    REBAR_COUNT: 4,      // 6..9: jagged concrete slabs with protruding steel rebar rods
    GLASS_START: 10,
    GLASS_COUNT: 2,      // 10..11: sharp reflective glass shards
    ROOF: 12,            // 12: fractured roof tile wedge
    SPHERE: 13,          // 13: smooth sphere (cannonball / black hole / meteor / wrecking ball)
    CRATE: 14,           // 14: physics crate / domino block
    C4: 15               // 15: tactical C4 explosive charge with LED beacon
  };

  function buildAllPrototypes() {
    const protos = [];
    // 0..5: Irregular Voronoi masonry & brick shards
    protos.push(makeVoronoiShard(1013, [1.0, 0.92, 0.85], false, 1, 0));
    protos.push(makeVoronoiShard(2027, [1.15, 0.80, 0.90], false, 1, 0));
    protos.push(makeVoronoiShard(3041, [0.95, 1.12, 0.72], false, 1, 0));
    protos.push(makeVoronoiShard(4057, [1.20, 0.72, 0.65], false, 1, 0));
    protos.push(makeVoronoiShard(5077, [0.85, 0.88, 1.15], false, 1, 0));
    protos.push(makeVoronoiShard(6091, [1.08, 1.05, 0.58], false, 1, 0));
    // 6..9: Heavy fractured concrete slabs WITH protruding dark steel rebar rods
    protos.push(makeVoronoiShard(7109, [1.22, 0.95, 0.62], true, 1, 0));
    protos.push(makeVoronoiShard(8123, [0.92, 1.24, 0.68], true, 1, 0));
    protos.push(makeVoronoiShard(9137, [1.10, 0.84, 0.96], true, 1, 0));
    protos.push(makeVoronoiShard(10151, [1.28, 0.76, 0.54], true, 1, 0));
    // 10..11: Thin sharp glass curtain-wall shards
    protos.push(makeGlassShard(11171));
    protos.push(makeGlassShard(12197));
    // 12: Fractured pitched roof tile chunk
    protos.push(makeVoronoiShard(13219, [1.32, 1.05, 0.42], false, 1, 0));
    // 13: Smooth sphere
    protos.push(makeSphereProto(0));
    // 14: Physics crate / domino block
    protos.push(makeCrateProto());
    // 15: Tactical C4 pack
    protos.push(makeC4Proto());

    // Pack all 16 prototypes into ONE contiguous Float32Array for zero buffer switching!
    let totalVerts = 0;
    for (const p of protos) totalVerts += p.vertCount;
    const packedVerts = new Float32Array(totalVerts * 7);
    const meta = [];
    let offsetVerts = 0;
    for (let i = 0; i < protos.length; i++) {
      packedVerts.set(protos[i].verts, offsetVerts * 7);
      meta.push({
        id: i,
        offset: offsetVerts,
        count: protos[i].vertCount,
        hull: protos[i].hull
      });
      offsetVerts += protos[i].vertCount;
    }

    return { packedVerts, totalVerts, meta, PROTO };
  }

  // Impact-centered non-uniform radial Voronoi distribution generator:
  // Dense small shards near blast/impact origin, larger irregular slabs further out!
  function radialFractureDistribution(origin, bounds, count, materialKind) {
    const out = [];
    const bw = max(1, bounds.w), bl = max(1, bounds.l), bh = max(1, bounds.h);
    const maxDim = max(bw, bl, bh);
    for (let i = 0; i < count; i++) {
      // Quadratic radial falloff: bias density tightly around impact point
      const u = Math.random();
      const rNorm = u * u; // clusters near 0 (impact core), sparse near 1 (outer shell)
      const th = Math.random() * PI * 2;
      const phi = (Math.random() - 0.35) * PI * 0.85;
      const dist = rNorm * maxDim * 0.55;
      const lx = max(-bw * 0.48, min(bw * 0.48, (origin[0] - bounds.cx) + cos(th) * cos(phi) * dist));
      const ly = max(-bl * 0.48, min(bl * 0.48, (origin[1] - bounds.cy) + sin(th) * cos(phi) * dist));
      const lz = max(-bh * 0.48, min(bh * 0.48, (origin[2] - bounds.cz) + sin(phi) * dist));

      // Size scales inversely with radial density (tiny shards at epicenter, big slabs on rim!)
      const sizeScale = 0.45 + rNorm * 1.15;
      const sx = max(0.32, min(bw * 0.46, (0.55 + Math.random() * 0.65) * sizeScale * min(2.4, maxDim * 0.22)));
      const sy = max(0.32, min(bl * 0.46, (0.55 + Math.random() * 0.65) * sizeScale * min(2.4, maxDim * 0.22)));
      const sz = max(0.28, min(bh * 0.46, (0.45 + Math.random() * 0.55) * sizeScale * min(2.1, maxDim * 0.20)));

      let protoId;
      if (materialKind === 'glass') {
        protoId = PROTO.GLASS_START + floor(Math.random() * PROTO.GLASS_COUNT);
      } else if (materialKind === 'roof') {
        protoId = Math.random() < 0.65 ? PROTO.ROOF : PROTO.MASONRY_START + floor(Math.random() * PROTO.MASONRY_COUNT);
      } else if (materialKind === 'concrete' && sizeScale > 0.85) {
        protoId = PROTO.REBAR_START + floor(Math.random() * PROTO.REBAR_COUNT);
      } else {
        protoId = PROTO.MASONRY_START + floor(Math.random() * PROTO.MASONRY_COUNT);
      }

      out.push({
        localPos: [lx, ly, lz],
        halfExtents: [sx * 0.5, sy * 0.5, sz * 0.5],
        rNorm,
        protoId
      });
    }
    return out;
  }

  global.VoronoiShapes = {
    PROTO,
    buildAllPrototypes,
    radialFractureDistribution,
    clipPolyByPlane
  };
})(typeof window !== 'undefined' ? window : globalThis);
