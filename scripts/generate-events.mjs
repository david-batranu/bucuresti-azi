import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'public', 'data');
const CITIES_PATH = path.join(DATA_DIR, 'cities.json');

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const ALLOWED_CATEGORIES = [
  'Concerte',
  'Teatru',
  'Expoziții',
  'Stand-up & Show',
  'Film',
  'Party & Club',
  'Familie & Târguri',
  'Gastronomie',
  'Outdoor & Plimbare',
];

const MODEL_CHAIN = [
  process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.5-flash',
].filter((m, i, arr) => m && arr.indexOf(m) === i);

const EVENTS_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    intro: { type: 'STRING' },
    events: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          ref: { type: 'STRING', nullable: true },
          title: { type: 'STRING' },
          category: { type: 'STRING', enum: ALLOWED_CATEGORIES },
          summary: { type: 'STRING' },
          highlight: { type: 'STRING' },
          time: { type: 'STRING' },
          venue: { type: 'STRING' },
          neighborhood: { type: 'STRING' },
          price: { type: 'STRING' },
          isFree: { type: 'BOOLEAN' },
          featured: { type: 'BOOLEAN' },
        },
        required: ['title', 'category', 'summary', 'time', 'venue', 'price', 'isFree', 'featured'],
      },
    },
  },
  required: ['intro', 'events'],
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function getBucharestDateInfo(offsetDays = 0) {
  const now = new Date();
  const target = new Date(now.getTime() + offsetDays * 86400000);
  const dateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Bucharest',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(target);

  const rawLabel = new Intl.DateTimeFormat('ro-RO', {
    timeZone: 'Europe/Bucharest',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(target);

  const dayLabel = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Bucharest',
    year: 'numeric',
    day: '2-digit',
    month: '2-digit',
  }).formatToParts(target);

  const year = Number(parts.find((p) => p.type === 'year')?.value || target.getFullYear());
  const dayNum = Number(parts.find((p) => p.type === 'day')?.value || 1);
  const monthNum = Number(parts.find((p) => p.type === 'month')?.value || 1);
  const monthNameRo = new Intl.DateTimeFormat('ro-RO', {
    timeZone: 'Europe/Bucharest',
    month: 'long',
  })
    .format(target)
    .toLowerCase();

  return {
    date: dateStr,
    dayLabel,
    year,
    dayNum,
    monthNum,
    monthNameRo,
    generatedAt: now.toISOString(),
  };
}

function getTargetCityArg() {
  const cliArg = process.argv.find((a) => a.startsWith('--city='));
  if (cliArg) return cliArg.slice('--city='.length).trim().toLowerCase();
  return (process.env.TARGET_CITY || '').trim().toLowerCase();
}

async function loadCities() {
  const raw = await fs.readFile(CITIES_PATH, 'utf8');
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error('public/data/cities.json trebuie să fie un array de orașe.');
  }
  const enabled = parsed.filter((c) => c && c.enabled && c.slug && c.name);
  const target = getTargetCityArg();
  if (!target) return enabled;
  const matched = enabled.filter((c) => String(c.slug).toLowerCase() === target);
  if (matched.length === 0) {
    throw new Error(
      `Orașul "${target}" nu există sau nu are "enabled": true în public/data/cities.json.`
    );
  }
  return matched;
}

function decodeHtml(str = '') {
  return String(str)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&hellip;/gi, '…')
    .replace(/&middot;/gi, '·')
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch {
        return '';
      }
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      try {
        return String.fromCodePoint(parseInt(dec, 10));
      } catch {
        return '';
      }
    });
}

