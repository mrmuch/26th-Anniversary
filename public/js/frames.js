/**
 * Congratulatory Picture Frames & Downloadable PNG Poster Generator
 * Generates both DOM HTML frames and crisp 1080×1350 social-ready PNG downloads!
 */

import { escapeHtml, getInitials } from './api.js';

export const FRAME_THEMES = {
  'royal-blue': {
    id: 'royal-blue',
    label: 'Royal Blue & Gold',
    bgTop: '#002752',
    bgBottom: '#0C4DA2',
    ring1: '#F3C969',
    ring2: '#9FCDFF',
    ribbonText: 'CONGRATULATIONS!',
    badgeBg: '#D4AF37',
    badgeInk: '#001630'
  },
  'silver-jubilee': {
    id: 'silver-jubilee',
    label: 'Silver Jubilee Crest',
    bgTop: '#001B3B',
    bgBottom: '#164F96',
    ring1: '#E5EEF9',
    ring2: '#9FCDFF',
    ribbonText: 'SILVER JUBILEE HONOREE',
    badgeBg: '#9FCDFF',
    badgeInk: '#002752'
  },
  'trophy-gold': {
    id: 'trophy-gold',
    label: 'Grand Trophy Spotlight',
    bgTop: '#001630',
    bgBottom: '#093B7A',
    ring1: '#FFE08A',
    ring2: '#D4AF37',
    ribbonText: '★ CHAMPION OF 2026 ★',
    badgeBg: '#F3C969',
    badgeInk: '#001630'
  }
};

