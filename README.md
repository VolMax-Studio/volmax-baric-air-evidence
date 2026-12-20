# VolMax ENV-03 — Barič: pregled javnih merenja, meteorologije i praznina

Statična veb aplikacija bez build koraka (HTML5 Canvas + vanilla JS) za istraživački pregled preliminarnih javnih merenja kvaliteta vazduha (**SEPA HVD Open Data**, snimak `20261219010618`, `19.11–19.12.2026 UTC`), tri odvojena meteorološka izvora (`LYBE METAR`, `ECMWF IFS`, `ERA5`) i javnih saopštenja **GZZJZ Beograd** (Inf. br. 1–11).

> **Ograničenje:** Preliminarni podaci / istraživački prototip. **NIJE model disperzije oblaka**, **NIJE procena zdravstvene bezbednosti**, **NE utvrđuje uzročnost** i **NE zamenjuje** zvanična uputstva SEPA ili GZZJZ Beograd. Formaldehid nije prisutan u redovnom SEPA API-ju. Tačne WGS84 koordinate vanrednih GZZJZ tačaka nisu objavljene.

## English Summary

Static, zero-build research viewer exploring preliminary public hourly air-quality measurements from Serbia's SEPA HVD snapshot (`20261219010618`, Nov 19 – Dec 19, 2026 UTC) alongside three separated wind/meteorology sources (`LYBE METAR`, `ECMWF IFS`, `ERA5`) and summaries of public GZZJZ Beograd announcements (#1–#11). Missing hours are preserved explicitly as `null` (no gap filling), wind direction follows the meteorological FROM convention (arrow hidden with `N/A` when missing), and the Dec 12, 2026 event date uses a three-state CET calendar-day boundary rather than asserting an unverified intraday timestamp. This tool is **not** a dispersion model, causal analysis, or health assessment.

## Ključne funkcionalnosti

- **Mapa SEPA stanica:** 5 regionalnih stanica oko Bariča + opcionih 21 BG stanica u krugu ≤25 km. Klik na mapu ili izbor preko tastature (`<select>`).
- **Vremenska serija sa prazninama:** linija se prekida na svakom nedostajućem satu (`null`) uz sivu traku; žuta traka označava ceo kalendarski dan `12.12.2026. CET` (`11.12. 23:00Z – 12.12. 23:00Z`).
- **Odvojen sloj meteorologije:** `LYBE METAR` (površinsko merenje ~19,4 km NNE), `ECMWF IFS` (NWP model ~9 km) i `ERA5` (reanaliza koja staje `13.12. 23:00Z`). Strelica prikazuje pravac **KA** kom vetar duva; kada podatak nedostaje, strelica je potpuno skrivena i prikazuje se **`N/A`**.
- **GZZJZ vanredna mesta (MM1–MM4):** prikazana zasebno sa linkovima ka zvaničnim saopštenjima i upozorenjem da koordinate nisu WGS84 verifikovane.
- **Podrazumevano oflajn:** OpenStreetMap pločice su isključene dok ih korisnik ne uključi ručno.

## Postavljanje na Vercel (1 klik)

1. Na Vercel-u odaberite **Add New → Project → Import Git Repository** (`VolMax-Studio/volmax-baric-air-evidence`).
2. Podešavanja:
   - **Framework Preset:** `Other`
   - **Root Directory:** `./`
   - **Build Command:** *(prazno)*
   - **Output Directory:** `.`
3. Kliknite **Deploy**. Priloženi `vercel.json` dodaje osnovna bezbednosna zaglavlja i keširanje za `/data/*`.

## Lokalno pokretanje (oflajn)

```bash
python3 -m http.server 8765
```

Otvorite `http://127.0.0.1:8765/` u pregledaču.

## Integritet podataka i ograničenja verifikacije

- `data/baric_bundle.json` SHA-256: `8c8765e57448bea070fb61f2b3e99ef1dd55f7f7377cc089df33ddbde10d08d5`.
- Izvori, licence i tačna ograničenja opisani su u [DATA_PROVENANCE.md](DATA_PROVENANCE.md).
- Kod je pokriven [MIT licencom](LICENSE); ugrađeni podaci ostaju pod izvornim licencama.
- Vizuelna skala boja služi isključivo za relativno razlikovanje vrednosti, ne za poređenje sa zakonskim/zdravstvenim pragovima.
- Klasifikacija datuma važi za zimsko lokalno vreme (`CET = UTC+1`) u obuhvaćenom periodu snimka.
