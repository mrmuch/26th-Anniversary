/**
 * Congratulatory Picture Frames & Downloadable PNG Poster Generator
 * Generates both DOM HTML gala posters and crisp 1080×1350 social-ready PNG downloads.
 */

import { escapeHtml, getInitials } from './api.js';

export const FRAME_THEMES = {
  'royal-blue': {
    id: 'royal-blue',
    label: 'Crimson Gala & Gold (Signature)',
    bgTop: '#7B090E',
    bgMid: '#A5141A',
    bgBottom: '#550508',
    bgGlow: 'rgba(255, 204, 102, 0.34)',
    ring1: '#F5D276',
    ring2: '#C89226',
    accentLine: '#E8BE5A',
    medallionBg: '#8B0C12',
    ribbonLight: '#FBE59E',
    ribbonMid: '#E3B951',
    ribbonDark: '#B8831F',
    ribbonBack: '#8E6212',
    ribbonText: 'CONGRATULATIONS!',
    badgeInk: '#3A1806',
    subText: '#FCEEC4',
    pillBg: 'rgba(58, 4, 8, 0.56)',
    pillBorder: '#E5BD58',
    pillInk: '#FFF5D6'
  },
  'classic-blue': {
    id: 'classic-blue',
    label: 'Subisu Royal Blue & Gold',
    bgTop: '#002147',
    bgMid: '#0C4DA2',
    bgBottom: '#00152D',
    bgGlow: 'rgba(159, 205, 255, 0.3)',
    ring1: '#F5D276',
    ring2: '#C89226',
    accentLine: '#E8BE5A',
    medallionBg: '#002752',
    ribbonLight: '#FBE59E',
    ribbonMid: '#E3B951',
    ribbonDark: '#B8831F',
    ribbonBack: '#8E6212',
    ribbonText: 'CONGRATULATIONS!',
    badgeInk: '#001A36',
    subText: '#DCEBFF',
    pillBg: 'rgba(0, 22, 48, 0.58)',
    pillBorder: '#E5BD58',
    pillInk: '#FFF5D6'
  },
  'silver-jubilee': {
    id: 'silver-jubilee',
    label: 'Silver Jubilee Crest',
    bgTop: '#0A2540',
    bgMid: '#174E8A',
    bgBottom: '#041428',
    bgGlow: 'rgba(205, 227, 255, 0.32)',
    ring1: '#F0F6FF',
    ring2: '#9FCDFF',
    accentLine: '#D0E4FF',
    medallionBg: '#0C3566',
    ribbonLight: '#FFFFFF',
    ribbonMid: '#D4E6FF',
    ribbonDark: '#8CB8EE',
    ribbonBack: '#5D8CC4',
    ribbonText: 'SILVER JUBILEE HONOREE',
    badgeInk: '#001B3B',
    subText: '#E2EEFF',
    pillBg: 'rgba(4, 20, 40, 0.55)',
    pillBorder: '#BDD9FF',
    pillInk: '#FFFFFF'
  },
  'trophy-gold': {
    id: 'trophy-gold',
    label: 'Grand Trophy Spotlight',
    bgTop: '#1A1103',
    bgMid: '#4A3208',
    bgBottom: '#140B02',
    bgGlow: 'rgba(255, 214, 112, 0.36)',
    ring1: '#FFE799',
    ring2: '#D49A2A',
    accentLine: '#F5CE6B',
    medallionBg: '#3D2605',
    ribbonLight: '#FFF0B8',
    ribbonMid: '#E9BE52',
    ribbonDark: '#B57F16',
    ribbonBack: '#83580B',
    ribbonText: '★ CHAMPION OF 2026 ★',
    badgeInk: '#2B1702',
    subText: '#FFEFC2',
    pillBg: 'rgba(24, 14, 2, 0.62)',
    pillBorder: '#F5CE6B',
    pillInk: '#FFF5D6'
  }
};