function stripTags(html = '') {
  return decodeHtml(
    String(html)
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

function isSafeHttpsUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed.startsWith('https://')) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function slugify(text) {
  return (
    String(text || 'eveniment')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'eveniment'
  );
}

function extractOgImage(html, baseUrl) {
  if (!html) return '';
  const patterns = [
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i,
    /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image["']/i,
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (!m?.[1]) continue;
    const raw = decodeHtml(m[1]).trim();
    if (!raw) continue;
    try {
      const resolved = new URL(raw, baseUrl).toString();
      if (isSafeHttpsUrl(resolved)) return resolved;
    } catch {
      // ignore invalid url
    }
  }
  return '';
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchHtml(url, timeoutMs = 15000) {
  const res = await fetchWithTimeout(
    url,
    {
      redirect: 'follow',
      headers: {
        'User-Agent': USER_AGENT,
        'Accept-Language': 'ro-RO,ro;q=0.9,en;q=0.8',
      },
    },
    timeoutMs
  );
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} pentru ${url}`);
  }
  return await res.text();
}

async function resolveUrlAndImage(rawUrl, timeoutMs = 6000) {
  if (!isSafeHttpsUrl(rawUrl)) return { url: '', image: '' };
  try {
    const res = await fetchWithTimeout(
      rawUrl,
      {
        redirect: 'follow',
        headers: {
          'User-Agent': USER_AGENT,
          'Accept-Language': 'ro-RO,ro;q=0.9,en;q=0.8',
        },
      },
      timeoutMs
    );
    const finalUrl = isSafeHttpsUrl(res.url) ? res.url : rawUrl;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    let image = '';
    if (res.ok && ct.includes('text/html')) {
      const html = await res.text();
      image = extractOgImage(html.slice(0, 60000), finalUrl);
    }
    return { url: finalUrl, image };
  } catch {
    return { url: rawUrl, image: '' };
  }
}

async function fetchZileSiNopti(city) {
  if (!city.zilesinoptiUrl) return [];
  const results = [];
  try {
    const html = await fetchHtml(city.zilesinoptiUrl);
    const parts = html.split(/<div\s+class=['"]kzn-sw-item['"]>/i).slice(1);
    for (const block of parts) {
      const hrefMatch = block.match(/href="(https:\/\/zilesinopti\.ro\/evenimente\/[^"]+)"/i);
      if (!hrefMatch) continue;
      const url = hrefMatch[1].trim();

      let image = '';
      const bgMatch = block.match(/background-image\s*:\s*url\(([^)]+)\)/i);
      if (bgMatch) {
        image = bgMatch[1].replace(/['"]/g, '').trim();
      } else {
        const imgMatch = block.match(/<img[^>]+src="([^"]+)"/i);
        if (imgMatch) image = imgMatch[1].trim();
      }

      const titleMatch = block.match(
        /<h3[^>]*class="[^"]*kzn-sw-item-titlu[^"]*"[^>]*>([\s\S]*?)<\/h3>/i
      );
      const title = titleMatch ? stripTags(titleMatch[1]) : '';
      if (!title) continue;

      const summaryMatch = block.match(
        /<div[^>]*class="[^"]*kzn-sw-item-sumar[^"]*"[^>]*>([\s\S]*?)<\/div>/i
      );
      const summary = summaryMatch ? stripTags(summaryMatch[1]) : '';

      const dateBlockMatch = block.match(
        /<div[^>]*class="[^"]*kzn-one-event-date[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/i
      );
      const dateText = dateBlockMatch ? stripTags(dateBlockMatch[1]) : '';

      const timeMatch = dateText.match(/\b([0-2]?\d:[0-5]\d)\b/);
      const time = timeMatch ? timeMatch[1] : '';

      const venueMatch = block.match(
        /<div[^>]*class="[^"]*kzn-sw-item-adresa-eveniment[^"]*"[^>]*>([\s\S]*?)<\/div>/i
      );
      const venue = venueMatch ? stripTags(venueMatch[1]) : city.name;

      results.push({
        source: 'Zile și Nopți',
        url,
        image: isSafeHttpsUrl(image) ? image : '',
        title,
        summary,
        dateText,
        time,
        venue,
      });
    }
    console.log(`[${city.slug}][Zile și Nopți] Colectate ${results.length} evenimente.`);
  } catch (err) {
    console.warn(`[${city.slug}][Zile și Nopți] Eroare: ${err.message}`);
  }
  return results;
}

const RO_MONTHS = {
  ian: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  mai: 5,
  iun: 6,
  iul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  noi: 11,
  nov: 11,
  dec: 12,
};

async function fetchIaBilet(city) {
  if (!city.iabiletSlug) return [];
  const results = [];
  const pages = [1, 2, 3].map(
    (p) => `https://www.iabilet.ro/bilete-in-${encodeURIComponent(city.iabiletSlug)}/?page=${p}`
  );

  for (const pageUrl of pages) {
    try {
      const html = await fetchHtml(pageUrl);
      const parts = html.split(/data-event-list="item"/i).slice(1);
      for (const block of parts) {
        const hrefMatch = block.match(/href="(\/bilete-[^"]+)"/i);
        if (!hrefMatch) continue;
        const rawPath = hrefMatch[1].split('?')[0];
        const url = `https://www.iabilet.ro${rawPath}`;

        const imgMatch = block.match(/<img[^>]+src="(https:\/\/[^"]+)"/i);
        const image = imgMatch ? imgMatch[1].trim() : '';

        const dayMatch = block.match(/class="date-day"[^>]*>(\d{1,2})</i);
        const monthMatch = block.match(/class="date-month"[^>]*>([a-zăâîșț]+)</i);
        const day = dayMatch ? dayMatch[1] : '';
        const month = monthMatch ? monthMatch[1].toLowerCase().slice(0, 3) : '';
        const dateText = [day, month].filter(Boolean).join(' ');

        const titleMatch = block.match(/<div class="title">[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i);
        const title = titleMatch ? stripTags(titleMatch[1]) : '';
        if (!title) continue;

        const venueMatch = block.match(/class="venue"[^>]*>([\s\S]*?)<\/a>/i);
        const venue = venueMatch ? stripTags(venueMatch[1]) : city.name;

        let summary = '';
        const mainInfoMatch = block.match(
          /class="col-xs-6 main-info">([\s\S]*?)<\/div>\s*<div class="col-xs-2">/i
        );
        if (mainInfoMatch) {
          const innerDivs = [...mainInfoMatch[1].matchAll(/<div>([\s\S]*?)<\/div>/gi)];
          if (innerDivs.length > 0) {
            summary = stripTags(innerDivs[innerDivs.length - 1][1]);
          }
        }

        results.push({
          source: 'iaBilet',
          url,
          image: isSafeHttpsUrl(image) ? image : '',
          title,
          summary,
          dateText,
          dayNum: day ? Number(day) : null,
          monthNum: month && RO_MONTHS[month] ? RO_MONTHS[month] : null,
          time: '',
          venue,
        });
      }
    } catch (err) {
      console.warn(`[${city.slug}][iaBilet] Eroare pe ${pageUrl}: ${err.message}`);
    }
  }
  console.log(`[${city.slug}][iaBilet] Colectate ${results.length} evenimente.`);
  return results;
}

function extractReadableText(html = '', maxLen = 2200) {
  if (!html) return '';
  const cleaned = String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<header[\s\S]*?<\/header>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<aside[\s\S]*?<\/aside>/gi, ' ');

  const blocks = [...cleaned.matchAll(/<(?:p|li|h2|h3)\b[^>]*>([\s\S]*?)<\/(?:p|li|h2|h3)>/gi)]
    .map((m) => stripTags(m[1]))
    .filter((t) => t.length >= 25 && !/(cookie|abonare|newsletter|copyright|drepturi rezervate)/i.test(t));

  return blocks.join('\n').slice(0, maxLen).trim();
}

