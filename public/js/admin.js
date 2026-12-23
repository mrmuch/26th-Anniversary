/**
 * Subisu 26th Anniversary — Admin Studio Controller
 * Full control room: Live stream, Active/Inactive visibility switches,
 * Executive cards, Awards/Nominees/Winners + Image Upload + Publish Workflow,
 * 71 Service Awardees, 43 Itinerary items ("Set LIVE NOW"), Wishes, Feedback & Backup.
 */

import {
  escapeHtml,
  getInitials,
  formatNPR,
  formatDate,
  formatTimeAgo,
  apiRequest,
  uploadImageFile,
  showToast,
  subisuEmblemSvg,
  enableDialogLightDismissFallback
} from './api.js';
import { renderCongratsFrameHtml, FRAME_THEMES } from './frames.js';

let adminState = null;
let currentTab = 'overview';
let serviceFilterYear = 'all';
let serviceQuery = '';
let awardsQuery = '';
let itQuery = '';
let activePreviewPayload = null;

// Static emblems
document.getElementById('login-emblem').innerHTML = subisuEmblemSvg(46);
document.getElementById('sidebar-emblem').innerHTML = subisuEmblemSvg(36);
enableDialogLightDismissFallback();

// Close dialog helpers
document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-close-dialog]');
  if (btn) document.getElementById(btn.dataset.closeDialog)?.close();
});

const editorDialog = document.getElementById('editor-dialog');
const previewDialog = document.getElementById('preview-dialog');

function openEditor(title, html, onMount) {
  document.getElementById('editor-dialog-title').textContent = title;
  const body = document.getElementById('editor-dialog-body');
  body.innerHTML = html;
  if (onMount) onMount(body);
  editorDialog.showModal();
}

function openPreview(payload) {
  activePreviewPayload = payload;
  document.getElementById('preview-dialog-title').textContent = payload.modalTitle || 'Frame Preview';
  document.getElementById('preview-dialog-body').innerHTML = renderCongratsFrameHtml(payload);
  previewDialog.showModal();
}

/**
 * Reusable upload-only photo widget (saves into respective uploads/<folder>/)
 */
const FOLDER_LABELS = {
  'executives-photo': 'uploads/executives/photos/',
  'executives-video': 'uploads/executives/videos/',
  'nominee-photo': 'uploads/awards/nominees/',
  'winner-photo': 'uploads/awards/winners/',
  'service-photo': 'uploads/service-awardees/',
  general: 'uploads/general/'
};

function photoUploadFieldHtml(idPrefix, currentUrl, fallbackName = 'S', folder = 'general') {
  const preview = currentUrl
    ? `<img src="${escapeHtml(currentUrl)}" alt="Preview">`
    : escapeHtml(getInitials(fallbackName));
  const folderHint = FOLDER_LABELS[folder] || 'uploads/';
  return `
    <div class="field col-span-full">
      <label for="${idPrefix}-file">Upload Picture <span class="text-muted text-xs">(JPG, PNG, WEBP, GIF — max 10 MB)</span></label>
      <div class="upload-box">
        <div id="${idPrefix}-preview" class="upload-preview">${preview}</div>
        <div style="flex:1;display:flex;flex-direction:column;gap:0.35rem;min-inline-size:0;">
          <input id="${idPrefix}-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="text-xs">
          <input id="${idPrefix}-url" type="hidden" value="${escapeHtml(currentUrl || '')}">
          <span id="${idPrefix}-status" class="text-xs text-muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
            ${currentUrl ? `Saved: ${escapeHtml(currentUrl)}` : `Saves to: ${escapeHtml(folderHint)}`}
          </span>
        </div>
        <button type="button" id="${idPrefix}-clear" class="btn btn-outline btn-sm">Clear</button>
      </div>
    </div>
  `;
}

function wirePhotoUpload(container, idPrefix, folder = 'general') {
  const fileEl = container.querySelector(`#${idPrefix}-file`);
  const urlEl = container.querySelector(`#${idPrefix}-url`);
  const prevEl = container.querySelector(`#${idPrefix}-preview`);
  const statusEl = container.querySelector(`#${idPrefix}-status`);
  const clearBtn = container.querySelector(`#${idPrefix}-clear`);
  const folderHint = FOLDER_LABELS[folder] || 'uploads/';

  fileEl.addEventListener('change', async () => {
    const file = fileEl.files?.[0];
    if (!file) return;
    prevEl.textContent = '...';
    statusEl.textContent = `Uploading ${file.name}...`;
    try {
      const url = await uploadImageFile(file, folder);
      urlEl.value = url;
      prevEl.innerHTML = `<img src="${escapeHtml(url)}" alt="Uploaded preview">`;
      statusEl.textContent = `Saved: ${url}`;
      showToast(`Photo saved to ${folderHint}`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
      statusEl.textContent = err.message;
      prevEl.textContent = '!';
    }
  });

  clearBtn.addEventListener('click', () => {
    urlEl.value = '';
    fileEl.value = '';
    prevEl.textContent = '—';
    statusEl.textContent = `Saves to: ${folderHint}`;
  });
}

/**
 * Reusable upload-only video widget (saves into uploads/executives/videos/)
 */
function videoUploadFieldHtml(idPrefix, currentUrl, folder = 'executives-video') {
  const folderHint = FOLDER_LABELS[folder] || 'uploads/executives/videos/';
  const preview = currentUrl
    ? `<video src="${escapeHtml(currentUrl)}" controls playsinline style="inline-size:100%;max-block-size:12rem;border-radius:0.5rem;background:#001630;"></video>`
    : '';
  return `
    <div class="field col-span-full">
      <label for="${idPrefix}-file">Upload Video Message <span class="text-muted text-xs">(optional — MP4, WEBM, OGG, MOV — max 150 MB)</span></label>
      <div class="upload-box" style="flex-direction:column;align-items:stretch;">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <input id="${idPrefix}-file" type="file" accept="video/mp4,video/webm,video/ogg,video/quicktime,.mov" class="text-xs">
          <button type="button" id="${idPrefix}-clear" class="btn btn-outline btn-sm">Clear Video</button>
        </div>
        <input id="${idPrefix}-url" type="hidden" value="${escapeHtml(currentUrl || '')}">
        <span id="${idPrefix}-status" class="text-xs text-muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
          ${currentUrl ? `Saved: ${escapeHtml(currentUrl)}` : `Saves to: ${escapeHtml(folderHint)}`}
        </span>
        <div id="${idPrefix}-preview">${preview}</div>
      </div>
    </div>
  `;
}

function wireVideoUpload(container, idPrefix, folder = 'executives-video') {
  const fileEl = container.querySelector(`#${idPrefix}-file`);
  const urlEl = container.querySelector(`#${idPrefix}-url`);
  const prevEl = container.querySelector(`#${idPrefix}-preview`);
  const statusEl = container.querySelector(`#${idPrefix}-status`);
  const clearBtn = container.querySelector(`#${idPrefix}-clear`);
  const folderHint = FOLDER_LABELS[folder] || 'uploads/executives/videos/';

  fileEl.addEventListener('change', async () => {
    const file = fileEl.files?.[0];
    if (!file) return;
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    statusEl.textContent = `Uploading ${file.name} (${mb} MB)... please wait`;
    prevEl.innerHTML = '';
    try {
      const url = await uploadImageFile(file, folder);
      urlEl.value = url;
      statusEl.textContent = `Saved: ${url}`;
      prevEl.innerHTML = `<video src="${escapeHtml(url)}" controls playsinline style="inline-size:100%;max-block-size:12rem;border-radius:0.5rem;background:#001630;"></video>`;
      showToast(`Video saved to ${folderHint}`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
      statusEl.textContent = err.message;
    }
  });

  clearBtn.addEventListener('click', () => {
    urlEl.value = '';
    fileEl.value = '';
    prevEl.innerHTML = '';
    statusEl.textContent = `Saves to: ${folderHint}`;
  });
}

// ==================== AUTH ====================
async function checkAuth() {
  const me = await apiRequest('/api/admin/me');
  if (me.authenticated) {
    document.getElementById('login-screen').classList.add('hidden');
    document.getElementById('admin-shell').classList.remove('hidden');
    await refreshAdminState();
  } else {
    document.getElementById('login-screen').classList.remove('hidden');
    document.getElementById('admin-shell').classList.add('hidden');
  }
}

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('login-error');
  errEl.classList.add('hidden');
  try {
    await apiRequest('/api/admin/login', {
      method: 'POST',
      body: {
        username: document.getElementById('login-user').value.trim(),
        password: document.getElementById('login-pass').value
      }
    });
    document.getElementById('login-pass').value = '';
    await checkAuth();
    showToast('Welcome to Subisu Admin Studio!', 'success');
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  await apiRequest('/api/admin/logout', { method: 'POST' });
  await checkAuth();
});

// ==================== NAV ====================
const TAB_TITLES = {
  overview: 'Overview & Quick Controls',
  visibility: 'Active / Hide Visibility Controls',
  live: 'Live Feed & Stage Spotlight',
  executives: 'CEO & Executive Messages',
  awards: 'Awards, Nominees & Winners',
  service: 'Long Service Awardees (71)',
  itinerary: 'Program Itinerary & Live Cue',
  wishes: 'Wishes Wall Moderation',
  feedback: 'Virtual Participant Feedback',
  settings: 'Settings & Data Backup'
};

document.getElementById('admin-nav').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-tab]');
  if (!btn) return;
  currentTab = btn.dataset.tab;
  document.querySelectorAll('.admin-nav-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
  document.getElementById('admin-page-title').textContent = TAB_TITLES[currentTab] || 'Admin';
  document.getElementById('admin-sidebar').classList.remove('is-open');
  renderTab();
});

document.getElementById('mobile-nav-btn').addEventListener('click', () => {
  document.getElementById('admin-sidebar').classList.toggle('is-open');
});

document.getElementById('admin-refresh-btn').addEventListener('click', async () => {
  await refreshAdminState();
  showToast('Synced latest state.');
});

async function refreshAdminState() {
  try {
    adminState = await apiRequest('/api/admin/state');
    updateNavBadges();
    renderTab();
  } catch (err) {
    if (err.status === 401) {
      checkAuth();
      return;
    }
    showToast(err.message, 'error');
  }
}

function updateNavBadges() {
  const s = adminState;
  const pendingWishes = s.wishes.filter((w) => !w.active).length;
  document.getElementById('nav-cnt-exec').textContent = s.executives.length;
  document.getElementById('nav-cnt-awards').textContent = s.awardCategories.length;
  document.getElementById('nav-cnt-service').textContent = s.serviceAwardees.length;
  document.getElementById('nav-cnt-it').textContent = s.itinerary.length;
  document.getElementById('nav-cnt-wishes').textContent = pendingWishes ? `${pendingWishes} new` : s.wishes.length;
  document.getElementById('nav-cnt-fb').textContent = s.feedback.length;
  document.getElementById('admin-live-badge').textContent = `👁 ${s.liveStream.viewerCount} viewers`;
}

// ==================== TAB RENDERER ====================
function renderTab() {
  if (!adminState) return;
  const el = document.getElementById('admin-content');
  switch (currentTab) {
    case 'overview': renderOverview(el); break;
    case 'visibility': renderVisibility(el); break;
    case 'live': renderLiveTab(el); break;
    case 'executives': renderExecutivesTab(el); break;
    case 'awards': renderAwardsTab(el); break;
    case 'service': renderServiceTab(el); break;
    case 'itinerary': renderItineraryTab(el); break;
    case 'wishes': renderWishesTab(el); break;
    case 'feedback': renderFeedbackTab(el); break;
    case 'settings': renderSettingsTab(el); break;
  }
}

