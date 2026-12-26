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
const CITY_KEY = 'evenimente_azi_city_v1';

const state = {
  cities: [],
  currentCity: null,
  archiveIndex: [],
  currentDate: null,
  dayData: null,
  activeFilter: 'Toate',
  searchQuery: '',
  historyQuery: '',
  favorites: new Set(loadFavorites()),
  selectedEvent: null,
};

const els = {
  brandTitle: document.getElementById('brand-title'),
  updatedMeta: document.getElementById('updated-meta'),
  citySwitcher: document.getElementById('city-switcher'),
  archiveBar: document.getElementById('archive-bar'),
  archivePills: document.getElementById('archive-pills'),
  historyToggle: document.getElementById('history-toggle'),
  historyToggleLabel: document.getElementById('history-toggle-label'),
  historyPopover: document.getElementById('history-popover'),
  historySearch: document.getElementById('history-search'),
  historyList: document.getElementById('history-list'),
  historyCloseBtn: document.getElementById('history-close-btn'),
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

function getCitySlug() {
  return state.currentCity?.slug || 'bucuresti';
}

function getCityName() {
  return state.currentCity?.name || 'București';
}

function updateCityHeading() {
  const name = getCityName();
  els.brandTitle.textContent = `${name} Azi`;
  document.title = `${name} Azi — Evenimente și activități zilnice`;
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
  els.themeColorMeta.setAttribute('content', valid === 'light' ? '#e5e1d8' : '#181a1e');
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
  return (
    CATEGORY_META[category] || {
      emoji: '📍',
      bg: 'linear-gradient(135deg, #374151, #1f2937)',
    }
  );
}

function getFavoriteKey(ev) {
  return `${getCitySlug()}::${state.currentDate || 'latest'}::${ev.id}`;
}

function isFavorite(ev) {
  return (
    state.favorites.has(getFavoriteKey(ev)) ||
    (getCitySlug() === 'bucuresti' &&
      state.favorites.has(`${state.currentDate || 'latest'}::${ev.id}`))
  );
}

function toggleFavorite(ev) {
  const key = getFavoriteKey(ev);
  const legacyKey = `${state.currentDate || 'latest'}::${ev.id}`;
  if (isFavorite(ev)) {
    state.favorites.delete(key);
    if (getCitySlug() === 'bucuresti') state.favorites.delete(legacyKey);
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

function getBucharestDateStr(offsetDays = 0) {
  const dt = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Bucharest',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dt);
}

function formatShortDate(dateStr) {
  const today = getBucharestDateStr(0);
  const tomorrow = getBucharestDateStr(1);
  const yesterday = getBucharestDateStr(-1);
  if (dateStr === today) return 'Azi';
  if (dateStr === tomorrow) return 'Mâine';
  if (dateStr === yesterday) return 'Ieri';
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'short' }).format(dt);
  } catch {
    return dateStr;
  }
}

function formatLongHistoryDate(dateStr) {
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const formatted = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long' }).format(dt);
    return formatted.replace(/\b\w/g, (c) => c.toUpperCase());
  } catch {
    return dateStr;
  }
}

function formatUpdatedTime(iso) {
  const cityName = getCityName();
  if (!iso) return `Actualizat zilnic la 10:00 · ${cityName}`;
  try {
    const dt = new Date(iso);
    const time = new Intl.DateTimeFormat('ro-RO', {
      timeZone: 'Europe/Bucharest',
      hour: '2-digit',
      minute: '2-digit',
    }).format(dt);
    return `Actualizat la ${time} · ${cityName}`;
  } catch {
    return `Actualizat zilnic la 10:00 · ${cityName}`;
  }
}

function renderSkeletons() {
  els.featuredSection.hidden = true;
  els.emptyState.hidden = true;
  els.eventsList.innerHTML = Array.from(
    { length: 4 },
    () => '<div class="skeleton-card"></div>'
  ).join('');
}

