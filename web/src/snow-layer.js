// Snow drawn into the splat scene, from the numbers web/src/snow.js computes for a year.
//
// Lying snow: a world modifier on the SplatMesh (Spark's dyno system runs it on the GPU for every splat each
// time the splats are regenerated). A splat has no normal; its flattest axis stands in for one, turned towards
// the camera so a floor seen from above points up and a ceiling seen from below points down. Splats that are
// flat and face up turn to snow where a soft world-space noise is above a threshold set by the cover, so thin
// snow is patchy and stays put from frame to frame. Snow colour follows the splat's own brightness: bright in
// light, slightly blue in shade.
//
// Falling snow: a few thousand soft points that fall and drift through a box in front of
// the camera, wrapping around inside it. Drawn only when the record supports it (snow.js, isFallingSnow).
import * as THREE from "three";
import { dyno } from "@sparkjsdev/spark";

const { Gsplat, defineGsplat, dynoBlock, dynoFloat, dynoVec3, dynoVec4, dynoSampler2D } = dyno;

const NOISE_GLSL = `
float snowHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float snowNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(snowHash(i), snowHash(i + vec3(1.0, 0.0, 0.0)), f.x),
        mix(snowHash(i + vec3(0.0, 1.0, 0.0)), snowHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(snowHash(i + vec3(0.0, 0.0, 1.0)), snowHash(i + vec3(1.0, 0.0, 1.0)), f.x),
        mix(snowHash(i + vec3(0.0, 1.0, 1.0)), snowHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}
`;

// Where snow can lie on one splat, shared by the lying snow below and the snow map (makeSnowMap) that the flat
// picture uses when there is no 3D. Returns (n.y, flatness weight, noise): n is the splat's flattest axis turned
// towards the eye, the weight says how flat the splat is, and the noise is the soft two-octave world-space noise
// whose threshold the cover sets. The rotation is Spark's own quatVec, copied here under its own name.
const SURFACE_GLSL = `
vec3 snowQuatVec(vec4 q, vec3 v) {
  vec3 t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}
vec3 snowSurface(vec3 s, vec4 quaternion, vec3 center, vec3 eye) {
  float smin = min(s.x, min(s.y, s.z));
  float smax = max(s.x, max(s.y, s.z));
  float smid = s.x + s.y + s.z - smin - smax;
  vec3 axis = smin == s.z ? vec3(0.0, 0.0, 1.0) : (smin == s.y ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0));
  vec3 n = normalize(snowQuatVec(quaternion, axis));
  if (dot(center - eye, n) > 0.0) n = -n;
  float flatness = clamp(1.0 - smin / max(smid, 1e-6), 0.0, 1.0);
  float noise = snowNoise(center * 1.3) * 0.65 + snowNoise(center * 4.7 + 11.0) * 0.35;
  return vec3(n.y, smoothstep(0.25, 0.6, flatness), clamp((noise - 0.5) * 2.4 + 0.5, 0.0, 1.0));
}
`;

// On a scan placed on its ground (data/today.json's transform: ground at y = 0, metres), a splat on or under the ground
// takes snow whatever its shape. A square filmed at walking height is mostly long thin splats seen edge-on, so the
// flatness test above finds little of it (13 % to 24 % of an earlier scan's ground); and a wet
// square is drawn largely by its reflections, which the scan puts under the ground, many more than a metre down
// (Monday's scan). Seen from above the ground, anything under it is the
// square itself, which is what snow covers. So: full snow on and under the ground up to GROUND.near (metres), none
// above GROUND.far, and both rise by GROUND.rise in deep snow (deep = 1, 50 cm and more), so deep snow buries kerbs,
// feet and the foot of walls and stalls a little higher; never above about knee height (0.5 m).
const GROUND = { near: 0.12, far: 0.35, rise: 0.15 };
const GROUND_GLSL = `
float snowGround(vec3 center, float deep) {
  float lift = ${GROUND.rise.toFixed(2)} * deep;
  return 1.0 - smoothstep(${GROUND.near.toFixed(2)} + lift, ${GROUND.far.toFixed(2)} + lift, center.y);
}
`;

// The splat's own shape (snowSurface) still gives small splats a dusting, on the tree's needles above all. A splat
// larger than this (metres, its largest axis) says nothing about a surface: a walk scan fills its sky with flat splats
// metres across, some of them tilted up, and in deep snow one of those was a white streak above the dome. The same limit
// as MAX_SIZE_M in pipeline/snow_surfaces.py.
const OWN_SHAPE_MAX_M = 0.6;
const ownShape = (scales) => `step(max(${scales}.x, max(${scales}.y, ${scales}.z)), ${OWN_SHAPE_MAX_M.toFixed(2)})`;

