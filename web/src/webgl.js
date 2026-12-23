// Whether this browser can draw the 3D scene at all. Kept apart from the 3D code, so the page can decide
// without downloading it.
let answer = null;
export function hasWebGL2() {
  if (answer !== null) return answer;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    answer = !!gl;
    gl?.getExtension("WEBGL_lose_context")?.loseContext(); // a phone has little graphics memory: give this back at once
  } catch {
    answer = false;
  }
  return answer;
}