function renderCitySwitcher() {
  if (!state.cities || state.cities.length <= 1) {
    els.citySwitcher.hidden = true;
    els.citySwitcher.innerHTML = '';
    return;
  }

  els.citySwitcher.hidden = false;
  const currentSlug = getCitySlug();

  if (state.cities.length <= 4) {
    els.citySwitcher.innerHTML = state.cities
      .map((c) => {
        const active = c.slug === currentSlug ? 'active' : '';
        return `<button type="button" class="city-pill ${active}" data-city="${escapeHtml(
          c.slug
        )}"><span>${escapeHtml(c.shortName || c.name)}</span><span class="led-dot" aria-hidden="true"></span></button>`;
      })
      .join('');
  } else {
    els.citySwitcher.innerHTML = `<select id="city-select" class="city-select" aria-label="Alege orașul">
      ${state.cities
        .map((c) => {
          const selected = c.slug === currentSlug ? 'selected' : '';
          return `<option value="${escapeHtml(c.slug)}" ${selected}>${escapeHtml(
            c.name
          )}</option>`;
        })
        .join('')}
    </select>`;
  }
}

function renderHistoryList() {
  const q = state.historyQuery.trim().toLowerCase();
  const filtered = state.archiveIndex.filter((item) => {
    if (!q) return true;
    const hay = `${item.date} ${item.dayLabel || ''} ${formatLongHistoryDate(item.date)} ${
      item.intro || ''
    }`.toLowerCase();
    return hay.includes(q);
  });

  if (!filtered.length) {
    els.historyList.innerHTML =
      '<div style="text-align:center;font-size:0.8rem;color:var(--text-muted);padding:10px;">Nicio zi găsită.</div>';
    return;
  }

  els.historyList.innerHTML = filtered
    .map((item) => {
      const active = item.date === state.currentDate ? 'active' : '';
      const check = item.date === state.currentDate ? '✓' : '';
      return `<button type="button" class="history-row ${active}" data-date="${escapeHtml(item.date)}">
        <span class="history-row-left">
          <span class="history-check" aria-hidden="true">${check}</span>
          <span class="history-row-date">${escapeHtml(formatLongHistoryDate(item.date))}</span>
        </span>
        <span class="history-row-count">${item.count} evenimente</span>
      </button>`;
    })
    .join('');
}

function openHistoryPopover() {
  state.historyQuery = '';
  els.historySearch.value = '';
  renderHistoryList();
  els.historyPopover.hidden = false;
  els.historyToggle.setAttribute('aria-expanded', 'true');
}

function closeHistoryPopover() {
  els.historyPopover.hidden = true;
  els.historyToggle.setAttribute('aria-expanded', 'false');
}

