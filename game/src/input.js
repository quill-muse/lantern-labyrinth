// Lantern Labyrinth — keyboard and mouse input.
//
// Keyboard: arrows / WASD are tracked as a held set so holding a direction
// walks smoothly cell to cell; the most recently pressed direction wins,
// which makes cornering feel responsive. Enter/Space confirm, R restarts,
// M mutes, P or Esc pauses.
// Mouse: clicks are reported in canvas coordinates (the canvas is CSS-scaled
// to fit the window, so we convert through its bounding rect). The game
// decides whether a click hit a button or a maze cell (click-to-move).

const KEY_DIRS = {
  ArrowUp: 'N', KeyW: 'N',
  ArrowRight: 'E', KeyD: 'E',
  ArrowDown: 'S', KeyS: 'S',
  ArrowLeft: 'W', KeyA: 'W',
};

export class Input {
  constructor(canvas, handlers) {
    this.canvas = canvas;
    this.handlers = handlers;
    this.held = []; // direction letters, most recent last
    this.bind();
  }

  bind() {
    window.addEventListener('keydown', (ev) => {
      const dir = KEY_DIRS[ev.code];
      if (dir) {
        ev.preventDefault();
        if (!ev.repeat) {
          this.held = this.held.filter((d) => d !== dir);
          this.held.push(dir);
          this.handlers.onDirection?.(dir);
        }
        return;
      }
      if (ev.code === 'Enter' || ev.code === 'Space') {
        ev.preventDefault();
        if (!ev.repeat) this.handlers.onConfirm?.();
      } else if (ev.code === 'KeyR') {
        this.handlers.onRestart?.();
      } else if (ev.code === 'KeyM') {
        this.handlers.onMute?.();
      } else if (ev.code === 'KeyP' || ev.code === 'Escape') {
        this.handlers.onPause?.();
      }
    });

    window.addEventListener('keyup', (ev) => {
      const dir = KEY_DIRS[ev.code];
      if (dir) this.held = this.held.filter((d) => d !== dir);
    });

    window.addEventListener('blur', () => {
      this.held = [];
    });

    this.canvas.addEventListener('pointerdown', (ev) => {
      const rect = this.canvas.getBoundingClientRect();
      const x = ((ev.clientX - rect.left) / rect.width) * this.canvas.width;
      const y = ((ev.clientY - rect.top) / rect.height) * this.canvas.height;
      this.handlers.onClick?.(x, y);
    });
  }

  // The direction the player currently wants to walk, or null.
  wantedDir() {
    return this.held.length ? this.held[this.held.length - 1] : null;
  }

  clearHeld() {
    this.held = [];
  }
}
