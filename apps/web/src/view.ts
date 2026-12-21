// Draws the board as a squared exercise-book page and maps between screen and
// board points. Colours come from CSS variables, so the themes live in style.css.
import type { Game } from '@faritany/rules';

const MAX_STEP = 72;
const POP_MS = 220;

interface Ink {
  paper: string; grid: string; margin: string; edge: string; label: string; mark: string;
  ink: [string, string, string]; wash: [string, string, string];
}

export interface Marks {
  lastMove: boolean;
  coords: boolean;
  /** Numbers on the dots: none (the default), the last ten moves, or all. */
  numbers?: 'off' | 'recent' | 'all';
}

/** How many of the newest moves 'recent' numbers. */
const RECENT = 10;

export class View {
  /** CSS pixels between two neighbouring points. */
  private step = 20;
  /** Screen position of the top left point. */
  private ox = 0;
  private oy = 0;
  /** Point awaiting a second tap, or -1. */
  pending = -1;
  /** Point under the mouse, or -1. */
  hover = -1;
  /** A suggested move (Hint), or -1. */
  hint = -1;
  /** Points circled in the colour of the player to move (diagrams). */
  rings: number[] = [];
  marks: Marks = { lastMove: true, coords: false };
  /** May the board be turned a quarter, when that shows it larger? (Set before fit.) */
  autoTurn = false;
  /**
   * The board is shown turned a quarter anticlockwise: board column c, row r is drawn
   * at screen column r, screen row (columns - 1 - c). Records and coordinates keep
   * the board's own numbers.
   */
  private turned = false;
  private ink!: Ink;
  /** Animation of the newest dot and the captures it made. */
  private popAt = 0;
  private popPoint = -1;
  private popCaptures = 0;
  private frame = 0;

  constructor(private canvas: HTMLCanvasElement, private game: () => Game) {
    this.readInk();
  }

  /** Read the theme's colours again (after a theme change). */
  readInk(): void {
    const css = getComputedStyle(document.documentElement);
    const v = (name: string) => css.getPropertyValue(name).trim();
    this.ink = {
      paper: v('--paper'), grid: v('--grid'), margin: v('--margin'), edge: v('--page-edge'),
      label: v('--label'), mark: v('--mark'),
      ink: ['', v('--blue'), v('--red')], wash: ['', v('--blue-wash'), v('--red-wash')],
    };
  }

  private get width() { return this.game().options.width; }
  private get height() { return this.game().options.height; }
  /** Points across and down the screen. */
  private get cols() { return this.turned ? this.height : this.width; }
  private get rows() { return this.turned ? this.width : this.height; }
  /** Room around the page, in steps: enough for a finger at the edge, more for coordinates. */
  private get pad() { return this.marks.coords ? 1.6 : 0.75; }

  private fitStep(turned = this.turned): number {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const [c, r] = turned ? [this.height, this.width] : [this.width, this.height];
    return Math.min(w / (c - 1 + 2 * this.pad), h / (r - 1 + 2 * this.pad), MAX_STEP);
  }

  /** Whether the board is shown turned a quarter (see `turned`). */
  get isTurned(): boolean {
    return this.turned;
  }

  /** True when the whole page is on screen. */
  get fitted(): boolean {
    return this.step <= this.fitStep() + 0.01;
  }

  fit(): void {
    // Turned when that shows the page clearly larger, so that it does not flip back and forth.
    const upright = this.fitStep(false);
    this.turned = this.autoTurn && this.width !== this.height && this.fitStep(true) > upright * 1.08;
    this.step = this.fitStep();
    this.ox = (this.canvas.clientWidth - (this.cols - 1) * this.step) / 2;
    this.oy = (this.canvas.clientHeight - (this.rows - 1) * this.step) / 2;
    this.draw();
  }

  /** After the canvas changed size: fit again if the whole page was shown, else keep the zoom. */
  resized(): void {
    if (this.wasFitted) this.fit();
    else this.transform(0, 0, 1);
  }

  /** The whole page was shown at the last draw. */
  private wasFitted = true;

