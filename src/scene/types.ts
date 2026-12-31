export type ScenePhase = 'idle' | 'launch' | 'formation' | 'celebration';

export type ShellType = 'round' | 'ring' | 'willow' | 'palm' | 'crackle' | 'double' | 'hero' | 'wish';

export type FireworkSizeTier = 'small' | 'medium' | 'large';

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface Star {
  x: number;
  y: number;
  radius: number;
  baseAlpha: number;
  twinkleSpeed: number;
  twinklePhase: number;
  color: string;
}

export interface CloudPuff {
  ox: number;
  oy: number;
  rx: number;
  ry: number;
  alpha: number;
}

export interface Cloud {
  x: number;
  y: number;
  width: number;
  speed: number;
  puffs: CloudPuff[];
}

export type RoofStyle =
  | 'flat'
  | 'parapet'
  | 'stepped'
  | 'gable'
  | 'sloped'
  | 'crown';

export interface RooftopProp {
  type: 'waterTank' | 'antenna' | 'mast' | 'penthouse' | 'railing' | 'chimney' | 'beacon' | 'acUnit';
  x: number; // relative to building left
  y: number; // top of building
  w: number;
  h: number;
  blinkPhase?: number;
}

export interface Balcony {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CityWindow {
  x: number;
  y: number;
  w: number;
  h: number;
  state: 'dark' | 'cream' | 'warm' | 'amber' | 'peach' | 'cool';
  alpha: number;
  targetAlpha: number;
  nextChangeAt: number;
  curtainType: 'none' | 'blind' | 'sides' | 'sheer';
  curtainRatio: number;
}

export interface Building {
  layer: 0 | 1 | 2; // 0 = far, 1 = mid, 2 = near
  x: number;
  y: number;
  w: number;
  h: number;
  sideFaceW: number;
  sideOnLeft: boolean;
  roofStyle: RoofStyle;
  roofHeight: number;
  setbackW?: number;
  setbackH?: number;
  floorSpacing: number;
  baseColor: string;
  trimColor: string;
  sideColor: string;
  litColor: RGB;
  hasCornice: boolean;
  isResidential: boolean;
  props: RooftopProp[];
  balconies: Balcony[];
  windows: CityWindow[];
}

export interface BankLight {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  color: RGB;
  flickerPhase: number;
}

export interface CitySceneData {
  width: number;
  height: number;
  horizonY: number;
  waterY: number;
  moonX: number;
  moonY: number;
  moonRadius: number;
  stars: Star[];
  clouds: Cloud[];
  layers: [Building[], Building[], Building[]];
  bankLights: BankLight[];
  launchPoints: { x: number; y: number }[];
}

export interface SmokeWisp {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  growRate: number;
  alpha: number;
  life: number;
  maxLife: number;
}

export interface TrailPoint {
  x: number;
  y: number;
  alpha: number;
}

export interface Rocket {
  id: number;
  x: number;
  y: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  vx: number;
  vy: number;
  gravity: number;
  windDrift: number;
  wobblePhase: number;
  wobbleAmp: number;
  state: 'climbing' | 'paused' | 'done';
  pauseTimer: number;
  pauseDuration: number;
  age: number;
  expectedFlight: number;
  shellType: ShellType;
  color: RGB;
  accentColor: RGB;
  fadeToColor?: RGB;
  scale: number;
  sizeTier?: FireworkSizeTier;
  lifeScale?: number;
  brightness?: number;
  twoColor: boolean;
  isHero: boolean;
  isWish: boolean;
  wishName?: string;
  trail: TrailPoint[];
  sparkAccum: number;
  smokeAccum: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  prevX: number;
  prevY: number;
  ax: number;
  ay: number;
  size: number;
  color: RGB;
  endColor?: RGB;
  alpha: number;
  baseAlpha?: number;
  life: number;
  maxLife: number;
  drag: number;
  gravity: number;
  twinklePhase: number;
  twinkleSpeed: number;
  kind: 'spark' | 'willow' | 'palm' | 'crackleSeed' | 'cracklePop' | 'ring' | 'trail' | 'ember' | 'formation' | 'flashCore';
  canCrackle?: boolean;
  crackled?: boolean;
  trailLen?: number;
  trail?: { x: number; y: number }[];
  // For formation particles
  tx?: number;
  ty?: number;
  formDelay?: number;
  formBlend?: number;
  formPhase?: number;
  baseSize?: number;
  isHeroLetter?: boolean;
}

export interface LightFlash {
  x: number;
  y: number;
  color: RGB;
  radius: number;
  intensity: number;
  decay: number;
}

export interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: RGB;
}

export interface SkyLantern {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  depth: number; // 0 = far/small/dim, 1 = near/bigger/warmer
  paperTop: string;
  paperMid: string;
  paperLow: string;
  glowRgb: RGB;
  swayPhase: number;
  swaySpeed: number;
  swayAmp: number;
  flickerPhase: number;
  alpha: number;
  maxAlpha: number;
  tilt: number;
}

export interface TextPoint {
  x: number;
  y: number;
  lineIndex: number; // 0 = top line, 1 = year line
  weight: number;
}

export interface TitleLayout {
  topLine: string;
  bottomLine: string;
  centerX: number;
  topY: number;
  topFontSize: number;
  topTracking: number;
  bottomY: number;
  bottomFontSize: number;
  bottomTracking: number;
  yearBottomEdge: number;
  wishTopY: number;
  wishNameSize: number;
  wishLineSize: number;
  wishMaxWidth: number;
  bounds: {
    cx: number;
    cy: number;
    hw: number;
    hh: number;
  };
}

export interface TitleEdgeSparkle {
  x: number;
  y: number;
  phase: number;
  speed: number;
  size: number;
}

export interface EngineCallbacks {
  onPhaseChange: (phase: ScenePhase) => void;
  onUserLaunch?: () => void;
  onLayoutChange?: (layout: TitleLayout) => void;
}
