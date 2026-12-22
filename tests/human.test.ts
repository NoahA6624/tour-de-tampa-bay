import { describe, expect, it } from "vitest";
import { bodyGeometry, handGeometry, headGeometry, roadHelmet, shoeGeometry, spectator, ttHelmet } from "../src/world/human";

describe("sculpted meshes", () => {
  for (const [name, f] of Object.entries({ body: bodyGeometry, head: () => headGeometry(), road: roadHelmet, tt: ttHelmet, shoe: shoeGeometry, hand: handGeometry, fan: () => spectator(0) })) it(`${name} is closed, finite and outward facing`, () => {
    const t = performance.now(), g = f(), p = g.attributes.position, n = g.attributes.normal, ix = g.index!; console.log(name, p.count, "verts", Math.round(performance.now() - t), "ms");
    expect([...(p.array as Float32Array)].every(Number.isFinite)).toBe(true);
    const edges = new Map<string, number>(); let agree = 0;
    for (let i = 0; i < ix.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => ix.getX(i + k)); for (const [u, v] of [[a, b], [b, c], [c, a]]) { const k = u < v ? `${u},${v}` : `${v},${u}`; edges.set(k, (edges.get(k) ?? 0) + 1); }
      const q = (k: number) => [p.getX(k), p.getY(k), p.getZ(k)], [A, B, C] = [q(a), q(b), q(c)], e = B.map((v, k) => v - A[k]), d = C.map((v, k) => v - A[k]), N = [e[1] * d[2] - e[2] * d[1], e[2] * d[0] - e[0] * d[2], e[0] * d[1] - e[1] * d[0]];
      if (N[0] * n.getX(a) + N[1] * n.getY(a) + N[2] * n.getZ(a) >= 0) agree++;
    }
    expect([...edges.values()].filter((v) => v === 1).length).toBe(0);
    expect(agree / (ix.count / 3)).toBeGreaterThan(0.95);
  });
});
