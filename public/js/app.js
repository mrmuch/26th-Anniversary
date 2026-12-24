/**
 * Subisu 26th Anniversary — Public Virtual Audience Portal Controller
 * Zero login required. Automatically updates in real time via SSE.
 */

import {
  escapeHtml,
  getInitials,
  formatNPR,
  formatDate,
  formatTimeAgo,
  resolveVideoEmbed,
  apiRequest,
  showToast,
  subscribeLiveEvents,
  subisuEmblemSvg,
  enableDialogLightDismissFallback
} from './api.js';
import { renderCongratsFrameHtml } from './frames.js';
import { launchConfetti } from './confetti.js';

let state = null;
let awardFilter = 'all';
let awardQuery = '';
let selectedServiceYear = 25;
let selectedServiceDept = 'all';
let serviceQuery = '';
let itFilter = 'all';
let usingBackupStream = false;
let lastStreamKey = '';
let activeFramePayload = null;
let countdownTimer = null;
let taglineTimer = null;
let taglineIndex = 0;
let seenWinnerIds = new Set();
let isFirstLoad = true;

let lastPrimaryTagline = null;
// Smooth rotating hero tagline phrases
function startTaglineRotator(primaryTagline) {
  const el = document.getElementById('hero-tagline');
  if (!el) return;
  if (lastPrimaryTagline === primaryTagline && taglineTimer) return;
  lastPrimaryTagline = primaryTagline;
  const phrases = [
    primaryTagline || '26 Years of Connecting Nepal — One Family, Live Together',
    'Honoring 71 Long-Service Legends & Our 2026 Champions',
    'One Team • One Network • Celebrating Together Across Nepal',
    'Together Into a Faster, Brighter Future — Year 27'
  ];
  const unique = [...new Set(phrases.filter(Boolean))];
  if (taglineTimer) clearInterval(taglineTimer);
  taglineIndex = 0;
  el.textContent = unique[0];
  el.classList.add('is-visible');
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || unique.length < 2) return;

  taglineTimer = setInterval(() => {
    el.classList.remove('is-visible');
    el.classList.add('is-exiting');
    setTimeout(() => {
      taglineIndex = (taglineIndex + 1) % unique.length;
      el.textContent = unique[taglineIndex];
      el.classList.remove('is-exiting');
      void el.offsetWidth; // trigger fresh transition
      el.classList.add('is-visible');
    }, 360);
  }, 4200);
}

// Static emblems
document.getElementById('header-emblem').innerHTML = subisuEmblemSvg(40);
document.getElementById('standby-emblem').innerHTML = subisuEmblemSvg(64);
enableDialogLightDismissFallback();

// Dialog close buttons
document.addEventListener('click', (e) => {
  const closeBtn = e.target.closest('[data-close-dialog]');
  if (closeBtn) {
    document.getElementById(closeBtn.dataset.closeDialog)?.close();
  }
});

// Close mobile popover menu after clicking nav link
document.getElementById('site-menu').addEventListener('click', (e) => {
  const link = e.target.closest('a');
  const header = document.getElementById('site-header');
  if (link && !header.classList.contains('is-wide')) {
    const menu = document.getElementById('site-menu');
    try { menu.hidePopover?.(); } catch {}
  }
});

// Adaptive Navbar (per Modern Web Guidance — no brittle hard-coded breakpoint)
(function initAdaptiveNavbar() {
  const header = document.getElementById('site-header');
  const inner = document.getElementById('header-inner');
  const menu = document.getElementById('site-menu');
  let lastWidth = 0;

  function measure() {
    const wasOpen = menu.matches?.(':popover-open') ?? false;
    const isCurrentlyWide = header.classList.contains('is-wide');
    const w = header.getBoundingClientRect().width;
    if (!isCurrentlyWide && w <= lastWidth && lastWidth !== 0) return;
    lastWidth = w;

    inner.classList.add('is-measuring');
    header.classList.add('is-wide');
    menu.removeAttribute('popover');
    const fits = inner.scrollWidth <= inner.clientWidth + 2;
    if (!fits) {
      header.classList.remove('is-wide');
      menu.setAttribute('popover', 'auto');
      if (wasOpen) {
        try { menu.showPopover?.(); } catch {}
      }
    }
    requestAnimationFrame(() => inner.classList.remove('is-measuring'));
  }

  const ro = new ResizeObserver(measure);
  ro.observe(header);
  if (document.fonts?.ready) document.fonts.ready.then(measure);
  window.addEventListener('resize', measure, { passive: true });
  measure();
})();

// Ticker Pause/Play button (WCAG 2.2.2)
const tickerBar = document.getElementById('sec-ticker');
const tickerToggle = document.getElementById('ticker-toggle-btn');
if (tickerToggle && tickerBar) {
  tickerToggle.addEventListener('click', () => {
    const paused = tickerBar.classList.toggle('is-paused');
    tickerToggle.textContent = paused ? 'Play' : 'Pause';
  });
}

// Section visibility helper
function setSectionVisible(id, visible) {
  const el = document.getElementById(id);
  if (el) el.classList.toggle('hidden', !visible);
}

// Countdown Timer
const DEFAULT_EVENT_DATE_ISO = '2027-01-01T08:30:00+05:45';