// Upward surfaces above the ground (roofs, steps, ledges, cornices, the statue's base, the tree): the scan's own
// shapes do not show them (see snowSurface), so pipeline/snow_surfaces.py finds them from each splat's neighbourhood
// and writes a top-down map in the ground frame (data/today.json, snowSurfaces): one texel per `cell_m` metres from
// `origin_xz`, its R, G and B each a surface height (level v: (v - 1) * height_step_m metres; 0 = none). A splat
// takes snow from a height h when its centre is within the band around it: fully from h - band[1] to h + band[2],
// none below h - band[0] or above h + band[3]. Without a map (the stand-in, or before it has loaded) it is a 1 x 1
// texel of zeros, which gives no snow.
const SURFACE_MAP_GLSL = `
// The noise for the ground, the steps and the roofs: soft waves metres wide, all of it high. So 1 cm is a dusting that
// lets the paving through, thicker here and thinner there, and from about 3 cm the ground is white, as real snow is.
// (The sharp noise of snowSurface, meant for needles and ledges, drew thin snow on a wide square as stripes.)
float snowSoftNoise(vec3 c) {
  float n = snowNoise(c * 0.35) * 0.6 + snowNoise(c * 1.1 + 7.0) * 0.4;
  return 0.9 + 0.09 * (n - 0.5);
}
float snowSurfaceMap(sampler2D map, vec4 grid, vec4 band, vec3 c) {
  ivec2 size = textureSize(map, 0);
  ivec2 t = ivec2(floor((c.xz - grid.xy) / grid.z));
  if (t.x < 0 || t.y < 0 || t.x >= size.x || t.y >= size.y) return 0.0;
  vec3 v = floor(texelFetch(map, t, 0).rgb * 255.0 + 0.5);
  float best = 0.0;
  for (int i = 0; i < 3; i++) {
    if (v[i] < 0.5) continue;
    float h = (v[i] - 1.0) * grid.w;
    best = max(best, smoothstep(h - band.x, h - band.y, c.y) * (1.0 - smoothstep(h + band.z, h + band.w, c.y)));
  }
  return best;
}
`;

// The map's uniforms: the texture, grid = (origin x, origin z, cell, height step) and the band.
function emptySurfaceTexture() {
  const t = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat);
  t.needsUpdate = true;
  return t;
}
function surfaceUniforms() {
  return {
    map: dynoSampler2D(emptySurfaceTexture()),
    grid: dynoVec4(new THREE.Vector4(0, 0, 1, 1)),
    band: dynoVec4(new THREE.Vector4(0, 0, 0, 0)),
  };
}

// Loads a scene's snowSurfaces (web/src/today.js checks its shape) into a texture: { texture, grid, band }.
export async function loadSnowSurfaces(spec) {
  const img = new Image();
  img.decoding = "async";
  img.src = spec.src;
  await img.decode();
  const texture = new THREE.Texture(img);
  texture.flipY = false; // row 0 of the picture is the first row of cells (z from origin_xz[1])
  texture.premultiplyAlpha = false;
  texture.colorSpace = THREE.NoColorSpace; // numbers, not colours: no colour conversion on upload
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return {
    texture,
    grid: new THREE.Vector4(spec.origin_xz[0], spec.origin_xz[1], spec.cell_m, spec.height_step_m),
    band: new THREE.Vector4(...spec.band_m),
  };
}

