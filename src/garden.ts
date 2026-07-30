/**
 * Flower Wand — garden simulation.
 * Flowers bloom along the path of the wand, sway, and can be scattered
 * into drifting petals when the hand opens.
 */

export type Vec = { x: number; y: number };

type Flower = {
  x: number;
  y: number;
  size: number;
  petals: number;
  hue: number;
  sat: number;
  light: number;
  angle: number;
  born: number;
  grow: number; // 0..1
  sway: number;
  swaySpeed: number;
  stem: number;
  stemAngle: number;
  scattered: boolean;
};

type Petal = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  size: number;
  hue: number;
  sat: number;
  light: number;
  life: number;
  maxLife: number;
};

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  hue: number;
};

const PALETTE: Array<[number, number, number]> = [
  [348, 72, 74], // rose
  [12, 78, 70], // coral
  [40, 82, 70], // marigold
  [286, 45, 74], // lilac
  [200, 55, 74], // cornflower
  [330, 55, 82], // blush
  [58, 70, 78], // buttercup
];

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(arr: T[]) => arr[(Math.random() * arr.length) | 0];
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class Garden {
  private flowers: Flower[] = [];
  private petals: Petal[] = [];
  private sparks: Spark[] = [];
  private trail: Array<Vec & { t: number }> = [];
  private last: Vec | null = null;
  private distSinceFlower = 0;
  private time = 0;

  get flowerCount() {
    return this.flowers.filter((f) => !f.scattered).length;
  }

  reset() {
    this.flowers = [];
    this.petals = [];
    this.sparks = [];
    this.trail = [];
    this.last = null;
  }

  /** Move the wand tip. `drawing` decides whether flowers are planted. */
  move(p: Vec, drawing: boolean, now: number) {
    this.trail.push({ x: p.x, y: p.y, t: now });
    if (this.trail.length > 26) this.trail.shift();

    if (!this.last) {
      this.last = p;
      return;
    }
    const dx = p.x - this.last.x;
    const dy = p.y - this.last.y;
    const d = Math.hypot(dx, dy);
    this.last = p;

    if (!drawing) return;

    // sparkles follow the tip while drawing
    if (Math.random() < 0.7) {
      this.sparks.push({
        x: p.x + rand(-6, 6),
        y: p.y + rand(-6, 6),
        vx: rand(-0.4, 0.4) + dx * 0.05,
        vy: rand(-0.6, 0.1) + dy * 0.05,
        life: 0,
        maxLife: rand(500, 1100),
        size: rand(0.8, 2.4),
        hue: rand(40, 130),
      });
    }

    this.distSinceFlower += d;
    const gap = 46;
    if (this.distSinceFlower > gap && this.flowers.length < 420) {
      this.distSinceFlower = 0;
      this.plant(p.x + rand(-8, 8), p.y + rand(-8, 8), now, Math.atan2(dy, dx));
    }
  }

  lift() {
    this.last = null;
    this.distSinceFlower = 0;
  }

  plant(x: number, y: number, now: number, dir = 0) {
    const [hue, sat, light] = pick(PALETTE);
    this.flowers.push({
      x,
      y,
      size: rand(11, 22),
      petals: 5 + ((Math.random() * 4) | 0),
      hue: hue + rand(-8, 8),
      sat: sat + rand(-8, 8),
      light: light + rand(-6, 6),
      angle: rand(0, Math.PI * 2),
      born: now,
      grow: 0,
      sway: rand(0, Math.PI * 2),
      swaySpeed: rand(0.0006, 0.0014),
      stem: rand(26, 60),
      stemAngle: dir + Math.PI / 2 + rand(-0.5, 0.5),
      scattered: false,
    });
  }

  /** Open hand: blow every bloom apart into drifting petals. */
  scatter(origin?: Vec) {
    let any = false;
    for (const f of this.flowers) {
      if (f.scattered || f.grow < 0.12) continue;
      f.scattered = true;
      any = true;
      const push = origin
        ? Math.atan2(f.y - origin.y, f.x - origin.x)
        : rand(0, Math.PI * 2);
      for (let i = 0; i < f.petals + 2; i++) {
        const a = push + rand(-1.1, 1.1);
        const sp = rand(1.2, 5.2) * (0.6 + f.grow);
        this.petals.push({
          x: f.x + Math.cos(a) * f.size * 0.5,
          y: f.y + Math.sin(a) * f.size * 0.5,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - rand(0.2, 1.2),
          rot: rand(0, Math.PI * 2),
          vrot: rand(-0.08, 0.08),
          size: f.size * rand(0.42, 0.68),
          hue: f.hue,
          sat: f.sat,
          light: f.light,
          life: 0,
          maxLife: rand(2600, 5200),
        });
      }
    }
    if (any) this.flowers = this.flowers.filter((f) => !f.scattered);
    return any;
  }

  update(dt: number) {
    this.time += dt;
    const d = Math.min(dt, 48);

    for (const f of this.flowers) {
      if (f.grow < 1) f.grow = clamp(f.grow + d / 620, 0, 1);
      f.sway += f.swaySpeed * d;
    }

    for (const p of this.petals) {
      p.life += d;
      p.vy += 0.014 * d * 0.06;
      p.vx += Math.sin((this.time + p.y) * 0.0012) * 0.02;
      p.vx *= 0.995;
      p.vy *= 0.996;
      p.x += p.vx * d * 0.06;
      p.y += p.vy * d * 0.06;
      p.rot += p.vrot * d * 0.06;
    }
    this.petals = this.petals.filter((p) => p.life < p.maxLife);

    for (const s of this.sparks) {
      s.life += d;
      s.x += s.vx * d * 0.06;
      s.y += s.vy * d * 0.06;
      s.vy += 0.004 * d * 0.06;
    }
    this.sparks = this.sparks.filter((s) => s.life < s.maxLife);
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number, tip: Vec | null, active: boolean) {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // --- drifting petals (behind) ---
    for (const p of this.petals) {
      const k = p.life / p.maxLife;
      const alpha = k < 0.12 ? k / 0.12 : 1 - (k - 0.12) / 0.88;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = clamp(alpha, 0, 1) * 0.9;
      ctx.fillStyle = `hsl(${p.hue} ${p.sat}% ${p.light}%)`;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size * 0.5, p.size * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // --- stems ---
    ctx.globalAlpha = 1;
    for (const f of this.flowers) {
      if (f.grow <= 0.02) continue;
      const sway = Math.sin(f.sway) * 5 * f.grow;
      const len = f.stem * f.grow;
      const bx = f.x + Math.cos(f.stemAngle) * len;
      const by = f.y + Math.sin(f.stemAngle) * len;
      ctx.strokeStyle = `hsla(128, 34%, 42%, ${0.5 * f.grow})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.quadraticCurveTo((bx + f.x) / 2 + sway, (by + f.y) / 2, f.x + sway * 0.4, f.y);
      ctx.stroke();

      // a leaf
      if (f.grow > 0.5) {
        const mx = (bx + f.x) / 2 + sway * 0.5;
        const my = (by + f.y) / 2;
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(f.stemAngle + 1.1);
        ctx.globalAlpha = 0.42 * f.grow;
        ctx.fillStyle = 'hsl(128, 32%, 44%)';
        ctx.beginPath();
        ctx.ellipse(0, 0, f.size * 0.5, f.size * 0.18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.globalAlpha = 1;
      }
    }

    // --- blooms ---
    for (const f of this.flowers) {
      if (f.grow <= 0.02) continue;
      const sway = Math.sin(f.sway) * 5 * f.grow;
      const s = f.size * (0.2 + 0.8 * easeOutBack(f.grow));
      ctx.save();
      ctx.translate(f.x + sway * 0.4, f.y);
      ctx.rotate(f.angle + Math.sin(f.sway) * 0.06);

      // soft halo
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 2.1);
      g.addColorStop(0, `hsla(${f.hue}, ${f.sat}%, ${f.light}%, 0.28)`);
      g.addColorStop(1, `hsla(${f.hue}, ${f.sat}%, ${f.light}%, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, s * 2.1, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < f.petals; i++) {
        const a = (i / f.petals) * Math.PI * 2;
        ctx.save();
        ctx.rotate(a);
        ctx.fillStyle = `hsl(${f.hue} ${f.sat}% ${f.light}%)`;
        ctx.beginPath();
        ctx.ellipse(s * 0.56, 0, s * 0.56, s * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `hsla(${f.hue}, ${f.sat}%, ${Math.min(96, f.light + 16)}%, 0.55)`;
        ctx.beginPath();
        ctx.ellipse(s * 0.46, -s * 0.06, s * 0.34, s * 0.14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.fillStyle = `hsl(46 82% ${62 + Math.sin(f.sway) * 4}%)`;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'hsla(38, 70%, 38%, 0.5)';
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // --- sparks ---
    ctx.globalCompositeOperation = 'lighter';
    for (const s of this.sparks) {
      const k = 1 - s.life / s.maxLife;
      ctx.globalAlpha = k * 0.8;
      ctx.fillStyle = `hsl(${s.hue} 70% 78%)`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // --- wand trail + tip ---
    if (tip) {
      if (this.trail.length > 1) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = active ? 'hsla(96, 60%, 78%, 0.5)' : 'hsla(42, 35%, 93%, 0.16)';
        ctx.lineWidth = active ? 3 : 1.5;
        ctx.beginPath();
        ctx.moveTo(this.trail[0].x, this.trail[0].y);
        for (let i = 1; i < this.trail.length; i++) {
          const a = this.trail[i - 1];
          const b = this.trail[i];
          ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
        }
        ctx.stroke();
      }
      const r = active ? 15 : 9;
      const gg = ctx.createRadialGradient(tip.x, tip.y, 0, tip.x, tip.y, r * 2.6);
      gg.addColorStop(0, active ? 'rgba(214, 255, 214, 0.85)' : 'rgba(243, 239, 230, 0.4)');
      gg.addColorStop(1, 'rgba(243, 239, 230, 0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, r * 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.restore();
  }
}

function easeOutBack(x: number) {
  const c1 = 1.4;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}