function renderArchiveNav() {
  const index = state.archiveIndex;
  if (!index.length) {
    els.archivePills.innerHTML = '';
    els.historyToggleLabel.textContent = 'Arhivă';
    return;
  }

  const today = getBucharestDateStr(0);
  const tomorrow = getBucharestDateStr(1);
  const yesterday = getBucharestDateStr(-1);
  const byDate = new Map(index.map((item) => [item.date, item]));

  const tabs = [
    { label: 'Ieri', date: yesterday, exists: byDate.has(yesterday), isTomorrow: false },
    { label: 'Azi', date: today, exists: byDate.has(today), isTomorrow: false },
    { label: 'Mâine', date: tomorrow, exists: byDate.has(tomorrow), isTomorrow: true },
  ];

  els.archivePills.innerHTML = tabs
    .map((tab) => {
      const active = tab.exists && tab.date === state.currentDate ? 'active' : '';
      const tomorrowClass = tab.isTomorrow ? 'date-pill-tomorrow' : '';
      const disabledAttr = tab.exists ? '' : 'disabled aria-disabled="true"';
      return `<button type="button" class="date-pill ${tomorrowClass} ${active}" data-date="${escapeHtml(
        tab.date
      )}" ${disabledAttr}>${escapeHtml(tab.label)}</button>`;
    })
    .join('');

  const currentMeta = byDate.get(state.currentDate);
  els.historyToggleLabel.textContent = currentMeta
    ? `${currentMeta.date} (${currentMeta.count})`
    : 'Arhivă';

  if (!els.historyPopover.hidden) {
    renderHistoryList();
  }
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
  return `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(
    ev.title
  )}" loading="lazy" data-fallback-emoji="${escapeHtml(meta.emoji)}" data-fallback-bg="${escapeHtml(
    meta.bg
  )}" data-fallback-lg="${isLarge ? '1' : '0'}" />`;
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
  return `<svg viewBox="0 0 24 24" width="15" height="15" fill="${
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
      els.emptyDesc.textContent =
        'Apasă pe inimioara de pe orice card pentru a-l păstra la îndemână.';
    } else if ((state.dayData?.events || []).length === 0) {
      els.emptyTitle.textContent = `Niciun eveniment încă pentru ${getCityName()}`;
      els.emptyDesc.textContent = 'Lista se actualizează automat zilnic la ora 10:00.';
    } else {
      els.emptyTitle.textContent = 'Niciun eveniment găsit';
      els.emptyDesc.textContent =
        'Încearcă alt filtru sau șterge căutarea pentru a vedea toată selecția zilei.';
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
          <div class="featured-stub-inner">
            <div class="featured-media">
              ${buildMediaHtml(ev, true)}
              <div class="featured-media-bar">
                <span class="featured-badge">★ Alegerea zilei · ${escapeHtml(ev.category)}</span>
                <button type="button" class="fav-btn overlay ${fav ? 'active' : ''}" data-fav="${escapeHtml(
          ev.id
        )}" aria-label="Salvează">${heartSvg(fav)}</button>
              </div>
            </div>
            <div class="featured-stub-body">
              <h2 class="featured-title">${escapeHtml(ev.title)}</h2>
              <div class="featured-meta">
                <span>🕒 ${escapeHtml(ev.time)}</span>
                <span>📍 ${escapeHtml(ev.venue)}</span>
                <span>${escapeHtml(ev.price)}</span>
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
  const cityName = getCityName();
  const dateStr = (state.currentDate || '2026-12-26').replace(/-/g, '');
  const timeMatch = String(ev.time || '').match(/(\d{1,2}):(\d{2})/);
  const startHour = timeMatch ? Number(timeMatch[1]) : 19;
  const startMin = timeMatch ? Number(timeMatch[2]) : 0;
  const pad = (n) => String(n).padStart(2, '0');
  const endHour = (startHour + 2) % 24;

  const esc = (s) =>
    String(s || '')
      .replace(/[\r\n]+/g, ' ')
      .replace(/([,;\\])/g, '\\$1');
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${esc(cityName)} Azi//RO`,
    'BEGIN:VEVENT',
    `UID:${ev.id}-${dateStr}@${getCitySlug()}-azi`,
    `DTSTART:${dateStr}T${pad(startHour)}${pad(startMin)}00`,
    `DTEND:${dateStr}T${pad(endHour)}${pad(startMin)}00`,
    `SUMMARY:${esc(ev.title)}`,
    `LOCATION:${esc(`${ev.venue}, ${cityName}`)}`,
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
  const text = `${ev.title} — ${ev.venue}, ${getCityName()} (${ev.time}) · ${link}`;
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
  const cityName = getCityName();
  const fav = isFavorite(ev);
  const directUrl = safeUrl(ev.url);
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${ev.venue} ${cityName}`
  )}`;
  const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(
    `${ev.title} ${cityName}`
  )}`;

  els.sheetBody.innerHTML = `
    <div class="sheet-topbar">
      <span class="sheet-cat-tag">${escapeHtml(getCatMeta(ev.category).emoji)} ${escapeHtml(
    ev.category
  )}</span>
      <button type="button" class="sheet-close-btn" id="sheet-close-btn" aria-label="Închide">
        <span>Închide</span>
        <span class="sheet-close-x" aria-hidden="true">
          <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
            <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
          </svg>
        </span>
      </button>
    </div>
    <div class="sheet-hero-frame">
      <div class="sheet-hero">${buildMediaHtml(ev, true)}</div>
    </div>
    <div class="sheet-content">
      <h2 class="sheet-title" id="sheet-title">${escapeHtml(ev.title)}</h2>
      <div class="sheet-meta-grid">
        <div class="sheet-meta-item">
          <span class="sheet-meta-label">Ora</span>
          <span class="sheet-meta-value">🕒 ${escapeHtml(ev.time)}</span>
        </div>
        <div class="sheet-meta-item">
          <span class="sheet-meta-label">Locație</span>
          <span class="sheet-meta-value">📍 ${escapeHtml(ev.venue)}</span>
        </div>
        <div class="sheet-meta-item">
          <span class="sheet-meta-label">Zonă</span>
          <span class="sheet-meta-value">🗺️ ${escapeHtml(ev.neighborhood || cityName)}</span>
        </div>
        <div class="sheet-meta-item">
          <span class="sheet-meta-label">Preț</span>
          <span class="sheet-meta-value">🏷️ ${escapeHtml(ev.price)}</span>
        </div>
      </div>
      <p class="sheet-summary">${escapeHtml(ev.summary)}</p>
      ${
        ev.highlight
          ? `<div class="sheet-highlight"><strong>De ce merită:</strong><br/>${escapeHtml(
              ev.highlight
            )}</div>`
          : ''
      }
      <div class="sheet-actions">
        <a href="${escapeHtml(
          directUrl || searchUrl
        )}" target="_blank" rel="noopener noreferrer" class="btn-primary">
          🎫 ${directUrl ? 'Vezi detalii & bilete' : 'Caută detalii pe Google'}
        </a>
        <a href="${escapeHtml(mapsUrl)}" target="_blank" rel="noopener noreferrer" class="btn-secondary">
          📍 Google Maps
        </a>
        <button type="button" class="btn-secondary" id="sheet-ics">📅 Calendar</button>
        <button type="button" class="btn-secondary" id="sheet-fav">${
          fav ? '❤️ Salvat' : '🔖 Salvează'
        }</button>
        <button type="button" class="btn-secondary" id="sheet-share">🔗 Distribuie</button>
      </div>
      <p class="sheet-source">Sursă: ${escapeHtml(ev.source || `${cityName} Azi`)}</p>
    </div>
  `;

  bindImageFallbacks(els.sheetBody);
  document.getElementById('sheet-close-btn').addEventListener('click', closeSheet);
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
  const citySlug = getCitySlug();
  const targetUrl = dateStr
    ? `/data/${encodeURIComponent(citySlug)}/${encodeURIComponent(dateStr)}.json`
    : `/data/${encodeURIComponent(citySlug)}/latest.json`;

  try {
    const res = await fetch(`${targetUrl}?v=${Date.now()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.dayData = data;
    state.currentDate = data.date;
    state.activeFilter = 'Toate';

    updateCityHeading();
    els.dayLabel.textContent = data.dayLabel || data.date;
    els.eventCount.textContent = `${data.events.length} ${
      data.events.length === 1 ? 'eveniment' : 'evenimente'
    }`;
    els.dayIntro.textContent = data.intro || '';
    els.sampleNote.hidden = !data.isSample;
    els.updatedMeta.textContent = formatUpdatedTime(data.generatedAt);

    const url = new URL(window.location.href);
    url.searchParams.set('city', citySlug);
    url.searchParams.set('date', data.date);
    window.history.replaceState({}, '', url);

    renderCitySwitcher();
    renderArchiveNav();
    renderEvents();
  } catch (err) {
    els.eventsList.innerHTML = '';
    els.emptyState.hidden = false;
    els.emptyTitle.textContent = 'Nu am putut încărca lista zilei';
    els.emptyDesc.textContent = `A apărut o eroare la încărcarea datelor (${err.message}).`;
  }
}

