const CATEGORY_META = {
  Concerte: { emoji: '🎵', bg: 'linear-gradient(135deg, #4f46e5, #9333ea)' },
  Teatru: { emoji: '🎭', bg: 'linear-gradient(135deg, #9f1239, #e11d48)' },
  Expoziții: { emoji: '🖼️', bg: 'linear-gradient(135deg, #0f766e, #0284c7)' },
  'Stand-up & Show': { emoji: '🎤', bg: 'linear-gradient(135deg, #b45309, #ea580c)' },
  Film: { emoji: '🎬', bg: 'linear-gradient(135deg, #334155, #0f172a)' },
  'Party & Club': { emoji: '🪩', bg: 'linear-gradient(135deg, #7e22ce, #db2777)' },
  'Familie & Târguri': { emoji: '✨', bg: 'linear-gradient(135deg, #c2410c, #eab308)' },
  Gastronomie: { emoji: '🍽️', bg: 'linear-gradient(135deg, #9a3412, #d97706)' },
  'Outdoor & Plimbare': { emoji: '🌿', bg: 'linear-gradient(135deg, #15803d, #0d9488)' },
};

const FAV_KEY = 'bucuresti_azi_favorites_v1';
const THEME_KEY = 'bucuresti_azi_theme_v1';

const state = {
  archiveIndex: [],
  currentDate: null,
  dayData: null,
  activeFilter: 'Toate',
  searchQuery: '',
  favorites: new Set(loadFavorites()),
  selectedEvent: null,
};

const els = {
  updatedMeta: document.getElementById('updated-meta'),
  archivePills: document.getElementById('archive-pills'),
  archiveSelect: document.getElementById('archive-select'),
  dayLabel: document.getElementById('day-label'),
  eventCount: document.getElementById('event-count'),
  dayIntro: document.getElementById('day-intro'),
  sampleNote: document.getElementById('sample-note'),
  searchInput: document.getElementById('search-input'),
  searchClear: document.getElementById('search-clear'),
  categoryChips: document.getElementById('category-chips'),
  featuredSection: document.getElementById('featured-section'),
  eventsList: document.getElementById('events-list'),
  emptyState: document.getElementById('empty-state'),
  emptyTitle: document.getElementById('empty-title'),
  emptyDesc: document.getElementById('empty-desc'),
  resetFilters: document.getElementById('reset-filters'),
  favoritesShortcut: document.getElementById('favorites-shortcut'),
  favCount: document.getElementById('fav-count'),
  themeToggle: document.getElementById('theme-toggle'),
  themeColorMeta: document.getElementById('theme-color-meta'),
  sheetBackdrop: document.getElementById('sheet-backdrop'),
  sheetClose: document.getElementById('sheet-close'),
  sheetBody: document.getElementById('sheet-body'),
  toast: document.getElementById('toast'),
};

function loadFavorites() {
  try {
    const raw = localStorage.getItem(FAV_KEY);
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveFavorites() {
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify([...state.favorites]));
  } catch {
    // ignore storage quota errors
  }
  updateFavoritesBadge();
}

function updateFavoritesBadge() {
  const count = state.favorites.size;
  els.favCount.textContent = String(count);
  els.favCount.hidden = count === 0;
  els.favoritesShortcut.classList.toggle('active', state.activeFilter === 'Salvate');
}

function applyTheme(theme) {
  const valid = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', valid);
  els.themeColorMeta.setAttribute('content', valid === 'light' ? '#f6f4ef' : '#0f1115');
  try {
    localStorage.setItem(THEME_KEY, valid);
  } catch {
    // ignore
  }
}

function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeUrl(url = '') {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return '';
}

function getCatMeta(category) {
  return CATEGORY_META[category] || { emoji: '📍', bg: 'linear-gradient(135deg, #374151, #1f2937)' };
}

function getFavoriteKey(ev) {
  return `${state.currentDate || 'latest'}::${ev.id}`;
}

function isFavorite(ev) {
  return state.favorites.has(getFavoriteKey(ev));
}

function toggleFavorite(ev) {
  const key = getFavoriteKey(ev);
  if (state.favorites.has(key)) {
    state.favorites.delete(key);
    showToast('Eliminat de la salvate');
  } else {
    state.favorites.add(key);
    showToast('Salvat în favorite');
  }
  saveFavorites();
  renderEvents();
  if (state.selectedEvent && state.selectedEvent.id === ev.id) {
    renderSheet(ev);
  }
}

let toastTimer = null;
function showToast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2200);
}