function startCountdown(targetIso, eventStatus) {
  if (countdownTimer) clearInterval(countdownTimer);
  const heading = document.getElementById('countdown-heading');
  const update = () => {
    if (eventStatus === 'live') {
      heading.textContent = 'We Are Live Now!';
      document.getElementById('cd-days').textContent = '00';
      document.getElementById('cd-hours').textContent = '00';
      document.getElementById('cd-mins').textContent = '00';
      document.getElementById('cd-secs').textContent = '00';
      return;
    }
    if (eventStatus === 'ended') {
      heading.textContent = 'Thank You for Celebrating!';
      return;
    }
    const parsedTarget = new Date(targetIso || DEFAULT_EVENT_DATE_ISO).getTime();
    const target = Number.isFinite(parsedTarget) ? parsedTarget : new Date(DEFAULT_EVENT_DATE_ISO).getTime();
    const diff = Math.max(0, target - Date.now());
    if (diff === 0) {
      heading.textContent = 'Celebration Day Is Here!';
    } else {
      heading.textContent = 'Celebration Begins In';
    }
    const s = Math.floor(diff / 1000);
    const days = Math.floor(s / 86400);
    const hours = Math.floor((s % 86400) / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    document.getElementById('cd-days').textContent = String(days).padStart(2, '0');
    document.getElementById('cd-hours').textContent = String(hours).padStart(2, '0');
    document.getElementById('cd-mins').textContent = String(mins).padStart(2, '0');
    document.getElementById('cd-secs').textContent = String(secs).padStart(2, '0');
  };
  update();
  countdownTimer = setInterval(update, 1000);
}

// Render Meta, Ticker, Tribute, Hero
function renderChrome() {
  const { meta, sections } = state;
  const isAct = (k) => sections?.[k]?.active !== false;

  setSectionVisible('sec-ticker', isAct('ticker') && Boolean(meta.tickerText));
  document.getElementById('ticker-text').textContent = meta.tickerText || '';

  const tributeOn = isAct('tribute') || Boolean(meta.tributeBanner?.active);
  setSectionVisible('sec-tribute', tributeOn);
  document.getElementById('tribute-title').textContent = meta.tributeBanner?.title || 'Moment of Silence';
  document.getElementById('tribute-message').textContent = meta.tributeBanner?.message || '';

  setSectionVisible('sec-hero', isAct('hero'));
  setSectionVisible('sec-countdown', isAct('countdown'));
  setSectionVisible('sec-liveFeed', isAct('liveFeed') && state.liveStream.active !== false);
  setSectionVisible('sec-reactions', isAct('reactions'));
  setSectionVisible('sec-executives', isAct('executives'));
  setSectionVisible('sec-awards', isAct('awards'));
  setSectionVisible('sec-serviceAwards', isAct('serviceAwards'));
  setSectionVisible('sec-itinerary', isAct('itinerary'));
  setSectionVisible('sec-wishes', isAct('wishes'));
  setSectionVisible('sec-feedback', isAct('feedback'));

  startTaglineRotator(meta.tagline);
  const heroDateEl = document.getElementById('hero-date');
  if (heroDateEl) heroDateEl.textContent = `📅 ${meta.eventDisplayDate || ''}`;
  const heroVenueEl = document.getElementById('hero-venue');
  if (heroVenueEl) heroVenueEl.textContent = `📍 ${meta.venueName || ''}`;

  const badge = document.getElementById('hero-status-badge');
  if (badge) {
    if (meta.eventStatus === 'live') {
      badge.innerHTML = `<span class="pulse-dot animate" style="color:#f87171"></span><span>LIVE NOW • Subisu 26th Anniversary</span>`;
    } else if (meta.eventStatus === 'tribute') {
      badge.innerHTML = `<span>Moment of Silence • Subisu Cares</span>`;
    } else if (meta.eventStatus === 'ended') {
      badge.innerHTML = `<span>Celebration Highlights • Thank You!</span>`;
    } else {
      badge.innerHTML = `<span class="pulse-dot animate"></span><span>Subisu Limited • 26 Years Strong</span>`;
    }
  }

  startCountdown(meta.eventDate, meta.eventStatus);
}

// Render Live Feed & Side Schedule
function renderLiveFeed() {
  const ls = state.liveStream;
  document.getElementById('stream-title').textContent = ls.streamTitle || 'Live Celebration Feed';
  document.getElementById('stream-subtitle').textContent = ls.streamSubtitle || '';

  const livePill = document.getElementById('stream-live-pill');
  const liveLabel = document.getElementById('stream-live-label');
  if (ls.isLive && ls.url) {
    livePill.className = 'badge badge-live';
    liveLabel.textContent = 'LIVE';
  } else if (ls.isLive) {
    livePill.className = 'badge badge-gold';
    liveLabel.textContent = 'STANDBY';
  } else {
    livePill.className = 'badge badge-muted';
    liveLabel.textContent = 'OFFLINE';
  }

  const viewerPill = document.getElementById('viewer-count-pill');
  viewerPill.classList.toggle('hidden', !ls.showViewerCount);
  viewerPill.innerHTML = `👁 <span id="viewer-count">${Number(ls.viewerCount || 1).toLocaleString()}</span><span class="btn-lbl-desktop"> Watching</span>`;

  ensureLiveVideoControls();

  document.getElementById('stream-backup-wrap')?.classList.toggle('hidden', !ls.backupUrl);
  const backupBtn = document.getElementById('switch-backup-btn');
  if (backupBtn) backupBtn.textContent = usingBackupStream ? 'Back to Primary Feed' : 'Switch Backup Feed';

  const activeUrl = usingBackupStream && ls.backupUrl ? ls.backupUrl : ls.url;
  const streamKey = `${ls.sourceType}|${activeUrl}|${ls.posterText}|${ls.isLive}`;
  if (streamKey !== lastStreamKey) {
    lastStreamKey = streamKey;
    liveSoundOn = false;
    syncLiveSoundButton();
    const stage = document.getElementById('video-stage');
    const embed = resolveVideoEmbed(ls.sourceType, activeUrl, { autoplay: true, muted: true });
    if (embed.kind === 'video') {
      stage.innerHTML = `<video src="${escapeHtml(embed.src)}" width="100%" height="100%" controls playsinline autoplay muted loop></video>`;
      const vidEl = stage.querySelector('video');
      vidEl?.play?.().catch(() => {});
    } else if (embed.kind === 'iframe') {
      stage.innerHTML = `<iframe src="${escapeHtml(embed.src)}" width="100%" height="100%" title="${escapeHtml(ls.streamTitle)}" allow="autoplay; accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen" allowfullscreen></iframe>`;
    } else {
      stage.innerHTML = `
        <div class="video-standby">
          ${subisuEmblemSvg(68)}
          <h3>${escapeHtml(ls.isLive ? 'Stream Standby — Connecting Soon' : 'Broadcast Currently Offline')}</h3>
          <p>${escapeHtml(ls.posterText || 'The live video feed will appear automatically as soon as the organizer starts streaming.')}</p>
        </div>
      `;
    }
  }

  // Reactions counts
  for (const [k, v] of Object.entries(state.reactions || {})) {
    const el = document.querySelector(`[data-count="${k}"]`);
    if (el) el.textContent = Number(v || 0).toLocaleString();
  }

  // On Stage & Up Next — Enhanced Live Broadcast Rundown
  renderOnStageRundown();
}

// Full-Page Cinema, Sound Toggle & Native Fullscreen Controls for Live Feed Video
const EXPAND_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/></svg>';
const COLLAPSE_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14h6v6"/><path d="M20 10h-6V4"/><path d="m14 10 7-7"/><path d="m3 21 7-7"/></svg>';
const FULLSCREEN_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>';
const SOUND_ON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
const SOUND_OFF_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';

let liveSoundOn = false;

function syncLiveSoundButton() {
  const btn = document.getElementById('video-sound-btn');
  if (!btn) return;
  btn.classList.toggle('is-unmuted', liveSoundOn);
  btn.classList.toggle('is-muted-pulse', !liveSoundOn);
  btn.setAttribute('aria-pressed', String(liveSoundOn));
  btn.setAttribute('title', liveSoundOn ? 'Mute live feed' : 'Unmute live feed audio');
  btn.innerHTML = liveSoundOn
    ? `${SOUND_ON_SVG}<span>Sound On</span>`
    : `${SOUND_OFF_SVG}<span>Tap for Sound</span>`;
}

function setLiveSound(unmute) {
  liveSoundOn = Boolean(unmute);
  const stage = document.getElementById('video-stage');
  const vid = stage?.querySelector('video');
  const iframe = stage?.querySelector('iframe');
  if (vid) {
    vid.muted = !liveSoundOn;
    if (liveSoundOn) {
      vid.volume = 1;
      vid.play?.().catch(() => {});
    }
  } else if (iframe?.contentWindow) {
    const src = String(iframe.src || '');
    if (/youtube\.com|youtube-nocookie\.com/i.test(src)) {
      iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: liveSoundOn ? 'unMute' : 'mute', args: [] }), '*');
      if (liveSoundOn) {
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'setVolume', args: [100] }), '*');
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: [] }), '*');
      }
    } else if (/player\.vimeo\.com/i.test(src)) {
      iframe.contentWindow.postMessage(JSON.stringify({ method: 'setVolume', value: liveSoundOn ? 1 : 0 }), '*');
      iframe.contentWindow.postMessage(JSON.stringify({ method: 'setMuted', value: !liveSoundOn }), '*');
      if (liveSoundOn) {
        iframe.contentWindow.postMessage(JSON.stringify({ method: 'play' }), '*');
      }
    }
  }
  syncLiveSoundButton();
}

function syncLiveFullPageButtons() {
  const shell = document.querySelector('.video-shell');
  const fpBtn = document.getElementById('video-fullpage-btn');
  const fsBtn = document.getElementById('video-fullscreen-btn');
  const isFullPage = Boolean(shell?.classList.contains('is-fullpage'));
  const isNativeFs = Boolean(shell && document.fullscreenElement === shell);
  document.body.classList.toggle('has-video-fullpage', isFullPage);

  if (fpBtn) {
    fpBtn.classList.toggle('is-active', isFullPage);
    fpBtn.setAttribute('aria-pressed', String(isFullPage));
    fpBtn.setAttribute('title', isFullPage ? 'Exit full page (Esc)' : 'Expand video to full page');
    fpBtn.innerHTML = isFullPage
      ? `${COLLAPSE_SVG}<span>Exit Full Page</span>`
      : `${EXPAND_SVG}<span>Full Page</span>`;
  }
  if (fsBtn) {
    fsBtn.classList.toggle('is-active', isNativeFs);
    fsBtn.setAttribute('aria-pressed', String(isNativeFs));
    fsBtn.setAttribute('title', isNativeFs ? 'Exit fullscreen' : 'True fullscreen');
    fsBtn.innerHTML = isNativeFs
      ? `${COLLAPSE_SVG}<span class="btn-lbl-desktop">Exit</span>`
      : `${FULLSCREEN_SVG}<span class="btn-lbl-desktop">Fullscreen</span>`;
  }
}

function toggleLiveFullPage(forceState) {
  const shell = document.querySelector('.video-shell');
  if (!shell) return;
  const next = typeof forceState === 'boolean' ? forceState : !shell.classList.contains('is-fullpage');
  if (!next && document.fullscreenElement === shell) {
    document.exitFullscreen?.().catch(() => {});
  }
  shell.classList.toggle('is-fullpage', next);
  syncLiveFullPageButtons();
}

function ensureLiveVideoControls() {
  const topBar = document.querySelector('.video-overlay-top');
  const viewerPill = document.getElementById('viewer-count-pill');
  if (!topBar || !viewerPill || document.getElementById('video-top-actions')) return;

  const actions = document.createElement('div');
  actions.id = 'video-top-actions';
  actions.className = 'video-top-actions';
  viewerPill.before(actions);
  actions.appendChild(viewerPill);

  const soundBtn = document.createElement('button');
  soundBtn.id = 'video-sound-btn';
  soundBtn.type = 'button';
  soundBtn.className = 'video-ctrl-btn video-sound-btn is-muted-pulse';
  soundBtn.addEventListener('click', () => setLiveSound(!liveSoundOn));
  actions.appendChild(soundBtn);
  syncLiveSoundButton();

  const fpBtn = document.createElement('button');
  fpBtn.id = 'video-fullpage-btn';
  fpBtn.type = 'button';
  fpBtn.className = 'video-ctrl-btn';
  fpBtn.addEventListener('click', () => toggleLiveFullPage());
  actions.appendChild(fpBtn);

  if (document.documentElement.requestFullscreen) {
    const fsBtn = document.createElement('button');
    fsBtn.id = 'video-fullscreen-btn';
    fsBtn.type = 'button';
    fsBtn.className = 'video-ctrl-btn video-ctrl-btn-subtle';
    fsBtn.addEventListener('click', async () => {
      const shell = document.querySelector('.video-shell');
      if (!shell) return;
      try {
        if (document.fullscreenElement === shell) {
          await document.exitFullscreen();
        } else {
          await shell.requestFullscreen();
        }
      } catch {
        // Fallback to cinema full-page mode if native fullscreen is blocked
        toggleLiveFullPage(true);
      }
    });
    actions.appendChild(fsBtn);
  }

  syncLiveFullPageButtons();
}

document.addEventListener('fullscreenchange', syncLiveFullPageButtons);
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const execVid = document.querySelector('.exec-dialog-video.is-fullpage');
  if (execVid) {
    e.preventDefault();
    execVid.classList.remove('is-fullpage');
    const b = execVid.querySelector('.exec-video-expand-btn');
    if (b) {
      b.classList.remove('is-active');
      b.innerHTML = `${EXPAND_SVG}<span>Full Page</span>`;
    }
    return;
  }
  const shell = document.querySelector('.video-shell.is-fullpage');
  if (shell) toggleLiveFullPage(false);
});

let rundownFilter = 'upcoming';

function setRundownActiveTab(toolbar, filterKey, { scroll = false } = {}) {
  rundownFilter = filterKey;
  toolbar.querySelectorAll('[data-rd-filter]').forEach((btn) => {
    const active = btn.dataset.rdFilter === filterKey;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
    btn.setAttribute('tabindex', active ? '0' : '-1');
    if (active && scroll) {
      btn.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' });
    }
  });
}

function scrollRundownToLive(upNextEl) {
  const liveEl = upNextEl.querySelector('.upnext-item.is-live');
  if (!liveEl) return;
  const targetTop = liveEl.offsetTop - Math.max(12, (upNextEl.clientHeight - liveEl.offsetHeight) / 2);
  upNextEl.scrollTo({
    top: Math.max(0, targetTop),
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
  });
}

