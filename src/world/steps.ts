/** Work that can stop after every step, so that a course can be built while another is being ridden. */
export type Steps<T> = Generator<void, T, void>;

/** Does all of it at once. */
export function run<T>(work: Steps<T>): T { for (;;) { const q = work.next(); if (q.done) return q.value; } }

/** Does it a few milliseconds at a time, with a pause in between. */
export async function ease<T>(work: Steps<T>, pause: () => Promise<void>, budget = 5): Promise<T> {
  for (let from = performance.now(); ; ) { const q = work.next(); if (q.done) return q.value; if (performance.now() - from > budget) { await pause(); from = performance.now(); } }
}

/** One number for a square of a grid. */
export const square = (i: number, j: number) => i * 1e5 + j;

/** Remembers shapes that are the same on every course. */
export function keep<T>() { const had = new Map<string, T>(); return (name: string, make: () => T) => had.get(name) ?? had.set(name, make()).get(name)!; }

/** What a function made of steps ends up with. */
export type Made<F extends (...a: never[]) => Generator> = ReturnType<F> extends Generator<unknown, infer T> ? T : never;
