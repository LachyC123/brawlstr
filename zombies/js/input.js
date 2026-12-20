// Keyboard and pointer-locked mouse state.
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.justPressed = new Set();
    this.mx = 0; this.my = 0;
    this.mouseHeld = false;
    this.mouseHit = false;
    this.locked = false;

    addEventListener('keydown', (e) => {
      if (!this.keys.has(e.code)) this.justPressed.add(e.code);
      this.keys.add(e.code);
      if (this.locked && ['Space', 'Tab'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.mx += e.movementX;
      this.my += e.movementY;
    });
    addEventListener('mousedown', (e) => {
      if (e.button !== 0 || !this.locked) return;
      this.mouseHeld = true;
      this.mouseHit = true;
    });
    addEventListener('mouseup', () => { this.mouseHeld = false; });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (this.onLockChange) this.onLockChange(this.locked);
    });
  }

  lock() {
    const p = this.canvas.requestPointerLock?.();
    if (p && p.catch) p.catch(() => {});
  }

  down(code) { return this.keys.has(code); }
  pressed(code) { return this.justPressed.has(code); }
  mousePressed() { return this.mouseHit; }

  consumeMouse() {
    const m = { x: this.mx, y: this.my };
    this.mx = 0; this.my = 0;
    return m;
  }

  endFrame() {
    this.justPressed.clear();
    this.mouseHit = false;
  }
}