// Returns { modifier, groundModifier, cover, deep, eye, setSurfaces }: cover and deep are the uniforms (0..1) from
// snowCoverage(), eye is the camera position in world space (set every frame). groundModifier is the same snow for a
// scene placed on its ground (GROUND, and the upward surfaces of SURFACE_MAP_GLSL); both share the uniforms.
// setSurfaces(loaded) puts a map from loadSnowSurfaces in; the caller then regenerates the splats (updateVersion).
export function makeLyingSnow() {
  const cover = dynoFloat(0);
  const deep = dynoFloat(0);
  const eye = dynoVec3(new THREE.Vector3());
  const surf = surfaceUniforms();
  const build = (ground) => dynoBlock({ gsplat: Gsplat }, { gsplat: Gsplat }, ({ gsplat }) => {
    const snow = dyno.dyno({
      inTypes: { gsplat: Gsplat, cover: "float", deep: "float", eye: "vec3", map: "sampler2D", grid: "vec4", band: "vec4" },
      outTypes: { gsplat: Gsplat },
      inputs: { gsplat, cover, deep, eye, map: surf.map, grid: surf.grid, band: surf.band },
      globals: () => [defineGsplat, NOISE_GLSL, SURFACE_GLSL, GROUND_GLSL, SURFACE_MAP_GLSL],
      statements: ({ inputs, outputs }) => {
        const g = inputs.gsplat;
        const o = outputs.gsplat;
        return `
          ${o} = ${g};
          if (${inputs.cover} > 0.0005 && isGsplatActive(${g}.flags)) {
            vec3 surface = snowSurface(${g}.scales, ${g}.quaternion, ${g}.center, ${inputs.eye});
            float up = smoothstep(mix(0.72, 0.38, ${inputs.deep}), 0.95, surface.x) * surface.y;
            ${ground ? `
            float flat_ = max(snowGround(${g}.center, ${inputs.deep}), snowSurfaceMap(${inputs.map}, ${inputs.grid}, ${inputs.band}, ${g}.center));
            up = max(up * ${ownShape(`${g}.scales`)}, flat_);
            surface.z = mix(surface.z, snowSoftNoise(${g}.center), flat_);` : ""}
            vec3 p = ${g}.center;
            float noise = surface.z;
            float edge = mix(1.04, -0.04, ${inputs.cover});
            float amount = up * smoothstep(edge - 0.05, edge + 0.05, noise);
            if (amount > 0.0) { // most splats take no snow: their colour stays, and its noise is not computed
              vec3 c = ${g}.rgba.rgb;
              float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
              ${ground ? `
              // On the ground a thin cover lets the paving's light bands through; a thick one does not, and lies in soft waves.
              float even = snowGround(${g}.center, 0.0) * ${inputs.cover} * (0.7 + 0.3 * ${inputs.deep});
              lum = mix(lum, 0.42 + 0.1 * snowNoise(p * 0.45), even);` : ""}
              vec3 lit = vec3(0.93, 0.95, 0.99) * (1.0 + 0.07 * ${inputs.deep});
              vec3 shade = vec3(0.56, 0.64, 0.79);
              vec3 snowColour = mix(shade, lit, smoothstep(0.04, 0.55, lum));
              snowColour *= 0.93 + 0.07 * snowNoise(p * 23.0);
              ${o}.rgba.rgb = mix(c, snowColour, amount * 0.94);
            }
          }
        `.split("\n").map((l) => l.trim()).filter(Boolean);
      },
    });
    return { gsplat: snow.outputs.gsplat };
  });
  const setSurfaces = (loaded) => {
    surf.map.value = loaded.texture;
    surf.grid.value.copy(loaded.grid);
    surf.band.value.copy(loaded.band);
  };
  return { modifier: build(false), groundModifier: build(true), cover, deep, eye, setSurfaces };
}

// The snow map of a picture made from the scene: each splat's colour becomes (up at no extra depth, up at full
// depth, noise), the same numbers the lying snow uses, seen from `eye` (the picture's camera). Rendered once per
// poster on a black ground by web/scripts/make-poster.mjs; poster-snow.js applies a year's cover and the snow
// colour to it when the 3D scene is not available. `surfaces`: a map from loadSnowSurfaces, for a scene on its ground.
export function makeSnowMap(eye, { ground = false, surfaces = null } = {}) {
  const eyeValue = dynoVec3(eye.clone());
  const surf = surfaceUniforms();
  if (surfaces) {
    surf.map.value = surfaces.texture;
    surf.grid.value.copy(surfaces.grid);
    surf.band.value.copy(surfaces.band);
  }
  return dynoBlock({ gsplat: Gsplat }, { gsplat: Gsplat }, ({ gsplat }) => {
    const map = dyno.dyno({
      inTypes: { gsplat: Gsplat, eye: "vec3", map: "sampler2D", grid: "vec4", band: "vec4" },
      outTypes: { gsplat: Gsplat },
      inputs: { gsplat, eye: eyeValue, map: surf.map, grid: surf.grid, band: surf.band },
      globals: () => [defineGsplat, NOISE_GLSL, SURFACE_GLSL, GROUND_GLSL, SURFACE_MAP_GLSL],
      statements: ({ inputs, outputs }) => {
        const g = inputs.gsplat;
        const o = outputs.gsplat;
        const onSurface = `snowSurfaceMap(${inputs.map}, ${inputs.grid}, ${inputs.band}, ${g}.center)`;
        const ground0 = ground ? `max(snowGround(${g}.center, 0.0), ${onSurface})` : "0.0";
        const ground1 = ground ? `max(snowGround(${g}.center, 1.0), ${onSurface})` : "0.0";
        return [
          `${o} = ${g};`,
          `vec3 surface = snowSurface(${g}.scales, ${g}.quaternion, ${g}.center, ${inputs.eye});`,
          ...(ground ? [`surface.y *= ${ownShape(`${g}.scales`)};`, `surface.z = mix(surface.z, snowSoftNoise(${g}.center), ${ground0});`] : []),
          `${o}.rgba.rgb = vec3(max(smoothstep(0.72, 0.95, surface.x) * surface.y, ${ground0}), max(smoothstep(0.38, 0.95, surface.x) * surface.y, ${ground1}), surface.z);`,
        ];
      },
    });
    return { gsplat: map.outputs.gsplat };
  });
}

