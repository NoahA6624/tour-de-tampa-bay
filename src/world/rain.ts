import * as THREE from "three";
import { rng } from "../sim/profiles";

const N = 5200, BOX = new THREE.Vector3(34, 15, 34);

/** Falling rain: streaks in a box that moves with the camera, wrapped around in the shader so nothing is updated per drop. */
export class Rain {
  readonly mesh: THREE.Mesh; private u = { time: { value: 0 }, box: { value: BOX }, fall: { value: new THREE.Vector3(0, -8.5, 0) }, tint: { value: new THREE.Color(0.75, 0.8, 0.86) } }; private geo = new THREE.InstancedBufferGeometry();
  constructor() {
    const g = this.geo, r = rng(77), at = new Float32Array(N * 4); for (let i = 0; i < N * 4; i++) at[i] = r();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]); g.setAttribute("at", new THREE.InstancedBufferAttribute(at, 4));
    const m = new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 at; uniform float time; uniform vec3 box, fall; varying float a;
void main(){ vec3 f=fall*(.85+.3*at.w), p=mod(at.xyz*box+f*time-cameraPosition,box)-box*.5; float d=length(p); vec3 dir=normalize(f), side=normalize(cross(dir,p+vec3(.001)));
  p+=dir*(position.y-.5)*(.34+.3*at.w)+side*position.x*(.0011+d*.00042); a=(1.-smoothstep(9.,17.,d))*smoothstep(.6,2.,d)*(1.-abs(position.y-.5)*1.2); gl_Position=projectionMatrix*viewMatrix*vec4(p+cameraPosition,1.); }`,
      fragmentShader: "uniform vec3 tint; varying float a; void main(){ gl_FragColor=vec4(tint,a*.34);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}" });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; this.mesh.visible = false;
  }
  set(amount: number, windX: number, windZ: number, light: THREE.Color) { this.mesh.visible = amount > 0; this.geo.instanceCount = Math.round(N * (0.12 + 0.88 * amount)); this.u.fall.value.set(windX * 0.8, -6.5 - 2.5 * amount, windZ * 0.8); this.u.tint.value.copy(light).multiplyScalar(1.15); }
  tick(t: number) { this.u.time.value = t % 600; }
}