function renderOnStageRundown() {
  const upNextEl = document.getElementById('upnext-list');
  if (!upNextEl) return;
  const sideCard = upNextEl.closest('.live-side-card');
  const all = state.itinerary || [];
  const doneCount = all.filter((it) => it.status === 'done').length;
  const liveItem = all.find((it) => it.status === 'live');
  const pct = all.length ? Math.round(((doneCount + (liveItem ? 0.5 : 0)) / all.length) * 100) : 0;

  // Inject compact progress bar + single-row filter tabs dynamically once inside .live-side-card
  if (sideCard && !sideCard.querySelector('#rundown-toolbar')) {
    const toolbar = document.createElement('div');
    toolbar.id = 'rundown-toolbar';
    toolbar.className = 'rundown-toolbar';
    toolbar.innerHTML = `
      <div class="rundown-progress-meta">
        <span id="rundown-progress-text">Live Program</span>
        <span id="rundown-progress-pct">0%</span>
      </div>
      <div id="rundown-progress-track" class="rundown-progress-track" role="progressbar" aria-label="Program completion" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div id="rundown-progress-fill" class="rundown-progress-fill" style="inline-size:0%"></div></div>
      <div class="rundown-controls">
        <div class="rundown-filters" role="tablist" aria-label="Filter stage rundown">
          <button type="button" class="rundown-chip is-active" role="tab" aria-selected="true" tabindex="0" data-rd-filter="upcoming">Live &amp; Next</button>
          <button type="button" class="rundown-chip" role="tab" aria-selected="false" tabindex="-1" data-rd-filter="awards">Awards</button>
          <button type="button" class="rundown-chip" role="tab" aria-selected="false" tabindex="-1" data-rd-filter="all">All (${all.length})</button>
        </div>
        <button type="button" class="rundown-jump" id="rundown-jump-live" title="Scroll to current live session" aria-label="Jump to current live session"><span class="rundown-jump-dot" aria-hidden="true"></span><span>Live</span></button>
      </div>
    `;
    upNextEl.parentNode.insertBefore(toolbar, upNextEl);

    toolbar.addEventListener('click', (e) => {
      const fBtn = e.target.closest('[data-rd-filter]');
      if (fBtn) {
        const changed = rundownFilter !== fBtn.dataset.rdFilter;
        setRundownActiveTab(toolbar, fBtn.dataset.rdFilter, { scroll: true });
        renderOnStageRundown();
        if (changed) upNextEl.scrollTop = 0;
        return;
      }
      if (e.target.closest('#rundown-jump-live')) {
        if (!upNextEl.querySelector('.upnext-item.is-live')) {
          setRundownActiveTab(toolbar, 'upcoming', { scroll: true });
          renderOnStageRundown();
        }
        scrollRundownToLive(upNextEl);
      }
    });

    const tablist = toolbar.querySelector('[role="tablist"]');
    tablist?.addEventListener('keydown', (e) => {
      const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
      const idx = tabs.indexOf(document.activeElement);
      if (idx === -1) return;
      let nextIdx = -1;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = tabs.length - 1;
      if (nextIdx === -1) return;
      e.preventDefault();
      const target = tabs[nextIdx];
      target.focus();
      const changed = rundownFilter !== target.dataset.rdFilter;
      setRundownActiveTab(toolbar, target.dataset.rdFilter, { scroll: true });
      renderOnStageRundown();
      if (changed) upNextEl.scrollTop = 0;
    });
  }

  // Update toolbar metrics
  const pText = document.getElementById('rundown-progress-text');
  const pPct = document.getElementById('rundown-progress-pct');
  const pTrack = document.getElementById('rundown-progress-track');
  const pFill = document.getElementById('rundown-progress-fill');
  const allChip = document.querySelector('[data-rd-filter="all"]');
  if (pText) pText.textContent = all.length ? `${doneCount} of ${all.length} completed${liveItem ? ' • 1 Live Now' : ''}` : 'No items scheduled';
  if (pPct) pPct.textContent = `${pct}%`;
  if (pTrack) pTrack.setAttribute('aria-valuenow', String(pct));
  if (pFill) {
    pFill.style.inlineSize = `${pct}%`;
    pFill.classList.toggle('has-progress', pct > 0);
  }
  if (allChip) allChip.textContent = `All (${all.length})`;

  const jumpBtn = document.getElementById('rundown-jump-live');
  if (jumpBtn) jumpBtn.classList.toggle('hidden', !liveItem);

  const filtered = all.filter((it) => {
    if (rundownFilter === 'awards') return /award/i.test(it.title);
    if (rundownFilter === 'upcoming') return it.status !== 'done';
    return true;
  });

  if (!filtered.length) {
    upNextEl.innerHTML = `<div class="empty-state" style="margin:0.5rem;"><div class="empty-icon">🎉</div><p>${rundownFilter === 'upcoming' ? 'All scheduled items are complete!' : 'No matching program items.'}</p></div>`;
    return;
  }

  upNextEl.innerHTML = filtered
    .map((it) => {
      const presenter = String(it.presenter || '').trim();
      const team = String(it.team || '').trim();
      const showTeam = Boolean(team && team.toLowerCase() !== presenter.toLowerCase());
      return `
    <article class="upnext-item ${it.status === 'live' ? 'is-live' : it.status === 'done' ? 'is-done' : ''}" data-sn="${escapeHtml(String(it.sn ?? ''))}">
      <span class="upnext-node" aria-hidden="true">${it.status === 'live' ? '<span class="upnext-live-ping"></span>' : it.status === 'done' ? '✓' : escapeHtml(String(it.sn ?? ''))}</span>
      <div class="upnext-content">
        <div class="upnext-meta">
          <span class="upnext-time">🕒 ${escapeHtml(it.time)}</span>
          ${it.status === 'live'
            ? '<span class="badge badge-live"><span class="pulse-dot animate"></span>NOW ON STAGE</span>'
            : it.status === 'done'
            ? '<span class="upnext-done-pill">Done</span>'
            : `<span class="upnext-dur">${it.duration ? `${it.duration} min` : 'Up Next'}</span>`}
        </div>
        <strong>${escapeHtml(it.title)}</strong>
        ${(presenter || showTeam) ? `
        <div class="upnext-footer-row">
          ${presenter ? `<span class="upnext-presenter">🎤 ${escapeHtml(presenter)}</span>` : ''}
          ${showTeam ? `<span class="upnext-team">${escapeHtml(team)}</span>` : ''}
        </div>` : ''}
      </div>
    </article>
  `;
    })
    .join('');
}

document.getElementById('reload-stream-btn').addEventListener('click', () => {
  lastStreamKey = '';
  renderLiveFeed();
  showToast('Live feed refreshed.');
});

document.getElementById('switch-backup-btn').addEventListener('click', () => {
  usingBackupStream = !usingBackupStream;
  lastStreamKey = '';
  renderLiveFeed();
});

// Live Reactions
const RX_EMOJI = { clap: '👏', heart: '❤️', trophy: '🏆', sparkle: '✨', party: '🎉' };
function spawnReactionEmoji(type) {
  if (state?.meta?.eventStatus === 'tribute') return;
  const layer = document.getElementById('reaction-burst-layer');
  if (!layer) return;
  const el = document.createElement('span');
  el.className = 'rx-float';
  el.textContent = RX_EMOJI[type] || '✨';
  el.style.insetInlineEnd = `${Math.random() * 60}%`;
  layer.appendChild(el);
  setTimeout(() => el.remove(), 2000);
}

document.getElementById('rx-buttons').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-rx]');
  if (!btn) return;
  const type = btn.dataset.rx;
  spawnReactionEmoji(type);
  try {
    const resp = await apiRequest('/api/public/reaction', { method: 'POST', body: { type } });
    if (resp.counts) {
      state.reactions = resp.counts;
      for (const [k, v] of Object.entries(resp.counts)) {
        const el = document.querySelector(`[data-count="${k}"]`);
        if (el) el.textContent = Number(v || 0).toLocaleString();
      }
    }
  } catch (err) {
    if (err.status !== 429) showToast(err.message, 'error');
  }
});

// Executive Message Cards — Dynamic Auto-Sliding Carousel with Controls
let execIndex = 0;
let execTimer = null;
let execPaused = false;
let execHovered = false;
let execSwipeStartX = null;

function buildExecCardHtml(ex) {
  const hasVideo = Boolean(ex.videoUrl && ex.videoActive !== false);
  return `
    <article class="exec-card accent-${escapeHtml(ex.accent || 'blue')} ${hasVideo ? 'has-video' : ''}">
      <div class="exec-banner" aria-hidden="true">
        ${hasVideo ? '<span class="exec-video-pill">▶ Video Message</span>' : '<span class="exec-watermark">26th Jubilee</span>'}
      </div>
      <div class="exec-portrait-wrap">
        <div class="exec-avatar">
          ${ex.photoUrl ? `<img src="${escapeHtml(ex.photoUrl)}" alt="${escapeHtml(ex.name)}" loading="lazy">` : escapeHtml(getInitials(ex.name))}
        </div>
        <span class="badge badge-gold">${escapeHtml(ex.department || 'Leadership')}</span>
      </div>
      <div class="exec-body">
        <h3 class="exec-name">${escapeHtml(ex.name)}</h3>
        <div class="exec-role">${escapeHtml(ex.role)}</div>
        ${ex.tagline ? `<div class="exec-tagline">${escapeHtml(ex.tagline)}</div>` : ''}
        <blockquote class="exec-quote">${escapeHtml(ex.shortQuote || '')}</blockquote>
        ${hasVideo
          ? `<div class="exec-card-actions">
               <button type="button" class="btn exec-watch-btn btn-sm" data-watch-exec="${escapeHtml(ex.id)}">▶ Watch Video</button>
               <button type="button" class="btn btn-outline btn-sm" data-open-exec="${escapeHtml(ex.id)}">Read Message</button>
             </div>`
          : `<button type="button" class="btn exec-read-btn btn-sm" data-open-exec="${escapeHtml(ex.id)}">Read Full Message →</button>`}
      </div>
    </article>
  `;
}

