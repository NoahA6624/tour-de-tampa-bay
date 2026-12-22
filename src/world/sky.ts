import * as THREE from "three";

/** Mid-morning over the bay: the sun is out over the water, so it lights the side of downtown the course faces. */
export const SUN = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 40), THREE.MathUtils.degToRad(180 - 118));
export const HAZE = new THREE.Color(0.62, 0.74, 0.86);

const frag = /* glsl */ `
varying vec2 vUv; uniform vec3 sun; uniform vec3 haze; uniform float disc;
float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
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
    float base=fbm(p*.9), cover=smoothstep(.50,.72,base+.10*fbm(p*3.1));
    float lit=clamp((base-fbm((p-sun.xz*.12)*.9))*3.2+.62,0.,1.);
    vec3 cloud=mix(vec3(.56,.62,.71),vec3(1.22,1.18,1.12),lit);
    float wisp=smoothstep(.5,.95,fbm(p*vec2(.35,1.5)+9.))*.28;
    float fade=smoothstep(.012,.16,d.y);
    c=mix(c,vec3(1.02,1.03,1.05),wisp*fade);
    c=mix(c,cloud,cover*fade*.94);
  }
  c+=disc*vec3(14.,12.,9.)*smoothstep(.99985,.99995,dot(d,sun));
  if(d.y<0.) c=mix(haze*1.05,vec3(.22,.27,.26),smoothstep(0.,-.12,d.y));
  gl_FragColor=vec4(c,1.);
}`;

/** The sky is drawn once into a texture, so clouds cost nothing per frame. */
export function buildSky(renderer: THREE.WebGLRenderer): { background: THREE.Texture; environment: THREE.Texture } {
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
  const background = draw(4096, 1).texture, small = draw(1024, 0), pm = new THREE.PMREMGenerator(renderer);
  const environment = pm.fromEquirectangular(small.texture).texture;
  small.dispose(); pm.dispose(); mat.dispose();
  return { background, environment };
}
