#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  RESERVED_LABELS,
  buildSingleModeTheme,
  contrastRatio,
  extractPaletteFromRgba,
  extractPaletteFromSvgText,
  generateAnimatedSvg,
  paletteFromPrimaryHex
} from './palette-engine.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PLUGIN_ROOT = path.resolve(__dirname, '..');
export const ASSETS_DIR = path.join(PLUGIN_ROOT, 'assets');
export const THEMES_DIR = path.join(PLUGIN_ROOT, 'themes');

const MAX_RASTER_BYTES = 4 * 1024 * 1024; // 4 MiB
const MAX_SVG_BYTES = 512 * 1024;          // 512 KiB
const MAX_THEME_FILES = 32;
const ALLOWED_EXTS = new Set(['.webp', '.svg', '.png', '.jpg', '.jpeg']);

export function slugify(text) {
  const s = String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  return s || 'live-custom';
}

export function validateWallpaperBuffer(buf, ext) {
  const lowerExt = ext.toLowerCase();
  if (!ALLOWED_EXTS.has(lowerExt)) {
    throw new Error(
      `Định dạng "${ext}" không được Antigravity hỗ trợ trực tiếp. Chỉ hỗ trợ: .webp (tĩnh hoặc động <= 4 MiB), .svg (<= 512 KiB), .png, .jpg, .jpeg.`
    );
  }
  if (lowerExt === '.svg') {
    if (buf.length > MAX_SVG_BYTES) {
      throw new Error(
        `File SVG vượt quá giới hạn 512 KiB của Antigravity (${(buf.length / 1024).toFixed(1)} KiB).`
      );
    }
    const text = buf.toString('utf8');
    if (/<!DOCTYPE/i.test(text)) {
      throw new Error('File SVG không được chứa khai báo <!DOCTYPE ...> (DTD internal subset bị chặn).');
    }
    if (!/<svg\b[^>]*xmlns=["']http:\/\/www\.w3\.org\/2000\/svg["']/i.test(text)) {
      throw new Error('File SVG phải có thẻ gốc <svg xmlns="http://www.w3.org/2000/svg">.');
    }
  } else {
    if (buf.length > MAX_RASTER_BYTES) {
      throw new Error(
        `File ${lowerExt} vượt quá giới hạn 4 MiB của Antigravity (${(buf.length / (1024 * 1024)).toFixed(2)} MiB). Hãy giảm độ phân giải, FPS hoặc chất lượng nén WebP xuống <= 4 MiB.`
      );
    }
  }
}

/**
 * Uses built-in Windows.Graphics.Imaging.BitmapDecoder (supports animated WebP, PNG, JPG)
 * to sample up to 5 evenly-spaced frames at 48x48 RGBA with zero third-party packages.
 */
export function decodeImageRgbaWindows(filePath) {
  const absPath = path.resolve(filePath);
  const psScript = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'
})[0]
function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  return $netTask.Result
}
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$fs = [System.IO.File]::OpenRead($env:LIVE_THEME_IMG_PATH)
try {
  $ras = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($fs)
  $dec = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($ras)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $fc = [Math]::Max(1, [int]$dec.FrameCount)
  $samples = New-Object System.Collections.Generic.List[byte]
  $steps = [Math]::Min(5, $fc)
  $transform = New-Object Windows.Graphics.Imaging.BitmapTransform
  $transform.ScaledWidth = 48
  $transform.ScaledHeight = 48
  for ($s = 0; $s -lt $steps; $s++) {
    $idx = [int][Math]::Floor(($s * $fc) / $steps)
    $frame = Await ($dec.GetFrameAsync($idx)) ([Windows.Graphics.Imaging.BitmapFrame])
    $pd = Await ($frame.GetPixelDataAsync(
      [Windows.Graphics.Imaging.BitmapPixelFormat]::Rgba8,
      [Windows.Graphics.Imaging.BitmapAlphaMode]::Straight,
      $transform,
      [Windows.Graphics.Imaging.ExifOrientationMode]::IgnoreExifOrientation,
      [Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage
    )) ([Windows.Graphics.Imaging.PixelDataProvider])
    $samples.AddRange($pd.DetachPixelData())
  }
  [Convert]::ToBase64String($samples.ToArray())
} finally {
  $fs.Dispose()
}
`;
  const b64 = execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', psScript],
    {
      env: { ...process.env, LIVE_THEME_IMG_PATH: absPath },
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024
    }
  ).trim();
  return Buffer.from(b64, 'base64');
}

export function extractPaletteFromFile(filePath, overridePrimaryHex = null) {
  if (overridePrimaryHex) {
    return paletteFromPrimaryHex(overridePrimaryHex);
  }
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.svg') {
    const svgText = fs.readFileSync(filePath, 'utf8');
    return extractPaletteFromSvgText(svgText);
  }
  const rgba = decodeImageRgbaWindows(filePath);
  return extractPaletteFromRgba(rgba);
}

export function listInstalledThemes() {
  if (!fs.existsSync(THEMES_DIR)) return [];
  const files = fs.readdirSync(THEMES_DIR).filter((f) => f.endsWith('.json')).sort();
  return files.map((file) => {
    const full = path.join(THEMES_DIR, file);
    const data = JSON.parse(fs.readFileSync(full, 'utf8'));
    return {
      file,
      id: data.id || file.replace(/\.json$/, ''),
      label: data.label || data.id,
      mode: data.mode || 'dark',
      seeds: data.seeds || {},
      wallpapers: data.wallpapers || {}
    };
  });
}

export function checkThemeSlotCapacity(newFilesToCreate) {
  const existing = fs.existsSync(THEMES_DIR)
    ? new Set(fs.readdirSync(THEMES_DIR).filter((f) => f.endsWith('.json')))
    : new Set();
  for (const f of newFilesToCreate) existing.add(f);
  if (existing.size > MAX_THEME_FILES) {
    throw new Error(
      `Vượt quá giới hạn tối đa ${MAX_THEME_FILES} file theme trong 1 plugin (hiện sẽ là ${existing.size}). Hãy ghi đè lên preset cũ hoặc xoá bớt preset không dùng.`
    );
  }
}

export function applyWallpaperTheme({
  filePath,
  lightFilePath = null,
  label = 'Live Motion (WebP)',
  idBase = null,
  surfaces = 'both',
  modes = 'both',
  primaryHex = null,
  homeOpacityDark = 0.85,
  chatOpacityDark = 0.24,
  homeOpacityLight = 0.74,
  chatOpacityLight = 0.16,
  rendering = 'auto',
  dryRun = false
}) {
  if (RESERVED_LABELS.has(String(label).trim().toLowerCase())) {
    throw new Error(`Tên label "${label}" trùng với tên theme mặc định của Antigravity và sẽ bị bỏ qua. Hãy chọn tên khác.`);
  }
  const absMain = path.resolve(filePath);
  if (!fs.existsSync(absMain)) {
    throw new Error(`Không tìm thấy file: ${absMain}`);
  }
  const mainExt = path.extname(absMain).toLowerCase();
  const mainBuf = fs.readFileSync(absMain);
  validateWallpaperBuffer(mainBuf, mainExt);

  let absLight = null;
  let lightExt = mainExt;
  let lightBuf = null;
  if (lightFilePath) {
    absLight = path.resolve(lightFilePath);
    if (!fs.existsSync(absLight)) {
      throw new Error(`Không tìm thấy file Light: ${absLight}`);
    }
    lightExt = path.extname(absLight).toLowerCase();
    lightBuf = fs.readFileSync(absLight);
    validateWallpaperBuffer(lightBuf, lightExt);
  }

  const slug = idBase ? slugify(idBase) : slugify(label);
  const darkAssetName = `${slug}${lightBuf ? '-dark' : ''}${mainExt}`;
  const lightAssetName = lightBuf ? `${slug}-light${lightExt}` : darkAssetName;

  const paletteDark = extractPaletteFromFile(absMain, primaryHex);
  const paletteLight = absLight ? extractPaletteFromFile(absLight, primaryHex) : paletteDark;

  const wantDark = modes === 'both' || modes === 'dark';
  const wantLight = modes === 'both' || modes === 'light';

  const filesToWrite = [];
  if (wantDark) filesToWrite.push(`${slug}-dark.json`);
  if (wantLight) filesToWrite.push(`${slug}-light.json`);
  checkThemeSlotCapacity(filesToWrite);

  const generated = {};
  if (wantDark) {
    generated.dark = buildSingleModeTheme({
      id: `${slug}-dark`,
      label,
      mode: 'dark',
      palette: paletteDark,
      wallpaperSrc: `assets/${darkAssetName}`,
      surfaces,
      homeOpacity: homeOpacityDark,
      chatOpacity: chatOpacityDark,
      rendering
    });
  }
  if (wantLight) {
    generated.light = buildSingleModeTheme({
      id: `${slug}-light`,
      label,
      mode: 'light',
      palette: paletteLight,
      wallpaperSrc: `assets/${lightAssetName}`,
      surfaces,
      homeOpacity: homeOpacityLight,
      chatOpacity: chatOpacityLight,
      rendering
    });
  }

  if (!dryRun) {
    fs.mkdirSync(ASSETS_DIR, { recursive: true });
    fs.mkdirSync(THEMES_DIR, { recursive: true });

    const destMain = path.join(ASSETS_DIR, darkAssetName);
    if (path.resolve(destMain) !== absMain) {
      fs.writeFileSync(destMain, mainBuf);
    }
    if (lightBuf) {
      const destLight = path.join(ASSETS_DIR, lightAssetName);
      if (path.resolve(destLight) !== absLight) {
        fs.writeFileSync(destLight, lightBuf);
      }
    }
    if (generated.dark) {
      fs.writeFileSync(
        path.join(THEMES_DIR, `${slug}-dark.json`),
        JSON.stringify(generated.dark, null, 2) + '\n',
        'utf8'
      );
    }
    if (generated.light) {
      fs.writeFileSync(
        path.join(THEMES_DIR, `${slug}-light.json`),
        JSON.stringify(generated.light, null, 2) + '\n',
        'utf8'
      );
    }
  }

  return {
    slug,
    label,
    palette: paletteDark,
    assets: lightBuf ? [`assets/${darkAssetName}`, `assets/${lightAssetName}`] : [`assets/${darkAssetName}`],
    themes: generated,
    dryRun
  };
}

export function createGeneratedSvgTheme({
  style = 'aurora',
  primaryHex = '#38bdf8',
  secondaryHex = null,
  label = 'Live Custom (SVG)',
  idBase = null,
  surfaces = 'both',
  modes = 'both',
  homeOpacityDark = 0.90,
  chatOpacityDark = 0.34,
  homeOpacityLight = 0.88,
  chatOpacityLight = 0.34,
  dryRun = false
}) {
  if (RESERVED_LABELS.has(String(label).trim().toLowerCase())) {
    throw new Error(`Tên label "${label}" trùng với tên theme mặc định của Antigravity.`);
  }
  const slug = idBase ? slugify(idBase) : slugify(label);
  const palette = paletteFromPrimaryHex(primaryHex, secondaryHex);

  const wantDark = modes === 'both' || modes === 'dark';
  const wantLight = modes === 'both' || modes === 'light';
  const filesToWrite = [];
  if (wantDark) filesToWrite.push(`${slug}-dark.json`);
  if (wantLight) filesToWrite.push(`${slug}-light.json`);
  checkThemeSlotCapacity(filesToWrite);

  const svgDark = wantDark ? generateAnimatedSvg({ style, mode: 'dark', palette }) : null;
  const svgLight = wantLight ? generateAnimatedSvg({ style, mode: 'light', palette }) : null;

  const generated = {};
  if (wantDark) {
    generated.dark = buildSingleModeTheme({
      id: `${slug}-dark`,
      label,
      mode: 'dark',
      palette,
      wallpaperSrc: `assets/${slug}-dark.svg`,
      surfaces,
      homeOpacity: homeOpacityDark,
      chatOpacity: chatOpacityDark
    });
  }
  if (wantLight) {
    generated.light = buildSingleModeTheme({
      id: `${slug}-light`,
      label,
      mode: 'light',
      palette,
      wallpaperSrc: `assets/${slug}-light.svg`,
      surfaces,
      homeOpacity: homeOpacityLight,
      chatOpacity: chatOpacityLight
    });
  }

  if (!dryRun) {
    fs.mkdirSync(ASSETS_DIR, { recursive: true });
    fs.mkdirSync(THEMES_DIR, { recursive: true });
    if (svgDark) {
      fs.writeFileSync(path.join(ASSETS_DIR, `${slug}-dark.svg`), svgDark, 'utf8');
    }
    if (svgLight) {
      fs.writeFileSync(path.join(ASSETS_DIR, `${slug}-light.svg`), svgLight, 'utf8');
    }
    if (generated.dark) {
      fs.writeFileSync(
        path.join(THEMES_DIR, `${slug}-dark.json`),
        JSON.stringify(generated.dark, null, 2) + '\n',
        'utf8'
      );
    }
    if (generated.light) {
      fs.writeFileSync(
        path.join(THEMES_DIR, `${slug}-light.json`),
        JSON.stringify(generated.light, null, 2) + '\n',
        'utf8'
      );
    }
  }

  return { slug, label, style, palette, themes: generated, dryRun };
}

export function validatePluginBundle() {
  const report = [];
  const themes = listInstalledThemes();
  if (themes.length > MAX_THEME_FILES) {
    report.push({ ok: false, target: 'themes/', message: `Too many themes: ${themes.length} > 32` });
  }
  for (const t of themes) {
    const fullJson = JSON.parse(fs.readFileSync(path.join(THEMES_DIR, t.file), 'utf8'));
    if (RESERVED_LABELS.has(String(t.label).toLowerCase())) {
      report.push({ ok: false, target: t.file, message: `Reserved label "${t.label}"` });
    }
    const s = fullJson.seeds || {};
    for (const coreKey of ['background', 'foreground', 'primary', 'primaryForeground', 'codeForeground']) {
      if (s[coreKey] && !/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(s[coreKey])) {
        report.push({ ok: false, target: t.file, message: `Core seed ${coreKey} must be opaque #rgb or #rrggbb: ${s[coreKey]}` });
      }
    }
    const bgs = [s.background, s.card].filter(Boolean);
    const bodyContrast = Math.min(...bgs.map((bg) => contrastRatio(s.foreground, bg)));
    const btnContrast = contrastRatio(s.primaryForeground, s.primary);
    const codeContrast = Math.min(...bgs.map((bg) => contrastRatio(s.codeForeground, bg)));
    const commentHex = fullJson.syntax?.comment;
    const commentContrast = commentHex ? Math.min(...bgs.map((bg) => contrastRatio(commentHex, bg))) : 99;

    if (bodyContrast < 4.5) {
      report.push({ ok: false, target: t.file, message: `Low foreground contrast: ${bodyContrast.toFixed(2)}:1 (< 4.5)` });
    }
    if (btnContrast < 4.5) {
      report.push({ ok: false, target: t.file, message: `Low primary button contrast: ${btnContrast.toFixed(2)}:1 (< 4.5)` });
    }
    if (codeContrast < 3.0) {
      report.push({ ok: false, target: t.file, message: `Low codeForeground contrast: ${codeContrast.toFixed(2)}:1 (< 3.0)` });
    }
    if (commentContrast < 3.0) {
      report.push({ ok: false, target: t.file, message: `Low syntax.comment contrast: ${commentContrast.toFixed(2)}:1 (< 3.0)` });
    }

    for (const [surface, cfg] of Object.entries(fullJson.wallpapers || {})) {
      const assetPath = path.join(PLUGIN_ROOT, cfg.src);
      if (!fs.existsSync(assetPath)) {
        report.push({ ok: false, target: t.file, message: `Missing ${surface} asset: ${cfg.src}` });
      } else {
        try {
          validateWallpaperBuffer(fs.readFileSync(assetPath), path.extname(assetPath));
        } catch (err) {
          report.push({ ok: false, target: t.file, message: err.message });
        }
      }
    }
    report.push({
      ok: true,
      target: t.file,
      label: t.label,
      mode: t.mode,
      contrasts: {
        body: Number(bodyContrast.toFixed(2)),
        primaryBtn: Number(btnContrast.toFixed(2)),
        code: Number(codeContrast.toFixed(2)),
        comment: Number(commentContrast.toFixed(2))
      }
    });
  }
  return report;
}

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        args[key] = true;
      } else {
        args[key] = next;
        i++;
      }
    } else {
      args._.push(token);
    }
  }
  return args;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0] || 'help';

  try {
    if (cmd === 'list') {
      console.log(JSON.stringify(listInstalledThemes(), null, 2));
    } else if (cmd === 'validate') {
      const res = validatePluginBundle();
      console.log(JSON.stringify(res, null, 2));
      if (res.some((r) => !r.ok)) process.exit(1);
    } else if (cmd === 'apply') {
      if (!args.file) throw new Error('Thiếu tham số --file "<đường_dẫn_.webp_hoặc_.svg>"');
      const res = applyWallpaperTheme({
        filePath: args.file,
        lightFilePath: args['light-file'] || null,
        label: args.label || 'Live Motion (WebP)',
        idBase: args.id || null,
        surfaces: args.surfaces || 'both',
        modes: args.modes || 'both',
        primaryHex: args.primary || null,
        homeOpacityDark: args['home-opacity-dark'] ? Number(args['home-opacity-dark']) : (args['home-opacity'] ? Number(args['home-opacity']) : 0.85),
        chatOpacityDark: args['chat-opacity-dark'] ? Number(args['chat-opacity-dark']) : (args['chat-opacity'] ? Number(args['chat-opacity']) : 0.24),
        homeOpacityLight: args['home-opacity-light'] ? Number(args['home-opacity-light']) : (args['home-opacity'] ? Number(args['home-opacity']) : 0.74),
        chatOpacityLight: args['chat-opacity-light'] ? Number(args['chat-opacity-light']) : (args['chat-opacity'] ? Number(args['chat-opacity']) : 0.16),
        rendering: args.rendering || 'auto',
        dryRun: Boolean(args['dry-run'])
      });
      console.log(JSON.stringify(res, null, 2));
    } else if (cmd === 'generate-svg') {
      const res = createGeneratedSvgTheme({
        style: args.style || 'aurora',
        primaryHex: args.primary || '#38bdf8',
        secondaryHex: args.secondary || null,
        label: args.label || 'Live Custom (SVG)',
        idBase: args.id || null,
        surfaces: args.surfaces || 'both',
        modes: args.modes || 'both',
        homeOpacityDark: args['home-opacity-dark'] ? Number(args['home-opacity-dark']) : 0.90,
        chatOpacityDark: args['chat-opacity-dark'] ? Number(args['chat-opacity-dark']) : 0.34,
        homeOpacityLight: args['home-opacity-light'] ? Number(args['home-opacity-light']) : 0.88,
        chatOpacityLight: args['chat-opacity-light'] ? Number(args['chat-opacity-light']) : 0.34,
        dryRun: Boolean(args['dry-run'])
      });
      console.log(JSON.stringify(res, null, 2));
    } else {
      console.log(`Live Theme Studio CLI (Zero-dependency)
Cách dùng:
  node live-theme-cli.mjs list
  node live-theme-cli.mjs validate
  node live-theme-cli.mjs apply --file "<path.webp|.svg>" [--light-file "<path>"] [--label "Tên Theme"] [--id "slug"] [--surfaces both|home|chat] [--modes both|dark|light] [--primary "#rrggbb"] [--home-opacity 0.85] [--chat-opacity 0.24] [--rendering auto|pixelated] [--dry-run]
  node live-theme-cli.mjs generate-svg --style aurora|cyber-grid|particles [--primary "#38bdf8"] [--label "Tên Theme"] [--id "slug"] [--surfaces both|home|chat] [--modes both|dark|light] [--dry-run]
`);
    }
  } catch (err) {
    console.error(`[Lỗi] ${err.message}`);
    process.exit(1);
  }
}