function getExecPerView() {
  if (window.innerWidth <= 720) return 1;
  if (window.innerWidth <= 1120) return 2;
  return 3;
}

let execResizeHandler = null;

function renderExecutives() {
  const grid = document.getElementById('exec-grid');
  const list = state.executives || [];
  if (execTimer) {
    clearInterval(execTimer);
    execTimer = null;
  }
  if (!list.length) {
    grid.innerHTML = `<div class="empty-state"><div class="empty-icon">💬</div><h3>Executive messages coming soon</h3><p>Leadership wishes will be displayed here shortly.</p></div>`;
    return;
  }

  // Clone list tail/head for seamless infinite forward/backward sliding
  const extended = [...list, ...list, ...list];
  const baseOffset = list.length;
  execIndex = baseOffset;

  grid.innerHTML = `
    <div class="exec-carousel-viewport" id="exec-viewport">
      <div class="exec-carousel-track" id="exec-track">
        ${extended.map((ex, i) => `<div class="exec-slide" data-slide-idx="${i}">${buildExecCardHtml(ex)}</div>`).join('')}
      </div>
    </div>
    <div class="exec-controls" aria-label="Executive message carousel controls">
      <button type="button" class="exec-arrow-btn" id="exec-prev-btn" aria-label="Previous executive">‹</button>
      <div class="exec-dots" id="exec-dots">
        ${list.map((ex, i) => `<button type="button" class="exec-dot ${i === 0 ? 'is-active' : ''}" data-exec-dot="${i}" aria-label="Show ${escapeHtml(ex.name)}"></button>`).join('')}
      </div>
      <button type="button" class="exec-arrow-btn" id="exec-next-btn" aria-label="Next executive">›</button>
      <button type="button" class="exec-pause-btn" id="exec-pause-btn">${execPaused ? 'Play' : 'Pause'}</button>
    </div>
  `;

  const track = grid.querySelector('#exec-track');
  const viewport = grid.querySelector('#exec-viewport');
  const slides = [...track.querySelectorAll('.exec-slide')];
  const dots = [...grid.querySelectorAll('[data-exec-dot]')];

  function updatePosition(instant = false) {
    const gap = parseFloat(getComputedStyle(track).columnGap || getComputedStyle(track).gap) || 21.6;
    const firstSlide = slides[0];
    if (!firstSlide) return;
    const step = firstSlide.getBoundingClientRect().width + gap;
    track.classList.toggle('is-instant', instant);
    track.style.transform = `translateX(-${execIndex * step}px)`;
    if (instant) {
      void track.offsetWidth;
      track.classList.remove('is-instant');
    }

    const activeReal = ((execIndex % list.length) + list.length) % list.length;
    const perView = getExecPerView();
    const featuredSlideIdx = execIndex + (perView >= 3 ? 1 : 0);
    slides.forEach((s, i) => s.classList.toggle('is-featured', i === featuredSlideIdx));
    dots.forEach((d, i) => d.classList.toggle('is-active', i === activeReal));
  }

  function stepBy(delta) {
    execIndex += delta;
    updatePosition(false);
    // Seamlessly snap back to middle clone bank after transition completes
    if (execIndex >= baseOffset + list.length || execIndex < baseOffset) {
      setTimeout(() => {
        execIndex = baseOffset + (((execIndex % list.length) + list.length) % list.length);
        updatePosition(true);
      }, 780);
    }
  }

  grid.querySelector('#exec-prev-btn').addEventListener('click', () => stepBy(-1));
  grid.querySelector('#exec-next-btn').addEventListener('click', () => stepBy(1));
  dots.forEach((dot) => {
    dot.addEventListener('click', () => {
      execIndex = baseOffset + Number(dot.dataset.execDot);
      updatePosition(false);
    });
  });

  const pauseBtn = grid.querySelector('#exec-pause-btn');
  pauseBtn.addEventListener('click', () => {
    execPaused = !execPaused;
    pauseBtn.textContent = execPaused ? 'Play' : 'Pause';
  });

  // Pause smoothly on hover/focus inside viewport
  viewport.addEventListener('pointerenter', () => { execHovered = true; });
  viewport.addEventListener('pointerleave', () => { execHovered = false; });
  viewport.addEventListener('focusin', () => { execHovered = true; });
  viewport.addEventListener('focusout', () => { execHovered = false; });

  // Touch swipe support
  viewport.addEventListener('pointerdown', (e) => { execSwipeStartX = e.clientX; });
  viewport.addEventListener('pointerup', (e) => {
    if (execSwipeStartX === null) return;
    const dx = e.clientX - execSwipeStartX;
    execSwipeStartX = null;
    if (Math.abs(dx) > 45) stepBy(dx < 0 ? 1 : -1);
  });

  if (execResizeHandler) window.removeEventListener('resize', execResizeHandler);
  execResizeHandler = () => updatePosition(true);
  window.addEventListener('resize', execResizeHandler, { passive: true });
  requestAnimationFrame(() => updatePosition(true));

  if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    execTimer = setInterval(() => {
      if (!execPaused && !execHovered) stepBy(1);
    }, 3600);
  }
}

function openExecModal(ex, autoplayVideo = false) {
  const hasVideo = Boolean(ex.videoUrl && ex.videoActive !== false);
  const embed = hasVideo ? resolveVideoEmbed('', ex.videoUrl, { autoplay: autoplayVideo, muted: false }) : { kind: 'standby' };
  const videoHtml = embed.kind === 'video'
    ? `<div class="exec-dialog-video exec-video-wrap"><button type="button" class="video-ctrl-btn exec-video-expand-btn" data-exec-fullpage aria-pressed="false" title="Expand video to full page">${EXPAND_SVG}<span>Full Page</span></button><video src="${escapeHtml(embed.src)}" width="100%" height="100%" controls playsinline ${autoplayVideo ? 'autoplay' : ''}></video></div>`
    : embed.kind === 'iframe'
    ? `<div class="exec-dialog-video exec-video-wrap"><button type="button" class="video-ctrl-btn exec-video-expand-btn" data-exec-fullpage aria-pressed="false" title="Expand video to full page">${EXPAND_SVG}<span>Full Page</span></button><iframe src="${escapeHtml(embed.src)}" width="100%" height="100%" title="${escapeHtml(ex.name)} Video Message" allow="autoplay; accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen" allowfullscreen></iframe></div>`
    : '';

  // Pause carousel rotation while modal is open
  execHovered = true;

  document.getElementById('exec-dialog-title').textContent = `${ex.role} Message${hasVideo ? ' (Video)' : ''}`;
  document.getElementById('exec-dialog-body').innerHTML = `
    <div style="display:flex;align-items:center;gap:1rem;margin-block-end:1.15rem;padding-block-end:1rem;border-bottom:1px solid var(--border-subtle);">
      <div class="exec-avatar" style="margin:0;">
        ${ex.photoUrl ? `<img src="${escapeHtml(ex.photoUrl)}" alt="${escapeHtml(ex.name)}">` : escapeHtml(getInitials(ex.name))}
      </div>
      <div>
        <h2 style="margin:0;font-family:var(--font-display);color:var(--subisu-navy-900);">${escapeHtml(ex.name)}</h2>
        <div class="exec-role">${escapeHtml(ex.role)} • ${escapeHtml(ex.department || '')}</div>
        ${ex.tagline ? `<div class="exec-tagline">${escapeHtml(ex.tagline)}</div>` : ''}
      </div>
    </div>
    ${videoHtml}
    <div style="white-space:pre-line;line-height:1.75;color:var(--ink-primary);font-size:var(--text-base);">
      ${escapeHtml(ex.fullMessage || ex.shortQuote)}
    </div>
  `;
  document.getElementById('exec-dialog').showModal();
  if (autoplayVideo) {
    document.querySelector('#exec-dialog-body video')?.play?.().catch(() => {});
  }
}

// Toggle full-page mode for executive message video
document.getElementById('exec-dialog-body')?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-exec-fullpage]');
  if (!btn) return;
  const wrap = btn.closest('.exec-dialog-video');
  if (!wrap) return;
  const active = wrap.classList.toggle('is-fullpage');
  btn.classList.toggle('is-active', active);
  btn.setAttribute('aria-pressed', String(active));
  btn.innerHTML = active
    ? `${COLLAPSE_SVG}<span>Exit Full Page</span>`
    : `${EXPAND_SVG}<span>Full Page</span>`;
});

// Collapse executive video full-page before letting Esc close the dialog
document.getElementById('exec-dialog')?.addEventListener('cancel', (e) => {
  const execVid = document.querySelector('.exec-dialog-video.is-fullpage');
  if (!execVid) return;
  e.preventDefault();
  execVid.classList.remove('is-fullpage');
  const b = execVid.querySelector('.exec-video-expand-btn');
  if (b) {
    b.classList.remove('is-active');
    b.setAttribute('aria-pressed', 'false');
    b.innerHTML = `${EXPAND_SVG}<span>Full Page</span>`;
  }
});

// Clear embedded video/audio cleanly whenever modal closes
document.getElementById('exec-dialog')?.addEventListener('close', () => {
  document.getElementById('exec-dialog-body').innerHTML = '';
  execHovered = false;
});

document.getElementById('exec-grid').addEventListener('click', (e) => {
  const watchBtn = e.target.closest('[data-watch-exec]');
  if (watchBtn) {
    const ex = state.executives.find((x) => x.id === watchBtn.dataset.watchExec);
    if (ex) openExecModal(ex, true);
    return;
  }
  const btn = e.target.closest('[data-open-exec]');
  if (!btn) return;
  const ex = state.executives.find((x) => x.id === btn.dataset.openExec);
  if (ex) openExecModal(ex, false);
});