function formatShortDate(dateStr, index) {
  if (index === 0) return 'Azi';
  if (index === 1) return 'Ieri';
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'short' }).format(dt);
  } catch {
    return dateStr;
  }
}

function formatUpdatedTime(iso) {
  if (!iso) return 'Actualizat zilnic la 10:00';
  try {
    const dt = new Date(iso);
    const time = new Intl.DateTimeFormat('ro-RO', {
      timeZone: 'Europe/Bucharest',
      hour: '2-digit',
      minute: '2-digit',
    }).format(dt);
    return `Actualizat la ${time} · București`;
  } catch {
    return 'Actualizat zilnic la 10:00';
  }
}

function renderSkeletons() {
  els.featuredSection.hidden = true;
  els.emptyState.hidden = true;
  els.eventsList.innerHTML = Array.from({ length: 4 }, () => '<div class="skeleton-card"></div>').join('');
}

function renderArchiveNav() {
  const index = state.archiveIndex;
  if (!index.length) {
    els.archivePills.innerHTML = '';
    els.archiveSelect.innerHTML = '';
    return;
  }

  const pills = index.slice(0, 6);
  els.archivePills.innerHTML = pills
    .map((item, idx) => {
      const label = escapeHtml(formatShortDate(item.date, idx));
      const active = item.date === state.currentDate ? 'active' : '';
      return `<button type="button" class="date-pill ${active}" data-date="${escapeHtml(item.date)}">${label}</button>`;
    })
    .join('');

  els.archiveSelect.innerHTML = index
    .map((item) => {
      const selected = item.date === state.currentDate ? 'selected' : '';
      return `<option value="${escapeHtml(item.date)}" ${selected}>${escapeHtml(item.date)} (${item.count})</option>`;
    })
    .join('');
}

function renderChips() {
  const events = state.dayData?.events || [];
  const counts = new Map();
  let freeCount = 0;
  let favCount = 0;

  for (const ev of events) {
    counts.set(ev.category, (counts.get(ev.category) || 0) + 1);
    if (ev.isFree) freeCount++;
    if (isFavorite(ev)) favCount++;
  }

  const chips = [
    { key: 'Toate', label: 'Toate', count: events.length },
    ...(freeCount > 0 ? [{ key: 'Intrare liberă', label: 'Intrare liberă', count: freeCount }] : []),
    ...(favCount > 0 || state.activeFilter === 'Salvate'
      ? [{ key: 'Salvate', label: 'Salvate', count: favCount }]
      : []),
    ...[...counts.entries()].map(([cat, count]) => ({
      key: cat,
      label: `${getCatMeta(cat).emoji} ${cat}`,
      count,
    })),
  ];

  els.categoryChips.innerHTML = chips
    .map((chip) => {
      const active = state.activeFilter === chip.key ? 'active' : '';
      return `<button type="button" class="chip ${active}" role="tab" aria-selected="${
        active ? 'true' : 'false'
      }" data-filter="${escapeHtml(chip.key)}">
        <span>${escapeHtml(chip.label)}</span>
        <span class="chip-count">${chip.count}</span>
      </button>`;
    })
    .join('');
}