async function fetchRssFeeds(city) {
  const feeds = Array.isArray(city.rssFeeds) ? city.rssFeeds : [];
  if (feeds.length === 0) return [];

  const results = [];
  const eventKeywords =
    /(eveniment|concert|t[aâ]rg|cr[aă]ciun|muzeu|expozi|teatru|spectacol|weekend|petrecer|festival|patinoar|program|deschis|gratuit|intrare liber|p[aâ]rtie|schi|poiana|stand-up|film|oper[aă]|filarmonic)/i;

  for (const feed of feeds) {
    if (!feed?.url || !isSafeHttpsUrl(feed.url)) continue;
    try {
      const xml = await fetchHtml(feed.url, 10000);
      const items = xml.split(/<item>/i).slice(1);
      let count = 0;

      for (const block of items.slice(0, 25)) {
        const title = stripTags((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '');
        const link = stripTags((block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || '').trim();
        const desc = stripTags(
          (block.match(/<description>([\s\S]*?)<\/description>/i) || [])[1] || ''
        );
        if (!title || !isSafeHttpsUrl(link)) continue;
        if (!eventKeywords.test(`${title} ${desc}`)) continue;

        const mediaMatch =
          block.match(/<media:content[^>]+url=["']([^"']+)["']/i) ||
          block.match(/<enclosure[^>]+url=["']([^"']+)["']/i);
        const image = mediaMatch && isSafeHttpsUrl(mediaMatch[1]) ? mediaMatch[1] : '';

        results.push({
          source: feed.name || 'Știri locale',
          url: link,
          image,
          title,
          summary: desc.slice(0, 260),
          articleText: '',
          isDirectGuide: true,
          dateText: '',
          time: '',
          venue: city.name,
        });
        count++;
      }
      console.log(`[${city.slug}][RSS ${feed.name || feed.url}] Colectate ${count} articole relevante.`);
    } catch (err) {
      console.warn(`[${city.slug}][RSS ${feed.name || feed.url}] Eroare: ${err.message}`);
    }
  }
  return results;
}

const NEGATIVE_NEWS_RE =
  /(evacua|înjunghia|injunghia|accident|crim[aă]|omor|poli[țt]i|arest|incendiu|explozie|b[aă]taie|dosar|procuror|trafic de|droguri|\bmort\b|decedat|r[aă]nit|cutremur|alert[aă] meteo|cod galben|cod portocaliu|grev[aă]|protest|parlament|guvern|\bales\b|primar|centru de permanen|farmaci|spital|ambulan|prim[aă]ri.*program)/i;

const SOCIAL_SKIP_RE = /^https:\/\/(?:www\.|m\.)?(?:facebook|instagram|tiktok|youtube|twitter|x)\.com\b/i;

async function queryBraveWeb(query, count, braveKey, withLocale = true) {
  const params = new URLSearchParams({
    q: query,
    freshness: 'pw',
    count: String(count),
  });
  if (withLocale) {
    params.set('country', 'RO');
    params.set('search_lang', 'ro');
  }
  const url = `https://api.search.brave.com/res/v1/web/search?${params.toString()}`;
  const res = await fetchWithTimeout(
    url,
    {
      headers: {
        Accept: 'application/json',
        'X-Subscription-Token': braveKey,
      },
    },
    12000
  );
  if (res.status === 422 && withLocale) {
    return queryBraveWeb(query, count, braveKey, false);
  }
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }
  return await res.json();
}

async function fetchBraveSearch(city, todayInfo, tomorrowInfo) {
  const braveKey = process.env.BRAVE_SEARCH_API_KEY?.trim();
  if (!braveKey) return [];

  const queries = [
    {
      q: `evenimente ${city.name} ${todayInfo.dayNum} ${todayInfo.monthNameRo} ${todayInfo.year}`,
      count: 10,
    },
    {
      q: `evenimente ${city.name} ${tomorrowInfo.dayNum} ${tomorrowInfo.monthNameRo} ${tomorrowInfo.year}`,
      count: 8,
    },
    {
      q: `ce faci in ${city.name} concerte teatru targuri muzee ${todayInfo.monthNameRo} ${todayInfo.year}`,
      count: 8,
    },
  ];

  const seenUrls = new Set();
  const results = [];

  for (let i = 0; i < queries.length; i++) {
    if (i > 0) await sleep(1200);
    const { q, count } = queries[i];
    try {
      const data = await queryBraveWeb(q, count, braveKey, true);
      const webResults = Array.isArray(data?.web?.results) ? data.web.results : [];
      for (const item of webResults) {
        if (results.length >= 18) break;
        const url = String(item?.url || '').trim();
        if (!isSafeHttpsUrl(url) || SOCIAL_SKIP_RE.test(url)) continue;

        const norm = url.toLowerCase().replace(/\/+$/, '');
        if (seenUrls.has(norm)) continue;

        const title = stripTags(item?.title || '');
        if (!title || NEGATIVE_NEWS_RE.test(title)) continue;

        const extras = Array.isArray(item?.extra_snippets)
          ? item.extra_snippets.map((s) => stripTags(s)).filter(Boolean)
          : [];
        const desc = [stripTags(item?.description || ''), ...extras].filter(Boolean).join(' ').slice(0, 500);
        if (NEGATIVE_NEWS_RE.test(desc.slice(0, 180))) continue;

        seenUrls.add(norm);
        const hostname = (() => {
          try {
            return new URL(url).hostname.replace(/^www\./, '');
          } catch {
            return 'Web';
          }
        })();
        const thumb = isSafeHttpsUrl(item?.thumbnail?.src) ? item.thumbnail.src : '';

        results.push({
          source: hostname,
          url,
          image: thumb,
          title,
          summary: desc,
          articleText: '',
          isDirectGuide: true,
          fromBrave: true,
          dateText: '',
          time: '',
          venue: city.name,
        });
      }
    } catch (err) {
      console.warn(`[${city.slug}][Brave Search] Eroare interogare "${q}": ${err.message}`);
    }
  }

  console.log(`[${city.slug}][Brave Search] Colectate ${results.length} rezultate web curate.`);
  return results;
}

async function fetchGoogleNewsRss(city) {
  const results = [];
  const query = `evenimente ${city.name} when:3d`;
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=ro&gl=RO&ceid=RO:ro`;

  const positiveRe =
    /(eveniment|concert|t[aâ]rg|cr[aă]ciun|muzeu|expozi|teatru|spectacol|weekend|petrecer|festival|patinoar|ce faci|program|deschis|p[aâ]rtie|schi|stand-up|film|oper[aă]|filarmonic)/i;

  try {
    const xml = await fetchHtml(url, 10000);
    const items = xml.split(/<item>/i).slice(1);
    for (const block of items) {
      if (results.length >= 10) break;
      const rawTitle = stripTags((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '');
      const link = stripTags((block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || '').trim();
      const publisher = stripTags((block.match(/<source[^>]*>([\s\S]*?)<\/source>/i) || [])[1] || '');
      if (!rawTitle || !isSafeHttpsUrl(link)) continue;
      if (!positiveRe.test(rawTitle) || NEGATIVE_NEWS_RE.test(rawTitle)) continue;

      const title = publisher
        ? rawTitle.replace(new RegExp(`\\s*-\\s*${publisher.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'), '').trim()
        : rawTitle;

      results.push({
        source: publisher ? `Google News · ${publisher}` : 'Google News',
        url: link,
        image: '',
        title,
        summary: publisher ? `Articol din ${publisher}` : '',
        articleText: '',
        isDirectGuide: false,
        fromBrave: false,
        dateText: '',
        time: '',
        venue: city.name,
      });
    }
    console.log(`[${city.slug}][Google News RSS] Colectate ${results.length} articole despre evenimente.`);
  } catch (err) {
    console.warn(`[${city.slug}][Google News RSS] Eroare: ${err.message}`);
  }
  return results;
}

