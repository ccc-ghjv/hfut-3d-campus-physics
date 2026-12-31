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
uniform vec3 uKeyTint;
uniform vec3 uFillTint;
uniform vec3 uFogCol;
uniform vec4 uDynLightPos;
uniform vec4 uDynLightCol;

float hash31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i);
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
}

void main() {
  if (uMirrorZ < 0.0 && vWorldPos.z < uMirrorLevel - 0.05) discard;
  vec3 N = normalize(vNormal);
  vec3 L = normalize(vec3(-0.53, 0.81, 1.0));
  vec3 V = normalize(uEye - vWorldPos);
  vec3 H = normalize(L + V);
  float ndl = dot(N, L);
  float sunAmt = clamp(ndl * 0.72 + 0.28, 0.0, 1.0);
  float hemi = 0.5 + 0.5 * N.z;
  vec3 lightCol = mix(uFillTint * (0.78 + 0.26 * hemi), uKeyTint * (1.06 + 0.18 * max(0.0, ndl)), sunAmt);
  float rim = pow(1.0 - max(0.0, abs(dot(N, V))), 2.6);
  float groundAO = 0.78 + 0.22 * smoothstep(0.0, 3.2, vWorldPos.z);

  // Live dynamic cursed-technique / explosion point light illumination
  vec3 dynAdd = vec3(0.0);
  if (uDynLightCol.a > 0.01) {
    vec3 toL = uDynLightPos.xyz - vWorldPos;
    float d = length(toL);
    float att = clamp(1.0 - d / max(1.0, uDynLightPos.w), 0.0, 1.0);
    att = att * att;
    float dndl = max(0.18, dot(N, toL / max(0.1, d)));
    dynAdd = uDynLightCol.rgb * (uDynLightCol.a * att * dndl * 1.15);
  }

  vec3 c = vColor;
  if (vFaceType > 4.5) {
    // Crisp 3D luminous energy orb (radiant incandescent core -> saturated electric body -> clean Fresnel rim, zero foggy bloom)
    float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
    float core = pow(ndv, 1.75);
    float orbRim = pow(1.0 - ndv, 2.2);
    vec3 brightCore = mix(vColor * 1.48, vec3(0.98, 0.88, 1.0), 0.78 * core);
    vec3 deepEdge = vColor * 0.56;
    c = mix(deepEdge, brightCore, smoothstep(0.06, 0.90, ndv)) + vColor * orbRim * (0.48 + vEmissive * 0.28);
  } else if (vFaceType > 3.5) {
    c = vColor * (1.35 + vEmissive * 0.85);
  } else if (vFaceType > 2.5) {
    vec3 R = reflect(-V, N);
    float fres = pow(1.0 - max(0.0, abs(dot(V, N))), 2.0);
    float spec = pow(max(0.0, dot(N, H)), 56.0);
    float glint = pow(max(0.0, dot(R, L)), 38.0);
    vec3 skyTint = mix(uFillTint * 0.52, uFogCol * 1.08, clamp(R.z * 0.72 + 0.45, 0.0, 1.0));
    c = mix(vColor * lightCol, skyTint, 0.46 + 0.46 * fres) + uKeyTint * (spec * 0.95 + glint * 0.75) + dynAdd * 0.9;
  } else if (vFaceType > 1.5) {
    float brush = vnoise3(vWorldPos * vec3(18.0, 18.0, 4.0)) - 0.5;
    float spec = pow(max(0.0, dot(N, H)), 32.0);
    vec3 steelCol = vec3(0.24, 0.22, 0.21) + vec3(0.07, 0.05, 0.04) * brush;
    c = steelCol * lightCol + vec3(0.76, 0.68, 0.58) * spec * 0.82 + dynAdd * 0.45;
  } else if (vFaceType > 0.5) {
    // Fast distance-attenuated fractured concrete & masonry grain (2 hashes vs 16 for 4x fragment throughput!)
    float camD = length(vWorldPos - uEye);
    float fineFade = clamp(1.0 - camD / 72.0, 0.0, 1.0);
    float n1 = hash31(floor(vWorldPos * 2.2)) - 0.5;
    float n2 = (hash31(floor(vWorldPos * 7.2)) - 0.5) * fineFade;
    vec3 core = mix(vColor * 0.80, vec3(0.68, 0.66, 0.62), 0.44);
    core += vec3(n1 * 0.13 + n2 * 0.08);
    float microRelief = clamp(1.0 + n1 * 0.16 + n2 * 0.12, 0.84, 1.16);
    c = core * (lightCol * groundAO * microRelief + dynAdd) + uFillTint * rim * 0.08;
  } else {
    float camD = length(vWorldPos - uEye);
    float fineFade = clamp(1.0 - camD / 70.0, 0.0, 1.0);
    float n1 = (hash31(floor(vWorldPos * 2.4)) - 0.5) * 0.07 * fineFade;
    float spec = pow(max(0.0, dot(N, H)), 24.0) * 0.07;
    c = (vColor + vec3(n1)) * (lightCol * groundAO + dynAdd) + uKeyTint * (rim * 0.065 + spec);
  }

  if (vEmissive > 0.02 && vFaceType <= 3.5) {
    c += vec3(1.0, 0.44, 0.14) * vEmissive;
  }

  if (uUseFog > 0.5) {
    float dist = length(vWorldPos - uEye);
    float fog = 1.0 - exp(-uFogDensity * max(0.0, dist - uFogStart));
    c = mix(c, uFogCol, clamp(fog, 0.0, 0.88));
  }
  float sLuma = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(sLuma), c, 1.05);
  c = c * (c * 0.22 + 0.92) / (c * 0.22 + 0.86);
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
    const isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' && g instanceof WebGL2RenderingContext;
    const ext = !isWebGL2 ? g.getExtension('ANGLE_instanced_arrays') : null;
    const vaoExt = !isWebGL2 ? g.getExtension('OES_vertex_array_object') : null;
    const hasInstancing = !!(ext || isWebGL2);

    function createVao() {
      if (isWebGL2) return g.createVertexArray();
      if (vaoExt) return vaoExt.createVertexArrayOES();
      return null;
    }
    function bindVao(v) {
      if (isWebGL2) g.bindVertexArray(v);
      else if (vaoExt) vaoExt.bindVertexArrayOES(v);
    }
    function deleteVao(v) {
      if (!v) return;
      if (isWebGL2) g.deleteVertexArray(v);
      else if (vaoExt) vaoExt.deleteVertexArrayOES(v);
    }
    function setDivisor(loc, div) {
      if (isWebGL2) g.vertexAttribDivisor(loc, div);
      else if (ext) ext.vertexAttribDivisorANGLE(loc, div);
    }
    function drawInstanced(prim, first, count, instCount) {
      if (isWebGL2) g.drawArraysInstanced(prim, first, count, instCount);
      else if (ext) ext.drawArraysInstancedANGLE(prim, first, count, instCount);
    }
    // Persistent capacity-tracked streaming VBO (eliminates per-frame GPU VRAM allocation stalls!)
    function makeStreamBuf(initialFloats) {
      const buf = g.createBuffer();
      const cap = Math.max(256, initialFloats | 0);
      g.bindBuffer(g.ARRAY_BUFFER, buf);
      g.bufferData(g.ARRAY_BUFFER, cap * 4, g.DYNAMIC_DRAW);
      return { buf, cap };
    }
    function uploadStream(rec, typedArr, floatCount) {
      g.bindBuffer(g.ARRAY_BUFFER, rec.buf);
      if (floatCount > rec.cap) {
        rec.cap = Math.max(floatCount, Math.ceil(rec.cap * 1.5));
        g.bufferData(g.ARRAY_BUFFER, rec.cap * 4, g.DYNAMIC_DRAW);
      }
      g.bufferSubData(g.ARRAY_BUFFER, 0, typedArr.subarray(0, floatCount));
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
    const derivExt = !isWebGL2 && g.getExtension('OES_standard_derivatives');
    const hasDeriv = isWebGL2 || !!derivExt;
    const partFS = `
precision highp float;
varying vec2 vUV;
varying vec4 vColAlpha;
varying float vKind;
uniform float uPass;
uniform vec3 uKeyTint;
uniform vec3 uFillTint;
void main() {
  bool isAdd = vKind >= 0.5;
  if (uPass < 0.5 && isAdd) discard;
  if (uPass >= 0.5 && !isAdd) discard;
  float r2 = dot(vUV, vUV);
  if (r2 > 1.0) discard;
  float r = sqrt(r2);
  float ang = atan(vUV.y, vUV.x);
  float alpha = 0.0;
  vec3 col = vColAlpha.rgb;
  if (vKind < 0.5) {
    // Multi-lobe volumetric rim-lit dust & pyroclastic smoke puff
    float lobe = 0.80 + 0.14 * sin(vUV.x * 5.6 + vUV.y * 3.9) * cos(vUV.y * 4.8 - vUV.x * 2.3) + 0.06 * sin(ang * 5.0);
    float edge = smoothstep(1.0, 0.10, r / lobe);
    float rim = smoothstep(0.42, 0.92, r / lobe) * edge;
    alpha = edge * edge * vColAlpha.a;
    float topLight = clamp(vUV.y * 0.56 + 0.48 - vUV.x * 0.20, 0.0, 1.0);
    col = col * mix(uFillTint * 0.72, uKeyTint * 1.12, topLight) + uKeyTint * (rim * 0.16 * topLight);
  } else if (vKind < 1.5) {
    // Turbulent incandescent flame core -> saturated crimson/amber ember gradient
    float turb = 0.88 + 0.12 * sin(ang * 6.0 + r * 8.0) * cos(vUV.x * 4.0 - vUV.y * 5.0);
    float core = smoothstep(1.0, 0.0, r / turb);
    float hotCore = pow(core, 2.6);
    float midHeat = pow(core, 1.35);
    vec3 ember = mix(col * 0.68, col * 1.25 + vec3(0.25, 0.08, 0.0), midHeat);
    col = mix(ember, vec3(1.0, 0.98, 0.84), hotCore);
    alpha = pow(core, 1.25) * vColAlpha.a;
  } else if (vKind < 2.5) {
    // Crisp directional streaked metallic rebar / ember spark
    float streakX = exp(-abs(vUV.x) * 6.5) * exp(-abs(vUV.y) * 2.4);
    float core = exp(-r2 * 14.0);
    float s = clamp(streakX * 0.72 + core * 1.10, 0.0, 1.0);
    if (s < 0.025) discard;
    col = mix(col, vec3(1.0, 0.99, 0.90), clamp(core * 0.88 + streakX * 0.25, 0.0, 1.0));
    alpha = s * vColAlpha.a;
  } else if (vKind < 3.5) {
    // Sharp 6-point crystalline glass & spatial-fracture glint
    float cx = exp(-abs(vUV.x) * 20.0) * pow(max(0.0, 1.0 - abs(vUV.y)), 1.4);
    float cy = exp(-abs(vUV.y) * 20.0) * pow(max(0.0, 1.0 - abs(vUV.x)), 1.4);
    float d1 = exp(-abs(vUV.x * 0.707 + vUV.y * 0.707) * 22.0) * pow(max(0.0, 1.0 - r), 1.5);
    float d2 = exp(-abs(vUV.x * 0.707 - vUV.y * 0.707) * 22.0) * pow(max(0.0, 1.0 - r), 1.5);
    float core = exp(-r2 * 20.0);
    float s = clamp(cx + cy + (d1 + d2) * 0.55 + core * 1.2, 0.0, 1.0);
    if (s < 0.025) discard;
    col = mix(col, vec3(1.0), clamp(core * 0.94 + (cx + cy) * 0.48, 0.0, 1.0));
    alpha = s * vColAlpha.a;
  } else {
    // Twin-resonance cursed-energy plasma orb with crisp concentric wave rings
    float core = exp(-r2 * 13.0);
    float halo = pow(smoothstep(1.0, 0.04, r), 2.3);
    float ring1 = smoothstep(0.90, 0.72, r) * smoothstep(0.56, 0.72, r) * 0.62;
    float ring2 = smoothstep(0.52, 0.40, r) * smoothstep(0.28, 0.40, r) * 0.42;
    float ripple = 0.92 + 0.08 * sin(ang * 4.0);
    col = mix(col, vec3(1.0, 0.96, 1.0), clamp(core * 0.90 + ring2 * 0.35, 0.0, 1.0));
    alpha = clamp((halo * 0.58 + (ring1 + ring2) * ripple + core * 0.88), 0.0, 1.0) * vColAlpha.a;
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
    const chunkFSBody = (derivExt ? '#extension GL_OES_standard_derivatives : enable\n' : '') + (hasDeriv ? '#define HAS_DERIV\n' : '') + `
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
uniform vec3 uKeyTint;
uniform vec3 uFillTint;
uniform vec3 uFogCol;
uniform vec4 uDynLightPos;
uniform vec4 uDynLightCol;
void main() {
  if (uMirrorZ < 0.0 && vWorldPos.z < uMirrorLevel - 0.05) discard;
  if (vUV.x < -0.001) discard;
  vec3 c = vColor;
  float surfType = floor((vId + 1.5) / 256.0);
  float isGlass = 0.0;
  if (vUV.x >= 0.0 && vUV.y > 0.005) {
    vec2 cell = abs(fract(vUV) - 0.5);
    float glass = (surfType > 1.5 && surfType < 2.5)
      ? step(cell.x, 0.44) * step(cell.y, 0.44)
      : step(cell.x, 0.30) * step(cell.y, 0.30);
    if (glass > 0.5) {
      isGlass = 1.0;
      float shade = 0.72 + 0.28 * fract(vUV.y);
      c = mix(vec3(0.22, 0.36, 0.45), vec3(0.56, 0.74, 0.84), shade);
    }
  }
  // Dynamic real-time surface normal lighting so tilting skyscrapers catch sunlight & cast dramatic underside shadow!
  vec3 L = normalize(vec3(-0.53, 0.81, 1.0));
  vec3 V = normalize(uEye - vWorldPos);
  vec3 N = vec3(0.0, 0.0, 1.0);
  #ifdef HAS_DERIV
  vec3 crN = cross(dFdx(vWorldPos), dFdy(vWorldPos));
  float nLen = dot(crN, crN);
  if (nLen > 1e-8) N = crN * inversesqrt(nLen);
  if (dot(N, V) < 0.0) N = -N;
  #endif
  float ndl = dot(N, L);
  float sunAmt = clamp(ndl * 0.72 + 0.30, 0.0, 1.0);
  vec3 lightCol = mix(uFillTint * 0.84, uKeyTint * (1.06 + 0.16 * max(0.0, ndl)), sunAmt);
  vec3 dynAdd = vec3(0.0);
  if (uDynLightCol.a > 0.01) {
    vec3 toL = uDynLightPos.xyz - vWorldPos;
    float d = length(toL);
    float att = clamp(1.0 - d / max(1.0, uDynLightPos.w), 0.0, 1.0);
    att *= att;
    dynAdd = uDynLightCol.rgb * (uDynLightCol.a * att * max(0.22, dot(N, toL / max(0.1, d))) * 1.15);
  }
  c = c * (lightCol + dynAdd);
  if (isGlass > 0.5) {
    float spec = pow(max(0.0, dot(reflect(-L, N), V)), 24.0) * 0.55;
    c += uKeyTint * spec;
  }
  if (uUseFog > 0.5) {
    float dist = length(vWorldPos - uEye);
    float fog = 1.0 - exp(-uFogDensity * max(0.0, dist - uFogStart));
    c = mix(c, uFogCol, clamp(fog, 0.0, 0.88));
  }
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
    const chunkProg = isWebGL2
      ? linkProgram(
          g,
          '#version 300 es\n' + chunkVS.replace(/\battribute\b/g, 'in').replace(/\bvarying\b/g, 'out'),
          '#version 300 es\nprecision highp float;\n#define gl_FragColor _chunkFrag\nout vec4 _chunkFrag;\n' +
            chunkFSBody.replace(/precision\s+highp\s+float;/g, '').replace(/\bvarying\b/g, 'in')
        )
      : linkProgram(g, chunkVS, chunkFSBody);
    const chunkBuffers = new Map(); // chunkId -> { buf, vao, vertCount }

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
uniform vec3 uKeyTint;
uniform vec3 uFillTint;
uniform vec3 uFogCol;
uniform vec4 uDynLightPos;
uniform vec4 uDynLightCol;
void main() {
  if (uMirrorZ < 0.0 && vWorldPos.z < uMirrorLevel - 0.05) discard;
  vec3 N = normalize(vNormal);
  vec3 L = normalize(vec3(-0.53, 0.81, 1.0));
  vec3 V = normalize(uEye - vWorldPos);
  float ndl = dot(N, L);
  float hemi = 0.5 + 0.5 * N.z;
  float diffuse = clamp(ndl * 0.56 + 0.56, 0.34, 1.20);
  vec3 ambient = mix(uFillTint * 0.82, uKeyTint * 1.08, hemi);
  float rim = pow(1.0 - max(0.0, abs(dot(N, V))), 2.6) * 0.32;
  float spec = pow(max(0.0, dot(reflect(-L, N), V)), 22.0) * 0.28;
  vec3 dynAdd = vec3(0.0);
  if (uDynLightCol.a > 0.01) {
    vec3 toL = uDynLightPos.xyz - vWorldPos;
    float d = length(toL);
    float att = clamp(1.0 - d / max(1.0, uDynLightPos.w), 0.0, 1.0);
    dynAdd = uDynLightCol.rgb * (uDynLightCol.a * att * att * 0.85);
  }
  vec3 lit = vColor * (diffuse * ambient + dynAdd) + uKeyTint * spec + (vColor + vec3(0.32, 0.08, 0.10)) * rim;
  vec3 emCol = vColor * (1.32 + vEmissive * 0.60);
  vec3 c = mix(lit, emCol, clamp(vEmissive, 0.0, 1.0));
  if (uUseFog > 0.5) {
    float dist = length(vWorldPos - uEye);
    float fog = 1.0 - exp(-uFogDensity * max(0.0, dist - uFogStart));
    c = mix(c, uFogCol, clamp(fog * 0.72, 0.0, 0.78));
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

    // Pre-allocated capacity-tracked streaming VBOs (zero per-frame VRAM reallocation!)
    const instBufRec = makeStreamBuf(2048 * 16);
    const bakedBufRec = makeStreamBuf(65536 * 10);
    let bakedUploadedVerts = 0;
    let bakedVersion = -1;

    // Quad corner buffer for soft particles
    const quadBuf = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER, quadBuf);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([
      -1, -1, 1, -1, 1, 1,
      1, 1, -1, 1, -1, -1
    ]), g.STATIC_DRAW);
    const partInstBufRec = makeStreamBuf(2400 * 12);

    // FX triangles/lines streaming buffers
    const fxBufRec = makeStreamBuf(8192 * 7);
    const fxAddBufRec = makeStreamBuf(16384 * 7);

    // Cache attribute & uniform locations
    function locs(prog, attrs, unifs) {
      const a = {}, u = {};
      for (const n of attrs) a[n] = g.getAttribLocation(prog, n);
      for (const n of unifs) u[n] = g.getUniformLocation(prog, n);
      return { a, u };
    }

    const commonUnifs = mode === 'walk'
      ? ['uEye', 'uRot', 'uPlane', 'uMirrorZ', 'uMirrorLevel', 'uFogStart', 'uFogDensity', 'uUseFog', 'uKeyTint', 'uFillTint', 'uFogCol', 'uDynLightPos', 'uDynLightCol']
      : ['uTrans', 'uEye', 'uMirrorZ', 'uMirrorLevel', 'uFogStart', 'uFogDensity', 'uUseFog', 'uKeyTint', 'uFillTint', 'uFogCol', 'uDynLightPos', 'uDynLightCol'];

    const sLoc = locs(shardProg, ['aPos', 'aNorm', 'aFaceType', 'iPosSx', 'iQuat', 'iSySzFlag', 'iColEm'], commonUnifs);
    const bLoc = locs(bakedProg, ['aPos', 'aNorm', 'aFaceType', 'aColor'], commonUnifs);
    const pLoc = locs(partProg, ['aCorner', 'iPosSize', 'iColAlpha', 'iMeta'], [...commonUnifs, 'uCamRight', 'uCamUp', 'uPass']);
    const fLoc = locs(fxProg, ['aPos', 'aCol'], commonUnifs);
    const cLoc = locs(chunkProg, ['aPos', 'aCol', 'aUV', 'aId'], [...commonUnifs, 'uChunkPos', 'uChunkQuat']);
    const mLoc = locs(modelProg, ['aPos', 'aNorm', 'aCol', 'aEm'], [...commonUnifs, 'uModelPos', 'uModelQuat', 'uModelScale']);

    // Pre-baked VAOs eliminate repeated vertexAttribPointer/enable/divisor overhead each frame
    const bakedVao = createVao();
    if (bakedVao) {
      bindVao(bakedVao);
      g.bindBuffer(g.ARRAY_BUFFER, bakedBufRec.buf);
      g.enableVertexAttribArray(bLoc.a.aPos);
      g.vertexAttribPointer(bLoc.a.aPos, 3, g.FLOAT, false, 40, 0);
      g.enableVertexAttribArray(bLoc.a.aNorm);
      g.vertexAttribPointer(bLoc.a.aNorm, 3, g.FLOAT, false, 40, 12);
      g.enableVertexAttribArray(bLoc.a.aFaceType);
      g.vertexAttribPointer(bLoc.a.aFaceType, 1, g.FLOAT, false, 40, 24);
      g.enableVertexAttribArray(bLoc.a.aColor);
      g.vertexAttribPointer(bLoc.a.aColor, 3, g.FLOAT, false, 40, 28);
      bindVao(null);
    }

    const shardVao = hasInstancing ? createVao() : null;
    if (shardVao) {
      bindVao(shardVao);
      g.bindBuffer(g.ARRAY_BUFFER, protoBuf);
      g.enableVertexAttribArray(sLoc.a.aPos);
      g.vertexAttribPointer(sLoc.a.aPos, 3, g.FLOAT, false, 28, 0);
      g.enableVertexAttribArray(sLoc.a.aNorm);
      g.vertexAttribPointer(sLoc.a.aNorm, 3, g.FLOAT, false, 28, 12);
      g.enableVertexAttribArray(sLoc.a.aFaceType);
      g.vertexAttribPointer(sLoc.a.aFaceType, 1, g.FLOAT, false, 28, 24);
      g.bindBuffer(g.ARRAY_BUFFER, instBufRec.buf);
      g.enableVertexAttribArray(sLoc.a.iPosSx); setDivisor(sLoc.a.iPosSx, 1);
      g.enableVertexAttribArray(sLoc.a.iQuat); setDivisor(sLoc.a.iQuat, 1);
      g.enableVertexAttribArray(sLoc.a.iSySzFlag); setDivisor(sLoc.a.iSySzFlag, 1);
      g.enableVertexAttribArray(sLoc.a.iColEm); setDivisor(sLoc.a.iColEm, 1);
      bindVao(null);
    }

    const partVao = hasInstancing ? createVao() : null;
    if (partVao) {
      bindVao(partVao);
      g.bindBuffer(g.ARRAY_BUFFER, quadBuf);
      g.enableVertexAttribArray(pLoc.a.aCorner);
      g.vertexAttribPointer(pLoc.a.aCorner, 2, g.FLOAT, false, 8, 0);
      g.bindBuffer(g.ARRAY_BUFFER, partInstBufRec.buf);
      g.enableVertexAttribArray(pLoc.a.iPosSize); setDivisor(pLoc.a.iPosSize, 1);
      g.enableVertexAttribArray(pLoc.a.iColAlpha); setDivisor(pLoc.a.iColAlpha, 1);
      g.enableVertexAttribArray(pLoc.a.iMeta); setDivisor(pLoc.a.iMeta, 1);
      bindVao(null);
    }

    const fxAlphaVao = createVao();
    if (fxAlphaVao) {
      bindVao(fxAlphaVao);
      g.bindBuffer(g.ARRAY_BUFFER, fxBufRec.buf);
      g.enableVertexAttribArray(fLoc.a.aPos);
      g.vertexAttribPointer(fLoc.a.aPos, 3, g.FLOAT, false, 28, 0);
      g.enableVertexAttribArray(fLoc.a.aCol);
      g.vertexAttribPointer(fLoc.a.aCol, 4, g.FLOAT, false, 28, 12);
      bindVao(null);
    }
    const fxAddVao = createVao();
    if (fxAddVao) {
      bindVao(fxAddVao);
      g.bindBuffer(g.ARRAY_BUFFER, fxAddBufRec.buf);
      g.enableVertexAttribArray(fLoc.a.aPos);
      g.vertexAttribPointer(fLoc.a.aPos, 3, g.FLOAT, false, 28, 0);
      g.enableVertexAttribArray(fLoc.a.aCol);
      g.vertexAttribPointer(fLoc.a.aCol, 4, g.FLOAT, false, 28, 12);
      bindVao(null);
    }

    let _curFrameData = null;
    function applyCameraUniforms(u, cam, invert) {
      const lm = (global.CAMPUS_LIGHTING && global.CAMPUS_LIGHTING.current) || {
        keyTint: [1.08, 1.03, 0.94],
        fillTint: [0.56, 0.67, 0.80],
        fogCol: [0.855, 0.908, 0.935]
      };
      if (u.uKeyTint) g.uniform3f(u.uKeyTint, lm.keyTint[0], lm.keyTint[1], lm.keyTint[2]);
      if (u.uFillTint) g.uniform3f(u.uFillTint, lm.fillTint[0], lm.fillTint[1], lm.fillTint[2]);
      if (u.uFogCol) g.uniform3f(u.uFogCol, lm.fogCol[0], lm.fogCol[1], lm.fogCol[2]);
      const dl = _curFrameData && _curFrameData.dynLight;
      if (u.uDynLightPos) {
        if (dl && dl.intensity > 0.01) g.uniform4f(u.uDynLightPos, dl.x, dl.y, dl.z, dl.radius);
        else g.uniform4f(u.uDynLightPos, 0, 0, 0, 1);
      }
      if (u.uDynLightCol) {
        if (dl && dl.intensity > 0.01) g.uniform4f(u.uDynLightCol, dl.r, dl.g, dl.b, dl.intensity);
        else g.uniform4f(u.uDynLightCol, 0, 0, 0, 0);
      }
      if (mode === 'walk') {
        g.uniform3f(u.uEye, cam.eyeX, cam.eyeY, cam.eyeZ);
        g.uniform4f(u.uRot, cam.cosYaw, cam.sinYaw, cam.cosPitch, cam.sinPitch);
        g.uniform2f(u.uPlane, cam.planeX, cam.planeY);
        g.uniform1f(u.uMirrorZ, invert ? -1.0 : 1.0);
        g.uniform1f(u.uMirrorLevel, cam.mirrorLevel || 0);
        if (u.uUseFog) {
          g.uniform1f(u.uUseFog, 1.0);
          g.uniform1f(u.uFogStart, 48.0);
          g.uniform1f(u.uFogDensity, 0.0038);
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
    // Hoists ALL bufferData/bufferSubData uploads into a single pre-pass before any draw calls to prevent
    // ANGLE/Vulkan outsideRenderPass queueSerial exhaustion.
    function draw(frameData, cam, invert = false, skipUpload = false) {
      _curFrameData = frameData;
      let drawCalls = 0;

      const chunks = frameData.fallingChunks;
      const cModels = frameData.customModels;
      const hasAlphaFx = !invert && frameData.fxVertCount > 0;
      const hasAddFx = !invert && frameData.fxAddVertCount > 0;

      // ================= PRE-PASS: BATCH ALL GPU BUFFER UPLOADS BEFORE ANY DRAW CALL =================
      bindVao(null);

      // Clean up expired falling chunks & upload any newly created falling chunk VBOs
      if (chunks && chunks.length > 0) {
        if (chunkBuffers.size > chunks.length) {
          const liveIds = new Set();
          for (let i = 0; i < chunks.length; i++) liveIds.add(chunks[i].id);
          for (const [cid, rec] of chunkBuffers.entries()) {
            if (!liveIds.has(cid)) {
              deleteVao(rec.vao);
              g.deleteBuffer(rec.buf);
              chunkBuffers.delete(cid);
            }
          }
        }
        for (let i = 0; i < chunks.length; i++) {
          const ch = chunks[i];
          if (!ch.vertCount || chunkBuffers.has(ch.id)) continue;
          const buf = g.createBuffer();
          const vao = createVao();
          if (vao) bindVao(vao);
          g.bindBuffer(g.ARRAY_BUFFER, buf);
          g.bufferData(g.ARRAY_BUFFER, ch.verts, g.STATIC_DRAW);
          if (vao) {
            g.enableVertexAttribArray(cLoc.a.aPos);
            g.vertexAttribPointer(cLoc.a.aPos, 3, g.FLOAT, false, 36, 0);
            g.enableVertexAttribArray(cLoc.a.aCol);
            g.vertexAttribPointer(cLoc.a.aCol, 3, g.FLOAT, false, 36, 12);
            g.enableVertexAttribArray(cLoc.a.aUV);
            g.vertexAttribPointer(cLoc.a.aUV, 2, g.FLOAT, false, 36, 24);
            g.enableVertexAttribArray(cLoc.a.aId);
            g.vertexAttribPointer(cLoc.a.aId, 1, g.FLOAT, false, 36, 32);
            bindVao(null);
          }
          chunkBuffers.set(ch.id, { buf, vao, vertCount: ch.vertCount });
        }
      } else if (chunkBuffers.size > 0) {
        for (const rec of chunkBuffers.values()) { deleteVao(rec.vao); g.deleteBuffer(rec.buf); }
        chunkBuffers.clear();
      }

      // Lazy upload of custom sculpted 3D anime models
      if (cModels && cModels.length > 0 && global.CampusModels) {
        for (let i = 0; i < cModels.length; i++) {
          const cm = cModels[i];
          if (modelBuffers.has(cm.name)) continue;
          const mesh = global.CampusModels.getMesh(cm.name);
          if (!mesh || !mesh.vertCount) continue;
          const buf = g.createBuffer();
          const vao = createVao();
          if (vao) bindVao(vao);
          g.bindBuffer(g.ARRAY_BUFFER, buf);
          g.bufferData(g.ARRAY_BUFFER, mesh.verts, g.STATIC_DRAW);
          if (vao) {
            g.enableVertexAttribArray(mLoc.a.aPos);
            g.vertexAttribPointer(mLoc.a.aPos, 3, g.FLOAT, false, 40, 0);
            g.enableVertexAttribArray(mLoc.a.aNorm);
            g.vertexAttribPointer(mLoc.a.aNorm, 3, g.FLOAT, false, 40, 12);
            g.enableVertexAttribArray(mLoc.a.aCol);
            g.vertexAttribPointer(mLoc.a.aCol, 3, g.FLOAT, false, 40, 24);
            g.enableVertexAttribArray(mLoc.a.aEm);
            g.vertexAttribPointer(mLoc.a.aEm, 1, g.FLOAT, false, 40, 36);
            bindVao(null);
          }
          modelBuffers.set(cm.name, { buf, vao, vertCount: mesh.vertCount });
        }
      }

      // Upload static baked rubble only when version changes
      if (frameData.bakedVertCount > 0) {
        if (bakedVersion !== frameData.bakedVersion) {
          uploadStream(bakedBufRec, frameData.bakedVerts, frameData.bakedVertCount * 10);
          bakedUploadedVerts = frameData.bakedVertCount;
          bakedVersion = frameData.bakedVersion;
        }
      } else {
        bakedUploadedVerts = 0;
        bakedVersion = frameData.bakedVersion;
      }

      // Upload dynamic shard instances, particles, and 3D FX buffers in one contiguous outside-render-pass batch
      if (hasInstancing && frameData.totalInstances > 0 && !skipUpload) {
        uploadStream(instBufRec, frameData.instanceData, frameData.totalInstances * 16);
      }
      if (!invert && hasInstancing && frameData.particleCount > 0) {
        uploadStream(partInstBufRec, frameData.particleData, frameData.particleCount * 12);
      }
      if (hasAlphaFx) {
        uploadStream(fxBufRec, frameData.fxVerts, frameData.fxVertCount * 7);
      }
      if (hasAddFx) {
        uploadStream(fxAddBufRec, frameData.fxAddVerts, frameData.fxAddVertCount * 7);
      }

      // ================= RENDER PASS: PURE DRAW CALLS (ZERO MID-PASS UPLOADS) =================

      // 0. Real Intact Falling Building Chunks
      if (chunks && chunks.length > 0) {
        g.useProgram(chunkProg);
        applyCameraUniforms(cLoc.u, cam, invert);
        for (let i = 0; i < chunks.length; i++) {
          const ch = chunks[i];
          const cb = chunkBuffers.get(ch.id);
          if (!cb || !cb.vertCount) continue;
          g.uniform3f(cLoc.u.uChunkPos, ch.px, ch.py, ch.pz);
          g.uniform4f(cLoc.u.uChunkQuat, ch.qx, ch.qy, ch.qz, ch.qw);
          if (cb.vao) {
            bindVao(cb.vao);
            g.drawArrays(g.TRIANGLES, 0, cb.vertCount);
          } else {
            g.bindBuffer(g.ARRAY_BUFFER, cb.buf);
            g.enableVertexAttribArray(cLoc.a.aPos);
            g.vertexAttribPointer(cLoc.a.aPos, 3, g.FLOAT, false, 36, 0);
            g.enableVertexAttribArray(cLoc.a.aCol);
            g.vertexAttribPointer(cLoc.a.aCol, 3, g.FLOAT, false, 36, 12);
            g.enableVertexAttribArray(cLoc.a.aUV);
            g.vertexAttribPointer(cLoc.a.aUV, 2, g.FLOAT, false, 36, 24);
            g.enableVertexAttribArray(cLoc.a.aId);
            g.vertexAttribPointer(cLoc.a.aId, 1, g.FLOAT, false, 36, 32);
            g.drawArrays(g.TRIANGLES, 0, cb.vertCount);
          }
          drawCalls++;
        }
        if (isWebGL2 || vaoExt) {
          bindVao(null);
        } else {
          g.disableVertexAttribArray(cLoc.a.aPos);
          g.disableVertexAttribArray(cLoc.a.aCol);
          g.disableVertexAttribArray(cLoc.a.aUV);
          g.disableVertexAttribArray(cLoc.a.aId);
        }
      }

      // 0B. Custom Sculpted 3D Anime Models (Malevolent Shrine, Fuga Flame Arrow)
      if (cModels && cModels.length > 0 && global.CampusModels) {
        g.useProgram(modelProg);
        applyCameraUniforms(mLoc.u, cam, invert);
        for (let i = 0; i < cModels.length; i++) {
          const cm = cModels[i];
          const mb = modelBuffers.get(cm.name);
          if (!mb || !mb.vertCount) continue;
          g.uniform3f(mLoc.u.uModelPos, cm.x, cm.y, cm.z);
          g.uniform4f(mLoc.u.uModelQuat, cm.qx, cm.qy, cm.qz, cm.qw);
          g.uniform1f(mLoc.u.uModelScale, cm.scale || 1.0);
          if (mb.vao) {
            bindVao(mb.vao);
            g.drawArrays(g.TRIANGLES, 0, mb.vertCount);
          } else {
            g.bindBuffer(g.ARRAY_BUFFER, mb.buf);
            g.enableVertexAttribArray(mLoc.a.aPos);
            g.vertexAttribPointer(mLoc.a.aPos, 3, g.FLOAT, false, 40, 0);
            g.enableVertexAttribArray(mLoc.a.aNorm);
            g.vertexAttribPointer(mLoc.a.aNorm, 3, g.FLOAT, false, 40, 12);
            g.enableVertexAttribArray(mLoc.a.aCol);
            g.vertexAttribPointer(mLoc.a.aCol, 3, g.FLOAT, false, 40, 24);
            g.enableVertexAttribArray(mLoc.a.aEm);
            g.vertexAttribPointer(mLoc.a.aEm, 1, g.FLOAT, false, 40, 36);
            g.drawArrays(g.TRIANGLES, 0, mb.vertCount);
          }
          drawCalls++;
        }
        if (isWebGL2 || vaoExt) {
          bindVao(null);
        } else {
          g.disableVertexAttribArray(mLoc.a.aPos);
          g.disableVertexAttribArray(mLoc.a.aNorm);
          g.disableVertexAttribArray(mLoc.a.aCol);
          g.disableVertexAttribArray(mLoc.a.aEm);
        }
      }

      // 1. Static Baked Rubble
      if (bakedUploadedVerts > 0) {
        g.useProgram(bakedProg);
        applyCameraUniforms(bLoc.u, cam, invert);
        if (bakedVao) {
          bindVao(bakedVao);
          g.drawArrays(g.TRIANGLES, 0, bakedUploadedVerts);
          bindVao(null);
        } else {
          g.bindBuffer(g.ARRAY_BUFFER, bakedBufRec.buf);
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
        }
        drawCalls++;
      }

      // 2. GPU Hardware Instanced Dynamic Shards & Exposed Fracture Rims
      if (hasInstancing && frameData.totalInstances > 0) {
        g.useProgram(shardProg);
        applyCameraUniforms(sLoc.u, cam, invert);

        if (shardVao) {
          bindVao(shardVao);
          g.bindBuffer(g.ARRAY_BUFFER, instBufRec.buf);
        } else {
          g.bindBuffer(g.ARRAY_BUFFER, protoBuf);
          g.enableVertexAttribArray(sLoc.a.aPos);
          g.vertexAttribPointer(sLoc.a.aPos, 3, g.FLOAT, false, 28, 0);
          g.enableVertexAttribArray(sLoc.a.aNorm);
          g.vertexAttribPointer(sLoc.a.aNorm, 3, g.FLOAT, false, 28, 12);
          g.enableVertexAttribArray(sLoc.a.aFaceType);
          g.vertexAttribPointer(sLoc.a.aFaceType, 1, g.FLOAT, false, 28, 24);
          g.bindBuffer(g.ARRAY_BUFFER, instBufRec.buf);
          g.enableVertexAttribArray(sLoc.a.iPosSx); setDivisor(sLoc.a.iPosSx, 1);
          g.enableVertexAttribArray(sLoc.a.iQuat); setDivisor(sLoc.a.iQuat, 1);
          g.enableVertexAttribArray(sLoc.a.iSySzFlag); setDivisor(sLoc.a.iSySzFlag, 1);
          g.enableVertexAttribArray(sLoc.a.iColEm); setDivisor(sLoc.a.iColEm, 1);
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

        if (shardVao) {
          bindVao(null);
        } else {
          setDivisor(sLoc.a.iPosSx, 0); g.disableVertexAttribArray(sLoc.a.iPosSx);
          setDivisor(sLoc.a.iQuat, 0); g.disableVertexAttribArray(sLoc.a.iQuat);
          setDivisor(sLoc.a.iSySzFlag, 0); g.disableVertexAttribArray(sLoc.a.iSySzFlag);
          setDivisor(sLoc.a.iColEm, 0); g.disableVertexAttribArray(sLoc.a.iColEm);
          g.disableVertexAttribArray(sLoc.a.aPos);
          g.disableVertexAttribArray(sLoc.a.aNorm);
          g.disableVertexAttribArray(sLoc.a.aFaceType);
        }
      }

      // 3. Soft Volumetric Smoke (Alpha Pass) + Blazing Anime Energy (Additive Pass)
      if (!invert && hasInstancing && frameData.particleCount > 0) {
        g.useProgram(partProg);
        applyCameraUniforms(pLoc.u, cam, false);
        g.uniform3f(pLoc.u.uCamRight, cam.rightX, cam.rightY, cam.rightZ);
        g.uniform3f(pLoc.u.uCamUp, cam.upX, cam.upY, cam.upZ);

        g.enable(g.BLEND);
        g.depthMask(false);

        if (partVao) {
          bindVao(partVao);
          g.bindBuffer(g.ARRAY_BUFFER, partInstBufRec.buf);
        } else {
          g.bindBuffer(g.ARRAY_BUFFER, quadBuf);
          g.enableVertexAttribArray(pLoc.a.aCorner);
          g.vertexAttribPointer(pLoc.a.aCorner, 2, g.FLOAT, false, 8, 0);
          g.bindBuffer(g.ARRAY_BUFFER, partInstBufRec.buf);
          g.enableVertexAttribArray(pLoc.a.iPosSize); setDivisor(pLoc.a.iPosSize, 1);
          g.enableVertexAttribArray(pLoc.a.iColAlpha); setDivisor(pLoc.a.iColAlpha, 1);
          g.enableVertexAttribArray(pLoc.a.iMeta); setDivisor(pLoc.a.iMeta, 1);
        }

        const isPartitioned = typeof frameData.alphaParticleCount === 'number' && typeof frameData.addParticleCount === 'number';
        const alphaCount = isPartitioned ? frameData.alphaParticleCount : frameData.particleCount;
        const addOffset = isPartitioned ? alphaCount * 48 : 0;
        const addCount = isPartitioned ? frameData.addParticleCount : frameData.particleCount;

        if (alphaCount > 0) {
          g.vertexAttribPointer(pLoc.a.iPosSize, 4, g.FLOAT, false, 48, 0);
          g.vertexAttribPointer(pLoc.a.iColAlpha, 4, g.FLOAT, false, 48, 16);
          g.vertexAttribPointer(pLoc.a.iMeta, 4, g.FLOAT, false, 48, 32);
          g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA);
          g.uniform1f(pLoc.u.uPass, 0.0);
          drawInstanced(g.TRIANGLES, 0, 6, alphaCount);
          drawCalls++;
        }

        if (addCount > 0) {
          g.vertexAttribPointer(pLoc.a.iPosSize, 4, g.FLOAT, false, 48, addOffset);
          g.vertexAttribPointer(pLoc.a.iColAlpha, 4, g.FLOAT, false, 48, addOffset + 16);
          g.vertexAttribPointer(pLoc.a.iMeta, 4, g.FLOAT, false, 48, addOffset + 32);
          g.blendFunc(g.SRC_ALPHA, g.ONE);
          g.uniform1f(pLoc.u.uPass, 1.0);
          drawInstanced(g.TRIANGLES, 0, 6, addCount);
          drawCalls++;
        }

        if (partVao) {
          bindVao(null);
        } else {
          setDivisor(pLoc.a.iPosSize, 0);
          setDivisor(pLoc.a.iColAlpha, 0);
          setDivisor(pLoc.a.iMeta, 0);
          g.disableVertexAttribArray(pLoc.a.aCorner);
          g.disableVertexAttribArray(pLoc.a.iPosSize);
          g.disableVertexAttribArray(pLoc.a.iColAlpha);
          g.disableVertexAttribArray(pLoc.a.iMeta);
        }
        g.depthMask(true);
        g.disable(g.BLEND);
      }

      // 4. 3D FX Ribbons & Energy Geometry (Alpha + Additive)
      if (hasAlphaFx || hasAddFx) {
        g.useProgram(fxProg);
        applyCameraUniforms(fLoc.u, cam, false);
        g.enable(g.BLEND);
        g.depthMask(false);

        if (hasAlphaFx) {
          g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA);
          if (fxAlphaVao) {
            bindVao(fxAlphaVao);
            g.drawArrays(g.TRIANGLES, 0, frameData.fxVertCount);
          } else {
            g.bindBuffer(g.ARRAY_BUFFER, fxBufRec.buf);
            g.enableVertexAttribArray(fLoc.a.aPos);
            g.vertexAttribPointer(fLoc.a.aPos, 3, g.FLOAT, false, 28, 0);
            g.enableVertexAttribArray(fLoc.a.aCol);
            g.vertexAttribPointer(fLoc.a.aCol, 4, g.FLOAT, false, 28, 12);
            g.drawArrays(g.TRIANGLES, 0, frameData.fxVertCount);
          }
          drawCalls++;
        }

        if (hasAddFx) {
          g.blendFunc(g.SRC_ALPHA, g.ONE);
          if (fxAddVao) {
            bindVao(fxAddVao);
            g.drawArrays(g.TRIANGLES, 0, frameData.fxAddVertCount);
          } else {
            g.bindBuffer(g.ARRAY_BUFFER, fxAddBufRec.buf);
            g.enableVertexAttribArray(fLoc.a.aPos);
            g.vertexAttribPointer(fLoc.a.aPos, 3, g.FLOAT, false, 28, 0);
            g.enableVertexAttribArray(fLoc.a.aCol);
            g.vertexAttribPointer(fLoc.a.aCol, 4, g.FLOAT, false, 28, 12);
            g.drawArrays(g.TRIANGLES, 0, frameData.fxAddVertCount);
          }
          drawCalls++;
        }

        if (fxAlphaVao || fxAddVao) {
          bindVao(null);
        } else {
          g.disableVertexAttribArray(fLoc.a.aPos);
          g.disableVertexAttribArray(fLoc.a.aCol);
        }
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
      for (const rec of chunkBuffers.values()) { deleteVao(rec.vao); g.deleteBuffer(rec.buf); }
      chunkBuffers.clear();
      for (const rec of modelBuffers.values()) { deleteVao(rec.vao); g.deleteBuffer(rec.buf); }
      modelBuffers.clear();
      deleteVao(bakedVao);
      deleteVao(shardVao);
      deleteVao(partVao);
      deleteVao(fxAlphaVao);
      deleteVao(fxAddVao);
      g.deleteBuffer(protoBuf);
      g.deleteBuffer(instBufRec.buf);
      g.deleteBuffer(bakedBufRec.buf);
      g.deleteBuffer(quadBuf);
      g.deleteBuffer(partInstBufRec.buf);
      g.deleteBuffer(fxBufRec.buf);
      g.deleteBuffer(fxAddBufRec.buf);
    }

    // Pre-warm all 6 WebGL/D3D11 shader pipelines via a 0x0 scissor-clipped pass so the first explosion never stalls on PSO JIT!
    let _warmed = false;
    function warmUp(cam) {
      if (_warmed) return;
      _warmed = true;
      const prevScissor = g.isEnabled(g.SCISSOR_TEST);
      g.enable(g.SCISSOR_TEST);
      g.scissor(0, 0, 1, 1);
      g.colorMask(false, false, false, false);
      g.depthMask(false);
      try {
        const dummyChunkVerts = new Float32Array(27);
        const dummyBakedVerts = new Float32Array(30);
        const dummyInst = new Float32Array(16);
        dummyInst[3] = 0.01; dummyInst[7] = 1; dummyInst[8] = 0.01; dummyInst[9] = 0.01;
        const dummyPart = new Float32Array(12);
        dummyPart[3] = 0.01;
        const dummyFx = new Float32Array(21);
        const dummyModels = (global.CampusModels && typeof global.CampusModels.getMesh === 'function')
          ? [{ name: 'fugaArrow', x: 0, y: 0, z: -9999, qx: 0, qy: 0, qz: 0, qw: 1, scale: 0.01 }]
          : [];
        draw({
          fallingChunks: [{ id: -9999, verts: dummyChunkVerts, vertCount: 3, px: 0, py: 0, pz: -9999, qx: 0, qy: 0, qz: 0, qw: 1 }],
          customModels: dummyModels,
          bakedVerts: dummyBakedVerts,
          bakedVertCount: 3,
          bakedVersion: -9999,
          totalInstances: 1,
          instanceData: dummyInst,
          instanceGroups: [{ protoId: 0, startInstance: 0, count: 1 }],
          particleCount: 1,
          alphaParticleCount: 1,
          addParticleCount: 0,
          particleData: dummyPart,
          fxVerts: dummyFx,
          fxVertCount: 3,
          fxAddVerts: dummyFx,
          fxAddVertCount: 3,
        }, cam, false, false);
        // Clean up temporary warmup chunk VBO & reset baked version so real baked rubble uploads cleanly
        const tmp = chunkBuffers.get(-9999);
        if (tmp) { deleteVao(tmp.vao); g.deleteBuffer(tmp.buf); chunkBuffers.delete(-9999); }
        bakedUploadedVerts = 0;
        bakedVersion = -1;
      } catch {
        // Ignore warmup failures on restricted GL drivers
      } finally {
        g.colorMask(true, true, true, true);
        g.depthMask(true);
        if (!prevScissor) g.disable(g.SCISSOR_TEST);
      }
    }

    return { draw, warmUp, dispose, hasInstancing, isWebGL2 };
  }

  global.InstancedRenderer = { createRenderer };
})(typeof window !== 'undefined' ? window : globalThis);