function buildLaurelWingSvg(side, uid) {
  const isLeft = side === 'left';
  const gx = isLeft ? '0%' : '100%';
  const gx2 = isLeft ? '100%' : '0%';
  const gId = `lg-${uid}-${side}`;
  return `<svg class="frame-laurel-wing wing-${side}" viewBox="0 0 84 170" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="${gId}" x1="${gx}" y1="0%" x2="${gx2}" y2="100%">
        <stop offset="0%" stop-color="#FFF2BC"/>
        <stop offset="48%" stop-color="#E5BA4E"/>
        <stop offset="100%" stop-color="#B07D1C"/>
      </linearGradient>
    </defs>
    <g ${isLeft ? '' : 'transform="translate(84 0) scale(-1 1)"'}>
      <path d="M68 156 C30 132, 16 86, 40 22" stroke="url(#${gId})" stroke-width="2.6" stroke-linecap="round"/>
      <!-- Outer & inner lush laurel leaf pairs -->
      <ellipse cx="48" cy="146" rx="11" ry="4.8" transform="rotate(-24 48 146)" fill="url(#${gId})"/>
      <ellipse cx="62" cy="140" rx="10" ry="4.4" transform="rotate(-68 62 140)" fill="url(#${gId})"/>
      <ellipse cx="32" cy="126" rx="12" ry="5" transform="rotate(-14 32 126)" fill="url(#${gId})"/>
      <ellipse cx="50" cy="120" rx="11" ry="4.6" transform="rotate(-58 50 120)" fill="url(#${gId})"/>
      <ellipse cx="22" cy="102" rx="12.5" ry="5.1" transform="rotate(-4 22 102)" fill="url(#${gId})"/>
      <ellipse cx="42" cy="96" rx="11.2" ry="4.7" transform="rotate(-48 42 96)" fill="url(#${gId})"/>
      <ellipse cx="18" cy="77" rx="12" ry="4.9" transform="rotate(8 18 77)" fill="url(#${gId})"/>
      <ellipse cx="38" cy="73" rx="11" ry="4.5" transform="rotate(-36 38 73)" fill="url(#${gId})"/>
      <ellipse cx="22" cy="52" rx="11" ry="4.5" transform="rotate(22 22 52)" fill="url(#${gId})"/>
      <ellipse cx="40" cy="51" rx="10" ry="4.2" transform="rotate(-22 40 51)" fill="url(#${gId})"/>
      <ellipse cx="30" cy="30" rx="9.5" ry="4" transform="rotate(38 30 30)" fill="url(#${gId})"/>
      <ellipse cx="45" cy="32" rx="8.8" ry="3.8" transform="rotate(-8 45 32)" fill="url(#${gId})"/>
      <ellipse cx="43" cy="13" rx="9.5" ry="3.8" transform="rotate(64 43 13)" fill="url(#${gId})"/>
    </g>
  </svg>`;
}

function buildMiniSprigSvg(side) {
  return `<svg class="frame-mini-sprig sprig-${side}" viewBox="0 0 28 52" fill="none" aria-hidden="true">
    <g ${side === 'left' ? '' : 'transform="translate(28 0) scale(-1 1)"'}>
      <path d="M22 47 C9 38, 6 22, 16 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      <ellipse cx="11" cy="39" rx="5.5" ry="2.2" transform="rotate(-20 11 39)" fill="currentColor"/>
      <ellipse cx="19" cy="35" rx="4.8" ry="2" transform="rotate(-62 19 35)" fill="currentColor"/>
      <ellipse cx="7" cy="27" rx="5.5" ry="2.2" transform="rotate(0 7 27)" fill="currentColor"/>
      <ellipse cx="16" cy="24" rx="4.8" ry="2" transform="rotate(-42 16 24)" fill="currentColor"/>
      <ellipse cx="9" cy="15" rx="5" ry="2" transform="rotate(20 9 15)" fill="currentColor"/>
      <ellipse cx="17" cy="13" rx="4.2" ry="1.8" transform="rotate(-24 17 13)" fill="currentColor"/>
      <ellipse cx="17" cy="5" rx="4.2" ry="1.7" transform="rotate(62 17 5)" fill="currentColor"/>
    </g>
  </svg>`;
}