async function enrichGuidePages(city, braveItems, rssItems) {
  const ordered = [
    ...braveItems.filter((item) => isSafeHttpsUrl(item.url)),
    ...rssItems.filter((item) => item.isDirectGuide && isSafeHttpsUrl(item.url)),
  ];
  const seen = new Set();
  const targets = [];
  for (const item of ordered) {
    const norm = item.url.toLowerCase().replace(/\/+$/, '');
    if (seen.has(norm)) continue;
    seen.add(norm);
    targets.push(item);
    if (targets.length >= 8) break;
  }
  if (targets.length === 0) return;

  console.log(
    `[${city.slug}][Guides] Extrag textul complet și og:image pentru ${targets.length} ghiduri/articole...`
  );
  const results = await Promise.allSettled(
    targets.map(async (item) => {
      const html = await fetchHtml(item.url, 7000);
      const og = extractOgImage(html.slice(0, 60000), item.url);
      if (og) item.image = og;
      const text = extractReadableText(html, 2800);
      if (text) item.articleText = text;
      return Boolean(text);
    })
  );
  const ok = results.filter((r) => r.status === 'fulfilled' && r.value).length;
  console.log(`[${city.slug}][Guides] Extrase ${ok}/${targets.length} articole complete.`);
}

function deduplicateAndPrioritize(rawCandidates, dateInfo) {
  const seenUrls = new Set();
  const seenTitles = new Set();
  const unique = [];

  for (const item of rawCandidates) {
    const normUrl = item.url.toLowerCase().replace(/\/+$/, '');
    const normTitle = slugify(item.title);
    if (seenUrls.has(normUrl) || seenTitles.has(normTitle)) continue;
    seenUrls.add(normUrl);
    seenTitles.add(normTitle);

    const dayStr = String(dateInfo.dayNum).padStart(2, '0');
    const monthStr = String(dateInfo.monthNum).padStart(2, '0');
    const matchesToday =
      (item.dayNum === dateInfo.dayNum && item.monthNum === dateInfo.monthNum) ||
      item.dateText.includes(`${dayStr}/${monthStr}`) ||
      item.dateText.includes(`${dateInfo.dayNum}/${monthStr}`);

    const isRss = !['Zile și Nopți', 'iaBilet'].includes(item.source);

    unique.push({
      ...item,
      priority: item.fromBrave
        ? 4
        : matchesToday
        ? 3
        : item.isDirectGuide
        ? 3
        : isRss
        ? 2
        : item.image
        ? 1
        : 0,
    });
  }

  unique.sort((a, b) => b.priority - a.priority);
  return unique.slice(0, 60).map((item, idx) => ({
    ref: `C${idx + 1}`,
    source: item.source,
    url: item.url,
    image: item.image,
    title: item.title,
    summary: item.summary.slice(0, 500),
    articleText: item.articleText || '',
    dateText: item.dateText,
    time: item.time,
    venue: item.venue,
  }));
}

async function discoverAvailableFlashModels(apiKey) {
  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
      apiKey
    )}`;
    const res = await fetchWithTimeout(endpoint, {}, 15000);
    if (!res.ok) return [];
    const data = await res.json();
    const models = Array.isArray(data?.models) ? data.models : [];

    const filtered = models
      .filter((m) => {
        const name = String(m?.name || '').toLowerCase();
        const methods = Array.isArray(m?.supportedGenerationMethods)
          ? m.supportedGenerationMethods
          : [];
        if (!methods.includes('generateContent')) return false;
        if (!name.includes('gemini') || !name.includes('flash')) return false;
        if (/(tts|image|audio|embedding|live|vision|omni|gemini-2\.|preview)/i.test(name)) {
          return false;
        }
        return true;
      })
      .map((m) => String(m.name).replace(/^models\//, ''));

    filtered.sort((a, b) => {
      const aLite = a.includes('lite') ? 1 : 0;
      const bLite = b.includes('lite') ? 1 : 0;
      if (bLite !== aLite) return bLite - aLite;
      const aVer = parseFloat((a.match(/gemini-(\d+(?:\.\d+)?)/i) || [])[1] || '0');
      const bVer = parseFloat((b.match(/gemini-(\d+(?:\.\d+)?)/i) || [])[1] || '0');
      if (bVer !== aVer) return bVer - aVer;
      return a.localeCompare(b);
    });

    return filtered;
  } catch {
    return [];
  }
}

async function researchWithGoogleSearch(apiKey, city, dateInfo, modelsToTry) {
  const researchPrompt = `Fă-mi o listă completă și bine verificată cu activități și evenimente interesante în **${city.name}** (inclusiv zona imediată) pentru ziua de azi: ${dateInfo.dayLabel} (${dateInfo.date}).

Include toate categoriile relevante pentru astăzi:
1. Târguri, evenimente și concerte în aer liber (mai ales cu intrare liberă)
2. Muzee și expoziții deschise astăzi
3. Concerte live și petreceri diseară
4. Teatru, stand-up, film și activități pentru familie / outdoor

