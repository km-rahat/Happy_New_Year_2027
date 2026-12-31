import { createMoonSprite, generateCityScene, traceBuildingPath } from './cityGenerator';
import { SoundEngine } from './sound';
import { drawTrackedText, sampleMessageTitle, TITLE_FONT_FAMILY } from './textSampler';
import type {
  Building,
  CitySceneData,
  EngineCallbacks,
  FireworkSizeTier,
  LightFlash,
  Particle,
  RGB,
  Rocket,
  ScenePhase,
  ShellType,
  SkyLantern,
  SmokeWisp,
  ShockwaveRing,
  TextPoint,
  TitleEdgeSparkle,
  TitleLayout,
} from './types';

// 9 clearly distinct pyrotechnic colors (rotated via shuffled deck so consecutive shells never match)
const VIVID_PALETTE: readonly { name: string; primary: RGB; accent: RGB }[] = [
  { name: 'crimson', primary: { r: 236, g: 58, b: 68 }, accent: { r: 255, g: 196, b: 192 } },
  { name: 'goldenAmber', primary: { r: 246, g: 198, b: 78 }, accent: { r: 255, g: 240, b: 196 } },
  { name: 'emerald', primary: { r: 54, g: 204, b: 122 }, accent: { r: 198, g: 248, b: 214 } },
  { name: 'turquoise', primary: { r: 52, g: 212, b: 204 }, accent: { r: 196, g: 248, b: 246 } },
  { name: 'sapphire', primary: { r: 72, g: 140, b: 246 }, accent: { r: 202, g: 224, b: 255 } },
  { name: 'violet', primary: { r: 168, g: 108, b: 240 }, accent: { r: 228, g: 206, b: 255 } },
  { name: 'rosePink', primary: { r: 240, g: 112, b: 168 }, accent: { r: 255, g: 214, b: 232 } },
  { name: 'silverWhite', primary: { r: 226, g: 234, b: 246 }, accent: { r: 252, g: 252, b: 255 } },
  { name: 'orange', primary: { r: 246, g: 132, b: 54 }, accent: { r: 255, g: 218, b: 178 } },
];

// Authentic warm orange, red, and yellow fanush paper lantern tones
const LANTERN_TONES: readonly { top: string; mid: string; low: string; glow: RGB }[] = [
  { top: 'rgba(214, 96, 48,', mid: 'rgba(242, 152, 62,', low: 'rgba(255, 224, 152,', glow: { r: 248, g: 158, b: 72 } }, // warm orange
  { top: 'rgba(196, 62, 46,', mid: 'rgba(232, 108, 62,', low: 'rgba(255, 206, 138,', glow: { r: 238, g: 118, b: 68 } }, // red-orange
  { top: 'rgba(222, 146, 48,', mid: 'rgba(248, 198, 78,', low: 'rgba(255, 240, 178,', glow: { r: 250, g: 204, b: 92 } }, // saffron yellow
  { top: 'rgba(176, 48, 42,', mid: 'rgba(218, 86, 56,', low: 'rgba(252, 192, 126,', glow: { r: 226, g: 96, b: 62 } },  // deep vermilion red
  { top: 'rgba(226, 124, 42,', mid: 'rgba(248, 178, 68,', low: 'rgba(255, 232, 162,', glow: { r: 248, g: 184, b: 78 } }, // amber gold
];

const HERO_GOLD: RGB = { r: 246, g: 218, b: 154 };
const HERO_IVORY: RGB = { r: 252, g: 244, b: 225 };
const WILLOW_GOLD: RGB = { r: 238, g: 190, b: 102 };
const WILLOW_COPPER: RGB = { r: 206, g: 128, b: 68 };

function rgba(c: RGB, a: number): string {
  return `rgba(${c.r},${c.g},${c.b},${a.toFixed(3)})`;
}