// Award Categories, Nominees & Winners (publicly display only cards published by admin)
function renderAwards() {
  const all = (state.awardCategories || []).filter(
    (c) => Boolean((c.winnerPublished && c.winner) || (c.nomineesPublished && c.nominees && c.nominees.length > 0))
  );
  const winnersCount = all.filter((c) => c.winner).length;
  const totalCount = Math.max(Number(state.stats?.totalCategories || 0), all.length);
  document.getElementById('awards-published-badge').textContent = `${winnersCount} / ${totalCount} Winners Unveiled`;

  // Detect newly unveiled winners after initial load for live confetti!
  const curWinnerIds = new Set(all.filter((c) => c.winner).map((c) => c.id));
  if (!isFirstLoad && state.meta.eventStatus !== 'tribute') {
    for (const id of curWinnerIds) {
      if (!seenWinnerIds.has(id)) {
        launchConfetti();
        const cat = all.find((c) => c.id === id);
        if (cat) showToast(`🏆 Winner Revealed: ${cat.winner.name} — ${cat.name}!`, 'success', 5500);
        break;
      }
    }
  }
  seenWinnerIds = curWinnerIds;

  const q = awardQuery.trim().toLowerCase();
  const filtered = all.filter((c) => {
    if (awardFilter === 'winners' && !c.winner) return false;
    if (awardFilter === 'nominees' && !(c.nominees && c.nominees.length)) return false;
    if (awardFilter === 'grand' && c.tier === 'excellence') return false;
    if (q) {
      const hay = [
        c.name, c.department, c.presenter,
        c.winner?.name, c.winner?.department,
        ...(c.nominees || []).map((n) => `${n.name} ${n.department} ${n.empCode}`)
      ].filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const grid = document.getElementById('awards-grid');
  if (!filtered.length) {
    grid.innerHTML = all.length
      ? `<div class="empty-state" style="grid-column:1/-1;"><div class="empty-icon">🏆</div><h3>No matching awards</h3><p>Try another filter or search term.</p></div>`
      : `<div class="empty-state" style="grid-column:1/-1;"><div class="empty-icon">🏆</div><h3>Awards unveiling soon</h3><p>Nominees and winners will appear here as soon as our organizing committee publishes them live.</p></div>`;
    return;
  }

  grid.innerHTML = filtered
    .map((c) => {
      const hasNominees = c.nominees && c.nominees.length > 0;
      const hasWinner = Boolean(c.winner);

      const winnerSummary = hasWinner
        ? `
          <div class="aw-winner-mini">
            <div class="aw-winner-mini-avatar">
              ${c.winner.photoUrl ? `<img src="${escapeHtml(c.winner.photoUrl)}" alt="${escapeHtml(c.winner.name)}" loading="lazy">` : escapeHtml(getInitials(c.winner.name))}
            </div>
            <div class="aw-winner-mini-info">
              <span class="badge badge-gold">👑 Winner Revealed</span>
              <strong>${escapeHtml(c.winner.name)}</strong>
              <span class="text-xs text-muted">${escapeHtml(c.winner.department || c.department)}</span>
            </div>
          </div>
        `
        : `
          <div class="awaiting-reveal">
            <span style="font-size:1.1rem;" aria-hidden="true">✨</span>
            <span>Winner will be announced live soon.</span>
          </div>
        `;

      const nomineesPreview = hasNominees
        ? `
          <div class="aw-nom-strip">
            <span class="aw-nom-label">Nominees (${c.nominees.length})</span>
            <div class="aw-nom-avatars">
              ${c.nominees
                .map((n) => {
                  const isWin = Boolean(
                    c.winner && (c.winner.nomineeId === n.id || (c.winner.name === n.name && (c.winner.empCode || '') === (n.empCode || '')))
                  );
                  return `
                    <button type="button" class="aw-nom-avatar-btn ${isWin ? 'is-win' : ''}" data-open-nominee="${escapeHtml(c.id)}::${escapeHtml(n.id)}" title="${escapeHtml(n.name)}${isWin ? ' (Winner)' : ''}">
                      ${n.photoUrl ? `<img src="${escapeHtml(n.photoUrl)}" alt="${escapeHtml(n.name)}" loading="lazy">` : escapeHtml(getInitials(n.name))}
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        `
        : `
          <div class="aw-nom-strip is-empty">
            <span class="text-xs text-muted">Nominees awaiting publication.</span>
          </div>
        `;

      const ctaHtml = hasWinner
        ? `<button type="button" class="btn btn-gold btn-sm winner-cta-btn" data-open-winner="${escapeHtml(c.id)}">★ View Details &amp; Congrats Frame</button>`
        : hasNominees
        ? `<button type="button" class="btn btn-primary btn-sm winner-cta-btn" data-open-nominees="${escapeHtml(c.id)}">View Nominees (${c.nominees.length})</button>`
        : `<button type="button" class="btn btn-outline btn-sm winner-cta-btn" disabled>Reveal Coming Soon</button>`;

      return `
        <article class="award-card tier-${escapeHtml(c.tier || 'excellence')}">
          <div class="award-card-head">
            <div class="award-card-top">
              <span class="badge" style="background:rgba(255,255,255,0.16);color:#fff;">#${c.order} • ${escapeHtml(c.department)}</span>
              <span class="award-prize">${formatNPR(c.amount)}</span>
            </div>
            <h3>${escapeHtml(c.name)}</h3>
            <div class="award-meta-line">
              ${c.presenter ? `<span>Presenter: ${escapeHtml(c.presenter)}</span>` : ''}
              ${c.scheduleTime ? `<span>🕒 ${escapeHtml(c.scheduleTime)}</span>` : ''}
            </div>
          </div>
          <div class="award-card-body">
            ${winnerSummary}
            ${nomineesPreview}
            <div class="winner-actions">
              ${ctaHtml}
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

document.getElementById('award-filter-tabs').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-filter]');
  if (!btn) return;
  awardFilter = btn.dataset.filter;
  document.querySelectorAll('#award-filter-tabs .pill-tab').forEach((t) => {
    t.setAttribute('aria-selected', String(t === btn));
  });
  renderAwards();
});

document.getElementById('award-search').addEventListener('input', (e) => {
  awardQuery = e.target.value;
  renderAwards();
});

function renderModalNomineesHtml(cat) {
  const noms = cat?.nominees || [];
  if (!noms.length) return '';
  return `
    <div class="modal-nominees-pane">
      <div class="nominees-label">Official Nominees (${noms.length})</div>
      <div class="modal-nominees-list">
        ${noms
          .map((n) => {
            const isWin = Boolean(
              cat.winner && (cat.winner.nomineeId === n.id || (cat.winner.name === n.name && (cat.winner.empCode || '') === (n.empCode || '')))
            );
            return `
              <div class="modal-nom-row ${isWin ? 'is-winner-nom' : ''}">
                <span class="modal-nom-photo">
                  ${n.photoUrl ? `<img src="${escapeHtml(n.photoUrl)}" alt="${escapeHtml(n.name)}" loading="lazy">` : escapeHtml(getInitials(n.name))}
                </span>
                <div class="modal-nom-meta">
                  <strong>${escapeHtml(n.name)}</strong>
                  <span>${escapeHtml(n.department || cat.department)}${n.empCode ? ` • ${escapeHtml(n.empCode)}` : ''}</span>
                </div>
                ${isWin ? '<span class="modal-nom-crown">👑 Winner</span>' : ''}
              </div>
            `;
          })
          .join('')}
      </div>
    </div>
  `;
}

function openCongratsModal(payload, celebrate = true) {
  activeFramePayload = payload;
  document.getElementById('frame-confetti-btn').classList.remove('hidden');
  const dialog = document.getElementById('frame-dialog');
  const hasNoms = Boolean(payload.nomineesHtml);
  dialog.classList.toggle('has-nominees', hasNoms);
  dialog.classList.toggle('dialog-wide', hasNoms);
  dialog.classList.toggle('dialog-narrow', !hasNoms);
  document.getElementById('frame-dialog-title').textContent = payload.modalTitle || 'Congratulations!';
  document.getElementById('frame-dialog-body').innerHTML = hasNoms
    ? `
      <div class="frame-modal-grid">
        <div class="frame-modal-left">
          ${renderCongratsFrameHtml(payload)}
        </div>
        <div class="frame-modal-right">
          ${payload.message ? `<p class="frame-modal-congrats">${escapeHtml(payload.message)}</p>` : ''}
          ${payload.nomineesHtml}
        </div>
      </div>
    `
    : `
      <div class="frame-modal-single">
        ${renderCongratsFrameHtml(payload)}
        ${payload.message ? `<p class="frame-modal-congrats mt-2">${escapeHtml(payload.message)}</p>` : ''}
      </div>
    `;
  dialog.showModal();
  if (celebrate && state?.meta?.eventStatus !== 'tribute') launchConfetti({ count: 65, duration: 2200 });
}

document.getElementById('awards-grid').addEventListener('click', (e) => {
  const winBtn = e.target.closest('[data-open-winner]');
  if (winBtn) {
    const cat = state.awardCategories.find((c) => c.id === winBtn.dataset.openWinner);
    if (!cat?.winner) return;
    openCongratsModal({
      modalTitle: `${cat.name} — Winner`,
      name: cat.winner.name,
      empCode: cat.winner.empCode,
      department: cat.winner.department || cat.department,
      category: cat.name,
      subtitle: formatNPR(cat.amount),
      photoUrl: cat.winner.photoUrl,
      frameStyle: cat.winner.frameStyle || cat.frameStyle || 'royal-blue',
      message: cat.winner.congratsMessage,
      nomineesHtml: renderModalNomineesHtml(cat)
    });
    return;
  }

  const nomsBtn = e.target.closest('[data-open-nominees]');
  if (nomsBtn) {
    const cat = state.awardCategories.find((c) => c.id === nomsBtn.dataset.openNominees);
    if (!cat?.nominees?.length) return;
    activeFramePayload = null;
    const dialog = document.getElementById('frame-dialog');
    dialog.classList.add('has-nominees', 'dialog-wide');
    dialog.classList.remove('dialog-narrow');
    document.getElementById('frame-dialog-title').textContent = `${cat.name} — Official Nominees`;
    document.getElementById('frame-dialog-body').innerHTML = `
      <p class="frame-modal-congrats" style="text-align:center;margin-block-end:0.9rem;">
        Official Nominees for <strong>${escapeHtml(cat.name)}</strong>. Click any nominee below to view their individual frame &amp; poster!
      </p>
      <div class="nominees-list">
        ${cat.nominees
          .map(
            (n) => `
          <button type="button" class="nominee-chip" data-modal-nom="${escapeHtml(cat.id)}::${escapeHtml(n.id)}">
            <span class="nominee-photo">
              ${n.photoUrl ? `<img src="${escapeHtml(n.photoUrl)}" alt="${escapeHtml(n.name)}" loading="lazy">` : escapeHtml(getInitials(n.name))}
            </span>
            <strong>${escapeHtml(n.name)}</strong>
            <span>${escapeHtml(n.department || cat.department)}${n.empCode ? ` • ${escapeHtml(n.empCode)}` : ''}</span>
          </button>
        `
          )
          .join('')}
      </div>
    `;
    document.getElementById('frame-confetti-btn').classList.add('hidden');
    dialog.showModal();
    return;
  }

  const nomBtn = e.target.closest('[data-open-nominee]');
  if (nomBtn) {
    const [catId, nomId] = nomBtn.dataset.openNominee.split('::');
    const cat = state.awardCategories.find((c) => c.id === catId);
    const nom = cat?.nominees?.find((n) => n.id === nomId);
    if (!nom) return;
    openCongratsModal({
      modalTitle: 'Official Award Nominee',
      name: nom.name,
      empCode: nom.empCode,
      department: nom.department || cat.department,
      category: cat.name,
      subtitle: nom.designation || '2026 Nominee',
      photoUrl: nom.photoUrl,
      frameStyle: 'silver-jubilee',
      ribbonText: 'OFFICIAL NOMINEE 2026',
      message: nom.citation || `Congratulations to ${nom.name} on being nominated for ${cat.name}!`,
      nomineesHtml: renderModalNomineesHtml(cat)
    }, false);
  }
});

document.getElementById('frame-dialog-body').addEventListener('click', (e) => {
  const nomBtn = e.target.closest('[data-modal-nom]');
  if (!nomBtn) return;
  const [catId, nomId] = nomBtn.dataset.modalNom.split('::');
  const cat = state.awardCategories.find((c) => c.id === catId);
  const nom = cat?.nominees?.find((n) => n.id === nomId);
  if (!nom) return;
  openCongratsModal({
    modalTitle: 'Official Award Nominee',
    name: nom.name,
    empCode: nom.empCode,
    department: nom.department || cat.department,
    category: cat.name,
    subtitle: nom.designation || '2026 Nominee',
    photoUrl: nom.photoUrl,
    frameStyle: 'silver-jubilee',
    ribbonText: 'OFFICIAL NOMINEE 2026',
    message: nom.citation || `Congratulations to ${nom.name} on being nominated for ${cat.name}!`,
    nomineesHtml: renderModalNomineesHtml(cat)
  }, false);
});

document.getElementById('frame-confetti-btn').addEventListener('click', () => launchConfetti());

// Long Service Awardees (71 Employees)
function renderServiceAwards() {
  const groups = state.serviceGroups || [];
  const awardees = state.serviceAwardees || [];

  if (!groups.length) {
    document.getElementById('service-groups-grid').innerHTML = '';
    document.getElementById('service-grid').innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><p>No active service award groups.</p></div>`;
    return;
  }

  if (!groups.some((g) => Number(g.years) === Number(selectedServiceYear))) {
    selectedServiceYear = groups[groups.length - 1].years;
  }

  // Group summary tabs (25 first to highlight Silver Jubilee!)
  const sortedGroups = [...groups].sort((a, b) => b.years - a.years);
  document.getElementById('service-groups-grid').innerHTML = sortedGroups
    .map((g) => {
      const cnt = awardees.filter((a) => Number(a.years) === Number(g.years)).length;
      return `
        <button type="button" class="sg-card ${Number(g.years) === Number(selectedServiceYear) ? 'is-active' : ''}" data-sg-year="${g.years}">
          <div class="sg-years">${g.years} Years</div>
          <div class="sg-item">${escapeHtml(g.awardItem)}</div>
          <div class="sg-meta">${cnt} employees • ${escapeHtml(g.start)} – ${escapeHtml(g.end)}</div>
        </button>
      `;
    })
    .join('');

  // Populate department dropdown
  const deptSel = document.getElementById('service-dept-filter');
  const depts = [...new Set(awardees.map((a) => a.department).filter(Boolean))].sort();
  const prevDept = selectedServiceDept;
  deptSel.innerHTML = `<option value="all">All Departments (${awardees.length})</option>` +
    depts.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
  deptSel.value = depts.includes(prevDept) ? prevDept : 'all';

  const q = serviceQuery.trim().toLowerCase();
  const filtered = awardees.filter((a) => {
    if (!q && Number(a.years) !== Number(selectedServiceYear)) return false;
    if (selectedServiceDept !== 'all' && a.department !== selectedServiceDept) return false;
    if (q) {
      const hay = `${a.name} ${a.empCode} ${a.department} ${a.handoverBy} ${a.years}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const grid = document.getElementById('service-grid');
  if (!filtered.length) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><p>No matching service awardees found.</p></div>`;
    return;
  }

  grid.innerHTML = filtered
    .map(
      (a) => `
    <article class="sa-card">
      <div class="sa-card-top">
        <div class="sa-avatar">
          ${a.photoUrl ? `<img src="${escapeHtml(a.photoUrl)}" alt="${escapeHtml(a.name)}" loading="lazy">` : escapeHtml(getInitials(a.name))}
        </div>
        <div style="min-inline-size:0;">
          <div class="sa-name">${escapeHtml(a.name)}</div>
          <div class="sa-dept">${escapeHtml(a.department)}</div>
          <span class="badge ${a.years >= 25 ? 'badge-gold' : 'badge-blue'} mt-1">${a.years} Years • ${escapeHtml(a.empCode)}</span>
        </div>
      </div>
      <div class="sa-meta">
        <span>📅 ${formatDate(a.anniversaryDate)}</span>
        <span>Award by: ${escapeHtml(a.handoverBy || 'Leadership')}</span>
      </div>
      <button type="button" class="btn btn-outline btn-sm" data-open-service="${escapeHtml(a.id)}">🏅 View Congrats Frame</button>
    </article>
  `
    )
    .join('');
}

document.getElementById('service-groups-grid').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-sg-year]');
  if (!btn) return;
  selectedServiceYear = Number(btn.dataset.sgYear);
  serviceQuery = '';
  document.getElementById('service-search').value = '';
  renderServiceAwards();
});

document.getElementById('service-dept-filter').addEventListener('change', (e) => {
  selectedServiceDept = e.target.value;
  renderServiceAwards();
});

document.getElementById('service-search').addEventListener('input', (e) => {
  serviceQuery = e.target.value;
  renderServiceAwards();
});

document.getElementById('service-grid').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-open-service]');
  if (!btn) return;
  const a = state.serviceAwardees.find((x) => x.id === btn.dataset.openService);
  if (!a) return;
  const group = state.serviceGroups.find((g) => Number(g.years) === Number(a.years));
  openCongratsModal({
    modalTitle: `${a.years}-Year Long Service Award`,
    name: a.name,
    empCode: a.empCode,
    department: a.department,
    category: `${a.years} Years Long Service Milestone`,
    subtitle: group?.awardItem || 'Subisu Service Recognition',
    photoUrl: a.photoUrl,
    frameStyle: a.years >= 25 ? 'trophy-gold' : (a.frameStyle || 'royal-blue'),
    ribbonText: `${a.years} YEARS OF EXCELLENCE`,
    message: a.quote || `Thank you for ${a.years} inspiring years with Subisu Limited! Handover by: ${a.handoverBy || 'Management Team'}.`
  }, a.years >= 20);
});

// Optional legacy Itinerary Timeline (safe no-op if removed from index.html)
function renderItinerary() {
  const el = document.getElementById('itinerary-list');
  if (!el) return;
  const list = state.itinerary || [];
  const filtered = list.filter((it) => {
    if (itFilter === 'awards') return /award/i.test(it.title);
    if (itFilter === 'upcoming') return it.status !== 'done';
    return true;
  });
  if (!filtered.length) {
    el.innerHTML = `<div class="empty-state"><p>No schedule items match this filter.</p></div>`;
    return;
  }
  el.innerHTML = filtered
    .map(
      (it) => `
    <div class="tl-item ${it.status === 'live' ? 'is-live' : it.status === 'done' ? 'is-done' : ''}">
      <div class="tl-time">${escapeHtml(it.time)}${it.duration ? `<span class="tl-duration">${it.duration} min</span>` : ''}</div>
      <div>
        <h3 class="tl-title">${escapeHtml(it.title)}</h3>
        <div class="tl-meta">${it.presenter ? `<span>Presenter: <strong>${escapeHtml(it.presenter)}</strong></span>` : ''}${it.team ? `<span> • Team: ${escapeHtml(it.team)}</span>` : ''}</div>
      </div>
      <div>${it.status === 'live' ? '<span class="badge badge-live"><span class="pulse-dot animate"></span>LIVE NOW</span>' : it.status === 'done' ? '<span class="badge badge-success">Completed</span>' : '<span class="badge badge-muted">Upcoming</span>'}</div>
    </div>
  `
    )
    .join('');
}

document.getElementById('it-filter-tabs')?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-it-filter]');
  if (!btn) return;
  itFilter = btn.dataset.itFilter;
  document.querySelectorAll('#it-filter-tabs .pill-tab').forEach((t) => {
    t.setAttribute('aria-selected', String(t === btn));
  });
  renderItinerary();
});

// Wishes Wall
function renderWishes() {
  const list = state.wishes || [];
  const grid = document.getElementById('wishes-grid');
  if (!list.length) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><div class="empty-icon">🎈</div><h3>Be the first to share a wish!</h3><p>Click "Post a Wish" to send congratulations to the Subisu family.</p></div>`;
    return;
  }
  grid.innerHTML = list
    .map(
      (w) => `
    <article class="wish-card">
      <p>“${escapeHtml(w.message)}”</p>
      <div class="wish-author">
        <strong>${escapeHtml(w.name)}</strong>
        <span>${escapeHtml(w.department || 'Subisu Family')} • ${formatTimeAgo(w.createdAt)}</span>
      </div>
    </article>
  `
    )
    .join('');
}

document.getElementById('open-wish-btn').addEventListener('click', () => {
  document.getElementById('wish-dialog').showModal();
});

document.getElementById('wish-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;
  try {
    await apiRequest('/api/public/wish', {
      method: 'POST',
      body: {
        name: document.getElementById('wish-name').value,
        department: document.getElementById('wish-dept').value,
        message: document.getElementById('wish-msg').value
      }
    });
    e.target.reset();
    document.getElementById('wish-dialog').close();
    showToast('Thank you! Your wish has been sent for organizer approval.', 'success', 4500);
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
  }
});

// ==================== GOOGLE AUTH & FEEDBACK STUDIO ====================
let feedbackAuthUser = null;
let feedbackExisting = null;
let feedbackAuthConfig = { enabled: false, clientId: '', requireGoogleAuth: true, allowedDomain: '' };
let gisLoadedPromise = null;
let gisRenderedClientId = '';

const OVERALL_LABELS = {
  1: '1 / 5 — Needs Improvement',
  2: '2 / 5 — Fair',
  3: '3 / 5 — Good',
  4: '4 / 5 — Very Good',
  5: '5 / 5 — Outstanding!'
};

const SUBRATE_LABELS = {
  streamRating: { 1: 'Poor', 2: 'Lagging', 3: 'Fair', 4: 'Good', 5: 'Crystal Clear' },
  programRating: { 1: 'Poor', 2: 'Needs Work', 3: 'Average', 4: 'Enjoyable', 5: 'Inspiring' },
  awardsRating: { 1: 'Needs Work', 2: 'Fair', 3: 'Good', 4: 'Great', 5: 'Fantastic' }
};

function loadGoogleIdentityScript() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (gisLoadedPromise) return gisLoadedPromise;
  gisLoadedPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Google Sign-In failed to load.')), { once: true });
      return;
    }
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Could not load Google Sign-In script.'));
    document.head.appendChild(s);
  });
  return gisLoadedPromise;
}

