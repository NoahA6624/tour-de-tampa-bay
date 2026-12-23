import * as THREE from "three";

/** Layers of the shared photo texture. */
export const LAYERS = ["asphalt", "worn asphalt", "turf", "turf colour", "stucco", "shingle", "clay tile", "concrete"] as const;
const N = 1024;

/** Shared by every material that shows a photographed surface. */
export const surfaces: { value: THREE.DataArrayTexture | null } = { value: null };
/** How wet the ground is, from 0 (dry) to 1 (standing water). */
export const wet = { value: 0 };
/** Rain falling now (0-1), and a clock for the rings it makes. */
export const rain = { value: 0 }, clock = { value: 0 };
export const bark: { oak: HTMLImageElement | null; palm: HTMLImageElement | null } = { oak: null, palm: null };

const image = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(`Could not load ${src}`)); i.src = src; });

let once: Promise<void> | null = null;
export function loadSurfaces(): Promise<void> {
  return (once ??= (async () => {
    const data = new Uint8Array(N * N * 4 * LAYERS.length), c = document.createElement("canvas"); c.width = c.height = N;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    await Promise.all([
      ...LAYERS.map(async (_, i) => { const m = await image(`textures/${i}.jpg`); g.drawImage(m, 0, 0, N, N); data.set(g.getImageData(0, 0, N, N).data, i * N * N * 4); }),
      image("textures/bark-oak.jpg").then((m) => { bark.oak = m; }), image("textures/bark-palm.jpg").then((m) => { bark.palm = m; }),
    ]);
    const t = new THREE.DataArrayTexture(data, N, N, LAYERS.length);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
    surfaces.value = t;
  })());
}

/** Declarations for a fragment shader that uses the photos. `surf` gives brightness (1 = average) and slope. */
export const surfacePars = /* glsl */ `
uniform highp sampler2DArray surfaces; uniform float wet, rain, clock;
vec3 surf(float layer, vec2 p) { vec3 t = texture(surfaces, vec3(p, layer)).rgb; return vec3(t.r*2., (t.gb-.5)*2.); }
vec3 surfColour(float layer, vec2 p) { return texture(surfaces, vec3(p, layer)).rgb*2.; }
`;
export function useSurfaces(s: { uniforms: Record<string, THREE.IUniform> }) { s.uniforms.surfaces = surfaces; s.uniforms.wet = wet; s.uniforms.rain = rain; s.uniforms.clock = clock; }