function lerpColor(a: RGB, b: RGB, t: number): RGB {
  return {
    r: Math.round(a.r + (b.r - a.r) * t),
    g: Math.round(a.g + (b.g - a.g) * t),
    b: Math.round(a.b + (b.b - a.b) * t),
  };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

interface QueuedLaunch {
  delay: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  shellType: ShellType;
  colorIdx: number;
  scale: number;
  sizeTier: FireworkSizeTier;
  lifeScale: number;
  brightness: number;
  twoColor: boolean;
  fadeShift: boolean;
}

interface BurstSpec {
  scale: number;
  lifeScale: number;
  brightness: number;
  flashScale: number;
  particleFactor: number;
  burstDuration: number;
  sizeTier: FireworkSizeTier;
}

interface ActiveBurst {
  x: number;
  y: number;
  expiresAt: number;
}

interface TextBounds {
  cx: number;
  cy: number;
  hw: number;
  hh: number;
}

export class NewYearEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: EngineCallbacks;
  public readonly sound: SoundEngine;

  private width = 1280;
  private height = 720;
  private dpr = 1;
  private isMobile = false;

  private scene!: CitySceneData;
  private moonSprite: HTMLCanvasElement | null = null;
  private layerCanvases: [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement] = [
    document.createElement('canvas'),
    document.createElement('canvas'),
    document.createElement('canvas'),
  ];
  private litScratchCanvas: HTMLCanvasElement = document.createElement('canvas');
  private litScratchCtx: CanvasRenderingContext2D | null = null;

  private rafId: number | null = null;
  private lastTime = 0;
  private elapsed = 0;
  private phase: ScenePhase = 'idle';
  private phaseTime = 0;
  private seed = 20270101;

  private rockets: Rocket[] = [];
  private particles: Particle[] = [];
  private particlePool: Particle[] = [];
  private formationParticles: Particle[] = [];
  private smokeWisps: SmokeWisp[] = [];
  private flashes: LightFlash[] = [];
  private rings: ShockwaveRing[] = [];
  private lanterns: SkyLantern[] = [];
  private textPoints: TextPoint[] = [];
  private titleEdgeSparkles: TitleEdgeSparkle[] = [];
  private titleLayout: TitleLayout | null = null;
  private textBounds: TextBounds | null = null;

  private nextRocketId = 1;
  private autoShowTimer = 0;
  private lanternSpawnTimer = 0;
  private finaleTimer = 60;
  private wishPauseTimer = 0;
  private wishActive = false;
  private activeBursts: ActiveBurst[] = [];
  private queuedLaunches: QueuedLaunch[] = [];
  private colorDeck: number[] = [];
  private lastColorIdx = -1;
  private shapeDeck: ShellType[] = [];
  private lastShape: ShellType = 'round';
  private zoneDeck: number[] = [];
  private lastZone = -1;
  private formationHoldStarted = false;
  private titleRevealProgress = 0; // 0 = gathered sparks, 1 = crisp solid Cinzel text
  private formationDimFactor = 1;
  private subtleSkyGlow = 0;
  private reducedMotion = false;

  // For click-to-launch cooldown sanity
  private userLaunchCooldown = 0;

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('Could not acquire 2D canvas context');
    }
    this.ctx = context;
    this.callbacks = callbacks;
    this.sound = new SoundEngine();
    this.litScratchCtx = this.litScratchCanvas.getContext('2d');
    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    this.resize(window.innerWidth, window.innerHeight);
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public resize(viewW: number, viewH: number): void {
    const w = Math.max(320, Math.floor(viewW));
    const h = Math.max(320, Math.floor(viewH));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = w;
    this.height = h;
    this.isMobile = w < 700 || (window.matchMedia?.('(pointer: coarse)').matches && w < 900);

    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;

    this.scene = generateCityScene(w, h, this.seed);
    this.moonSprite = createMoonSprite(this.scene.moonRadius);
    this.buildStaticCityCaches();

    // Scratch buffer for dynamic explosion light casting across city facades
    this.litScratchCanvas.width = Math.max(1, Math.floor(w * 0.5));
    this.litScratchCanvas.height = Math.max(1, Math.floor(this.scene.waterY * 0.5));

    // Recompute crisp Cinzel layout & spark target coordinates fitted by width + height
    const sampled = sampleMessageTitle({
      width: w,
      height: h,
      isMobile: this.isMobile,
      horizonY: this.scene.horizonY,
      moonX: this.scene.moonX,
      moonY: this.scene.moonY,
      moonRadius: this.scene.moonRadius,
    });
    this.textPoints = sampled.points;
    this.titleEdgeSparkles = sampled.edgeSparkles;
    this.titleLayout = sampled.layout;
    this.textBounds = sampled.layout.bounds;
    this.callbacks.onLayoutChange?.(sampled.layout);

    if (this.formationParticles.length > 0 && this.textPoints.length > 0) {
      for (let i = 0; i < this.formationParticles.length; i++) {
        const tp = this.textPoints[i % this.textPoints.length];
        this.formationParticles[i].tx = tp.x;
        this.formationParticles[i].ty = tp.y;
      }
    }
  }

  public getTitleLayout(): TitleLayout | null {
    return this.titleLayout;
  }

  public refreshTypography(): void {
    const sampled = sampleMessageTitle({
      width: this.width,
      height: this.height,
      isMobile: this.isMobile,
      horizonY: this.scene.horizonY,
      moonX: this.scene.moonX,
      moonY: this.scene.moonY,
      moonRadius: this.scene.moonRadius,
    });
    this.textPoints = sampled.points;
    this.titleEdgeSparkles = sampled.edgeSparkles;
    this.titleLayout = sampled.layout;
    this.textBounds = sampled.layout.bounds;
    this.callbacks.onLayoutChange?.(sampled.layout);
  }

  /**
   * Smoothly dims fireworks and lanterns that pass behind "HAPPY NEW YEAR 2027"
   * and (when visible) the personal wish text beneath it so every line stays readable.
   */
  private getTextOcclusionFactor(x: number, y: number, minBrightness = 0.28): number {
    if (!this.textBounds || this.phase === 'idle' || this.phase === 'launch') return 1;
    const b = this.textBounds;
    let factor = 1;

    const nx = (x - b.cx) / b.hw;
    const ny = (y - b.cy) / b.hh;
    const d = Math.hypot(nx, ny);
    if (d < 1.28) {
      const t = smoothstep(0.55, 1.28, d);
      factor = lerp(minBrightness, 1, t);
    }

    if (this.wishActive && this.titleLayout) {
      const l = this.titleLayout;
      const wishHalfW = Math.max(this.width * 0.19, l.wishMaxWidth * 0.56);
      const wishHalfH = Math.max(46, l.wishNameSize * 0.9 + l.wishLineSize * 2.1);
      const wishCy = l.wishTopY + wishHalfH * 0.52;
      const wx = (x - l.centerX) / wishHalfW;
      const wy = (y - wishCy) / wishHalfH;
      const wd = Math.hypot(wx, wy);
      if (wd < 1.32) {
        const wt = smoothstep(0.52, 1.32, wd);
        const wishMin = Math.min(minBrightness, 0.2);
        factor = Math.min(factor, lerp(wishMin, 1, wt));
      }
    }

    return factor;
  }

  private acquireParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    color: RGB,
    maxLife: number,
    drag: number,
    gravity: number,
    kind: Particle['kind'],
    opts?: {
      endColor?: RGB;
      alpha?: number;
      twinkleSpeed?: number;
      canCrackle?: boolean;
      trailLen?: number;
      withTrail?: boolean;
    },
  ): Particle {
    const p = this.particlePool.pop();
    const withTrail = Boolean(opts?.withTrail);
    if (p) {
      p.x = x;
      p.y = y;
      p.prevX = x;
      p.prevY = y;
      p.vx = vx;
      p.vy = vy;
      p.ax = 0;
      p.ay = 0;
      p.size = size;
      p.color = color;
      p.endColor = opts?.endColor;
      p.alpha = opts?.alpha ?? 1;
      p.baseAlpha = opts?.alpha ?? 1;
      p.life = 0;
      p.maxLife = maxLife;
      p.drag = drag;
      p.gravity = gravity;
      p.twinklePhase = Math.random() * Math.PI * 2;
      p.twinkleSpeed = opts?.twinkleSpeed ?? 3.5;
      p.kind = kind;
      p.canCrackle = opts?.canCrackle;
      p.crackled = false;
      p.trailLen = opts?.trailLen;
      if (withTrail) {
        if (!p.trail) p.trail = [];
        else p.trail.length = 0;
      } else if (p.trail) {
        p.trail.length = 0;
      }
      return p;
    }
    return {
      x,
      y,
      prevX: x,
      prevY: y,
      vx,
      vy,
      ax: 0,
      ay: 0,
      size,
      color,
      endColor: opts?.endColor,
      alpha: opts?.alpha ?? 1,
      baseAlpha: opts?.alpha ?? 1,
      life: 0,
      maxLife,
      drag,
      gravity,
      twinklePhase: Math.random() * Math.PI * 2,
      twinkleSpeed: opts?.twinkleSpeed ?? 3.5,
      kind,
      canCrackle: opts?.canCrackle,
      crackled: false,
      trailLen: opts?.trailLen,
      trail: withTrail ? [] : undefined,
    };
  }

  private releaseParticle(p: Particle): void {
    p.endColor = undefined;
    p.baseAlpha = undefined;
    p.canCrackle = undefined;
    p.crackled = false;
    p.trailLen = undefined;
    if (p.trail) p.trail.length = 0;
    if (this.particlePool.length < 1500) {
      this.particlePool.push(p);
    }
  }

  private nextColorIndex(): number {
    if (this.colorDeck.length === 0) {
      const deck = VIVID_PALETTE.map((_, i) => i);
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      if (deck[deck.length - 1] === this.lastColorIdx) {
        const swap = Math.floor(Math.random() * (deck.length - 1));
        [deck[deck.length - 1], deck[swap]] = [deck[swap], deck[deck.length - 1]];
      }
      this.colorDeck = deck;
    }
    const idx = this.colorDeck.pop()!;
    this.lastColorIdx = idx;
    return idx;
  }

  private pickDistinctColorIndex(excludeIdx: number): number {
    let idx = Math.floor(Math.random() * VIVID_PALETTE.length);
    if (idx === excludeIdx) {
      idx = (idx + 1 + Math.floor(Math.random() * (VIVID_PALETTE.length - 1))) % VIVID_PALETTE.length;
    }
    return idx;
  }

  private nextShellType(): ShellType {
    if (this.shapeDeck.length === 0) {
      const deck: ShellType[] = ['round', 'ring', 'willow', 'palm', 'crackle', 'double'];
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      if (deck[deck.length - 1] === this.lastShape) {
        const swap = Math.floor(Math.random() * (deck.length - 1));
        [deck[deck.length - 1], deck[swap]] = [deck[swap], deck[deck.length - 1]];
      }
      this.shapeDeck = deck;
    }
    const next = this.shapeDeck.pop()!;
    this.lastShape = next;
    return next;
  }

  private rollSizeTier(preferLarge = false): BurstSpec {
    const r = Math.random();
    // Standard distribution: ~30% small, ~40% medium, ~30% large
    const tier: FireworkSizeTier = preferLarge
      ? r < 0.12
        ? 'small'
        : r < 0.48
          ? 'medium'
          : 'large'
      : r < 0.3
        ? 'small'
        : r < 0.7
          ? 'medium'
          : 'large';

    if (tier === 'large') {
      return {
        sizeTier: 'large',
        scale: 1.34 + Math.random() * 0.28,
        lifeScale: 1.32,
        brightness: 1.18,
        flashScale: 1.36,
        particleFactor: 1.22,
        burstDuration: 2.65,
      };
    }
    if (tier === 'small') {
      return {
        sizeTier: 'small',
        scale: 0.62 + Math.random() * 0.14,
        lifeScale: 0.7,
        brightness: 0.86,
        flashScale: 0.74,
        particleFactor: 0.68,
        burstDuration: 1.35,
      };
    }
    return {
      sizeTier: 'medium',
      scale: 0.94 + Math.random() * 0.18,
      lifeScale: 1.0,
      brightness: 1.0,
      flashScale: 1.0,
      particleFactor: 0.96,
      burstDuration: 1.95,
    };
  }

  private getTierVisuals(tier?: FireworkSizeTier): { flashScale: number; particleFactor: number; burstDuration: number } {
    if (tier === 'large') {
      return { flashScale: 1.36, particleFactor: 1.22, burstDuration: 2.65 };
    }
    if (tier === 'small') {
      return { flashScale: 0.74, particleFactor: 0.68, burstDuration: 1.35 };
    }
    return { flashScale: 1.0, particleFactor: 0.96, burstDuration: 1.95 };
  }

  private nextSkyZone(): number {
    if (this.zoneDeck.length === 0) {
      const deck = [0, 1, 2]; // 0 = left, 1 = center, 2 = right
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      if (deck[deck.length - 1] === this.lastZone) {
        const swap = Math.floor(Math.random() * (deck.length - 1));
        [deck[deck.length - 1], deck[swap]] = [deck[swap], deck[deck.length - 1]];
      }
      this.zoneDeck = deck;
    }
    const zone = this.zoneDeck.pop()!;
    this.lastZone = zone;
    return zone;
  }

  private pickSpacedSkyTarget(tier: FireworkSizeTier, forcedZone?: number): { x: number; y: number } {
    const zone = forcedZone ?? this.nextSkyZone();
    const zoneRange = (z: number): [number, number] => {
      if (z === 0) return [0.09, 0.34]; // left
      if (z === 1) return [0.38, 0.62]; // center
      return [0.66, 0.91]; // right
    };

    const existing: { x: number; y: number }[] = [];
    for (const r of this.rockets) {
      if (!r.isHero) existing.push({ x: r.targetX, y: r.targetY });
    }
    for (const b of this.activeBursts) {
      existing.push({ x: b.x, y: b.y });
    }

    const pickY = () => {
      if (tier === 'large') {
        // Large bursts sit a bit higher so they sweep wide across the sky above the skyline
        return this.scene.horizonY * (0.14 + Math.random() * 0.24);
      }
      const heightRoll = Math.random();
      return heightRoll < 0.32
        ? this.scene.horizonY * (0.14 + Math.random() * 0.14)
        : heightRoll < 0.72
          ? this.scene.horizonY * (0.28 + Math.random() * 0.16)
          : this.scene.horizonY * (0.44 + Math.random() * 0.14);
    };

    const minDesiredGap = Math.min(this.width, this.height) * (this.isMobile ? 0.28 : 0.24);
    const [zMin, zMax] = zoneRange(zone);

    let bestX = this.width * (zMin + Math.random() * (zMax - zMin));
    let bestY = pickY();
    let bestClearance = -1;

    const attempts = 10;
    for (let i = 0; i < attempts; i++) {
      // First 7 tries stay strictly in the chosen zone; fallback tries widen if crowded
      const useFallback = i >= 7;
      const cx = useFallback
        ? this.width * (0.09 + Math.random() * 0.82)
        : this.width * (zMin + Math.random() * (zMax - zMin));
      const cy = pickY();

      let minDist = Infinity;
      for (const e of existing) {
        const d = Math.hypot(cx - e.x, (cy - e.y) * 1.15);
        if (d < minDist) minDist = d;
      }

      if (minDist > bestClearance) {
        bestClearance = minDist;
        bestX = cx;
        bestY = cy;
      }
      if (!useFallback && minDist >= minDesiredGap) {
        return { x: cx, y: cy };
      }
    }

    return { x: bestX, y: bestY };
  }

  private getVisibleFireworkCount(): number {
    return this.rockets.length + this.activeBursts.length;
  }

  private pushSmokeWisp(wisp: SmokeWisp): void {
    this.smokeWisps.push(wisp);
    const maxWisps = this.isMobile ? 26 : 54;
    if (this.smokeWisps.length > maxWisps) {
      this.smokeWisps.splice(0, this.smokeWisps.length - maxWisps);
    }
  }

  private pushShockwave(ring: ShockwaveRing): void {
    this.rings.push(ring);
    const maxRings = this.isMobile ? 7 : 13;
    if (this.rings.length > maxRings) {
      this.rings.shift();
    }
  }

  private pushFlash(flash: LightFlash): void {
    this.flashes.push(flash);
    const maxFlashes = this.isMobile ? 5 : 8;
    if (this.flashes.length > maxFlashes) {
      let weakestIdx = 0;
      for (let i = 1; i < this.flashes.length; i++) {
        if (this.flashes[i].intensity < this.flashes[weakestIdx].intensity) {
          weakestIdx = i;
        }
      }
      this.flashes.splice(weakestIdx, 1);
    }
  }

  private buildStaticCityCaches(): void {
    for (let li = 0; li < 3; li++) {
      const c = this.layerCanvases[li];
      c.width = Math.floor(this.width * this.dpr);
      c.height = Math.floor(this.scene.waterY * this.dpr);
      const ctx = c.getContext('2d');
      if (!ctx) continue;

      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.width, this.scene.waterY);

      const buildings = this.scene.layers[li];
      for (const b of buildings) {
        this.drawStaticBuilding(ctx, b);
      }
    }
  }

  private drawStaticBuilding(ctx: CanvasRenderingContext2D, b: Building): void {
    const { x, y, w, h, baseColor, trimColor, sideColor, sideFaceW, sideOnLeft, layer, floorSpacing, hasCornice } = b;
    const bottom = y + h;

    // 1. Main building body clipped for clean facade + floor lines + 3D side shading
    ctx.save();
    traceBuildingPath(ctx, b);
    ctx.clip();

    // Base front facade vertical gradient (darker crown, subtle warm city bounce at street level)
    const grad = ctx.createLinearGradient(0, y - b.roofHeight, 0, bottom);
    if (layer === 0) {
      grad.addColorStop(0, '#162234');
      grad.addColorStop(0.58, '#1b283d');
      grad.addColorStop(1, '#2a3342');
    } else if (layer === 1) {
      grad.addColorStop(0, '#0f1826');
      grad.addColorStop(0.65, '#141f31');
      grad.addColorStop(1, '#1f2836');
    } else {
      grad.addColorStop(0, '#09101a');
      grad.addColorStop(0.7, '#0d1522');
      grad.addColorStop(1, '#161e2b');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(x - 2, y - b.roofHeight - (b.setbackH ?? 0) - 2, w + 4, h + b.roofHeight + (b.setbackH ?? 0) + 4);

    // Subtle shaded 3D side face for depth
    const sideX = sideOnLeft ? x : x + w - sideFaceW;
    ctx.fillStyle = sideColor;
    ctx.globalAlpha = layer === 0 ? 0.52 : layer === 1 ? 0.68 : 0.78;
    ctx.fillRect(sideX, y - b.roofHeight - (b.setbackH ?? 0), sideFaceW, h + b.roofHeight + (b.setbackH ?? 0));
    ctx.globalAlpha = 1;

    // Faint vertical edge crease dividing front facade & shaded side return
    const creaseX = sideOnLeft ? x + sideFaceW : x + w - sideFaceW;
    ctx.fillStyle = layer === 0 ? 'rgba(130, 152, 180, 0.08)' : 'rgba(170, 190, 214, 0.14)';
    ctx.fillRect(creaseX, y, 1, h);

    // Proper horizontal floor lines / concrete string courses across facade
    const frontLeft = sideOnLeft ? x + sideFaceW + 1 : x + 1;
    const frontW = Math.max(0, w - sideFaceW - 2);
    ctx.fillStyle = layer === 0 ? 'rgba(120, 140, 168, 0.055)' : layer === 1 ? 'rgba(148, 168, 194, 0.075)' : 'rgba(165, 184, 208, 0.09)';
    for (let fy = y + floorSpacing * 0.9; fy < bottom - 4; fy += floorSpacing) {
      ctx.fillRect(frontLeft, Math.round(fy), frontW, 1);
    }

    // Subtle vertical pilasters on wider mid & near facades
    if (w > 82 && layer >= 1) {
      ctx.fillStyle = trimColor;
      ctx.globalAlpha = layer === 1 ? 0.18 : 0.24;
      ctx.fillRect(frontLeft + 2, y + 6, 1.5, h - 6);
      ctx.fillRect(frontLeft + frontW - 3.5, y + 6, 1.5, h - 6);
      ctx.globalAlpha = 1;
    }

    // Unlit window recesses + subtle frames & sills so dark buildings still show real architecture
    for (const win of b.windows) {
      // Dark inset pane
      ctx.fillStyle = layer === 0 ? 'rgba(6, 10, 18, 0.52)' : layer === 1 ? 'rgba(4, 7, 14, 0.7)' : 'rgba(3, 6, 12, 0.85)';
      ctx.fillRect(win.x, win.y, win.w, win.h);
      if (layer >= 1) {
        // Subtle window sill & top lintel frame
        ctx.fillStyle = layer === 2 ? 'rgba(160, 178, 202, 0.12)' : 'rgba(140, 160, 186, 0.08)';
        ctx.fillRect(win.x - 0.6, win.y + win.h, win.w + 1.2, 0.9);
        ctx.fillStyle = layer === 2 ? 'rgba(130, 148, 172, 0.08)' : 'rgba(120, 140, 164, 0.05)';
        ctx.fillRect(win.x - 0.4, win.y - 0.7, win.w + 0.8, 0.7);
      }
    }

    ctx.restore();

    // 2. Architectural cornices & soft moonlight rim lighting on top & moon-facing edges
    ctx.save();
    if (hasCornice && layer >= 1) {
      ctx.fillStyle = layer === 2 ? '#141e2e' : '#182436';
      ctx.fillRect(x - 1.5, y - 1, w + 3, 2.5);
    }

    // Crisp moonlight bevel along roofline and right-facing corner toward the moon
    ctx.strokeStyle =
      layer === 0 ? 'rgba(182, 198, 218, 0.13)' : layer === 1 ? 'rgba(198, 212, 228, 0.19)' : 'rgba(210, 222, 236, 0.22)';
    ctx.lineWidth = layer === 2 ? 1.15 : 0.9;
    ctx.beginPath();
    if (b.roofStyle === 'gable') {
      ctx.moveTo(x + w * 0.5, y - b.roofHeight);
      ctx.lineTo(x + w, y);
    } else if (b.roofStyle === 'sloped') {
      ctx.moveTo(x + w * 0.18, y - b.roofHeight);
      ctx.lineTo(x + w, y - b.roofHeight * 0.12);
    } else {
      ctx.moveTo(x, y);
      ctx.lineTo(x + w, y);
    }
    // Right vertical edge softly moonlit
    ctx.moveTo(x + w - 0.4, y);
    ctx.lineTo(x + w - 0.4, bottom);
    ctx.stroke();

    // 3. Projecting residential balconies with delicate railing silhouettes
    for (const bal of b.balconies) {
      // Slab
      ctx.fillStyle = layer === 2 ? '#060b13' : '#0b121e';
      ctx.fillRect(bal.x, bal.y + bal.h - 1.2, bal.w, 1.4);
      // Slight moonlit slab rim
      ctx.fillStyle = 'rgba(180, 196, 216, 0.12)';
      ctx.fillRect(bal.x, bal.y + bal.h - 1.3, bal.w, 0.55);
      // Railing posts & top bar
      ctx.strokeStyle = layer === 2 ? 'rgba(14, 22, 34, 0.95)' : 'rgba(20, 30, 44, 0.9)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(bal.x, bal.y);
      ctx.lineTo(bal.x + bal.w, bal.y);
      ctx.moveTo(bal.x, bal.y);
      ctx.lineTo(bal.x, bal.y + bal.h);
      ctx.moveTo(bal.x + bal.w, bal.y);
      ctx.lineTo(bal.x + bal.w, bal.y + bal.h);
      const midX = bal.x + bal.w * 0.5;
      ctx.moveTo(midX, bal.y);
      ctx.lineTo(midX, bal.y + bal.h);
      ctx.stroke();
    }

    // 4. Rooftop details (water tanks, AC units, penthouses, railings, antennas, chimneys)
    for (const p of b.props) {
      if (p.type === 'penthouse') {
        ctx.fillStyle = baseColor;
        ctx.fillRect(p.x + b.x, p.y - p.h, p.w, p.h + 1);
        // Shaded side on penthouse
        ctx.fillStyle = sideColor;
        ctx.fillRect(sideOnLeft ? p.x + b.x : p.x + b.x + p.w - 3, p.y - p.h, 3, p.h + 1);
        // Moonlit roof edge
        ctx.fillStyle = 'rgba(198, 212, 228, 0.18)';
        ctx.fillRect(p.x + b.x, p.y - p.h, p.w, 1);
      } else if (p.type === 'acUnit') {
        const ax = p.x + b.x;
        const ay = p.y - p.h;
        ctx.fillStyle = baseColor;
        ctx.fillRect(ax, ay, p.w, p.h + 0.5);
        // Moonlit top lid
        ctx.fillStyle = 'rgba(186, 200, 218, 0.17)';
        ctx.fillRect(ax, ay, p.w, 0.9);
        // Subtle condenser fan louver bars
        ctx.fillStyle = 'rgba(5, 9, 16, 0.65)';
        ctx.fillRect(ax + 1.2, ay + 1.8, p.w - 2.4, 0.9);
        ctx.fillRect(ax + 1.2, ay + 3.4, p.w - 2.4, 0.9);
      } else if (p.type === 'waterTank') {
        const tx = p.x + b.x;
        const ty = p.y;
        const legH = p.h * 0.42;
        const barrelH = p.h * 0.44;
        const capH = p.h * 0.2;
        // Steel cross-braced stilts
        ctx.strokeStyle = baseColor;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(tx + 2, ty);
        ctx.lineTo(tx + 3, ty - legH);
        ctx.moveTo(tx + p.w - 2, ty);
        ctx.lineTo(tx + p.w - 3, ty - legH);
        ctx.moveTo(tx + 2, ty);
        ctx.lineTo(tx + p.w - 3, ty - legH);
        ctx.moveTo(tx + p.w - 2, ty);
        ctx.lineTo(tx + 3, ty - legH);
        ctx.stroke();
        // Cylindrical wooden tank body with subtle curved lighting
        const tankGrad = ctx.createLinearGradient(tx + 1, 0, tx + p.w - 1, 0);
        tankGrad.addColorStop(0, sideColor);
        tankGrad.addColorStop(0.65, baseColor);
        tankGrad.addColorStop(1, trimColor);
        ctx.fillStyle = tankGrad;
        ctx.fillRect(tx + 1, ty - legH - barrelH, p.w - 2, barrelH + 1);
        // Steel hoop bands around barrel
        ctx.fillStyle = 'rgba(6, 10, 18, 0.55)';
        ctx.fillRect(tx + 1, ty - legH - barrelH * 0.3, p.w - 2, 0.8);
        ctx.fillRect(tx + 1, ty - legH - barrelH * 0.72, p.w - 2, 0.8);
        // Conical roof with faint moonlit slope
        ctx.fillStyle = baseColor;
        ctx.beginPath();
        ctx.moveTo(tx, ty - legH - barrelH);
        ctx.lineTo(tx + p.w * 0.5, ty - legH - barrelH - capH);
        ctx.lineTo(tx + p.w, ty - legH - barrelH);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(190, 206, 224, 0.14)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(tx + p.w * 0.5, ty - legH - barrelH - capH);
        ctx.lineTo(tx + p.w, ty - legH - barrelH);
        ctx.stroke();
      } else if (p.type === 'antenna') {
        const ax = p.x + b.x;
        ctx.strokeStyle = layer === 0 ? 'rgba(96, 114, 138, 0.55)' : baseColor;
        ctx.lineWidth = layer === 2 ? 1.3 : 1;
        ctx.beginPath();
        ctx.moveTo(ax, p.y);
        ctx.lineTo(ax, p.y - p.h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(ax - 4, p.y - p.h * 0.64);
        ctx.lineTo(ax + 4, p.y - p.h * 0.64);
        ctx.moveTo(ax - 2.4, p.y - p.h * 0.82);
        ctx.lineTo(ax + 2.4, p.y - p.h * 0.82);
        ctx.stroke();
      } else if (p.type === 'mast') {
        const ax = p.x + b.x;
        ctx.strokeStyle = layer === 0 ? 'rgba(90, 108, 132, 0.5)' : baseColor;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(ax - 2.8, p.y);
        ctx.lineTo(ax, p.y - p.h);
        ctx.lineTo(ax + 2.8, p.y);
        ctx.stroke();
      } else if (p.type === 'chimney') {
        ctx.fillStyle = baseColor;
        ctx.fillRect(p.x + b.x, p.y - p.h, p.w, p.h + 1);
        ctx.fillStyle = 'rgba(186, 200, 218, 0.14)';
        ctx.fillRect(p.x + b.x, p.y - p.h, p.w, 0.8);
      } else if (p.type === 'railing') {
        const rx = p.x + b.x;
        ctx.strokeStyle = baseColor;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(rx, p.y - p.h);
        ctx.lineTo(rx + p.w, p.y - p.h);
        for (let px = rx; px <= rx + p.w; px += 9) {
          ctx.moveTo(px, p.y);
          ctx.lineTo(px, p.y - p.h);
        }
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  public startExperience(): void {
    this.sound.unlock();
    this.resetArrays();
    this.formationHoldStarted = false;
    this.titleRevealProgress = 0;
    this.formationDimFactor = 1;
    this.setPhase('launch');

    // Launch the hero rocket from a central near-layer rooftop
    const launchPts = this.scene.launchPoints;
    const centerPoint = launchPts.reduce(
      (best, pt) => (Math.abs(pt.x - this.width * 0.44) < Math.abs(best.x - this.width * 0.44) ? pt : best),
      launchPts[0] ?? { x: this.width * 0.45, y: this.scene.waterY - 72 },
    );

    const targetX = this.titleLayout ? this.titleLayout.centerX : this.width * 0.5;
    const targetY = this.titleLayout
      ? clamp(this.titleLayout.bounds.cy, this.height * 0.18, this.scene.horizonY * 0.48)
      : Math.max(this.height * 0.22, Math.min(this.scene.horizonY * 0.46, this.height * 0.3));

    this.launchRocket({
      startX: centerPoint.x,
      startY: centerPoint.y,
      targetX,
      targetY,
      shellType: 'hero',
      color: HERO_GOLD,
      accentColor: HERO_IVORY,
      isHero: true,
      pauseDuration: this.reducedMotion ? 0.14 : 0.36,
    });
  }

  public watchAgain(): void {
    this.startExperience();
  }

  public handlePointerLaunch(clientX: number, clientY: number): void {
    if (this.phase !== 'celebration') return;
    if (this.userLaunchCooldown > 0) return;

    this.sound.unlock();
    this.userLaunchCooldown = 0.14;

    const rect = this.canvas.getBoundingClientRect();
    const x = clamp(clientX - rect.left, this.width * 0.08, this.width * 0.92);
    const rawY = clientY - rect.top;
    // Clamp bursts cleanly into the open sky even if user taps near the water or skyline
    const targetY = clamp(
      rawY > this.scene.horizonY * 0.72 ? this.scene.horizonY * (0.28 + Math.random() * 0.28) : rawY,
      this.height * 0.12,
      this.scene.horizonY * 0.64,
    );

    const launchPts = this.scene.launchPoints;
    const chosenBase = launchPts.reduce(
      (best, pt) => (Math.abs(pt.x - x) < Math.abs(best.x - x) ? pt : best),
      launchPts[0] ?? { x: this.width * 0.5, y: this.scene.waterY - 70 },
    );
    const offset = (Math.random() - 0.5) * 28;

    const shellType = this.nextShellType();
    const colorIdx = this.nextColorIndex();
    const pal = VIVID_PALETTE[colorIdx];
    const secondPal = VIVID_PALETTE[this.pickDistinctColorIndex(colorIdx)];
    const fadeShift = Math.random() < 0.45;
    const twoColor = Math.random() < 0.5;

    const spec = this.rollSizeTier();
    this.launchRocket({
      startX: clamp(chosenBase.x + offset, this.width * 0.06, this.width * 0.94),
      startY: chosenBase.y,
      targetX: x,
      targetY,
      shellType,
      color: pal.primary,
      accentColor: twoColor ? secondPal.primary : pal.accent,
      fadeToColor: fadeShift ? secondPal.primary : undefined,
      scale: spec.scale,
      sizeTier: spec.sizeTier,
      lifeScale: spec.lifeScale,
      brightness: spec.brightness,
      twoColor,
      isHero: false,
      pauseDuration: 0.07 + Math.random() * 0.07,
    });

    this.callbacks.onUserLaunch?.();
  }

  public launchPersonalWish(name: string): void {
    this.sound.unlock();
    const launchPts = this.scene.launchPoints;
    const base = launchPts[Math.floor(Math.random() * launchPts.length)] ?? {
      x: this.width * 0.5,
      y: this.scene.waterY - 75,
    };

    const targetX = this.width * (0.34 + Math.random() * 0.32);
    const targetY = this.scene.horizonY * (0.44 + Math.random() * 0.1);

    this.launchRocket({
      startX: base.x,
      startY: base.y,
      targetX,
      targetY,
      shellType: 'wish',
      color: HERO_GOLD,
      accentColor: HERO_IVORY,
      scale: 1.12,
      sizeTier: 'medium',
      lifeScale: 1.08,
      brightness: 1.06,
      twoColor: true,
      isHero: false,
      isWish: true,
      wishName: name,
      pauseDuration: 0.22,
    });

    // Keep wish active flag so bursts behind the wish text stay dimmer for readability
    this.wishActive = true;
    // Brief breath for the wish rocket launch without leaving an empty sky
    this.wishPauseTimer = 0.85;
    // Also release a warm fanush lantern alongside the wish
    this.spawnLantern(targetX + (Math.random() - 0.5) * 80, this.scene.waterY - 12);
  }

  private setPhase(phase: ScenePhase): void {
    this.phase = phase;
    this.phaseTime = 0;
    this.callbacks.onPhaseChange(phase);
  }

  private resetArrays(): void {
    for (const p of this.particles) this.releaseParticle(p);
    this.particles = [];
    this.rockets = [];
    this.activeBursts = [];
    this.formationParticles = [];
    this.smokeWisps = [];
    this.flashes = [];
    this.rings = [];
    this.lanterns = [];
    this.queuedLaunches = [];
    this.zoneDeck = [];
    this.lastZone = -1;
    this.autoShowTimer = 0.7;
    this.lanternSpawnTimer = 0.4;
    this.finaleTimer = 60;
    this.wishPauseTimer = 0;
    this.wishActive = false;
    this.titleRevealProgress = 0;
  }

  private launchRocket(opts: {
    startX: number;
    startY: number;
    targetX: number;
    targetY: number;
    shellType: ShellType;
    color: RGB;
    accentColor: RGB;
    fadeToColor?: RGB;
    scale?: number;
    sizeTier?: FireworkSizeTier;
    lifeScale?: number;
    brightness?: number;
    twoColor?: boolean;
    isHero: boolean;
    isWish?: boolean;
    wishName?: string;
    pauseDuration: number;
  }): void {
    const dy = Math.max(120, opts.startY - opts.targetY);
    // Celebration rockets climb briskly to apex in ~1.0 to 1.4 seconds on every screen size
    const flightTime = opts.isHero
      ? Math.sqrt((2 * dy) / 215)
      : 1.0 + Math.random() * 0.4;
    const gravity = opts.isHero
      ? 215
      : (2 * dy) / (flightTime * flightTime);
    const vy0 = -gravity * flightTime;
    const dx = opts.targetX - opts.startX;
    const windDrift = (Math.random() - 0.5) * (opts.isHero ? 24 : 38);
    // Compute initial horizontal velocity to compensate for wind and curve gracefully
    const vx0 = (dx - 0.5 * windDrift * flightTime * flightTime) / flightTime;

    this.rockets.push({
      id: this.nextRocketId++,
      x: opts.startX,
      y: opts.startY,
      startX: opts.startX,
      startY: opts.startY,
      targetX: opts.targetX,
      targetY: opts.targetY,
      vx: vx0,
      vy: vy0,
      gravity,
      windDrift,
      wobblePhase: Math.random() * Math.PI * 2,
      wobbleAmp: opts.isHero ? 14 : 13 + Math.random() * 12,
      state: 'climbing',
      pauseTimer: 0,
      pauseDuration: opts.pauseDuration,
      age: 0,
      expectedFlight: flightTime,
      shellType: opts.shellType,
      color: opts.color,
      accentColor: opts.accentColor,
      fadeToColor: opts.fadeToColor,
      scale: opts.scale ?? 1,
      sizeTier: opts.sizeTier ?? 'medium',
      lifeScale: opts.lifeScale ?? 1,
      brightness: opts.brightness ?? 1,
      twoColor: Boolean(opts.twoColor),
      isHero: opts.isHero,
      isWish: Boolean(opts.isWish),
      wishName: opts.wishName,
      trail: [{ x: opts.startX, y: opts.startY, alpha: 1 }],
      sparkAccum: 0,
      smokeAccum: 0,
    });

    // Brief rooftop ignition flash
    this.pushFlash({
      x: opts.startX,
      y: opts.startY - 6,
      color: { r: 255, g: 208, b: 128 },
      radius: opts.isHero ? 170 : 105,
      intensity: opts.isHero ? 0.55 : 0.24,
      decay: 3.8,
    });

    this.sound.playLaunch(flightTime, opts.isHero);
  }

  private detonateRocket(r: Rocket): void {
    const pan = (r.x / this.width) * 2 - 1;
    const lifeScale = r.lifeScale ?? 1;
    const brightness = r.brightness ?? 1;
    const tierVis = this.getTierVisuals(r.sizeTier);

    // Track active burst cloud so visible count & spatial spread stay balanced
    if (!r.isHero) {
      this.activeBursts.push({
        x: r.x,
        y: r.y,
        expiresAt: this.elapsed + tierVis.burstDuration,
      });
    }

    // Sky/building/water illumination flash (dimmed softly behind title & active wish text)
    const textDim = r.isHero ? 1 : this.getTextOcclusionFactor(r.x, r.y, 0.44);
    this.pushFlash({
      x: r.x,
      y: r.y,
      color: r.color,
      radius: r.isHero
        ? Math.max(this.width, this.height) * 0.72
        : Math.max(this.width, this.height) * (r.isWish ? 0.54 : (0.3 + r.scale * 0.11) * tierVis.flashScale * 0.9),
      intensity: (r.isHero ? 0.85 : r.isWish ? 0.58 : (0.28 + r.scale * 0.11) * brightness) * textDim,
      decay: r.isHero ? 1.15 : 1.75 / Math.sqrt(lifeScale),
    });

    this.subtleSkyGlow = Math.min(0.42, this.subtleSkyGlow + (r.isHero ? 0.32 : 0.065 * brightness));

    // Faint expanding atmospheric shockwave ring
    this.pushShockwave({
      x: r.x,
      y: r.y,
      radius: 8,
      maxRadius: r.isHero ? (this.isMobile ? 130 : 210) : (this.isMobile ? 64 : 104) * r.scale,
      alpha: (r.isHero ? 0.42 : 0.22 * brightness) * textDim,
      color: r.accentColor,
    });

    // Soft bright burst core flash
    this.particles.push(
      this.acquireParticle(
        r.x,
        r.y,
        0,
        0,
        r.isHero ? 26 : 13.5 * r.scale,
        { r: 255, g: 248, b: 230 },
        r.isHero ? 0.26 : 0.14 * lifeScale,
        1,
        0,
        'flashCore',
        { alpha: Math.min(1, 0.9 * brightness) * textDim, twinkleSpeed: 0 },
      ),
    );

    // Subtle lingering smoke cloud puff illuminated by explosion
    const puffCount = r.isHero ? 6 : 2;
    for (let i = 0; i < puffCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = Math.random() * (r.isHero ? 26 : 14);
      this.pushSmokeWisp({
        x: r.x + Math.cos(ang) * dist,
        y: r.y + Math.sin(ang) * dist,
        vx: Math.cos(ang) * (8 + Math.random() * 14) + 6,
        vy: Math.sin(ang) * (6 + Math.random() * 10) - 4,
        radius: r.isHero ? 16 : 9 * r.scale,
        growRate: 16 + Math.random() * 12,
        alpha: r.isHero ? 0.11 : 0.052,
        life: 0,
        maxLife: (2.2 + Math.random() * 1.2) * (r.isHero ? 1 : lifeScale),
      });
    }

    const pf = tierVis.particleFactor;
    if (r.shellType === 'hero') {
      this.sound.playBurst('hero', pan);
      this.spawnHeroFormationBurst(r.x, r.y);
      this.setPhase('formation');
    } else if (r.shellType === 'ring') {
      this.sound.playBurst('normal', pan);
      this.spawnRingBurst(r.x, r.y, r.color, r.accentColor, r.scale, r.fadeToColor, lifeScale, brightness, pf);
    } else if (r.shellType === 'willow') {
      this.sound.playBurst('soft', pan);
      this.spawnWillowBurst(r.x, r.y, r.color, r.accentColor, r.scale, r.twoColor, lifeScale, brightness, pf);
    } else if (r.shellType === 'palm') {
      this.sound.playBurst('normal', pan);
      this.spawnPalmBurst(r.x, r.y, r.color, r.accentColor, r.scale, r.fadeToColor, lifeScale, brightness, pf);
    } else if (r.shellType === 'crackle') {
      this.sound.playBurst('normal', pan);
      this.spawnCrackleBurst(r.x, r.y, r.color, r.accentColor, r.scale, r.fadeToColor, lifeScale, brightness, pf);
    } else if (r.shellType === 'double') {
      this.sound.playBurst('normal', pan);
      this.spawnDoubleBurst(r.x, r.y, r.color, r.accentColor, r.scale, r.fadeToColor, lifeScale, brightness, pf);
    } else if (r.shellType === 'wish') {
      this.sound.playBurst('normal', pan);
      this.sound.playWishChime();
      this.spawnWishBurst(r.x, r.y, r.color, r.accentColor);
    } else {
      this.sound.playBurst('normal', pan);
      this.spawnRoundBurst(r.x, r.y, r.color, r.accentColor, r.scale, r.twoColor, r.fadeToColor, lifeScale, brightness, pf);
    }
  }

  private spawnHeroFormationBurst(cx: number, cy: number): void {
    // Re-ensure text points are ready for current viewport
    if (this.textPoints.length === 0) {
      const sampled = sampleMessageTitle({
        width: this.width,
        height: this.height,
        isMobile: this.isMobile,
        horizonY: this.scene.horizonY,
        moonX: this.scene.moonX,
        moonY: this.scene.moonY,
        moonRadius: this.scene.moonRadius,
      });
      this.textPoints = sampled.points;
      this.titleEdgeSparkles = sampled.edgeSparkles;
      this.titleLayout = sampled.layout;
      this.textBounds = sampled.layout.bounds;
      this.callbacks.onLayoutChange?.(sampled.layout);
    }

    const pts = this.textPoints;
    const baseSpeed = Math.min(this.width, this.height) * (this.isMobile ? 0.48 : 0.42);

    // Every text target gets one hero spark that bursts outward, falls with gravity + drag,
    // then drifts gracefully to form "HAPPY NEW YEAR 2027".
    this.formationParticles = [];
    for (let i = 0; i < pts.length; i++) {
      const tp = pts[i];
      const angle = (i * 2.399963) + (Math.random() - 0.5) * 0.22; // golden angle even distribution
      const speedLayer = 0.28 + Math.pow(Math.random(), 0.72) * 0.92;
      const speed = baseSpeed * speedLayer;

      const isYear = tp.lineIndex === 1;
      const col = isYear
        ? Math.random() > 0.32
          ? HERO_GOLD
          : HERO_IVORY
        : Math.random() > 0.45
          ? HERO_IVORY
          : { r: 242, g: 214, b: 158 };

      const p: Particle = {
        x: cx,
        y: cy,
        prevX: cx,
        prevY: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 22,
        ax: 0,
        ay: 0,
        size: isYear ? (this.isMobile ? 1.85 : 2.1) : this.isMobile ? 1.45 : 1.7,
        baseSize: isYear ? (this.isMobile ? 1.85 : 2.1) : this.isMobile ? 1.45 : 1.7,
        color: col,
        alpha: 1,
        life: 0,
        maxLife: 999,
        drag: 0.968 + Math.random() * 0.012,
        gravity: 94 + Math.random() * 34,
        twinklePhase: Math.random() * Math.PI * 2,
        twinkleSpeed: 2.0 + Math.random() * 2.8,
        kind: 'formation',
        trail: [],
        tx: tp.x,
        ty: tp.y,
        formDelay: 1.25 + Math.random() * 0.55,
        formBlend: 0,
        formPhase: Math.random() * Math.PI * 2,
        isHeroLetter: isYear,
      };
      this.formationParticles.push(p);
    }

    // Plus extra free-falling secondary golden sparks so the initial blast looks monumental
    const extraCount = this.isMobile ? 75 : 155;
    for (let i = 0; i < extraCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = baseSpeed * (0.45 + Math.random() * 0.75);
      this.particles.push({
        x: cx,
        y: cy,
        prevX: cx,
        prevY: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 15,
        ax: 0,
        ay: 0,
        size: 1.1 + Math.random() * 1.1,
        color: Math.random() > 0.35 ? HERO_GOLD : { r: 232, g: 168, b: 92 },
        alpha: 0.95,
        life: 0,
        maxLife: 1.6 + Math.random() * 1.3,
        drag: 0.966,
        gravity: 112 + Math.random() * 28,
        twinklePhase: Math.random() * Math.PI * 2,
        twinkleSpeed: 4 + Math.random() * 4,
        kind: 'spark',
        trail: [],
      });
    }
  }

  private getParticleBudgetScale(): number {
    const cap = this.isMobile ? 480 : 1280;
    const headroom = cap - this.particles.length;
    if (headroom <= 22) return 0;
    if (headroom < 130) return 0.45;
    if (headroom < 280) return 0.72;
    return 1;
  }

  private getBurstSpeedScale(): number {
    return clamp(Math.min(this.width, this.height) / 760, 0.8, 1.16);
  }

  private spawnRingBurst(
    cx: number,
    cy: number,
    color: RGB,
    accent: RGB,
    scale = 1,
    endColor?: RGB,
    lifeScale = 1,
    brightness = 1,
    particleFactor = 1,
  ): void {
    const budget = this.getParticleBudgetScale();
    if (budget === 0) return;
    const count = Math.max(
      14,
      Math.round((this.isMobile ? 38 : 74) * budget * particleFactor),
    );
    const tilt = (Math.random() - 0.5) * 0.95;
    const flatten = 0.4 + Math.random() * 0.48;
    const radiusSpeed = ((this.isMobile ? 114 : 164) + Math.random() * 40) * scale * this.getBurstSpeedScale();

    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);

    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.04;
      const lx = Math.cos(a) * radiusSpeed;
      const ly = Math.sin(a) * radiusSpeed * flatten;
      const vx = lx * cosT - ly * sinT;
      const vy = lx * sinT + ly * cosT;

      this.particles.push(
        this.acquireParticle(
          cx,
          cy,
          vx * (0.96 + Math.random() * 0.08),
          vy * (0.96 + Math.random() * 0.08),
          (1.4 + Math.random() * 0.6) * clamp(scale, 0.78, 1.32),
          i % 4 === 0 ? accent : color,
          (1.32 + Math.random() * 0.5) * lifeScale,
          0.964,
          56 + Math.random() * 14,
          'ring',
          {
            endColor,
            alpha: clamp(brightness, 0.75, 1.18),
            twinkleSpeed: 3 + Math.random() * 3,
            withTrail: true,
            trailLen: this.isMobile ? 5 : 6,
          },
        ),
      );
    }

    const innerCount = Math.floor(count * 0.34);
    for (let i = 0; i < innerCount; i++) {
      const a = (i / innerCount) * Math.PI * 2;
      const lx = Math.cos(a) * radiusSpeed * 0.48;
      const ly = Math.sin(a) * radiusSpeed * 0.48 * flatten;
      this.particles.push(
        this.acquireParticle(
          cx,
          cy,
          lx * cosT - ly * sinT,
          lx * sinT + ly * cosT,
          1.12 * clamp(scale, 0.85, 1.25),
          accent,
          (0.9 + Math.random() * 0.34) * lifeScale,
          0.955,
          48,
          'spark',
          { alpha: clamp(brightness, 0.75, 1.15), twinkleSpeed: 5, withTrail: true, trailLen: 4 },
        ),
      );
    }
  }

  private spawnWillowBurst(
    cx: number,
    cy: number,
    color: RGB,
    accent: RGB,
    scale = 1,
    twoColor = false,
    lifeScale = 1,
    brightness = 1,
    particleFactor = 1,
  ): void {
    const budget = this.getParticleBudgetScale();
    if (budget === 0) return;
    const count = Math.max(14, Math.round((this.isMobile ? 34 : 68) * budget * particleFactor));
    const baseSpeed = ((this.isMobile ? 104 : 154) + Math.random() * 40) * scale * this.getBurstSpeedScale();
    const useVivid = Math.random() < 0.65;

    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const shellR = Math.pow(Math.random(), 0.45);
      const spd = baseSpeed * (0.4 + shellR * 0.64);
      const startCol = useVivid
        ? twoColor && i % 2 === 0
          ? accent
          : color
        : Math.random() > 0.3
          ? WILLOW_GOLD
          : WILLOW_COPPER;
      const endCol = useVivid ? WILLOW_COPPER : undefined;

      this.particles.push(
        this.acquireParticle(
          cx,
          cy,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd - 26,
          (1.35 + Math.random() * 0.55) * clamp(scale, 0.8, 1.28),
          startCol,
          (2.0 + Math.random() * 0.9) * lifeScale,
          0.953,
          78 + Math.random() * 18,
          'willow',
          {
            endColor: endCol,
            alpha: clamp(brightness, 0.78, 1.18),
            twinkleSpeed: 2.2 + Math.random() * 2.5,
            withTrail: true,
            trailLen: this.isMobile ? 7 : 12,
          },
        ),
      );
    }
  }

  private spawnPalmBurst(
    cx: number,
    cy: number,
    color: RGB,
    accent: RGB,
    scale = 1,
    endColor?: RGB,
    lifeScale = 1,
    brightness = 1,
    particleFactor = 1,
  ): void {
    const budget = this.getParticleBudgetScale();
    if (budget === 0) return;
    const fronds = Math.max(6, Math.round((this.isMobile ? 9 : 14) * clamp(particleFactor, 0.7, 1.3)));
    const baseSpeed = ((this.isMobile ? 128 : 192) + Math.random() * 36) * scale * this.getBurstSpeedScale();

    for (let i = 0; i < fronds; i++) {
      const ang = -Math.PI * 0.88 + (i / Math.max(1, fronds - 1)) * Math.PI * 0.76 + (Math.random() - 0.5) * 0.14;
      const spd = baseSpeed * (0.86 + Math.random() * 0.24);
      const frondCol = i % 3 === 0 ? accent : color;

      // Primary heavy arcing palm frond
      this.particles.push(
        this.acquireParticle(
          cx,
          cy,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd - 36,
          (2.15 + Math.random() * 0.55) * clamp(scale, 0.8, 1.28),
          frondCol,
          (1.8 + Math.random() * 0.65) * lifeScale,
          0.956,
          112 + Math.random() * 22,
          'palm',
          {
            endColor: endColor ?? WILLOW_COPPER,
            alpha: clamp(brightness, 0.8, 1.2),
            twinkleSpeed: 4,
            withTrail: true,
            trailLen: this.isMobile ? 9 : 14,
          },
        ),
      );

      // Accompanying sparklets trailing right off the frond head
      const subCount = this.isMobile ? 2 : 3;
      for (let s = 0; s < subCount; s++) {
        this.particles.push(
          this.acquireParticle(
            cx,
            cy,
            Math.cos(ang + (Math.random() - 0.5) * 0.08) * spd * (0.76 + s * 0.09),
            Math.sin(ang + (Math.random() - 0.5) * 0.08) * spd * (0.76 + s * 0.09) - 28,
            1.15 + Math.random() * 0.45,
            s === 0 ? HERO_GOLD : frondCol,
            (1.35 + Math.random() * 0.55) * lifeScale,
            0.952,
            106,
            'willow',
            { endColor, alpha: clamp(brightness, 0.78, 1.15), twinkleSpeed: 6, withTrail: true, trailLen: 6 },
          ),
        );
      }
    }
  }

  private spawnCrackleBurst(
    cx: number,
    cy: number,
    color: RGB,
    accent: RGB,
    scale = 1,
    endColor?: RGB,
    lifeScale = 1,
    brightness = 1,
    particleFactor = 1,
  ): void {
    const budget = this.getParticleBudgetScale();
    if (budget === 0) return;
    const count = Math.max(12, Math.round((this.isMobile ? 28 : 54) * budget * particleFactor));
    const baseSpeed = ((this.isMobile ? 110 : 164) + Math.random() * 38) * scale * this.getBurstSpeedScale();

    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
      const spd = baseSpeed * (0.48 + Math.random() * 0.58);
      this.particles.push(
        this.acquireParticle(
          cx,
          cy,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd,
          (1.45 + Math.random() * 0.5) * clamp(scale, 0.8, 1.25),
          i % 3 === 0 ? accent : color,
          (0.68 + Math.random() * 0.38) * lifeScale,
          0.958,
          70,
          'crackleSeed',
          {
            endColor,
            alpha: clamp(brightness, 0.8, 1.18),
            canCrackle: Math.random() > 0.22,
            twinkleSpeed: 7,
            withTrail: true,
            trailLen: 5,
          },
        ),
      );
    }
  }

  private spawnDoubleBurst(
    cx: number,
    cy: number,
    color: RGB,
    accent: RGB,
    scale = 1,
    endColor?: RGB,
    lifeScale = 1,
    brightness = 1,
    particleFactor = 1,
  ): void {
    const budget = this.getParticleBudgetScale();
    if (budget === 0) return;
    const outerCount = Math.max(14, Math.round((this.isMobile ? 34 : 62) * budget * particleFactor));
    const innerCount = Math.max(8, Math.round((this.isMobile ? 18 : 38) * budget * particleFactor));
    const outerSpeed = ((this.isMobile ? 124 : 180) + Math.random() * 32) * scale * this.getBurstSpeedScale();
    const innerSpeed = outerSpeed * 0.52;

    // Outer large shell
    for (let i = 0; i < outerCount; i++) {
      const ang = (i / outerCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.08;
      const spd = outerSpeed * (0.9 + Math.random() * 0.2);
      this.particles.push(
        this.acquireParticle(
          cx,
          cy,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd,
          (1.45 + Math.random() * 0.5) * clamp(scale, 0.8, 1.3),
          color,
          (1.42 + Math.random() * 0.52) * lifeScale,
          0.962,
          62,
          'ring',
          {
            endColor,
            alpha: clamp(brightness, 0.78, 1.18),
            twinkleSpeed: 4,
            withTrail: true,
            trailLen: this.isMobile ? 5 : 6,
          },
        ),
      );
    }

    // Inner tighter contrasting shell
    for (let i = 0; i < innerCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = innerSpeed * (0.45 + Math.pow(Math.random(), 0.5) * 0.65);
      this.particles.push(
        this.acquireParticle(
          cx,
          cy,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd,
          (1.3 + Math.random() * 0.42) * clamp(scale, 0.82, 1.24),
          accent,
          (1.08 + Math.random() * 0.42) * lifeScale,
          0.958,
          56,
          'spark',
          { alpha: clamp(brightness, 0.78, 1.16), twinkleSpeed: 6, withTrail: true, trailLen: 5 },
        ),
      );
    }
  }

  private spawnRoundBurst(
    cx: number,
    cy: number,
    color: RGB,
    accent: RGB,
    scale = 1,
    twoColor = false,
    endColor?: RGB,
    lifeScale = 1,
    brightness = 1,
    particleFactor = 1,
  ): void {
    const budget = this.getParticleBudgetScale();
    if (budget === 0) return;
    const count = Math.max(16, Math.round((this.isMobile ? 38 : 74) * budget * particleFactor));
    const baseSpeed = ((this.isMobile ? 108 : 164) + Math.random() * 40) * scale * this.getBurstSpeedScale();

    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = baseSpeed * (0.35 + Math.pow(Math.random(), 0.5) * 0.7);
      const isSecond = twoColor ? spd < baseSpeed * 0.7 : Math.random() <= 0.25;
      this.particles.push(
        this.acquireParticle(
          cx,
          cy,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd,
          (1.2 + Math.random() * 0.7) * clamp(scale, 0.78, 1.3),
          isSecond ? accent : color,
          (1.18 + Math.random() * 0.65) * lifeScale,
          0.96,
          66 + Math.random() * 18,
          'spark',
          {
            endColor: isSecond ? undefined : endColor,
            alpha: clamp(brightness, 0.75, 1.18),
            twinkleSpeed: 3.5 + Math.random() * 3.5,
            withTrail: true,
            trailLen: 5,
          },
        ),
      );
    }
  }

  private spawnWishBurst(cx: number, cy: number, color: RGB, accent: RGB): void {
    // Graceful dual champagne ring + warm willow veil
    this.spawnRingBurst(cx, cy, color, accent, 1.05);
    const count = this.isMobile ? 28 : 48;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (this.isMobile ? 65 : 98) + Math.random() * 68;
      this.particles.push(
        this.acquireParticle(
          cx,
          cy,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd - 18,
          1.35 + Math.random() * 0.5,
          Math.random() > 0.4 ? HERO_IVORY : HERO_GOLD,
          2.0 + Math.random() * 0.9,
          0.956,
          56,
          'willow',
          { twinkleSpeed: 3 + Math.random() * 2, withTrail: true, trailLen: 10 },
        ),
      );
    }
  }

  private spawnLantern(x?: number, y?: number): void {
    const maxLanterns = this.isMobile ? 16 : 27;
    if (this.lanterns.length >= maxLanterns) return;

    // Vary distance depth: far lanterns are small/slow/dim, near ones bigger/warmer/brighter
    const depth = Math.pow(Math.random(), 1.15);
    const tone = LANTERN_TONES[Math.floor(Math.random() * LANTERN_TONES.length)];
    const minSize = this.isMobile ? 5.2 : 6.0;
    const maxSize = this.isMobile ? 13.5 : 17.5;
    const size = lerp(minSize, maxSize, depth);

    const lx = x ?? this.width * (0.04 + Math.random() * 0.92);
    // Start just behind the skyline so fanush naturally rise from behind the buildings
    const ly = y ?? this.scene.waterY - lerp(12, 34, depth) + Math.random() * 14;

    this.lanterns.push({
      x: lx,
      y: ly,
      vx: (Math.random() - 0.38) * lerp(7, 16, depth),
      vy: -lerp(7.5, 19.5, depth) * (0.88 + Math.random() * 0.24),
      size,
      depth,
      paperTop: tone.top,
      paperMid: tone.mid,
      paperLow: tone.low,
      glowRgb: tone.glow,
      swayPhase: Math.random() * Math.PI * 2,
      swaySpeed: 0.42 + Math.random() * 0.46,
      swayAmp: lerp(4, 13, depth),
      flickerPhase: Math.random() * Math.PI * 2,
      alpha: 0,
      maxAlpha: lerp(0.38, 0.92, depth),
      tilt: (Math.random() - 0.5) * 0.14,
    });

    // Keep lanterns sorted back-to-front by depth for authentic layering
    this.lanterns.sort((a, b) => a.depth - b.depth);
  }

  private queueGrandFinale(): void {
    const pts = this.scene.launchPoints;
    const count = this.isMobile ? 5 : 6;
    const duration = 3.2;

    for (let i = 0; i < count; i++) {
      const spread = i / Math.max(1, count - 1);
      const zone = i % 3;
      const spec = this.rollSizeTier(true);
      const target = this.pickSpacedSkyTarget(spec.sizeTier, zone);
      const base = pts[Math.floor(Math.random() * pts.length)] ?? {
        x: target.x,
        y: this.scene.waterY - 72,
      };
      const colorIdx = this.nextColorIndex();
      const shellType = this.nextShellType();

      this.queuedLaunches.push({
        delay: spread * duration,
        startX: clamp(base.x + (Math.random() - 0.5) * 24, this.width * 0.05, this.width * 0.95),
        startY: base.y,
        targetX: target.x,
        targetY: target.y,
        shellType,
        colorIdx,
        scale: spec.scale,
        sizeTier: spec.sizeTier,
        lifeScale: spec.lifeScale,
        brightness: spec.brightness,
        twoColor: Math.random() < 0.65,
        fadeShift: Math.random() < 0.55,
      });
    }
  }

  private pickRandomCelebrationLaunch(): QueuedLaunch {
    const pts = this.scene.launchPoints;
    const base = pts[Math.floor(Math.random() * pts.length)] ?? {
      x: this.width * 0.5,
      y: this.scene.waterY - 70,
    };

    const spec = this.rollSizeTier();
    const target = this.pickSpacedSkyTarget(spec.sizeTier);

    return {
      delay: 0,
      startX: clamp(base.x + (Math.random() - 0.5) * 26, this.width * 0.05, this.width * 0.95),
      startY: base.y,
      targetX: target.x,
      targetY: target.y,
      shellType: this.nextShellType(),
      colorIdx: this.nextColorIndex(),
      scale: spec.scale,
      sizeTier: spec.sizeTier,
      lifeScale: spec.lifeScale,
      brightness: spec.brightness,
      twoColor: Math.random() < 0.52,
      fadeShift: Math.random() < 0.44,
    };
  }

  private fireQueuedLaunch(q: QueuedLaunch): void {
    const pal = VIVID_PALETTE[q.colorIdx];
    const secondPal = VIVID_PALETTE[this.pickDistinctColorIndex(q.colorIdx)];
    this.launchRocket({
      startX: q.startX,
      startY: q.startY,
      targetX: q.targetX,
      targetY: q.targetY,
      shellType: q.shellType,
      color: pal.primary,
      accentColor: q.twoColor ? secondPal.primary : pal.accent,
      fadeToColor: q.fadeShift ? secondPal.primary : undefined,
      scale: q.scale,
      sizeTier: q.sizeTier,
      lifeScale: q.lifeScale,
      brightness: q.brightness,
      twoColor: q.twoColor,
      isHero: false,
      pauseDuration: 0.06 + Math.random() * 0.08,
    });
  }

  private loop = (now: number): void => {
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(rawDt, 0.05);

    this.update(dt);
    this.render();

    this.rafId = requestAnimationFrame(this.loop);
  };

  private update(dt: number): void {
    this.elapsed += dt;
    this.phaseTime += dt;
    if (this.userLaunchCooldown > 0) this.userLaunchCooldown -= dt;

    // Gentle cloud drift
    for (const c of this.scene.clouds) {
      c.x += c.speed * dt;
      if (c.x - c.width > this.width + 60) {
        c.x = -c.width * 0.75;
      }
    }

    // Subtle organic window switching on & off
    for (let li = 0; li < 3; li++) {
      for (const b of this.scene.layers[li]) {
        for (const win of b.windows) {
          win.nextChangeAt -= dt;
          if (win.nextChangeAt <= 0) {
            win.nextChangeAt = 10 + Math.random() * 34;
            if (win.state === 'dark') {
              // Rare warm light turning on
              if (Math.random() < 0.055) {
                const r = Math.random();
                win.state =
                  r < 0.24
                    ? 'cream'
                    : r < 0.56
                      ? 'warm'
                      : r < 0.78
                        ? 'amber'
                        : r < 0.92
                          ? 'peach'
                          : 'cool';
                const dim = li === 0 ? 0.56 : li === 1 ? 0.76 : 0.94;
                win.targetAlpha = (0.38 + Math.random() * 0.52) * dim;
              }
            } else {
              // Occasionally turning off or gently dimming
              if (Math.random() < 0.16) {
                win.targetAlpha = 0;
              }
            }
          }
          if (Math.abs(win.alpha - win.targetAlpha) > 0.004) {
            win.alpha = lerp(win.alpha, win.targetAlpha, dt * 1.4);
            if (win.targetAlpha === 0 && win.alpha < 0.015) {
              win.state = 'dark';
              win.alpha = 0;
            }
          }
        }
      }
    }

    // Decay explosion flash illumination & ambient sky warmth
    this.subtleSkyGlow = Math.max(0, this.subtleSkyGlow - dt * 0.12);
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.intensity -= f.decay * dt;
      if (f.intensity <= 0.005) {
        this.flashes.splice(i, 1);
      }
    }

    // Update shockwave rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      ring.radius = lerp(ring.radius, ring.maxRadius, dt * 5.2);
      ring.alpha -= dt * 0.9;
      if (ring.alpha <= 0.005) this.rings.splice(i, 1);
    }

    // Update smoke wisps
    for (let i = this.smokeWisps.length - 1; i >= 0; i--) {
      const s = this.smokeWisps[i];
      s.life += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= Math.pow(0.75, dt);
      s.vy *= Math.pow(0.75, dt);
      s.radius += s.growRate * dt;
      if (s.life >= s.maxLife) this.smokeWisps.splice(i, 1);
    }

    // Update rockets
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.age += dt;

      if (r.state === 'climbing') {
        r.vy += r.gravity * dt;
        r.vx += r.windDrift * dt;
        const wobble = Math.sin(r.age * 9.5 + r.wobblePhase) * r.wobbleAmp * Math.min(1, r.age * 2);
        r.x += (r.vx + wobble) * dt;
        r.y += r.vy * dt;

        r.trail.push({ x: r.x, y: r.y, alpha: 1 });
        if (r.trail.length > 26) r.trail.shift();

        // Emit golden sparks along rocket tail (using pool)
        r.sparkAccum += dt * (r.isHero ? 64 : 26);
        while (r.sparkAccum >= 1) {
          r.sparkAccum -= 1;
          const speedScale = r.isHero ? 1 : 0.72;
          this.particles.push(
            this.acquireParticle(
              r.x + (Math.random() - 0.5) * 2.5,
              r.y + (Math.random() - 0.5) * 2.5,
              -r.vx * 0.14 + (Math.random() - 0.5) * 32 * speedScale,
              -r.vy * 0.08 + (Math.random() * 28 + 10) * speedScale,
              1.0 + Math.random() * 0.85,
              Math.random() > 0.4 ? { r: 252, g: 222, b: 158 } : { r: 236, g: 162, b: 92 },
              0.24 + Math.random() * 0.28,
              0.94,
              78,
              'trail',
              { alpha: 0.9, twinkleSpeed: 6 },
            ),
          );
        }

        // Thin smoke wisps behind rocket climb
        r.smokeAccum += dt * (r.isHero ? 18 : 8);
        while (r.smokeAccum >= 1) {
          r.smokeAccum -= 1;
          this.pushSmokeWisp({
            x: r.x + (Math.random() - 0.5) * 4,
            y: r.y + 4,
            vx: 6 + (Math.random() - 0.5) * 8,
            vy: (Math.random() - 0.5) * 5,
            radius: r.isHero ? 5.5 : 3.8,
            growRate: 9 + Math.random() * 6,
            alpha: r.isHero ? 0.085 : 0.048,
            life: 0,
            maxLife: 1.3 + Math.random() * 0.8,
          });
        }

        // Slow to near-zero vertical velocity near apex, then pause briefly
        if (r.vy >= -12 || r.age >= r.expectedFlight * 0.98) {
          r.state = 'paused';
          r.pauseTimer = 0;
        }
      } else if (r.state === 'paused') {
        r.pauseTimer += dt;
        // Faint breathless drifting during brief hang-time pause
        r.x += r.vx * 0.08 * dt;
        r.y += 14 * dt;
        for (const t of r.trail) t.alpha *= Math.pow(0.08, dt);

        if (r.pauseTimer >= r.pauseDuration) {
          r.state = 'done';
          this.detonateRocket(r);
          this.rockets.splice(i, 1);
          continue;
        }
      }

      for (const t of r.trail) t.alpha = Math.max(0, t.alpha - dt * 1.9);
    }

    // Update active burst tracker (prunes finished clouds for accurate 3-5 visible count, max 6)
    for (let i = this.activeBursts.length - 1; i >= 0; i--) {
      if (this.elapsed >= this.activeBursts[i].expiresAt) {
        this.activeBursts.splice(i, 1);
      }
    }

    // Update free particles (sparks, willow, palm, crackle, trails, core flashes) with pooling
    let cracklePopsThisFrame = 0;
    let cracklePanSum = 0;
    const maxFreeParticles = this.isMobile ? 500 : 1320;

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        if (p.kind === 'crackleSeed' && p.canCrackle && !p.crackled && this.particles.length < maxFreeParticles) {
          p.crackled = true;
          cracklePopsThisFrame++;
          cracklePanSum += (p.x / this.width) * 2 - 1;
          const pops = this.isMobile ? 3 : 5;
          for (let j = 0; j < pops; j++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 28 + Math.random() * 58;
            this.particles.push(
              this.acquireParticle(
                p.x,
                p.y,
                Math.cos(ang) * spd,
                Math.sin(ang) * spd,
                1.0 + Math.random() * 0.5,
                j % 2 === 0 ? { r: 252, g: 244, b: 222 } : p.color,
                0.18 + Math.random() * 0.22,
                0.9,
                48,
                'cracklePop',
                { twinkleSpeed: 16 },
              ),
            );
          }
        }
        this.releaseParticle(p);
        this.particles.splice(i, 1);
        continue;
      }

      if (p.kind === 'flashCore') continue;

      p.prevX = p.x;
      p.prevY = p.y;

      const dragFactor = Math.pow(p.drag, dt * 60);
      p.vx *= dragFactor;
      p.vy *= dragFactor;
      p.vy += p.gravity * dt;

      // Subtle breeze sway on willow and palm trails
      if (p.kind === 'willow' || p.kind === 'palm') {
        p.vx += Math.sin(this.elapsed * 1.4 + p.twinklePhase) * 4 * dt;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.trail) {
        p.trail.push({ x: p.x, y: p.y });
        const maxLen = p.trailLen ?? (p.kind === 'willow' ? 11 : p.kind === 'palm' ? 14 : p.kind === 'ring' ? 6 : 5);
        if (p.trail.length > maxLen) p.trail.shift();
      }

      const norm = p.life / p.maxLife;
      const baseFade =
        p.kind === 'willow' || p.kind === 'palm' ? Math.pow(1 - norm, 1.3) : Math.pow(1 - norm, 1.62);
      const twinkle = 0.72 + 0.28 * Math.sin(this.elapsed * p.twinkleSpeed + p.twinklePhase);
      p.alpha = clamp(baseFade * (p.baseAlpha ?? 1) * (norm > 0.35 ? twinkle : 1), 0, 1);
    }

    if (cracklePopsThisFrame > 0) {
      this.sound.playCrackleBurst(cracklePopsThisFrame, cracklePanSum / cracklePopsThisFrame);
    }

    // Update hero formation particles ("HAPPY NEW YEAR 2027")
    if (this.formationParticles.length > 0) {
      let formedCount = 0;
      for (const p of this.formationParticles) {
        p.life += dt;
        p.prevX = p.x;
        p.prevY = p.y;

        const delay = p.formDelay ?? 1.3;
        if (p.life < delay) {
          // Pure gravity + air drag phase after burst
          const dragFactor = Math.pow(p.drag, dt * 60);
          p.vx *= dragFactor;
          p.vy *= dragFactor;
          p.vy += p.gravity * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.trail) {
            p.trail.push({ x: p.x, y: p.y });
            if (p.trail.length > 7) p.trail.shift();
          }
        } else {
          // Gracefully drift together into shimmering serif letters
          p.formBlend = Math.min(1, (p.formBlend ?? 0) + dt * 0.72);
          const ease = smoothstep(0, 1, p.formBlend);

          const tx = (p.tx ?? p.x) + Math.sin(this.elapsed * 0.75 + (p.formPhase ?? 0)) * (this.phase === 'celebration' ? 0.85 : 0.45);
          const ty = (p.ty ?? p.y) + Math.cos(this.elapsed * 0.68 + (p.formPhase ?? 0) * 1.3) * (this.phase === 'celebration' ? 0.75 : 0.35);

          const dx = tx - p.x;
          const dy = ty - p.y;

          // Spring-damped drift with gentle swirl before settling
          const pull = lerp(2.2, 7.4, ease);
          p.vx = p.vx * Math.pow(0.06, dt) + dx * pull * dt * 8.5;
          p.vy = p.vy * Math.pow(0.06, dt) + dy * pull * dt * 8.5;
          p.x += p.vx * dt;
          p.y += p.vy * dt;

          if (p.formBlend > 0.78) formedCount++;
          if (p.trail && p.trail.length > 0 && p.formBlend > 0.45) {
            p.trail.shift();
          }
        }

        const shimmer = 0.7 + 0.3 * Math.sin(this.elapsed * p.twinkleSpeed + p.twinklePhase);
        p.alpha = clamp(shimmer * this.formationDimFactor, 0.25, 1);
      }

      if (this.phase === 'formation') {
        if (!this.formationHoldStarted && formedCount > this.formationParticles.length * 0.62) {
          this.formationHoldStarted = true;
          this.phaseTime = 0;
          this.sound.playFormationShimmer();
        }
        if (this.formationHoldStarted) {
          // Cross-fade smoothly from gathered sparks into crisp solid Cinzel text within 1.5s
          this.titleRevealProgress = Math.min(1, this.titleRevealProgress + dt / 1.5);
        }
        if (this.formationHoldStarted && this.titleRevealProgress >= 1 && this.phaseTime > 1.85) {
          this.setPhase('celebration');
          // Release initial fanush sky lanterns from behind buildings
          const initialWave = this.isMobile ? 7 : 12;
          for (let i = 0; i < initialWave; i++) {
            const lx = this.width * (0.06 + (i / initialWave) * 0.88 + (Math.random() - 0.5) * 0.05);
            const ly = this.scene.waterY - 10 - Math.random() * (this.scene.horizonY * 0.38);
            this.spawnLantern(lx, ly);
          }
          // Kick off brisk celebration immediately with spaced left/right pair so sky fills fast
          this.fireQueuedLaunch(this.pickRandomCelebrationLaunch());
          const second = this.pickRandomCelebrationLaunch();
          second.delay = 0.45;
          this.queuedLaunches.push(second);
          this.autoShowTimer = 0.85;
          this.finaleTimer = 60;
        }
      } else if (this.phase === 'celebration') {
        this.titleRevealProgress = Math.min(1, this.titleRevealProgress + dt / 1.5);
        this.formationDimFactor = lerp(this.formationDimFactor, 0.96, dt * 1.1);
      }
    }

    // Update sky lanterns (fanush) rising gently from behind buildings
    for (let i = this.lanterns.length - 1; i >= 0; i--) {
      const l = this.lanterns[i];
      l.alpha = Math.min(l.maxAlpha, l.alpha + dt * 0.42);
      l.x += (l.vx + Math.sin(this.elapsed * l.swaySpeed + l.swayPhase) * l.swayAmp) * dt;
      l.y += l.vy * dt;
      l.tilt = Math.sin(this.elapsed * l.swaySpeed * 0.88 + l.swayPhase) * 0.085;
      if (l.y < -60 || l.x < -60 || l.x > this.width + 60) {
        this.lanterns.splice(i, 1);
      }
    }

    // Count down brief wish-launch breath
    if (this.wishPauseTimer > 0) {
      this.wishPauseTimer = Math.max(0, this.wishPauseTimer - dt);
    }

    // Process queued launches while respecting the hard cap of max 6 visible fireworks at once
    if (this.wishPauseTimer <= 0) {
      for (let i = this.queuedLaunches.length - 1; i >= 0; i--) {
        const q = this.queuedLaunches[i];
        q.delay -= dt;
        if (q.delay <= 0) {
          if (this.getVisibleFireworkCount() < 6) {
            this.fireQueuedLaunch(q);
            this.queuedLaunches.splice(i, 1);
          } else {
            q.delay = 0.25;
          }
        }
      }
    }

    // Brisk celebration: launch every 0.6–1.2s, keep 3–5 visible at once, never exceed 6
    if (this.phase === 'celebration') {
      if (this.wishPauseTimer <= 0) {
        this.finaleTimer -= dt;
        if (this.finaleTimer <= 0) {
          this.finaleTimer = 60;
          this.queueGrandFinale();
        }

        if (this.queuedLaunches.length === 0) {
          this.autoShowTimer -= dt;
          if (this.autoShowTimer <= 0) {
            const visible = this.getVisibleFireworkCount();
            if (visible < 6) {
              this.fireQueuedLaunch(this.pickRandomCelebrationLaunch());
              const nextVisible = visible + 1;
              // Keep 3–5 visible with zero long gaps
              this.autoShowTimer =
                nextVisible < 3
                  ? 0.6 + Math.random() * 0.22
                  : nextVisible >= 5
                    ? 0.98 + Math.random() * 0.22
                    : 0.6 + Math.random() * 0.6;
            } else {
              this.autoShowTimer = 0.25;
            }
          }
        }
      }

      // Continuously release small clusters of fanush lanterns (20–30 desktop, 12–18 mobile)
      this.lanternSpawnTimer -= dt;
      if (this.lanternSpawnTimer <= 0) {
        const targetCount = this.isMobile ? 15 : 26;
        if (this.lanterns.length < targetCount) {
          const batch = Math.min(targetCount - this.lanterns.length, this.isMobile ? 2 : 2 + (Math.random() > 0.5 ? 1 : 0));
          for (let b = 0; b < batch; b++) {
            this.spawnLantern();
          }
          this.lanternSpawnTimer = 1.6 + Math.random() * 1.4;
        } else {
          this.lanternSpawnTimer = 1.8;
        }
      }
    }
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const w = this.width;
    const h = this.height;
    const waterY = this.scene.waterY;

    // 1. Deep navy sky with faint warm city glow right at the horizon
    this.drawSky(ctx, w, waterY);

    // 2. Stars
    this.drawStars(ctx);

    // 3. Soft Moon
    if (this.moonSprite) {
      const half = this.moonSprite.width / 2;
      ctx.drawImage(this.moonSprite, this.scene.moonX - half, this.scene.moonY - half);
    }

    // 4. Slow thin clouds (catch faint horizon & explosion light)
    this.drawClouds(ctx);

    // 5. Sky explosion flashes in the atmosphere behind the city
    this.drawSkyFlashes(ctx, waterY);

    // 6. Smoke wisps (catching warm ambient light from active flashes)
    this.drawSmoke(ctx);

    // 7. Distant sky lanterns behind/between sky elements
    this.drawLanterns(ctx);

    // 8. 3-Layer City Skyline with atmospheric haze + explosion rim lighting + dynamic windows
    this.drawCityLayers(ctx, w, waterY);

    // 9. Rockets, shockwave rings, sparks, willow trails, formation letters
    this.drawShockwaves(ctx);
    this.drawRockets(ctx);
    this.drawParticles(ctx);
    this.drawFormationParticles(ctx);

    // 10. Waterfront masonry embankment & warm lamps
    this.drawEmbankment(ctx, w, waterY);

    // 11. Rippling River & dynamic reflections of moon, city, lamps, fireworks, flashes & 2027 letters
    this.drawRiverAndReflections(ctx, w, h, waterY);
  }

  private drawSky(ctx: CanvasRenderingContext2D, w: number, waterY: number): void {
    const grad = ctx.createLinearGradient(0, 0, 0, waterY);
    grad.addColorStop(0, '#050a14');
    grad.addColorStop(0.42, '#091220');
    grad.addColorStop(0.76, '#101b2c');
    grad.addColorStop(0.92, '#1a2230');
    grad.addColorStop(1, '#2a2626'); // faint warm sodium horizon glow, zero purple
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, waterY + 2);

    // Faint centered dome of warm city light haze
    const glowAlpha = 0.14 + this.subtleSkyGlow * 0.18;
    const haze = ctx.createRadialGradient(w * 0.5, waterY, 10, w * 0.5, waterY, w * 0.62);
    haze.addColorStop(0, `rgba(218, 166, 104, ${glowAlpha.toFixed(3)})`);
    haze.addColorStop(0.42, `rgba(142, 118, 92, ${(glowAlpha * 0.34).toFixed(3)})`);
    haze.addColorStop(1, 'rgba(18, 28, 42, 0)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, w, waterY);
  }

  private drawStars(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const s of this.scene.stars) {
      const tw = 0.68 + 0.32 * Math.sin(this.elapsed * s.twinkleSpeed + s.twinklePhase);
      ctx.globalAlpha = s.baseAlpha * tw;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fill();

      // Delicate micro cross-glint on the largest stars only
      if (s.radius > 1.55) {
        ctx.globalAlpha = s.baseAlpha * tw * 0.35;
        ctx.fillRect(s.x - s.radius * 2.4, s.y - 0.4, s.radius * 4.8, 0.8);
        ctx.fillRect(s.x - 0.4, s.y - s.radius * 2.4, 0.8, s.radius * 4.8);
      }
    }
    ctx.restore();
  }

  private drawClouds(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const c of this.scene.clouds) {
      // Calculate subtle warm illumination from nearby active firework flashes
      let flashTint: RGB = { r: 170, g: 186, b: 208 };
      let flashBoost = 0;
      for (const f of this.flashes) {
        const d = Math.hypot(c.x - f.x, c.y - f.y);
        if (d < f.radius * 1.15) {
          const factor = (1 - d / (f.radius * 1.15)) * f.intensity * 0.45;
          if (factor > flashBoost) {
            flashBoost = factor;
            flashTint = f.color;
          }
        }
      }

      const r = Math.round(lerp(138, flashTint.r, Math.min(1, flashBoost * 2.2)));
      const g = Math.round(lerp(154, flashTint.g, Math.min(1, flashBoost * 2.2)));
      const b = Math.round(lerp(178, flashTint.b, Math.min(1, flashBoost * 2.2)));

      for (const p of c.puffs) {
        const px = c.x + p.ox;
        const py = c.y + p.oy;
        const grad = ctx.createRadialGradient(px, py, 2, px, py, p.rx);
        const a = Math.min(0.22, p.alpha + flashBoost * 0.14);
        grad.addColorStop(0, `rgba(${r},${g},${b},${a.toFixed(3)})`);
        grad.addColorStop(0.6, `rgba(${r},${g},${b},${(a * 0.42).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
        ctx.save();
        ctx.translate(px, py);
        ctx.scale(1, p.ry / p.rx);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, p.rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  private drawSkyFlashes(ctx: CanvasRenderingContext2D, waterY: number): void {
    if (this.flashes.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (const f of this.flashes) {
      const grad = ctx.createRadialGradient(f.x, f.y, 4, f.x, f.y, f.radius);
      grad.addColorStop(0, rgba(f.color, f.intensity * 0.34));
      grad.addColorStop(0.32, rgba(f.color, f.intensity * 0.13));
      grad.addColorStop(0.7, rgba(f.color, f.intensity * 0.035));
      grad.addColorStop(1, rgba(f.color, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.width, waterY);
    }
    ctx.restore();
  }

  private drawSmoke(ctx: CanvasRenderingContext2D): void {
    if (this.smokeWisps.length === 0) return;
    ctx.save();
    for (const s of this.smokeWisps) {
      const t = s.life / s.maxLife;
      const a = s.alpha * Math.sin(Math.min(1, t) * Math.PI);
      if (a <= 0.004) continue;

      let r = 132;
      let g = 142;
      let b = 158;
      for (const f of this.flashes) {
        const d = Math.hypot(s.x - f.x, s.y - f.y);
        if (d < f.radius * 0.9) {
          const boost = (1 - d / (f.radius * 0.9)) * f.intensity;
          r = Math.min(255, r + f.color.r * boost * 0.45);
          g = Math.min(255, g + f.color.g * boost * 0.45);
          b = Math.min(255, b + f.color.b * boost * 0.45);
        }
      }

      const grad = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.radius);
      grad.addColorStop(0, `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a.toFixed(3)})`);
      grad.addColorStop(1, `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawLanterns(ctx: CanvasRenderingContext2D): void {
    if (this.lanterns.length === 0) return;
    ctx.save();
    for (const l of this.lanterns) {
      const flicker = 0.86 + 0.14 * Math.sin(this.elapsed * 5.2 + l.flickerPhase);
      // Dim lanterns slightly behind "HAPPY NEW YEAR 2027" for clean readability
      const textOcc = this.getTextOcclusionFactor(l.x, l.y, 0.26);
      const a = l.alpha * flicker * textOcc;
      if (a <= 0.015) continue;

      // Soft warm atmospheric halo proportional to depth
      const haloR = l.size * (2.6 + l.depth * 0.9);
      const halo = ctx.createRadialGradient(l.x, l.y, 0.8, l.x, l.y, haloR);
      halo.addColorStop(0, rgba(l.glowRgb, a * (0.28 + l.depth * 0.1)));
      halo.addColorStop(0.45, rgba(l.glowRgb, a * 0.08));
      halo.addColorStop(1, rgba(l.glowRgb, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(l.x, l.y, haloR, 0, Math.PI * 2);
      ctx.fill();

      // Fanush paper lantern body (warm orange, red, and yellow tones)
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.rotate(l.tilt);

      const bw = l.size * 0.72;
      const bh = l.size;
      const bodyGrad = ctx.createLinearGradient(0, -bh * 0.52, 0, bh * 0.5);
      bodyGrad.addColorStop(0, `${l.paperTop}${(a * 0.86).toFixed(3)})`);
      bodyGrad.addColorStop(0.54, `${l.paperMid}${(a * 0.96).toFixed(3)})`);
      bodyGrad.addColorStop(1, `${l.paperLow}${a.toFixed(3)})`);

      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.moveTo(-bw * 0.36, -bh * 0.48);
      ctx.quadraticCurveTo(-bw * 0.68, -bh * 0.06, -bw * 0.34, bh * 0.48);
      ctx.lineTo(bw * 0.34, bh * 0.48);
      ctx.quadraticCurveTo(bw * 0.68, -bh * 0.06, bw * 0.36, -bh * 0.48);
      ctx.closePath();
      ctx.fill();

      // Softly flickering flame core at base
      const flameScale = 0.85 + 0.25 * Math.sin(this.elapsed * 9.5 + l.flickerPhase * 2);
      ctx.fillStyle = `rgba(255, 246, 214, ${Math.min(1, a * 1.05).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(0, bh * 0.35, Math.max(0.9, l.size * 0.13 * flameScale), 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
    ctx.restore();
  }

  private drawCityLayers(ctx: CanvasRenderingContext2D, w: number, waterY: number): void {
    const hazeColors = [
      'rgba(34, 44, 58, 0.34)', // richer atmospheric mist on distant towers
      'rgba(24, 32, 46, 0.24)',
      'rgba(16, 22, 32, 0.06)',
    ];

    for (let li = 0; li < 3; li++) {
      // Static architectural facade cache (side faces, floor lines, frames, balconies, AC units, tanks, moonlit rims)
      ctx.drawImage(this.layerCanvases[li], 0, 0, w, waterY);

      // Dynamic firework color washes briefly lighting building walls and rooftops
      if (this.flashes.length > 0 && this.litScratchCtx) {
        const sctx = this.litScratchCtx;
        const sw = this.litScratchCanvas.width;
        const sh = this.litScratchCanvas.height;
        sctx.globalCompositeOperation = 'source-over';
        sctx.clearRect(0, 0, sw, sh);

        sctx.globalCompositeOperation = 'lighter';
        const layerLightScale = li === 0 ? 0.28 : li === 1 ? 0.36 : 0.44;
        for (const f of this.flashes) {
          const gx = f.x * 0.5;
          const gy = f.y * 0.5;
          const gr = f.radius * 0.54;
          const grad = sctx.createRadialGradient(gx, gy, 2, gx, gy, gr);
          grad.addColorStop(0, rgba(f.color, f.intensity * layerLightScale));
          grad.addColorStop(0.55, rgba(f.color, f.intensity * layerLightScale * 0.42));
          grad.addColorStop(1, rgba(f.color, 0));
          sctx.fillStyle = grad;
          sctx.fillRect(0, 0, sw, sh);
        }

        sctx.globalCompositeOperation = 'destination-in';
        sctx.drawImage(this.layerCanvases[li], 0, 0, sw, sh);
        sctx.globalCompositeOperation = 'source-over';

        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.drawImage(this.litScratchCanvas, 0, 0, w, waterY);
        ctx.restore();
      }

      // Dynamic lit windows in proper rows with varied warm tones and realistic curtains
      for (const b of this.scene.layers[li]) {
        for (const win of b.windows) {
          if (win.state === 'dark' || win.alpha <= 0.01) continue;
          const baseRgb =
            win.state === 'cream'
              ? '252, 238, 206'
              : win.state === 'warm'
                ? '246, 208, 134'
                : win.state === 'amber'
                  ? '232, 168, 84'
                  : win.state === 'peach'
                    ? '242, 184, 138'
                    : '214, 228, 242';

          if (win.curtainType === 'blind') {
            // Partially pulled-down horizontal blind: lower glass bright, upper dimmed
            const openH = win.h * win.curtainRatio;
            ctx.fillStyle = `rgba(${baseRgb}, ${(win.alpha * 0.34).toFixed(3)})`;
            ctx.fillRect(win.x, win.y, win.w, win.h - openH);
            ctx.fillStyle = `rgba(${baseRgb}, ${win.alpha.toFixed(3)})`;
            ctx.fillRect(win.x, win.y + (win.h - openH), win.w, openH);
          } else if (win.curtainType === 'sides') {
            // Vertical drapes framing a bright warm center opening
            const drapeW = Math.max(0.7, win.w * 0.24);
            ctx.fillStyle = `rgba(${baseRgb}, ${win.alpha.toFixed(3)})`;
            ctx.fillRect(win.x, win.y, win.w, win.h);
            ctx.fillStyle = `rgba(18, 20, 28, ${(0.42 + (1 - win.alpha) * 0.2).toFixed(3)})`;
            ctx.fillRect(win.x, win.y, drapeW, win.h);
            ctx.fillRect(win.x + win.w - drapeW, win.y, drapeW, win.h);
          } else if (win.curtainType === 'sheer') {
            // Diffused translucent curtain glow
            ctx.fillStyle = `rgba(${baseRgb}, ${(win.alpha * 0.72).toFixed(3)})`;
            ctx.fillRect(win.x, win.y, win.w, win.h);
          } else {
            ctx.fillStyle = `rgba(${baseRgb}, ${win.alpha.toFixed(3)})`;
            ctx.fillRect(win.x, win.y, win.w, win.h);
          }
        }

        // Subtle aviation beacons blinking slowly on tallest masts
        for (const p of b.props) {
          if (p.type === 'beacon') {
            const pulse = Math.pow(0.5 + 0.5 * Math.sin(this.elapsed * 1.65 + (p.blinkPhase ?? 0)), 3);
            if (pulse > 0.12) {
              ctx.fillStyle = `rgba(218, 72, 62, ${(pulse * 0.85).toFixed(3)})`;
              ctx.beginPath();
              ctx.arc(b.x + p.x, p.y, 1.5, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = `rgba(218, 72, 62, ${(pulse * 0.18).toFixed(3)})`;
              ctx.beginPath();
              ctx.arc(b.x + p.x, p.y, 6, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }

      // Atmospheric mist veil between city depth layers for authentic distance separation
      if (li < 2) {
        const veilH = li === 0 ? Math.min(260, waterY * 0.42) : Math.min(200, waterY * 0.3);
        const hazeGrad = ctx.createLinearGradient(0, waterY - veilH, 0, waterY);
        hazeGrad.addColorStop(0, 'rgba(22, 32, 48, 0)');
        hazeGrad.addColorStop(1, hazeColors[li]);
        ctx.fillStyle = hazeGrad;
        ctx.fillRect(0, waterY - veilH, w, veilH);
      }
    }
  }

  private drawEmbankment(ctx: CanvasRenderingContext2D, w: number, waterY: number): void {
    // Low stone seawall anchoring the foreground city to the river
    ctx.fillStyle = '#070c14';
    ctx.fillRect(0, waterY - 3, w, 5);
    ctx.fillStyle = 'rgba(130, 144, 162, 0.16)';
    ctx.fillRect(0, waterY - 3, w, 1);

    // Warm waterfront promenade lamps
    for (const lamp of this.scene.bankLights) {
      const f = 0.9 + 0.1 * Math.sin(this.elapsed * 2.1 + lamp.flickerPhase);
      const glow = ctx.createRadialGradient(lamp.x, lamp.y - 2, 0, lamp.x, lamp.y - 2, 13);
      glow.addColorStop(0, rgba(lamp.color, lamp.alpha * 0.42 * f));
      glow.addColorStop(1, rgba(lamp.color, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y - 2, 13, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = rgba(lamp.color, lamp.alpha * f);
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y - 2, lamp.radius * 0.68, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawShockwaves(ctx: CanvasRenderingContext2D): void {
    if (this.rings.length === 0) return;
    ctx.save();
    for (const ring of this.rings) {
      const textOcc = this.getTextOcclusionFactor(ring.x, ring.y, 0.28);
      ctx.strokeStyle = rgba(ring.color, ring.alpha * 0.42 * textOcc);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawRockets(ctx: CanvasRenderingContext2D): void {
    if (this.rockets.length === 0) return;
    ctx.save();
    for (const r of this.rockets) {
      // Tapered glowing trail behind climbing rocket
      if (r.trail.length > 1) {
        for (let i = 1; i < r.trail.length; i++) {
          const prev = r.trail[i - 1];
          const curr = r.trail[i];
          const ratio = i / r.trail.length;
          ctx.strokeStyle = `rgba(248, 216, 152, ${(curr.alpha * ratio * 0.62).toFixed(3)})`;
          ctx.lineWidth = (r.isHero ? 2.6 : 1.7) * ratio;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.stroke();
        }
      }

      // Rocket bright burning head (dims slightly during breathless apex pause)
      const headAlpha = r.state === 'paused' ? 0.52 + 0.38 * (1 - r.pauseTimer / r.pauseDuration) : 1;
      const haloR = r.isHero ? 15 : 10;
      const halo = ctx.createRadialGradient(r.x, r.y, 0.5, r.x, r.y, haloR);
      halo.addColorStop(0, `rgba(255, 246, 224, ${headAlpha.toFixed(3)})`);
      halo.addColorStop(0.35, `rgba(246, 198, 120, ${(headAlpha * 0.45).toFixed(3)})`);
      halo.addColorStop(1, 'rgba(246, 198, 120, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(r.x, r.y, haloR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = `rgba(255, 250, 236, ${headAlpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.isHero ? 2.2 : 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    if (this.particles.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const p of this.particles) {
      if (p.alpha <= 0.01) continue;

      // Softly dim sparks passing behind "HAPPY NEW YEAR 2027" for effortless readability
      const textOcc = this.getTextOcclusionFactor(p.x, p.y, 0.28);
      const drawAlpha = p.alpha * textOcc;
      if (drawAlpha <= 0.01) continue;

      if (p.kind === 'flashCore') {
        const norm = p.life / p.maxLife;
        const a = Math.pow(1 - norm, 2.2) * (p.baseAlpha ?? p.alpha) * textOcc;
        const rad = p.size * (1 + norm * 1.4);
        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad);
        grad.addColorStop(0, `rgba(255, 252, 240, ${a.toFixed(3)})`);
        grad.addColorStop(0.45, `rgba(248, 222, 168, ${(a * 0.48).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(248, 222, 168, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      // Smooth color transition while fading for color-shifting shells
      const col = p.endColor
        ? lerpColor(p.color, p.endColor, smoothstep(0.18, 0.92, p.life / p.maxLife))
        : p.color;

      // Draw graceful streaking trail for fireworks, palm fronds & willow weeping sparks
      if (p.trail && p.trail.length > 1) {
        const len = p.trail.length;
        const trailAlphaMul = p.kind === 'palm' ? 0.78 : p.kind === 'willow' ? 0.65 : 0.46;
        const trailWidthMul = p.kind === 'palm' ? 1.15 : p.kind === 'willow' ? 0.95 : 0.8;
        for (let i = 1; i < len; i++) {
          const ratio = i / len;
          const aSeg = drawAlpha * ratio * trailAlphaMul;
          ctx.strokeStyle = rgba(col, aSeg);
          ctx.lineWidth = Math.max(0.7, p.size * ratio * trailWidthMul);
          ctx.beginPath();
          ctx.moveTo(p.trail[i - 1].x, p.trail[i - 1].y);
          ctx.lineTo(p.trail[i].x, p.trail[i].y);
          ctx.stroke();
        }
      }

      // Particle head
      ctx.fillStyle = rgba(col, drawAlpha);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();

      // Subtle soft halo on bright larger sparks
      if (p.size > 1.35 && drawAlpha > 0.3 && p.kind !== 'trail') {
        ctx.fillStyle = rgba(col, drawAlpha * 0.16);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 3.0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private drawFormationParticles(ctx: CanvasRenderingContext2D): void {
    const reveal = smoothstep(0, 1, this.titleRevealProgress);
    const sparkFade = 1 - smoothstep(0.18, 1.0, this.titleRevealProgress);

    // 1. Gathered sparks (cross-fade cleanly out as solid Cinzel text cross-fades in)
    if (this.formationParticles.length > 0 && sparkFade > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      for (const p of this.formationParticles) {
        const a = p.alpha * sparkFade;
        if (a <= 0.01) continue;

        if (p.trail && p.trail.length > 1) {
          const len = p.trail.length;
          for (let i = 1; i < len; i++) {
            const ratio = i / len;
            ctx.strokeStyle = rgba(p.color, a * ratio * 0.42);
            ctx.lineWidth = Math.max(0.7, p.size * ratio * 0.85);
            ctx.beginPath();
            ctx.moveTo(p.trail[i - 1].x, p.trail[i - 1].y);
            ctx.lineTo(p.trail[i].x, p.trail[i].y);
            ctx.stroke();
          }
        }

        ctx.fillStyle = rgba(p.color, a * 0.14);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (p.isHeroLetter ? 2.6 : 2.2), 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = rgba(p.color, Math.min(1, a * 0.96));
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    // 2. Crisp, solid Cinzel title with warm gold gradient, very soft shadow, no thick glow
    if (this.titleLayout && reveal > 0.01) {
      const l = this.titleLayout;

      ctx.save();
      ctx.globalAlpha = reveal;

      // Very soft dark shadow (no thick bloom/glow)
      ctx.shadowColor = 'rgba(4, 8, 16, 0.72)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 2;

      // Top line: HAPPY NEW YEAR
      const topGrad = ctx.createLinearGradient(0, l.topY - l.topFontSize * 0.52, 0, l.topY + l.topFontSize * 0.52);
      topGrad.addColorStop(0, '#fff3cf');
      topGrad.addColorStop(0.48, '#e8c782');
      topGrad.addColorStop(1, '#c5984e');
      ctx.fillStyle = topGrad;

      drawTrackedText(
        ctx,
        l.topLine,
        l.centerX,
        l.topY,
        `500 ${l.topFontSize}px ${TITLE_FONT_FAMILY}`,
        l.topTracking,
      );

      // Bottom line: 2027
      const botGrad = ctx.createLinearGradient(
        0,
        l.bottomY - l.bottomFontSize * 0.52,
        0,
        l.bottomY + l.bottomFontSize * 0.52,
      );
      botGrad.addColorStop(0, '#fff6dc');
      botGrad.addColorStop(0.44, '#efd08a');
      botGrad.addColorStop(1, '#be8e40');
      ctx.fillStyle = botGrad;

      drawTrackedText(
        ctx,
        l.bottomLine,
        l.centerX,
        l.bottomY,
        `600 ${l.bottomFontSize}px ${TITLE_FONT_FAMILY}`,
        l.bottomTracking,
      );

      ctx.restore();

      // 3. A few small, delicate twinkling sparkles along the letter edges
      if (this.titleEdgeSparkles.length > 0 && reveal > 0.35) {
        const edgeAlphaBase = smoothstep(0.35, 1.0, reveal);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const s of this.titleEdgeSparkles) {
          const wave = Math.sin(this.elapsed * s.speed + s.phase);
          if (wave < 0.2) continue;
          const a = Math.pow((wave - 0.2) / 0.8, 1.8) * 0.85 * edgeAlphaBase;
          const arm = s.size * (2.6 + wave * 1.4);

          ctx.fillStyle = `rgba(255, 246, 214, ${a.toFixed(3)})`;
          ctx.fillRect(s.x - arm, s.y - 0.45, arm * 2, 0.9);
          ctx.fillRect(s.x - 0.45, s.y - arm, 0.9, arm * 2);

          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size * 0.68, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  }

  private drawRiverAndReflections(ctx: CanvasRenderingContext2D, w: number, h: number, waterY: number): void {
    const waterH = h - waterY;
    if (waterH <= 0) return;

    // 1. Deep nocturnal river base gradient
    const wGrad = ctx.createLinearGradient(0, waterY, 0, h);
    wGrad.addColorStop(0, '#0c1320');
    wGrad.addColorStop(0.28, '#080e19');
    wGrad.addColorStop(0.75, '#050912');
    wGrad.addColorStop(1, '#04070e');
    ctx.fillStyle = wGrad;
    ctx.fillRect(0, waterY, w, waterH);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, waterY, w, waterH);
    ctx.clip();

    // 2. Explosion light washes shimmering broadly across the water surface
    if (this.flashes.length > 0) {
      ctx.globalCompositeOperation = 'screen';
      for (const f of this.flashes) {
        const refX = f.x;
        const refY = waterY + (waterY - f.y) * 0.28;
        const rad = f.radius * 0.82;
        const grad = ctx.createRadialGradient(refX, refY, 4, refX, refY, rad);
        grad.addColorStop(0, rgba(f.color, f.intensity * 0.38));
        grad.addColorStop(0.45, rgba(f.color, f.intensity * 0.14));
        grad.addColorStop(1, rgba(f.color, 0));
        ctx.fillStyle = grad;
        ctx.fillRect(0, waterY, w, waterH);
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    // 3. Soft rippling city reflection slices (near/mid skyline windows)
    const sliceStep = this.isMobile ? 4 : 3;
    ctx.globalCompositeOperation = 'screen';

    // Moon shimmer path broken by horizontal river ripples
    const moonDistFactor = (waterY - this.scene.moonY) / waterY;
    for (let dy = 2; dy < waterH; dy += sliceStep) {
      const depth = dy / waterH;
      const wave =
        Math.sin(dy * 0.26 - this.elapsed * 1.45) * (2.2 + depth * 6.5) +
        Math.cos(dy * 0.11 + this.elapsed * 0.9) * (1.5 + depth * 3.5);
      const shimmerW = this.scene.moonRadius * (0.9 + depth * 2.2) + Math.abs(wave) * 0.7;
      const a = (0.14 + 0.08 * Math.sin(dy * 0.38 + this.elapsed * 2.3)) * (1 - depth * 0.62) * Math.max(0.5, moonDistFactor);
      ctx.fillStyle = `rgba(222, 218, 204, ${a.toFixed(3)})`;
      ctx.fillRect(this.scene.moonX + wave - shimmerW * 0.5, waterY + dy, shimmerW, 1.5);
    }

    // Warm embankment lamp vertical reflection ribbons
    for (const lamp of this.scene.bankLights) {
      const maxLen = Math.min(waterH * 0.55, 62);
      for (let dy = 2; dy < maxLen; dy += sliceStep) {
        const t = dy / maxLen;
        const wobble = Math.sin(dy * 0.32 - this.elapsed * 2.2 + lamp.flickerPhase) * (1.4 + t * 3.2);
        const segW = (1 - t * 0.35) * (2.8 + Math.abs(wobble) * 0.8);
        const a = lamp.alpha * 0.24 * Math.pow(1 - t, 1.4);
        ctx.fillStyle = rgba(lamp.color, a);
        ctx.fillRect(lamp.x + wobble - segW * 0.5, waterY + dy, segW, 1.4);
      }
    }

    // Subtle reflections of lit near-layer & mid-layer city windows
    for (let li = 1; li <= 2; li++) {
      for (const b of this.scene.layers[li]) {
        for (const win of b.windows) {
          if (win.state === 'dark' || win.alpha < 0.3) continue;
          const mirroredY = waterY + (waterY - win.y) * 0.42;
          if (mirroredY < waterY + 2 || mirroredY > h - 4) continue;
          const depth = (mirroredY - waterY) / waterH;
          const wave = Math.sin(mirroredY * 0.22 - this.elapsed * 1.8 + win.x * 0.04) * (1.5 + depth * 4.5);
          const col =
            win.state === 'cream'
              ? 'rgba(252, 238, 206,'
              : win.state === 'warm'
                ? 'rgba(246, 208, 134,'
                : win.state === 'amber'
                  ? 'rgba(232, 168, 84,'
                  : win.state === 'peach'
                    ? 'rgba(242, 184, 138,'
                    : 'rgba(214, 228, 242,';
          ctx.fillStyle = `${col}${(win.alpha * (1 - depth) * 0.14).toFixed(3)})`;
          ctx.fillRect(win.x + wave - 1, mirroredY, win.w + 2 + depth * 2, 1.6);
        }
      }
    }

    // Reflected warm gold title shimmering faintly across the river
    if (this.titleLayout && (this.formationParticles.length > 0 || this.titleRevealProgress > 0)) {
      const refAlphaBase = Math.max(
        this.formationParticles.length > 0 ? 0.1 : 0,
        this.titleRevealProgress * 0.16,
      );
      const b = this.titleLayout.bounds;
      const sampleTop = Math.max(0, b.cy - b.hh * 0.65);
      const sampleBot = b.cy + b.hh * 0.65;
      for (let sy = sampleTop; sy <= sampleBot; sy += 9) {
        const refY = waterY + (waterY - sy) * 0.32;
        if (refY < waterY + 4 || refY > h - 4) continue;
        const depth = (refY - waterY) / waterH;
        const ripple = Math.sin(refY * 0.28 - this.elapsed * 2.0) * (2.5 + depth * 6);
        const segW = b.hw * (sy > b.cy ? 0.95 : 1.35) * (0.72 + Math.sin(refY * 0.18 + this.elapsed) * 0.16);
        ctx.fillStyle = `rgba(236, 204, 134, ${(refAlphaBase * (1 - depth * 0.65)).toFixed(3)})`;
        ctx.fillRect(b.cx + ripple - segW * 0.5, refY, segW, 1.5);
      }
    }

    // Reflected firework sparks & willow/palm streaks (respecting color shift)
    const pStride = this.isMobile ? 3 : 2;
    for (let i = 0; i < this.particles.length; i += pStride) {
      const p = this.particles[i];
      if (p.alpha < 0.15 || p.kind === 'trail' || p.kind === 'flashCore') continue;
      const refY = waterY + (waterY - p.y) * 0.38;
      if (refY < waterY + 2 || refY > h - 2) continue;
      const depth = (refY - waterY) / waterH;
      const ripple = Math.sin(refY * 0.3 - this.elapsed * 2.5 + p.x * 0.05) * (2.2 + depth * 5.8);
      const streakW = p.size * (2.6 + depth * 4.2);
      const col = p.endColor
        ? lerpColor(p.color, p.endColor, smoothstep(0.18, 0.92, p.life / p.maxLife))
        : p.color;
      ctx.fillStyle = rgba(col, p.alpha * (1 - depth * 0.55) * 0.22);
      ctx.fillRect(p.x + ripple - streakW * 0.5, refY, streakW, 1.5);
    }

    // Faint rippling reflections of rising fanush sky lanterns scaled by depth
    for (const l of this.lanterns) {
      if (l.y < this.scene.horizonY * 0.22) continue;
      const refY = waterY + (waterY - l.y) * 0.44;
      if (refY < waterY + 2 || refY > h - 6) continue;
      const ripple = Math.sin(refY * 0.24 - this.elapsed * 1.9 + l.flickerPhase) * (1.8 + l.depth * 2.6);
      const rw = 3 + l.depth * 8;
      ctx.fillStyle = rgba(l.glowRgb, l.alpha * (0.09 + l.depth * 0.12));
      ctx.fillRect(l.x + ripple - rw * 0.5, refY, rw, 1.8);
    }

    ctx.globalCompositeOperation = 'source-over';

    // 4. Delicate horizontal dark ripple lines across the river surface for tactile depth
    ctx.strokeStyle = 'rgba(200, 214, 232, 0.045)';
    ctx.lineWidth = 1;
    const rippleRows = this.isMobile ? 14 : 20;
    for (let r = 0; r < rippleRows; r++) {
      const t = r / rippleRows;
      const y = waterY + 6 + Math.pow(t, 1.45) * (waterH - 12);
      const offset = (this.elapsed * (6 + t * 14) + r * 97) % (w + 180) - 90;
      const segLen = 28 + t * 76;
      ctx.beginPath();
      ctx.moveTo(offset, y);
      ctx.lineTo(offset + segLen, y);
      ctx.stroke();

      const offset2 = (this.elapsed * (4 + t * 10) + r * 173 + w * 0.5) % (w + 180) - 90;
      ctx.beginPath();
      ctx.moveTo(offset2, y + 1.5);
      ctx.lineTo(offset2 + segLen * 0.72, y + 1.5);
      ctx.stroke();
    }

    // Subtle dark shoreline shadow right beneath the seawall
    const shoreShadow = ctx.createLinearGradient(0, waterY, 0, waterY + 26);
    shoreShadow.addColorStop(0, 'rgba(3, 6, 12, 0.7)');
    shoreShadow.addColorStop(1, 'rgba(3, 6, 12, 0)');
    ctx.fillStyle = shoreShadow;
    ctx.fillRect(0, waterY, w, 26);

    ctx.restore();
  }
}