// 1. OVERVIEW
function renderOverview(el) {
  const s = adminState;
  const pubWinners = s.awardCategories.filter((c) => c.winner && c.winnerPublished).length;
  const totalNominees = s.awardCategories.reduce((acc, c) => acc + (c.nominees?.length || 0), 0);
  const activeService = s.serviceAwardees.filter((a) => a.active !== false).length;
  const liveIt = s.itinerary.find((i) => i.status === 'live');
  const pendingWishes = s.wishes.filter((w) => !w.active).length;

  el.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card is-live">
        <strong>${s.liveStream.viewerCount}</strong>
        <span>Active Live Viewers (${s.liveStream.connectedSseClients} connected)</span>
      </div>
      <div class="kpi-card is-gold">
        <strong>${pubWinners} / ${s.awardCategories.length}</strong>
        <span>Winners Published Live</span>
      </div>
      <div class="kpi-card">
        <strong>${totalNominees}</strong>
        <span>Nominees Uploaded</span>
      </div>
      <div class="kpi-card">
        <strong>${activeService} / ${s.serviceAwardees.length}</strong>
        <span>Service Awardees Active</span>
      </div>
      <div class="kpi-card is-success">
        <strong>${s.feedbackSummary.count ? s.feedbackSummary.avgOverall.toFixed(1) + ' ★' : '—'}</strong>
        <span>Avg Rating (${s.feedbackSummary.count} responses)</span>
      </div>
      <div class="kpi-card">
        <strong>${pendingWishes}</strong>
        <span>Wishes Awaiting Approval</span>
      </div>
    </div>

    <div class="admin-panel">
      <div class="panel-head">
        <h2>Quick Event Mode Switch</h2>
        <span class="badge badge-blue">Current: ${escapeHtml(s.meta.eventStatus)}</span>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="btn ${s.meta.eventStatus === 'upcoming' ? 'btn-primary' : 'btn-outline'}" data-ev-status="upcoming">📅 Upcoming / Countdown</button>
        <button type="button" class="btn ${s.meta.eventStatus === 'live' ? 'btn-gold' : 'btn-outline'}" data-ev-status="live">🔴 GO LIVE NOW</button>
        <button type="button" class="btn ${s.meta.eventStatus === 'tribute' ? 'btn-primary' : 'btn-outline'}" data-ev-status="tribute">🕯 Moment of Silence</button>
        <button type="button" class="btn ${s.meta.eventStatus === 'ended' ? 'btn-primary' : 'btn-outline'}" data-ev-status="ended">🎉 Celebration Ended</button>
      </div>
      <p class="text-xs text-muted mt-2" style="margin-bottom:0;">
        Switching to <strong>Moment of Silence</strong> automatically shows the dignified tribute banner for Bhotekoshi flood victims and pauses confetti/floating reactions across all 2,000 viewers.
      </p>
    </div>

    <div class="admin-panel">
      <div class="panel-head">
        <h2>Now On Stage</h2>
        <button type="button" class="btn btn-outline btn-sm" data-jump-tab="itinerary">Manage Schedule →</button>
      </div>
      <p style="margin:0;font-weight:700;color:var(--subisu-navy-900);">${liveIt ? `${escapeHtml(liveIt.time)} — ${escapeHtml(liveIt.title)}` : 'No item marked LIVE yet.'}</p>
      <p class="text-xs text-muted mt-1" style="margin-bottom:0;">${liveIt?.presenter ? `Presenter: ${escapeHtml(liveIt.presenter)} • Team: ${escapeHtml(liveIt.team)}` : 'Open Schedule to click "Set LIVE NOW" on the current program item.'}</p>
    </div>

    <div class="admin-panel">
      <div class="panel-head">
        <h2>Quick Publishing &amp; Actions</h2>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="btn btn-primary btn-sm" data-bulk-pub="nominees:true">Publish All Nominees</button>
        <button type="button" class="btn btn-gold btn-sm" data-bulk-pub="winners:true">Publish All Winners</button>
        <button type="button" class="btn btn-outline btn-sm" data-bulk-pub="both:false">Revert All to Draft</button>
        <button type="button" class="btn btn-outline btn-sm" data-clear-spotlight="1">Reset LED Stage to Welcome</button>
        <a href="/api/admin/feedback.csv" class="btn btn-outline btn-sm">⬇ Export Feedback CSV</a>
        <a href="/api/admin/awards.csv" class="btn btn-outline btn-sm">⬇ Export Awards CSV</a>
      </div>
    </div>
  `;

  el.querySelectorAll('[data-ev-status]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const status = btn.dataset.evStatus;
      await apiRequest('/api/admin/meta', {
        method: 'PATCH',
        body: {
          eventStatus: status,
          tributeBanner: { ...s.meta.tributeBanner, active: status === 'tribute' }
        }
      });
      if (status === 'live') {
        await apiRequest('/api/admin/live-stream', { method: 'PATCH', body: { isLive: true } });
      }
      showToast(`Event mode updated to: ${status}`, 'success');
      await refreshAdminState();
    });
  });

  el.querySelectorAll('[data-jump-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelector(`[data-tab="${btn.dataset.jumpTab}"]`)?.click();
    });
  });

  el.querySelectorAll('[data-bulk-pub]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const [target, val] = btn.dataset.bulkPub.split(':');
      await apiRequest('/api/admin/awards/publish-all', { method: 'POST', body: { target, value: val === 'true' } });
      showToast('Publish status updated for all categories!', 'success');
      await refreshAdminState();
    });
  });

  el.querySelector('[data-clear-spotlight]')?.addEventListener('click', async () => {
    await apiRequest('/api/admin/spotlight', { method: 'POST', body: { active: false, type: 'idle' } });
    showToast('LED Stage reset to welcome screen.');
  });
}

// 2. VISIBILITY SWITCHES (Active / Inactive for every section)
function renderVisibility(el) {
  const entries = Object.entries(adminState.sections || {});
  el.innerHTML = `
    <div class="admin-panel">
      <div class="panel-head">
        <div>
          <h2>Section Visibility Controls (Active / Hide)</h2>
          <p class="text-xs text-muted" style="margin:0.2rem 0 0;">Turn any section ON (Visible to 2,000+ virtual employees) or OFF (Hidden instantly in real time).</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn btn-primary btn-sm" id="vis-all-on">Show All</button>
          <button type="button" class="btn btn-outline btn-sm" id="vis-live-only">Live Feed Focus Mode</button>
        </div>
      </div>

      <div class="switch-grid">
        ${entries
          .map(
            ([key, info]) => `
          <div class="switch-row">
            <div>
              <strong>${escapeHtml(info.label || key)}</strong>
              <span>${info.active ? 'Visible on public portal' : 'Hidden from public portal'}</span>
            </div>
            <label class="toggle-switch">
              <input type="checkbox" data-sec-toggle="${escapeHtml(key)}" ${info.active ? 'checked' : ''} aria-label="Toggle ${escapeHtml(info.label)}">
            </label>
          </div>
        `
          )
          .join('')}
      </div>
    </div>
  `;

  el.querySelectorAll('[data-sec-toggle]').forEach((chk) => {
    chk.addEventListener('change', async () => {
      const key = chk.dataset.secToggle;
      await apiRequest('/api/admin/sections', { method: 'PATCH', body: { [key]: chk.checked } });
      showToast(`${adminState.sections[key]?.label}: ${chk.checked ? 'ACTIVE (Visible)' : 'INACTIVE (Hidden)'}`, 'success');
      await refreshAdminState();
    });
  });

  el.querySelector('#vis-all-on').addEventListener('click', async () => {
    const body = {};
    for (const k of Object.keys(adminState.sections)) {
      if (k !== 'tribute') body[k] = true;
    }
    await apiRequest('/api/admin/sections', { method: 'PATCH', body });
    showToast('All main sections are now visible!', 'success');
    await refreshAdminState();
  });

  el.querySelector('#vis-live-only').addEventListener('click', async () => {
    await apiRequest('/api/admin/sections', {
      method: 'PATCH',
      body: {
        ticker: true, tribute: false, hero: false, countdown: false, vipInfo: false,
        liveFeed: true, reactions: true, executives: false, awards: false,
        nominees: false, winners: false, serviceAwards: false, itinerary: true, wishes: false, feedback: true
      }
    });
    showToast('Switched to Live Feed Focus Mode!', 'success');
    await refreshAdminState();
  });
}

// 3. LIVE STREAM & STAGE SPOTLIGHT
function renderLiveTab(el) {
  const ls = adminState.liveStream;
  const m = adminState.meta;

  el.innerHTML = `
    <div class="admin-panel">
      <div class="panel-head">
        <h2>Live Feed Video Configuration</h2>
        <label class="toggle-switch">
          <input id="ls-active" type="checkbox" ${ls.active ? 'checked' : ''}>
          <span>Show Live Feed Section</span>
        </label>
      </div>
      <form id="ls-form" class="admin-form-grid">
        <div class="field">
          <label for="ls-type">Stream Source Type</label>
          <select id="ls-type" class="select">
            <option value="youtube" ${ls.sourceType === 'youtube' ? 'selected' : ''}>YouTube Live / Video URL</option>
            <option value="vimeo" ${ls.sourceType === 'vimeo' ? 'selected' : ''}>Vimeo Live / Event URL</option>
            <option value="facebook" ${ls.sourceType === 'facebook' ? 'selected' : ''}>Facebook Live URL</option>
            <option value="mp4" ${ls.sourceType === 'mp4' ? 'selected' : ''}>Direct MP4 / WebM URL</option>
            <option value="iframe" ${ls.sourceType === 'iframe' ? 'selected' : ''}>Custom Embed URL</option>
          </select>
        </div>
        <div class="field">
          <label for="ls-title">Stream Title</label>
          <input id="ls-title" type="text" class="input" value="${escapeHtml(ls.streamTitle)}">
        </div>
        <div class="field col-span-full">
          <label for="ls-url">Primary Live Stream URL</label>
          <input id="ls-url" type="url" class="input" placeholder="https://www.youtube.com/live/..." value="${escapeHtml(ls.url || '')}">
          <span class="hint">Leave blank to show the branded Standby slate until the stream is ready.</span>
        </div>
        <div class="field col-span-full">
          <label for="ls-backup">Backup Stream URL <span class="text-muted text-xs">(optional)</span></label>
          <input id="ls-backup" type="url" class="input" placeholder="https://..." value="${escapeHtml(ls.backupUrl || '')}">
        </div>
        <div class="field col-span-full">
          <label for="ls-subtitle">Stream Subtitle</label>
          <input id="ls-subtitle" type="text" class="input" value="${escapeHtml(ls.streamSubtitle || '')}">
        </div>
        <div class="field col-span-full">
          <label for="ls-poster">Standby Message (shown when URL is blank)</label>
          <input id="ls-poster" type="text" class="input" value="${escapeHtml(ls.posterText || '')}">
        </div>
        <div class="field">
          <label for="ls-boost">Viewer Count Display Offset</label>
          <input id="ls-boost" type="number" min="0" class="input" value="${Number(ls.currentViewerBoost || 0)}">
          <span class="hint">Added to active browser connections (e.g., if streaming simultaneously on YouTube/Zoom).</span>
        </div>
        <div class="field" style="justify-content:center;gap:0.65rem;">
          <label class="toggle-switch"><input id="ls-islive" type="checkbox" ${ls.isLive ? 'checked' : ''}><span>Mark Stream as LIVE</span></label>
          <label class="toggle-switch"><input id="ls-showvc" type="checkbox" ${ls.showViewerCount ? 'checked' : ''}><span>Show Viewer Counter</span></label>
        </div>
        <div class="col-span-full">
          <button type="submit" class="btn btn-primary">Save Live Feed Settings</button>
        </div>
      </form>
    </div>

    <div class="admin-panel">
      <div class="panel-head">
        <h2>Event Branding, Ticker &amp; Tribute Banner</h2>
      </div>
      <form id="meta-form" class="admin-form-grid">
        <div class="field col-span-full">
          <label for="meta-ticker">Announcement Ticker Text</label>
          <input id="meta-ticker" type="text" class="input" value="${escapeHtml(m.tickerText || '')}">
        </div>
        <div class="field">
          <label for="meta-tagline">Hero Tagline</label>
          <input id="meta-tagline" type="text" class="input" value="${escapeHtml(m.tagline || '')}">
        </div>
        <div class="field">
          <label for="meta-venue">Venue Name</label>
          <input id="meta-venue" type="text" class="input" value="${escapeHtml(m.venueName || '')}">
        </div>
        <div class="field">
          <label for="meta-displaydate">Display Date &amp; Time</label>
          <input id="meta-displaydate" type="text" class="input" value="${escapeHtml(m.eventDisplayDate || '')}">
        </div>
        <div class="field">
          <label for="meta-eventdate">Countdown Target (ISO)</label>
          <input id="meta-eventdate" type="text" class="input" value="${escapeHtml(m.eventDate || '')}">
        </div>
        <div class="field">
          <label for="meta-dress">Dress Code (Top 100 Card)</label>
          <input id="meta-dress" type="text" class="input" value="${escapeHtml(m.dressCode || '')}">
        </div>
        <div class="field">
          <label for="meta-reg">Registration Time</label>
          <input id="meta-reg" type="text" class="input" value="${escapeHtml(m.registrationTime || '')}">
        </div>
        <div class="field col-span-full">
          <label for="meta-vipnote">Top 100 / Virtual Access Note</label>
          <textarea id="meta-vipnote" class="textarea" style="min-block-size:4.5rem;">${escapeHtml(m.vipNote || '')}</textarea>
        </div>
        <div class="field">
          <label for="meta-trib-title">Tribute / Silence Title</label>
          <input id="meta-trib-title" type="text" class="input" value="${escapeHtml(m.tributeBanner?.title || '')}">
        </div>
        <div class="field">
          <label for="meta-trib-msg">Tribute / Silence Message</label>
          <input id="meta-trib-msg" type="text" class="input" value="${escapeHtml(m.tributeBanner?.message || '')}">
        </div>
        <div class="col-span-full">
          <button type="submit" class="btn btn-primary">Save Event Info</button>
        </div>
      </form>
    </div>

    <div class="admin-panel">
      <div class="panel-head">
        <h2>Push Custom Message to LED Stage Screen</h2>
        <a href="/stage" target="_blank" rel="noopener" class="btn btn-outline btn-sm">Open /stage ↗</a>
      </div>
      <form id="stage-msg-form" class="admin-form-grid">
        <div class="field">
          <label for="sp-title">Headline</label>
          <input id="sp-title" type="text" class="input" placeholder="e.g., Cake Cutting Ceremony!" required>
        </div>
        <div class="field">
          <label for="sp-sub">Subtitle</label>
          <input id="sp-sub" type="text" class="input" placeholder="e.g., Celebrating 26 Wonderful Years Together">
        </div>
        <div class="col-span-full flex flex-wrap gap-2">
          <button type="submit" class="btn btn-gold">📺 Push to Stage (with Confetti)</button>
          <button type="button" id="sp-reset-btn" class="btn btn-outline">Reset Stage to Welcome</button>
        </div>
      </form>
    </div>
  `;

  el.querySelector('#ls-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    await apiRequest('/api/admin/live-stream', {
      method: 'PATCH',
      body: {
        active: el.querySelector('#ls-active').checked,
        sourceType: el.querySelector('#ls-type').value,
        streamTitle: el.querySelector('#ls-title').value,
        url: el.querySelector('#ls-url').value,
        backupUrl: el.querySelector('#ls-backup').value,
        streamSubtitle: el.querySelector('#ls-subtitle').value,
        posterText: el.querySelector('#ls-poster').value,
        currentViewerBoost: Number(el.querySelector('#ls-boost').value) || 0,
        isLive: el.querySelector('#ls-islive').checked,
        showViewerCount: el.querySelector('#ls-showvc').checked
      }
    });
    showToast('Live stream settings updated for all viewers!', 'success');
    await refreshAdminState();
  });

  el.querySelector('#meta-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    await apiRequest('/api/admin/meta', {
      method: 'PATCH',
      body: {
        tickerText: el.querySelector('#meta-ticker').value,
        tagline: el.querySelector('#meta-tagline').value,
        venueName: el.querySelector('#meta-venue').value,
        eventDisplayDate: el.querySelector('#meta-displaydate').value,
        eventDate: el.querySelector('#meta-eventdate').value,
        dressCode: el.querySelector('#meta-dress').value,
        registrationTime: el.querySelector('#meta-reg').value,
        vipNote: el.querySelector('#meta-vipnote').value,
        tributeBanner: {
          title: el.querySelector('#meta-trib-title').value,
          message: el.querySelector('#meta-trib-msg').value,
          active: adminState.meta.tributeBanner?.active || false
        }
      }
    });
    showToast('Event branding updated!', 'success');
    await refreshAdminState();
  });

  el.querySelector('#stage-msg-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    await apiRequest('/api/admin/spotlight', {
      method: 'POST',
      body: {
        active: true,
        type: 'message',
        title: el.querySelector('#sp-title').value,
        subtitle: el.querySelector('#sp-sub').value,
        showConfetti: true
      }
    });
    showToast('Message pushed to LED Stage!', 'success');
  });

  el.querySelector('#sp-reset-btn').addEventListener('click', async () => {
    await apiRequest('/api/admin/spotlight', { method: 'POST', body: { active: false, type: 'idle' } });
    showToast('Stage reset to welcome slate.');
  });
}

// 4. EXECUTIVES CRUD
function renderExecutivesTab(el) {
  el.innerHTML = `
    <div class="admin-panel">
      <div class="panel-head">
        <div>
          <h2>CEO &amp; Executive Message Cards</h2>
          <p class="text-xs text-muted" style="margin:0.2rem 0 0;">Upload executive portraits, edit wishes, and toggle Active/Inactive visibility individually.</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="add-exec-btn">+ Add Executive</button>
      </div>
      <div class="switch-grid" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr));">
        ${adminState.executives
          .map(
            (ex) => `
          <div class="mini-box" style="${ex.active ? '' : 'opacity:0.6;border-style:dashed;'}">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2" style="min-inline-size:0;">
                <div class="mini-avatar" style="inline-size:3rem;block-size:3rem;">
                  ${ex.photoUrl ? `<img src="${escapeHtml(ex.photoUrl)}" alt="${escapeHtml(ex.name)}">` : escapeHtml(getInitials(ex.name))}
                </div>
                <div style="min-inline-size:0;">
                  <strong style="display:block;color:var(--subisu-navy-900);">${escapeHtml(ex.name)}</strong>
                  <span class="text-xs text-muted">${escapeHtml(ex.role)}</span>
                  ${ex.videoUrl ? `<div class="mt-1"><span class="badge ${ex.videoActive !== false ? 'badge-gold' : 'badge-muted'}">▶ Video ${ex.videoActive !== false ? 'Active' : 'Hidden'}</span></div>` : ''}
                </div>
              </div>
              <label class="toggle-switch" title="Active / Hide">
                <input type="checkbox" data-exec-active="${escapeHtml(ex.id)}" ${ex.active ? 'checked' : ''}>
              </label>
            </div>
            <p class="text-xs text-muted mt-2" style="margin-bottom:0.7rem;">“${escapeHtml(ex.shortQuote)}”</p>
            <div class="flex flex-wrap gap-1">
              <button type="button" class="btn btn-outline btn-sm" data-exec-edit="${escapeHtml(ex.id)}">Edit / Photo</button>
              <button type="button" class="btn btn-gold btn-sm" data-exec-stage="${escapeHtml(ex.id)}">📺 Stage</button>
              <button type="button" class="btn btn-danger btn-sm" data-exec-del="${escapeHtml(ex.id)}">Delete</button>
            </div>
          </div>
        `
          )
          .join('')}
      </div>
    </div>
  `;

  el.querySelector('#add-exec-btn').addEventListener('click', () => openExecEditor(null));
  el.querySelectorAll('[data-exec-active]').forEach((chk) => {
    chk.addEventListener('change', async () => {
      await apiRequest(`/api/admin/executives/${chk.dataset.execActive}`, { method: 'PATCH', body: { active: chk.checked } });
      showToast(chk.checked ? 'Executive card visible.' : 'Executive card hidden.');
      await refreshAdminState();
    });
  });
  el.querySelectorAll('[data-exec-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ex = adminState.executives.find((x) => x.id === btn.dataset.execEdit);
      if (ex) openExecEditor(ex);
    });
  });
  el.querySelectorAll('[data-exec-stage]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await apiRequest('/api/admin/spotlight', {
        method: 'POST',
        body: { active: true, type: 'executive', targetId: btn.dataset.execStage, showConfetti: false }
      });
      showToast('Executive spotlighted on LED Stage!', 'success');
    });
  });
  el.querySelectorAll('[data-exec-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this executive message card?')) return;
      await apiRequest(`/api/admin/executives/${btn.dataset.execDel}`, { method: 'DELETE' });
      showToast('Executive removed.');
      await refreshAdminState();
    });
  });
}

function openExecEditor(ex) {
  const isNew = !ex;
  const v = ex || { name: '', role: '', department: 'Executive Leadership', tagline: '', shortQuote: '', fullMessage: '', photoUrl: '', videoUrl: '', videoActive: true, accent: 'blue', order: adminState.executives.length + 1, active: true };
  openEditor(
    isNew ? 'Add Executive Message' : `Edit ${v.name}`,
    `<form id="exec-edit-form" class="admin-form-grid">
      ${photoUploadFieldHtml('ex-ph', v.photoUrl, v.name || 'EX', 'executives-photo')}
      <div class="field"><label for="ex-name">Full Name *</label><input id="ex-name" class="input" required value="${escapeHtml(v.name)}"></div>
      <div class="field"><label for="ex-role">Title / Role *</label><input id="ex-role" class="input" required value="${escapeHtml(v.role)}"></div>
      <div class="field"><label for="ex-dept">Department / Board</label><input id="ex-dept" class="input" value="${escapeHtml(v.department)}"></div>
      <div class="field"><label for="ex-accent">Card Accent</label>
        <select id="ex-accent" class="select">
          <option value="gold" ${v.accent === 'gold' ? 'selected' : ''}>Royal Gold</option>
          <option value="blue" ${v.accent === 'blue' ? 'selected' : ''}>Subisu Blue</option>
          <option value="cyan" ${v.accent === 'cyan' ? 'selected' : ''}>Sky Blue</option>
          <option value="navy" ${v.accent === 'navy' ? 'selected' : ''}>Deep Navy</option>
        </select>
      </div>
      <div class="field"><label for="ex-order">Display Order</label><input id="ex-order" type="number" class="input" value="${Number(v.order || 1)}"></div>
      <div class="field" style="justify-content:center;"><label class="toggle-switch"><input id="ex-active" type="checkbox" ${v.active !== false ? 'checked' : ''}><span>Active (Visible)</span></label></div>
      <div class="field col-span-full"><label for="ex-tagline">Headline Tagline</label><input id="ex-tagline" class="input" value="${escapeHtml(v.tagline)}"></div>
      ${videoUploadFieldHtml('ex-vid', v.videoUrl || '', 'executives-video')}
      <div class="col-span-full" style="margin-block-start:-0.35rem;">
        <label class="toggle-switch"><input id="ex-video-active" type="checkbox" ${v.videoActive !== false ? 'checked' : ''}><span>Show Video Message button on public card (Active / Hide)</span></label>
      </div>
      <div class="field col-span-full"><label for="ex-quote">Card Short Quote</label><textarea id="ex-quote" class="textarea" style="min-block-size:4.2rem;">${escapeHtml(v.shortQuote)}</textarea></div>
      <div class="field col-span-full"><label for="ex-full">Full Message (opens in modal)</label><textarea id="ex-full" class="textarea" style="min-block-size:9rem;">${escapeHtml(v.fullMessage)}</textarea></div>
      <div class="col-span-full flex justify-between gap-2">
        <button type="button" class="btn btn-outline" data-close-dialog="editor-dialog">Cancel</button>
        <button type="submit" class="btn btn-primary">Save Executive Card</button>
      </div>
    </form>`,
    (body) => {
      wirePhotoUpload(body, 'ex-ph', 'executives-photo');
      wireVideoUpload(body, 'ex-vid', 'executives-video');
      body.querySelector('#exec-edit-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = {
          name: body.querySelector('#ex-name').value.trim(),
          role: body.querySelector('#ex-role').value.trim(),
          department: body.querySelector('#ex-dept').value.trim(),
          accent: body.querySelector('#ex-accent').value,
          order: Number(body.querySelector('#ex-order').value) || 1,
          active: body.querySelector('#ex-active').checked,
          tagline: body.querySelector('#ex-tagline').value.trim(),
          shortQuote: body.querySelector('#ex-quote').value.trim(),
          fullMessage: body.querySelector('#ex-full').value.trim(),
          photoUrl: body.querySelector('#ex-ph-url').value.trim(),
          videoUrl: body.querySelector('#ex-vid-url').value.trim(),
          videoActive: body.querySelector('#ex-video-active').checked
        };
        if (isNew) await apiRequest('/api/admin/executives', { method: 'POST', body: payload });
        else await apiRequest(`/api/admin/executives/${ex.id}`, { method: 'PATCH', body: payload });
        editorDialog.close();
        showToast('Executive message saved!', 'success');
        await refreshAdminState();
      });
    }
  );
}

// 5. AWARDS, NOMINEES & WINNERS (Draft -> Publish Workflow)
function renderAwardsTab(el) {
  const q = awardsQuery.trim().toLowerCase();
  const list = adminState.awardCategories.filter((c) => {
    if (!q) return true;
    return `${c.name} ${c.department} ${c.winner?.name || ''} ${(c.nominees || []).map((n) => n.name).join(' ')}`.toLowerCase().includes(q);
  });

  el.innerHTML = `
    <div class="admin-panel">
      <div class="panel-head">
        <div>
          <h2>Award Categories, Nominees &amp; Framed Winners</h2>
          <p class="text-xs text-muted" style="margin:0.2rem 0 0;">Upload nominees &amp; winners privately in <strong>Draft</strong> mode, then flip <strong>Publish</strong> to reveal live to all 2,000+ viewers!</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn btn-primary btn-sm" id="add-cat-btn">+ Add Category</button>
          <button type="button" class="btn btn-outline btn-sm" id="pub-all-nom">Publish All Nominees</button>
          <button type="button" class="btn btn-gold btn-sm" id="pub-all-win">Publish All Winners</button>
        </div>
      </div>

      <div class="search-box" style="margin-block-end:1rem;max-inline-size:24rem;">
        <span class="search-glyph" aria-hidden="true">🔍</span>
        <input id="admin-awards-search" type="search" class="input" placeholder="Filter categories, nominees, winners..." value="${escapeHtml(awardsQuery)}">
      </div>

      <div class="admin-award-list">
        ${list
          .map((c) => {
            const win = c.winner;
            const noms = c.nominees || [];
            return `
          <div class="admin-award-card ${c.active ? '' : 'is-inactive'}">
            <div class="admin-award-head">
              <div>
                <div class="flex flex-wrap items-center gap-1">
                  <span class="badge badge-blue">#${c.order}</span>
                  <span class="badge badge-gold">${formatNPR(c.amount)}</span>
                  <strong style="color:var(--subisu-navy-900);">${escapeHtml(c.name)}</strong>
                </div>
                <div class="text-xs text-muted mt-1">${escapeHtml(c.department)} • Presenter: ${escapeHtml(c.presenter || '—')} ${c.scheduleTime ? `• ${escapeHtml(c.scheduleTime)}` : ''}</div>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <label class="toggle-switch" title="Show/Hide category on public site">
                  <input type="checkbox" data-cat-active="${escapeHtml(c.id)}" ${c.active ? 'checked' : ''}>
                  <span>Active</span>
                </label>
                <button type="button" class="btn btn-outline btn-sm" data-edit-cat="${escapeHtml(c.id)}">Edit</button>
                <button type="button" class="btn btn-danger btn-sm" data-del-cat="${escapeHtml(c.id)}">Del</button>
              </div>
            </div>

            <div class="admin-award-body">
              <!-- Nominees Pane -->
              <div class="mini-box">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <strong class="text-sm" style="color:var(--subisu-navy-900);">Nominees (${noms.length})</strong>
                  <div class="flex items-center gap-2">
                    <label class="toggle-switch is-success">
                      <input type="checkbox" data-cat-pubnom="${escapeHtml(c.id)}" ${c.nomineesPublished ? 'checked' : ''}>
                      <span>${c.nomineesPublished ? 'Published' : 'Draft'}</span>
                    </label>
                    <button type="button" class="btn btn-primary btn-sm" data-add-nom="${escapeHtml(c.id)}">+ Add</button>
                  </div>
                </div>
                ${noms.length
                  ? noms
                      .map(
                        (n) => `
                    <div class="mini-person-row ${n.active === false ? 'is-inactive' : ''}">
                      <div class="flex items-center gap-2" style="min-inline-size:0;">
                        <div class="mini-avatar">${n.photoUrl ? `<img src="${escapeHtml(n.photoUrl)}" alt="">` : escapeHtml(getInitials(n.name))}</div>
                        <div style="min-inline-size:0;">
                          <div class="text-xs font-bold">${escapeHtml(n.name)} ${n.empCode ? `<span class="text-muted">(${escapeHtml(n.empCode)})</span>` : ''}</div>
                          <div class="text-xs text-muted">${escapeHtml(n.department || c.department)}</div>
                        </div>
                      </div>
                      <div class="flex items-center gap-1">
                        <label class="toggle-switch" title="Active/Hide nominee"><input type="checkbox" data-nom-active="${escapeHtml(c.id)}::${escapeHtml(n.id)}" ${n.active !== false ? 'checked' : ''}></label>
                        <button type="button" class="btn btn-gold btn-sm" title="Crown as Winner" data-make-win="${escapeHtml(c.id)}::${escapeHtml(n.id)}">👑</button>
                        <button type="button" class="btn btn-outline btn-sm" data-edit-nom="${escapeHtml(c.id)}::${escapeHtml(n.id)}">Edit</button>
                        <button type="button" class="btn btn-danger btn-sm" data-del-nom="${escapeHtml(c.id)}::${escapeHtml(n.id)}">×</button>
                      </div>
                    </div>
                  `
                      )
                      .join('')
                  : `<p class="text-xs text-muted mt-2" style="margin-bottom:0;">No nominees uploaded yet.</p>`}
              </div>

              <!-- Winner Pane -->
              <div class="mini-box">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <strong class="text-sm" style="color:var(--subisu-navy-900);">🏆 Winner Frame</strong>
                  <div class="flex items-center gap-2">
                    <label class="toggle-switch is-gold">
                      <input type="checkbox" data-cat-pubwin="${escapeHtml(c.id)}" ${c.winnerPublished ? 'checked' : ''}>
                      <span>${c.winnerPublished ? 'Published Live' : 'Draft'}</span>
                    </label>
                    <button type="button" class="btn btn-gold btn-sm" data-edit-win="${escapeHtml(c.id)}">${win ? 'Change / Frame' : '👑 Select Winner'}</button>
                  </div>
                </div>
                ${win
                  ? `
                  <div class="mt-2">
                    <span class="badge ${c.winnerPublished ? 'badge-success' : 'badge-warn'}">
                      ${c.winnerPublished ? '● Live on Public Portal' : '⚠ Draft — hidden from Public Portal (toggle ON to publish)'}
                    </span>
                  </div>
                  <div class="mini-person-row mt-1">
                    <div class="flex items-center gap-2" style="min-inline-size:0;flex:1;">
                      <div class="mini-avatar" style="border:2px solid var(--gold-400);">${win.photoUrl ? `<img src="${escapeHtml(win.photoUrl)}" alt="">` : escapeHtml(getInitials(win.name))}</div>
                      <div style="min-inline-size:0;">
                        <div class="text-sm font-bold">${escapeHtml(win.name)}</div>
                        <div class="text-xs text-muted">${escapeHtml(win.department || c.department)} • Frame: ${escapeHtml(win.frameStyle)}</div>
                      </div>
                    </div>
                    <div class="flex items-center gap-1" style="flex-shrink:0;">
                      <button type="button" class="btn btn-outline btn-sm" data-prev-win="${escapeHtml(c.id)}">Preview</button>
                      <button type="button" class="btn btn-primary btn-sm" data-stage-win="${escapeHtml(c.id)}">Stage</button>
                      <button type="button" class="btn btn-danger btn-sm" data-del-win="${escapeHtml(c.id)}" aria-label="Remove winner">×</button>
                    </div>
                  </div>
                `
                  : `<p class="text-xs text-muted mt-2" style="margin-bottom:0;">No winner selected yet. Click "+ Set Winner" or click 👑 on any nominee.</p>`}
              </div>
            </div>
          </div>
        `;
          })
          .join('')}
      </div>
    </div>
  `;

  el.querySelector('#admin-awards-search').addEventListener('input', (e) => {
    awardsQuery = e.target.value;
    renderAwardsTab(el);
  });
  el.querySelector('#add-cat-btn').addEventListener('click', () => openCategoryEditor(null));
  el.querySelector('#pub-all-nom').addEventListener('click', async () => {
    await apiRequest('/api/admin/awards/publish-all', { method: 'POST', body: { target: 'nominees', value: true } });
    showToast('All nominees published!', 'success');
    await refreshAdminState();
  });
  el.querySelector('#pub-all-win').addEventListener('click', async () => {
    if (!confirm('Publish ALL winners live to the virtual audience?')) return;
    await apiRequest('/api/admin/awards/publish-all', { method: 'POST', body: { target: 'winners', value: true } });
    showToast('All winners published live!', 'success');
    await refreshAdminState();
  });

  el.querySelectorAll('[data-cat-active]').forEach((chk) => {
    chk.addEventListener('change', async () => {
      await apiRequest(`/api/admin/awards/${chk.dataset.catActive}`, { method: 'PATCH', body: { active: chk.checked } });
      showToast(chk.checked ? 'Category active.' : 'Category hidden.');
      await refreshAdminState();
    });
  });
  el.querySelectorAll('[data-cat-pubnom]').forEach((chk) => {
    chk.addEventListener('change', async () => {
      await apiRequest(`/api/admin/awards/${chk.dataset.catPubnom}`, { method: 'PATCH', body: { nomineesPublished: chk.checked } });
      showToast(chk.checked ? 'Nominees published live!' : 'Nominees moved to Draft.', 'success');
      await refreshAdminState();
    });
  });
  el.querySelectorAll('[data-cat-pubwin]').forEach((chk) => {
    chk.addEventListener('change', async () => {
      await apiRequest(`/api/admin/awards/${chk.dataset.catPubwin}`, { method: 'PATCH', body: { winnerPublished: chk.checked } });
      showToast(chk.checked ? '🏆 Winner PUBLISHED LIVE!' : 'Winner moved to Draft.', 'success');
      await refreshAdminState();
    });
  });
  el.querySelectorAll('[data-edit-cat]').forEach((btn) => {
    btn.addEventListener('click', () => openCategoryEditor(adminState.awardCategories.find((c) => c.id === btn.dataset.editCat)));
  });
  el.querySelectorAll('[data-del-cat]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this award category?')) return;
      await apiRequest(`/api/admin/awards/${btn.dataset.delCat}`, { method: 'DELETE' });
      await refreshAdminState();
    });
  });
  el.querySelectorAll('[data-add-nom]').forEach((btn) => {
    btn.addEventListener('click', () => openNomineeEditor(adminState.awardCategories.find((c) => c.id === btn.dataset.addNom), null));
  });
  el.querySelectorAll('[data-edit-nom]').forEach((btn) => {
    const [cid, nid] = btn.dataset.editNom.split('::');
    btn.addEventListener('click', () => {
      const cat = adminState.awardCategories.find((c) => c.id === cid);
      const nom = cat?.nominees?.find((n) => n.id === nid);
      if (cat && nom) openNomineeEditor(cat, nom);
    });
  });
  el.querySelectorAll('[data-nom-active]').forEach((chk) => {
    const [cid, nid] = chk.dataset.nomActive.split('::');
    chk.addEventListener('change', async () => {
      await apiRequest(`/api/admin/awards/${cid}/nominees/${nid}`, { method: 'PATCH', body: { active: chk.checked } });
      await refreshAdminState();
    });
  });
  el.querySelectorAll('[data-del-nom]').forEach((btn) => {
    const [cid, nid] = btn.dataset.delNom.split('::');
    btn.addEventListener('click', async () => {
      await apiRequest(`/api/admin/awards/${cid}/nominees/${nid}`, { method: 'DELETE' });
      await refreshAdminState();
    });
  });
  el.querySelectorAll('[data-make-win]').forEach((btn) => {
    const [cid, nid] = btn.dataset.makeWin.split('::');
    btn.addEventListener('click', () => {
      const cat = adminState.awardCategories.find((c) => c.id === cid);
      const nom = cat?.nominees?.find((n) => n.id === nid);
      if (cat && nom) openWinnerEditor(cat, nom);
    });
  });
  el.querySelectorAll('[data-edit-win]').forEach((btn) => {
    btn.addEventListener('click', () => openWinnerEditor(adminState.awardCategories.find((c) => c.id === btn.dataset.editWin)));
  });
  el.querySelectorAll('[data-del-win]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Clear winner for this category?')) return;
      await apiRequest(`/api/admin/awards/${btn.dataset.delWin}/winner`, { method: 'DELETE' });
      await refreshAdminState();
    });
  });
  el.querySelectorAll('[data-prev-win]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cat = adminState.awardCategories.find((c) => c.id === btn.dataset.prevWin);
      if (!cat?.winner) return;
      openPreview({
        modalTitle: 'Winner Frame Preview',
        name: cat.winner.name,
        empCode: cat.winner.empCode,
        department: cat.winner.department || cat.department,
        category: cat.name,
        subtitle: formatNPR(cat.amount),
        photoUrl: cat.winner.photoUrl,
        frameStyle: cat.winner.frameStyle || cat.frameStyle
      });
    });
  });
  el.querySelectorAll('[data-stage-win]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const cat = adminState.awardCategories.find((c) => c.id === btn.dataset.stageWin);
      if (!cat?.winner) return;
      if (!cat.winnerPublished) {
        if (!confirm('This winner is still in DRAFT. Publish live AND spotlight on LED stage?')) return;
        await apiRequest(`/api/admin/awards/${cat.id}`, { method: 'PATCH', body: { winnerPublished: true } });
      }
      await apiRequest('/api/admin/spotlight', {
        method: 'POST',
        body: { active: true, type: 'winner', categoryId: cat.id, frameStyle: cat.winner.frameStyle || cat.frameStyle, showConfetti: true }
      });
      showToast('🎉 Winner spotlighted on LED Stage with Confetti!', 'success');
      await refreshAdminState();
    });
  });
}

function openCategoryEditor(cat) {
  const isNew = !cat;
  const v = cat || { name: '', department: '', amount: 15000, presenter: '', scheduleTime: '', tier: 'excellence', frameStyle: 'royal-blue', order: adminState.awardCategories.length + 1, active: true };
  openEditor(
    isNew ? 'Add Award Category' : 'Edit Award Category',
    `<form id="cat-form" class="admin-form-grid">
      <div class="field col-span-full"><label for="c-name">Category Name *</label><input id="c-name" class="input" required value="${escapeHtml(v.name)}"></div>
      <div class="field"><label for="c-dept">Department / Region</label><input id="c-dept" class="input" value="${escapeHtml(v.department)}"></div>
      <div class="field"><label for="c-amt">Winning Amount (NPR)</label><input id="c-amt" type="number" min="0" class="input" value="${Number(v.amount || 0)}"></div>
      <div class="field"><label for="c-pres">Presenter</label><input id="c-pres" class="input" value="${escapeHtml(v.presenter || '')}"></div>
      <div class="field"><label for="c-time">Schedule Slot</label><input id="c-time" class="input" value="${escapeHtml(v.scheduleTime || '')}"></div>
      <div class="field"><label for="c-tier">Tier</label>
        <select id="c-tier" class="select">
          <option value="excellence" ${v.tier === 'excellence' ? 'selected' : ''}>Excellence (NPR 15,000)</option>
          <option value="premier" ${v.tier === 'premier' ? 'selected' : ''}>Premier (Partner / Branch)</option>
          <option value="grand" ${v.tier === 'grand' ? 'selected' : ''}>Grand Honor (NPR 50,000)</option>
        </select>
      </div>
      <div class="field"><label for="c-frame">Default Congrats Frame</label>
        <select id="c-frame" class="select">
          ${Object.values(FRAME_THEMES).map((f) => `<option value="${f.id}" ${v.frameStyle === f.id ? 'selected' : ''}>${f.label}</option>`).join('')}
        </select>
      </div>
      <div class="field"><label for="c-order">Display Order</label><input id="c-order" type="number" class="input" value="${Number(v.order || 1)}"></div>
      <div class="field" style="justify-content:center;"><label class="toggle-switch"><input id="c-active" type="checkbox" ${v.active !== false ? 'checked' : ''}><span>Active (Visible)</span></label></div>
      <div class="col-span-full flex justify-between gap-2">
        <button type="button" class="btn btn-outline" data-close-dialog="editor-dialog">Cancel</button>
        <button type="submit" class="btn btn-primary">Save Category</button>
      </div>
    </form>`,
    (body) => {
      body.querySelector('#cat-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = {
          name: body.querySelector('#c-name').value.trim(),
          department: body.querySelector('#c-dept').value.trim(),
          amount: Number(body.querySelector('#c-amt').value) || 0,
          presenter: body.querySelector('#c-pres').value.trim(),
          scheduleTime: body.querySelector('#c-time').value.trim(),
          tier: body.querySelector('#c-tier').value,
          frameStyle: body.querySelector('#c-frame').value,
          order: Number(body.querySelector('#c-order').value) || 1,
          active: body.querySelector('#c-active').checked
        };
        if (isNew) await apiRequest('/api/admin/awards', { method: 'POST', body: payload });
        else await apiRequest(`/api/admin/awards/${cat.id}`, { method: 'PATCH', body: payload });
        editorDialog.close();
        showToast('Category saved!', 'success');
        await refreshAdminState();
      });
    }
  );
}

function openNomineeEditor(cat, nom) {
  const isNew = !nom;
  const v = nom || { name: '', empCode: '', department: cat.department, designation: '', photoUrl: '', citation: '', active: true };
  openEditor(
    isNew ? `Add Nominee — ${cat.name}` : `Edit Nominee — ${v.name}`,
    `<form id="nom-form" class="admin-form-grid">
      ${photoUploadFieldHtml('nom-ph', v.photoUrl, v.name || 'NM', 'nominee-photo')}
      <div class="field"><label for="n-name">Employee Name *</label><input id="n-name" class="input" required value="${escapeHtml(v.name)}"></div>
      <div class="field"><label for="n-code">Employee ID</label><input id="n-code" class="input" value="${escapeHtml(v.empCode || '')}" placeholder="e.g., E06031"></div>
      <div class="field"><label for="n-dept">Department</label><input id="n-dept" class="input" value="${escapeHtml(v.department || cat.department)}"></div>
      <div class="field"><label for="n-desig">Designation</label><input id="n-desig" class="input" value="${escapeHtml(v.designation || '')}"></div>
      <div class="field col-span-full"><label for="n-cit">Citation / Achievement</label><textarea id="n-cit" class="textarea" style="min-block-size:4.5rem;">${escapeHtml(v.citation || '')}</textarea></div>
      <div class="col-span-full"><label class="toggle-switch"><input id="n-active" type="checkbox" ${v.active !== false ? 'checked' : ''}><span>Active (Visible when Nominees are Published)</span></label></div>
      <div class="col-span-full flex justify-between gap-2">
        <button type="button" class="btn btn-outline" data-close-dialog="editor-dialog">Cancel</button>
        <button type="submit" class="btn btn-primary">Save Nominee</button>
      </div>
    </form>`,
    (body) => {
      wirePhotoUpload(body, 'nom-ph', 'nominee-photo');
      body.querySelector('#nom-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = {
          name: body.querySelector('#n-name').value.trim(),
          empCode: body.querySelector('#n-code').value.trim(),
          department: body.querySelector('#n-dept').value.trim(),
          designation: body.querySelector('#n-desig').value.trim(),
          citation: body.querySelector('#n-cit').value.trim(),
          photoUrl: body.querySelector('#nom-ph-url').value.trim(),
          active: body.querySelector('#n-active').checked
        };
        if (isNew) await apiRequest(`/api/admin/awards/${cat.id}/nominees`, { method: 'POST', body: payload });
        else await apiRequest(`/api/admin/awards/${cat.id}/nominees/${nom.id}`, { method: 'PATCH', body: payload });
        editorDialog.close();
        showToast('Nominee saved!', 'success');
        await refreshAdminState();
      });
    }
  );
}

function openWinnerEditor(cat, seedFromNom = null) {
  const nominees = cat.nominees || [];
  if (!nominees.length) {
    openEditor(
      `Select Winner — ${cat.name}`,
      `<div class="empty-state">
        <div class="empty-icon">🌟</div>
        <h3>No Nominees Added Yet</h3>
        <p>Please add nominees (with their photo, Employee ID, and department) first, then select the winner from the nominees list.</p>
        <div class="mt-3">
          <button type="button" class="btn btn-primary" id="win-add-nom-first">+ Add First Nominee</button>
        </div>
      </div>`,
      (body) => {
        body.querySelector('#win-add-nom-first').addEventListener('click', () => {
          editorDialog.close();
          openNomineeEditor(cat, null);
        });
      }
    );
    return;
  }

  let selectedNom =
    seedFromNom ||
    nominees.find((n) => n.id === cat.winner?.nomineeId) ||
    nominees.find((n) => n.name === cat.winner?.name && n.empCode === cat.winner?.empCode) ||
    nominees[0];

  const initialFrame = cat.winner?.frameStyle || cat.frameStyle || 'royal-blue';
  const initialMsg =
    seedFromNom
      ? `Heartiest Congratulations to ${seedFromNom.name} on winning ${cat.name}!`
      : cat.winner?.congratsMessage || `Heartiest Congratulations to ${selectedNom.name} on winning ${cat.name}!`;

  const renderSelectedCard = (n) => `
    <div class="nom-selected-card">
      <div class="mini-avatar" style="inline-size:3.6rem;block-size:3.6rem;border:2.5px solid var(--gold-400);">
        ${n.photoUrl ? `<img src="${escapeHtml(n.photoUrl)}" alt="${escapeHtml(n.name)}">` : escapeHtml(getInitials(n.name))}
      </div>
      <div style="min-inline-size:0;flex:1;">
        <div class="badge badge-gold">👑 Selected Winner</div>
        <strong style="display:block;font-size:1.05rem;color:var(--subisu-navy-900);margin-block-start:0.2rem;">${escapeHtml(n.name)}</strong>
        <div class="text-xs text-muted">${escapeHtml(n.department || cat.department)}${n.empCode ? ` • ID: ${escapeHtml(n.empCode)}` : ''}${n.designation ? ` • ${escapeHtml(n.designation)}` : ''}</div>
      </div>
    </div>
  `;

  openEditor(
    `Select Winner from Nominees — ${cat.name}`,
    `<form id="win-form" class="admin-form-grid">
      <div class="field col-span-full">
        <label>Select Winner from Nominees (${nominees.length}) *</label>
        <div class="nom-picker-grid" role="radiogroup" aria-label="Select winner from nominees">
          ${nominees
            .map(
              (n) => `
            <button type="button" class="nom-picker-card ${n.id === selectedNom.id ? 'is-selected' : ''}" data-pick-nom="${escapeHtml(n.id)}" role="radio" aria-checked="${n.id === selectedNom.id}">
              <span class="mini-avatar" style="inline-size:3rem;block-size:3rem;">
                ${n.photoUrl ? `<img src="${escapeHtml(n.photoUrl)}" alt="${escapeHtml(n.name)}">` : escapeHtml(getInitials(n.name))}
              </span>
              <span style="min-inline-size:0;text-align:left;">
                <strong style="display:block;font-size:0.86rem;color:var(--subisu-navy-900);line-height:1.25;">${escapeHtml(n.name)}</strong>
                <span class="text-xs text-muted">${escapeHtml(n.department || cat.department)}${n.empCode ? ` • ${escapeHtml(n.empCode)}` : ''}</span>
              </span>
              <span class="nom-check" aria-hidden="true">✓</span>
            </button>
          `
            )
            .join('')}
        </div>
        <span class="hint">All winner information (name, ID, department, designation &amp; photo) is automatically pulled and kept in sync with the selected nominee.</span>
      </div>

      <div class="col-span-full" id="win-selected-preview">
        ${renderSelectedCard(selectedNom)}
      </div>

      <div class="field col-span-full">
        <label for="w-frame">Congratulation Picture Frame</label>
        <select id="w-frame" class="select">
          ${Object.values(FRAME_THEMES).map((f) => `<option value="${f.id}" ${initialFrame === f.id ? 'selected' : ''}>${f.label}</option>`).join('')}
        </select>
      </div>

      <div class="field col-span-full">
        <label for="w-msg">Congratulations Message</label>
        <textarea id="w-msg" class="textarea" style="min-block-size:4.5rem;">${escapeHtml(initialMsg)}</textarea>
      </div>

      <div class="col-span-full flex flex-wrap gap-3">
        <label class="toggle-switch"><input id="w-active" type="checkbox" ${cat.winner?.active !== false ? 'checked' : ''}><span>Winner Active</span></label>
        <label class="toggle-switch is-gold"><input id="w-pub" type="checkbox" ${cat.winnerPublished ? 'checked' : ''}><span>Publish Live Immediately</span></label>
      </div>

      <div class="col-span-full flex justify-between gap-2">
        <button type="button" class="btn btn-outline" data-close-dialog="editor-dialog">Cancel</button>
        <button type="submit" class="btn btn-gold">👑 Save Winner Frame</button>
      </div>
    </form>`,
    (body) => {
      const msgEl = body.querySelector('#w-msg');
      const prevEl = body.querySelector('#win-selected-preview');
      const cards = [...body.querySelectorAll('[data-pick-nom]')];

      cards.forEach((btn) => {
        btn.addEventListener('click', () => {
          const picked = nominees.find((n) => n.id === btn.dataset.pickNom);
          if (!picked) return;
          selectedNom = picked;
          cards.forEach((c) => {
            const act = c === btn;
            c.classList.toggle('is-selected', act);
            c.setAttribute('aria-checked', String(act));
          });
          prevEl.innerHTML = renderSelectedCard(picked);
          msgEl.value = `Heartiest Congratulations to ${picked.name} on winning ${cat.name}!`;
        });
      });

      body.querySelector('#win-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!selectedNom) return;
        await apiRequest(`/api/admin/awards/${cat.id}/winner`, {
          method: 'PUT',
          body: {
            nomineeId: selectedNom.id,
            frameStyle: body.querySelector('#w-frame').value,
            congratsMessage: msgEl.value.trim(),
            active: body.querySelector('#w-active').checked,
            winnerPublished: body.querySelector('#w-pub').checked
          }
        });
        editorDialog.close();
        showToast(body.querySelector('#w-pub').checked ? `🏆 ${selectedNom.name} PUBLISHED LIVE as Winner!` : `${selectedNom.name} saved as Winner (Draft).`, 'success');
        await refreshAdminState();
      });
    }
  );
}

// 6. SERVICE AWARDEES (71 Employees)
function renderServiceTab(el) {
  const q = serviceQuery.trim().toLowerCase();
  const list = adminState.serviceAwardees.filter((a) => {
    if (serviceFilterYear !== 'all' && Number(a.years) !== Number(serviceFilterYear)) return false;
    if (q && !`${a.name} ${a.empCode} ${a.department} ${a.handoverBy}`.toLowerCase().includes(q)) return false;
    return true;
  });

  el.innerHTML = `
    <div class="admin-panel">
      <div class="panel-head">
        <h2>Milestone Groups Visibility</h2>
      </div>
      <div class="switch-grid">
        ${adminState.serviceGroups
          .map(
            (g) => `
          <div class="switch-row">
            <div>
              <strong>${escapeHtml(g.label)} (${g.count})</strong>
              <span>${escapeHtml(g.awardItem)} • ${escapeHtml(g.start)}–${escapeHtml(g.end)}</span>
            </div>
            <label class="toggle-switch">
              <input type="checkbox" data-sg-active="${escapeHtml(g.id)}" ${g.active !== false ? 'checked' : ''}>
            </label>
          </div>
        `
          )
          .join('')}
      </div>
    </div>

    <div class="admin-panel">
      <div class="panel-head">
        <h2>Service Awardees (${list.length})</h2>
        <div class="flex flex-wrap gap-2">
          <select id="sa-year-filter" class="select" style="min-block-size:2.3rem;padding:0.25rem 0.65rem;inline-size:auto;">
            <option value="all" ${serviceFilterYear === 'all' ? 'selected' : ''}>All Milestones</option>
            <option value="25" ${serviceFilterYear === '25' ? 'selected' : ''}>25 Years</option>
            <option value="20" ${serviceFilterYear === '20' ? 'selected' : ''}>20 Years</option>
            <option value="15" ${serviceFilterYear === '15' ? 'selected' : ''}>15 Years</option>
            <option value="10" ${serviceFilterYear === '10' ? 'selected' : ''}>10 Years</option>
          </select>
          <input id="sa-search" type="search" class="input" style="min-block-size:2.3rem;padding:0.3rem 0.75rem;inline-size:14rem;" placeholder="Search employee..." value="${escapeHtml(serviceQuery)}">
          <button type="button" class="btn btn-primary btn-sm" id="add-sa-btn">+ Add Awardee</button>
        </div>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Employee</th>
              <th>Milestone</th>
              <th>Department</th>
              <th>Handover By</th>
              <th>Date</th>
              <th>Active</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${list
              .map(
                (a) => `
              <tr class="${a.active === false ? 'is-inactive-row' : ''}">
                <td>
                  <div class="flex items-center gap-2">
                    <div class="mini-avatar">${a.photoUrl ? `<img src="${escapeHtml(a.photoUrl)}" alt="">` : escapeHtml(getInitials(a.name))}</div>
                    <div>
                      <strong>${escapeHtml(a.name)}</strong>
                      <div class="text-xs text-muted">${escapeHtml(a.empCode)}</div>
                    </div>
                  </div>
                </td>
                <td><span class="badge ${a.years >= 25 ? 'badge-gold' : 'badge-blue'}">${a.years} yrs</span></td>
                <td class="text-xs">${escapeHtml(a.department)}</td>
                <td class="text-xs">${escapeHtml(a.handoverBy)}</td>
                <td class="text-xs">${formatDate(a.anniversaryDate)}</td>
                <td>
                  <label class="toggle-switch"><input type="checkbox" data-sa-active="${escapeHtml(a.id)}" ${a.active !== false ? 'checked' : ''}></label>
                </td>
                <td>
                  <div class="flex gap-1">
                    <button type="button" class="btn btn-outline btn-sm" data-sa-edit="${escapeHtml(a.id)}">Photo / Edit</button>
                    <button type="button" class="btn btn-gold btn-sm" data-sa-stage="${escapeHtml(a.id)}">📺</button>
                    <button type="button" class="btn btn-danger btn-sm" data-sa-del="${escapeHtml(a.id)}">×</button>
                  </div>
                </td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  el.querySelectorAll('[data-sg-active]').forEach((chk) => {
    chk.addEventListener('change', async () => {
      await apiRequest(`/api/admin/service-groups/${chk.dataset.sgActive}`, { method: 'PATCH', body: { active: chk.checked } });
      await refreshAdminState();
    });
  });
  el.querySelector('#sa-year-filter').addEventListener('change', (e) => {
    serviceFilterYear = e.target.value;
    renderServiceTab(el);
  });
  el.querySelector('#sa-search').addEventListener('input', (e) => {
    serviceQuery = e.target.value;
    renderServiceTab(el);
  });
  el.querySelector('#add-sa-btn').addEventListener('click', () => openServiceEditor(null));
  el.querySelectorAll('[data-sa-active]').forEach((chk) => {
    chk.addEventListener('change', async () => {
      await apiRequest(`/api/admin/service-awardees/${chk.dataset.saActive}`, { method: 'PATCH', body: { active: chk.checked } });
      await refreshAdminState();
    });
  });
  el.querySelectorAll('[data-sa-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openServiceEditor(adminState.serviceAwardees.find((x) => x.id === btn.dataset.saEdit)));
  });
  el.querySelectorAll('[data-sa-stage]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await apiRequest('/api/admin/spotlight', { method: 'POST', body: { active: true, type: 'service', targetId: btn.dataset.saStage, showConfetti: true } });
      showToast('Service awardee spotlighted on LED Stage!', 'success');
    });
  });
  el.querySelectorAll('[data-sa-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Remove this service awardee?')) return;
      await apiRequest(`/api/admin/service-awardees/${btn.dataset.saDel}`, { method: 'DELETE' });
      await refreshAdminState();
    });
  });
}

function openServiceEditor(item) {
  const isNew = !item;
  const v = item || { name: '', empCode: '', years: 10, department: '', handoverBy: '', anniversaryDate: '', photoUrl: '', quote: '', frameStyle: 'royal-blue', active: true };
  openEditor(
    isNew ? 'Add Service Awardee' : `Edit ${v.name}`,
    `<form id="sa-form" class="admin-form-grid">
      ${photoUploadFieldHtml('sa-ph', v.photoUrl, v.name || 'SA', 'service-photo')}
      <div class="field"><label for="sa-name">Full Name *</label><input id="sa-name" class="input" required value="${escapeHtml(v.name)}"></div>
      <div class="field"><label for="sa-code">EmpCode</label><input id="sa-code" class="input" value="${escapeHtml(v.empCode)}"></div>
      <div class="field"><label for="sa-years">Milestone (Years)</label><input id="sa-years" type="number" class="input" value="${Number(v.years)}"></div>
      <div class="field"><label for="sa-dept">Department</label><input id="sa-dept" class="input" value="${escapeHtml(v.department)}"></div>
      <div class="field"><label for="sa-hand">Handover By</label><input id="sa-hand" class="input" value="${escapeHtml(v.handoverBy)}"></div>
      <div class="field"><label for="sa-date">Anniversary Date</label><input id="sa-date" type="date" class="input" value="${escapeHtml(v.anniversaryDate)}"></div>
      <div class="field col-span-full"><label for="sa-quote">Congratulation Note</label><textarea id="sa-quote" class="textarea" style="min-block-size:4rem;">${escapeHtml(v.quote || '')}</textarea></div>
      <div class="col-span-full"><label class="toggle-switch"><input id="sa-active" type="checkbox" ${v.active !== false ? 'checked' : ''}><span>Active (Visible)</span></label></div>
      <div class="col-span-full flex justify-between gap-2">
        <button type="button" class="btn btn-outline" data-close-dialog="editor-dialog">Cancel</button>
        <button type="submit" class="btn btn-primary">Save Awardee</button>
      </div>
    </form>`,
    (body) => {
      wirePhotoUpload(body, 'sa-ph', 'service-photo');
      body.querySelector('#sa-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = {
          name: body.querySelector('#sa-name').value.trim(),
          empCode: body.querySelector('#sa-code').value.trim(),
          years: Number(body.querySelector('#sa-years').value) || 10,
          department: body.querySelector('#sa-dept').value.trim(),
          handoverBy: body.querySelector('#sa-hand').value.trim(),
          anniversaryDate: body.querySelector('#sa-date').value,
          quote: body.querySelector('#sa-quote').value.trim(),
          photoUrl: body.querySelector('#sa-ph-url').value.trim(),
          active: body.querySelector('#sa-active').checked
        };
        if (isNew) await apiRequest('/api/admin/service-awardees', { method: 'POST', body: payload });
        else await apiRequest(`/api/admin/service-awardees/${item.id}`, { method: 'PATCH', body: payload });
        editorDialog.close();
        showToast('Service awardee saved!', 'success');
        await refreshAdminState();
      });
    }
  );
}

// 7. ITINERARY (43 Items + One-Click Set LIVE NOW)
function renderItineraryTab(el) {
  const q = itQuery.trim().toLowerCase();
  const list = adminState.itinerary.filter((i) => !q || `${i.title} ${i.presenter} ${i.team} ${i.time}`.toLowerCase().includes(q));

  el.innerHTML = `
    <div class="admin-panel">
      <div class="panel-head">
        <div>
          <h2>Program Itinerary &amp; Live Stage Cue</h2>
          <p class="text-xs text-muted" style="margin:0.2rem 0 0;">Click <strong>Set LIVE</strong> to highlight the current session under the video stream and mark all earlier items Completed!</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <input id="it-search" type="search" class="input" style="min-block-size:2.3rem;padding:0.3rem 0.75rem;inline-size:14rem;" placeholder="Search schedule..." value="${escapeHtml(itQuery)}">
          <button type="button" class="btn btn-primary btn-sm" id="add-it-btn">+ Add Item</button>
        </div>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Time</th>
              <th>Program Item</th>
              <th>Presenter</th>
              <th>Status</th>
              <th>Active</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${list
              .map(
                (i) => `
              <tr class="${i.status === 'live' ? 'is-live-row' : i.active === false ? 'is-inactive-row' : ''}">
                <td>${i.sn}</td>
                <td class="text-xs" style="white-space:nowrap;">${escapeHtml(i.time)}<br><span class="text-muted">${i.duration ? `${i.duration}m` : ''}</span></td>
                <td><strong>${escapeHtml(i.title)}</strong><div class="text-xs text-muted">${escapeHtml(i.team)}</div></td>
                <td class="text-xs">${escapeHtml(i.presenter)}</td>
                <td>
                  <span class="badge ${i.status === 'live' ? 'badge-live' : i.status === 'done' ? 'badge-success' : 'badge-muted'}">${i.status}</span>
                </td>
                <td><label class="toggle-switch"><input type="checkbox" data-it-active="${escapeHtml(i.id)}" ${i.active !== false ? 'checked' : ''}></label></td>
                <td>
                  <div class="flex gap-1">
                    <button type="button" class="btn btn-gold btn-sm" data-it-live="${escapeHtml(i.id)}">Set LIVE</button>
                    <button type="button" class="btn btn-outline btn-sm" data-it-edit="${escapeHtml(i.id)}">Edit</button>
                    <button type="button" class="btn btn-danger btn-sm" data-it-del="${escapeHtml(i.id)}">×</button>
                  </div>
                </td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  el.querySelector('#it-search').addEventListener('input', (e) => {
    itQuery = e.target.value;
    renderItineraryTab(el);
  });
  el.querySelector('#add-it-btn').addEventListener('click', () => openItineraryEditor(null));
  el.querySelectorAll('[data-it-live]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await apiRequest(`/api/admin/itinerary/${btn.dataset.itLive}/set-live`, { method: 'POST' });
      showToast('Live stage cue updated for all viewers!', 'success');
      await refreshAdminState();
    });
  });
  el.querySelectorAll('[data-it-active]').forEach((chk) => {
    chk.addEventListener('change', async () => {
      await apiRequest(`/api/admin/itinerary/${chk.dataset.itActive}`, { method: 'PATCH', body: { active: chk.checked } });
      await refreshAdminState();
    });
  });
  el.querySelectorAll('[data-it-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openItineraryEditor(adminState.itinerary.find((x) => x.id === btn.dataset.itEdit)));
  });
  el.querySelectorAll('[data-it-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this program item?')) return;
      await apiRequest(`/api/admin/itinerary/${btn.dataset.itDel}`, { method: 'DELETE' });
      await refreshAdminState();
    });
  });
}

function openItineraryEditor(item) {
  const isNew = !item;
  const v = item || { sn: adminState.itinerary.length + 1, time: '', duration: 5, title: '', team: '', presenter: '', status: 'upcoming', active: true };
  openEditor(
    isNew ? 'Add Program Item' : `Edit #${v.sn}`,
    `<form id="it-form" class="admin-form-grid">
      <div class="field"><label for="it-sn">Order #</label><input id="it-sn" type="number" class="input" value="${Number(v.sn)}"></div>
      <div class="field"><label for="it-time">Time Slot</label><input id="it-time" class="input" value="${escapeHtml(v.time)}" placeholder="e.g., 10:15 AM - 10:50 AM"></div>
      <div class="field col-span-full"><label for="it-title">Program Item Title *</label><input id="it-title" class="input" required value="${escapeHtml(v.title)}"></div>
      <div class="field"><label for="it-dur">Duration (min)</label><input id="it-dur" type="number" class="input" value="${Number(v.duration || 0)}"></div>
      <div class="field"><label for="it-pres">Presenter / By</label><input id="it-pres" class="input" value="${escapeHtml(v.presenter)}"></div>
      <div class="field"><label for="it-team">Responsible Team</label><input id="it-team" class="input" value="${escapeHtml(v.team)}"></div>
      <div class="field"><label for="it-status">Status</label>
        <select id="it-status" class="select">
          <option value="upcoming" ${v.status === 'upcoming' ? 'selected' : ''}>Upcoming</option>
          <option value="live" ${v.status === 'live' ? 'selected' : ''}>Live Now</option>
          <option value="done" ${v.status === 'done' ? 'selected' : ''}>Completed</option>
        </select>
      </div>
      <div class="col-span-full"><label class="toggle-switch"><input id="it-active" type="checkbox" ${v.active !== false ? 'checked' : ''}><span>Active (Visible)</span></label></div>
      <div class="col-span-full flex justify-between gap-2">
        <button type="button" class="btn btn-outline" data-close-dialog="editor-dialog">Cancel</button>
        <button type="submit" class="btn btn-primary">Save Program Item</button>
      </div>
    </form>`,
    (body) => {
      body.querySelector('#it-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = {
          sn: Number(body.querySelector('#it-sn').value) || 1,
          time: body.querySelector('#it-time').value.trim(),
          duration: Number(body.querySelector('#it-dur').value) || 0,
          title: body.querySelector('#it-title').value.trim(),
          presenter: body.querySelector('#it-pres').value.trim(),
          team: body.querySelector('#it-team').value.trim(),
          status: body.querySelector('#it-status').value,
          active: body.querySelector('#it-active').checked
        };
        if (isNew) await apiRequest('/api/admin/itinerary', { method: 'POST', body: payload });
        else await apiRequest(`/api/admin/itinerary/${item.id}`, { method: 'PATCH', body: payload });
        editorDialog.close();
        showToast('Schedule updated!', 'success');
        await refreshAdminState();
      });
    }
  );
}