function updateOverallRatingLabel() {
  const form = document.getElementById('feedback-form');
  const out = document.getElementById('fb-rating-label');
  if (!form || !out) return;
  const checked = form.querySelector('input[name="rating"]:checked');
  if (checked) {
    out.textContent = OVERALL_LABELS[checked.value] || `${checked.value} / 5`;
    out.classList.add('is-active');
  } else {
    out.textContent = 'Select a rating';
    out.classList.remove('is-active');
  }
}

function updateSubrateLabels() {
  const form = document.getElementById('feedback-form');
  if (!form) return;
  for (const name of Object.keys(SUBRATE_LABELS)) {
    const checked = form.querySelector(`input[name="${name}"]:checked`);
    const labelEl = form.querySelector(`[data-subrate-label="${name}"]`);
    const clearBtn = form.querySelector(`[data-clear-subrate="${name}"]`);
    if (checked) {
      if (labelEl) labelEl.textContent = `${checked.value}/5 — ${SUBRATE_LABELS[name][checked.value]}`;
      if (clearBtn) clearBtn.classList.remove('hidden');
    } else {
      if (labelEl) labelEl.textContent = 'Optional';
      if (clearBtn) clearBtn.classList.add('hidden');
    }
  }
}

function updateCommentCharCount() {
  const ta = document.getElementById('fb-comment');
  const out = document.getElementById('fb-char-count');
  if (!ta || !out) return;
  out.textContent = `${ta.value.length} / ${ta.maxLength || 1000}`;
}

