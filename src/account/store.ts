/** What the game keeps in the browser. Signed in, a rider has a set of keys of their own, so the browser's own copy is never touched. */
let scope = ""; const memory = new Map<string, string>();
/** Told about every change made while signed in. */
let changed: () => void = () => {};
export const store = {
  get(key: string): string | null { return memory.get(scope + key) ?? localStorage.getItem(scope + key); },
  /** Throws when the browser has no room, like localStorage itself. */
  set(key: string, value: string) { if (scope && value !== this.get(key)) changed(); localStorage.setItem(scope + key, value); memory.delete(scope + key); },
  /** Saves without passing the change on. What does not fit is kept until the page closes. */
  quiet(key: string, value: string, aside = false) { if (aside) { memory.set(scope + key, value); return; } try { localStorage.setItem(scope + key, value); memory.delete(scope + key); } catch { memory.set(scope + key, value); } },
  /** Something of this rider did not fit in the browser. */
  get spilled() { return [...memory.keys()].some((k) => k.startsWith(scope) && !k.endsWith("/base")); },
  remove(key: string) { memory.delete(scope + key); localStorage.removeItem(scope + key); },
  json<T>(key: string, other: T): T { try { return JSON.parse(this.get(key) ?? "null") ?? other; } catch { return other; } },
  /** Drops the note of what the login held. After that nothing missing here counts as deleted. */
  forget() { if (scope) this.remove("base"); },
  /** Switches to a rider's own keys, or back to the browser's own with an empty id. */
  use(id: string) { scope = id ? `totb-login-${id}/` : ""; },
  get signedIn() { return !!scope; },
  onChange(f: () => void) { changed = f; },
};
