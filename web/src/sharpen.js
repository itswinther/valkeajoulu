// A light sharpening of the finished 3D picture: what differs from the average of its close surroundings is lifted a
// little. A scan from a phone video is softer than a photo, most of all in the statue's bronze and the stone; this
// brings out the detail that is there and adds none. The drawn picture is copied to a texture and drawn back once.
import * as THREE from "three";

const AMOUNT = 1.1; // how much of the difference is added
const LIMIT = 0.12; // the most a colour may change (0 to 1), so that an edge against the sky gets no bright line
const RADIUS_CSS_PX = 0.75; // how far the surroundings reach

const vertexShader = `
in vec3 position;
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const fragmentShader = `
precision highp float;
uniform sampler2D picture;
uniform vec2 size;
uniform float reach;
uniform float amount;
out vec4 colour;
void main() {
  vec2 at = gl_FragCoord.xy / size;
  vec2 d = vec2(reach) / size;
  vec2 k = d * 0.7071;
  vec3 c = texture(picture, at).rgb;
  vec3 around = texture(picture, at + vec2(d.x, 0.0)).rgb + texture(picture, at - vec2(d.x, 0.0)).rgb
    + texture(picture, at + vec2(0.0, d.y)).rgb + texture(picture, at - vec2(0.0, d.y)).rgb
    + texture(picture, at + k).rgb + texture(picture, at - k).rgb
    + texture(picture, at + vec2(k.x, -k.y)).rgb + texture(picture, at + vec2(-k.x, k.y)).rgb;
  vec3 change = clamp((c - around / 8.0) * amount, -${LIMIT}, ${LIMIT});
  colour = vec4(clamp(c + change, 0.0, 1.0), 1.0);
}`;

// Returns a function to call right after the scene has been drawn to the screen.
export function makeSharpen(renderer, { amount = AMOUNT } = {}) {
  if (!(amount > 0)) return () => {};
  const size = new THREE.Vector2();
  const uniforms = { picture: { value: null }, size: { value: size }, reach: { value: 1 }, amount: { value: amount } };
  const material = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false });
  const triangle = new THREE.BufferGeometry();
  triangle.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const mesh = new THREE.Mesh(triangle, material);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  const camera = new THREE.Camera();
  let copy = null;
  return () => {
    renderer.getDrawingBufferSize(size);
    if (!copy || copy.image.width !== size.x || copy.image.height !== size.y) {
      copy?.dispose();
      copy = new THREE.FramebufferTexture(size.x, size.y);
      copy.minFilter = copy.magFilter = THREE.LinearFilter;
      uniforms.picture.value = copy;
    }
    uniforms.reach.value = Math.max(1, RADIUS_CSS_PX * renderer.getPixelRatio());
    renderer.copyFramebufferToTexture(copy);
    renderer.autoClear = false;
    renderer.render(scene, camera);
    renderer.autoClear = true;
  };
}
