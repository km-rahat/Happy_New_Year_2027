import type {
  Balcony,
  BankLight,
  Building,
  CitySceneData,
  CityWindow,
  Cloud,
  CloudPuff,
  RooftopProp,
  RoofStyle,
  Star,
} from './types';

function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function range(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}

function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

export function generateCityScene(width: number, height: number, seed = 20270101): CitySceneData {
  const rng = createRng(seed);
  const isPortrait = height > width;
  const isShortLandscape = height < 520 && width > height;
  const isMobile = width < 700 || isShortLandscape;

  // Give generous sky for fireworks & crisp title while keeping the city & river prominent
  const waterY = Math.round(height * (isPortrait ? 0.785 : isShortLandscape ? 0.8 : 0.76));
  const horizonY = waterY;

  // Place moon safely in upper-right open corner well away from the centered title & buttons
  const moonX = width * (isPortrait ? 0.88 : isShortLandscape ? 0.91 : 0.885);
  const moonY = height * (isPortrait ? 0.12 : isShortLandscape ? 0.25 : 0.165);
  const moonRadius = Math.max(15, Math.min(30, Math.min(width, height) * (isShortLandscape ? 0.045 : 0.034)));

  // Twinkling stars of varied sizes and subtle natural temperatures
  const starCount = isMobile ? 75 : Math.min(185, Math.floor((width * horizonY) / 4200));
  const starColors = ['#f5f3ec', '#e9eef6', '#f7ead2', '#dce5f2', '#f2efe6'];
  const stars: Star[] = [];
  for (let i = 0; i < starCount; i++) {
    const sy = Math.pow(rng(), 1.35) * (horizonY * 0.84);
    const sx = rng() * width;
    const distMoon = Math.hypot(sx - moonX, sy - moonY);
    if (distMoon < moonRadius * 1.95) continue;
    const altitudeFade = 1 - sy / (horizonY * 0.92);
    const sizeRoll = rng();
    const radius =
      sizeRoll > 0.97 ? range(rng, 1.5, 2.0) : sizeRoll > 0.84 ? range(rng, 1.0, 1.45) : range(rng, 0.45, 0.95);
    stars.push({
      x: sx,
      y: sy,
      radius,
      baseAlpha: range(rng, 0.22, 0.82) * Math.max(0.28, altitudeFade),
      twinkleSpeed: range(rng, 0.55, 2.1),
      twinklePhase: rng() * Math.PI * 2,
      color: pick(rng, starColors),
    });
  }

  // Slow thin high-altitude clouds
  const cloudCount = isMobile ? 4 : 6;
  const clouds: Cloud[] = [];
  for (let i = 0; i < cloudCount; i++) {
    const cWidth = range(rng, width * 0.24, width * 0.52);
    const puffCount = Math.floor(range(rng, 6, 11));
    const puffs: CloudPuff[] = [];
    for (let p = 0; p < puffCount; p++) {
      const t = p / Math.max(1, puffCount - 1) - 0.5;
      puffs.push({
        ox: t * cWidth * 0.72 + range(rng, -cWidth * 0.08, cWidth * 0.08),
        oy: range(rng, -12, 12) + Math.abs(t) * 6,
        rx: range(rng, cWidth * 0.14, cWidth * 0.28),
        ry: range(rng, 8, isPortrait ? 18 : 24),
        alpha: range(rng, 0.028, 0.068) * (1 - Math.abs(t) * 0.65),
      });
    }
    clouds.push({
      x: range(rng, -cWidth * 0.3, width * 1.1),
      y: range(rng, height * 0.1, horizonY * 0.56),
      width: cWidth,
      speed: range(rng, 2.2, 6.4) * (rng() > 0.2 ? 1 : 0.75),
      puffs,
    });
  }

  const buildLayer = (layer: 0 | 1 | 2): Building[] => {
    const buildings: Building[] = [];
    const scaleH = Math.min(1.15, height / 900);

    const cfg =
      layer === 0
        ? {
            minW: isMobile ? 38 : 52,
            maxW: isMobile ? 74 : 114,
            minH: 92 * scaleH,
            maxH: (isPortrait ? 205 : isShortLandscape ? 120 : 250) * Math.max(0.75, scaleH),
            gapMin: -6,
            gapMax: 10,
            baseColor: '#152031',
            sideColor: '#0e1623',
            trimColor: '#213047',
            litColor: { r: 24, g: 34, b: 50 },
            darkProb: 0.86,
            winW: 2.8,
            winH: 3.8,
            colGap: 8,
            rowGap: 10,
            propsChance: 0.45,
          }
        : layer === 1
          ? {
              minW: isMobile ? 42 : 58,
              maxW: isMobile ? 84 : 132,
              minH: 70 * scaleH,
              maxH: (isPortrait ? 166 : isShortLandscape ? 98 : 196) * Math.max(0.75, scaleH),
              gapMin: -4,
              gapMax: 14,
              baseColor: '#0f1826',
              sideColor: '#080e17',
              trimColor: '#1b283d',
              litColor: { r: 18, g: 26, b: 40 },
              darkProb: 0.79,
              winW: 3.8,
              winH: 5.0,
              colGap: 10.5,
              rowGap: 12.5,
              propsChance: 0.76,
            }
          : {
              minW: isMobile ? 48 : 68,
              maxW: isMobile ? 96 : 152,
              minH: 48 * scaleH,
              maxH: (isPortrait ? 124 : isShortLandscape ? 78 : 152) * Math.max(0.75, scaleH),
              gapMin: -3,
              gapMax: 18,
              baseColor: '#0a101a',
              sideColor: '#05080f',
              trimColor: '#162032',
              litColor: { r: 14, g: 20, b: 30 },
              darkProb: 0.72,
              winW: 4.8,
              winH: 6.4,
              colGap: 13.5,
              rowGap: 16,
              propsChance: 0.9,
            };

    let x = -range(rng, 10, 32);
    const roofStyles: RoofStyle[] =
      layer === 0
        ? ['flat', 'stepped', 'crown', 'sloped', 'flat']
        : layer === 1
          ? ['flat', 'parapet', 'stepped', 'sloped', 'gable', 'crown']
          : ['flat', 'parapet', 'gable', 'sloped', 'stepped'];

    while (x < width + 24) {
      const w = range(rng, cfg.minW, cfg.maxW);
      const centerNorm = Math.abs((x + w * 0.5) / width - 0.5) * 2;
      const valleyFactor =
        layer === 2 ? 0.76 + centerNorm * 0.34 : layer === 1 ? 0.85 + centerNorm * 0.24 : 0.9 + centerNorm * 0.16;

      // Occasional landmark tower toward sides for realistic skyline rhythm
      const landmarkBoost =
        layer <= 1 && centerNorm > 0.26 && centerNorm < 0.8 && rng() > 0.84 ? range(rng, 1.2, 1.44) : 1.0;

      const maxRatio = isShortLandscape ? 0.28 : layer === 0 ? 0.36 : layer === 1 ? 0.29 : 0.22;
      const h = Math.min(horizonY * maxRatio, range(rng, cfg.minH, cfg.maxH) * valleyFactor * landmarkBoost);
      const y = waterY - h;

      // Side face width for realistic 3D depth shading (side shaded away from moon on right)
      const sideFaceW = layer === 0 ? Math.round(range(rng, 5, 11)) : layer === 1 ? Math.round(range(rng, 7, 15)) : Math.round(range(rng, 9, 19));
      const sideOnLeft = x + w * 0.5 > moonX - width * 0.12 ? true : rng() < 0.78;

      const roofStyle = pick(rng, roofStyles);
      const roofHeight =
        roofStyle === 'gable'
          ? range(rng, 10, 20)
          : roofStyle === 'sloped'
            ? range(rng, 8, 16)
            : roofStyle === 'crown'
              ? range(rng, 14, 28)
              : roofStyle === 'parapet'
                ? range(rng, 3, 6)
                : 0;

      const setbackW = roofStyle === 'stepped' ? w * range(rng, 0.52, 0.72) : undefined;
      const setbackH = roofStyle === 'stepped' ? range(rng, 14, Math.min(34, h * 0.3)) : undefined;
      const isResidential = layer === 2 ? rng() > 0.25 : layer === 1 ? rng() > 0.42 : rng() > 0.65;
      const hasCornice = roofStyle === 'flat' || roofStyle === 'parapet';

      const props: RooftopProp[] = [];
      const topY = setbackH ? y - setbackH : y - (roofStyle === 'crown' ? roofHeight * 0.65 : 0);

      // Rooftop safety railings on flat / parapet near-layer roofs
      if (layer === 2 && hasCornice && rng() > 0.24) {
        props.push({ type: 'railing', x: 3, y, w: w - 6, h: 4.5 });
      }

      if (rng() < cfg.propsChance) {
        const propRoll = rng();
        if (layer >= 1 && propRoll < 0.38 && w > 50 && hasCornice) {
          // Timber water tank on cross-braced stilts
          const tw = range(rng, 13, Math.min(19, w * 0.26));
          const th = range(rng, 15, 23);
          props.push({
            type: 'waterTank',
            x: range(rng, 8, w - tw - 8),
            y: topY,
            w: tw,
            h: th,
          });
        } else if (propRoll < 0.7) {
          // Mechanical penthouse block
          const pw = range(rng, w * 0.22, w * 0.42);
          const ph = range(rng, 7, layer === 2 ? 15 : 12);
          props.push({
            type: 'penthouse',
            x: range(rng, 6, w - pw - 6),
            y: roofStyle === 'stepped' ? y - setbackH! : y,
            w: pw,
            h: ph,
          });
        }

        // Clustered rooftop AC condenser units on flat / parapet roofs
        if (layer >= 1 && hasCornice && rng() > 0.32 && w > 56) {
          const unitCount = Math.floor(range(rng, 1, layer === 2 ? 4 : 3));
          let ux = range(rng, 8, w * 0.48);
          for (let u = 0; u < unitCount; u++) {
            const uw = range(rng, 6, 10);
            const uh = range(rng, 4, 6.5);
            if (ux + uw < w - 10) {
              props.push({
                type: 'acUnit',
                x: ux,
                y: topY,
                w: uw,
                h: uh,
              });
            }
            ux += uw + range(rng, 3, 7);
          }
        }

        // Antennas / radio masts
        if (rng() > 0.36) {
          const ah = range(rng, layer === 0 ? 18 : 15, layer === 0 ? 44 : 32);
          const ax = range(rng, w * 0.18, w * 0.82);
          props.push({
            type: rng() > 0.42 ? 'antenna' : 'mast',
            x: ax,
            y: topY,
            w: 1.5,
            h: ah,
          });
          // Subtle red aviation beacon on taller masts
          if ((layer === 0 && h > 110 * scaleH) || (layer === 1 && ah > 22 && rng() > 0.46)) {
            props.push({
              type: 'beacon',
              x: ax,
              y: topY - ah,
              w: 2,
              h: 2,
              blinkPhase: rng() * Math.PI * 2,
            });
          }
        }

        // Chimneys/vents on near & mid buildings
        if (layer >= 1 && rng() > 0.56) {
          props.push({
            type: 'chimney',
            x: range(rng, 6, w - 12),
            y: topY,
            w: range(rng, 3.5, 6),
            h: range(rng, 6, 12),
          });
        }
      }

      // Windows in proper architectural rows with frames, curtains, and varied warm tones
      const windows: CityWindow[] = [];
      const balconies: Balcony[] = [];
      const usableLeft = sideOnLeft ? sideFaceW + 5 : 6;
      const usableRight = sideOnLeft ? w - 6 : w - sideFaceW - 5;
      const usableW = usableRight - usableLeft;
      const padTop = Math.max(9, roofStyle === 'crown' ? 16 : 11);
      const padBottom = 8;
      const usableH = h - padTop - padBottom;

      const hasBalconies = isResidential && layer >= 1 && usableW > 36 && rng() > 0.36;

      if (usableW > cfg.winW * 2 && usableH > cfg.winH * 2) {
        const cols = Math.floor((usableW + (cfg.colGap - cfg.winW)) / cfg.colGap);
        const rows = Math.floor((usableH + (cfg.rowGap - cfg.winH)) / cfg.rowGap);
        const rowSpan = cols * cfg.colGap - (cfg.colGap - cfg.winW);
        const startX = x + usableLeft + (usableW - rowSpan) * 0.5;
        const startY = y + padTop;

        const buildingLitBias = rng() > 0.78 ? 0.1 : 0;

        for (let r = 0; r < rows; r++) {
          const rowY = startY + r * cfg.rowGap;
          const rowActive = !isResidential && layer <= 1 && rng() > 0.84;

          for (let c = 0; c < cols; c++) {
            const wx = startX + c * cfg.colGap;
            const roll = rng();
            let state: CityWindow['state'] = 'dark';
            let alpha = 0;

            const darkThreshold = rowActive ? cfg.darkProb - 0.38 : cfg.darkProb - buildingLitBias;
            if (roll > darkThreshold) {
              const colorRoll = rng();
              if (!isResidential) {
                state = colorRoll < 0.42 ? 'cool' : colorRoll < 0.72 ? 'cream' : 'warm';
              } else {
                state =
                  colorRoll < 0.34
                    ? 'warm'
                    : colorRoll < 0.62
                      ? 'amber'
                      : colorRoll < 0.8
                        ? 'cream'
                        : colorRoll < 0.93
                          ? 'peach'
                          : 'cool';
              }
              const layerDim = layer === 0 ? 0.52 : layer === 1 ? 0.76 : 0.94;
              alpha = range(rng, 0.34, 0.92) * layerDim;
            }

            const curtainRoll = rng();
            const curtainType: CityWindow['curtainType'] =
              curtainRoll < 0.34 ? 'none' : curtainRoll < 0.62 ? 'blind' : curtainRoll < 0.84 ? 'sides' : 'sheer';

            windows.push({
              x: wx,
              y: rowY,
              w: cfg.winW,
              h: cfg.winH,
              state,
              alpha,
              targetAlpha: alpha,
              nextChangeAt: range(rng, 5, 36),
              curtainType,
              curtainRatio: range(rng, 0.28, 0.62),
            });

            // Add balconies beneath occasional windows on residential buildings
            if (hasBalconies && r >= 1 && r < rows - 1 && (c === 0 || c === cols - 1 || (cols >= 4 && c === 2)) && rng() > 0.35) {
              balconies.push({
                x: wx - 2.5,
                y: rowY + cfg.winH + 0.5,
                w: cfg.winW + 5,
                h: layer === 2 ? 4.2 : 3.2,
              });
            }
          }
        }
      }

      buildings.push({
        layer,
        x,
        y,
        w,
        h,
        sideFaceW,
        sideOnLeft,
        roofStyle,
        roofHeight,
        setbackW,
        setbackH,
        floorSpacing: cfg.rowGap,
        baseColor: cfg.baseColor,
        trimColor: cfg.trimColor,
        sideColor: cfg.sideColor,
        litColor: cfg.litColor,
        hasCornice,
        isResidential,
        props,
        balconies,
        windows,
      });

      x += w + range(rng, cfg.gapMin, cfg.gapMax);
    }

    return buildings;
  };

  const layer0 = buildLayer(0);
  const layer1 = buildLayer(1);
  const layer2 = buildLayer(2);

  // Subtle warm embankment streetlamps along the waterfront wall
  const bankLights: BankLight[] = [];
  const lampSpacing = isMobile ? 64 : 88;
  for (let lx = 26; lx < width - 16; lx += lampSpacing + range(rng, -10, 12)) {
    bankLights.push({
      x: lx,
      y: waterY - 2,
      radius: range(rng, 1.8, 2.5),
      alpha: range(rng, 0.58, 0.86),
      color: rng() > 0.2 ? { r: 248, g: 204, b: 132 } : { r: 226, g: 234, b: 242 },
      flickerPhase: rng() * Math.PI * 2,
    });
  }

  // Pick realistic near & mid-layer rooftop launch positions across full city width
  const launchPoints: { x: number; y: number }[] = [];
  for (const b of layer2) {
    if (b.x > width * 0.08 && b.x + b.w < width * 0.92 && b.w > 46) {
      launchPoints.push({ x: b.x + b.w * 0.5, y: b.y - 2 });
    }
  }
  if (launchPoints.length < 3) {
    for (const b of layer1) {
      if (b.x > width * 0.1 && b.x + b.w < width * 0.9) {
        launchPoints.push({ x: b.x + b.w * 0.5, y: b.y - 2 });
      }
    }
  }

  return {
    width,
    height,
    horizonY,
    waterY,
    moonX,
    moonY,
    moonRadius,
    stars,
    clouds,
    layers: [layer0, layer1, layer2],
    bankLights,
    launchPoints,
  };
}

