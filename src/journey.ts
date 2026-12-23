import type { Roam } from "./sim/roam";
import { Network, type NetworkData } from "./sim/network";
import type { Ride } from "./sim/ride";
import { MODULE } from "./world/links";
import { loadCourse, type CourseFiles, type Place, type World } from "./world/world";

/** How far past the end of the map the change happens: out of sight of both mouths. */
const CHANGE = 150;

/** Side streets and ways out of a course, or null when it has none. */
export async function loadNetwork(course: CourseFiles["course"], id: string): Promise<Network | null> {
  const r = await fetch(`courses/${id}/network.json`); if (!r.ok || r.headers.get("content-type")?.includes("html")) return null;
  return new Network((await r.json()) as NetworkData, course);
}

interface Next { to: string; files?: CourseFiles; net?: Network; place?: Place; failed?: boolean; dropped?: boolean }
/** Follows a free ride from course to course: the next one loads while the rider is in the tunnel or on the bridge. */
export class Journey {
  private next: Next | null = null; private tried = 0;
  constructor(readonly world: World, readonly ride: Ride, readonly roam: Roam, public id: string, readonly crossed: (id: string) => void) {}

  tick(now = performance.now()) {
    const { roam, world } = this, s = this.ride.player.s, out = roam.leaving(s), n = this.next;
    if (!out) { if (n && !roam.arriving(s)) this.drop(); return; }
    if (n?.failed && now - this.tried > 5000) this.next = null;
    if (!this.next || this.next.to !== out.portal.to) { this.drop(); this.tried = now; void this.load(this.next = { to: out.portal.to }); return; }
    if (!n?.place || !n.net || !n.files) return;
    const back = n.net.portals.find((p) => p.to === this.id)!, q = back.street;
    if (!world.ready(n.place, q.x[q.n - 1], q.z[q.n - 1]) || out.past < CHANGE) return;
    const shift = roam.cross(s, n.files.course, n.net, back, MODULE[back.kind], CHANGE);
    this.ride.place();
    this.next = null; this.id = n.to; world.enter(n.place, shift); this.crossed(n.to);
  }

  private async load(n: Next) {
    // A pause lets a frame through between steps, and in a hidden tab there are no frames to wait for.
    const pause = () => new Promise<void>((r) => { if (document.hidden) setTimeout(r, 0); else requestAnimationFrame(() => setTimeout(r, 0)); });
    try {
      n.files = await loadCourse(n.to, () => {}); if (n.dropped) return; await pause();
      const net = await loadNetwork(n.files.course, n.to); if (!net?.portals.some((p) => p.to === this.id)) throw new Error(`${n.to} has no road back to ${this.id}`);
      n.net = net; if (n.dropped) return; const place = await this.world.build(n.files, net, pause); if (n.dropped) this.world.discard(place); else n.place = place;
    } catch (e) { console.error(e); n.failed = true; }
  }
  private drop() { const n = this.next; if (!n) return; n.dropped = true; if (n.place) this.world.discard(n.place); this.next = null; }
}