const FLAKE_GLSL = `
vec4 flakeRand(int i, int salt) {
  uint h = uint(i) * 747796405u + uint(salt) * 2891336453u + 1u;
  vec4 r;
  for (int k = 0; k < 4; k++) {
    h = h * 747796405u + 2891336453u;
    uint w = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u;
    w = (w >> 22u) ^ w;
    r[k] = float(w & 0xffffffu) / 16777216.0;
  }
  return r;
}
`;

// A box of falling flakes. `box` is a THREE.Box3 in world space. Returns { object, opacity, time }: add `object` to the
// scene; opacity (0..1) is the share of the flakes that are there, so they come and go one by one; time is in seconds, and
// the caller moves it on. tone: { mix, add }, the uniforms of the year's colours (scene.js, addToSplats).
// The flakes are points of their own, placed by the vertex shader from their number and the time. As splats of the scan's
// renderer they made it generate and sort the whole square again on every frame.
export function makeFallingSnow({ box, count = 2500, fallSpeed = 0.9, drift = new THREE.Vector3(0.18, 0, 0.06), tone = {} }) {
  const opacity = { value: 0 };
  const time = { value: 0 };
  const bufferHeight = { value: 1 };
  const material = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      opacity, time, bufferHeight,
      boxMin: { value: box.min.clone() },
      boxSize: { value: box.getSize(new THREE.Vector3()) },
      motion: { value: new THREE.Vector3(drift.x, -fallSpeed, drift.z) },
      toneMix: tone.mix || { value: new THREE.Matrix3() },
      toneAdd: tone.add || { value: new THREE.Vector3() },
    },
    vertexShader: `
precision highp float;
precision highp int;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat3 toneMix;
uniform vec3 toneAdd;
uniform vec3 boxMin;
uniform vec3 boxSize;
uniform vec3 motion;
uniform float opacity;
uniform float time;
uniform float bufferHeight;
in float number;
out vec4 colour;
out float reach;
${FLAKE_GLSL}
void main() {
  vec4 r = flakeRand(int(number), 1);
  vec4 q = flakeRand(int(number), 2);
  vec3 m = motion * vec3(1.0, 0.75 + 0.5 * q.x, 1.0);
  vec3 at = mod(r.xyz * boxSize + m * time, boxSize);
  at.x += sin(time * (0.5 + q.y) + q.z * 6.2832) * 0.12;
  at.z += cos(time * (0.4 + q.z) + q.y * 6.2832) * 0.12;
  vec4 view = modelViewMatrix * vec4(boxMin + at, 1.0);
  float share = clamp((opacity * 1.1 - q.x) * 10.0, 0.0, 1.0);
  colour = vec4(toneMix * (vec3(0.94, 0.96, 1.0) * (0.88 + 0.12 * q.w)) + toneAdd, share * (0.55 + 0.45 * q.w));
  if (share <= 0.0 || view.z > -0.05) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; reach = 1.0; return; }
  float focal = 0.5 * bufferHeight * projectionMatrix[1][1];
  float size = mix(0.011, 0.024, r.w) * focal / -view.z; // one standard deviation, in pixels
  size = length(vec2(size, 0.55 * max(1.0, focal / 700.0))); // a far flake stays wide enough to move evenly over the pixels
  reach = 2.8284;
  gl_PointSize = 2.0 * reach * size;
  gl_Position = projectionMatrix * view;
}`,
    fragmentShader: `
precision highp float;
in vec4 colour;
in float reach;
out vec4 pixel;
void main() {
  vec2 d = (gl_PointCoord * 2.0 - 1.0) * reach;
  float far = dot(d, d);
  if (far > reach * reach) discard;
  pixel = vec4(clamp(colour.rgb, 0.0, 1.0), colour.a * exp(-0.5 * far));
}`,
  });
  const flakes = new THREE.BufferGeometry();
  flakes.setAttribute("number", new THREE.BufferAttribute(Float32Array.from({ length: count }, (_, i) => i), 1));
  flakes.setDrawRange(0, count);
  const object = new THREE.Points(flakes, material);
  object.frustumCulled = false;
  object.renderOrder = 10; // over the square
  const size = new THREE.Vector2();
  object.onBeforeRender = (renderer) => { bufferHeight.value = renderer.getDrawingBufferSize(size).y; };
  return { object, opacity, time };
}