Pentru fiecare eveniment scrie: numele exact, ora/programul, locația și adresa/zona, detalii concrete (artiști, atracții), prețul biletelor (sau dacă e intrare liberă) și numele sursei.`;

  for (const model of modelsToTry) {
    try {
      console.log(`[${city.slug}][Search] Căutare web Google Search Grounding (${model})...`);
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const res = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: researchPrompt }] }],
            tools: [{ google_search: {} }],
            generationConfig: {
              temperature: 0.3,
            },
          }),
        },
        45000
      );

      if (!res.ok) {
        const errText = await res.text();
        console.warn(`[${city.slug}][Search] ${model} HTTP ${res.status}: ${errText.slice(0, 220)}`);
        if (res.status === 429) {
          console.warn(
            `[${city.slug}][Search] Cotă 0 pentru Google Search Grounding (Free Tier); opresc încercările.`
          );
          break;
        }
        if (![400, 404, 500, 503].includes(res.status)) break;
        continue;
      }

      const data = await res.json();
      const candidate = data?.candidates?.[0];
      const text = (candidate?.content?.parts || []).map((p) => p?.text || '').join('\n').trim();
      if (!text) continue;

      const chunks = candidate?.groundingMetadata?.groundingChunks || [];
      const seenUris = new Set();
      const rawSources = [];
      for (const ch of chunks) {
        const uri = ch?.web?.uri;
        const title = ch?.web?.title || '';
        if (!uri || !isSafeHttpsUrl(uri) || seenUris.has(uri)) continue;
        seenUris.add(uri);
        rawSources.push({ title, uri });
        if (rawSources.length >= 14) break;
      }

      console.log(
        `[${city.slug}][Search] Briefing primit (${text.length} caractere), ${rawSources.length} surse de rezolvat...`
      );

      const resolvedSources = [];
      const resolved = await Promise.allSettled(
        rawSources.map(async (src) => {
          const info = await resolveUrlAndImage(src.uri, 6000);
          return { title: src.title, url: info.url || src.uri, image: info.image };
        })
      );

      for (const item of resolved) {
        if (item.status !== 'fulfilled') continue;
        const val = item.value;
        if (!val.url || !isSafeHttpsUrl(val.url)) continue;
        if (val.url.includes('vertexaisearch.cloud.google.com')) continue;
        resolvedSources.push({
          ref: `S${resolvedSources.length + 1}`,
          title: val.title,
          url: val.url,
          image: val.image || '',
          source: (() => {
            try {
              return new URL(val.url).hostname.replace(/^www\./, '');
            } catch {
              return 'Web';
            }
          })(),
        });
      }

      console.log(`[${city.slug}][Search] Rezolvate ${resolvedSources.length} surse curate.`);
      return { text, sources: resolvedSources };
    } catch (err) {
      console.warn(`[${city.slug}][Search] Eroare (${model}): ${err.message}`);
    }
  }

  console.warn(
    `[${city.slug}][Search] Google Search Grounding indisponibil; continui cu sursele colectate.`
  );
  return { text: '', sources: [] };
}

function buildPrompt(city, searchResult, candidates, dateInfo, dayRole = 'azi') {
  const isTomorrow = dayRole === 'mâine';
  const searchSection = searchResult?.text
    ? `=== RAPORT LIVE DIN GOOGLE SEARCH (pentru ${city.name}, ${dateInfo.date}) ===
${searchResult.text.slice(0, 6000)}