// 8. WISHES MODERATION
function renderWishesTab(el) {
  el.innerHTML = `
    <div class="admin-panel">
      <div class="panel-head">
        <div>
          <h2>Anniversary Wishes Wall Moderation</h2>
          <p class="text-xs text-muted" style="margin:0.2rem 0 0;">New wishes from virtual employees arrive hidden (Pending) until you toggle them Active.</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="add-wish-btn">+ Post Official Wish</button>
      </div>
      <div class="switch-grid" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr));">
        ${adminState.wishes.length
          ? adminState.wishes
              .map(
                (w) => `
          <div class="mini-box" style="${w.active ? '' : 'border-color:var(--gold-400);background:#fffdf5;'}">
            <div class="flex items-center justify-between gap-2">
              <span class="badge ${w.active ? 'badge-success' : 'badge-warn'}">${w.active ? 'Visible' : 'Pending Approval'}</span>
              <label class="toggle-switch"><input type="checkbox" data-wish-active="${escapeHtml(w.id)}" ${w.active ? 'checked' : ''}></label>
            </div>
            <p class="text-sm mt-2" style="margin-bottom:0.5rem;">“${escapeHtml(w.message)}”</p>
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs text-muted"><strong>${escapeHtml(w.name)}</strong> • ${formatTimeAgo(w.createdAt)}</span>
              <button type="button" class="btn btn-danger btn-sm" data-wish-del="${escapeHtml(w.id)}">Delete</button>
            </div>
          </div>
        `
              )
              .join('')
          : `<div class="empty-state" style="grid-column:1/-1;"><p>No wishes submitted yet.</p></div>`}
      </div>
    </div>
  `;

  el.querySelector('#add-wish-btn').addEventListener('click', () => {
    openEditor(
      'Post Official Wish',
      `<form id="awish-form" style="display:flex;flex-direction:column;gap:0.9rem;">
        <div class="field"><label for="aw-name">From</label><input id="aw-name" class="input" required value="Subisu Organizing Committee"></div>
        <div class="field"><label for="aw-dept">Department</label><input id="aw-dept" class="input" value="Management Team"></div>
        <div class="field"><label for="aw-msg">Message *</label><textarea id="aw-msg" class="textarea" required></textarea></div>
        <div class="flex justify-between gap-2">
          <button type="button" class="btn btn-outline" data-close-dialog="editor-dialog">Cancel</button>
          <button type="submit" class="btn btn-primary">Publish Wish</button>
        </div>
      </form>`,
      (body) => {
        body.querySelector('#awish-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          await apiRequest('/api/admin/wishes', {
            method: 'POST',
            body: { name: body.querySelector('#aw-name').value, department: body.querySelector('#aw-dept').value, message: body.querySelector('#aw-msg').value, active: true }
          });
          editorDialog.close();
          showToast('Wish published!', 'success');
          await refreshAdminState();
        });
      }
    );
  });

  el.querySelectorAll('[data-wish-active]').forEach((chk) => {
    chk.addEventListener('change', async () => {
      await apiRequest(`/api/admin/wishes/${chk.dataset.wishActive}`, { method: 'PATCH', body: { active: chk.checked } });
      showToast(chk.checked ? 'Wish approved & visible!' : 'Wish hidden.');
      await refreshAdminState();
    });
  });

  el.querySelectorAll('[data-wish-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await apiRequest(`/api/admin/wishes/${btn.dataset.wishDel}`, { method: 'DELETE' });
      await refreshAdminState();
    });
  });
}