/**
 * Draws the soft procedural moon (layered glow + subtle lunar maria shading)
 * onto a small offscreen canvas for crisp, zero-cost per-frame blitting.
 */
export function createMoonSprite(radius: number): HTMLCanvasElement {
  const pad = Math.ceil(radius * 3.8);
  const size = Math.ceil((radius + pad) * 2);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const cx = size / 2;
  const cy = size / 2;

  // Soft wide atmospheric halo
  const halo = ctx.createRadialGradient(cx, cy, radius * 0.7, cx, cy, radius * 4.4);
  halo.addColorStop(0, 'rgba(232, 226, 210, 0.22)');
  halo.addColorStop(0.28, 'rgba(196, 204, 218, 0.08)');
  halo.addColorStop(0.6, 'rgba(130, 150, 178, 0.025)');
  halo.addColorStop(1, 'rgba(130, 150, 178, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 4.4, 0, Math.PI * 2);
  ctx.fill();

  // Moon disk clipped
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();

  const diskGrad = ctx.createRadialGradient(
    cx - radius * 0.28,
    cy - radius * 0.26,
    radius * 0.1,
    cx,
    cy,
    radius * 1.15,
  );
  diskGrad.addColorStop(0, '#f5efe1');
  diskGrad.addColorStop(0.55, '#dfd8c7');
  diskGrad.addColorStop(1, '#a9a69d');
  ctx.fillStyle = diskGrad;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

  // Subtle realistic crater/mare patches
  const maria = [
    { x: -0.22, y: -0.18, rx: 0.3, ry: 0.22, a: 0.1 },
    { x: 0.16, y: -0.24, rx: 0.2, ry: 0.16, a: 0.08 },
    { x: -0.05, y: 0.2, rx: 0.28, ry: 0.2, a: 0.07 },
    { x: 0.28, y: 0.12, rx: 0.22, ry: 0.18, a: 0.09 },
    { x: -0.34, y: 0.14, rx: 0.16, ry: 0.14, a: 0.06 },
  ];
  for (const m of maria) {
    ctx.fillStyle = `rgba(92, 94, 98, ${m.a})`;
    ctx.beginPath();
    ctx.ellipse(cx + m.x * radius, cy + m.y * radius, m.rx * radius, m.ry * radius, 0.35, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft waxing gibbous shadow along lower-left rim
  const limb = ctx.createRadialGradient(
    cx + radius * 0.36,
    cy - radius * 0.14,
    radius * 0.35,
    cx,
    cy,
    radius * 1.25,
  );
  limb.addColorStop(0, 'rgba(10, 18, 30, 0)');
  limb.addColorStop(0.76, 'rgba(10, 18, 30, 0.14)');
  limb.addColorStop(1, 'rgba(10, 18, 30, 0.42)');
  ctx.fillStyle = limb;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

  ctx.restore();
  return canvas;
}

/**
 * Helper to trace a building's complete architectural silhouette path (including roof & setback)
 * so both fill and explosion rim-light reflection share exact geometry.
 */
export function traceBuildingPath(ctx: CanvasRenderingContext2D, b: Building): void {
  const { x, y, w, h, roofStyle, roofHeight, setbackW, setbackH } = b;
  const bottom = y + h;

  ctx.beginPath();
  ctx.moveTo(x, bottom);
  ctx.lineTo(x, y);

  if (roofStyle === 'gable') {
    ctx.lineTo(x + w * 0.5, y - roofHeight);
    ctx.lineTo(x + w, y);
  } else if (roofStyle === 'sloped') {
    ctx.lineTo(x + w * 0.18, y - roofHeight);
    ctx.lineTo(x + w, y - roofHeight * 0.12);
    ctx.lineTo(x + w, y);
  } else if (roofStyle === 'stepped' && setbackW && setbackH) {
    const sx = x + (w - setbackW) * 0.5;
    ctx.lineTo(sx, y);
    ctx.lineTo(sx, y - setbackH);
    ctx.lineTo(sx + setbackW, y - setbackH);
    ctx.lineTo(sx + setbackW, y);
    ctx.lineTo(x + w, y);
  } else if (roofStyle === 'crown') {
    ctx.lineTo(x + w * 0.14, y);
    ctx.lineTo(x + w * 0.18, y - roofHeight * 0.52);
    ctx.lineTo(x + w * 0.36, y - roofHeight * 0.52);
    ctx.lineTo(x + w * 0.5, y - roofHeight);
    ctx.lineTo(x + w * 0.64, y - roofHeight * 0.52);
    ctx.lineTo(x + w * 0.82, y - roofHeight * 0.52);
    ctx.lineTo(x + w * 0.86, y);
    ctx.lineTo(x + w, y);
  } else if (roofStyle === 'parapet') {
    ctx.lineTo(x, y - roofHeight);
    ctx.lineTo(x + w * 0.1, y - roofHeight);
    ctx.lineTo(x + w * 0.1, y);
    ctx.lineTo(x + w * 0.9, y);
    ctx.lineTo(x + w * 0.9, y - roofHeight);
    ctx.lineTo(x + w, y - roofHeight);
  } else {
    ctx.lineTo(x + w, y);
  }

  ctx.lineTo(x + w, bottom);
  ctx.closePath();
}
