/** Each step down draws about a quarter fewer pixels, and three are the most: below that the picture turns to mush. */
const STEP = 0.85, LEAST = STEP ** 3;

/**
 * Keeps the ride smooth by drawing fewer pixels when the computer cannot hold about 30 frames a second, and brings the
 * sharpness back once there is room for it: a step up takes at most 1.4 times as long, so from 42 it still holds 30. A rise that does not last makes it wait longer before the next try.
 */
export class Pace {
  /** Part of the full width and height that is drawn. */
  ratio = 1; fps = 60; private slow = 0; private easy = 0; private since = 1e9; private wait = 5; private age = 0;
  /** Takes the time since the last frame, in seconds. True when the size of the picture has to change. */
  tick(wall: number): boolean {
    this.fps += (1 / Math.max(wall, 0.001) - this.fps) * 0.05; this.age += wall; this.since += wall;
    if (this.age < 5) return false;   // the first seconds of a ride always stutter a little
    this.slow = this.fps < 29 ? this.slow + wall : 0; this.easy = this.fps > 42 ? this.easy + wall : 0;
    if (this.slow > 4 && this.ratio > LEAST) { if (this.since < 20) this.wait = Math.min(120, this.wait * 3); this.ratio = Math.max(LEAST, this.ratio * STEP); this.slow = this.easy = 0; return true; }
    if (this.easy > this.wait && this.ratio < 1) { this.ratio = Math.min(1, this.ratio / STEP + 1e-9); this.since = this.easy = this.slow = 0; return true; }
    return false;
  }
}