  /** Scale by `factor` keeping the screen point (x, y) still, then shift by (dx, dy). */
  transform(x: number, y: number, factor: number, dx = 0, dy = 0): void {
    const next = Math.max(this.fitStep(), Math.min(MAX_STEP, this.step * factor));
    const k = next / this.step;
    this.ox = x - (x - this.ox) * k + dx;
    this.oy = y - (y - this.oy) * k + dy;
    this.step = next;
    this.clamp();
    this.draw();
  }

  /** Zoom in or out around the centre of the screen. */
  zoom(factor: number): void {
    this.transform(this.canvas.clientWidth / 2, this.canvas.clientHeight / 2, factor);
  }

  /** Keep the page on screen: centred when smaller than the screen, else no gap at its edges. */
  private clamp(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const m = this.pad * this.step;
    const fitAxis = (o: number, n: number, size: number) => {
      const page = (n - 1) * this.step + 2 * m;
      if (page <= size) return (size - (n - 1) * this.step) / 2;
      return Math.min(m, Math.max(size - m - (n - 1) * this.step, o));
    };
    this.ox = fitAxis(this.ox, this.cols, w);
    this.oy = fitAxis(this.oy, this.rows, h);
  }

  /** Bring point `i` into view if it is near or past an edge of the screen. */
  reveal(i: number): void {
    const [x, y] = this.xy(i);
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const m = this.step * 2;
    let dx = 0;
    let dy = 0;
    if (x < m) dx = m - x; else if (x > w - m) dx = w - m - x;
    if (y < m) dy = m - y; else if (y > h - m) dy = h - m - y;
    if (dx || dy) this.transform(0, 0, 1, dx, dy);
  }

  get spacing(): number { return this.step; }

  /** The board point under a screen position, or -1. */
  pointAt(x: number, y: number): number {
    const sc = Math.round((x - this.ox) / this.step);
    const sr = Math.round((y - this.oy) / this.step);
    if (sc < 0 || sc >= this.cols || sr < 0 || sr >= this.rows) return -1;
    const [c, r] = this.turned ? [this.width - 1 - sr, sc] : [sc, sr];
    return r * this.width + c;
  }

  /** Screen column and row of board point `i`. */
  private grid(i: number): [number, number] {
    const c = i % this.width;
    const r = (i - c) / this.width;
    return this.turned ? [r, this.width - 1 - c] : [c, r];
  }

  private xy(i: number): [number, number] {
    const [sc, sr] = this.grid(i);
    return [this.ox + sc * this.step, this.oy + sr * this.step];
  }

