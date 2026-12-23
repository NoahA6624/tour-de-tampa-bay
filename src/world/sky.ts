import * as THREE from "three";
import type { Weather } from "../sim/weather";

/** Mid-morning over the bay: the sun is out over the water, so it lights the side of downtown the course faces. */
export const SUN = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 40), THREE.MathUtils.degToRad(180 - 118));
export const HAZE = new THREE.Color(0.62, 0.74, 0.86);

/** Everything about the light that follows from the weather. SUN and HAZE above are updated in place. */
export interface Light { sun: THREE.Color; power: number; ambient: number; exposure: number; fog: number; clouds: number; gloom: number; low: number }
export function lightFor(w: Weather): Light {
  const el = THREE.MathUtils.degToRad(w.sunHeight), az = THREE.MathUtils.degToRad(w.sunFrom), step = THREE.MathUtils.smoothstep; SUN.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  const low = 1 - step(w.sunHeight, 6, 34), thick = step(w.clouds, 0.6, 1), gloom = Math.min(1, thick * 0.55 + w.rain * 0.5);
  HAZE.setRGB(0.62, 0.74, 0.86).lerp(new THREE.Color(0.86, 0.7, 0.58), low * 0.75).lerp(new THREE.Color(0.6, 0.65, 0.7), thick * 0.8).multiplyScalar(1 - 0.4 * w.rain * thick - 0.18 * low);
  return { sun: new THREE.Color(1, 0.915, 0.79).lerp(new THREE.Color(1, 0.6, 0.3), low), power: (4.4 - 1.5 * low) * (1 - 0.93 * thick), ambient: 0.56 + 0.22 * thick, exposure: 0.86 + 0.16 * low + 0.2 * gloom, fog: Math.max(0.00016, 1.98 / Math.max(1500, w.visibilityM)), clouds: w.clouds, gloom, low };
}

const frag = /* glsl */ `
varying vec2 vUv; uniform vec3 sun; uniform vec3 haze; uniform float disc, cloudy, gloom, low;
// Gradient noise on an integer hash: smooth in every direction, with no visible grid.
vec2 h(ivec2 q){ uvec2 u=uvec2(q+40000); uint x=u.x*1597334677u^u.y*3812015801u; x=(x^(x>>15))*2246822519u; x^=x>>13; float a=float(x&65535u)*9.5873799e-5; return vec2(cos(a),sin(a)); }
float n(vec2 p){ ivec2 i=ivec2(floor(p)); vec2 f=fract(p),w=f*f*f*(f*(f*6.-15.)+10.);
  float a=dot(h(i),f),b=dot(h(i+ivec2(1,0)),f-vec2(1,0)),c=dot(h(i+ivec2(0,1)),f-vec2(0,1)),d=dot(h(i+ivec2(1,1)),f-1.);
  return .5+.8*mix(mix(a,b,w.x),mix(c,d,w.x),w.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<7;i++){ s+=a*n(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.1; a*=.5; } return s; }
void main(){
  float th=(vUv.x-.5)*6.2831853, ph=(vUv.y-.5)*3.14159265;
  vec3 d=vec3(cos(ph)*cos(th), sin(ph), cos(ph)*sin(th));
  float y=max(d.y,0.), s=max(dot(d,sun),0.);
  vec3 c=mix(haze*1.05, mix(vec3(.10,.27,.62),vec3(.13,.24,.46),low), pow(1.-exp(-y*3.6),.8));
  c+=low*vec3(.75,.30,.06)*pow(max(dot(normalize(vec2(d.x,d.z)+1e-5),normalize(sun.xz)),0.),3.)*exp(-y*4.5)*(1.-gloom);
  c+=mix(vec3(1.,.82,.58),vec3(1.,.62,.30),low)*(pow(s,10.)*(.16+.22*low)+pow(s,90.)*.5)*(1.-gloom);
  if(d.y>.012){
    // Fair-weather cumulus: a flat deck seen in perspective, lit from the sun side.
    vec2 p=d.xz/(d.y+.09)*1.15+vec2(3.7,1.2);
    float base=fbm(p*.9), cover=smoothstep(mix(.70,.20,cloudy),mix(.85,.36,cloudy),base+.10*(fbm(p*3.1)-.2));
    float lit=clamp((base-fbm((p-sun.xz*.12)*.9))*3.2+.62,0.,1.);
    vec3 cloud=mix(vec3(.56,.62,.71),mix(vec3(1.22,1.18,1.12),vec3(1.25,.86,.62),low),lit); cloud=mix(cloud,vec3(.50,.54,.59)*(.72+.45*base),gloom*.9)*(1.-.35*gloom);
    float wisp=smoothstep(.52,.8,fbm(p*vec2(.35,1.1)+9.))*.22;
    float fade=smoothstep(.012,.16,d.y);
    c=mix(c,vec3(1.02,1.03,1.05),wisp*fade);
    c=mix(c,cloud,cover*fade*.94);
  }
  c+=disc*vec3(14.,12.,9.)*smoothstep(.99985,.99995,dot(d,sun))*(1.-gloom);
  if(d.y<0.) c=mix(haze*1.05,vec3(.22,.27,.26),smoothstep(0.,-.12,d.y));
  gl_FragColor=vec4(c,1.);
}`;

