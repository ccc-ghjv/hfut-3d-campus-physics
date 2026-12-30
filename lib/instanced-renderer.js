/*!
 * HFUT-3D v2.0 — GPU Hardware Instanced Renderer & Volumetric Particle Pipeline
 * Renders 1,500+ irregular Voronoi polyhedral shards in ~10 instanced draw calls via
 * ANGLE_instanced_arrays (WebGL1 compatible!), plus Static Baked Rubble VBO (permanent
 * ruins at 0 CPU cost), 2,000+ soft alpha-blended volumetric dust/fire/glass particles,
 * and 3D glowing FX lines (trajectory arc, laser cut plane, grapple tethers, shock rings).
 */
(function (global) {
  'use strict';

  const { sin, cos, abs, min, max, hypot, PI } = Math;

  // Shared GLSL quaternion rotation + procedural dual-material shading
  const QUAT_ROT_GLSL = `
vec3 qrot(vec4 q, vec3 v) {
  vec3 t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}
`;

  const SHARD_FRAG_COMMON = `
precision highp float;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vColor;
varying float vFaceType;
varying float vEmissive;
uniform vec3 uEye;
uniform float uMirrorZ;
uniform float uMirrorLevel;
uniform float uFogStart;
uniform float uFogDensity;
uniform float uUseFog;

float hash31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

void main() {
  if (uMirrorZ < 0.0 && vWorldPos.z < uMirrorLevel - 0.05) discard;
  vec3 N = normalize(vNormal);
  vec3 L = normalize(vec3(-0.53, 0.81, 1.0));
  vec3 V = normalize(uEye - vWorldPos);
  float ndl = dot(N, L);
  float hemi = 0.5 + 0.5 * N.z;
  float diffuse = clamp(ndl * 0.44 + 0.68, 0.50, 1.16);
  vec3 ambient = mix(vec3(0.76, 0.79, 0.83), vec3(1.10, 1.07, 1.02), hemi);
  vec3 c = vColor;

  if (vFaceType > 4.5) {
    // Crisp 3D luminous energy orb (radiant incandescent core -> saturated electric body -> clean Fresnel rim, zero foggy bloom)
    float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
    float core = pow(ndv, 1.75);
    float rim = pow(1.0 - ndv, 2.2);
    vec3 brightCore = mix(vColor * 1.48, vec3(0.98, 0.88, 1.0), 0.78 * core);
    vec3 deepEdge = vColor * 0.56;
    c = mix(deepEdge, brightCore, smoothstep(0.06, 0.90, ndv)) + vColor * rim * (0.48 + vEmissive * 0.28);
  } else if (vFaceType > 3.5) {
    // Emissive LED / plasma cut glow / fireball core
    c = vColor * (1.35 + vEmissive * 0.85);
  } else if (vFaceType > 2.5) {
    // Reflective shattered glass shard with sky Fresnel glint
    vec3 R = reflect(-V, N);
    float fres = pow(1.0 - max(0.0, abs(dot(V, N))), 2.2);
    float spec = pow(max(0.0, dot(R, L)), 32.0);
    vec3 skyTint = mix(vec3(0.32, 0.48, 0.58), vec3(0.84, 0.94, 0.99), clamp(R.z * 0.7 + 0.45, 0.0, 1.0));
    c = mix(vColor * diffuse, skyTint, 0.42 + 0.44 * fres) + vec3(0.96, 0.99, 1.0) * spec * 0.95;
  } else if (vFaceType > 1.5) {
    // Dark exposed structural steel rebar rod
    float spec = pow(max(0.0, dot(reflect(-L, N), V)), 22.0);
    c = vec3(0.24, 0.21, 0.20) * diffuse + vec3(0.62, 0.54, 0.46) * spec * 0.55;
  } else if (vFaceType > 0.5) {
    // Fractured interior rough concrete / mortar cross-section
    float g1 = hash31(floor(vWorldPos * 7.5)) - 0.5;
    float g2 = hash31(floor(vWorldPos * 22.0)) - 0.5;
    vec3 core = mix(vColor * 0.92, vec3(0.76, 0.74, 0.70), 0.48);
    core += vec3(g1 * 0.13 + g2 * 0.08);
    c = core * diffuse * ambient;
  } else {
    // Exterior facade / masonry / roof surface
    float grain = (hash31(floor(vWorldPos * 10.0)) - 0.5) * 0.065;
    c = (vColor + vec3(grain)) * diffuse * ambient;
    c *= 0.88 + 0.12 * smoothstep(0.0, 2.5, vWorldPos.z);
  }

  if (vEmissive > 0.02 && vFaceType <= 3.5) {
    c += vec3(1.0, 0.42, 0.12) * vEmissive;
  }

  if (uUseFog > 0.5) {
    float dist = length(vWorldPos - uEye);
    float fog = 1.0 - exp(-uFogDensity * max(0.0, dist - uFogStart));
    c = mix(c, vec3(0.871, 0.916, 0.927), clamp(fog, 0.0, 0.88));
  }
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;

  function compileShader(g, type, src) {
    const s = g.createShader(type);
    g.shaderSource(s, src);
    g.compileShader(s);
    if (!g.getShaderParameter(s, g.COMPILE_STATUS)) {
      throw new Error('Instanced shader compile error: ' + g.getShaderInfoLog(s));
    }
    return s;
  }

  function linkProgram(g, vsSrc, fsSrc) {
    const p = g.createProgram();
    const vs = compileShader(g, g.VERTEX_SHADER, vsSrc);
    const fs = compileShader(g, g.FRAGMENT_SHADER, fsSrc);
    g.attachShader(p, vs);
    g.attachShader(p, fs);
    g.linkProgram(p);
    g.deleteShader(vs);
    g.deleteShader(fs);
    if (!g.getProgramParameter(p, g.LINK_STATUS)) {
      throw new Error('Instanced program link error: ' + g.getProgramInfoLog(p));
    }
    return p;
  }

  // Build camera projection block for either 'walk' (perspective) or 'map' (ortho mat4)
  function projectionBlock(mode) {
    if (mode === 'walk') {
      return `
uniform vec3 uEye;
uniform vec4 uRot;
uniform vec2 uPlane;
uniform float uMirrorZ;
uniform float uMirrorLevel;
vec4 projectPoint(vec3 wp) {
  vec3 p = vec3(wp.xy, (wp.z - uMirrorLevel) * uMirrorZ + uMirrorLevel) - uEye;
  float dep = p.x * uRot.y - p.y * uRot.x;
  float z = dep * uRot.z + p.z * uRot.w;
  return vec4((p.x * uRot.x + p.y * uRot.y) * uPlane.x, (p.z * uRot.z - dep * uRot.w) * uPlane.y, z * 1.00048 - 0.3601, z);
}
`;
    }
    return `
uniform mat4 uTrans;
uniform float uMirrorZ;
uniform float uMirrorLevel;
vec4 projectPoint(vec3 wp) {
  return uTrans * vec4(wp, 1.0);
}
`;
  }

  /**
   * Create a GPU Instanced Renderer bound to a specific WebGL context (either walkGL or overview map gl).
   * @param {WebGLRenderingContext} g
   * @param {'walk'|'map'} mode
   * @param {object} shapesBundle Output of VoronoiShapes.buildAllPrototypes()
   */
  function createRenderer(g, mode, shapesBundle) {
    const ext = g.getExtension('ANGLE_instanced_arrays');
    const isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' && g instanceof WebGL2RenderingContext;
    const hasInstancing = !!(ext || isWebGL2);

    function setDivisor(loc, div) {
      if (isWebGL2) g.vertexAttribDivisor(loc, div);
      else if (ext) ext.vertexAttribDivisorANGLE(loc, div);
    }
    function drawInstanced(prim, first, count, instCount) {
      if (isWebGL2) g.drawArraysInstanced(prim, first, count, instCount);
      else if (ext) ext.drawArraysInstancedANGLE(prim, first, count, instCount);
    }

    const projGLSL = projectionBlock(mode);

    // 1. Instanced Shard Program
    const shardVS = `
attribute vec3 aPos;
attribute vec3 aNorm;
attribute float aFaceType;
attribute vec4 iPosSx;
attribute vec4 iQuat;
attribute vec4 iSySzFlag;
attribute vec4 iColEm;
${QUAT_ROT_GLSL}
${projGLSL}
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vColor;
varying float vFaceType;
varying float vEmissive;
void main() {
  vec3 sc = vec3(iPosSx.w, iSySzFlag.x, iSySzFlag.y);
  vec3 localP = aPos * sc;
  vec3 wp = iPosSx.xyz + qrot(iQuat, localP);
  vec3 wn = qrot(iQuat, aNorm / max(vec3(0.05), sc));
  vWorldPos = wp;
  vNormal = normalize(wn);
  vColor = iColEm.rgb;
  vFaceType = iSySzFlag.z > 0.5 ? iSySzFlag.z : aFaceType;
  vEmissive = iColEm.a;
  gl_Position = projectPoint(wp);
}
`;
    const shardProg = linkProgram(g, shardVS, SHARD_FRAG_COMMON);

    // 2. Static Baked Rubble Program (no instancing overhead, 1 draw call for all settled ruins!)
    const bakedVS = `
attribute vec3 aPos;
attribute vec3 aNorm;
attribute float aFaceType;
attribute vec3 aColor;
${projGLSL}
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vColor;
varying float vFaceType;
varying float vEmissive;
void main() {
  vWorldPos = aPos;
  vNormal = aNorm;
  vColor = aColor;
  vFaceType = aFaceType;
  vEmissive = 0.0;
  gl_Position = projectPoint(aPos);
}
`;
    const bakedProg = linkProgram(g, bakedVS, SHARD_FRAG_COMMON);

    // 3. GPU Instanced Soft Volumetric Billboard Particle Program
    const partVS = `
attribute vec2 aCorner;
attribute vec4 iPosSize;
attribute vec4 iColAlpha;
attribute vec4 iMeta; // x=kind (0=smoke,1=fire,2=spark,3=glass,4=plasma), y=rot, z=stretch, w=unused
${projGLSL}
uniform vec3 uCamRight;
uniform vec3 uCamUp;
varying vec2 vUV;
varying vec4 vColAlpha;
varying float vKind;
void main() {
  float c = cos(iMeta.y), s = sin(iMeta.y);
  vec2 rc = vec2(aCorner.x * c - aCorner.y * s, aCorner.x * s + aCorner.y * c);
  float sz = iPosSize.w;
  vec3 wp = iPosSize.xyz + uCamRight * (rc.x * sz) + uCamUp * (rc.y * sz * max(0.35, iMeta.z));
  vUV = aCorner;
  vColAlpha = iColAlpha;
  vKind = iMeta.x;
  gl_Position = projectPoint(wp);
}
`;
    const partFS = `
precision highp float;
varying vec2 vUV;
varying vec4 vColAlpha;
varying float vKind;
uniform float uPass; // 0.0 = alpha smoke/dust, 1.0 = additive luminous anime energy/fire/sparks/lightning
void main() {
  bool isAdd = vKind >= 0.5;
  if (uPass < 0.5 && isAdd) discard;
  if (uPass >= 0.5 && !isAdd) discard;
  float r2 = dot(vUV, vUV);
  if (r2 > 1.0) discard;
  float r = sqrt(r2);
  float alpha = 0.0;
  vec3 col = vColAlpha.rgb;
  if (vKind < 0.5) {
    // Volumetric soft billowy dust / pyroclastic collapse smoke puff
    float lobe = 0.85 + 0.15 * sin(vUV.x * 5.2 + vUV.y * 3.7) * cos(vUV.y * 4.5 - vUV.x * 2.1);
    float edge = smoothstep(1.0, 0.14, r / lobe);
    alpha = edge * edge * vColAlpha.a;
    col *= 0.88 + 0.22 * clamp(vUV.y * 0.5 + 0.5, 0.0, 1.0);
  } else if (vKind < 1.5) {
    // Blazing explosion fireball / Fuga flame core (additive white-hot center!)
    float core = smoothstep(1.0, 0.0, r);
    col = mix(col * 0.75, vec3(1.0, 0.98, 0.86), pow(core, 2.0));
    alpha = pow(core, 1.35) * vColAlpha.a;
  } else if (vKind < 2.5) {
    // Razor-bright electric spark / anime ember streak
    float glow = smoothstep(1.0, 0.0, r);
    col = mix(col, vec3(1.0, 0.99, 0.92), pow(glow, 1.6) * 0.8);
    alpha = pow(glow, 1.5) * vColAlpha.a;
  } else if (vKind < 3.5) {
    // Razor-sharp 4-point anime star flare / slash glint (zero boxy diamond!)
    float cx = exp(-abs(vUV.x) * 18.0) * pow(max(0.0, 1.0 - abs(vUV.y)), 1.5);
    float cy = exp(-abs(vUV.y) * 18.0) * pow(max(0.0, 1.0 - abs(vUV.x)), 1.5);
    float core = exp(-r2 * 18.0);
    float s = clamp(cx + cy + core * 1.15, 0.0, 1.0);
    if (s < 0.025) discard;
    col = mix(col, vec3(1.0), clamp(core * 0.92 + (cx + cy) * 0.45, 0.0, 1.0));
    alpha = s * vColAlpha.a;
  } else {
    // Sculpted anime cursed energy orb (Lapse Blue / Reversal Red / Hollow Purple — saturated neon halo, zero screen washout!)
    float core = exp(-r2 * 11.0);
    float halo = pow(smoothstep(1.0, 0.06, r), 2.5);
    float ring = smoothstep(0.88, 0.64, r) * smoothstep(0.46, 0.64, r) * 0.55;
    col = mix(col, vec3(1.0, 0.95, 1.0), core * 0.85);
    alpha = clamp(halo * 0.62 + ring + core * 0.82, 0.0, 1.0) * vColAlpha.a;
  }
  if (alpha < 0.012) discard;
  gl_FragColor = vec4(col, alpha);
}
`;
    const partProg = linkProgram(g, partVS, partFS);

    // 4. 3D FX Lines & Glowing Ribbons Program (trajectory arc, laser slice plane, grapple cables, shock rings)
    const fxVS = `
attribute vec3 aPos;
attribute vec4 aCol;
${projGLSL}
varying vec4 vCol;
void main() {
  vCol = aCol;
  gl_Position = projectPoint(aPos);
}
`;
    const fxFS = `
precision highp float;
varying vec4 vCol;
void main() {
  gl_FragColor = vCol;
}
`;
    const fxProg = linkProgram(g, fxVS, fxFS);

    // 5. Real Intact Falling Building Chunk Program (renders actual upper-floor facade/windows/roof tilting & falling in 1 draw call!)
    const chunkVS = `
attribute vec3 aPos;
attribute vec3 aCol;
attribute vec2 aUV;
attribute float aId;
uniform vec3 uChunkPos;
uniform vec4 uChunkQuat;
${QUAT_ROT_GLSL}
${projGLSL}
varying vec3 vWorldPos;
varying vec3 vColor;
varying vec2 vUV;
varying float vId;
void main() {
  vec3 wp = uChunkPos + qrot(uChunkQuat, aPos);
  vWorldPos = wp;
  vColor = aCol;
  vUV = aUV;
  vId = aId;
  gl_Position = projectPoint(wp);
}
`;
    const chunkFS = `
precision highp float;
varying vec3 vWorldPos;
varying vec3 vColor;
varying vec2 vUV;
varying float vId;
uniform vec3 uEye;
uniform float uMirrorZ;
uniform float uMirrorLevel;
uniform float uFogStart;
uniform float uFogDensity;
uniform float uUseFog;
void main() {
  if (uMirrorZ < 0.0 && vWorldPos.z < uMirrorLevel - 0.05) discard;
  if (vUV.x < -0.001) discard; // Skip sign-atlas quads so no blank white signboards float on falling chunks!
  vec3 c = vColor;
  float surfType = floor((vId + 1.5) / 256.0);
  // Preserve authentic windows & glass curtain-wall look on the falling upper floors!
  if (vUV.x >= 0.0 && vUV.y > 0.005) {
    vec2 cell = abs(fract(vUV) - 0.5);
    float glass = (surfType > 1.5 && surfType < 2.5)
      ? step(cell.x, 0.44) * step(cell.y, 0.44)
      : step(cell.x, 0.30) * step(cell.y, 0.30);
    if (glass > 0.5) {
      float shade = 0.72 + 0.28 * fract(vUV.y);
      c = mix(vec3(0.24, 0.39, 0.47), vec3(0.58, 0.74, 0.82), shade);
    }
  }
  if (uUseFog > 0.5) {
    float dist = length(vWorldPos - uEye);
    float fog = 1.0 - exp(-uFogDensity * max(0.0, dist - uFogStart));
    c = mix(c, vec3(0.871, 0.916, 0.927), clamp(fog, 0.0, 0.88));
  }
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
    const chunkProg = linkProgram(g, chunkVS, chunkFS);
    const chunkBuffers = new Map(); // chunkId -> { buf, vertCount }

    // 6. Custom Sculpted 3D Models Program (Sculta GLB baked meshes: Malevolent Shrine, Fuga Flame Arrow)
    const modelVS = `
attribute vec3 aPos;
attribute vec3 aNorm;
attribute vec3 aCol;
attribute float aEm;
uniform vec3 uModelPos;
uniform vec4 uModelQuat;
uniform float uModelScale;
${QUAT_ROT_GLSL}
${projGLSL}
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vColor;
varying float vEmissive;
void main() {
  vec3 wp = uModelPos + qrot(uModelQuat, aPos * uModelScale);
  vec3 wn = qrot(uModelQuat, aNorm);
  vWorldPos = wp;
  vNormal = normalize(wn);
  vColor = aCol;
  vEmissive = aEm;
  gl_Position = projectPoint(wp);
}
`;
    const modelFS = `
precision highp float;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vColor;
varying float vEmissive;
uniform vec3 uEye;
uniform float uMirrorZ;
uniform float uMirrorLevel;
uniform float uFogStart;
uniform float uFogDensity;
uniform float uUseFog;
void main() {
  if (uMirrorZ < 0.0 && vWorldPos.z < uMirrorLevel - 0.05) discard;
  vec3 N = normalize(vNormal);
  vec3 L = normalize(vec3(-0.53, 0.81, 1.0));
  vec3 V = normalize(uEye - vWorldPos);
  float ndl = dot(N, L);
  float hemi = 0.5 + 0.5 * N.z;
  float diffuse = clamp(ndl * 0.52 + 0.62, 0.42, 1.18);
  vec3 ambient = mix(vec3(0.72, 0.70, 0.76), vec3(1.12, 1.06, 1.02), hemi);
  float rim = pow(1.0 - max(0.0, abs(dot(N, V))), 2.6) * 0.28;
  float spec = pow(max(0.0, dot(reflect(-L, N), V)), 20.0) * 0.24;
  vec3 lit = vColor * diffuse * ambient + vec3(1.0, 0.88, 0.84) * spec + (vColor + vec3(0.28, 0.06, 0.08)) * rim;
  vec3 emCol = vColor * (1.28 + vEmissive * 0.55);
  vec3 c = mix(lit, emCol, clamp(vEmissive, 0.0, 1.0));
  if (uUseFog > 0.5) {
    float dist = length(vWorldPos - uEye);
    float fog = 1.0 - exp(-uFogDensity * max(0.0, dist - uFogStart));
    c = mix(c, vec3(0.871, 0.916, 0.927), clamp(fog * 0.72, 0.0, 0.78));
  }
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
    const modelProg = linkProgram(g, modelVS, modelFS);
    const modelBuffers = new Map(); // modelName -> { buf, vertCount }

    // Static Prototype Geometry VBO
    const protoBuf = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER, protoBuf);
    g.bufferData(g.ARRAY_BUFFER, shapesBundle.packedVerts, g.STATIC_DRAW);

    // Dynamic Instance Stream Buffer (shards)
    const instBuf = g.createBuffer();

    // Static Baked Rubble VBO (updated only when new shards sleep & bake!)
    const bakedBuf = g.createBuffer();
    let bakedUploadedVerts = 0;
    let bakedVersion = -1;

    // Quad corner buffer for soft particles
    const quadBuf = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER, quadBuf);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([
      -1, -1, 1, -1, 1, 1,
      1, 1, -1, 1, -1, -1
    ]), g.STATIC_DRAW);
    const partInstBuf = g.createBuffer();

    // FX triangles/lines buffers (alpha dark-core pass + additive neon-bloom pass!)
    const fxBuf = g.createBuffer();
    const fxAddBuf = g.createBuffer();

    // Cache attribute & uniform locations
    function locs(prog, attrs, unifs) {
      const a = {}, u = {};
      for (const n of attrs) a[n] = g.getAttribLocation(prog, n);
      for (const n of unifs) u[n] = g.getUniformLocation(prog, n);
      return { a, u };
    }

    const commonUnifs = mode === 'walk'
      ? ['uEye', 'uRot', 'uPlane', 'uMirrorZ', 'uMirrorLevel', 'uFogStart', 'uFogDensity', 'uUseFog']
      : ['uTrans', 'uEye', 'uMirrorZ', 'uMirrorLevel', 'uFogStart', 'uFogDensity', 'uUseFog'];

    const sLoc = locs(shardProg, ['aPos', 'aNorm', 'aFaceType', 'iPosSx', 'iQuat', 'iSySzFlag', 'iColEm'], commonUnifs);
    const bLoc = locs(bakedProg, ['aPos', 'aNorm', 'aFaceType', 'aColor'], commonUnifs);
    const pLoc = locs(partProg, ['aCorner', 'iPosSize', 'iColAlpha', 'iMeta'], [...commonUnifs, 'uCamRight', 'uCamUp', 'uPass']);
    const fLoc = locs(fxProg, ['aPos', 'aCol'], commonUnifs);
    const cLoc = locs(chunkProg, ['aPos', 'aCol', 'aUV', 'aId'], [...commonUnifs, 'uChunkPos', 'uChunkQuat']);
    const mLoc = locs(modelProg, ['aPos', 'aNorm', 'aCol', 'aEm'], [...commonUnifs, 'uModelPos', 'uModelQuat', 'uModelScale']);

    function applyCameraUniforms(u, cam, invert) {
      if (mode === 'walk') {
        g.uniform3f(u.uEye, cam.eyeX, cam.eyeY, cam.eyeZ);
        g.uniform4f(u.uRot, cam.cosYaw, cam.sinYaw, cam.cosPitch, cam.sinPitch);
        g.uniform2f(u.uPlane, cam.planeX, cam.planeY);
        g.uniform1f(u.uMirrorZ, invert ? -1.0 : 1.0);
        g.uniform1f(u.uMirrorLevel, cam.mirrorLevel || 0);
        if (u.uUseFog) {
          g.uniform1f(u.uUseFog, 1.0);
          g.uniform1f(u.uFogStart, 48.0);
          g.uniform1f(u.uFogDensity, 0.0039);
        }
      } else {
        g.uniformMatrix4fv(u.uTrans, false, cam.trans);
        if (u.uEye) g.uniform3f(u.uEye, cam.eyeX, cam.eyeY, cam.eyeZ);
        if (u.uMirrorZ) g.uniform1f(u.uMirrorZ, 1.0);
        if (u.uMirrorLevel) g.uniform1f(u.uMirrorLevel, 0.0);
        if (u.uUseFog) g.uniform1f(u.uUseFog, 0.0);
      }
    }

    // Draw all dynamic instanced shards + falling intact building chunks + static baked rubble + particles + FX lines!
    // Returns draw call count for live perf HUD telemetry.
    function draw(frameData, cam, invert = false, skipUpload = false) {
      let drawCalls = 0;

      // 0. Real Intact Falling Building Chunks (1 static VBO + 1 draw call per falling building section!)
      const chunks = frameData.fallingChunks;
      if (chunks && chunks.length > 0) {
        // Garbage-collect GPU VBOs for chunks that already shattered or rebuilt
        if (chunkBuffers.size > chunks.length) {
          const liveIds = new Set(chunks.map(ch => ch.id));
          for (const [cid, rec] of chunkBuffers.entries()) {
            if (!liveIds.has(cid)) {
              g.deleteBuffer(rec.buf);
              chunkBuffers.delete(cid);
            }
          }
        }
        g.useProgram(chunkProg);
        applyCameraUniforms(cLoc.u, cam, invert);
        for (let i = 0; i < chunks.length; i++) {
          const ch = chunks[i];
          if (!ch.vertCount) continue;
          let cb = chunkBuffers.get(ch.id);
          if (!cb) {
            const buf = g.createBuffer();
            g.bindBuffer(g.ARRAY_BUFFER, buf);
            g.bufferData(g.ARRAY_BUFFER, ch.verts, g.STATIC_DRAW);
            cb = { buf, vertCount: ch.vertCount };
            chunkBuffers.set(ch.id, cb);
          } else {
            g.bindBuffer(g.ARRAY_BUFFER, cb.buf);
          }
          g.uniform3f(cLoc.u.uChunkPos, ch.px, ch.py, ch.pz);
          g.uniform4f(cLoc.u.uChunkQuat, ch.qx, ch.qy, ch.qz, ch.qw);
          g.enableVertexAttribArray(cLoc.a.aPos);
          g.vertexAttribPointer(cLoc.a.aPos, 3, g.FLOAT, false, 36, 0);
          g.enableVertexAttribArray(cLoc.a.aCol);
          g.vertexAttribPointer(cLoc.a.aCol, 3, g.FLOAT, false, 36, 12);
          g.enableVertexAttribArray(cLoc.a.aUV);
          g.vertexAttribPointer(cLoc.a.aUV, 2, g.FLOAT, false, 36, 24);
          g.enableVertexAttribArray(cLoc.a.aId);
          g.vertexAttribPointer(cLoc.a.aId, 1, g.FLOAT, false, 36, 32);
          g.drawArrays(g.TRIANGLES, 0, cb.vertCount);
          drawCalls++;
        }
        g.disableVertexAttribArray(cLoc.a.aPos);
        g.disableVertexAttribArray(cLoc.a.aCol);
        g.disableVertexAttribArray(cLoc.a.aUV);
        g.disableVertexAttribArray(cLoc.a.aId);
      } else if (chunkBuffers.size > 0) {
        for (const rec of chunkBuffers.values()) g.deleteBuffer(rec.buf);
        chunkBuffers.clear();
      }

      // 0B. Custom Sculta-Sculpted 3D Anime Models (Malevolent Shrine, Fuga Flame Arrow — 1 static VBO + 1 draw call each!)
      const cModels = frameData.customModels;
      if (cModels && cModels.length > 0 && global.CampusModels) {
        g.useProgram(modelProg);
        applyCameraUniforms(mLoc.u, cam, invert);
        for (let i = 0; i < cModels.length; i++) {
          const cm = cModels[i];
          let mb = modelBuffers.get(cm.name);
          if (!mb) {
            const mesh = global.CampusModels.getMesh(cm.name);
            if (!mesh || !mesh.vertCount) continue;
            const buf = g.createBuffer();
            g.bindBuffer(g.ARRAY_BUFFER, buf);
            g.bufferData(g.ARRAY_BUFFER, mesh.verts, g.STATIC_DRAW);
            mb = { buf, vertCount: mesh.vertCount };
            modelBuffers.set(cm.name, mb);
          } else {
            g.bindBuffer(g.ARRAY_BUFFER, mb.buf);
          }
          g.uniform3f(mLoc.u.uModelPos, cm.x, cm.y, cm.z);
          g.uniform4f(mLoc.u.uModelQuat, cm.qx, cm.qy, cm.qz, cm.qw);
          g.uniform1f(mLoc.u.uModelScale, cm.scale || 1.0);
          g.enableVertexAttribArray(mLoc.a.aPos);
          g.vertexAttribPointer(mLoc.a.aPos, 3, g.FLOAT, false, 40, 0);
          g.enableVertexAttribArray(mLoc.a.aNorm);
          g.vertexAttribPointer(mLoc.a.aNorm, 3, g.FLOAT, false, 40, 12);
          g.enableVertexAttribArray(mLoc.a.aCol);
          g.vertexAttribPointer(mLoc.a.aCol, 3, g.FLOAT, false, 40, 24);
          g.enableVertexAttribArray(mLoc.a.aEm);
          g.vertexAttribPointer(mLoc.a.aEm, 1, g.FLOAT, false, 40, 36);
          g.drawArrays(g.TRIANGLES, 0, mb.vertCount);
          drawCalls++;
        }
        g.disableVertexAttribArray(mLoc.a.aPos);
        g.disableVertexAttribArray(mLoc.a.aNorm);
        g.disableVertexAttribArray(mLoc.a.aCol);
        g.disableVertexAttribArray(mLoc.a.aEm);
      }

      // 1. Static Baked Rubble (0 per-frame CPU transform, 1 single draw call!)
      if (frameData.bakedVertCount > 0) {
        if (bakedVersion !== frameData.bakedVersion) {
          g.bindBuffer(g.ARRAY_BUFFER, bakedBuf);
          g.bufferData(g.ARRAY_BUFFER, frameData.bakedVerts.subarray(0, frameData.bakedVertCount * 10), g.DYNAMIC_DRAW);
          bakedUploadedVerts = frameData.bakedVertCount;
          bakedVersion = frameData.bakedVersion;
        }
        if (bakedUploadedVerts > 0) {
          g.useProgram(bakedProg);
          applyCameraUniforms(bLoc.u, cam, invert);
          g.bindBuffer(g.ARRAY_BUFFER, bakedBuf);
          g.enableVertexAttribArray(bLoc.a.aPos);
          g.vertexAttribPointer(bLoc.a.aPos, 3, g.FLOAT, false, 40, 0);
          g.enableVertexAttribArray(bLoc.a.aNorm);
          g.vertexAttribPointer(bLoc.a.aNorm, 3, g.FLOAT, false, 40, 12);
          g.enableVertexAttribArray(bLoc.a.aFaceType);
          g.vertexAttribPointer(bLoc.a.aFaceType, 1, g.FLOAT, false, 40, 24);
          g.enableVertexAttribArray(bLoc.a.aColor);
          g.vertexAttribPointer(bLoc.a.aColor, 3, g.FLOAT, false, 40, 28);
          g.drawArrays(g.TRIANGLES, 0, bakedUploadedVerts);
          g.disableVertexAttribArray(bLoc.a.aPos);
          g.disableVertexAttribArray(bLoc.a.aNorm);
          g.disableVertexAttribArray(bLoc.a.aFaceType);
          g.disableVertexAttribArray(bLoc.a.aColor);
          drawCalls++;
        }
      } else {
        bakedUploadedVerts = 0;
        bakedVersion = frameData.bakedVersion;
      }

      // 2. GPU Hardware Instanced Dynamic Shards & Exposed Fracture Rims
      if (hasInstancing && frameData.totalInstances > 0) {
        g.useProgram(shardProg);
        applyCameraUniforms(sLoc.u, cam, invert);

        g.bindBuffer(g.ARRAY_BUFFER, protoBuf);
        g.enableVertexAttribArray(sLoc.a.aPos);
        g.vertexAttribPointer(sLoc.a.aPos, 3, g.FLOAT, false, 28, 0);
        g.enableVertexAttribArray(sLoc.a.aNorm);
        g.vertexAttribPointer(sLoc.a.aNorm, 3, g.FLOAT, false, 28, 12);
        g.enableVertexAttribArray(sLoc.a.aFaceType);
        g.vertexAttribPointer(sLoc.a.aFaceType, 1, g.FLOAT, false, 28, 24);

        g.bindBuffer(g.ARRAY_BUFFER, instBuf);
        if (!skipUpload) {
          g.bufferData(g.ARRAY_BUFFER, frameData.instanceData.subarray(0, frameData.totalInstances * 16), g.STREAM_DRAW);
        }

        const iLocs = [sLoc.a.iPosSx, sLoc.a.iQuat, sLoc.a.iSySzFlag, sLoc.a.iColEm];
        for (let k = 0; k < 4; k++) {
          g.enableVertexAttribArray(iLocs[k]);
          setDivisor(iLocs[k], 1);
        }

        const groups = frameData.instanceGroups;
        for (let i = 0; i < groups.length; i++) {
          const grp = groups[i];
          if (grp.count <= 0) continue;
          const pm = shapesBundle.meta[grp.protoId];
          const byteOffset = grp.startInstance * 64;
          g.vertexAttribPointer(sLoc.a.iPosSx, 4, g.FLOAT, false, 64, byteOffset);
          g.vertexAttribPointer(sLoc.a.iQuat, 4, g.FLOAT, false, 64, byteOffset + 16);
          g.vertexAttribPointer(sLoc.a.iSySzFlag, 4, g.FLOAT, false, 64, byteOffset + 32);
          g.vertexAttribPointer(sLoc.a.iColEm, 4, g.FLOAT, false, 64, byteOffset + 48);
          drawInstanced(g.TRIANGLES, pm.offset, pm.count, grp.count);
          drawCalls++;
        }

        for (let k = 0; k < 4; k++) {
          setDivisor(iLocs[k], 0);
          g.disableVertexAttribArray(iLocs[k]);
        }
        g.disableVertexAttribArray(sLoc.a.aPos);
        g.disableVertexAttribArray(sLoc.a.aNorm);
        g.disableVertexAttribArray(sLoc.a.aFaceType);
      }

      // 3. Soft Volumetric Smoke (Alpha Pass) + Blazing Anime Energy / Fire / Glints (Additive Neon Bloom Pass!)
      if (!invert && hasInstancing && frameData.particleCount > 0) {
        g.useProgram(partProg);
        applyCameraUniforms(pLoc.u, cam, false);
        g.uniform3f(pLoc.u.uCamRight, cam.rightX, cam.rightY, cam.rightZ);
        g.uniform3f(pLoc.u.uCamUp, cam.upX, cam.upY, cam.upZ);

        g.enable(g.BLEND);
        g.depthMask(false);

        g.bindBuffer(g.ARRAY_BUFFER, quadBuf);
        g.enableVertexAttribArray(pLoc.a.aCorner);
        g.vertexAttribPointer(pLoc.a.aCorner, 2, g.FLOAT, false, 8, 0);

        g.bindBuffer(g.ARRAY_BUFFER, partInstBuf);
        g.bufferData(g.ARRAY_BUFFER, frameData.particleData.subarray(0, frameData.particleCount * 12), g.STREAM_DRAW);
        g.enableVertexAttribArray(pLoc.a.iPosSize);
        g.vertexAttribPointer(pLoc.a.iPosSize, 4, g.FLOAT, false, 48, 0);
        setDivisor(pLoc.a.iPosSize, 1);
        g.enableVertexAttribArray(pLoc.a.iColAlpha);
        g.vertexAttribPointer(pLoc.a.iColAlpha, 4, g.FLOAT, false, 48, 16);
        setDivisor(pLoc.a.iColAlpha, 1);
        g.enableVertexAttribArray(pLoc.a.iMeta);
        g.vertexAttribPointer(pLoc.a.iMeta, 4, g.FLOAT, false, 48, 32);
        setDivisor(pLoc.a.iMeta, 1);

        // Pass 3A: Volumetric sunlit dust / smoke (normal alpha blend)
        g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA);
        g.uniform1f(pLoc.u.uPass, 0.0);
        drawInstanced(g.TRIANGLES, 0, 6, frameData.particleCount);
        drawCalls++;

        // Pass 3B: Luminous anime energy / Hollow Purple / Fire / Sparks / Slash Stars (true ADDITIVE bloom!)
        g.blendFunc(g.SRC_ALPHA, g.ONE);
        g.uniform1f(pLoc.u.uPass, 1.0);
        drawInstanced(g.TRIANGLES, 0, 6, frameData.particleCount);
        drawCalls++;

        setDivisor(pLoc.a.iPosSize, 0);
        setDivisor(pLoc.a.iColAlpha, 0);
        setDivisor(pLoc.a.iMeta, 0);
        g.disableVertexAttribArray(pLoc.a.aCorner);
        g.disableVertexAttribArray(pLoc.a.iPosSize);
        g.disableVertexAttribArray(pLoc.a.iColAlpha);
        g.disableVertexAttribArray(pLoc.a.iMeta);
        g.depthMask(true);
        g.disable(g.BLEND);
      }

      // 4. 3D FX Ribbons & Energy Geometry (Pass 4A: Alpha Dark Cores/Planes + Pass 4B: Additive Neon Lightning/Beams/Slashes!)
      const hasAlphaFx = frameData.fxVertCount > 0;
      const hasAddFx = frameData.fxAddVertCount > 0;
      if (!invert && (hasAlphaFx || hasAddFx)) {
        g.useProgram(fxProg);
        applyCameraUniforms(fLoc.u, cam, false);
        g.enable(g.BLEND);
        g.depthMask(false);

        if (hasAlphaFx) {
          g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA);
          g.bindBuffer(g.ARRAY_BUFFER, fxBuf);
          g.bufferData(g.ARRAY_BUFFER, frameData.fxVerts.subarray(0, frameData.fxVertCount * 7), g.STREAM_DRAW);
          g.enableVertexAttribArray(fLoc.a.aPos);
          g.vertexAttribPointer(fLoc.a.aPos, 3, g.FLOAT, false, 28, 0);
          g.enableVertexAttribArray(fLoc.a.aCol);
          g.vertexAttribPointer(fLoc.a.aCol, 4, g.FLOAT, false, 28, 12);
          g.drawArrays(g.TRIANGLES, 0, frameData.fxVertCount);
          drawCalls++;
        }

        if (hasAddFx) {
          g.blendFunc(g.SRC_ALPHA, g.ONE);
          g.bindBuffer(g.ARRAY_BUFFER, fxAddBuf);
          g.bufferData(g.ARRAY_BUFFER, frameData.fxAddVerts.subarray(0, frameData.fxAddVertCount * 7), g.STREAM_DRAW);
          g.enableVertexAttribArray(fLoc.a.aPos);
          g.vertexAttribPointer(fLoc.a.aPos, 3, g.FLOAT, false, 28, 0);
          g.enableVertexAttribArray(fLoc.a.aCol);
          g.vertexAttribPointer(fLoc.a.aCol, 4, g.FLOAT, false, 28, 12);
          g.drawArrays(g.TRIANGLES, 0, frameData.fxAddVertCount);
          drawCalls++;
        }

        g.disableVertexAttribArray(fLoc.a.aPos);
        g.disableVertexAttribArray(fLoc.a.aCol);
        g.depthMask(true);
        g.disable(g.BLEND);
      }

      return drawCalls;
    }

    function dispose() {
      g.deleteProgram(shardProg);
      g.deleteProgram(bakedProg);
      g.deleteProgram(partProg);
      g.deleteProgram(fxProg);
      g.deleteProgram(chunkProg);
      g.deleteProgram(modelProg);
      for (const rec of chunkBuffers.values()) g.deleteBuffer(rec.buf);
      chunkBuffers.clear();
      for (const rec of modelBuffers.values()) g.deleteBuffer(rec.buf);
      modelBuffers.clear();
      g.deleteBuffer(protoBuf);
      g.deleteBuffer(instBuf);
      g.deleteBuffer(bakedBuf);
      g.deleteBuffer(quadBuf);
      g.deleteBuffer(partInstBuf);
      g.deleteBuffer(fxBuf);
      g.deleteBuffer(fxAddBuf);
    }

    return { draw, dispose, hasInstancing };
  }

  global.InstancedRenderer = { createRenderer };
})(typeof window !== 'undefined' ? window : globalThis);
