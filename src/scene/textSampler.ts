import type { TextPoint, TitleEdgeSparkle, TitleLayout } from './types';

export const TITLE_FONT_FAMILY = '"Cinzel", "Cormorant Garamond", "Palatino Linotype", Georgia, serif';

interface SampleOptions {
  width: number;
  height: number;
  isMobile: boolean;
  horizonY: number;
  moonX: number;
  moonY: number;
  moonRadius: number;
  topLine?: string;
  bottomLine?: string;
}

export interface SampledTitleResult {
  points: TextPoint[];
  edgeSparkles: TitleEdgeSparkle[];
  layout: TitleLayout;
}

export function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  centerY: number,
  font: string,
  tracking: number,
): number {
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (tracking <= 0) {
    ctx.fillText(text, centerX, centerY);
    return ctx.measureText(text).width;
  }

  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalW = widths.reduce((sum, w) => sum + w, 0) + tracking * Math.max(0, chars.length - 1);
  let cursor = centerX - totalW * 0.5;
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cursor + widths[i] * 0.5, centerY);
    cursor += widths[i] + tracking;
  }
  return totalW;
}

function measureTrackedWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  font: string,
  tracking: number,
): number {
  ctx.font = font;
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  return widths.reduce((sum, w) => sum + w, 0) + tracking * Math.max(0, chars.length - 1);
}

/**
 * Single source of truth for non-overlapping vertical layout of:
 *   1. HAPPY NEW YEAR
 *   2. 2027
 *   3. Personal wish name
 *   4. Personal wish line
 * Scales by BOTH viewport width and height (handles short landscape phones cleanly)
 * and keeps clear of the top buttons and the moon.
 */