function buildOrnateBorderSvg(uid) {
  const gId = `bdr-${uid}`;
  const rId = `rib-${uid}`;
  return `<svg class="frame-ornate-border" viewBox="0 0 400 500" preserveAspectRatio="none" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="${gId}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#FCE59B"/>
        <stop offset="42%" stop-color="#D4A135"/>
        <stop offset="72%" stop-color="#F7DC88"/>
        <stop offset="100%" stop-color="#A8761A"/>
      </linearGradient>
      <linearGradient id="${rId}" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#9A6815" stop-opacity="0.95"/>
        <stop offset="45%" stop-color="#F7DE8F"/>
        <stop offset="100%" stop-color="#C89328" stop-opacity="0.92"/>
      </linearGradient>
    </defs>
    <!-- Outer fine hairline frame -->
    <rect x="8" y="8" width="384" height="484" rx="14" stroke="url(#${gId})" stroke-width="1.35" stroke-opacity="0.78"/>
    <!-- Inner scalloped corner gala frame -->
    <path d="M 52 19 L 348 19 C 348 39, 361 52, 381 52 L 381 448 C 361 448, 348 461, 348 481 L 52 481 C 52 461, 39 448, 19 448 L 19 52 C 39 52, 52 39, 52 19 Z"
          stroke="url(#${gId})" stroke-width="2.1"/>
    <path d="M 57 25 L 343 25 C 345 43, 357 55, 375 57 L 375 443 C 357 445, 345 457, 343 475 L 57 475 C 55 457, 43 445, 25 443 L 25 57 C 43 55, 55 43, 57 25 Z"
          stroke="url(#${gId})" stroke-width="0.9" stroke-opacity="0.58"/>
    <!-- Graceful sweeping gold ribbon flourishes in all 4 corners -->
    <path d="M 0 64 Q 20 56, 32 32 Q 44 10, 68 0 L 42 0 Q 26 24, 0 38 Z" fill="url(#${rId})" opacity="0.88"/>
    <path d="M 400 64 Q 380 56, 368 32 Q 356 10, 332 0 L 358 0 Q 374 24, 400 38 Z" fill="url(#${rId})" opacity="0.88"/>
    <path d="M 0 436 Q 20 444, 32 468 Q 44 490, 68 500 L 42 500 Q 26 476, 0 462 Z" fill="url(#${rId})" opacity="0.9"/>
    <path d="M 400 436 Q 380 444, 368 468 Q 356 490, 332 500 L 358 500 Q 374 476, 400 462 Z" fill="url(#${rId})" opacity="0.9"/>
  </svg>`;
}

let frameSeq = 0;

/**
 * Renders the ornate HTML gala portrait frame for winners & service awardees
 */
export function renderCongratsFrameHtml({
  name,
  department,
  category,
  subtitle,
  photoUrl,
  frameStyle = 'royal-blue',
  ribbonText,
  compact = false
}) {
  const uid = `f${++frameSeq}`;
  const theme = FRAME_THEMES[frameStyle] || FRAME_THEMES['royal-blue'];
  const initials = getInitials(name);
  const hasPhoto = Boolean(photoUrl);
  const imgHtml = hasPhoto
    ? `<img src="${escapeHtml(photoUrl)}" alt="${escapeHtml(name)}" loading="lazy">`
    : `<span class="frame-initials" aria-hidden="true">${escapeHtml(initials)}</span>`;

  const displayRibbon = ribbonText || theme.ribbonText;

  return `
    <div class="congrats-frame frame-${escapeHtml(theme.id)} ${compact ? 'is-compact' : ''}">
      <div class="frame-starburst" aria-hidden="true"></div>
      <div class="frame-spotlight" aria-hidden="true"></div>
      <div class="frame-sparkles" aria-hidden="true">
        <span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span>
      </div>
      ${buildOrnateBorderSvg(uid)}

      <div class="frame-top-crest">
        <span class="frame-brand">SUBISU</span>
        <span class="frame-year-pill">26th Anniversary</span>
      </div>

      <div class="frame-hero-stage">
        ${buildLaurelWingSvg('left', uid)}
        <div class="frame-avatar-ring">
          <span class="frame-crown" aria-hidden="true">★</span>
          <div class="frame-avatar-inner ${hasPhoto ? 'has-photo' : ''}">
            ${imgHtml}
          </div>
        </div>
        ${buildLaurelWingSvg('right', uid)}
      </div>

      <div class="frame-ribbon-wrap">
        <span class="frame-ribbon-tail tail-left" aria-hidden="true"></span>
        <span class="frame-ribbon-tail tail-right" aria-hidden="true"></span>
        <div class="frame-ribbon">
          <span>${escapeHtml(displayRibbon)}</span>
        </div>
      </div>

      <div class="frame-caption">
        <strong class="frame-person-name">${escapeHtml(name)}</strong>
        ${department ? `<span class="frame-dept">${escapeHtml(department)}</span>` : ''}
        ${category ? `
          <div class="frame-cat-row">
            ${buildMiniSprigSvg('left')}
            <span class="frame-category">${escapeHtml(category)}</span>
            ${buildMiniSprigSvg('right')}
          </div>
        ` : ''}
        ${subtitle ? `<span class="frame-sub-pill">${escapeHtml(subtitle)}</span>` : ''}
      </div>
    </div>
  `;
}

