interface ScorePopup {
  x: number;
  y: number;
  text: string;
  life: number;
  maxLife: number;
  color: string;
}

interface Callout {
  text: string;
  kind: "chain" | "power" | "combo";
  life: number;
  maxLife: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  rot: number;      // 그림 입자의 방향(라디안)
  spin: number;     // 틱마다 도는 각
  shape: number;    // 0 = 꽃잎 조각, 1 = 작은 별 (시트의 입자 칸)
}

// 시트의 여러 장을 차례로 보여 주는 한 번짜리 이펙트(꽃잎 터짐, 반짝임).
interface SpriteAnim {
  kind: "burst" | "sparkle";
  x: number;
  y: number;
  color: string;
  size: number;     // 화면에 그리는 한 변(논리 픽셀)
  age: number;      // 지난 틱. 보여 줄 장 = floor(age / TICKS_PER_FRAME)
}

class Effects {
  static popups: ScorePopup[] = [];
  static callouts: Callout[] = [];
  static particles: Particle[] = [];
  static anims: SpriteAnim[] = [];

  static readonly MAX_POPUPS = 8;
  static readonly MAX_PARTICLES = 80;
  static readonly MAX_CALLOUTS = 3;
  static readonly MAX_ANIMS = 24;
  static readonly ANIM_FRAMES = 8;        // 시트에 그려 둔 장 수(터짐·반짝임 모두 8장)
  static readonly TICKS_PER_FRAME = 2;    // 한 장을 두 틱(60ms) 보여 준다 → 한 번에 0.48초

  // Pastel particle colors keyed by Leaf.color() index 1..7.
  private static readonly PARTICLE_COLOR: ReadonlyArray<string> = [
    "#FFFFFF", // 0 unused
    "#FFFFFF", // 1 white
    "#FFB6C1", // 2 pink
    "#B3B3FF", // 3 purple
    "#87CEEB", // 4 sky
    "#FFE94D", // 5 yellow
    "#90EE90", // 6 green
    "#FFA559", // 7 orange (used at high puzzle levels)
  ];

  static colorFor(idx: number): string {
    return Effects.PARTICLE_COLOR[idx] ?? "#FFFFFF";
  }

  static popScore(x: number, y: number, value: number, color: string = "#3a2a18"): void {
    if (value <= 0) return;
    if (Effects.popups.length >= Effects.MAX_POPUPS) Effects.popups.shift();
    Effects.popups.push({
      x,
      y,
      text: "+" + value,
      life: 32,
      maxLife: 32,
      color,
    });
  }

  static callout(text: string, kind: "chain" | "power" | "combo"): void {
    if (Effects.callouts.length >= Effects.MAX_CALLOUTS) Effects.callouts.shift();
    Effects.callouts.push({
      text,
      kind,
      life: 60,
      maxLife: 60,
    });
  }

  // 지금 보여 줄 장(0..ANIM_FRAMES-1).
  static animFrame(a: SpriteAnim): number {
    return Math.min(Effects.ANIM_FRAMES - 1, Math.floor(a.age / Effects.TICKS_PER_FRAME));
  }

  private static anim(kind: "burst" | "sparkle", x: number, y: number, color: string, size: number): void {
    if (Effects.anims.length >= Effects.MAX_ANIMS) Effects.anims.shift();
    Effects.anims.push({ kind, x, y, color, size, age: 0 });
  }

  // 반짝임 한 번(꽃을 비웠을 때, 별을 얻었을 때, 황금 꽃잎이 나타날 때).
  static sparkle(x: number, y: number, color: string = "#FFFFFF", size: number = 44): void {
    Effects.anim("sparkle", x, y, color, size);
  }

  static burst(x: number, y: number, color: string, count: number = 7): void {
    Effects.anim("burst", x, y, color, 58);
    for (let i = 0; i < count; i++) {
      if (Effects.particles.length >= Effects.MAX_PARTICLES) Effects.particles.shift();
      const angle = Math.random() * Math.PI * 2;
      const speed = 1 + Math.random() * 2.5;
      Effects.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.6,
        life: 18,
        maxLife: 18,
        color,
        size: 2 + Math.random() * 2,
        rot: angle,
        spin: (Math.random() - 0.5) * 0.6,
        shape: i % 3 === 2 ? 1 : 0,       // 셋 중 하나는 별, 나머지는 꽃잎 조각
      });
    }
  }

  static tick(): void {
    for (let i = Effects.popups.length - 1; i >= 0; i--) {
      const p = Effects.popups[i];
      p.y -= 0.9;
      p.life--;
      if (p.life <= 0) Effects.popups.splice(i, 1);
    }
    for (let i = Effects.callouts.length - 1; i >= 0; i--) {
      const c = Effects.callouts[i];
      c.life--;
      if (c.life <= 0) Effects.callouts.splice(i, 1);
    }
    for (let i = Effects.particles.length - 1; i >= 0; i--) {
      const p = Effects.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.18;
      p.vx *= 0.97;
      p.rot += p.spin;
      p.life--;
      if (p.life <= 0) Effects.particles.splice(i, 1);
    }
    const animTicks = Effects.ANIM_FRAMES * Effects.TICKS_PER_FRAME;
    for (let i = Effects.anims.length - 1; i >= 0; i--) {
      if (++Effects.anims[i].age >= animTicks) Effects.anims.splice(i, 1);
    }
  }

  static reset(): void {
    Effects.popups = [];
    Effects.callouts = [];
    Effects.particles = [];
    Effects.anims = [];
  }
}