// 9. FEEDBACK ANALYTICS
function renderFeedbackTab(el) {
  const sum = adminState.feedbackSummary;
  el.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card is-gold"><strong>${sum.count}</strong><span>Total Responses</span></div>
      <div class="kpi-card"><strong>${sum.avgOverall ? sum.avgOverall.toFixed(2) : '—'}</strong><span>Overall Rating</span></div>
      <div class="kpi-card"><strong>${sum.avgStream ? sum.avgStream.toFixed(2) : '—'}</strong><span>Stream Quality</span></div>
      <div class="kpi-card"><strong>${sum.avgProgram ? sum.avgProgram.toFixed(2) : '—'}</strong><span>Program Rating</span></div>
      <div class="kpi-card"><strong>${sum.avgAwards ? sum.avgAwards.toFixed(2) : '—'}</strong><span>Awards Reveal</span></div>
    </div>

    <div class="admin-panel">
      <div class="panel-head">
        <h2>Participant Feedback Responses</h2>
        <a href="/api/admin/feedback.csv" class="btn btn-primary btn-sm">⬇ Download CSV Report</a>
      </div>
      ${adminState.feedback.length
        ? `<div class="table-wrap"><table class="data-table">
            <thead><tr><th>When</th><th>Participant</th><th>Dept</th><th>Overall</th><th>Comment</th><th></th></tr></thead>
            <tbody>
              ${adminState.feedback
                .map(
                  (f) => `
                <tr>
                  <td class="text-xs" style="white-space:nowrap;">${formatTimeAgo(f.createdAt)}</td>
                  <td>
                    <div class="flex items-center gap-2">
                      ${f.picture ? `<img src="${escapeHtml(f.picture)}" alt="" style="width:28px;height:28px;border-radius:999px;object-fit:cover;" referrerpolicy="no-referrer">` : ''}
                      <div>
                        <strong>${escapeHtml(f.name)}</strong>
                        ${f.googleVerified ? '<span class="badge badge-green" style="font-size:0.65rem;padding:0.1rem 0.4rem;margin-inline-start:0.35rem;">✓ Google</span>' : ''}
                        <div class="text-xs text-muted">${escapeHtml([f.email, f.empCode].filter(Boolean).join(' • '))}</div>
                      </div>
                    </div>
                  </td>
                  <td class="text-xs">${escapeHtml(f.department)}</td>
                  <td><span class="badge badge-gold">${f.rating} ★</span></td>
                  <td class="text-sm">${escapeHtml(f.comment || '—')}</td>
                  <td><button type="button" class="btn btn-danger btn-sm" data-fb-del="${escapeHtml(f.id)}">×</button></td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table></div>`
        : `<div class="empty-state"><p>No feedback submitted yet.</p></div>`}
    </div>
  `;

  el.querySelectorAll('[data-fb-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await apiRequest(`/api/admin/feedback/${btn.dataset.fbDel}`, { method: 'DELETE' });
      await refreshAdminState();
    });
  });
}

