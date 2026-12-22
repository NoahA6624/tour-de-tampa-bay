import * as THREE from "three";

/** Mid-morning over the bay: the sun is out over the water, so it lights the side of downtown the course faces. */
export const SUN = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 40), THREE.MathUtils.degToRad(180 - 118));
export const HAZE = new THREE.Color(0.62, 0.74, 0.86);

const frag = /* glsl */ `
varying vec2 vUv; uniform vec3 sun; uniform vec3 haze; uniform float disc;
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
  vec3 c=mix(haze*1.05, vec3(.10,.27,.62), pow(1.-exp(-y*3.6),.8));
  c+=vec3(1.,.82,.58)*(pow(s,10.)*.16+pow(s,90.)*.5);
  if(d.y>.012){
    // Fair-weather cumulus: a flat deck seen in perspective, lit from the sun side.
    vec2 p=d.xz/(d.y+.09)*1.15+vec2(3.7,1.2);
    float base=fbm(p*.9), cover=smoothstep(.55,.70,base+.10*(fbm(p*3.1)-.2));
    float lit=clamp((base-fbm((p-sun.xz*.12)*.9))*3.2+.62,0.,1.);
    vec3 cloud=mix(vec3(.56,.62,.71),vec3(1.22,1.18,1.12),lit);
    float wisp=smoothstep(.52,.8,fbm(p*vec2(.35,1.1)+9.))*.22;
    float fade=smoothstep(.012,.16,d.y);
    c=mix(c,vec3(1.02,1.03,1.05),wisp*fade);
    c=mix(c,cloud,cover*fade*.94);
  }
  c+=disc*vec3(14.,12.,9.)*smoothstep(.99985,.99995,dot(d,sun));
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
export function buildSky(renderer: THREE.WebGLRenderer): { background: THREE.Mesh; environment: THREE.Texture; map: THREE.Texture } {
  const mat = new THREE.ShaderMaterial({ uniforms: { sun: { value: SUN }, haze: { value: HAZE }, disc: { value: 1 } }, vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }", fragmentShader: frag, depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), scene = new THREE.Scene(), cam = new THREE.Camera();
  quad.frustumCulled = false; scene.add(quad);
  const draw = (w: number, disc: number) => {
    const rt = new THREE.WebGLRenderTarget(w, w / 2, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    rt.texture.mapping = THREE.EquirectangularReflectionMapping; rt.texture.wrapS = THREE.RepeatWrapping;
    mat.uniforms.disc.value = disc;
    const old = renderer.getRenderTarget(); renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(old);
    return rt;
  };
  const map = draw(4096, 1).texture, background = dome(map), small = draw(1024, 0), pm = new THREE.PMREMGenerator(renderer);
  const environment = pm.fromEquirectangular(small.texture).texture;
  small.dispose(); pm.dispose(); mat.dispose();
  return { background, environment, map };
}
