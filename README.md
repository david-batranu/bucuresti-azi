# București Azi

Aplicație web mobile-first, interactivă și ultra-rapidă, care îți afișează zilnic cele mai interesante activități și evenimente din **București** — cu poze, link-uri reale, detalii, filtre, căutare, favorite, Google Maps, export în calendar (`.ics`) și **arhivă pe zile**.

## Cum adaugi un oraș nou (direct din GitHub)

Lista de orașe este controlată exclusiv din fișierul [`public/data/cities.json`](public/data/cities.json). Aplicația afișează selectorul de orașe **doar** pentru orașele cu `"enabled": true` definite acolo.

Ca să adaugi de exemplu **Cluj-Napoca**, editează `public/data/cities.json` în GitHub și adaugă o intrare nouă:

```json
{
  "slug": "cluj",
  "name": "Cluj-Napoca",
  "shortName": "Cluj",
  "enabled": true,
  "zilesinoptiUrl": "https://zilesinopti.ro/evenimente-cluj/",
  "iabiletSlug": "cluj-napoca",
  "rssFeeds": [],
  "neighborhoodsHint": "Centru, Mănăștur, Gheorgheni, Zorilor, Grigorescu"
}
```

Apoi:
1. Fă commit direct pe `main`.
2. Rulează o dată manual **Actions → Actualizare zilnică evenimente → Run workflow** (poți completa câmpul opțional `city` cu `cluj` ca să regenerezi doar orașul nou).
3. Noul oraș va apărea automat în selectorul din aplicație și se va actualiza zilnic la ora 10:00.

## Cum funcționează

1. **Zilnic la ora 10:00 (ora României)**, un workflow **GitHub Actions** (`.github/workflows/daily-events.yml`) rulează scriptul `scripts/generate-events.mjs`.
   - Folosește două cron-uri UTC (`07:00` și `08:00`) + verificare `TZ=Europe/Bucharest` pentru a rula **o singură dată pe zi exact la 10:00**, indiferent de ora de vară/iarnă.
2. Scriptul colectează evenimente reale (cu poze și link-uri) din:
   - `zilesinopti.ro/evenimente-bucuresti/`
   - `iabilet.ro/bilete-in-bucuresti/`
3. **Gemini API (tier gratuit)** filtrează strict evenimentele din București, le clasifică pe categorii, scrie rezumate scurte și plăcute în română și păstrează **doar** URL-urile și imaginile reale din sursele colectate.
4. Rezultatul este salvat în:
   - `public/data/YYYY-MM-DD.json` (arhiva zilei)
   - `public/data/latest.json` (ultima zi)
   - `public/data/index.json` (indexul arhivei, ultimele 60 de zile)
5. **Cloudflare Pages** publică automat folderul static `public/` la fiecare push nou din GitHub Actions.

Zero servere de întreținut, zero dependențe npm, cost **0 lei**.

---

## Configurare rapidă (5 minute)

### 1. Obține o cheie gratuită Gemini API
1. Intră pe [Google AI Studio](https://aistudio.google.com/apikey).
2. Apasă **Create API key** și copiază cheia.

### 2. Urcă proiectul pe GitHub
Creează un repository nou pe GitHub (ex. `bucuresti-azi`), apoi din terminal în acest folder:

```bash
git add .
git commit -m "feat: initializare aplicatie Bucuresti Azi"
git branch -M main
git remote add origin https://github.com/USERUL_TAU/bucuresti-azi.git
git push -u origin main
```

### 3. Adaugă secretul `GEMINI_API_KEY` în GitHub
1. În repository-ul tău GitHub, mergi la **Settings → Secrets and variables → Actions**.
2. Apasă **New repository secret**.
3. **Name:** `GEMINI_API_KEY`
4. **Secret:** lipește cheia copiată din Google AI Studio.
5. Apasă **Add secret**.
6. *(Opțional, recomandat)* Adaugă și **`BRAVE_SEARCH_API_KEY`** (plan gratuit: 2.000 căutări/lună fără card Google Cloud) pentru căutare web în timp real pe ghiduri, târguri, concerte, teatru și muzee deschise astăzi.

### 4. Testează prima rulare manuală
1. Mergi în tab-ul **Actions** din GitHub.
2. Selectează **Actualizare zilnică evenimente**.
3. Apasă **Run workflow → Run workflow**.
4. După ~30–60 secunde vei vedea un commit automat cu datele reale în `public/data/`.

### 5. Conectează la Cloudflare Pages
1. Intră în [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages → Create → Pages → Connect to Git**.
2. Alege repository-ul `bucuresti-azi`.
3. Setări de build:
   - **Framework preset:** `None`
   - **Build command:** *(lasă gol)*
   - **Build output directory:** `public`
4. Apasă **Save and Deploy**.

De acum încolo, în fiecare zi la ora **10:00**, lista se regenerează automat și Cloudflare Pages actualizează site-ul în câteva secunde.

---

## Funcționalități incluse

- **Design mobile-first** cu Dark/Light mode (salvat local)
- **Arhivă pe zile** cu pastile rapide (`Azi`, `Ieri`, …) + dropdown pentru zilele anterioare și URL partajabil (`?date=YYYY-MM-DD`)
- **Căutare instant** după nume, locație sau cartier
- **Filtre pe categorii** + `Intrare liberă` + `Salvate`
- **Card „Alegerea zilei”** și poze cu fallback elegant dacă o imagine externă lipsește
- **Fereastră de detalii (bottom sheet)** cu link către bilete/sursă, **Google Maps**, **Calendar (`.ics`)**, **Salvare** și **Distribuire**
- **PWA-ready** (`manifest.webmanifest`) — îl poți adăuga pe ecranul telefonului cu „Add to Home Screen”