// 10. SETTINGS & BACKUP
function renderSettingsTab(el) {
  const auth = adminState.feedbackAuth || { enabled: false, storedClientId: '', storedRequireGoogleAuth: true, storedAllowedDomain: '', envOverride: false };
  const originUrl = window.location.origin;
  el.innerHTML = `
    <div class="admin-panel">
      <div class="panel-head">
        <h2>Google Sign-In for Feedback</h2>
        <span class="badge ${auth.enabled ? 'badge-green' : 'badge-amber'}">${auth.enabled ? 'Active' : 'Needs Client ID'}</span>
      </div>
      <form id="gauth-form" class="admin-form-grid" style="max-inline-size:44rem;">
        <div class="field col-span-full">
          <label for="ga-client-id">Google OAuth 2.0 Web Client ID</label>
          <input id="ga-client-id" type="text" class="input" value="${escapeHtml(auth.storedClientId || '')}" placeholder="1234567890-xxxxxxxx.apps.googleusercontent.com" autocomplete="off">
          <span class="text-xs text-muted">${auth.envOverride ? '⚠ Currently overridden by GOOGLE_CLIENT_ID environment variable.' : 'Paste your Web Client ID from Google Cloud Console → APIs &amp; Services → Credentials.'}</span>
        </div>
        <div class="field">
          <label for="ga-domain">Allowed Email Domain <span class="text-xs text-muted">(optional)</span></label>
          <input id="ga-domain" type="text" class="input" value="${escapeHtml(auth.storedAllowedDomain || '')}" placeholder="e.g., subisu.net.np (blank = any Google account)">
        </div>
        <div class="field" style="justify-content:end;">
          <label class="toggle-switch">
            <input id="ga-required" type="checkbox" ${auth.storedRequireGoogleAuth !== false ? 'checked' : ''}>
            <span>Require Google Sign-In to submit feedback</span>
          </label>
        </div>
        <div class="col-span-full" style="padding:0.85rem 1rem;border-radius:var(--radius-md);background:var(--subisu-sky-50);border:1px solid var(--subisu-sky-300);font-size:0.78rem;color:var(--subisu-navy-900);">
          <strong>Authorized JavaScript Origins to add in Google Cloud Console:</strong>
          <div class="mt-1"><code>https://26th-anniversary.vercel.app</code> &nbsp;•&nbsp; <code>http://localhost:3026</code>${originUrl !== 'https://26th-anniversary.vercel.app' && originUrl !== 'http://localhost:3026' ? ` &nbsp;•&nbsp; <code>${escapeHtml(originUrl)}</code>` : ''}</div>
        </div>
        <div class="col-span-full"><button type="submit" class="btn btn-primary">Save Google Sign-In Settings</button></div>
      </form>
    </div>

    <div class="admin-panel">
      <div class="panel-head"><h2>Change Admin Password</h2></div>
      <form id="pw-form" class="admin-form-grid" style="max-inline-size:38rem;">
        <div class="field"><label for="pw-cur">Current Password</label><input id="pw-cur" type="password" class="input" required></div>
        <div class="field"><label for="pw-new">New Password (min 6 chars)</label><input id="pw-new" type="password" minlength="6" class="input" required></div>
        <div class="col-span-full"><button type="submit" class="btn btn-primary">Update Password</button></div>
      </form>
    </div>

    <div class="admin-panel">
      <div class="panel-head"><h2>Data Backup &amp; Excel Re-Import</h2></div>
      <div class="flex flex-wrap gap-2">
        <a href="/api/admin/export.json" class="btn btn-outline">⬇ Export Full JSON Backup</a>
        <a href="/api/admin/awards.csv" class="btn btn-outline">⬇ Export Awards CSV</a>
        <label class="btn btn-outline" style="cursor:pointer;">
          ⬆ Restore JSON Backup
          <input id="import-json-file" type="file" accept="application/json" hidden>
        </label>
        <button type="button" id="reseed-btn" class="btn btn-danger">↻ Re-Seed from data.xlsx</button>
      </div>
      <p class="text-xs text-muted mt-2" style="margin-bottom:0;">
        Re-seeding reloads the 43 itinerary items, 71 service awardees, and 17 award categories from <code>data.xlsx</code> while preserving your admin password, submitted feedback, and wishes.
      </p>
    </div>
  `;

  el.querySelector('#gauth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/feedback-auth', {
        method: 'PATCH',
        body: {
          googleClientId: el.querySelector('#ga-client-id').value.trim(),
          allowedDomain: el.querySelector('#ga-domain').value.trim(),
          requireGoogleAuth: el.querySelector('#ga-required').checked
        }
      });
      showToast('Google Sign-In settings saved!', 'success');
      await refreshAdminState();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  el.querySelector('#pw-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/password', {
        method: 'POST',
        body: {
          currentPassword: el.querySelector('#pw-cur').value,
          newPassword: el.querySelector('#pw-new').value
        }
      });
      e.target.reset();
      showToast('Admin password updated!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  el.querySelector('#import-json-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!confirm('Restore data from this JSON backup? Current event data will be replaced.')) return;
    try {
      const json = JSON.parse(await file.text());
      await apiRequest('/api/admin/import.json', { method: 'POST', body: json });
      showToast('Backup restored!', 'success');
      await refreshAdminState();
    } catch (err) {
      showToast('Invalid backup file: ' + err.message, 'error');
    }
  });

  el.querySelector('#reseed-btn').addEventListener('click', async () => {
    if (!confirm('Re-seed schedule, service awardees, and award categories from data.xlsx? Any unpublished edits to those lists will be reset.')) return;
    try {
      const resp = await apiRequest('/api/admin/reseed-excel', { method: 'POST' });
      showToast(resp.output || 'Re-seeded from Excel!', 'success');
      await refreshAdminState();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

// Start
checkAuth();