async function selectCity(citySlug, requestedDate = null) {
  const matched = state.cities.find((c) => c.slug === citySlug) || state.cities[0];
  if (!matched) return;

  state.currentCity = matched;
  state.searchQuery = '';
  els.searchInput.value = '';
  els.searchClear.hidden = true;
  closeHistoryPopover();

  try {
    localStorage.setItem(CITY_KEY, matched.slug);
  } catch {
    // ignore
  }

  updateCityHeading();
  renderCitySwitcher();

  try {
    const res = await fetch(`/data/${encodeURIComponent(matched.slug)}/index.json?v=${Date.now()}`);
    if (res.ok) {
      const idx = await res.json();
      state.archiveIndex = Array.isArray(idx) ? idx : [];
    } else {
      state.archiveIndex = [];
    }
  } catch {
    state.archiveIndex = [];
  }

  const todayStr = getBucharestDateStr(0);
  const initialDate =
    requestedDate && state.archiveIndex.some((i) => i.date === requestedDate)
      ? requestedDate
      : state.archiveIndex.some((i) => i.date === todayStr)
      ? todayStr
      : state.archiveIndex[0]?.date || null;

  await loadDay(initialDate);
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
    const res = await fetch(`/data/cities.json?v=${Date.now()}`);
    if (res.ok) {
      const parsed = await res.json();
      if (Array.isArray(parsed)) {
        state.cities = parsed.filter((c) => c && c.enabled && c.slug && c.name);
      }
    }
  } catch {
    state.cities = [];
  }

  if (state.cities.length === 0) {
    state.cities = [{ slug: 'bucuresti', name: 'București', shortName: 'București', enabled: true }];
  }

  const params = new URLSearchParams(window.location.search);
  const urlCity = params.get('city');
  const savedCity = (() => {
    try {
      return localStorage.getItem(CITY_KEY);
    } catch {
      return null;
    }
  })();

  const initialCitySlug =
    (urlCity && state.cities.some((c) => c.slug === urlCity) && urlCity) ||
    (savedCity && state.cities.some((c) => c.slug === savedCity) && savedCity) ||
    state.cities[0].slug;

  await selectCity(initialCitySlug, params.get('date'));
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