/** Direct lookup on a big sphere: converting the panorama to a cube map leaves visible seams in the clouds. */
function dome(map: THREE.Texture): THREE.Mesh {
  const m = new THREE.ShaderMaterial({ uniforms: { map: { value: map } }, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: "varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.); gl_Position.z=gl_Position.w*.99999; }",
    fragmentShader: "varying vec3 d; uniform sampler2D map;\nvoid main(){ vec3 n=normalize(d); gl_FragColor=vec4(textureLod(map, vec2(atan(n.z,n.x)*.15915494+.5, asin(clamp(n.y,-1.,1.))*.31830989+.5), 0.).rgb,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}" });
  const o = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), m); o.frustumCulled = false; o.renderOrder = 10; return o;
}

/** The sky is drawn once into a texture, so clouds cost nothing per frame. */
export function buildSky(renderer: THREE.WebGLRenderer, light: Light): { background: THREE.Mesh; environment: THREE.Texture; map: THREE.Texture; free(): void } {
  const mat = new THREE.ShaderMaterial({ uniforms: { sun: { value: SUN }, haze: { value: HAZE }, disc: { value: 1 }, cloudy: { value: light.clouds }, gloom: { value: light.gloom }, low: { value: light.low } }, vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }", fragmentShader: frag, depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), scene = new THREE.Scene(), cam = new THREE.Camera();
  quad.frustumCulled = false; scene.add(quad);
  const draw = (w: number, disc: number) => {
    const rt = new THREE.WebGLRenderTarget(w, w / 2, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    rt.texture.mapping = THREE.EquirectangularReflectionMapping; rt.texture.wrapS = THREE.RepeatWrapping;
    mat.uniforms.disc.value = disc;
    const old = renderer.getRenderTarget(); renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(old);
    return rt;
  };
  const full = draw(4096, 1), map = full.texture, background = dome(map), small = draw(1024, 0), pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromEquirectangular(small.texture);
  small.dispose(); pm.dispose(); mat.dispose(); quad.geometry.dispose();
  return { background, environment: env.texture, map, free() { full.dispose(); env.dispose(); background.geometry.dispose(); (background.material as THREE.Material).dispose(); } };
}

// Plain objects on purpose: three.js copies vectors into each material but passes these by reference, so one change reaches every material.
const fogSun = { x: 0, y: 1, z: 0 }, fogGlow = { x: 0, y: 0, z: 0 };
export function aimGlow(light: Light) {
  const k = (0.22 + 0.4 * light.low) * (1 - light.gloom); fogSun.x = SUN.x; fogSun.y = SUN.y; fogSun.z = SUN.z; fogGlow.x = light.sun.r * k; fogGlow.y = light.sun.g * k; fogGlow.z = light.sun.b * k;
}

/** Haze glows towards the sun. Applied once to three.js's own fog, before any material is compiled. */
export function glowingFog() {
  const c = THREE.ShaderChunk; for (const s of Object.values(THREE.ShaderLib)) if (s.uniforms.fogColor) Object.assign(s.uniforms, { fogSun: { value: fogSun }, fogGlow: { value: fogGlow } });
  c.fog_pars_vertex = "#ifdef USE_FOG\nvarying float vFogDepth; varying vec3 vFogRay;\n#endif"; c.fog_vertex = "#ifdef USE_FOG\nvFogDepth = -mvPosition.z; vFogRay = mvPosition.xyz;\n#endif";
  c.fog_pars_fragment = "#ifdef USE_FOG\nuniform vec3 fogColor, fogSun, fogGlow; varying float vFogDepth; varying vec3 vFogRay;\n#ifdef FOG_EXP2\nuniform float fogDensity;\n#else\nuniform float fogNear, fogFar;\n#endif\n#endif";
  c.fog_fragment = `#ifdef USE_FOG
#ifdef FOG_EXP2
float fogFactor = 1. - exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
#else
float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
#endif
float toSun = max(dot(normalize(vFogRay*mat3(viewMatrix)), fogSun), 0.);
gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor + fogGlow*pow(toSun, 6.), fogFactor);
#endif`;
}