/**
 * Renders the ornate HTML portrait frame for winners & service awardees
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
  const theme = FRAME_THEMES[frameStyle] || FRAME_THEMES['royal-blue'];
  const initials = getInitials(name);
  const imgHtml = photoUrl
    ? `<img src="${escapeHtml(photoUrl)}" alt="${escapeHtml(name)}" loading="lazy">`
    : `<span class="frame-initials" aria-hidden="true">${escapeHtml(initials)}</span>`;

  const laurelLeft = `<svg class="frame-laurel-wing wing-left" viewBox="0 0 60 120" fill="none" aria-hidden="true">
    <path d="M52 110 C22 92, 12 58, 38 14" stroke="url(#lGold)" stroke-width="2.4" stroke-linecap="round"/>
    <ellipse cx="26" cy="94" rx="9" ry="4.5" transform="rotate(-38 26 94)" fill="currentColor"/>
    <ellipse cx="18" cy="76" rx="9.5" ry="4.5" transform="rotate(-18 18 76)" fill="currentColor"/>
    <ellipse cx="16" cy="56" rx="9.5" ry="4.5" transform="rotate(6 16 56)" fill="currentColor"/>
    <ellipse cx="22" cy="36" rx="9" ry="4.2" transform="rotate(28 22 36)" fill="currentColor"/>
    <ellipse cx="33" cy="18" rx="8" ry="3.8" transform="rotate(48 33 18)" fill="currentColor"/>
    <defs><linearGradient id="lGold" x1="0" y1="0" x2="60" y2="120" gradientUnits="userSpaceOnUse"><stop stop-color="#FFF2C2"/><stop offset="1" stop-color="#D4AF37"/></linearGradient></defs>
  </svg>`;

  const laurelRight = `<svg class="frame-laurel-wing wing-right" viewBox="0 0 60 120" fill="none" aria-hidden="true">
    <path d="M8 110 C38 92, 48 58, 22 14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
    <ellipse cx="34" cy="94" rx="9" ry="4.5" transform="rotate(38 34 94)" fill="currentColor"/>
    <ellipse cx="42" cy="76" rx="9.5" ry="4.5" transform="rotate(18 42 76)" fill="currentColor"/>
    <ellipse cx="44" cy="56" rx="9.5" ry="4.5" transform="rotate(-6 44 56)" fill="currentColor"/>
    <ellipse cx="38" cy="36" rx="9" ry="4.2" transform="rotate(-28 38 36)" fill="currentColor"/>
    <ellipse cx="27" cy="18" rx="8" ry="3.8" transform="rotate(-48 27 18)" fill="currentColor"/>
  </svg>`;

  return `
    <div class="congrats-frame frame-${escapeHtml(theme.id)} ${compact ? 'is-compact' : ''}">
      <div class="frame-spotlight" aria-hidden="true"></div>
      <div class="frame-sparkles" aria-hidden="true">
        <span></span><span></span><span></span><span></span><span></span><span></span>
      </div>
      <div class="frame-corner frame-tl" aria-hidden="true"></div>
      <div class="frame-corner frame-tr" aria-hidden="true"></div>
      <div class="frame-corner frame-bl" aria-hidden="true"></div>
      <div class="frame-corner frame-br" aria-hidden="true"></div>

      <div class="frame-top-crest">
        <span class="frame-line" aria-hidden="true"></span>
        <span class="frame-brand">SUBISU</span>
        <span class="frame-year-pill">26th Anniversary</span>
        <span class="frame-line" aria-hidden="true"></span>
      </div>

      <div class="frame-hero-stage">
        ${laurelLeft}
        <div class="frame-avatar-ring">
          <span class="frame-crown" aria-hidden="true">★</span>
          <div class="frame-avatar-inner">
            ${imgHtml}
          </div>
        </div>
        ${laurelRight}
      </div>

      <div class="frame-ribbon">
        <span>${escapeHtml(ribbonText || theme.ribbonText)}</span>
      </div>

      <div class="frame-caption">
        <strong class="frame-person-name">${escapeHtml(name)}</strong>
        ${department ? `<span class="frame-dept">${escapeHtml(department)}</span>` : ''}
        ${category ? `<span class="frame-category">${escapeHtml(category)}</span>` : ''}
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

/**
 * Generates and downloads a sharp 1080×1350 PNG congratulatory frame poster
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

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, theme.bgTop);
  bg.addColorStop(0.55, theme.bgBottom);
  bg.addColorStop(1, '#00152D');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle radial glow behind portrait
  const glow = ctx.createRadialGradient(W / 2, 520, 60, W / 2, 520, 440);
  glow.addColorStop(0, 'rgba(159, 205, 255, 0.28)');
  glow.addColorStop(0.6, 'rgba(212, 175, 55, 0.09)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Decorative confetti specks
  const specks = ['#F3C969', '#9FCDFF', '#FFFFFF', '#D4AF37'];
  for (let i = 0; i < 42; i++) {
    ctx.fillStyle = specks[i % specks.length];
    ctx.globalAlpha = 0.16 + ((i * 17) % 35) / 100;
    const px = ((i * 197 + 45) % (W - 80)) + 40;
    const py = ((i * 251 + 70) % (H - 120)) + 60;
    const r = 3 + (i % 5);
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Outer double border frame
  ctx.strokeStyle = theme.ring1;
  ctx.lineWidth = 6;
  ctx.strokeRect(42, 42, W - 84, H - 84);
  ctx.strokeStyle = 'rgba(159, 205, 255, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(62, 62, W - 124, H - 124);

  // Corner diamonds
  const corners = [[42, 42], [W - 42, 42], [42, H - 42], [W - 42, H - 42]];
  ctx.fillStyle = theme.ring1;
  for (const [cx, cy] of corners) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-10, -10, 20, 20);
    ctx.restore();
  }

  // Top Header
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9FCDFF';
  ctx.font = '700 32px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('SUBISU LIMITED', W / 2, 138);

  ctx.fillStyle = theme.ring1;
  ctx.font = '700 54px Georgia, serif';
  ctx.fillText('26th Anniversary Celebration', W / 2, 212);

  // Decorative divider
  ctx.strokeStyle = theme.ring1;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 190, 245);
  ctx.lineTo(W / 2 + 190, 245);
  ctx.stroke();

  // Portrait circle
  const cx = W / 2;
  const cy = 535;
  const r = 218;

  // Outer halo ring
  ctx.strokeStyle = theme.ring2;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 24, 0, Math.PI * 2);
  ctx.stroke();

  // Main gold/silver ring
  ctx.strokeStyle = theme.ring1;
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 8, 0, Math.PI * 2);
  ctx.stroke();

  // Clip avatar circle
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  const img = await loadImage(photoUrl);
  if (img) {
    // Cover fit
    const scale = Math.max((r * 2) / img.width, (r * 2) / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
  } else {
    const avBg = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    avBg.addColorStop(0, '#0C4DA2');
    avBg.addColorStop(1, '#002752');
    ctx.fillStyle = avBg;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 132px "Segoe UI", system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(getInitials(name), cx, cy + 6);
    ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();

  // Ribbon banner across bottom of circle
  const ribbon = ribbonText || theme.ribbonText;
  const ribW = 620;
  const ribH = 68;
  const ribY = cy + r - 18;
  ctx.fillStyle = theme.badgeBg;
  ctx.beginPath();
  ctx.roundRect(cx - ribW / 2, ribY, ribW, ribH, 34);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = theme.badgeInk;
  ctx.font = '800 28px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(ribbon, cx, ribY + 44);

  // Person Name
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 62px Georgia, serif';
  wrapText(ctx, name, cx, 905, 860, 70, 2);

  // Department & Emp Code
  ctx.fillStyle = '#9FCDFF';
  ctx.font = '600 32px "Segoe UI", system-ui, sans-serif';
  const metaLine = [department, empCode ? `ID: ${empCode}` : ''].filter(Boolean).join('  •  ');
  wrapText(ctx, metaLine, cx, 978, 860, 42, 2);

  // Award Category box
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.strokeStyle = 'rgba(243, 201, 105, 0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(110, 1025, W - 220, 152, 24);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = theme.ring1;
  ctx.font = '700 32px "Segoe UI", system-ui, sans-serif';
  wrapText(ctx, category || 'Award of Excellence 2026', cx, 1090, 790, 42, 2);

  if (subtitle) {
    ctx.fillStyle = '#E5F1FF';
    ctx.font = '500 26px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(subtitle, cx, 1152);
  }

  // Footer line
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.font = '600 24px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('26 Years of Connecting Nepal  •  December 22, 2026', cx, 1252);

  const link = document.createElement('a');
  const safeName = String(name || 'awardee').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  link.download = `subisu-26-${safeName}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