export function computeTitleLayout(opts: SampleOptions): TitleLayout {
  const {
    width,
    height,
    isMobile,
    horizonY,
    moonX,
    moonRadius,
    topLine = 'HAPPY NEW YEAR',
    bottomLine = '2027',
  } = opts;

  const isShortLandscape = height < 520 && width > height;
  const isPortrait = height > width;

  // Safe vertical zone above the city roof tops and below the Mute/Watch-again buttons
  const topSafeY = isShortLandscape ? 46 : isMobile ? 64 : 74;
  // Reserve room at bottom of sky for wish name + wish line without colliding with tallest buildings
  const skyTallestRoofApprox = horizonY * 0.72;
  const availVertical = Math.max(120, Math.min(skyTallestRoofApprox, height * 0.62) - topSafeY);

  // Horizontal safe margin so title never touches the moon in upper-right sky
  const moonLeftEdge = moonX - moonRadius * 2.2;
  const maxWidthFromScreen = width * (isPortrait ? 0.88 : isShortLandscape ? 0.68 : 0.7);
  const maxWidthAvoidingMoon = Math.max(200, (moonLeftEdge - width * 0.5) * 2 - 20);
  // Only constrain symmetrically if the moon is reasonably close to the title height
  const maxAllowedW =
    width > 640 ? Math.min(maxWidthFromScreen, Math.max(width * 0.54, maxWidthAvoidingMoon)) : maxWidthFromScreen;

  // Scale font sizes jointly by width and height
  let topFontSize = Math.min(
    isShortLandscape ? 26 : 56,
    availVertical * (isShortLandscape ? 0.19 : 0.165),
    maxAllowedW / (topLine.length * 0.78),
  );
  topFontSize = Math.max(16, Math.round(topFontSize));

  let bottomFontSize = Math.min(
    isShortLandscape ? 54 : 122,
    availVertical * (isShortLandscape ? 0.37 : 0.35),
    topFontSize * 2.28,
  );
  bottomFontSize = Math.max(32, Math.round(bottomFontSize));

  const tempCanvas = document.createElement('canvas');
  const tctx = tempCanvas.getContext('2d');

  let topTracking = Math.max(2, Math.round(topFontSize * 0.18));
  let bottomTracking = Math.max(4, Math.round(bottomFontSize * 0.14));

  let measuredTopW = topFontSize * topLine.length * 0.75;
  let measuredBottomW = bottomFontSize * bottomLine.length * 0.7;

  if (tctx) {
    measuredTopW = measureTrackedWidth(tctx, topLine, `500 ${topFontSize}px ${TITLE_FONT_FAMILY}`, topTracking);
    if (measuredTopW > maxAllowedW) {
      const s = maxAllowedW / measuredTopW;
      topFontSize = Math.max(14, Math.floor(topFontSize * s));
      topTracking = Math.max(1.5, Math.round(topFontSize * 0.16));
      measuredTopW = measureTrackedWidth(tctx, topLine, `500 ${topFontSize}px ${TITLE_FONT_FAMILY}`, topTracking);
    }

    measuredBottomW = measureTrackedWidth(
      tctx,
      bottomLine,
      `600 ${bottomFontSize}px ${TITLE_FONT_FAMILY}`,
      bottomTracking,
    );
    if (measuredBottomW > maxAllowedW * 0.92) {
      const s = (maxAllowedW * 0.92) / measuredBottomW;
      bottomFontSize = Math.max(28, Math.floor(bottomFontSize * s));
      bottomTracking = Math.max(3, Math.round(bottomFontSize * 0.12));
      measuredBottomW = measureTrackedWidth(
        tctx,
        bottomLine,
        `600 ${bottomFontSize}px ${TITLE_FONT_FAMILY}`,
        bottomTracking,
      );
    }
  }

  const gapBetweenLines = Math.max(6, Math.round(topFontSize * 0.36));
  const wishNameSize = Math.max(14, Math.min(24, Math.round(isShortLandscape ? 15 : isMobile ? 19 : 23)));
  const wishLineSize = Math.max(12, Math.min(18, Math.round(isShortLandscape ? 13 : isMobile ? 15 : 17)));
  const wishGapBelowYear = Math.max(10, Math.round(isShortLandscape ? 10 : bottomFontSize * 0.24));

  // Total stack height for title block alone vs title + wish
  const titleBlockH = topFontSize + gapBetweenLines + bottomFontSize;
  const approxWishBlockH = wishGapBelowYear + wishNameSize * 1.3 + wishLineSize * 2.2;

  // Position top of title comfortably below the top buttons with generous breathing room
  const desiredTopEdge = topSafeY + Math.max(6, (availVertical - (titleBlockH + approxWishBlockH * 0.72)) * 0.26);
  const topY = Math.round(Math.max(topSafeY + topFontSize * 0.52, desiredTopEdge + topFontSize * 0.5));
  const bottomY = Math.round(topY + topFontSize * 0.48 + gapBetweenLines + bottomFontSize * 0.44);
  const yearBottomEdge = Math.round(bottomY + bottomFontSize * 0.42);
  const wishTopY = Math.round(Math.min(height * 0.72, yearBottomEdge + wishGapBelowYear));

  // If the moon would still sit too close vertically/horizontally to the right edge of "HAPPY NEW YEAR",
  // shift centerX slightly left on wider screens for effortless breathing room.
  const centerX = width * 0.5;
  const titleHalfW = Math.max(measuredTopW, measuredBottomW) * 0.5;
  const titleTopEdge = topY - topFontSize * 0.5;

  return {
    topLine,
    bottomLine,
    centerX,
    topY,
    topFontSize,
    topTracking,
    bottomY,
    bottomFontSize,
    bottomTracking,
    yearBottomEdge,
    wishTopY,
    wishNameSize,
    wishLineSize,
    wishMaxWidth: Math.min(width * (isPortrait ? 0.86 : 0.62), 560),
    bounds: {
      cx: centerX,
      cy: (titleTopEdge + yearBottomEdge) * 0.5,
      hw: titleHalfW + (isMobile ? 22 : 36),
      hh: (yearBottomEdge - titleTopEdge) * 0.5 + (isMobile ? 16 : 24),
    },
  };
}