  /** Animate the newest dot (and its captures, if any). */
  pop(point: number, captured: boolean): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.popAt = performance.now();
    this.popPoint = point;
    this.popCaptures = captured ? 1 : 0;
    cancelAnimationFrame(this.frame);
    const tick = () => {
      this.draw();
      if (performance.now() - this.popAt < POP_MS) this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  draw(): void {
    const canvas = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.wasFitted = this.fitted;
    ctx.clearRect(0, 0, w, h);
    const ink = this.ink;
    const g = this.game();
    const s = this.step;
    const right = this.ox + (this.cols - 1) * s;
    const bottom = this.oy + (this.rows - 1) * s;
    const m = this.pad * s;
    const t = Math.min(1, (performance.now() - this.popAt) / POP_MS);
    const easing = 1 - (1 - t) ** 3;

    // The page, its squares and the red margin line of an exercise book.
    ctx.fillStyle = ink.paper;
    ctx.shadowColor = ink.edge;
    ctx.shadowBlur = 12;
    ctx.fillRect(this.ox - m, this.oy - m, right - this.ox + 2 * m, bottom - this.oy + 2 * m);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = ink.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 0; c < this.cols; c++) {
      const x = Math.round(this.ox + c * s) + 0.5;
      ctx.moveTo(x, this.oy - m);
      ctx.lineTo(x, bottom + m);
    }
    for (let r = 0; r < this.rows; r++) {
      const y = Math.round(this.oy + r * s) + 0.5;
      ctx.moveTo(this.ox - m, y);
      ctx.lineTo(right + m, y);
    }
    ctx.stroke();
    ctx.strokeStyle = ink.margin;
    ctx.lineWidth = Math.max(1, s * 0.06);
    ctx.beginPath();
    const mx = this.ox - m * 0.55;
    ctx.moveTo(mx, this.oy - m);
    ctx.lineTo(mx, bottom + m);
    ctx.stroke();

    if (this.marks.coords) this.drawCoords(ctx);

    const captures = g.captures;
    captures.forEach((capture, k) => {
      const fresh = this.popCaptures && k === captures.length - 1 && t < 1;
      ctx.globalAlpha = fresh ? easing : 1;
      this.drawCapture(ctx, capture.points, capture.owner);
      ctx.globalAlpha = 1;
    });

    const radius = Math.max(2.2, s * 0.22);
    const dot = (i: number, r = radius) => {
      ctx.beginPath();
      ctx.arc(...this.xy(i), r, 0, 2 * Math.PI);
    };
    const last = g.moves.at(-1);
    g.dots.forEach((p, i) => {
      if (!p) return;
      const grow = i === this.popPoint && i === last && t < 1 ? 0.4 + 0.6 * easing + 0.25 * Math.sin(Math.PI * t) : 1;
      dot(i, radius * grow);
      ctx.fillStyle = ink.ink[p];
      ctx.fill();
    });

    if (this.marks.numbers && this.marks.numbers !== 'off') this.drawNumbers(ctx, g, radius);

    if (last !== undefined && this.marks.lastMove) {
      dot(last, radius + Math.max(2, s * 0.12));
      ctx.lineWidth = Math.max(1.5, s * 0.07);
      ctx.strokeStyle = ink.mark;
      ctx.stroke();
    }
    const ghost = (i: number, alpha: number) => {
      dot(i);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = ink.ink[g.turn];
      ctx.fill();
      ctx.globalAlpha = 1;
    };
    if (this.hover >= 0 && this.hover !== this.pending) ghost(this.hover, 0.3);
    if (this.hint >= 0 && !g.dots[this.hint]) {
      // The suggestion: a faint dot of the player to move in a solid ring.
      if (this.hint !== this.hover) ghost(this.hint, 0.35);
      dot(this.hint, Math.max(radius * 1.9, 10));
      ctx.lineWidth = Math.max(2, s * 0.08);
      ctx.strokeStyle = ink.mark;
      ctx.stroke();
    }
    for (const i of this.rings) {
      dot(i, Math.max(radius * 2, 9));
      ctx.lineWidth = 2;
      ctx.strokeStyle = ink.ink[g.turn];
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (this.pending >= 0) {
      ghost(this.pending, 0.55);
      // A ring around the point waiting for the second tap, easy to see under a finger.
      dot(this.pending, Math.max(radius * 2.2, 14));
      ctx.lineWidth = 2;
      ctx.strokeStyle = ink.ink[g.turn];
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  /**
   * The move number in each dot still on the board, in the dot's own colour turned
   * to paper: every move, or the last ten. Left out where the dots are too small to read.
   */
  private drawNumbers(ctx: CanvasRenderingContext2D, g: Game, radius: number): void {
    if (radius < 5) return;
    const from = this.marks.numbers === 'recent' ? Math.max(0, g.moves.length - RECENT) : 0;
    ctx.fillStyle = this.ink.paper;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let k = from; k < g.moves.length; k++) {
      const i = g.moves[k];
      if (!g.dots[i]) continue;
      const label = String(k + 1);
      // Three digits need a smaller size to stay inside the dot.
      const size = Math.min(radius * (label.length > 2 ? 0.95 : 1.25), 16);
      ctx.font = `600 ${size}px system-ui, sans-serif`;
      const [x, y] = this.xy(i);
      ctx.fillText(label, x, y + size * 0.05);
    }
  }

  /**
   * Board column numbers and row numbers along the top and left of the screen, every
   * fifth when crowded. On a turned board the rows run along the top and the columns
   * up the left side, keeping the board's own numbers.
   */
  private drawCoords(ctx: CanvasRenderingContext2D): void {
    const s = this.step;
    const every = s >= 22 ? 1 : s >= 12 ? 5 : 10;
    ctx.fillStyle = this.ink.label;
    ctx.font = `${Math.max(9, Math.min(13, s * 0.45))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // The board's number shown at screen column sc / screen row sr.
    const top = (sc: number) => sc + 1;
    const left = (sr: number) => (this.turned ? this.width - sr : sr + 1);
    for (let sc = 0; sc < this.cols; sc++) {
      const n = top(sc);
      if (n % every && n !== 1) continue;
      ctx.fillText(String(n), this.ox + sc * s, this.oy - s * 0.95);
    }
    ctx.textAlign = 'right';
    for (let sr = 0; sr < this.rows; sr++) {
      const n = left(sr);
      if (n % every && n !== 1) continue;
      ctx.fillText(String(n), this.ox - s * 0.75, this.oy + sr * s);
    }
  }

  /**
   * Pencil shading over a captured area, like the logo: strokes rising gently to
   * the right, about four to a square. Left out when the squares are too small.
   */
  private hatch(ctx: CanvasRenderingContext2D, area: Path2D, points: number[], owner: number): void {
    const s = this.step;
    if (s < 10) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const i of points) {
      const [x, y] = this.xy(i);
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    // The wall is one square outside the inside points.
    x0 -= s; y0 -= s; x1 += s; y1 += s;
    const slope = 0.45;
    const gap = s * 0.25 * Math.hypot(slope, 1);
    ctx.save();
    ctx.clip(area);
    ctx.strokeStyle = this.ink.ink[owner];
    ctx.globalAlpha *= 0.4;
    ctx.lineWidth = Math.max(1, s * 0.06);
    ctx.lineCap = 'round';
    ctx.beginPath();
    // Lines y = c - slope * x, c running over the box, aligned to the board so they don't shift on scroll.
    const c0 = slope * x0 + y0, c1 = slope * x1 + y1;
    const base = slope * this.ox + this.oy;
    for (let c = base + Math.ceil((c0 - base) / gap) * gap; c <= c1; c += gap) {
      ctx.moveTo(x0, c - slope * x0);
      ctx.lineTo(x1, c - slope * x1);
    }
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Each grid square with a corner inside the capture contributes the shape
   * spanned by its inside and wall corners. The outline of the union is the wall.
   */
  private drawCapture(ctx: CanvasRenderingContext2D, points: number[], owner: number): void {
    const W = this.width;
    const inside = new Set(points);
    const wall = new Set<number>();
    for (const i of points) {
      for (const j of [i - 1, i + 1, i - W, i + W]) if (!inside.has(j)) wall.add(j);
    }
    const squares = new Set<number>();
    for (const i of points) for (const j of [i, i - 1, i - W, i - W - 1]) squares.add(j);

    const edges = new Map<string, [number, number]>();
    const area = new Path2D();
    for (const t of squares) {
      const corners = [t, t + 1, t + W + 1, t + W].filter((i) => inside.has(i) || wall.has(i));
      if (corners.length < 3) continue;
      corners.forEach((a, k) => {
        const [x, y] = this.xy(a);
        if (k === 0) area.moveTo(x, y);
        else area.lineTo(x, y);
        const b = corners[(k + 1) % corners.length];
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        // A side shared by two shapes is inside the area, not on its outline.
        if (!edges.delete(key)) edges.set(key, [a, b]);
      });
      area.closePath();
    }
    ctx.fillStyle = this.ink.wash[owner];
    ctx.fill(area);
    this.hatch(ctx, area, points, owner);

    ctx.strokeStyle = this.ink.ink[owner];
    ctx.lineWidth = Math.max(1.5, this.step * 0.1);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const [a, b] of edges.values()) {
      ctx.moveTo(...this.xy(a));
      ctx.lineTo(...this.xy(b));
    }
    ctx.stroke();
  }
}
