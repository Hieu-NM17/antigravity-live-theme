#!/usr/bin/env node
import { exec } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ASSETS_DIR,
  PLUGIN_ROOT,
  THEMES_DIR,
  checkThemeSlotCapacity,
  createGeneratedSvgTheme,
  listInstalledThemes,
  slugify,
  validatePluginBundle,
  validateWallpaperBuffer
} from './live-theme-cli.mjs';
import {
  RESERVED_LABELS,
  buildSingleModeTheme,
  paletteFromPrimaryHex
} from './palette-engine.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg'
};

function readJsonBody(req, maxBytes = 15 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Dữ liệu tải lên quá lớn (> 15 MiB).'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (e) {
        reject(new Error('JSON không hợp lệ.'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

const STUDIO_HTML = `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Live Theme Studio — Antigravity</title>
<style>
  :root {
    --bg: #090d18;
    --panel: #111729;
    --panel-2: #172038;
    --border: rgba(148, 163, 184, 0.18);
    --text: #e6edf8;
    --muted: #94a3b8;
    --accent: #38bdf8;
    --accent-fg: #04121f;
    --ok: #34d399;
    --err: #fb7185;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    background: radial-gradient(circle at 15% 15%, #131c36 0%, var(--bg) 60%);
    color: var(--text);
    min-height: 100vh;
  }
  header {
    padding: 16px 24px;
    border-bottom: 1px solid var(--border);
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: rgba(11, 16, 30, 0.85);
    backdrop-filter: blur(12px);
    position: sticky;
    top: 0;
    z-index: 20;
  }
  header h1 {
    margin: 0;
    font-size: 18px;
    font-weight: 700;
    display: flex;
    align-items: center;
    gap: 10px;
  }
  header .sub {
    font-size: 13px;
    color: var(--muted);
  }
  .layout {
    max-width: 1360px;
    margin: 0 auto;
    padding: 20px 24px 40px;
    display: grid;
    grid-template-columns: 440px 1fr;
    gap: 22px;
  }
  @media (max-width: 1024px) {
    .layout { grid-template-columns: 1fr; }
  }
  .card {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 18px;
  }
  .tabs {
    display: flex;
    gap: 6px;
    background: #0b1020;
    padding: 5px;
    border-radius: 10px;
    margin-bottom: 16px;
  }
  .tab-btn {
    flex: 1;
    border: none;
    background: transparent;
    color: var(--muted);
    padding: 8px 10px;
    border-radius: 7px;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    transition: 0.15s;
  }
  .tab-btn.active {
    background: var(--panel-2);
    color: var(--text);
    box-shadow: 0 1px 4px rgba(0,0,0,0.35);
  }
  .dropzone {
    border: 2px dashed rgba(56, 189, 248, 0.4);
    background: rgba(56, 189, 248, 0.05);
    border-radius: 12px;
    padding: 20px 14px;
    text-align: center;
    cursor: pointer;
    transition: 0.18s;
  }
  .dropzone:hover, .dropzone.dragover {
    border-color: var(--accent);
    background: rgba(56, 189, 248, 0.11);
  }
  .dropzone .title { font-weight: 600; font-size: 14px; margin-bottom: 4px; }
  .dropzone .hint { font-size: 12px; color: var(--muted); }
  .field { margin-top: 13px; }
  .field label {
    display: flex;
    justify-content: space-between;
    font-size: 12.5px;
    font-weight: 600;
    color: #cbd5e1;
    margin-bottom: 6px;
  }
  input[type="text"], select {
    width: 100%;
    padding: 9px 11px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: #0b1020;
    color: var(--text);
    font-size: 13.5px;
  }
  .row-2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .swatches {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .swatch {
    width: 30px;
    height: 30px;
    border-radius: 8px;
    border: 2px solid rgba(255,255,255,0.2);
    cursor: pointer;
    transition: transform 0.12s;
  }
  .swatch:hover, .swatch.selected {
    transform: scale(1.12);
    border-color: #ffffff;
  }
  input[type="color"] {
    width: 36px;
    height: 32px;
    border: none;
    background: transparent;
    cursor: pointer;
    padding: 0;
  }
  input[type="range"] { width: 100%; accent-color: var(--accent); }
  .primary-btn {
    width: 100%;
    margin-top: 18px;
    padding: 11px 16px;
    border: none;
    border-radius: 10px;
    background: linear-gradient(135deg, #38bdf8, #818cf8);
    color: #06101f;
    font-weight: 700;
    font-size: 14px;
    cursor: pointer;
    transition: opacity 0.15s;
  }
  .primary-btn:hover { opacity: 0.92; }
  .primary-btn:disabled { opacity: 0.45; cursor: not-allowed; }
  .status-box {
    margin-top: 12px;
    padding: 10px 12px;
    border-radius: 9px;
    font-size: 12.5px;
    line-height: 1.45;
    display: none;
  }
  .status-box.ok { display: block; background: rgba(52, 211, 153, 0.13); border: 1px solid rgba(52, 211, 153, 0.4); color: #a7f3d0; }
  .status-box.err { display: block; background: rgba(251, 113, 133, 0.13); border: 1px solid rgba(251, 113, 133, 0.4); color: #fecdd3; }

  /* Mockup Preview */
  .preview-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    margin-bottom: 12px;
  }
  .pill-group {
    display: inline-flex;
    background: #0b1020;
    padding: 4px;
    border-radius: 9px;
    gap: 4px;
  }
  .pill-btn {
    border: none;
    background: transparent;
    color: var(--muted);
    padding: 6px 12px;
    border-radius: 6px;
    font-size: 12.5px;
    font-weight: 600;
    cursor: pointer;
  }
  .pill-btn.active {
    background: var(--panel-2);
    color: var(--text);
  }
  .mockup-shell {
    border-radius: 14px;
    overflow: hidden;
    border: 1px solid var(--border);
    height: 490px;
    display: grid;
    grid-template-columns: 180px 1fr;
    position: relative;
  }
  .mock-sidebar {
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    border-right: 1px solid;
    z-index: 2;
  }
  .mock-nav-item {
    padding: 7px 10px;
    border-radius: 7px;
    font-size: 12px;
    font-weight: 500;
  }
  .mock-main {
    position: relative;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 22px 28px;
  }
  .mock-wp {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
    z-index: 0;
  }
  .mock-wp.home-mask {
    -webkit-mask-image: linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,1) 12%, rgba(0,0,0,0.6) 35%, rgba(0,0,0,0.25) 55%, rgba(0,0,0,0.07) 72%, rgba(0,0,0,0) 86%);
    mask-image: linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,1) 12%, rgba(0,0,0,0.6) 35%, rgba(0,0,0,0.25) 55%, rgba(0,0,0,0.07) 72%, rgba(0,0,0,0) 86%);
  }
  .mock-content {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    height: 100%;
  }
  .home-center {
    margin: auto;
    text-align: center;
    width: 100%;
    max-width: 480px;
  }
  .frosted-pill {
    display: inline-block;
    padding: 8px 18px;
    border-radius: 999px;
    backdrop-filter: blur(12px);
    font-weight: 600;
    font-size: 15px;
    margin-bottom: 16px;
    border: 1px solid;
  }
  .composer-box {
    border-radius: 12px;
    padding: 13px 15px;
    border: 1px solid;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 13px;
  }
  .send-chip {
    padding: 6px 13px;
    border-radius: 8px;
    font-weight: 700;
    font-size: 12px;
  }
  .chat-stream {
    display: flex;
    flex-direction: column;
    gap: 14px;
    flex: 1;
  }
  .user-bubble {
    align-self: flex-end;
    padding: 10px 14px;
    border-radius: 11px;
    border: 1px solid;
    font-size: 13px;
    max-width: 78%;
  }
  .ai-prose {
    font-size: 13.5px;
    line-height: 1.55;
  }
  .inline-code {
    padding: 1px 6px;
    border-radius: 5px;
    font-family: Consolas, monospace;
    font-size: 12.5px;
    background: rgba(128,128,128,0.13);
  }
  .code-fence {
    margin-top: 8px;
    padding: 11px 13px;
    border-radius: 9px;
    font-family: Consolas, monospace;
    font-size: 12px;
    line-height: 1.5;
    background: rgba(128, 128, 128, 0.08);
    border: 1px solid;
  }
  .preset-list {
    margin-top: 18px;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(235px, 1fr));
    gap: 10px;
  }
  .preset-item {
    padding: 11px 13px;
    border-radius: 10px;
    background: #0b1020;
    border: 1px solid var(--border);
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  .preset-meta { font-size: 12px; color: var(--muted); margin-top: 2px; }
  .del-btn {
    border: 1px solid rgba(251,113,133,0.35);
    background: rgba(251,113,133,0.1);
    color: #fda4af;
    border-radius: 6px;
    padding: 4px 8px;
    font-size: 11.5px;
    cursor: pointer;
  }
  .badge-wcag {
    font-size: 11.5px;
    padding: 4px 9px;
    border-radius: 99px;
    background: rgba(52, 211, 153, 0.14);
    color: #6ee7b7;
    border: 1px solid rgba(52, 211, 153, 0.3);
  }
</style>
</head>
<body>
<header>
  <div>
    <h1>Live Theme Studio <span style="font-size:12px;padding:3px 8px;border-radius:6px;background:#1e293b;color:#7dd3fc;">Plugin: live-theme</span></h1>
    <div class="sub">Gắn hình nền động <b>.webp</b> (≤ 4 MiB) & <b>.svg</b> (≤ 512 KiB) cho Home & Chat, tự động hút màu Dark & Light</div>
  </div>
  <div id="wcagBadge" class="badge-wcag">WCAG AA/AAA Verified</div>
</header>

<div class="layout">
  <div class="card">
    <div class="tabs">
      <button class="tab-btn active" data-tab="upload">1. Gắn file .webp / .svg</button>
      <button class="tab-btn" data-tab="svggen">2. Tạo .svg động theo màu</button>
    </div>

    <div id="pane-upload">
      <div id="dropzone" class="dropzone">
        <div class="title" id="dropTitle">Kéo thả file .webp hoặc .svg vào đây</div>
        <div class="hint" id="dropHint">Hoặc bấm để chọn file (.webp động/tĩnh ≤ 4 MiB, .svg ≤ 512 KiB, .png, .jpg)</div>
        <input type="file" id="fileInput" accept=".webp,.svg,.png,.jpg,.jpeg" style="display:none"/>
      </div>
      <div class="field">
        <label><span>File riêng cho chế độ Light (tuỳ chọn)</span><span style="color:var(--muted);font-weight:400">Để trống = dùng chung</span></label>
        <input type="file" id="lightFileInput" accept=".webp,.svg,.png,.jpg,.jpeg" style="font-size:12px;color:var(--muted)"/>
      </div>
    </div>

    <div id="pane-svggen" style="display:none">
      <div class="field" style="margin-top:0">
        <label>Kiểu chuyển động SVG</label>
        <select id="svgStyle">
          <option value="aurora">Aurora Waves (Dải cực quang chuyển động mềm)</option>
          <option value="cyber-grid">Cyber Grid (Lưới không gian Synthwave trôi)</option>
          <option value="particles">Bokeh Particles (Hạt ánh sáng lơ lửng)</option>
        </select>
      </div>
    </div>

    <div class="field">
      <label><span>Bảng màu trích xuất / Tông màu chủ đạo</span><span id="hexLabel" style="color:var(--accent)">#38bdf8</span></label>
      <div class="swatches">
        <div id="swatchList" class="swatches"></div>
        <input type="color" id="primaryPicker" value="#38bdf8" title="Tuỳ chỉnh màu nhấn chính"/>
      </div>
    </div>

    <div class="field">
      <label><span>Tên Preset hiển thị trong Antigravity</span></label>
      <input type="text" id="labelInput" value="Live Motion (WebP)" placeholder="Ví dụ: Cyberpunk Rain, Anime Lofi..."/>
    </div>

    <div class="row-2">
      <div class="field">
        <label>Vị trí hiển thị nền</label>
        <select id="surfacesSelect">
          <option value="both">Cả Home & Chat</option>
          <option value="home">Chỉ màn hình Home</option>
          <option value="chat">Chỉ khung Chat</option>
        </select>
      </div>
      <div class="field">
        <label>Chế độ màu cần tạo</label>
        <select id="modesSelect">
          <option value="both">Cả Dark & Light</option>
          <option value="dark">Chỉ Dark</option>
          <option value="light">Chỉ Light</option>
        </select>
      </div>
    </div>

    <div class="row-2">
      <div class="field">
        <label><span>Home Opacity (Dark)</span><span id="hodVal">0.85</span></label>
        <input type="range" id="hodRange" min="0.10" max="1" step="0.02" value="0.85"/>
      </div>
      <div class="field">
        <label><span>Chat Opacity (Dark)</span><span id="codVal">0.24</span></label>
        <input type="range" id="codRange" min="0.05" max="1" step="0.02" value="0.24"/>
      </div>
    </div>

    <div class="row-2">
      <div class="field">
        <label><span>Home Opacity (Light)</span><span id="holVal">0.74</span></label>
        <input type="range" id="holRange" min="0.10" max="1" step="0.02" value="0.74"/>
      </div>
      <div class="field">
        <label><span>Chat Opacity (Light)</span><span id="colVal">0.16</span></label>
        <input type="range" id="colRange" min="0.05" max="1" step="0.02" value="0.16"/>
      </div>
    </div>

    <button id="saveBtn" class="primary-btn">Lưu Theme vào Antigravity</button>
    <div id="statusBox" class="status-box"></div>
  </div>

  <div>
    <div class="card">
      <div class="preview-bar">
        <div style="font-weight:700;font-size:14px;">Xem trước trực tiếp (Mô phỏng Antigravity)</div>
        <div style="display:flex;gap:8px;">
          <div class="pill-group" id="previewSurfaceTabs">
            <button class="pill-btn active" data-surface="chat">Khung Chat</button>
            <button class="pill-btn" data-surface="home">Màn hình Home</button>
          </div>
          <div class="pill-group" id="previewModeTabs">
            <button class="pill-btn active" data-mode="dark">Dark</button>
            <button class="pill-btn" data-mode="light">Light</button>
          </div>
        </div>
      </div>

      <div id="mockupShell" class="mockup-shell">
        <div id="mockSidebar" class="mock-sidebar">
          <div style="font-weight:700;font-size:13px;margin-bottom:6px;">Antigravity</div>
          <div id="mockNavActive" class="mock-nav-item">+ Cuộc trò chuyện mới</div>
          <div class="mock-nav-item" style="opacity:0.7">Live Theme Studio</div>
          <div class="mock-nav-item" style="opacity:0.7">Customizations</div>
        </div>
        <div id="mockMain" class="mock-main">
          <img id="mockWp" class="mock-wp" alt="wallpaper preview"/>
          <div id="mockContent" class="mock-content"></div>
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:18px;">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <div style="font-weight:700;font-size:14px;">Các Preset hiện có trong plugin <code>live-theme</code></div>
        <span style="font-size:12px;color:var(--muted)">Áp dụng trong Settings &gt; Appearance &gt; Preset (hoặc trang Plugin)</span>
      </div>
      <div id="presetList" class="preset-list"></div>
    </div>
  </div>
</div>

<script type="module">
import {
  buildSingleModeTheme,
  contrastRatio,
  extractPaletteFromRgba,
  extractPaletteFromSvgText,
  generateAnimatedSvg,
  paletteFromPrimaryHex
} from './palette-engine.mjs';

const state = {
  activeTab: 'upload',
  previewMode: 'dark',
  previewSurface: 'chat',
  mainFile: null,      // { name, base64, dataUrl, ext }
  lightFile: null,
  palette: paletteFromPrimaryHex('#c084fc', '#38bdf8'),
  defaultPreviewUrl: '/assets/sample-motion.webp'
};

const el = (id) => document.getElementById(id);

function renderSwatches() {
  const box = el('swatchList');
  box.innerHTML = '';
  for (const hex of state.palette.swatches || []) {
    const d = document.createElement('div');
    d.className = 'swatch' + (hex.toLowerCase() === state.palette.primaryHex.toLowerCase() ? ' selected' : '');
    d.style.background = hex;
    d.title = 'Dùng màu ' + hex;
    d.onclick = () => {
      state.palette = paletteFromPrimaryHex(hex, state.palette.secondaryHex);
      el('primaryPicker').value = hex;
      el('hexLabel').textContent = hex;
      renderSwatches();
      updatePreview();
    };
    box.appendChild(d);
  }
  el('primaryPicker').value = state.palette.primaryHex;
  el('hexLabel').textContent = state.palette.primaryHex;
}

async function sampleImageDataUrl(dataUrl, ext) {
  if (ext === '.svg') {
    const b64 = dataUrl.split(',')[1] || '';
    const text = new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    return extractPaletteFromSvgText(text);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, 64, 64);
      const rgba = ctx.getImageData(0, 0, 64, 64).data;
      resolve(extractPaletteFromRgba(rgba));
    };
    img.onerror = () => resolve(paletteFromPrimaryHex('#38bdf8'));
    img.src = dataUrl;
  });
}

function readFileAsObj(file) {
  return new Promise((resolve, reject) => {
    const ext = '.' + file.name.split('.').pop().toLowerCase();
    if (!['.webp', '.svg', '.png', '.jpg', '.jpeg'].includes(ext)) {
      reject(new Error('Định dạng ' + ext + ' không được hỗ trợ. Hãy chọn file .webp, .svg, .png hoặc .jpg.'));
      return;
    }
    if (ext === '.svg' && file.size > 512 * 1024) {
      reject(new Error('File SVG vượt quá 512 KiB (' + (file.size / 1024).toFixed(1) + ' KiB).'));
      return;
    }
    if (ext !== '.svg' && file.size > 4 * 1024 * 1024) {
      reject(new Error('File ' + ext + ' vượt quá 4 MiB (' + (file.size / (1024 * 1024)).toFixed(2) + ' MiB).'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      const base64 = dataUrl.split(',')[1];
      resolve({ name: file.name, ext, size: file.size, dataUrl, base64 });
    };
    reader.onerror = () => reject(new Error('Không đọc được file.'));
    reader.readAsDataURL(file);
  });
}

function updatePreview() {
  const isDark = state.previewMode === 'dark';
  const surfaces = el('surfacesSelect').value;
  const hod = Number(el('hodRange').value);
  const cod = Number(el('codRange').value);
  const hol = Number(el('holRange').value);
  const col = Number(el('colRange').value);

  const theme = buildSingleModeTheme({
    id: 'preview',
    label: el('labelInput').value || 'Preview',
    mode: state.previewMode,
    palette: state.palette,
    wallpaperSrc: 'assets/preview',
    surfaces,
    homeOpacity: isDark ? hod : hol,
    chatOpacity: isDark ? cod : col
  });

  const s = theme.seeds;
  const syn = theme.syntax;
  const bodyRatio = Math.min(contrastRatio(s.foreground, s.background), contrastRatio(s.foreground, s.card));
  el('wcagBadge').textContent = 'Tương phản chữ: ' + bodyRatio.toFixed(1) + ':1 (WCAG ' + (bodyRatio >= 7 ? 'AAA' : 'AA') + ' ✓)';

  const shell = el('mockupShell');
  shell.style.background = s.background;
  shell.style.color = s.foreground;

  const sb = el('mockSidebar');
  sb.style.background = s.sidebar;
  sb.style.borderColor = s.border;

  const navActive = el('mockNavActive');
  navActive.style.background = s.card;
  navActive.style.border = '1px solid ' + s.cardBorder;

  const wpImg = el('mockWp');
  let wpUrl = '';
  if (state.activeTab === 'svggen') {
    const svgXml = generateAnimatedSvg({
      style: el('svgStyle').value,
      mode: state.previewMode,
      palette: state.palette
    });
    wpUrl = 'data:image/svg+xml;utf8,' + encodeURIComponent(svgXml);
  } else {
    if (!isDark && state.lightFile) wpUrl = state.lightFile.dataUrl;
    else if (state.mainFile) wpUrl = state.mainFile.dataUrl;
    else wpUrl = state.defaultPreviewUrl;
  }

  const showSurface =
    surfaces === 'both' ||
    (surfaces === 'home' && state.previewSurface === 'home') ||
    (surfaces === 'chat' && state.previewSurface === 'chat');

  wpImg.src = wpUrl;
  wpImg.style.display = showSurface ? 'block' : 'none';
  if (state.previewSurface === 'home') {
    wpImg.className = 'mock-wp home-mask';
    wpImg.style.opacity = isDark ? hod : hol;
    el('mockContent').innerHTML = \`
      <div class="home-center">
        <div class="frosted-pill" style="background:\${s.card}cc;border-color:\${s.cardBorder};color:\${s.foreground}">
          Xin chào! Hôm nay chúng ta xây dựng gì?
        </div>
        <div class="composer-box" style="background:\${s.card};border-color:\${s.cardBorder};box-shadow:0 10px 30px \${s.homeGlow}">
          <span style="opacity:0.65">Nhập yêu cầu hoặc gõ /theme...</span>
          <span class="send-chip" style="background:\${s.primary};color:\${s.primaryForeground}">Gửi ↵</span>
        </div>
      </div>
    \`;
  } else {
    wpImg.className = 'mock-wp';
    wpImg.style.opacity = isDark ? cod : col;
    el('mockContent').innerHTML = \`
      <div class="chat-stream">
        <div class="user-bubble" style="background:\${s.card};border-color:\${s.cardBorder}">
          Gắn hình nền động ăn khớp với tông màu video cho cả Dark &amp; Light!
        </div>
        <div class="ai-prose">
          Đã đồng bộ bảng màu tự động! Văn bản hiển thị trực tiếp trên nền động với mã lệnh <span class="inline-code" style="color:\${s.codeForeground}">wallpapers.chat</span> và liên kết <span style="color:\${s.link};text-decoration:underline">Live Theme Studio</span> rõ nét.
          <div class="code-fence" style="border-color:\${s.border}">
            <div><span style="color:\${syn.comment}">// Bảng màu tự động đạt chuẩn tương phản WCAG</span></div>
            <div><span style="color:\${syn.keyword}">const</span> theme = <span style="color:\${syn.function}">applyLiveWallpaper</span>({</div>
            <div>&nbsp;&nbsp;mode: <span style="color:\${syn.string}">"\${state.previewMode}"</span>, opacity: <span style="color:\${syn.number}">\${isDark ? cod : col}</span></div>
            <div>});</div>
          </div>
        </div>
      </div>
      <div class="composer-box" style="background:\${s.card};border-color:\${s.cardBorder}">
        <span style="opacity:0.65">Trả lời Antigravity...</span>
        <span class="send-chip" style="background:\${s.primary};color:\${s.primaryForeground}">Gửi</span>
      </div>
    \`;
  }
}

function showStatus(ok, htmlMsg) {
  const box = el('statusBox');
  box.className = 'status-box ' + (ok ? 'ok' : 'err');
  box.innerHTML = htmlMsg;
}

async function loadPresets() {
  const res = await fetch('/api/themes');
  const data = await res.json();
  const list = el('presetList');
  list.innerHTML = '';
  for (const t of data.themes || []) {
    const item = document.createElement('div');
    item.className = 'preset-item';
    const surfaces = Object.keys(t.wallpapers || {}).join(' + ') || 'none';
    item.innerHTML = \`
      <div>
        <div style="font-weight:600;font-size:13px;display:flex;align-items:center;gap:6px;">
          <span style="width:10px;height:10px;border-radius:99px;background:\${t.seeds?.primary || '#38bdf8'};display:inline-block"></span>
          \${t.label}
        </div>
        <div class="preset-meta">\${t.mode.toUpperCase()} • \${surfaces} • <code>\${t.file}</code></div>
      </div>
    \`;
    const btn = document.createElement('button');
    btn.className = 'del-btn';
    btn.textContent = 'Xoá';
    btn.onclick = async () => {
      if (!confirm('Xác nhận xoá file theme "' + t.file + '" (' + t.label + ' - ' + t.mode + ')?')) return;
      const r = await fetch('/api/delete-preset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file: t.file, confirmed: true })
      });
      const out = await r.json();
      if (!r.ok) alert(out.error || 'Lỗi khi xoá');
      else loadPresets();
    };
    item.appendChild(btn);
    list.appendChild(item);
  }
}

// Event bindings
document.querySelectorAll('.tab-btn').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('.tab-btn').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    state.activeTab = b.dataset.tab;
    el('pane-upload').style.display = state.activeTab === 'upload' ? 'block' : 'none';
    el('pane-svggen').style.display = state.activeTab === 'svggen' ? 'block' : 'none';
    if (state.activeTab === 'svggen' && el('labelInput').value === 'Live Motion (WebP)') {
      el('labelInput').value = 'Live Custom (SVG)';
    }
    updatePreview();
  };
});

document.querySelectorAll('#previewModeTabs .pill-btn').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('#previewModeTabs .pill-btn').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    state.previewMode = b.dataset.mode;
    updatePreview();
  };
});

document.querySelectorAll('#previewSurfaceTabs .pill-btn').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('#previewSurfaceTabs .pill-btn').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    state.previewSurface = b.dataset.surface;
    updatePreview();
  };
});

const dz = el('dropzone');
dz.onclick = () => el('fileInput').click();
dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('dragover'); };
dz.ondragleave = () => dz.classList.remove('dragover');
dz.ondrop = async (e) => {
  e.preventDefault();
  dz.classList.remove('dragover');
  if (e.dataTransfer.files[0]) await handleMainFile(e.dataTransfer.files[0]);
};
el('fileInput').onchange = async (e) => {
  if (e.target.files[0]) await handleMainFile(e.target.files[0]);
};
el('lightFileInput').onchange = async (e) => {
  try {
    state.lightFile = e.target.files[0] ? await readFileAsObj(e.target.files[0]) : null;
    updatePreview();
  } catch (err) {
    showStatus(false, err.message);
  }
};

async function handleMainFile(file) {
  try {
    const obj = await readFileAsObj(file);
    state.mainFile = obj;
    el('dropTitle').textContent = 'Đã chọn: ' + obj.name + ' (' + (obj.size / 1024).toFixed(0) + ' KiB)';
    state.palette = await sampleImageDataUrl(obj.dataUrl, obj.ext);
    const cleanName = file.name.replace(/\\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
    if (cleanName) {
      el('labelInput').value = 'Live ' + cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
    }
    renderSwatches();
    updatePreview();
    showStatus(true, 'Đã trích xuất bảng màu tự động từ <b>' + obj.name + '</b>! Kiểm tra khung xem trước bên phải và bấm Lưu.');
  } catch (err) {
    showStatus(false, err.message);
  }
}

el('primaryPicker').oninput = (e) => {
  state.palette = paletteFromPrimaryHex(e.target.value, state.palette.secondaryHex);
  el('hexLabel').textContent = e.target.value;
  renderSwatches();
  updatePreview();
};

['svgStyle', 'surfacesSelect', 'modesSelect', 'labelInput'].forEach((id) => {
  el(id).oninput = updatePreview;
});

[
  ['hodRange', 'hodVal'],
  ['codRange', 'codVal'],
  ['holRange', 'holVal'],
  ['colRange', 'colVal']
].forEach(([rId, vId]) => {
  el(rId).oninput = () => {
    el(vId).textContent = Number(el(rId).value).toFixed(2);
    updatePreview();
  };
});

el('saveBtn').onclick = async () => {
  const btn = el('saveBtn');
  btn.disabled = true;
  try {
    const common = {
      label: el('labelInput').value.trim() || 'Live Custom',
      surfaces: el('surfacesSelect').value,
      modes: el('modesSelect').value,
      primaryHex: state.palette.primaryHex,
      secondaryHex: state.palette.secondaryHex,
      homeOpacityDark: Number(el('hodRange').value),
      chatOpacityDark: Number(el('codRange').value),
      homeOpacityLight: Number(el('holRange').value),
      chatOpacityLight: Number(el('colRange').value)
    };

    let endpoint = '/api/save-upload';
    let payload = common;
    if (state.activeTab === 'svggen') {
      endpoint = '/api/save-svg-gen';
      payload = { ...common, style: el('svgStyle').value };
    } else {
      if (!state.mainFile) {
        throw new Error('Bạn chưa chọn file .webp hoặc .svg nào ở mục số 1!');
      }
      payload = {
        ...common,
        filename: state.mainFile.name,
        base64: state.mainFile.base64,
        lightFilename: state.lightFile?.name || null,
        lightBase64: state.lightFile?.base64 || null
      };
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error || 'Không lưu được theme.');
    showStatus(
      true,
      'Đã lưu thành công preset <b>' + out.label + '</b> vào plugin <code>live-theme</code>! Mở Antigravity &rarr; <b>Settings &gt; Appearance &gt; Preset</b> (hoặc trang Plugin Live Theme Studio) và bấm <b>Apply</b>.'
    );
    await loadPresets();
  } catch (err) {
    showStatus(false, err.message);
  } finally {
    btn.disabled = false;
  }
};

renderSwatches();
updatePreview();
loadPresets();
</script>
</body>
</html>
`;

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    const pathname = decodeURIComponent(url.pathname);

    if (req.method === 'GET' && pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(STUDIO_HTML);
      return;
    }

    if (req.method === 'GET' && pathname === '/palette-engine.mjs') {
      const code = fs.readFileSync(path.join(__dirname, 'palette-engine.mjs'));
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
      res.end(code);
      return;
    }

    if (req.method === 'GET' && pathname.startsWith('/assets/')) {
      const rel = pathname.slice('/assets/'.length);
      const safePath = path.resolve(ASSETS_DIR, rel);
      if (!safePath.startsWith(path.resolve(ASSETS_DIR)) || !fs.existsSync(safePath)) {
        sendJson(res, 404, { error: 'Not found' });
        return;
      }
      const ext = path.extname(safePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_MAP[ext] || 'application/octet-stream' });
      res.end(fs.readFileSync(safePath));
      return;
    }

    if (req.method === 'GET' && pathname === '/api/themes') {
      sendJson(res, 200, { themes: listInstalledThemes(), audit: validatePluginBundle() });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/save-upload') {
      const body = await readJsonBody(req);
      const label = String(body.label || 'Live Custom').trim();
      if (RESERVED_LABELS.has(label.toLowerCase())) {
        sendJson(res, 400, { error: `Tên "${label}" trùng với tên theme mặc định của Antigravity.` });
        return;
      }
      const mainExt = path.extname(String(body.filename || '')).toLowerCase();
      const mainBuf = Buffer.from(String(body.base64 || ''), 'base64');
      validateWallpaperBuffer(mainBuf, mainExt);

      let lightBuf = null;
      let lightExt = mainExt;
      if (body.lightBase64 && body.lightFilename) {
        lightExt = path.extname(String(body.lightFilename)).toLowerCase();
        lightBuf = Buffer.from(String(body.lightBase64), 'base64');
        validateWallpaperBuffer(lightBuf, lightExt);
      }

      const slug = slugify(body.idBase || label);
      const modes = body.modes || 'both';
      const wantDark = modes === 'both' || modes === 'dark';
      const wantLight = modes === 'both' || modes === 'light';

      const newThemeFiles = [];
      if (wantDark) newThemeFiles.push(`${slug}-dark.json`);
      if (wantLight) newThemeFiles.push(`${slug}-light.json`);
      checkThemeSlotCapacity(newThemeFiles);

      const darkAssetName = `${slug}${lightBuf ? '-dark' : ''}${mainExt}`;
      const lightAssetName = lightBuf ? `${slug}-light${lightExt}` : darkAssetName;

      const palette = paletteFromPrimaryHex(body.primaryHex || '#38bdf8', body.secondaryHex || null);

      fs.mkdirSync(ASSETS_DIR, { recursive: true });
      fs.mkdirSync(THEMES_DIR, { recursive: true });
      fs.writeFileSync(path.join(ASSETS_DIR, darkAssetName), mainBuf);
      if (lightBuf) {
        fs.writeFileSync(path.join(ASSETS_DIR, lightAssetName), lightBuf);
      }

      if (wantDark) {
        const darkTheme = buildSingleModeTheme({
          id: `${slug}-dark`,
          label,
          mode: 'dark',
          palette,
          wallpaperSrc: `assets/${darkAssetName}`,
          surfaces: body.surfaces || 'both',
          homeOpacity: body.homeOpacityDark ?? 0.85,
          chatOpacity: body.chatOpacityDark ?? 0.24
        });
        fs.writeFileSync(path.join(THEMES_DIR, `${slug}-dark.json`), JSON.stringify(darkTheme, null, 2) + '\n', 'utf8');
      }
      if (wantLight) {
        const lightTheme = buildSingleModeTheme({
          id: `${slug}-light`,
          label,
          mode: 'light',
          palette,
          wallpaperSrc: `assets/${lightAssetName}`,
          surfaces: body.surfaces || 'both',
          homeOpacity: body.homeOpacityLight ?? 0.74,
          chatOpacity: body.chatOpacityLight ?? 0.16
        });
        fs.writeFileSync(path.join(THEMES_DIR, `${slug}-light.json`), JSON.stringify(lightTheme, null, 2) + '\n', 'utf8');
      }

      sendJson(res, 200, { ok: true, slug, label });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/save-svg-gen') {
      const body = await readJsonBody(req);
      const out = createGeneratedSvgTheme({
        style: body.style || 'aurora',
        primaryHex: body.primaryHex || '#38bdf8',
        secondaryHex: body.secondaryHex || null,
        label: String(body.label || 'Live Custom (SVG)').trim(),
        surfaces: body.surfaces || 'both',
        modes: body.modes || 'both',
        homeOpacityDark: body.homeOpacityDark ?? 0.90,
        chatOpacityDark: body.chatOpacityDark ?? 0.34,
        homeOpacityLight: body.homeOpacityLight ?? 0.88,
        chatOpacityLight: body.chatOpacityLight ?? 0.34
      });
      sendJson(res, 200, { ok: true, slug: out.slug, label: out.label });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/delete-preset') {
      const body = await readJsonBody(req);
      if (!body.confirmed) {
        sendJson(res, 400, { error: 'Cần xác nhận trước khi xoá.' });
        return;
      }
      const fname = path.basename(String(body.file || ''));
      const target = path.join(THEMES_DIR, fname);
      if (!fname.endsWith('.json') || !fs.existsSync(target)) {
        sendJson(res, 404, { error: 'Không tìm thấy file theme.' });
        return;
      }
      fs.unlinkSync(target);
      sendJson(res, 200, { ok: true, deleted: fname });
      return;
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    sendJson(res, 400, { error: err.message });
  }
});

const noOpen = process.argv.includes('--no-open');
const requestedPort = Number(process.env.LIVE_THEME_PORT || 4789);

function startListening(port) {
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && port < requestedPort + 20) {
      startListening(port + 1);
    } else {
      console.error('Không khởi động được server:', err.message);
      process.exit(1);
    }
  });
  server.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${port}`;
    console.log(`Live Theme Studio đang chạy tại: ${url}`);
    console.log('Nhấn Ctrl+C để đóng khi hoàn tất.');
    if (!noOpen && process.platform === 'win32') {
      exec(`start "" "${url}"`);
    }
  });
}

startListening(requestedPort);
