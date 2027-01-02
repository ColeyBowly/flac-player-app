/** How finely a painted scene can be drawn without falling behind: 1 is every pixel of the screen. */
export class Pace {
  fine = 1; private slow = 0; private smooth = 0; private wait = 20000;
  /** Takes the time since the last picture, in ms. True when the size has to change. */
  see(gap: number, settled: boolean) {
    // A minimized window is only drawn now and then. That is a pause and not a slow PC, so it starts afresh.
    if (gap > 400) { const was = this.fine; this.fine = 1; this.slow = this.smooth = 0; return was < 1; }
    if (!settled) return false;
    this.slow = Math.max(0, this.slow + (gap > 24 ? gap : -gap * 2)); this.smooth = this.slow > 200 ? 0 : this.smooth + gap;
    if (this.slow > 900 && this.fine > .4) { this.fine *= .7; this.slow = this.smooth = 0; this.wait = Math.min(this.wait * 2, 600000); return true; }
    // After a smooth while it tries the next size up, and waits longer each time that turns out too much.
    if (this.fine < 1 && this.smooth > this.wait) { this.fine = Math.min(1, this.fine / .7); this.smooth = 0; return true; }
    return false;
  }
}