function prefillFeedbackForm(data) {
  const form = document.getElementById('feedback-form');
  if (!form || !data) return;
  if (data.rating) {
    const r = form.querySelector(`input[name="rating"][value="${data.rating}"]`);
    if (r) r.checked = true;
  }
  for (const key of ['streamRating', 'programRating', 'awardsRating']) {
    if (data[key]) {
      const r = form.querySelector(`input[name="${key}"][value="${data[key]}"]`);
      if (r) r.checked = true;
    }
  }
  if (data.name && !form.name.value) form.name.value = data.name;
  if (data.empCode && !form.empCode.value) form.empCode.value = data.empCode;
  if (data.department && !form.department.value) form.department.value = data.department;
  if (data.comment && !form.comment.value) form.comment.value = data.comment;
  updateOverallRatingLabel();
  updateSubrateLabels();
  updateCommentCharCount();
}

function showFbAuthError(msg) {
  const errEl = document.getElementById('fb-auth-error');
  if (!errEl) return;
  if (!msg) {
    errEl.textContent = '';
    errEl.classList.add('hidden');
    return;
  }
  errEl.textContent = msg;
  errEl.classList.remove('hidden');
}

function renderFeedbackAuthUI() {
  const box = document.getElementById('fb-auth-box');
  const outEl = document.getElementById('fb-auth-signedout');
  const inEl = document.getElementById('fb-auth-signedin');
  const subEl = document.getElementById('fb-auth-sub');
  const btnSlot = document.getElementById('fb-google-btn');
  const fallbackBtn = document.getElementById('fb-google-fallback-btn');
  const submitLabel = document.querySelector('#fb-submit-btn span');
  const headerBadge = document.getElementById('fb-header-badge');
  if (!box || !outEl || !inEl) return;

  const reqAuth = feedbackAuthConfig.requireGoogleAuth !== false;
  if (headerBadge) {
    headerBadge.classList.toggle('hidden', !reqAuth && !feedbackAuthConfig.enabled);
  }

  // Optional mode (admin turned off Google requirement)
  if (!reqAuth && !feedbackAuthUser) {
    box.classList.toggle('hidden', !feedbackAuthConfig.enabled);
    if (submitLabel) submitLabel.textContent = 'Submit Feedback';
    if (!feedbackAuthConfig.enabled) return;
  } else {
    box.classList.remove('hidden');
  }

  if (feedbackAuthUser) {
    box.classList.add('is-verified');
    box.classList.remove('is-attention');
    outEl.classList.add('hidden');
    inEl.classList.remove('hidden');
    showFbAuthError('');

    const av = document.getElementById('fb-user-avatar');
    if (av) {
      av.innerHTML = feedbackAuthUser.picture
        ? `<img src="${escapeHtml(feedbackAuthUser.picture)}" alt="" referrerpolicy="no-referrer">`
        : escapeHtml(getInitials(feedbackAuthUser.name || feedbackAuthUser.email));
    }
    const nm = document.getElementById('fb-user-name');
    if (nm) nm.textContent = feedbackAuthUser.name || 'Verified Participant';
    const em = document.getElementById('fb-user-email');
    if (em) {
      em.textContent = feedbackExisting
        ? `${feedbackAuthUser.email} • Previously submitted — you can update anytime`
        : feedbackAuthUser.email;
    }

    const nameInput = document.getElementById('fb-name');
    if (nameInput && !nameInput.value && feedbackAuthUser.name) {
      nameInput.value = feedbackAuthUser.name;
    }
    if (submitLabel) {
      submitLabel.textContent = feedbackExisting ? 'Update Verified Feedback' : 'Submit Verified Feedback';
    }
    return;
  }

  // Signed-out state
  box.classList.remove('is-verified');
  outEl.classList.remove('hidden');
  inEl.classList.add('hidden');
  if (submitLabel) {
    submitLabel.textContent = reqAuth ? 'Submit Verified Feedback' : 'Submit Feedback';
  }

  if (!feedbackAuthConfig.enabled) {
    if (subEl) {
      subEl.textContent = 'Google Sign-In needs a Google OAuth Client ID. Admin can configure it in Admin Studio → Settings.';
    }
    btnSlot?.classList.add('hidden');
    fallbackBtn?.classList.remove('hidden');
    return;
  }

  btnSlot?.classList.remove('hidden');
  fallbackBtn?.classList.add('hidden');
  if (subEl) {
    subEl.textContent = feedbackAuthConfig.allowedDomain
      ? `Restricted to @${feedbackAuthConfig.allowedDomain} accounts • One verified response per colleague.`
      : 'One verified response per account • Keeps celebration feedback authentic.';
  }

  // Render official Google button once per clientId
  if (gisRenderedClientId !== feedbackAuthConfig.clientId) {
    loadGoogleIdentityScript()
      .then(() => {
        if (!window.google?.accounts?.id || !btnSlot) return;
        btnSlot.innerHTML = '';
        window.google.accounts.id.initialize({
          client_id: feedbackAuthConfig.clientId,
          callback: handleGoogleCredentialResponse,
          auto_select: false,
          cancel_on_tap_outside: true
        });
        window.google.accounts.id.renderButton(btnSlot, {
          type: 'standard',
          theme: 'filled_blue',
          size: 'large',
          text: 'signin_with',
          shape: 'pill',
          logo_alignment: 'left'
        });
        gisRenderedClientId = feedbackAuthConfig.clientId;
      })
      .catch((err) => {
        showFbAuthError(err.message);
      });
  }
}