function getFilteredEvents() {
  const events = state.dayData?.events || [];
  const q = state.searchQuery.trim().toLowerCase();

  return events.filter((ev) => {
    if (state.activeFilter === 'Intrare liberă' && !ev.isFree) return false;
    if (state.activeFilter === 'Salvate' && !isFavorite(ev)) return false;
    if (
      state.activeFilter !== 'Toate' &&
      state.activeFilter !== 'Intrare liberă' &&
      state.activeFilter !== 'Salvate' &&
      ev.category !== state.activeFilter
    ) {
      return false;
    }

    if (q) {
      const haystack = `${ev.title} ${ev.venue} ${ev.neighborhood} ${ev.category} ${ev.summary}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

function buildMediaHtml(ev, isLarge = false) {
  const meta = getCatMeta(ev.category);
  const imgUrl = safeUrl(ev.image);
  const fallback = `<div class="media-fallback ${isLarge ? 'media-fallback-lg' : ''}" style="background:${meta.bg}">
    <span>${meta.emoji}</span>
  </div>`;

  if (!imgUrl) return fallback;
  return `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(ev.title)}" loading="lazy" data-fallback-emoji="${escapeHtml(
    meta.emoji
  )}" data-fallback-bg="${escapeHtml(meta.bg)}" data-fallback-lg="${isLarge ? '1' : '0'}" />`;
}

function bindImageFallbacks(container) {
  container.querySelectorAll('img[data-fallback-emoji]').forEach((img) => {
    img.addEventListener(
      'error',
      () => {
        const div = document.createElement('div');
        div.className = `media-fallback ${img.dataset.fallbackLg === '1' ? 'media-fallback-lg' : ''}`;
        div.style.background = img.dataset.fallbackBg;
        div.innerHTML = `<span>${escapeHtml(img.dataset.fallbackEmoji)}</span>`;
        img.replaceWith(div);
      },
      { once: true }
    );
  });
}

function heartSvg(filled) {
  return `<svg viewBox="0 0 24 24" width="16" height="16" fill="${
    filled ? 'currentColor' : 'none'
  }" stroke="currentColor" stroke-width="2">
    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
  </svg>`;
}

function renderEvents() {
  renderChips();
  updateFavoritesBadge();

  const filtered = getFilteredEvents();
  if (!filtered.length) {
    els.featuredSection.hidden = true;
    els.eventsList.innerHTML = '';
    els.emptyState.hidden = false;
    if (state.activeFilter === 'Salvate') {
      els.emptyTitle.textContent = 'Nu ai evenimente salvate pentru această zi';
      els.emptyDesc.textContent = 'Apasă pe inimioara de pe orice card pentru a-l păstra la îndemână.';
    } else {
      els.emptyTitle.textContent = 'Niciun eveniment găsit';
      els.emptyDesc.textContent = 'Încearcă alt filtru sau șterge căutarea pentru a vedea toată selecția zilei.';
    }
    return;
  }

  els.emptyState.hidden = true;
  const showHero = state.activeFilter === 'Toate' && !state.searchQuery.trim();
  const featured = showHero ? filtered.filter((e) => e.featured) : [];
  const rest = showHero ? filtered.filter((e) => !e.featured) : filtered;

  if (featured.length > 0) {
    els.featuredSection.hidden = false;
    els.featuredSection.innerHTML = featured
      .map((ev) => {
        const fav = isFavorite(ev);
        return `<article class="featured-card" data-id="${escapeHtml(ev.id)}">
          <div class="featured-media">
            ${buildMediaHtml(ev, true)}
            <div class="featured-overlay">
              <div class="featured-top">
                <span class="featured-badge">⭐ Alegerea zilei · ${escapeHtml(ev.category)}</span>
                <button type="button" class="fav-btn overlay ${fav ? 'active' : ''}" data-fav="${escapeHtml(
          ev.id
        )}" aria-label="Salvează">${heartSvg(fav)}</button>
              </div>
              <div class="featured-bottom">
                <h2 class="featured-title">${escapeHtml(ev.title)}</h2>
                <div class="featured-meta">
                  <span>🕒 ${escapeHtml(ev.time)}</span>
                  <span>📍 ${escapeHtml(ev.venue)}</span>
                  <span>${escapeHtml(ev.price)}</span>
                </div>
              </div>
            </div>
          </div>
        </article>`;
      })
      .join('');
    bindImageFallbacks(els.featuredSection);
  } else {
    els.featuredSection.hidden = true;
    els.featuredSection.innerHTML = '';
  }

  els.eventsList.innerHTML = rest
    .map((ev) => {
      const fav = isFavorite(ev);
      return `<article class="event-card" data-id="${escapeHtml(ev.id)}">
        <div class="card-media">${buildMediaHtml(ev, false)}</div>
        <div class="card-body">
          <div>
            <div class="card-top">
              <span class="card-cat">${escapeHtml(ev.category)}</span>
              <button type="button" class="fav-btn ${fav ? 'active' : ''}" data-fav="${escapeHtml(
        ev.id
      )}" aria-label="Salvează">${heartSvg(fav)}</button>
            </div>
            <h3 class="card-title">${escapeHtml(ev.title)}</h3>
            <p class="card-venue">${escapeHtml(ev.venue)}${
        ev.neighborhood && ev.neighborhood !== ev.venue ? ` · ${escapeHtml(ev.neighborhood)}` : ''
      }</p>
          </div>
          <div class="card-footer">
            <span class="meta-pill">🕒 ${escapeHtml(ev.time)}</span>
            <span class="meta-pill ${ev.isFree ? 'free' : ''}">${escapeHtml(ev.price)}</span>
          </div>
        </div>
      </article>`;
    })
    .join('');

  bindImageFallbacks(els.eventsList);
}

function downloadIcs(ev) {
  const dateStr = (state.currentDate || '2026-12-26').replace(/-/g, '');
  const timeMatch = String(ev.time || '').match(/(\d{1,2}):(\d{2})/);
  const startHour = timeMatch ? Number(timeMatch[1]) : 19;
  const startMin = timeMatch ? Number(timeMatch[2]) : 0;
  const pad = (n) => String(n).padStart(2, '0');
  const endHour = (startHour + 2) % 24;

  const esc = (s) => String(s || '').replace(/[\r\n]+/g, ' ').replace(/([,;\\])/g, '\\$1');
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Bucuresti Azi//RO',
    'BEGIN:VEVENT',
    `UID:${ev.id}-${dateStr}@bucuresti-azi`,
    `DTSTART:${dateStr}T${pad(startHour)}${pad(startMin)}00`,
    `DTEND:${dateStr}T${pad(endHour)}${pad(startMin)}00`,
    `SUMMARY:${esc(ev.title)}`,
    `LOCATION:${esc(`${ev.venue}, București`)}`,
    `DESCRIPTION:${esc(`${ev.summary}${ev.url ? ' - ' + ev.url : ''}`)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${ev.id}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Eveniment descărcat (.ics)');
}

async function shareEvent(ev) {
  const link = safeUrl(ev.url) || window.location.href;
  const text = `${ev.title} — ${ev.venue} (${ev.time}) · ${link}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: ev.title, text, url: link });
      return;
    } catch {
      // user cancelled or unsupported
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    showToast('Link copiat în clipboard');
  } catch {
    showToast('Nu am putut copia linkul');
  }
}