Surse web verificate (folosește exact codul ref S# dacă preiei un eveniment din raportul de mai sus):
${
  searchResult.sources
    .map((s) => `${s.ref} | ${s.source} | ${s.title} | ${s.url}`)
    .join('\n') || '(fără surse web rezolvate)'
}`
    : '(Raportul Google Search nu a fost disponibil astăzi.)';

  const guideArticles = candidates.filter((c) => c.articleText);
  const guidesSection =
    guideArticles.length > 0
      ? `\n=== ARTICOLE & GHIDURI WEB COMPLETE (pentru ${city.name}) ===\n${guideArticles
          .map(
            (g) =>
              `[${g.ref}] ${g.source} — ${g.title}\n${g.articleText}\n`
          )
          .join('\n')}`
      : '';

  const listText = candidates
    .map(
      (c) =>
        `${c.ref} | Sursă: ${c.source} | Titlu: ${c.title} | Dată: ${c.dateText || 'necunoscută'} | Oră: ${
          c.time || 'n/a'
        } | Locație: ${c.venue || city.name} | Rezumat: ${c.summary || '-'}`
    )
    .join('\n');

  const neighborhoodsExample = city.neighborhoodsHint || 'Centru';

  return `Ești un editor cultural local din ${city.name}. Ziua țintă este **${dayRole.toUpperCase()}**: ${dateInfo.dayLabel} (${dateInfo.date}).
Trebuie să construiești lista interactivă pentru **${dateInfo.dayLabel}** (${dateInfo.date}) în aplicația web "${city.name} Azi".

${searchSection}
${guidesSection}

=== CANDIDAȚI COLECTAȚI AUTOMAT (Brave Search / Zile și Nopți / iaBilet / RSS local / Google News) ===
${listText || '(Nu au fost colectați candidați astăzi.)'}

Reguli stricte:
1. Păstrează DOAR evenimente și activități care au loc în **${city.name}** (și zona imediată/stațiuni lipite de oraș, ex. Poiana Brașov pentru Brașov). Exclude categoric alte orașe îndepărtate, știri negative (accidente, evacuări, infracțiuni) și anunțuri utilitare/medicale (centre de permanență, farmacii, spitale, program primărie)!
2. Selectează STRICT evenimente care au loc în **${dateInfo.dayLabel} (${dateInfo.date})** sau activități/târguri/expoziții în desfășurare și deschise în acea zi. **Exclude concertele sau spectacolele unice care au loc doar în altă zi!**
3. Returnează **OBLIGATORIU între 10 și 15 evenimente/activități** (minim 8 dacă chiar nu există mai multe). **Nu te opri la 4–5 evenimente!**
4. **Extrage fiecare eveniment distinct** din articolele-ghid complete și din titlurile de weekend (dacă un articol menționează concerte concrete, târguri, patinoare, muzee deschise în ${dateInfo.date} — creează un card separat pentru fiecare și atașează-i "ref"-ul articolului sursă!).
5. Dacă sursele colectate au puține evenimente cu dată explicită pentru ${dateInfo.date}, completează cu activități sezoniere / culturale reale deschise în ${dateInfo.date} în ${city.name} (cu "ref": null doar dacă nu apare în nicio sursă).
6. **DIVERSITATE OBLIGATORIE**: combină cât mai multe categorii — târguri/evenimente gratuite în aer liber, muzee/expoziții, concerte live, teatru, petreceri, stand-up, film, activități outdoor. **Nu pune mai mult de 3 evenimente din aceeași categorie**.
7. Pentru fiecare eveniment ales, setează câmpul "ref" cu codul EXACT:
   - "S1", "S2"... dacă provine din sursele Google Search de mai sus,
   - "C1", "C2"... dacă provine din candidații colectați automat sau din articolele-ghid,
   - null doar dacă este o recomandare generală fără sursă exactă.
   Nu inventa URL-uri și nu inventa link-uri către poze.
8. În "summary", include detalii concrete și utile: program, artiști/atracții, prețuri, ce merită știut.
9. Marchează 1–2 evenimente cele mai atractive (ideal diferite ca gen) cu "featured": true.
10. Folosește DOAR una din următoarele categorii exacte: ${ALLOWED_CATEGORIES.join(', ')}.
11. Scrie în limba română naturală, caldă, concisă.

Returnează EXCLUSIV un obiect JSON valid cu structura:
{
  "intro": "Un paragraf scurt (1-2 propoziții) despre atmosfera zilei de ${isTomorrow ? 'mâine' : 'azi'} (${dateInfo.dayLabel}) și ce merită făcut în ${city.name}.",
  "events": [
    {
      "ref": "C1",
      "title": "Titlu clar și atractiv",
      "category": "Familie & Târguri",
      "summary": "Descriere clară în 2-3 propoziții cu detalii concrete (program, artiști, atracții).",
      "highlight": "Un motiv scurt (o propoziție) de ce merită să mergi.",
      "time": "10:00 – 22:00",
      "venue": "Numele locației",
      "neighborhood": "Zona / cartierul (ex: ${neighborhoodsExample})",
      "price": "Ex: Intrare liberă / de la 65 lei / Verifică prețul",
      "isFree": true,
      "featured": false
    }
  ]
}`;
}

async function callGeminiJson(model, apiKey, prompt, includeThinking = true, includeSchema = true) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const generationConfig = {
    temperature: 0.35,
    responseMimeType: 'application/json',
  };
  if (includeSchema) {
    generationConfig.responseSchema = EVENTS_RESPONSE_SCHEMA;
  }
  if (includeThinking) {
    generationConfig.thinkingConfig = {
      thinkingLevel: model.includes('lite') ? 'minimal' : 'low',
    };
  }

  const res = await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig,
      }),
    },
    60000
  );

  if (!res.ok) {
    const errText = await res.text();
    if (res.status === 400 && (includeThinking || includeSchema) && /thinking|schema/i.test(errText)) {
      console.warn(
        `[Gemini] ${model} a respins ${/thinking/i.test(errText) ? 'thinkingConfig' : 'responseSchema'}; reîncerc simplificat.`
      );
      return callGeminiJson(
        model,
        apiKey,
        prompt,
        includeThinking && !/thinking/i.test(errText),
        includeSchema && !/schema/i.test(errText)
      );
    }
    const error = new Error(`Gemini (${model}) HTTP ${res.status}: ${errText.slice(0, 300)}`);
    error.status = res.status;
    throw error;
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error(`Gemini (${model}) a returnat un răspuns gol.`);
  }

  const cleaned = text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
  return JSON.parse(cleaned);
}

async function curateWithGemini(
  city,
  searchResult,
  candidates,
  dateInfo,
  apiKey,
  modelsToTry,
  dayRole = 'azi'
) {
  const prompt = buildPrompt(city, searchResult, candidates, dateInfo, dayRole);
  const tried = new Set();
  let lastError = null;
  let bestFallback = null;

  const tryModels = async (models) => {
    for (const model of models) {
      if (!model || tried.has(model)) continue;
      tried.add(model);

      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          console.log(
            `[${city.slug}][Gemini] Curare JSON cu ${model}${attempt > 1 ? ` (retry ${attempt})` : ''}...`
          );
          const parsed = await callGeminiJson(model, apiKey, prompt);
          const count = Array.isArray(parsed?.events) ? parsed.events.length : 0;
          console.log(`[${city.slug}][Gemini] ${model} a returnat ${count} evenimente.`);

          if (count >= 8) {
            return { parsed, model };
          }
          if (!bestFallback || count > (bestFallback.parsed?.events?.length || 0)) {
            bestFallback = { parsed, model };
          }
          if (count > 0) {
            console.warn(
              `[${city.slug}][Gemini] Doar ${count} evenimente (< 8); încerc următorul model pentru o listă mai bogată.`
            );
            break;
          }
          break;
        } catch (err) {
          lastError = err;
          console.warn(`[${city.slug}][Gemini] ${err.message}`);
          const isJsonError = err instanceof SyntaxError || /JSON/i.test(err.message);
          if ((err.status === 503 || isJsonError) && attempt === 1) {
            if (err.status === 503) await sleep(3000);
            continue;
          }
          if (err.status && ![404, 429, 500, 503].includes(err.status)) {
            return bestFallback;
          }
          break;
        }
      }
    }
    return null;
  };

  const initial = await tryModels(modelsToTry);
  if (initial) return initial;

  if (bestFallback && (bestFallback.parsed?.events?.length || 0) >= 8) {
    return bestFallback;
  }

  if (!bestFallback && (!lastError || !lastError.status || [404, 429, 500, 503].includes(lastError.status))) {
    console.log(`[${city.slug}][Gemini] Căutare automată modele Flash disponibile...`);
    const discovered = await discoverAvailableFlashModels(apiKey);
    if (discovered.length > 0) {
      console.log(`[${city.slug}][Gemini] Modele descoperite: ${discovered.join(', ')}`);
      const fallbackResult = await tryModels(discovered);
      if (fallbackResult) return fallbackResult;
    }
  }

  if (bestFallback) return bestFallback;
  throw lastError || new Error(`Nu am putut obține răspuns de la Gemini API pentru ${city.name}.`);
}

function finalizePayload(city, parsed, model, searchResult, candidates, dateInfo, searchProvider = 'none') {
  const refMap = new Map();
  for (const s of searchResult?.sources || []) refMap.set(s.ref, s);
  for (const c of candidates || []) refMap.set(c.ref, c);

  const rawEvents = Array.isArray(parsed?.events) ? parsed.events : [];
  const usedIds = new Set();

  const events = rawEvents
    .map((ev, index) => {
      const refKey = typeof ev.ref === 'string' ? ev.ref.trim().toUpperCase() : '';
      const sourceItem = refKey ? refMap.get(refKey) : null;

      const title = String(ev.title || sourceItem?.title || '').trim();
      if (!title) return null;

      const category = ALLOWED_CATEGORIES.includes(ev.category)
        ? ev.category
        : 'Outdoor & Plimbare';

      let id = slugify(title);
      if (usedIds.has(id)) id = `${id}-${index + 1}`;
      usedIds.add(id);

      const price = String(ev.price || (ev.isFree ? 'Intrare liberă' : 'Verifică prețul')).trim();
      const isFree =
        Boolean(ev.isFree) ||
        price.toLowerCase().includes('liber') ||
        price.toLowerCase().includes('gratuit');

      return {
        id,
        title,
        category,
        summary: String(ev.summary || sourceItem?.summary || '').trim(),
        highlight: String(ev.highlight || '').trim(),
        time: String(ev.time || sourceItem?.time || 'Vezi program').trim(),
        venue: String(ev.venue || sourceItem?.venue || city.name).trim(),
        neighborhood: String(ev.neighborhood || city.name).trim(),
        price,
        isFree,
        featured: Boolean(ev.featured),
        url: sourceItem && isSafeHttpsUrl(sourceItem.url) ? sourceItem.url : '',
        image: sourceItem && isSafeHttpsUrl(sourceItem.image) ? sourceItem.image : '',
        source: sourceItem ? sourceItem.source : 'Recomandare AI',
      };
    })
    .filter(Boolean);

  if (events.length > 0 && !events.some((e) => e.featured)) {
    events[0].featured = true;
  }

  return {
    city: city.slug,
    cityName: city.name,
    date: dateInfo.date,
    dayLabel: dateInfo.dayLabel,
    generatedAt: dateInfo.generatedAt,
    model,
    usedSearchGrounding: searchProvider !== 'none',
    searchProvider,
    intro:
      String(parsed?.intro || '').trim() ||
      `Iată selecția de azi (${dateInfo.dayLabel}) cu cele mai interesante evenimente și activități din ${city.name}.`,
    events,
  };
}

function extractEventJsonLd(html) {
  if (!html) return { time: '', minPrice: null, image: '' };
  const scripts = [...String(html).matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];

  const findEvents = (node, out = []) => {
    if (!node || typeof node !== 'object') return out;
    if (Array.isArray(node)) {
      for (const item of node) findEvents(item, out);
      return out;
    }
    const type = node['@type'];
    const isEvent =
      type === 'Event' ||
      (Array.isArray(type) && type.some((t) => String(t).includes('Event'))) ||
      (typeof type === 'string' && type.endsWith('Event'));
    if (isEvent) out.push(node);
    if (node['@graph']) findEvents(node['@graph'], out);
    return out;
  };

  for (const m of scripts) {
    try {
      const parsed = JSON.parse(m[1].trim());
      const events = findEvents(parsed);
      if (events.length === 0) continue;
      const ev = events[0];

      let time = '';
      if (typeof ev.startDate === 'string') {
        const tm = ev.startDate.match(/T(\d{2}:\d{2})/);
        if (tm && tm[1] !== '00:00') time = tm[1];
      }

      let minPrice = null;
      const offers = Array.isArray(ev.offers) ? ev.offers : ev.offers ? [ev.offers] : [];
      for (const o of offers) {
        const p = Number(o?.price);
        if (Number.isFinite(p) && p > 0) {
          if (minPrice === null || p < minPrice) minPrice = p;
        }
      }

      let image = '';
      const rawImg = Array.isArray(ev.image) ? ev.image[0] : ev.image;
      const imgUrl = typeof rawImg === 'string' ? rawImg : rawImg?.url || '';
      if (isSafeHttpsUrl(imgUrl)) image = imgUrl;

      if (time || minPrice !== null || image) {
        return { time, minPrice, image };
      }
    } catch {
      // ignore invalid JSON-LD block
    }
  }
  return { time: '', minPrice: null, image: '' };
}

async function enrichEventDetails(city, events) {
  const hasExactTime = (t) => /\b\d{1,2}:\d{2}\b/.test(String(t || ''));
  const hasGenericPrice = (p) => !p || /verific|vezi|necunoscut|n\/a/i.test(String(p));

  const targets = events
    .filter((e) => {
      if (!e.url || !isSafeHttpsUrl(e.url) || e.url.includes('news.google.com')) return false;
      return !hasExactTime(e.time) || hasGenericPrice(e.price) || !e.image;
    })
    .slice(0, 16);

  if (targets.length === 0) return;

  console.log(
    `[${city.slug}][Details] Extrag ore exacte, prețuri și poze din ${targets.length} pagini de evenimente...`
  );
  let timesFound = 0;
  let pricesFound = 0;
  let imagesFound = 0;

  await Promise.allSettled(
    targets.map(async (ev) => {
      try {
        const html = await fetchHtml(ev.url, 6000);
        const ld = extractEventJsonLd(html);

        if (!hasExactTime(ev.time) && ld.time) {
          ev.time = ld.time;
          timesFound++;
        }
        if (hasGenericPrice(ev.price) && ld.minPrice !== null) {
          ev.price = `de la ${Math.round(ld.minPrice)} lei`;
          ev.isFree = false;
          pricesFound++;
        }
        if (!ev.image) {
          const og = extractOgImage(html.slice(0, 60000), ev.url);
          const bestImg = og || ld.image;
          if (bestImg) {
            ev.image = bestImg;
            imagesFound++;
          }
        }
      } catch {
        // păstrează valorile existente dacă pagina nu răspunde
      }
    })
  );

  console.log(
    `[${city.slug}][Details] Actualizate: ${timesFound} ore exacte, ${pricesFound} prețuri, ${imagesFound} poze.`
  );
}

function isSingleEventUrl(url = '') {
  return /(?:iabilet\.ro\/bilete-|zilesinopti\.ro\/evenimente\/|eventbook\.ro\/|ticketstore\.ro\/ro\/bilete\/)/i.test(
    String(url)
  );
}

function getTitleTokens(title = '') {
  const stop = new Set(['de', 'din', 'la', 'in', 'si', 'cu', 'pe', 'pt', 'pentru', 'a', 'al', 'ale', 'ui', 'un', 'o']);
  return slugify(title)
    .split('-')
    .filter((t) => t.length >= 2 && !stop.has(t));
}

function isDuplicateEvent(candidate, existingList) {
  const cUrl = String(candidate?.url || '').toLowerCase().trim().replace(/\/+$/, '');
  const cSlug = slugify(candidate?.title || '');
  const cTokens = new Set(getTitleTokens(candidate?.title || ''));

  for (const ex of existingList) {
    const eUrl = String(ex?.url || '').toLowerCase().trim().replace(/\/+$/, '');
    if (cUrl && eUrl && isSingleEventUrl(cUrl) && cUrl === eUrl) return true;

    const eSlug = slugify(ex?.title || '');
    if (cSlug && eSlug && cSlug === eSlug) return true;

    const eTokens = getTitleTokens(ex?.title || '');
    if (cTokens.size >= 2 && eTokens.length >= 2) {
      let overlap = 0;
      for (const t of eTokens) {
        if (cTokens.has(t)) overlap++;
      }
      const ratio = overlap / Math.min(cTokens.size, eTokens.length);
      if (ratio >= 0.7) return true;
    }
  }
  return false;
}

function mergeEvents(newEvents, existingEvents, maxEvents = 18) {
  const hasExactTime = (t) => /\b\d{1,2}:\d{2}\b/.test(String(t || ''));
  const merged = [...newEvents];
  for (const oldEv of existingEvents) {
    if (!oldEv || !oldEv.title) continue;
    const dupIdx = merged.findIndex((m) => isDuplicateEvent(oldEv, [m]));
    if (dupIdx >= 0) {
      if (!hasExactTime(merged[dupIdx].time) && hasExactTime(oldEv.time)) {
        merged[dupIdx].time = oldEv.time;
      }
      continue;
    }
    if (merged.length < maxEvents) {
      merged.push(oldEv);
    }
  }
  return merged;
}

async function saveCityArchive(city, payload, { updateLatest = true } = {}) {
  const cityDir = path.join(DATA_DIR, city.slug);
  await fs.mkdir(cityDir, { recursive: true });

  const dayPath = path.join(cityDir, `${payload.date}.json`);
  const latestPath = path.join(cityDir, 'latest.json');
  const indexPath = path.join(cityDir, 'index.json');

  // Non-destructive merge: păstrează evenimentele valide generate anterior pentru aceeași zi
  try {
    const existingRaw = await fs.readFile(dayPath, 'utf8');
    const existing = JSON.parse(existingRaw);
    if (
      existing &&
      !existing.isSample &&
      Array.isArray(existing.events) &&
      existing.events.length > 0
    ) {
      const beforeCount = payload.events.length;
      payload.events = mergeEvents(payload.events, existing.events, 18);
      if (payload.events.length > beforeCount) {
        console.log(
          `[${city.slug}][Merge] Păstrate ${
            payload.events.length - beforeCount
          } evenimente anterioare pentru ${payload.date} (total: ${payload.events.length}).`
        );
      }
    }
  } catch {
    // nu există încă fișier pentru această zi
  }

  await fs.writeFile(dayPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  if (updateLatest) {
    await fs.writeFile(latestPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  }

  let index = [];
  try {
    const existing = await fs.readFile(indexPath, 'utf8');
    const parsed = JSON.parse(existing);
    if (Array.isArray(parsed)) index = parsed;
  } catch {
    index = [];
  }

  const entry = {
    date: payload.date,
    dayLabel: payload.dayLabel,
    count: payload.events.length,
    intro: payload.intro.slice(0, 140),
  };

  const merged = [entry, ...index.filter((item) => item && item.date !== payload.date)]
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, 60);

  await fs.writeFile(indexPath, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
  console.log(
    `[${city.slug}][Archive] Salvat ${payload.date}.json (${payload.events.length} evenimente)${
      updateLatest ? ', latest.json' : ''
    } și index.json.`
  );
}

async function generateForCity(city, todayInfo, tomorrowInfo, apiKey) {
  console.log(`\n--- Oraș: ${city.name} (${city.slug}) ---`);
  const hasBraveKey = Boolean(process.env.BRAVE_SEARCH_API_KEY?.trim());
  const [znEvents, ibEvents, rssEvents, gnewsEvents, braveEvents, searchResult] = await Promise.all([
    fetchZileSiNopti(city),
    fetchIaBilet(city),
    fetchRssFeeds(city),
    fetchGoogleNewsRss(city),
    fetchBraveSearch(city, todayInfo, tomorrowInfo),
    hasBraveKey
      ? Promise.resolve({ text: '', sources: [] })
      : researchWithGoogleSearch(apiKey, city, todayInfo, MODEL_CHAIN),
  ]);

  await enrichGuidePages(city, braveEvents, rssEvents);

  const allRaw = [...braveEvents, ...rssEvents, ...znEvents, ...ibEvents, ...gnewsEvents];
  const searchProvider =
    braveEvents.length > 0 ? 'brave' : searchResult?.text ? 'gemini-grounding' : 'none';

  console.log(
    `[${city.slug}][Merge] Raw colectați: ${braveEvents.length} Brave, ${rssEvents.length} RSS, ${znEvents.length} ZN, ${ibEvents.length} iaBilet, ${gnewsEvents.length} GNews + ${searchResult.sources.length} surse Gemini Grounding.`
  );

  // 1. Curare AZI
  const todayCandidates = deduplicateAndPrioritize(allRaw, todayInfo);
  const todayCurated = await curateWithGemini(
    city,
    searchResult,
    todayCandidates,
    todayInfo,
    apiKey,
    MODEL_CHAIN,
    'azi'
  );
  const todayPayload = finalizePayload(
    city,
    todayCurated.parsed,
    todayCurated.model,
    searchResult,
    todayCandidates,
    todayInfo,
    searchProvider
  );
  await enrichEventDetails(city, todayPayload.events);
  await saveCityArchive(city, todayPayload, { updateLatest: true });

  await sleep(1500);

  // 2. Curare MÂINE
  const tomorrowCandidates = deduplicateAndPrioritize(allRaw, tomorrowInfo);
  const tomorrowCurated = await curateWithGemini(
    city,
    searchResult,
    tomorrowCandidates,
    tomorrowInfo,
    apiKey,
    MODEL_CHAIN,
    'mâine'
  );
  const tomorrowPayload = finalizePayload(
    city,
    tomorrowCurated.parsed,
    tomorrowCurated.model,
    searchResult,
    tomorrowCandidates,
    tomorrowInfo,
    searchProvider
  );
  await enrichEventDetails(city, tomorrowPayload.events);
  await saveCityArchive(city, tomorrowPayload, { updateLatest: false });
}

async function main() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'Lipsește variabila de mediu GEMINI_API_KEY. Adaug-o în GitHub Secrets (Settings -> Secrets and variables -> Actions).'
    );
  }

  const cities = await loadCities();
  if (cities.length === 0) {
    console.log('Nu există orașe active în public/data/cities.json.');
    return;
  }

  const todayInfo = getBucharestDateInfo(0);
  const tomorrowInfo = getBucharestDateInfo(1);
  console.log(
    `=== Generare Evenimente pentru Azi (${todayInfo.date}) și Mâine (${tomorrowInfo.date}) · Orașe: ${cities
      .map((c) => c.name)
      .join(', ')} ===`
  );

  for (let i = 0; i < cities.length; i++) {
    await generateForCity(cities[i], todayInfo, tomorrowInfo, apiKey);
    if (i < cities.length - 1) await sleep(2000);
  }
}

main().catch((err) => {
  console.error('[FATAL]', err);
  process.exit(1);
});
