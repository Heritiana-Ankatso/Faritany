// Draws the board as a squared page and maps between screen and board points.
import type { Game } from '@faritany/rules';

const INK = ['', '#1e46b4', '#c0262c'];
const WASH = ['', 'rgba(30,70,180,0.18)', 'rgba(192,38,44,0.18)'];
const MAX_STEP = 64;

export class View {
  /** CSS pixels between two neighbouring points. */
  private step = 20;
  /** Screen position of the top left point. */
  private ox = 0;
  private oy = 0;
  /** Point awaiting a second tap, or -1. */
  pending = -1;

  constructor(private canvas: HTMLCanvasElement, private game: () => Game) {}

  private get cols() { return this.game().options.width; }
  private get rows() { return this.game().options.height; }

  private fitStep(): number {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    return Math.min(w / (this.cols + 1), h / (this.rows + 1), MAX_STEP);
  }

  fit(): void {
    this.step = this.fitStep();
    this.ox = (this.canvas.clientWidth - (this.cols - 1) * this.step) / 2;
    this.oy = (this.canvas.clientHeight - (this.rows - 1) * this.step) / 2;
    this.draw();
  }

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

  /** Keep at least the middle of the screen on the page. */
  private clamp(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    this.ox = Math.min(w / 2, Math.max(w / 2 - (this.cols - 1) * this.step, this.ox));
    this.oy = Math.min(h / 2, Math.max(h / 2 - (this.rows - 1) * this.step, this.oy));
  }

  get spacing(): number { return this.step; }

  /** The board point under a screen position, or -1. */
  pointAt(x: number, y: number): number {
    const c = Math.round((x - this.ox) / this.step);
    const r = Math.round((y - this.oy) / this.step);
    return c >= 0 && c < this.cols && r >= 0 && r < this.rows ? r * this.cols + c : -1;
  }

  private xy(i: number): [number, number] {
    const c = i % this.cols;
    return [this.ox + c * this.step, this.oy + ((i - c) / this.cols) * this.step];
  }

  draw(): void {
    const canvas = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);

    const s = this.step;
    const right = this.ox + (this.cols - 1) * s;
    const bottom = this.oy + (this.rows - 1) * s;
    ctx.fillStyle = '#fdfcf7';
    ctx.fillRect(this.ox - s / 2, this.oy - s / 2, right - this.ox + s, bottom - this.oy + s);
    ctx.strokeStyle = '#b9cbe0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 0; c < this.cols; c++) {
      ctx.moveTo(this.ox + c * s, this.oy);
      ctx.lineTo(this.ox + c * s, bottom);
    }
    for (let r = 0; r < this.rows; r++) {
      ctx.moveTo(this.ox, this.oy + r * s);
      ctx.lineTo(right, this.oy + r * s);
    }
    ctx.stroke();

    const g = this.game();
    for (const capture of g.captures) this.drawCapture(ctx, capture.points, capture.owner);

    const radius = Math.max(2, s * 0.22);
    const dot = (i: number) => {
      ctx.beginPath();
      ctx.arc(...this.xy(i), radius, 0, 2 * Math.PI);
    };
    g.dots.forEach((p, i) => {
      if (!p) return;
      dot(i);
      ctx.fillStyle = INK[p];
      ctx.fill();
    });

    const last = g.moves.at(-1);
    if (last !== undefined) {
      dot(last);
      ctx.lineWidth = Math.max(1, s * 0.08);
      ctx.strokeStyle = '#1d2430';
      ctx.stroke();
    }
    if (this.pending >= 0) {
      dot(this.pending);
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = INK[g.turn];
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  /**
   * Each grid square with a corner inside the capture contributes the shape
   * spanned by its inside and wall corners. The outline of the union is the wall.
   */
  private drawCapture(ctx: CanvasRenderingContext2D, points: number[], owner: number): void {
    const W = this.cols;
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
    ctx.fillStyle = WASH[owner];
    ctx.fill(area);

    ctx.strokeStyle = INK[owner];
    ctx.lineWidth = Math.max(1.5, this.step * 0.1);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [a, b] of edges.values()) {
      ctx.moveTo(...this.xy(a));
      ctx.lineTo(...this.xy(b));
    }
    ctx.stroke();
  }
}