async function handleGoogleCredentialResponse(response) {
  if (!response?.credential) {
    showFbAuthError('No credential received from Google. Please try again.');
    return;
  }
  showFbAuthError('');
  try {
    const resp = await apiRequest('/api/public/auth/google', {
      method: 'POST',
      body: { credential: response.credential }
    });
    feedbackAuthUser = resp.user;
    feedbackExisting = resp.existingFeedback || null;
    renderFeedbackAuthUI();
    if (feedbackExisting) {
      prefillFeedbackForm(feedbackExisting);
      showToast('Signed in! Loaded your previous feedback so you can update it.', 'success');
    } else {
      showToast(`Signed in as ${feedbackAuthUser.name}`, 'success');
    }
  } catch (err) {
    showFbAuthError(err.message || 'Google sign-in failed.');
  }
}

async function loadFeedbackAuthState() {
  try {
    const info = await apiRequest('/api/public/auth/me');
    feedbackAuthConfig = {
      enabled: Boolean(info.enabled),
      clientId: info.clientId || '',
      requireGoogleAuth: info.requireGoogleAuth !== false,
      allowedDomain: info.allowedDomain || ''
    };
    feedbackAuthUser = info.user || null;
    feedbackExisting = info.existingFeedback || null;
    renderFeedbackAuthUI();
    if (feedbackExisting && isFirstLoad) {
      prefillFeedbackForm(feedbackExisting);
    }
  } catch {
    if (state?.feedbackAuth) {
      feedbackAuthConfig = state.feedbackAuth;
      renderFeedbackAuthUI();
    }
  }
}

document.getElementById('fb-signout-btn')?.addEventListener('click', async () => {
  try {
    await apiRequest('/api/public/auth/logout', { method: 'POST' });
  } catch {}
  try { window.google?.accounts?.id?.disableAutoSelect?.(); } catch {}
  feedbackAuthUser = null;
  feedbackExisting = null;
  gisRenderedClientId = '';
  const form = document.getElementById('feedback-form');
  if (form) {
    form.reset();
    updateOverallRatingLabel();
    updateSubrateLabels();
    updateCommentCharCount();
  }
  renderFeedbackAuthUI();
  showToast('Signed out of Google feedback.', 'success');
});

// Overall & sub-rating live interactions
document.getElementById('feedback-form')?.addEventListener('change', (e) => {
  if (e.target.name === 'rating') {
    document.getElementById('rating-error')?.classList.add('hidden');
    updateOverallRatingLabel();
  } else if (SUBRATE_LABELS[e.target.name]) {
    updateSubrateLabels();
  }
});

document.querySelectorAll('[data-clear-subrate]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const name = btn.dataset.clearSubrate;
    document.querySelectorAll(`#feedback-form input[name="${name}"]`).forEach((r) => { r.checked = false; });
    updateSubrateLabels();
  });
});

document.getElementById('fb-comment')?.addEventListener('input', updateCommentCharCount);

// Feedback Summary & Form
function renderFeedbackSummary() {
  const s = state.feedbackSummary || { count: 0, avgOverall: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };
  const avg = s.count ? Number(s.avgOverall || 0) : 0;
  document.getElementById('fb-avg-num').textContent = avg.toFixed(1);
  document.getElementById('fb-count-label').textContent = s.count
    ? `Based on ${s.count} verified response${s.count === 1 ? '' : 's'}`
    : 'Be the first to share your rating!';

  const starsFill = document.getElementById('fb-avg-stars-fill');
  const starsWrap = document.getElementById('fb-avg-stars');
  if (starsFill) starsFill.style.inlineSize = `${Math.max(0, Math.min(100, (avg / 5) * 100))}%`;
  if (starsWrap) starsWrap.setAttribute('aria-label', `${avg.toFixed(1)} out of 5 stars`);

  const setSub = (id, barId, val) => {
    const el = document.getElementById(id);
    const bar = document.getElementById(barId);
    const num = Number(val || 0);
    if (el) el.textContent = num ? `${num.toFixed(1)} / 5` : '—';
    if (bar) bar.style.inlineSize = `${num ? Math.max(0, Math.min(100, (num / 5) * 100)) : 0}%`;
  };
  setSub('fb-sub-stream', 'fb-sub-stream-bar', s.avgStream);
  setSub('fb-sub-program', 'fb-sub-program-bar', s.avgProgram);
  setSub('fb-sub-awards', 'fb-sub-awards-bar', s.avgAwards);

  const bars = [5, 4, 3, 2, 1].map((star) => {
    const cnt = s.distribution?.[star] || 0;
    const pct = s.count ? Math.round((cnt / s.count) * 100) : 0;
    return `
      <div class="dist-bar-row">
        <span>${star} ★</span>
        <div class="dist-track"><div class="dist-fill" style="inline-size:${pct}%"></div></div>
        <span class="text-muted" style="text-align:end;">${cnt}</span>
      </div>
    `;
  });
  document.getElementById('fb-dist-bars').innerHTML = bars.join('');
}

document.getElementById('feedback-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const errEl = document.getElementById('rating-error');
  const statusEl = document.getElementById('fb-status');
  const authBox = document.getElementById('fb-auth-box');

  // Check Google Sign-In requirement first
  if (feedbackAuthConfig.requireGoogleAuth !== false && !feedbackAuthUser) {
    authBox?.classList.add('is-attention');
    authBox?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const msg = feedbackAuthConfig.enabled
      ? 'Please sign in with Google above before submitting your feedback.'
      : 'Google Sign-In must be configured by Admin in Settings before feedback can be submitted.';
    showFbAuthError(msg);
    statusEl.textContent = msg;
    statusEl.style.color = 'var(--danger)';
    return;
  }
  authBox?.classList.remove('is-attention');

  const ratingInput = form.querySelector('input[name="rating"]:checked');
  if (!ratingInput) {
    errEl.classList.remove('hidden');
    form.querySelector('#star5')?.focus();
    return;
  }
  errEl.classList.add('hidden');

  const getSubVal = (name) => {
    const r = form.querySelector(`input[name="${name}"]:checked`);
    return r ? Number(r.value) : null;
  };

  const btn = document.getElementById('fb-submit-btn');
  btn.disabled = true;
  statusEl.textContent = 'Submitting...';
  statusEl.style.color = 'var(--text-muted)';

  try {
    const resp = await apiRequest('/api/public/feedback', {
      method: 'POST',
      body: {
        rating: Number(ratingInput.value),
        streamRating: getSubVal('streamRating'),
        programRating: getSubVal('programRating'),
        awardsRating: getSubVal('awardsRating'),
        name: form.name.value,
        empCode: form.empCode.value,
        department: form.department.value,
        comment: form.comment.value,
        shareAsWish: form.shareAsWish.checked
      }
    });
    if (feedbackAuthUser) {
      feedbackExisting = {
        rating: Number(ratingInput.value),
        streamRating: getSubVal('streamRating'),
        programRating: getSubVal('programRating'),
        awardsRating: getSubVal('awardsRating'),
        name: form.name.value || feedbackAuthUser.name,
        empCode: form.empCode.value,
        department: form.department.value,
        comment: form.comment.value
      };
      renderFeedbackAuthUI();
    } else {
      form.reset();
      updateOverallRatingLabel();
      updateSubrateLabels();
      updateCommentCharCount();
    }
    const baseMsg = resp.updated
      ? '✓ Your verified feedback has been updated!'
      : '✓ Thank you for your verified feedback!';
    statusEl.textContent = resp.wishQueued ? `${baseMsg} Wish queued for approval.` : baseMsg;
    statusEl.style.color = 'var(--success-ink)';
    if (resp.summary) {
      state.feedbackSummary = resp.summary;
      renderFeedbackSummary();
    }
    showToast(resp.updated ? 'Feedback updated!' : 'Thank you for sharing your feedback!', 'success');
  } catch (err) {
    statusEl.textContent = err.message;
    statusEl.style.color = 'var(--danger)';
    if (err.status === 401) {
      feedbackAuthUser = null;
      renderFeedbackAuthUI();
      showFbAuthError(err.message);
    }
  } finally {
    btn.disabled = false;
  }
});

// Load & Render Full Public State
async function loadState() {
  try {
    state = await apiRequest('/api/public/state');
    if (state.feedbackAuth) {
      feedbackAuthConfig = state.feedbackAuth;
    }
    renderChrome();
    renderLiveFeed();
    renderExecutives();
    renderAwards();
    renderServiceAwards();
    renderItinerary();
    renderWishes();
    renderFeedbackSummary();
    renderFeedbackAuthUI();
    if (isFirstLoad) {
      loadFeedbackAuthState();
    }
    isFirstLoad = false;
  } catch (err) {
    console.error('Failed to load state:', err);
    showToast('Unable to reach server. Retrying...', 'error');
  }
}

loadState();

// Live SSE real-time updates
subscribeLiveEvents({
  onConnected: ({ viewerCount }) => {
    const el = document.getElementById('viewer-count');
    if (el) el.textContent = Number(viewerCount || 1).toLocaleString();
  },
  onViewerCount: ({ viewerCount }) => {
    const el = document.getElementById('viewer-count');
    if (el) el.textContent = Number(viewerCount || 1).toLocaleString();
  },
  onReaction: ({ type, counts }) => {
    if (counts) {
      if (state) state.reactions = counts;
      for (const [k, v] of Object.entries(counts)) {
        const el = document.querySelector(`[data-count="${k}"]`);
        if (el) el.textContent = Number(v || 0).toLocaleString();
      }
    }
    spawnReactionEmoji(type);
  },
  onStateUpdate: () => {
    loadState();
  }
});

// On serverless hosts (Vercel), poll gently every 8s since SSE cannot hold open
if (/\.vercel\.app$/i.test(window.location.hostname)) {
  setInterval(() => {
    if (!document.hidden) loadState();
  }, 8000);
}