els.citySwitcher.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-city]');
  if (!btn || btn.dataset.city === getCitySlug()) return;
  selectCity(btn.dataset.city);
});

els.citySwitcher.addEventListener('change', (e) => {
  if (e.target.id === 'city-select' && e.target.value !== getCitySlug()) {
    selectCity(e.target.value);
  }
});

els.archivePills.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-date]');
  if (!btn || btn.disabled || btn.dataset.date === state.currentDate) return;
  closeHistoryPopover();
  loadDay(btn.dataset.date);
});

els.historyToggle.addEventListener('click', (e) => {
  e.stopPropagation();
  if (els.historyPopover.hidden) openHistoryPopover();
  else closeHistoryPopover();
});

els.historyCloseBtn.addEventListener('click', closeHistoryPopover);

els.historySearch.addEventListener('input', (e) => {
  state.historyQuery = e.target.value;
  renderHistoryList();
});

els.historyList.addEventListener('click', (e) => {
  const row = e.target.closest('[data-date]');
  if (!row) return;
  closeHistoryPopover();
  if (row.dataset.date !== state.currentDate) {
    loadDay(row.dataset.date);
  }
});

document.addEventListener('click', (e) => {
  if (!els.historyPopover.hidden && !els.archiveBar.contains(e.target)) {
    closeHistoryPopover();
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

els.sheetBackdrop.addEventListener('click', (e) => {
  if (e.target === els.sheetBackdrop) closeSheet();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!els.sheetBackdrop.hidden) closeSheet();
    else if (!els.historyPopover.hidden) closeHistoryPopover();
  }
});

init();
