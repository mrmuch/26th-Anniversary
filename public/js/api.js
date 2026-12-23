/**
 * Shared client utilities for Subisu 26th Anniversary Portal
 */

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getInitials(name) {
  const parts = String(name || 'S').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function formatNPR(amount) {
  const num = Number(amount) || 0;
  return `NPR ${num.toLocaleString('en-US')}`;
}

export function formatDate(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (isNaN(d)) return String(iso);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return String(iso);
  }
}

export function formatTimeAgo(iso) {
  if (!iso) return '';
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return formatDate(iso);
}

/**
 * Parse video URL into safe embed configuration (YouTube, Vimeo, Facebook, MP4, generic iframe)
 * Note: browsers require muted autoplay for hands-free start on page load.
 */
export function resolveVideoEmbed(sourceType, rawUrl, { autoplay = true, muted = true } = {}) {
  const url = String(rawUrl || '').trim();
  if (!url) return { kind: 'standby' };

  if (sourceType === 'mp4' || /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(url)) {
    return { kind: 'video', src: url };
  }

  // YouTube
  const ytMatch = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|live\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i
  );
  if (ytMatch) {
    const params = new URLSearchParams({
      autoplay: autoplay ? '1' : '0',
      mute: muted ? '1' : '0',
      playsinline: '1',
      rel: '0',
      modestbranding: '1',
      enablejsapi: '1',
      origin: window.location.origin
    });
    return {
      kind: 'iframe',
      src: `https://www.youtube.com/embed/${ytMatch[1]}?${params.toString()}`
    };
  }

  // Vimeo
  const vmMatch = url.match(/vimeo\.com\/(?:video\/|event\/)?(\d+)/i);
  if (vmMatch) {
    const params = new URLSearchParams({
      autoplay: autoplay ? '1' : '0',
      muted: muted ? '1' : '0',
      playsinline: '1',
      title: '0',
      byline: '0',
      portrait: '0'
    });
    return {
      kind: 'iframe',
      src: `https://player.vimeo.com/video/${vmMatch[1]}?${params.toString()}`
    };
  }

  // Facebook Live
  if (/facebook\.com|fb\.watch/i.test(url)) {
    return {
      kind: 'iframe',
      src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false&autoplay=${autoplay ? 'true' : 'false'}&mute=${muted ? '1' : '0'}`
    };
  }

  if (/^https?:\/\//i.test(url)) {
    return { kind: 'iframe', src: url };
  }

  return { kind: 'standby' };
}

/**
 * API request wrapper (automatically includes CSRF header for admin calls)
 */
export async function apiRequest(url, options = {}) {
  const headers = {
    ...(options.headers || {})
  };
  if (options.body && typeof options.body === 'object' && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(options.body);
  }
  if (url.startsWith('/api/admin/')) {
    headers['X-Requested-With'] = 'SubisuAdmin';
  }
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers
  });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/**
 * Upload an image or video File directly into its respective uploads/<folder>/ directory
 */
export async function uploadMediaFile(file, folder = 'general') {
  if (!file) throw new Error('No file selected.');
  const isVideo = folder === 'executives-video';
  if (isVideo) {
    if (!file.type.startsWith('video/') && !/\.(mp4|webm|ogg|mov)$/i.test(file.name)) {
      throw new Error('Please choose a video file (MP4, WEBM, OGG, MOV).');
    }
    if (file.size > 150 * 1024 * 1024) throw new Error('Video must be 150 MB or smaller.');
  } else {
    if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|gif)$/i.test(file.name)) {
      throw new Error('Please choose an image file (JPG, PNG, WEBP, GIF).');
    }
    if (file.size > 10 * 1024 * 1024) throw new Error('Image must be 10 MB or smaller.');
  }
  const qs = new URLSearchParams({ folder, filename: file.name });
  const res = await fetch(`/api/admin/upload-file?${qs.toString()}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'X-Requested-With': 'SubisuAdmin',
      'Content-Type': file.type || (isVideo ? 'video/mp4' : 'application/octet-stream')
    },
    body: file
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Upload failed (${res.status})`);
  return data.url;
}

export async function uploadImageFile(file, folder = 'general') {
  return uploadMediaFile(file, folder);
}

/**
 * Toast feedback region
 */
let toastRegionEl = null;
export function showToast(message, variant = 'info', duration = 3200) {
  if (!toastRegionEl) {
    toastRegionEl = document.createElement('div');
    toastRegionEl.className = 'toast-region';
    toastRegionEl.setAttribute('role', 'status');
    toastRegionEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastRegionEl);
  }
  const el = document.createElement('div');
  el.className = `toast ${variant === 'error' ? 'is-error' : variant === 'success' ? 'is-success' : ''}`;
  el.textContent = message;
  toastRegionEl.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, duration);
}

/**
 * Subscribe to SSE live events with automatic fallback reconnect
 */
export function subscribeLiveEvents(handlers = {}) {
  if (!('EventSource' in window)) return null;
  let es = null;
  let closed = false;

  const connect = () => {
    if (closed) return;
    es = new EventSource('/api/events');
    if (handlers.onConnected) {
      es.addEventListener('connected', (e) => {
        try { handlers.onConnected(JSON.parse(e.data)); } catch {}
      });
    }
    if (handlers.onStateUpdate) {
      es.addEventListener('state_update', (e) => {
        try { handlers.onStateUpdate(JSON.parse(e.data)); } catch {}
      });
    }
    if (handlers.onReaction) {
      es.addEventListener('reaction', (e) => {
        try { handlers.onReaction(JSON.parse(e.data)); } catch {}
      });
    }
    if (handlers.onSpotlight) {
      es.addEventListener('spotlight', (e) => {
        try { handlers.onSpotlight(JSON.parse(e.data)); } catch {}
      });
    }
    if (handlers.onViewerCount) {
      es.addEventListener('viewer_count', (e) => {
        try { handlers.onViewerCount(JSON.parse(e.data)); } catch {}
      });
    }
    es.onerror = () => {
      // Browser auto-retries SSE using server retry header
    };
  };

  connect();
  return () => {
    closed = true;
    es?.close();
  };
}

/**
 * Subisu Brand SVG Emblem (reusable crisp inline vector)
 */
export function subisuEmblemSvg(size = 42) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="sbGrad" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#0C4DA2"/>
        <stop offset="100%" stop-color="#002752"/>
      </linearGradient>
      <linearGradient id="sbGold" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#F3C969"/>
        <stop offset="100%" stop-color="#C89D2B"/>
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#sbGrad)" stroke="url(#sbGold)" stroke-width="2.5"/>
    <path d="M16 44C18 32 28 24 44 20" stroke="#9FCDFF" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M22 47C24 37 32 30 46 27" stroke="url(#sbGold)" stroke-width="2.4" stroke-linecap="round"/>
    <text x="32" y="34" text-anchor="middle" fill="#FFFFFF" font-family="Plus Jakarta Sans, Segoe UI, sans-serif" font-weight="800" font-size="22" letter-spacing="-0.5">26</text>
    <text x="32" y="52" text-anchor="middle" fill="#F3C969" font-family="Plus Jakarta Sans, Segoe UI, sans-serif" font-weight="700" font-size="7.5" letter-spacing="1.6">YEARS</text>
  </svg>`;
}

/**
 * Light-dismiss fallback for <dialog closedby="any"> on browsers lacking closedBy
 */
export function enableDialogLightDismissFallback() {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  const outside = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, dialog); });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e, dialog)) dialog.close();
    });
  }
}