function renderSheet(ev) {
  const fav = isFavorite(ev);
  const directUrl = safeUrl(ev.url);
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${ev.venue} București`
  )}`;
  const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(`${ev.title} București`)}`;

  els.sheetBody.innerHTML = `
    <div class="sheet-hero">${buildMediaHtml(ev, true)}</div>
    <div class="sheet-content">
      <div class="card-top">
        <span class="card-cat">${escapeHtml(getCatMeta(ev.category).emoji)} ${escapeHtml(ev.category)}</span>
      </div>
      <h2 class="sheet-title" id="sheet-title">${escapeHtml(ev.title)}</h2>
      <div class="sheet-meta-grid">
        <div class="sheet-meta-item">
          <span class="sheet-meta-label">Ora</span>
          <span class="sheet-meta-value">🕒 ${escapeHtml(ev.time)}</span>
        </div>
        <div class="sheet-meta-item">
          <span class="sheet-meta-label">Preț</span>
          <span class="sheet-meta-value">${escapeHtml(ev.price)}</span>
        </div>
        <div class="sheet-meta-item">
          <span class="sheet-meta-label">Locație</span>
          <span class="sheet-meta-value">📍 ${escapeHtml(ev.venue)}</span>
        </div>
        <div class="sheet-meta-item">
          <span class="sheet-meta-label">Zonă</span>
          <span class="sheet-meta-value">${escapeHtml(ev.neighborhood || 'București')}</span>
        </div>
      </div>
      <p class="sheet-summary">${escapeHtml(ev.summary)}</p>
      ${
        ev.highlight
          ? `<div class="sheet-highlight"><strong>De ce merită:</strong> ${escapeHtml(ev.highlight)}</div>`
          : ''
      }
      <div class="sheet-actions">
        <a href="${escapeHtml(directUrl || searchUrl)}" target="_blank" rel="noopener noreferrer" class="btn-primary">
          ${directUrl ? 'Vezi detalii & bilete ↗' : 'Caută detalii pe Google ↗'}
        </a>
        <a href="${escapeHtml(mapsUrl)}" target="_blank" rel="noopener noreferrer" class="btn-secondary">
          📍 Google Maps
        </a>
        <button type="button" class="btn-secondary" id="sheet-ics">📅 Calendar</button>
        <button type="button" class="btn-secondary" id="sheet-fav">${fav ? '❤️ Salvat' : '🤍 Salvează'}</button>
        <button type="button" class="btn-secondary" id="sheet-share">🔗 Distribuie</button>
      </div>
      <p class="sheet-source">Sursă: ${escapeHtml(ev.source || 'București Azi')}</p>
    </div>
  `;

  bindImageFallbacks(els.sheetBody);
  document.getElementById('sheet-ics').addEventListener('click', () => downloadIcs(ev));
  document.getElementById('sheet-fav').addEventListener('click', () => toggleFavorite(ev));
  document.getElementById('sheet-share').addEventListener('click', () => shareEvent(ev));
}

function openSheet(eventId) {
  const ev = (state.dayData?.events || []).find((e) => e.id === eventId);
  if (!ev) return;
  state.selectedEvent = ev;
  renderSheet(ev);
  els.sheetBackdrop.hidden = false;
  document.body.style.overflow = 'hidden';
}

function closeSheet() {
  state.selectedEvent = null;
  els.sheetBackdrop.hidden = true;
  document.body.style.overflow = '';
}

async function loadDay(dateStr) {
  renderSkeletons();
  const targetUrl = dateStr ? `/data/${encodeURIComponent(dateStr)}.json` : '/data/latest.json';

  try {
    const res = await fetch(`${targetUrl}?v=${Date.now()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.dayData = data;
    state.currentDate = data.date;
    state.activeFilter = 'Toate';

    els.dayLabel.textContent = data.dayLabel || data.date;
    els.eventCount.textContent = `${data.events.length} ${
      data.events.length === 1 ? 'eveniment' : 'evenimente'
    }`;
    els.dayIntro.textContent = data.intro || '';
    els.sampleNote.hidden = !data.isSample;
    els.updatedMeta.textContent = formatUpdatedTime(data.generatedAt);

    const url = new URL(window.location.href);
    url.searchParams.set('date', data.date);
    window.history.replaceState({}, '', url);

    renderArchiveNav();
    renderEvents();
  } catch (err) {
    els.eventsList.innerHTML = '';
    els.emptyState.hidden = false;
    els.emptyTitle.textContent = 'Nu am putut încărca lista zilei';
    els.emptyDesc.textContent = `A apărut o eroare la încărcarea datelor (${err.message}).`;
  }
}

