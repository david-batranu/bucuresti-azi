import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'public', 'data');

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
  'gemini-3.8-flash',
  'gemini-2.5-flash',
].filter((m, i, arr) => m && arr.indexOf(m) === i);

function getBucharestDateInfo() {
  const now = new Date();
  const dateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Bucharest',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);

  const rawLabel = new Intl.DateTimeFormat('ro-RO', {
    timeZone: 'Europe/Bucharest',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(now);

  const dayLabel = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Bucharest',
    day: '2-digit',
    month: '2-digit',
  }).formatToParts(now);

  const dayNum = Number(parts.find((p) => p.type === 'day')?.value || 1);
  const monthNum = Number(parts.find((p) => p.type === 'month')?.value || 1);

  return {
    date: dateStr,
    dayLabel,
    dayNum,
    monthNum,
    generatedAt: now.toISOString(),
  };
}

function decodeHtml(str = '') {
  return String(str)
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
  return decodeHtml(html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' '))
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
  return String(text || 'eveniment')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'eveniment';
}

async function fetchHtml(url, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        'Accept-Language': 'ro-RO,ro;q=0.9,en;q=0.8',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} pentru ${url}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchZileSiNopti() {
  const results = [];
  const urls = ['https://zilesinopti.ro/evenimente-bucuresti/'];
  for (const pageUrl of urls) {
    try {
      const html = await fetchHtml(pageUrl);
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

        const titleMatch = block.match(/<h3[^>]*class="[^"]*kzn-sw-item-titlu[^"]*"[^>]*>([\s\S]*?)<\/h3>/i);
        const title = titleMatch ? stripTags(titleMatch[1]) : '';
        if (!title) continue;

        const summaryMatch = block.match(/<div[^>]*class="[^"]*kzn-sw-item-sumar[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
        const summary = summaryMatch ? stripTags(summaryMatch[1]) : '';

        const dateBlockMatch = block.match(/<div[^>]*class="[^"]*kzn-one-event-date[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/i);
        const dateText = dateBlockMatch ? stripTags(dateBlockMatch[1]) : '';

        const timeMatch = dateText.match(/\b([0-2]?\d:[0-5]\d)\b/);
        const time = timeMatch ? timeMatch[1] : '';

        const venueMatch = block.match(/<div[^>]*class="[^"]*kzn-sw-item-adresa-eveniment[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
        const venue = venueMatch ? stripTags(venueMatch[1]) : 'București';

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
      console.log(`[Zile și Nopți] Colectate ${results.length} evenimente.`);
    } catch (err) {
      console.warn(`[Zile și Nopți] Eroare: ${err.message}`);
    }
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

async function fetchIaBilet() {
  const results = [];
  const pages = [
    'https://www.iabilet.ro/bilete-in-bucuresti/?page=1',
    'https://www.iabilet.ro/bilete-in-bucuresti/?page=2',
  ];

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
        const venue = venueMatch ? stripTags(venueMatch[1]) : 'București';

        let summary = '';
        const mainInfoMatch = block.match(/class="col-xs-6 main-info">([\s\S]*?)<\/div>\s*<div class="col-xs-2">/i);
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
      console.warn(`[iaBilet] Eroare pe ${pageUrl}: ${err.message}`);
    }
  }
  console.log(`[iaBilet] Colectate ${results.length} evenimente.`);
  return results;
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

    unique.push({
      ...item,
      priority: matchesToday ? 2 : item.image ? 1 : 0,
    });
  }

  unique.sort((a, b) => b.priority - a.priority);
  return unique.slice(0, 45).map((item, idx) => ({
    cid: idx + 1,
    source: item.source,
    url: item.url,
    image: item.image,
    title: item.title,
    summary: item.summary.slice(0, 260),
    dateText: item.dateText,
    time: item.time,
    venue: item.venue,
  }));
}

function buildPrompt(candidates, dateInfo) {
  const listText = candidates
    .map(
      (c) =>
        `#${c.cid} | Sursă: ${c.source} | Titlu: ${c.title} | Dată: ${c.dateText || 'necunoscută'} | Oră: ${
          c.time || 'n/a'
        } | Locație: ${c.venue || 'București'} | Rezumat: ${c.summary || '-'}`
    )
    .join('\n');

  return `Ești un editor cultural local din București. Astăzi este ${dateInfo.dayLabel} (${dateInfo.date}).
Trebuie să construiești lista interactivă de azi pentru aplicația web "București Azi".

Iată candidații colectați automat de pe site-uri de evenimente din România:
${listText || '(Nu au fost colectați candidați astăzi.)'}

Reguli stricte:
1. Păstrează DOAR evenimente și activități care au loc în **București** (exclude categoric alte orașe precum Turda, Cluj, Brașov, Timișoara, Iași, Constanța etc. chiar dacă apar în listă).
2. Alege între 8 și 16 evenimente/activități diverse și interesante pentru ziua de azi (${dateInfo.date}) sau în curs (expoziții, târguri, spectacole, concerte, activități de weekend/seară).
3. Pentru fiecare eveniment ales din lista de candidați, setează câmpul "cid" EXACT cu numărul lui din listă (astfel aplicația atașează link-ul real și poza reală).
4. Dacă dintre candidați nu se potrivesc măcar 6 evenimente clar relevante pentru București astăzi, poți completa cu 2–4 recomandări reale de activități culturale/de sezon în București (cu "cid": null). Nu inventa URL-uri și nu inventa link-uri către poze.
5. Marchează 1–2 evenimente cele mai atractive cu "featured": true.
6. Folosește DOAR una din următoarele categorii exacte: ${ALLOWED_CATEGORIES.join(', ')}.
7. Scrie în limba română naturală, caldă, concisă, ca un prieten care cunoaște bine orașul.

Returnează EXCLUSIV un obiect JSON valid cu structura:
{
  "intro": "Un paragraf scurt (1-2 propoziții) despre atmosfera zilei și ce merită făcut azi în București.",
  "events": [
    {
      "cid": 1,
      "title": "Titlu clar și atractiv",
      "category": "Concerte",
      "summary": "Descriere clară în 2-3 propoziții despre ce se întâmplă.",
      "highlight": "Un motiv scurt (o propoziție) de ce merită să mergi.",
      "time": "19:30",
      "venue": "Numele locației",
      "neighborhood": "Zona / cartierul (ex: Centru, Herăstrău, Cotroceni, Romană)",
      "price": "Ex: Intrare liberă / de la 50 lei / Verifică prețul",
      "isFree": false,
      "featured": false
    }
  ]
}`;
}

async function callGemini(model, apiKey, prompt) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.4,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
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

async function discoverAvailableFlashModels(apiKey) {
  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint);
    if (!res.ok) return [];
    const data = await res.json();
    const models = Array.isArray(data?.models) ? data.models : [];

    const filtered = models
      .filter((m) => {
        const name = String(m?.name || '').toLowerCase();
        const methods = Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
        if (!methods.includes('generateContent')) return false;
        if (!name.includes('gemini') || !name.includes('flash')) return false;
        if (/(tts|image|audio|embedding|live|vision)/i.test(name)) return false;
        return true;
      })
      .map((m) => String(m.name).replace(/^models\//, ''));

    // Prioritize flash-lite and higher version numbers
    filtered.sort((a, b) => {
      const aVer = parseFloat((a.match(/gemini-(\d+(?:\.\d+)?)/i) || [])[1] || '0');
      const bVer = parseFloat((b.match(/gemini-(\d+(?:\.\d+)?)/i) || [])[1] || '0');
      if (bVer !== aVer) return bVer - aVer;
      const aLite = a.includes('lite') ? 1 : 0;
      const bLite = b.includes('lite') ? 1 : 0;
      if (bLite !== aLite) return bLite - aLite;
      return a.localeCompare(b);
    });

    return filtered;
  } catch {
    return [];
  }
}

async function curateWithGemini(candidates, dateInfo) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'Lipsește variabila de mediu GEMINI_API_KEY. Adaug-o în GitHub Secrets (Settings -> Secrets and variables -> Actions).'
    );
  }

  const prompt = buildPrompt(candidates, dateInfo);
  const tried = new Set();
  let lastError = null;

  const tryModels = async (models) => {
    for (const model of models) {
      if (!model || tried.has(model)) continue;
      tried.add(model);
      try {
        console.log(`[Gemini] Curare cu modelul ${model}...`);
        const parsed = await callGemini(model, apiKey, prompt);
        return { parsed, model };
      } catch (err) {
        lastError = err;
        console.warn(`[Gemini] ${err.message}`);
        if (err.status && ![404, 429, 500, 503].includes(err.status)) {
          return null;
        }
      }
    }
    return null;
  };

  const initial = await tryModels(MODEL_CHAIN);
  if (initial) return initial;

  if (!lastError || !lastError.status || [404, 429, 500, 503].includes(lastError.status)) {
    console.log('[Gemini] Căutare automată modele Flash disponibile pentru această cheie...');
    const discovered = await discoverAvailableFlashModels(apiKey);
    if (discovered.length > 0) {
      console.log(`[Gemini] Modele descoperite: ${discovered.join(', ')}`);
      const fallbackResult = await tryModels(discovered);
      if (fallbackResult) return fallbackResult;
    }
  }

  throw lastError || new Error('Nu am putut obține răspuns de la Gemini API.');
}

