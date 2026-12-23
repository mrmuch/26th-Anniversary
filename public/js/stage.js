/**
 * Fullscreen LED Stage Spotlight Display — Synced in Real Time via SSE
 */

import { escapeHtml, formatNPR, apiRequest, subscribeLiveEvents, subisuEmblemSvg } from './api.js';
import { renderCongratsFrameHtml } from './frames.js';
import { launchConfetti } from './confetti.js';

let lastSpotlightAt = '';

async function renderStage() {
  const data = await apiRequest('/api/public/state');
  const sp = data.stageSpotlight || { active: false, type: 'idle' };
  const root = document.getElementById('stage-root');
  const nowBar = document.getElementById('stage-now');

  nowBar.textContent = data.currentProgramItem
    ? `NOW ON STAGE: ${data.currentProgramItem.title} (${data.currentProgramItem.time})`
    : `${data.meta.appName} • ${data.meta.eventDisplayDate}`;

  if (sp.active && sp.type === 'winner') {
    const cat = data.awardCategories.find((c) => c.id === sp.categoryId);
    const win = cat?.winner;
    if (win) {
      root.innerHTML = `
        <div class="stage-kicker">🏆 Winner Revealed Live</div>
        <div class="stage-frame-box">
          ${renderCongratsFrameHtml({
            name: win.name,
            department: win.department || cat.department,
            category: cat.name,
            subtitle: formatNPR(cat.amount),
            photoUrl: win.photoUrl,
            frameStyle: sp.frameStyle || win.frameStyle || cat.frameStyle || 'trophy-gold'
          })}
        </div>
      `;
      if (sp.showConfetti && sp.updatedAt !== lastSpotlightAt) launchConfetti({ count: 140, duration: 3600 });
      lastSpotlightAt = sp.updatedAt;
      return;
    }
  }

  if (sp.active && sp.type === 'service') {
    const a = data.serviceAwardees.find((x) => x.id === sp.targetId);
    const grp = a ? data.serviceGroups.find((g) => Number(g.years) === Number(a.years)) : null;
    if (a) {
      root.innerHTML = `
        <div class="stage-kicker">🏅 ${a.years} Years Service Milestone</div>
        <div class="stage-frame-box">
          ${renderCongratsFrameHtml({
            name: a.name,
            department: a.department,
            category: `${a.years} Years Long Service Award`,
            subtitle: grp?.awardItem || '',
            photoUrl: a.photoUrl,
            frameStyle: a.years >= 25 ? 'trophy-gold' : 'royal-blue',
            ribbonText: `${a.years} YEARS OF EXCELLENCE`
          })}
        </div>
      `;
      if (sp.showConfetti && sp.updatedAt !== lastSpotlightAt) launchConfetti({ count: 110, duration: 3000 });
      lastSpotlightAt = sp.updatedAt;
      return;
    }
  }

  if (sp.active && sp.type === 'executive') {
    const ex = data.executives.find((x) => x.id === sp.targetId);
    if (ex) {
      root.innerHTML = `
        <div class="stage-kicker">👔 ${escapeHtml(ex.role)}</div>
        <div class="stage-frame-box">
          ${renderCongratsFrameHtml({
            name: ex.name,
            department: ex.department,
            category: ex.role,
            subtitle: ex.tagline,
            photoUrl: ex.photoUrl,
            frameStyle: 'royal-blue',
            ribbonText: 'LEADERSHIP MESSAGE'
          })}
        </div>
        <p class="stage-sub" style="font-style:italic;">“${escapeHtml(ex.shortQuote)}”</p>
      `;
      lastSpotlightAt = sp.updatedAt;
      return;
    }
  }

  if (sp.active && sp.type === 'message') {
    root.innerHTML = `
      <div class="stage-kicker">✨ Subisu 26th Anniversary</div>
      <h1 class="stage-title">${escapeHtml(sp.title || 'Thank You for Celebrating!')}</h1>
      <p class="stage-sub">${escapeHtml(sp.subtitle || '')}</p>
    `;
    if (sp.showConfetti && sp.updatedAt !== lastSpotlightAt) launchConfetti({ count: 120, duration: 3200 });
    lastSpotlightAt = sp.updatedAt;
    return;
  }

  // Default idle / tribute screen
  if (data.meta.eventStatus === 'tribute' || data.sections?.tribute?.active) {
    root.innerHTML = `
      <div class="stage-kicker" style="border-color:#94a3b8;color:#e2e8f0;">Moment of Silence</div>
      <h1 class="stage-title">${escapeHtml(data.meta.tributeBanner?.title || 'Moment of Silence')}</h1>
      <p class="stage-sub">${escapeHtml(data.meta.tributeBanner?.message || '')}</p>
    `;
    return;
  }

  root.innerHTML = `
    <div style="display:flex;justify-content:center;margin-block-end:1.25rem;">${subisuEmblemSvg(98)}</div>
    <div class="stage-kicker">Subisu Limited • Live Stage</div>
    <h1 class="stage-title">26th Anniversary<br><span style="color:var(--gold-300);">Celebration</span></h1>
    <p class="stage-sub">${escapeHtml(data.meta.tagline || '26 Years of Connecting Nepal — One Family, Live Together')}</p>
  `;
}

document.getElementById('fs-btn').addEventListener('click', () => {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
  else document.exitFullscreen?.();
});

renderStage();
subscribeLiveEvents({
  onStateUpdate: () => renderStage(),
  onSpotlight: () => renderStage()
});