async function init() {
  const savedTheme = (() => {
    try {
      return localStorage.getItem(THEME_KEY);
    } catch {
      return null;
    }
  })();
  applyTheme(savedTheme || 'dark');

  try {
    const res = await fetch(`/data/index.json?v=${Date.now()}`);
    if (res.ok) {
      const idx = await res.json();
      if (Array.isArray(idx)) state.archiveIndex = idx;
    }
  } catch {
    state.archiveIndex = [];
  }

  const params = new URLSearchParams(window.location.search);
  const requestedDate = params.get('date');
  const initialDate =
    requestedDate && state.archiveIndex.some((i) => i.date === requestedDate)
      ? requestedDate
      : state.archiveIndex[0]?.date || null;

  await loadDay(initialDate);
}

// Event listeners
els.themeToggle.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme');
  applyTheme(current === 'dark' ? 'light' : 'dark');
});

els.favoritesShortcut.addEventListener('click', () => {
  state.activeFilter = state.activeFilter === 'Salvate' ? 'Toate' : 'Salvate';
  renderEvents();
});

els.archivePills.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-date]');
  if (!btn || btn.dataset.date === state.currentDate) return;
  loadDay(btn.dataset.date);
});

els.archiveSelect.addEventListener('change', (e) => {
  if (e.target.value && e.target.value !== state.currentDate) {
    loadDay(e.target.value);
  }
});

els.categoryChips.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-filter]');
  if (!btn) return;
  state.activeFilter = btn.dataset.filter;
  renderEvents();
});

els.searchInput.addEventListener('input', (e) => {
  state.searchQuery = e.target.value;
  els.searchClear.hidden = !state.searchQuery;
  renderEvents();
});

els.searchClear.addEventListener('click', () => {
  state.searchQuery = '';
  els.searchInput.value = '';
  els.searchClear.hidden = true;
  renderEvents();
});

els.resetFilters.addEventListener('click', () => {
  state.activeFilter = 'Toate';
  state.searchQuery = '';
  els.searchInput.value = '';
  els.searchClear.hidden = true;
  renderEvents();
});

function handleCardClick(e) {
  const favBtn = e.target.closest('[data-fav]');
  if (favBtn) {
    e.stopPropagation();
    const ev = (state.dayData?.events || []).find((x) => x.id === favBtn.dataset.fav);
    if (ev) toggleFavorite(ev);
    return;
  }
  const card = e.target.closest('[data-id]');
  if (card) openSheet(card.dataset.id);
}

els.featuredSection.addEventListener('click', handleCardClick);
els.eventsList.addEventListener('click', handleCardClick);

els.sheetClose.addEventListener('click', closeSheet);
els.sheetBackdrop.addEventListener('click', (e) => {
  if (e.target === els.sheetBackdrop) closeSheet();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !els.sheetBackdrop.hidden) closeSheet();
});

init();