function finalizePayload(parsed, model, candidates, dateInfo) {
  const candidateMap = new Map(candidates.map((c) => [c.cid, c]));
  const rawEvents = Array.isArray(parsed?.events) ? parsed.events : [];
  const usedIds = new Set();

  const events = rawEvents
    .map((ev, index) => {
      const cid = typeof ev.cid === 'number' ? ev.cid : Number(ev.cid);
      const sourceItem = Number.isInteger(cid) ? candidateMap.get(cid) : null;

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
        Boolean(ev.isFree) || price.toLowerCase().includes('liber') || price.toLowerCase().includes('gratuit');

      return {
        id,
        title,
        category,
        summary: String(ev.summary || sourceItem?.summary || '').trim(),
        highlight: String(ev.highlight || '').trim(),
        time: String(ev.time || sourceItem?.time || 'Vezi program').trim(),
        venue: String(ev.venue || sourceItem?.venue || 'București').trim(),
        neighborhood: String(ev.neighborhood || 'București').trim(),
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
    date: dateInfo.date,
    dayLabel: dateInfo.dayLabel,
    generatedAt: dateInfo.generatedAt,
    model,
    intro:
      String(parsed?.intro || '').trim() ||
      `Iată selecția de azi (${dateInfo.dayLabel}) cu cele mai interesante evenimente și activități din București.`,
    events,
  };
}

async function saveArchive(payload) {
  await fs.mkdir(DATA_DIR, { recursive: true });

  const dayPath = path.join(DATA_DIR, `${payload.date}.json`);
  const latestPath = path.join(DATA_DIR, 'latest.json');
  const indexPath = path.join(DATA_DIR, 'index.json');

  await fs.writeFile(dayPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  await fs.writeFile(latestPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');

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
  console.log(`[Archive] Salvat ${payload.date}.json (${payload.events.length} evenimente), latest.json și index.json.`);
}

async function main() {
  const dateInfo = getBucharestDateInfo();
  console.log(`=== Generare București Azi pentru ${dateInfo.dayLabel} (${dateInfo.date}) ===`);

  const [znEvents, ibEvents] = await Promise.all([fetchZileSiNopti(), fetchIaBilet()]);
  const candidates = deduplicateAndPrioritize([...znEvents, ...ibEvents], dateInfo);
  console.log(`[Merge] ${candidates.length} candidați unici pregătiți pentru Gemini.`);

  const { parsed, model } = await curateWithGemini(candidates, dateInfo);
  const payload = finalizePayload(parsed, model, candidates, dateInfo);
  await saveArchive(payload);
}

main().catch((err) => {
  console.error('[FATAL]', err);
  process.exit(1);
});
