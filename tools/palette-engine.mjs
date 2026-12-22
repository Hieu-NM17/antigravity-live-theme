// Zero-dependency color extraction, WCAG AA contrast solver, theme builder, and animated SVG generator.
// Compatible with both Node.js ESM and modern browsers.

export const RESERVED_LABELS = new Set([
  'default',
  'catppuccin',
  'everforest',
  'gruvbox material',
  'default light',
  'legacy light',
  'one light',
  'solarized light',
  'default dark',
  'legacy dark',
  'dracula',
  'monokai',
  'nord',
  'one dark pro',
  'solarized dark',
  'tokyo night',
  'vesper'
]);

export function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export function hexToRgb(hex) {
  const clean = String(hex || '').trim().replace(/^#/, '');
  if (clean.length === 3 || clean.length === 4) {
    return {
      r: parseInt(clean[0] + clean[0], 16),
      g: parseInt(clean[1] + clean[1], 16),
      b: parseInt(clean[2] + clean[2], 16)
    };
  }
  if (clean.length === 6 || clean.length === 8) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16)
    };
  }
  return { r: 56, g: 189, b: 248 };
}

export function rgbToHex(r, g, b) {
  const to2 = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${to2(r)}${to2(g)}${to2(b)}`;
}

export function withAlpha(hex6, alphaByteHex) {
  const { r, g, b } = hexToRgb(hex6);
  return `${rgbToHex(r, g, b)}${alphaByteHex}`;
}

export function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
        break;
    }
    h *= 60;
  }
  return { h, s: s * 100, l: l * 100 };
}

export function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360;
  s = clamp(s, 0, 100) / 100;
  l = clamp(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r1 = 0, g1 = 0, b1 = 0;
  if (h < 60) [r1, g1, b1] = [c, x, 0];
  else if (h < 120) [r1, g1, b1] = [x, c, 0];
  else if (h < 180) [r1, g1, b1] = [0, c, x];
  else if (h < 240) [r1, g1, b1] = [0, x, c];
  else if (h < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255)
  };
}

export function hslToHex(h, s, l) {
  const { r, g, b } = hslToRgb(h, s, l);
  return rgbToHex(r, g, b);
}

export function relativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const chan = (c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * chan(r) + 0.7152 * chan(g) + 0.0722 * chan(b);
}

export function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

export function minContrastAgainst(fgHex, bgHexList) {
  let min = Infinity;
  for (const bg of bgHexList) {
    min = Math.min(min, contrastRatio(fgHex, bg));
  }
  return min;
}

/**
 * Adjusts lightness in HSL space so that candidateHex achieves >= targetRatio
 * against all backgrounds in bgHexList.
 */
export function ensureContrast(candidateHex, bgHexList, targetRatio, preferLighter) {
  if (minContrastAgainst(candidateHex, bgHexList) >= targetRatio) {
    return candidateHex;
  }
  const { r, g, b } = hexToRgb(candidateHex);
  const { h, s, l } = rgbToHsl(r, g, b);
  let bestHex = candidateHex;
  let bestRatio = minContrastAgainst(candidateHex, bgHexList);

  const dir = preferLighter ? 1 : -1;
  for (let step = 1; step <= 100; step++) {
    const nextL = clamp(l + dir * step, 2, 98);
    const hex = hslToHex(h, s, nextL);
    const ratio = minContrastAgainst(hex, bgHexList);
    if (ratio > bestRatio) {
      bestRatio = ratio;
      bestHex = hex;
    }
    if (ratio >= targetRatio) {
      return hex;
    }
  }
  return bestHex;
}

export function pickOnColor(bgHex, minRatio = 4.6) {
  const { r, g, b } = hexToRgb(bgHex);
  const { h } = rgbToHsl(r, g, b);
  const darkCandidate = ensureContrast(hslToHex(h, 35, 7), [bgHex], minRatio, false);
  const lightCandidate = '#ffffff';
  const cDark = contrastRatio(darkCandidate, bgHex);
  const cLight = contrastRatio(lightCandidate, bgHex);
  if (cDark >= cLight && cDark >= minRatio) return darkCandidate;
  if (cLight >= minRatio) return lightCandidate;
  return cDark >= cLight ? '#000000' : '#ffffff';
}

/**
 * Extracts dominant & vibrant hues from raw RGBA pixel bytes (Uint8Array / Buffer).
 */
export function extractPaletteFromRgba(rgbaBytes) {
  const BIN_COUNT = 18; // 20 deg per bin
  const bins = Array.from({ length: BIN_COUNT }, () => ({
    weight: 0,
    ambientWeight: 0,
    hSin: 0,
    hCos: 0,
    sSum: 0,
    lSum: 0,
    count: 0
  }));

  let totalPixels = 0;
  let avgL = 0;
  const stride = Math.max(4, Math.floor(rgbaBytes.length / (4 * 4500)) * 4);

  for (let i = 0; i + 3 < rgbaBytes.length; i += stride) {
    const r = rgbaBytes[i];
    const g = rgbaBytes[i + 1];
    const b = rgbaBytes[i + 2];
    const a = rgbaBytes[i + 3];
    if (a < 40) continue;

    const { h, s, l } = rgbToHsl(r, g, b);
    totalPixels++;
    avgL += l;

    if (s < 6) continue;
    const binIdx = Math.floor(h / (360 / BIN_COUNT)) % BIN_COUNT;
    const rad = (h * Math.PI) / 180;
    const midLFactor = 1 - Math.min(0.85, Math.abs(l - 52) / 56);
    const vibrantW = Math.pow(s / 100, 1.35) * Math.max(0.15, midLFactor);
    const ambientW = (s / 100) * 0.4 + 0.6;

    const bin = bins[binIdx];
    bin.weight += vibrantW;
    bin.ambientWeight += ambientW;
    bin.hSin += Math.sin(rad) * vibrantW;
    bin.hCos += Math.cos(rad) * vibrantW;
    bin.sSum += s * vibrantW;
    bin.lSum += l * vibrantW;
    bin.count++;
  }

  const ranked = bins
    .map((b, idx) => {
      const meanH = b.weight > 0
        ? ((Math.atan2(b.hSin, b.hCos) * 180) / Math.PI + 360) % 360
        : idx * 20 + 10;
      const meanS = b.weight > 0 ? b.sSum / b.weight : 65;
      const meanL = b.weight > 0 ? b.lSum / b.weight : 52;
      return {
        idx,
        weight: b.weight,
        ambientWeight: b.ambientWeight,
        h: meanH,
        s: clamp(meanS, 35, 92),
        l: clamp(meanL, 35, 68),
        hex: hslToHex(meanH, clamp(meanS, 45, 90), clamp(meanL, 45, 62))
      };
    })
    .filter((b) => b.weight > 0)
    .sort((a, b) => b.weight - a.weight);

  if (ranked.length === 0) {
    return paletteFromPrimaryHex('#38bdf8');
  }

  const primary = ranked[0];
  const hueDist = (h1, h2) => {
    const d = Math.abs(h1 - h2) % 360;
    return d > 180 ? 360 - d : d;
  };

  const secondaryCandidate = ranked.find((c) => hueDist(c.h, primary.h) >= 34);
  const secondaryH = secondaryCandidate ? secondaryCandidate.h : (primary.h + 44) % 360;
  const secondaryS = secondaryCandidate ? secondaryCandidate.s : clamp(primary.s * 0.9, 45, 88);

  const ambientSorted = [...ranked].sort((a, b) => b.ambientWeight - a.ambientWeight);
  const ambientH = ambientSorted[0].h;

  const swatches = ranked.slice(0, 5).map((r) => r.hex);
  while (swatches.length < 4) {
    swatches.push(hslToHex((primary.h + swatches.length * 42) % 360, primary.s, 55));
  }

  return {
    primaryHue: Math.round(primary.h),
    primarySat: Math.round(primary.s),
    secondaryHue: Math.round(secondaryH),
    secondarySat: Math.round(secondaryS),
    ambientHue: Math.round(ambientH),
    averageLightness: totalPixels > 0 ? Math.round(avgL / totalPixels) : 45,
    primaryHex: hslToHex(primary.h, clamp(primary.s, 55, 90), 56),
    secondaryHex: hslToHex(secondaryH, clamp(secondaryS, 50, 88), 58),
    swatches
  };
}

export function paletteFromPrimaryHex(primaryHex, secondaryHex = null) {
  const { r, g, b } = hexToRgb(primaryHex);
  const { h, s } = rgbToHsl(r, g, b);
  const pSat = clamp(s < 12 ? 70 : s, 45, 92);
  let secH = (h + 46) % 360;
  let secS = clamp(pSat * 0.92, 45, 88);
  if (secondaryHex) {
    const rgb2 = hexToRgb(secondaryHex);
    const hsl2 = rgbToHsl(rgb2.r, rgb2.g, rgb2.b);
    secH = hsl2.h;
    secS = clamp(hsl2.s < 12 ? 65 : hsl2.s, 45, 90);
  }
  return {
    primaryHue: Math.round(h),
    primarySat: Math.round(pSat),
    secondaryHue: Math.round(secH),
    secondarySat: Math.round(secS),
    ambientHue: Math.round(h),
    averageLightness: 45,
    primaryHex: hslToHex(h, pSat, 56),
    secondaryHex: hslToHex(secH, secS, 58),
    swatches: [
      hslToHex(h, pSat, 56),
      hslToHex(secH, secS, 58),
      hslToHex((h + 150) % 360, clamp(pSat * 0.85, 45, 82), 54),
      hslToHex(h, clamp(pSat * 0.5, 25, 45), 22)
    ]
  };
}

/**
 * Extracts color literals from an SVG string to build a matched palette.
 */
export function extractPaletteFromSvgText(svgText) {
  const hexMatches = svgText.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
  const rgbMatches = svgText.match(/rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+/gi) || [];
  const samples = [];

  for (const h of hexMatches) {
    if (h.length === 4 || h.length === 5 || h.length === 7 || h.length === 9) {
      const { r, g, b } = hexToRgb(h);
      samples.push(r, g, b, 255);
    }
  }
  for (const m of rgbMatches) {
    const nums = m.match(/\d+/g);
    if (nums && nums.length >= 3) {
      samples.push(Number(nums[0]), Number(nums[1]), Number(nums[2]), 255);
    }
  }
  if (samples.length === 0) {
    return paletteFromPrimaryHex('#38bdf8');
  }
  return extractPaletteFromRgba(new Uint8Array(samples));
}

function buildWallpapersBlock(srcRel, surfaces, homeOpacity, chatOpacity, rendering = 'auto') {
  const wp = {};
  const normRender = rendering === 'pixelated' ? 'pixelated' : 'auto';
  const hOp = Number(clamp(Number(homeOpacity) || 0.85, 0.05, 1).toFixed(2));
  const cOp = Number(clamp(Number(chatOpacity) || 0.24, 0.05, 1).toFixed(2));

  if (surfaces === 'both' || surfaces === 'home') {
    wp.home = { src: srcRel, rendering: normRender, opacity: hOp };
  }
  if (surfaces === 'both' || surfaces === 'chat') {
    wp.chat = { src: srcRel, rendering: normRender, opacity: cOp };
  }
  return wp;
}

export function buildSingleModeTheme({
  id,
  label,
  mode,
  palette,
  wallpaperSrc,
  surfaces = 'both',
  homeOpacity,
  chatOpacity,
  rendering = 'auto'
}) {
  const isDark = String(mode).toLowerCase() !== 'light';
  const pH = palette.primaryHue;
  const pS = clamp(palette.primarySat, 48, 90);
  const sH = palette.secondaryHue;
  const sS = clamp(palette.secondarySat, 45, 88);
  const aH = palette.ambientHue;

  if (isDark) {
    const background = hslToHex(aH, 36, 8);
    const sidebar = hslToHex(aH, 38, 6);
    const sidebarStrong = hslToHex(aH, 42, 4);
    const card = hslToHex(aH, 32, 12);
    const cardStrong = hslToHex(aH, 34, 15);
    const bgs = [background, card, cardStrong];

    const foreground = ensureContrast(hslToHex(aH, 32, 93), bgs, 7.5, true);
    const primary = ensureContrast(hslToHex(pH, pS, 62), [background, card], 3.4, true);
    const primaryForeground = pickOnColor(primary, 4.6);
    const codeForeground = ensureContrast(hslToHex(sH, clamp(sS + 8, 55, 92), 72), bgs, 4.6, true);
    const link = ensureContrast(hslToHex((pH + 14) % 360, clamp(pS + 6, 58, 94), 68), bgs, 4.6, true);
    const success = ensureContrast('#34d399', bgs, 4.5, true);
    const warning = ensureContrast('#fbbf24', bgs, 4.5, true);
    const error = ensureContrast('#fb7185', bgs, 4.5, true);

    const comment = ensureContrast(hslToHex(aH, 22, 60), bgs, 3.6, true);
    const punctuation = ensureContrast(hslToHex(aH, 24, 72), bgs, 4.5, true);

    const theme = {
      id,
      label,
      mode: 'dark',
      seeds: {
        background,
        foreground,
        primary,
        primaryForeground,
        codeForeground,
        sidebar,
        card,
        homeGlow: withAlpha(primary, '28'),
        border: withAlpha(hslToHex(aH, 24, 72), '24'),
        cardBorder: withAlpha(primary, '28'),
        link,
        success,
        warning,
        error,
        sidebarStrong,
        cardStrong,
        borderStrong: withAlpha(hslToHex(aH, 24, 76), '44'),
        cardBorderStrong: withAlpha(primary, '48')
      },
      syntax: {
        comment,
        punctuation,
        property: ensureContrast(hslToHex((pH + 20) % 360, 82, 74), bgs, 4.5, true),
        deleted: error,
        inserted: success,
        tag: ensureContrast(hslToHex((sH + 30) % 360, 82, 72), bgs, 4.5, true),
        constant: ensureContrast(hslToHex((pH + 55) % 360, 80, 75), bgs, 4.5, true),
        number: warning,
        string: ensureContrast('#6ee7b7', bgs, 4.5, true),
        attrName: ensureContrast(hslToHex(pH, 78, 76), bgs, 4.5, true),
        builtin: ensureContrast('#67e8f9', bgs, 4.5, true),
        operator: codeForeground,
        variable: foreground,
        attrValue: ensureContrast('#6ee7b7', bgs, 4.5, true),
        keyword: ensureContrast(hslToHex(sH, 82, 74), bgs, 4.5, true),
        function: ensureContrast(hslToHex(pH, 86, 72), bgs, 4.5, true),
        className: ensureContrast('#fcd34d', bgs, 4.5, true),
        regex: ensureContrast('#5eead4', bgs, 4.5, true)
      }
    };

    if (wallpaperSrc && surfaces !== 'none') {
      theme.wallpapers = buildWallpapersBlock(
        wallpaperSrc,
        surfaces,
        homeOpacity ?? 0.85,
        chatOpacity ?? 0.24,
        rendering
      );
    }
    return theme;
  } else {
    const background = hslToHex(aH, 42, 98);
    const sidebar = hslToHex(aH, 36, 95);
    const sidebarStrong = hslToHex(aH, 34, 92);
    const card = '#ffffff';
    const cardStrong = '#ffffff';
    const bgs = [background, card];

    const foreground = ensureContrast(hslToHex(aH, 38, 12), bgs, 8.0, false);
    const primary = ensureContrast(hslToHex(pH, clamp(pS + 5, 55, 90), 40), ['#ffffff', background], 4.6, false);
    const primaryForeground = pickOnColor(primary, 4.6);
    const codeForeground = ensureContrast(hslToHex(sH, clamp(sS + 10, 58, 90), 35), bgs, 4.7, false);
    const link = ensureContrast(hslToHex(pH, clamp(pS + 10, 60, 92), 36), bgs, 4.7, false);
    const success = ensureContrast('#047857', bgs, 4.6, false);
    const warning = ensureContrast('#b45309', bgs, 4.6, false);
    const error = ensureContrast('#be123c', bgs, 4.6, false);

    const comment = ensureContrast(hslToHex(aH, 20, 42), bgs, 3.8, false);
    const punctuation = ensureContrast(hslToHex(aH, 24, 34), bgs, 4.6, false);

    const theme = {
      id,
      label,
      mode: 'light',
      seeds: {
        background,
        foreground,
        primary,
        primaryForeground,
        codeForeground,
        sidebar,
        card,
        homeGlow: withAlpha(primary, '20'),
        border: withAlpha(hslToHex(aH, 35, 15), '1c'),
        cardBorder: withAlpha(primary, '24'),
        link,
        success,
        warning,
        error,
        sidebarStrong,
        cardStrong,
        borderStrong: withAlpha(hslToHex(aH, 35, 15), '38'),
        cardBorderStrong: withAlpha(primary, '42')
      },
      syntax: {
        comment,
        punctuation,
        property: ensureContrast(hslToHex((pH + 18) % 360, 82, 34), bgs, 4.5, false),
        deleted: error,
        inserted: success,
        tag: ensureContrast(hslToHex((sH + 28) % 360, 80, 36), bgs, 4.5, false),
        constant: ensureContrast(hslToHex((pH + 55) % 360, 78, 36), bgs, 4.5, false),
        number: warning,
        string: success,
        attrName: ensureContrast(hslToHex(pH, 76, 36), bgs, 4.5, false),
        builtin: ensureContrast('#0e7490', bgs, 4.5, false),
        operator: codeForeground,
        variable: foreground,
        attrValue: success,
        keyword: ensureContrast(hslToHex(sH, 82, 36), bgs, 4.5, false),
        function: ensureContrast(hslToHex(pH, 84, 36), bgs, 4.5, false),
        className: ensureContrast('#92400e', bgs, 4.5, false),
        regex: ensureContrast('#0f766e', bgs, 4.5, false)
      }
    };

    if (wallpaperSrc && surfaces !== 'none') {
      theme.wallpapers = buildWallpapersBlock(
        wallpaperSrc,
        surfaces,
        homeOpacity ?? 0.74,
        chatOpacity ?? 0.16,
        rendering
      );
    }
    return theme;
  }
}

/**
 * Generates a self-contained animated SVG wallpaper (< 8 KiB, valid UTF-8 XML, no DTD)
 * matching the given palette and dark/light mode.
 */
export function generateAnimatedSvg({ style = 'aurora', mode = 'dark', palette }) {
  const isDark = String(mode).toLowerCase() !== 'light';
  const pH = palette.primaryHue;
  const sH = palette.secondaryHue;
  const tH = (pH + 145) % 360;

  const bg0 = isDark ? hslToHex(pH, 38, 6) : hslToHex(pH, 45, 97);
  const bg1 = isDark ? hslToHex(sH, 34, 10) : hslToHex(sH, 42, 95);
  const c1 = hslToHex(pH, 86, isDark ? 60 : 54);
  const c2 = hslToHex(sH, 84, isDark ? 62 : 56);
  const c3 = hslToHex(tH, 78, isDark ? 56 : 50);

  if (style === 'cyber-grid') {
    const gridStroke = isDark ? c1 : hslToHex(pH, 75, 42);
    const gridOp = isDark ? '0.26' : '0.18';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${bg0}"/>
      <stop offset="56%" stop-color="${bg1}"/>
      <stop offset="100%" stop-color="${bg0}"/>
    </linearGradient>
    <radialGradient id="sun" cx="50%" cy="52%" r="42%">
      <stop offset="0%" stop-color="${c2}" stop-opacity="${isDark ? '0.48' : '0.30'}"/>
      <stop offset="50%" stop-color="${c1}" stop-opacity="${isDark ? '0.20' : '0.12'}"/>
      <stop offset="100%" stop-color="${c1}" stop-opacity="0"/>
    </radialGradient>
    <pattern id="hlines" width="1600" height="36" patternUnits="userSpaceOnUse">
      <line x1="0" y1="0" x2="1600" y2="0" stroke="${gridStroke}" stroke-width="1.4" stroke-opacity="${gridOp}"/>
    </pattern>
  </defs>
  <style>
    .scroll-grid { animation: gridScroll 3.6s linear infinite; }
    .horizon-glow { animation: pulseGlow 7s ease-in-out infinite alternate; transform-origin: 800px 470px; }
    @keyframes gridScroll {
      0% { transform: translateY(0); }
      100% { transform: translateY(36px); }
    }
    @keyframes pulseGlow {
      0% { transform: scale(0.95); opacity: 0.82; }
      100% { transform: scale(1.1); opacity: 1; }
    }
    @media (prefers-reduced-motion: reduce) {
      .scroll-grid, .horizon-glow { animation: none !important; }
    }
  </style>
  <rect width="1600" height="900" fill="url(#bg)"/>
  <ellipse class="horizon-glow" cx="800" cy="470" rx="680" ry="340" fill="url(#sun)"/>
  <line x1="0" y1="470" x2="1600" y2="470" stroke="${c1}" stroke-opacity="0.45" stroke-width="2"/>
  <g opacity="0.9">
    <rect class="scroll-grid" x="0" y="470" width="1600" height="470" fill="url(#hlines)"/>
    <g stroke="${gridStroke}" stroke-opacity="${gridOp}" stroke-width="1.3">
      <line x1="800" y1="470" x2="-400" y2="900"/>
      <line x1="800" y1="470" x2="-50" y2="900"/>
      <line x1="800" y1="470" x2="260" y2="900"/>
      <line x1="800" y1="470" x2="540" y2="900"/>
      <line x1="800" y1="470" x2="800" y2="900"/>
      <line x1="800" y1="470" x2="1060" y2="900"/>
      <line x1="800" y1="470" x2="1340" y2="900"/>
      <line x1="800" y1="470" x2="1650" y2="900"/>
      <line x1="800" y1="470" x2="2000" y2="900"/>
    </g>
  </g>
</svg>
`;
  }

  if (style === 'particles') {
    const opMain = isDark ? '0.36' : '0.24';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${bg0}"/>
      <stop offset="100%" stop-color="${bg1}"/>
    </linearGradient>
    <radialGradient id="b1" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${c1}" stop-opacity="${opMain}"/>
      <stop offset="100%" stop-color="${c1}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="b2" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${c2}" stop-opacity="${opMain}"/>
      <stop offset="100%" stop-color="${c2}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="b3" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${c3}" stop-opacity="${opMain}"/>
      <stop offset="100%" stop-color="${c3}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <style>
    .f1 { animation: float1 19s ease-in-out infinite alternate; }
    .f2 { animation: float2 23s ease-in-out infinite alternate; }
    .f3 { animation: float3 27s ease-in-out infinite alternate; }
    @keyframes float1 {
      0% { transform: translate(-60px, 40px) scale(0.94); }
      100% { transform: translate(85px, -55px) scale(1.12); }
    }
    @keyframes float2 {
      0% { transform: translate(75px, -45px) scale(1.08); }
      100% { transform: translate(-90px, 60px) scale(0.92); }
    }
    @keyframes float3 {
      0% { transform: translate(-45px, -50px) scale(1); }
      100% { transform: translate(70px, 50px) scale(1.15); }
    }
    @media (prefers-reduced-motion: reduce) {
      .f1, .f2, .f3 { animation: none !important; }
    }
  </style>
  <rect width="1600" height="900" fill="url(#bg)"/>
  <g class="f1">
    <circle cx="320" cy="260" r="240" fill="url(#b1)"/>
    <circle cx="1180" cy="620" r="280" fill="url(#b2)"/>
    <circle cx="760" cy="200" r="150" fill="url(#b3)"/>
  </g>
  <g class="f2">
    <circle cx="1260" cy="250" r="260" fill="url(#b1)"/>
    <circle cx="480" cy="660" r="250" fill="url(#b3)"/>
  </g>
  <g class="f3">
    <circle cx="840" cy="480" r="320" fill="url(#b2)"/>
  </g>
</svg>
`;
  }

  // Default: aurora
  const opOrb = isDark ? '0.42' : '0.30';
  const opRib = isDark ? '0.28' : '0.20';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${bg0}"/>
      <stop offset="55%" stop-color="${bg1}"/>
      <stop offset="100%" stop-color="${bg0}"/>
    </linearGradient>
    <radialGradient id="o1" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${c1}" stop-opacity="${opOrb}"/>
      <stop offset="100%" stop-color="${c1}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="o2" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${c2}" stop-opacity="${opOrb}"/>
      <stop offset="100%" stop-color="${c2}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="o3" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${c3}" stop-opacity="${opOrb}"/>
      <stop offset="100%" stop-color="${c3}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="rib" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${c1}" stop-opacity="0"/>
      <stop offset="30%" stop-color="${c1}" stop-opacity="${opRib}"/>
      <stop offset="65%" stop-color="${c2}" stop-opacity="${opRib}"/>
      <stop offset="100%" stop-color="${c3}" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <style>
    .d1 { animation: da 22s ease-in-out infinite alternate; }
    .d2 { animation: db 27s ease-in-out infinite alternate; }
    .d3 { animation: dc 24s ease-in-out infinite alternate; }
    .w1 { animation: wa 18s ease-in-out infinite alternate; }
    @keyframes da {
      0% { transform: translate(-85px, -35px) scale(1); }
      100% { transform: translate(125px, 65px) scale(1.16); }
    }
    @keyframes db {
      0% { transform: translate(95px, -45px) scale(1.1); }
      100% { transform: translate(-135px, 80px) scale(0.92); }
    }
    @keyframes dc {
      0% { transform: translate(-65px, 45px) scale(0.96); }
      100% { transform: translate(105px, -60px) scale(1.14); }
    }
    @keyframes wa {
      0% { transform: translateY(-18px) scaleY(0.96); }
      100% { transform: translateY(22px) scaleY(1.06); }
    }
    @media (prefers-reduced-motion: reduce) {
      .d1, .d2, .d3, .w1 { animation: none !important; }
    }
  </style>
  <rect width="1600" height="900" fill="url(#sky)"/>
  <ellipse class="d1" cx="450" cy="290" rx="560" ry="380" fill="url(#o1)"/>
  <ellipse class="d2" cx="1160" cy="330" rx="600" ry="410" fill="url(#o2)"/>
  <ellipse class="d3" cx="820" cy="640" rx="540" ry="340" fill="url(#o3)"/>
  <path class="w1" d="M-100,415 C240,285 560,535 900,385 C1220,245 1440,445 1700,335 L1700,530 C1420,610 1160,430 860,550 C520,680 220,470 -100,580 Z" fill="url(#rib)"/>
</svg>
`;
}