/**
 * Renders the crisp Cinzel title onto an offscreen canvas to extract:
 *  - Particle target points for the initial spark gathering
 *  - A small handful of crisp edge sparkle positions along letter outlines
 */
export function sampleMessageTitle(opts: SampleOptions): SampledTitleResult {
  const layout = computeTitleLayout(opts);
  const { width, height, isMobile } = opts;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(320, Math.floor(width));
  canvas.height = Math.max(200, Math.floor(height));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return { points: [], edgeSparkles: [], layout };
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff';

  drawTrackedText(
    ctx,
    layout.topLine,
    layout.centerX,
    layout.topY,
    `500 ${layout.topFontSize}px ${TITLE_FONT_FAMILY}`,
    layout.topTracking,
  );
  drawTrackedText(
    ctx,
    layout.bottomLine,
    layout.centerX,
    layout.bottomY,
    `600 ${layout.bottomFontSize}px ${TITLE_FONT_FAMILY}`,
    layout.bottomTracking,
  );

  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = img.data;
  const cw = canvas.width;
  const ch = canvas.height;

  const minX = Math.max(1, Math.floor(layout.bounds.cx - layout.bounds.hw));
  const maxX = Math.min(cw - 2, Math.ceil(layout.bounds.cx + layout.bounds.hw));
  const minY = Math.max(1, Math.floor(layout.bounds.cy - layout.bounds.hh));
  const maxY = Math.min(ch - 2, Math.ceil(layout.bounds.cy + layout.bounds.hh));

  const step = isMobile
    ? Math.max(3, Math.floor(Math.min(width, height) / 145))
    : Math.max(3, Math.floor(Math.min(width, height) / 195));

  const splitY = (layout.topY + layout.bottomY) * 0.5 - layout.bottomFontSize * 0.14;
  const points: TextPoint[] = [];
  const edgeCandidates: { x: number; y: number }[] = [];

  for (let y = minY; y <= maxY; y += step) {
    for (let x = minX; x <= maxX; x += step) {
      const idx = (y * cw + x) * 4 + 3;
      const a = data[idx];
      if (a > 105) {
        points.push({
          x: x + (Math.random() - 0.5) * (step * 0.4),
          y: y + (Math.random() - 0.5) * (step * 0.4),
          lineIndex: y < splitY ? 0 : 1,
          weight: a / 255,
        });

        // Detect crisp outer letter edge pixels for subtle edge sparkles
        const up = data[((y - 1) * cw + x) * 4 + 3];
        const dn = data[((y + 1) * cw + x) * 4 + 3];
        const lt = data[(y * cw + (x - 1)) * 4 + 3];
        const rt = data[(y * cw + (x + 1)) * 4 + 3];
        if (up < 90 || dn < 90 || lt < 90 || rt < 90) {
          edgeCandidates.push({ x, y });
        }
      }
    }
  }

  // Cap gathering particles for silky 60fps across all devices
  const maxPoints = isMobile ? 480 : 860;
  if (points.length > maxPoints) {
    for (let i = points.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [points[i], points[j]] = [points[j], points[i]];
    }
    points.length = maxPoints;
  }

  // Select a restrained set of well-spaced sparkles along the letter edges
  const targetSparkles = isMobile ? 12 : 18;
  const minDist = isMobile ? 28 : 42;
  const edgeSparkles: TitleEdgeSparkle[] = [];

  for (let i = edgeCandidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [edgeCandidates[i], edgeCandidates[j]] = [edgeCandidates[j], edgeCandidates[i]];
  }

  for (const c of edgeCandidates) {
    if (edgeSparkles.length >= targetSparkles) break;
    let tooClose = false;
    for (const s of edgeSparkles) {
      if (Math.hypot(c.x - s.x, c.y - s.y) < minDist) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) {
      edgeSparkles.push({
        x: c.x,
        y: c.y,
        phase: Math.random() * Math.PI * 2,
        speed: 0.75 + Math.random() * 1.15,
        size: 1.0 + Math.random() * 1.15,
      });
    }
  }

  return { points, edgeSparkles, layout };
}