function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) { resolve(null); return; }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 2) {
  const words = String(text || '').split(/\s+/);
  let line = '';
  const lines = [];
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines - 1) break;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  lines.forEach((ln, idx) => ctx.fillText(ln, x, y + idx * lineHeight));
  return lines.length;
}

function drawCanvasLaurel(ctx, cx, cy, radius, side, colorTop, colorBot, leafScale = 1) {
  const dir = side === 'left' ? -1 : 1;
  ctx.save();
  ctx.translate(cx, cy);
  const arcR = radius + 68 * leafScale;
  const grad = ctx.createLinearGradient(dir * (arcR + 30 * leafScale), -arcR, dir * arcR, arcR);
  grad.addColorStop(0, colorTop);
  grad.addColorStop(1, colorBot);
  ctx.fillStyle = grad;
  ctx.strokeStyle = grad;
  ctx.lineWidth = Math.max(2.5, 4.8 * leafScale);
  ctx.lineCap = 'round';

  const startA = side === 'left' ? Math.PI * 0.72 : Math.PI * 0.28;
  const endA = side === 'left' ? Math.PI * 1.18 : -Math.PI * 0.18;
  ctx.beginPath();
  ctx.arc(0, 0, arcR, startA, endA, side === 'right');
  ctx.stroke();

  const steps = 6;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const ang = startA + (endA - startA) * t;
    const lx = Math.cos(ang) * arcR;
    const ly = Math.sin(ang) * arcR;
    const nx = Math.cos(ang);
    const ny = Math.sin(ang);
    const tangent = Math.atan2(ny, nx) + (side === 'left' ? Math.PI / 2 : -Math.PI / 2);
    const taper = 0.85 + Math.sin(t * Math.PI) * 0.25;
    const rx = 25 * leafScale * taper;
    const ry = 9.5 * leafScale * taper;
    const out = 18 * leafScale;

    for (const sign of [-1, 1]) {
      ctx.save();
      ctx.translate(lx + nx * sign * out, ly + ny * sign * out);
      ctx.rotate(tangent + sign * (side === 'left' ? 0.55 : -0.55));
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();
}

function drawCanvasStar(ctx, cx, cy, outerR, innerR, fill) {
  ctx.save();
  ctx.fillStyle = fill;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Generates and downloads a sharp 1080×1350 PNG gala congratulatory poster
 */
export async function downloadCongratsPoster({
  name,
  department,
  category,
  subtitle,
  empCode,
  photoUrl,
  frameStyle = 'royal-blue',
  ribbonText
}) {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const theme = FRAME_THEMES[frameStyle] || FRAME_THEMES['royal-blue'];
  const cx = W / 2;
  const cy = 505;
  const r = 212;

  // Deep velvet radial background
  const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, 860);
  bg.addColorStop(0, theme.bgMid);
  bg.addColorStop(0.58, theme.bgTop);
  bg.addColorStop(1, theme.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Diagonal golden starburst rays behind portrait
  ctx.save();
  ctx.translate(cx, cy);
  const rayCount = 24;
  for (let i = 0; i < rayCount; i++) {
    const a = (i / rayCount) * Math.PI * 2;
    const widthA = i % 2 === 0 ? 0.045 : 0.02;
    const rayGrad = ctx.createRadialGradient(0, 0, r * 0.65, 0, 0, 560);
    rayGrad.addColorStop(0, theme.bgGlow);
    rayGrad.addColorStop(1, 'rgba(255, 220, 120, 0)');
    ctx.fillStyle = rayGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 560, a - widthA, a + widthA);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Soft floating gold bokeh sparks
  for (let i = 0; i < 34; i++) {
    ctx.fillStyle = i % 3 === 0 ? '#FFFFFF' : theme.ring1;
    ctx.globalAlpha = 0.16 + ((i * 19) % 35) / 100;
    const px = ((i * 197 + 45) % (W - 120)) + 60;
    const py = ((i * 251 + 70) % (H - 160)) + 80;
    ctx.beginPath();
    ctx.arc(px, py, 2.5 + (i % 4), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Outer fine gold border
  const goldGrad = ctx.createLinearGradient(0, 0, W, H);
  goldGrad.addColorStop(0, theme.ribbonLight);
  goldGrad.addColorStop(0.5, theme.ring2);
  goldGrad.addColorStop(1, theme.ribbonLight);

  ctx.strokeStyle = goldGrad;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(24, 24, W - 48, H - 48, 36);
  ctx.stroke();

  // Inner scalloped corner frame
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(140, 52);
  ctx.lineTo(W - 140, 52);
  ctx.bezierCurveTo(W - 140, 108, W - 108, 140, W - 52, 140);
  ctx.lineTo(W - 52, H - 140);
  ctx.bezierCurveTo(W - 108, H - 140, W - 140, H - 108, W - 140, H - 52);
  ctx.lineTo(140, H - 52);
  ctx.bezierCurveTo(140, H - 108, 108, H - 140, 52, H - 140);
  ctx.lineTo(52, 140);
  ctx.bezierCurveTo(108, 140, 140, 108, 140, 52);
  ctx.closePath();
  ctx.stroke();

  // Corner sweeping ribbon accents
  ctx.fillStyle = goldGrad;
  ctx.globalAlpha = 0.88;
  const cornerPaths = [
    () => { ctx.moveTo(0, 175); ctx.quadraticCurveTo(56, 152, 88, 86); ctx.quadraticCurveTo(120, 26, 185, 0); ctx.lineTo(118, 0); ctx.quadraticCurveTo(72, 62, 0, 102); },
    () => { ctx.moveTo(W, 175); ctx.quadraticCurveTo(W - 56, 152, W - 88, 86); ctx.quadraticCurveTo(W - 120, 26, W - 185, 0); ctx.lineTo(W - 118, 0); ctx.quadraticCurveTo(W - 72, 62, W, 102); },
    () => { ctx.moveTo(0, H - 175); ctx.quadraticCurveTo(56, H - 152, 88, H - 86); ctx.quadraticCurveTo(120, H - 26, 185, H); ctx.lineTo(118, H); ctx.quadraticCurveTo(72, H - 62, 0, H - 102); },
    () => { ctx.moveTo(W, H - 175); ctx.quadraticCurveTo(W - 56, H - 152, W - 88, H - 86); ctx.quadraticCurveTo(W - 120, H - 26, W - 185, H); ctx.lineTo(W - 118, H); ctx.quadraticCurveTo(W - 72, H - 62, W, H - 102); }
  ];
  for (const drawCorner of cornerPaths) {
    ctx.beginPath();
    drawCorner();
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Top Brand Lockup: SUBISU [26th Anniversary]
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 54px "Segoe UI", system-ui, sans-serif';
  const brandW = ctx.measureText('SUBISU').width;
  ctx.font = '600 32px "Segoe UI", system-ui, sans-serif';
  const pillText = '26th Anniversary';
  const pillW = ctx.measureText(pillText).width + 54;
  const totalLockupW = brandW + 26 + pillW;
  const startX = cx - totalLockupW / 2;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 54px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('SUBISU', startX, 152);

  const pillX = startX + brandW + 26;
  const pillY = 118;
  ctx.fillStyle = theme.pillBg;
  ctx.strokeStyle = theme.pillBorder;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, 66, 33);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = theme.pillInk;
  ctx.font = '600 32px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(pillText, pillX + pillW / 2, pillY + 34);
  ctx.textBaseline = 'alphabetic';

  // Twin golden laurel branches behind portrait
  drawCanvasLaurel(ctx, cx, cy + 10, r + 14, 'left', theme.ribbonLight, theme.ring2, 1);
  drawCanvasLaurel(ctx, cx, cy + 10, r + 14, 'right', theme.ribbonLight, theme.ring2, 1);

  // Outer glow ring & thick brushed gold portrait frame
  ctx.strokeStyle = theme.bgGlow;
  ctx.lineWidth = 26;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 14, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = goldGrad;
  ctx.lineWidth = 24;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 10, 0, Math.PI * 2);
  ctx.stroke();

  // Clip portrait circle
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  const img = await loadImage(photoUrl);
  if (img) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    const scale = Math.max((r * 2) / img.width, (r * 2) / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    const dx = cx - dw / 2;
    const dy = cy - r - (dh - r * 2) * 0.18;
    ctx.drawImage(img, dx, dy, dw, dh);
  } else {
    const avBg = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    avBg.addColorStop(0, theme.bgMid);
    avBg.addColorStop(1, theme.bgBottom);
    ctx.fillStyle = avBg;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 132px "Segoe UI", system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(getInitials(name), cx, cy + 6);
    ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();

  // Top center star medallion
  const medY = cy - r - 8;
  ctx.fillStyle = theme.medallionBg;
  ctx.strokeStyle = goldGrad;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(cx, medY, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  drawCanvasStar(ctx, cx, medY + 1, 24, 10, theme.ribbonLight);

  // Folded Swallowtail Gold Ribbon Banner
  const ribbon = ribbonText || theme.ribbonText;
  const ribW = 680;
  const ribH = 88;
  const ribY = cy + r - 30;

  // Swallowtail back flaps
  ctx.fillStyle = theme.ribbonBack;
  // Left flap
  ctx.beginPath();
  ctx.moveTo(cx - ribW / 2 + 24, ribY + 20);
  ctx.lineTo(cx - ribW / 2 - 86, ribY + 26);
  ctx.lineTo(cx - ribW / 2 - 50, ribY + ribH / 2 + 18);
  ctx.lineTo(cx - ribW / 2 - 88, ribY + ribH + 22);
  ctx.lineTo(cx - ribW / 2 + 24, ribY + ribH + 8);
  ctx.closePath();
  ctx.fill();
  // Right flap
  ctx.beginPath();
  ctx.moveTo(cx + ribW / 2 - 24, ribY + 20);
  ctx.lineTo(cx + ribW / 2 + 86, ribY + 26);
  ctx.lineTo(cx + ribW / 2 + 50, ribY + ribH / 2 + 18);
  ctx.lineTo(cx + ribW / 2 + 88, ribY + ribH + 22);
  ctx.lineTo(cx + ribW / 2 - 24, ribY + ribH + 8);
  ctx.closePath();
  ctx.fill();

  // Main front ribbon
  const ribGrad = ctx.createLinearGradient(cx - ribW / 2, ribY, cx + ribW / 2, ribY + ribH);
  ribGrad.addColorStop(0, theme.ribbonDark);
  ribGrad.addColorStop(0.24, theme.ribbonLight);
  ribGrad.addColorStop(0.5, theme.ribbonMid);
  ribGrad.addColorStop(0.76, theme.ribbonLight);
  ribGrad.addColorStop(1, theme.ribbonDark);
  ctx.fillStyle = ribGrad;
  ctx.beginPath();
  ctx.roundRect(cx - ribW / 2, ribY, ribW, ribH, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 248, 214, 0.72)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.badgeInk;
  ctx.font = '800 42px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(ribbon, cx, ribY + ribH / 2 + 2);
  ctx.textBaseline = 'alphabetic';

  // Person Name (bold serif white)
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  ctx.font = '800 76px Georgia, serif';
  wrapText(ctx, name, cx, 916, 860, 82, 2);
  ctx.shadowColor = 'transparent';

  // Department & Emp Code
  ctx.fillStyle = theme.subText;
  ctx.font = '600 38px "Segoe UI", system-ui, sans-serif';
  const metaLine = [department, empCode ? `ID: ${empCode}` : ''].filter(Boolean).join('  •  ');
  wrapText(ctx, metaLine, cx, 984, 860, 44, 2);

  // Award Category title flanked by delicate mini gold sprigs
  ctx.fillStyle = theme.ribbonLight;
  ctx.font = '700 38px "Segoe UI", system-ui, sans-serif';
  wrapText(ctx, category || 'Award of Excellence 2026', cx, 1068, 640, 48, 2);

  // Side mini laurel sprigs beside category
  drawCanvasLaurel(ctx, cx - 340, 1076, 4, 'left', theme.ribbonLight, theme.ring2, 0.36);
  drawCanvasLaurel(ctx, cx + 340, 1076, 4, 'right', theme.ribbonLight, theme.ring2, 0.36);

  // Bottom capsule prize pill (e.g., NPR 15,000)
  if (subtitle) {
    ctx.font = '700 38px "Segoe UI", system-ui, sans-serif';
    const subW = Math.min(720, ctx.measureText(subtitle).width + 92);
    const subH = 74;
    const subY = 1170;
    ctx.fillStyle = theme.pillBg;
    ctx.strokeStyle = theme.pillBorder;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.roundRect(cx - subW / 2, subY, subW, subH, 37);
    ctx.fill();
    ctx.stroke();

    ctx.textBaseline = 'middle';
    ctx.fillStyle = theme.pillInk;
    ctx.fillText(subtitle, cx, subY + subH / 2 + 2);
    ctx.textBaseline = 'alphabetic';
  }

  const link = document.createElement('a');
  const safeName = String(name || 'awardee').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  link.download = `subisu-26-${safeName}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
