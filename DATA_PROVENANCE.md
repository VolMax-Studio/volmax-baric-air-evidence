# Poreklo podataka i licence (`DATA_PROVENANCE.md`)

Ovaj repozitorijum distribuira kod preglednika pod MIT licencom (`LICENSE`). Podaci spakovani u `data/baric_bundle.json` (SHA-256: `8d500972a0fb09044855d1d37786b2eaeceb6dfecdab12903638f34f3a25eeab`; prethodna verzija `f4088c3` imala je `8c8765e57448bea070fb61f2b3e99ef1dd55f7f7377cc089df33ddbde10d08d5` — sve 26 SEPA serija i svi numerički meteorološki nizovi ostali su bajt-ekvivalentno nepromenjeni, a dopunjeni su samo `wind_dir_status` iz sirovog METAR-a, koordinate centara ćelija, `incident_note` i napomene `G01–G03`) potiču iz javnih izvora i ostaju pod njihovim izvornim licencama:

| Sloj / Izvor | Opseg i identifikator | Licenca / uslovi | Status i napomena |
|---|---|---|---|
| **SEPA HVD Open Data** (`https://opendata.kosava.cloud/`) | Snimak `20261219010618` (19. nov – 19. dec 2026 UTC, 719 sati), 5 regionalnih + 21 BG stanica (≤25 km). Izvorni ZIP SHA-256: `30fb57c5019b070206911f1f8ae602e8d5d49f62c045f8bf0ecab748611088bd` | Open Data License (Zakon o elektronskoj upravi RS, čl. 26 — ekvivalent CC BY) | **Preliminarni podaci (`preliminary`), nisu QA/QC verifikovani.** Formaldehid **nije** prisutan u redovnom SEPA API rečniku parametara. Nedostajući sati su sačuvani kao `null` (nema interpolacije). |
| **LYBE METAR** (Aerodrom Nikola Tesla, preko Iowa Environmental Mesonet / NOAA) | Površinska merenja vetra, temperature i RH (`44.8244°N, 20.2911°E`, `99 m`, ~19,46 km NNE od Bariča), 718 / 719 sati | Javni meteorološki podaci (NOAA / IEM) | Stvarno površinsko merenje na aerodromu; **ne predstavlja** lokalno strujanje u dolini Bariča. Verifikovano iz sirovih ICAO METAR nizova (`data=metar`): **661 `dir`**, **14 `calm`** (`00000KT`), **43 `vrb`** (`VRBxxKT`), **1 `missing`** (`2026-12-07T12:00Z`). |
| **ECMWF IFS (NWP)** (preko Open-Meteo API-ja) | Model na mreži (~9 km), vraćeni centar ćelije `44.6749°N, 20.2465°E` (`80 m`, ~2,80 km NNW od Bariča), 719 / 719 sati | Open-Meteo API free tier — **CC BY 4.0** (nekomercijalna upotreba); izvorni model ECMWF | Izlaz numeričkog modela prognoze vremena, **nije** terensko merenje. Ne sadrži METAR `VRB` oznaku; eventualni nedostajući smer uz `ws > 0` prikazuje se kao `N/A`. |
| **ERA5 reanaliza** (Copernicus C3S preko Open-Meteo API-ja) | Reanaliza (~25–31 km), vraćeni centar ćelije `44.7500°N, 20.2500°E` (`80 m`, ~11,03 km N od Bariča), prestaje `2026-12-13T23:00Z` | **CC BY 4.0** (Open-Meteo / Copernicus Climate Change Service) | Zbog kašnjenja reanalize (~5 dana), svi sati od `2026-12-14T00:00Z` su eksplicitno `null` bez popunjavanja drugim izvorom. |
| **GZZJZ Beograd** (`https://www.zdravlje.org.rs/`) | Javna saopštenja br. 1–11 (24h vanredna uzorkovanja, uključujući Mislođin formaldehid) | Javne informacije od značaja za javnost (navođenje izvora) | Prikazana kao zasebni sloj; **tačne WGS84 koordinate uzorkovanja i analitički standard nisu objavljeni** u saopštenjima. `MM2`: prekidi u `Inf. 5, 6, 7, 8, 10, 11` i premeštanje `15.12.` na novu nepreciziranu lokaciju (`Inf. 7`). `MM3`: datumi su **datumi objave** (tačni 24h intervali nisu objavljeni; `Inf. 8` navodi i kašnjenje za PM10/metale od `12.12.` do `16.12.`). `MM4`: `Inf. 8` navodi formaldehid, akrolein i `NO2` (bez benzena), a `Inf. 10–11` formaldehid, akrolein i benzen; `NO2` je za `MM4` opisan u `Inf. 10` i `11`, a PM10, metali i benzo(a)piren samo u `Inf. 11`. |
| **Lokalna vektorska podloga** (`data/basemap_bg_baric.json`) | Zamrznuti jednokratni izvod reka (Sava, Dunav, Kolubara i pritoke), glavnih puteva i ključnih naselja preko Overpass API-ja (bbox `44.50–44.92°N, 19.90–20.58°E`) | **© OpenStreetMap contributors** (ODbL 1.0) | Prikazuje se potpuno lokalno sa servera aplikacije — **0 eksternih zahteva prema tile serverima**. |

## Vremenska granica događaja

- Referentni datum incidenta (Barič, Prva iskra): **12.12.2026. (CET = UTC+1)**.
- Pošto tačan sat događaja nije nezavisno verifikovan u ovom paketu, aplikacija koristi **trostanjsku klasifikaciju na nivou kalendarskog dana**:
  - `PRE DATUMA` — pre `2026-12-11T23:00:00Z` (`12.12. 00:00 CET`)
  - `DATUM DOGAĐAJA (12.12. CET) — UNUTARDNEVNI STATUS NEUTVRĐEN` — `2026-12-11T23:00:00Z` do `2026-12-12T22:59:59Z`
  - `POSLE DATUMA` — od `2026-12-12T23:00:00Z` (`13.12. 00:00 CET`)

## Šta ovaj skup i aplikacija NE tvrde

- **Nema modela disperzije oblaka** niti animacije širenja zagađenja.
- **Nema prostorne interpolacije** koncentracija između stanica.
- **Nema uzročnog dokazivanja** povezanosti promena koncentracija sa incidentom.
- **Nema procene zdravstvene bezbednosti** niti zamene za zvanična uputstva SEPA ili GZZJZ Beograd.
- Obojenje tačaka na mapi koristi relativne vizuelne skale, **ne** regulatorne pragove.
- Klasifikacija po zoni `CET = UTC+1` važi za zimski period obuhvaćen ovim snimkom (`19.11–19.12.2026`).
