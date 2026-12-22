/* VolMax ENV-03 Barič — Offline-capable local evidence explorer.
 * NO plume animation, NO spatial concentration interpolation, NO synthetic fill.
 */
(function (root) {
  "use strict";

  const EVENT_DATE_CET = "2026-12-12";
  const EVENT_DAY_START_UTC = "2026-12-11T23:00:00Z"; // 2026-12-12 00:00 CET (UTC+1)
  const EVENT_DAY_END_UTC = "2026-12-12T23:00:00Z";   // 2026-12-13 00:00 CET (exclusive)

  const PHASE_LABELS = {
    sr: {
      pre: "PRE DATUMA (pre 12.12.2026. CET)",
      event_day: "DATUM DOGAĐAJA (12.12. CET) — UNUTARDNEVNI STATUS NEUTVRĐEN",
      post: "POSLE DATUMA (od 13.12.2026. CET)",
    },
    en: {
      pre: "BEFORE EVENT DATE (before Dec 12, 2026 CET)",
      event_day: "EVENT DATE (Dec 12 CET) — INTRADAY STATUS UNESTABLISHED",
      post: "AFTER EVENT DATE (from Dec 13, 2026 CET)",
    },
  };

  // Three-state date-only classification in Belgrade winter local time (CET = UTC+1).
  // Never classifies the whole event day as "after" without a verified intraday timestamp.
  function classifyIncidentPhase(isoUtc, lang = "sr") {
    const ms = Date.parse(isoUtc);
    const cetDate = new Date(ms + 3600 * 1000).toISOString().slice(0, 10);
    const dict = PHASE_LABELS[lang === "en" ? "en" : "sr"];
    if (cetDate < EVENT_DATE_CET) {
      return {
        key: "pre",
        label: dict.pre,
        cssClass: "pre",
        cetDate,
      };
    }
    if (cetDate === EVENT_DATE_CET) {
      return {
        key: "event_day",
        label: dict.event_day,
        cssClass: "event-day",
        cetDate,
      };
    }
    return {
      key: "post",
      label: dict.post,
      cssClass: "post",
      cetDate,
    };
  }

  // Strict wind-state classification tied to source resolution.
  // - "calm" ONLY when sourceStatus === "calm" (backed by raw METAR 00000KT token).
  // - "zero_speed" when numeric ws === 0 without METAR "calm" status (e.g. gridded NWP/reanalysis).
  // - "vrb" ONLY when sourceStatus === "vrb" (backed by raw METAR VRB token).
  function classifyWindState(ws, wd, sourceStatus, lang = "sr") {
    if (sourceStatus === "missing" || ws === null || ws === undefined || !Number.isFinite(ws)) {
      return { state: "missing", badge: "N/A", showArrow: false, angleDeg: null };
    }
    if (sourceStatus === "calm") {
      return {
        state: "calm",
        badge: lang === "en" ? "CALM" : "TIŠINA",
        showArrow: false,
        angleDeg: null,
      };
    }
    if (ws === 0) {
      return { state: "zero_speed", badge: "0 m/s", showArrow: false, angleDeg: null };
    }
    if (sourceStatus === "vrb") {
      return { state: "vrb", badge: "VRB", showArrow: false, angleDeg: null };
    }
    if (wd !== null && wd !== undefined && Number.isFinite(wd)) {
      return {
        state: "dir",
        badge: null,
        showArrow: true,
        angleDeg: ((wd % 360) + 360) % 360,
      };
    }
    return { state: "dir_missing", badge: "N/A", showArrow: false, angleDeg: null };
  }

  const LANG_STORAGE_KEY = "volmax_env03_lang";

  const I18N = {
    sr: {
      pageTitle: "VolMax ENV-03 — Barič: pregled javnih merenja, meteorologije i praznina",
      appTitle: "VolMax ENV-03 · Barič — mapa javnih merenja, porekla i praznina",
      appSubtitleHtml:
        'Istraživački prototip · SEPA HVD snimak <code>20261219010618</code> (19. nov – 19. dec 2026 UTC) · <strong>Bez modela disperzije oblaka</strong>',
      statusBadge: "PRELIMINARNI PODACI · NIJE QA/QC",
      disclaimerHtml:
        '<strong>Ograničenje:</strong> Preliminarni podaci / Istraživački prototip — <strong>NIJE model disperzije oblaka</strong>, <strong>NIJE procena zdravstvene bezbednosti</strong> i <strong>NE zamenjuje zvanična uputstva SEPA ili GZZJZ</strong>. Formaldehid nije prisutan u redovnom SEPA API-ju. Tačne koordinate vanrednih GZZJZ tačaka nisu objavljene u saopštenjima.',
      lblParam: "Parametar:",
      lblMeteo: "Izvor vetra:",
      meteoOptions: {
        lybe_metar_measured: "LYBE METAR (mereno, ~19,4 km NNE)",
        ecmwf_ifs_nwp: "ECMWF IFS (NWP model, ~9 km)",
        era5_reanalysis: "ERA5 (reanaliza, prestaje 13.12. 23:00Z)",
      },
      lblNearby: "Okolne BG stanice (≤25 km)",
      lblGzzjz: "Vanredna GZZJZ mesta (nepotvrđ. koord.)",
      lblBasemap: "Geografska podloga (Sava, Dunav, putevi)",
      mapAria: "Mapa SEPA mernih stanica u okolini Bariča",
      legSepaHtml: '<i class="dot dot-sepa"></i> SEPA stanica (preliminarno)',
      legMissingHtml: '<i class="dot dot-missing"></i> Nedostajući sat (null)',
      legBaricHtml: '<i class="dot dot-baric"></i> Barič (pribl. centroid zone)',
      legGzzjzHtml: '<i class="dot dot-gzzjz"></i> GZZJZ vanredno (pribl. naselje)',
      basemapAttribHtml:
        'Lokalna vektorska podloga (Sava, Dunav, putevi, naselja): &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a> (ODbL) · 0 eksternih tile zahteva.',
      btnPre: "Pre datuma (11.12. 12 CET)",
      btnIncident: "Datum događaja (12.12. 00 CET)",
      btnPost: "Posle datuma (13.12. 12 CET)",
      btnPlay: "▶ Pusti",
      btnPause: "⏸ Pauza",
      incidentBandTitle:
        "12.12.2026 CET (11.12. 23:00Z – 12.12. 23:00Z): datum događaja — unutardnevni status neutvrđen",
      sliderAria: "Vremenski klizač u UTC satima",
      axisMid: "12.12.2026 CET (žuta traka: unutardnevni status neutvrđen)",
      chartTitleDefault: "Vremenska serija izabrane stanice",
      chartNotMeasured: (name, param) => `${name} · ${param} (nije mereno na ovoj stanici)`,
      chartNoDataBody: "Nema merenja za izabrani parametar na ovoj stanici.",
      chartSeriesTitle: (name, id, param, unit, miss, total) =>
        `${name} (ID ${id}) · ${param} [${unit}] · nedostaje ${miss}/${total} h`,
      chartNote:
        "Sive trake = nedostajući sati (null) · Žuta traka = 12.12.2026 CET (11.12. 23:00Z – 12.12. 23:00Z, tačan sat događaja neutvrđen)",
      chartAria: "Vremenska serija izabrane SEPA stanice",
      chartEventTick: "12.12 CET",
      baricTag: "Barič (pribl. zona)",
      approxSuffix: "(pribl.)",
      canvasNoticeOn:
        "Lokacije iz stations.csv · Bez interpolacije · Lokalna podloga (© OpenStreetMap contributors)",
      canvasNoticeOff:
        "Lokacije iz stations.csv · Bez interpolacije · Offline koordinatna mreža",
      hStation: "Izabrana SEPA stanica",
      lblStationSelect: "Izbor stanice (tastatura):",
      stationSelectAria: "Izbor SEPA merne stanice",
      grpRegOpt: "Reg.",
      grpBgOpt: "BG≤25km",
      stLabels: {
        station: "Stanica",
        municipality: "Opština / mreža",
        coords: "Koordinate",
        paramHour: "Parametar / sat",
        time: "Vreme",
        missing30d: "Nedostaje u 30d",
        source: "Izvor",
        status: "Status podatka",
      },
      stGroupReg: "Regionalnih 5",
      stGroupBg: "BG ≤25 km",
      stDistSuffix: (km) => `(~${km} km od pribl. zone Bariča)`,
      stNotMeasured: "Nije mereno na stanici",
      stNullHour: "null (nedostaje sat)",
      stSourceVal: "SEPA HVD Open Data (CC BY equiv.)",
      stStatusHtml: "<strong>preliminary (neverifikovano)</strong>",
      hMeteo: "Vetar i meteorologija (odvojen sloj)",
      compassAria: "Kompas smera vetra",
      era5LagPill:
        "ERA5 kašnjenje: podatak nedostaje (null) posle 2026-12-13 23:00Z",
      meteoLabels: {
        lybe_metar_measured: "LYBE METAR (mereno, ~19,4 km NNE od Bariča)",
        ecmwf_ifs_nwp: "ECMWF IFS (NWP model, ~9 km mreža)",
        era5_reanalysis: "ERA5 (reanaliza, ~25–31 km; prestaje 2026-12-13 23:00Z)",
      },
      windLabel: "Vetar",
      dirFromLabel: "smer odakle",
      windCalmText: "TIŠINA (bez smera)",
      windZeroSpeedText: "0 m/s (smer nedefinisan na mreži)",
      windVrbText: "VRB (promenljiv smer, izvorni METAR)",
      windDirMissingText: "N/A (neutvrđen smer)",
      windMissingText: "N/A (nedostaje merenje)",
      meteoCoordStation: (lat, lon, elev, km, bearing) =>
        `Stanica: ${lat.toFixed(4)}°N, ${lon.toFixed(4)}°E (${elev} m · ~${km} km ${bearing} od Bariča)`,
      meteoCoordGrid: (lat, lon, elev, km, bearing) =>
        `Centar ćelije: ${lat.toFixed(4)}°N, ${lon.toFixed(4)}°E (${elev} m · ~${km} km ${bearing} od Bariča)`,
      tempLabel: "Temp",
      rhLabel: "RH",
      meteoNoteHtml:
        'Meteorološka konvencija: navedeni ugao je smer <strong>ODAKLE</strong> vetar duva (0° = sa severa, 90° = sa istoka); strelica pokazuje pravac <strong>KA</strong> kom duva. Kod <strong>TIŠINA</strong> (0 m/s), <strong>VRB</strong> (promenljiv smer iz sirovog METAR-a) i <strong>N/A</strong> (nedostaje) strelica je skrivena. Ovo <strong>nije</strong> putanja oblaka.',
      hGzzjz: "Vanredna GZZJZ mesta (24h uzorci)",
      gzzjzIntro:
        "Odvojeno od redovnih SEPA stanica. Tačne WGS84 koordinate i laboratorijski standard nisu objavljeni u javnim saopštenjima (Inf. br. 1–11).",
      gzzjzCoordsLineHtml:
        "Koordinate WGS84 verifikovane: <strong>NE</strong> (približan centroid naselja).",
      gzzjzLinkByNum: (num) => `Zvanično saopštenje (Inf. br. ${num})`,
      gzzjzLinkFallback: (n) => `Zvanično saopštenje #${n}`,
      gzzjzCopy: null, // use bundle Serbian text directly
      hProv: "Poreklo podataka (provenance)",
      provRows: (prov) => [
        [
          "SEPA snapshot",
          `${prov.sepa_snapshot_id} · <a href="https://opendata.kosava.cloud/" target="_blank" rel="noopener noreferrer">opendata.kosava.cloud</a>`,
        ],
        [
          "ZIP SHA-256",
          `<code>${prov.sepa_source_zip_sha256.slice(0, 16)}…</code> · preliminary`,
        ],
        [
          "SEPA licenca",
          "Open Data License (Zakon o e-upravi RS, čl. 26 — ekv. CC BY)",
        ],
        [
          "Meteorologija",
          "LYBE METAR (IEM/NOAA); ECMWF IFS &amp; ERA5 (Open-Meteo API, CC BY 4.0 / Copernicus C3S)",
        ],
        [
          "GZZJZ saopštenja",
          `${prov.gzzjz_reports_count} (Inf. br. 1–11, <a href="https://www.zdravlje.org.rs/" target="_blank" rel="noopener noreferrer">zdravlje.org.rs</a>)`,
        ],
        [
          "Geografska podloga",
          "Lokalni vektorski izvod — &copy; OpenStreetMap contributors (ODbL), 0 eksternih tile zahteva",
        ],
        [
          "Formaldehid u SEPA",
          prov.formaldehyde_in_sepa_api
            ? "DA"
            : "<strong>NE (odsutan u API rečniku)</strong>",
        ],
      ],
      footer:
        "VolMax Studio Lab · ENV-03 istraživački prototip (statični arhiv) · Nema animacije oblaka niti prostorne interpolacije koncentracija · Za zvanična uputstva obratite se SEPA i GZZJZ Beograd.",
      fetchErrHtml: (err) =>
        `Greška pri učitavanju data/baric_bundle.json (${err}). Osvežite stranicu ili pokrenite lokalno preko HTTP servera (<code>python3 -m http.server 8765</code>).`,
      placeNames: null,
      riverNames: null,
    },
    en: {
      pageTitle:
        "VolMax ENV-03 — Barič: Public Air Measurements, Meteorology & Data Gaps",
      appTitle:
        "VolMax ENV-03 · Barič — Map of Public Measurements, Provenance & Gaps",
      appSubtitleHtml:
        'Research prototype · SEPA HVD snapshot <code>20261219010618</code> (Nov 19 – Dec 19, 2026 UTC) · <strong>No plume dispersion model</strong>',
      statusBadge: "PRELIMINARY DATA · NOT QA/QC",
      disclaimerHtml:
        '<strong>Limitation:</strong> Preliminary data / Research prototype — <strong>NOT a plume dispersion model</strong>, <strong>NOT a health-safety assessment</strong>, and <strong>DOES NOT replace official guidance from SEPA or GZZJZ</strong>. Formaldehyde is absent from the regular SEPA API. Exact coordinates of ad-hoc GZZJZ sampling sites were not published in public notices.',
      lblParam: "Parameter:",
      lblMeteo: "Wind source:",
      meteoOptions: {
        lybe_metar_measured: "LYBE METAR (measured, ~19.4 km NNE)",
        ecmwf_ifs_nwp: "ECMWF IFS (NWP model, ~9 km)",
        era5_reanalysis: "ERA5 (reanalysis, ends Dec 13 23:00Z)",
      },
      lblNearby: "Nearby Belgrade stations (≤25 km)",
      lblGzzjz: "Ad-hoc GZZJZ sites (unverified coords.)",
      lblBasemap: "Basemap (Sava, Danube, roads)",
      mapAria: "Map of SEPA air-quality monitoring stations around Barič",
      legSepaHtml: '<i class="dot dot-sepa"></i> SEPA station (preliminary)',
      legMissingHtml: '<i class="dot dot-missing"></i> Missing hour (null)',
      legBaricHtml: '<i class="dot dot-baric"></i> Barič (approx. zone centroid)',
      legGzzjzHtml: '<i class="dot dot-gzzjz"></i> GZZJZ ad-hoc (approx. settlement)',
      basemapAttribHtml:
        'Local vector basemap (Sava, Danube, roads, settlements): &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a> (ODbL) · 0 external tile requests.',
      btnPre: "Before date (Dec 11 12 CET)",
      btnIncident: "Event date (Dec 12 00 CET)",
      btnPost: "After date (Dec 13 12 CET)",
      btnPlay: "▶ Play",
      btnPause: "⏸ Pause",
      incidentBandTitle:
        "Dec 12, 2026 CET (Dec 11 23:00Z – Dec 12 23:00Z): event date — intraday status unestablished",
      sliderAria: "Time slider in UTC hours",
      axisMid: "Dec 12, 2026 CET (amber band: intraday status unestablished)",
      chartTitleDefault: "Selected station time series",
      chartNotMeasured: (name, param) =>
        `${name} · ${param} (not measured at this station)`,
      chartNoDataBody: "No measurements for the selected parameter at this station.",
      chartSeriesTitle: (name, id, param, unit, miss, total) =>
        `${name} (ID ${id}) · ${param} [${unit}] · missing ${miss}/${total} h`,
      chartNote:
        "Grey bands = missing hours (null) · Amber band = Dec 12, 2026 CET (Dec 11 23:00Z – Dec 12 23:00Z, exact event hour unverified)",
      chartAria: "Time series of the selected SEPA station",
      chartEventTick: "Dec 12 CET",
      baricTag: "Barič (approx. zone)",
      approxSuffix: "(approx.)",
      canvasNoticeOn:
        "Station locations from stations.csv · No interpolation · Local basemap (© OpenStreetMap contributors)",
      canvasNoticeOff:
        "Station locations from stations.csv · No interpolation · Offline coordinate grid",
      hStation: "Selected SEPA station",
      lblStationSelect: "Select station (keyboard):",
      stationSelectAria: "Select SEPA monitoring station",
      grpRegOpt: "Reg.",
      grpBgOpt: "BG≤25km",
      stLabels: {
        station: "Station",
        municipality: "Municipality / group",
        coords: "Coordinates",
        paramHour: "Parameter / hour",
        time: "Time",
        missing30d: "Missing in 30d",
        source: "Source",
        status: "Data status",
      },
      stGroupReg: "Regional 5",
      stGroupBg: "Belgrade ≤25 km",
      stDistSuffix: (km) => `(~${km} km from approx. Barič zone)`,
      stNotMeasured: "Not measured at station",
      stNullHour: "null (missing hour)",
      stSourceVal: "SEPA HVD Open Data (CC BY equiv.)",
      stStatusHtml: "<strong>preliminary (unverified)</strong>",
      hMeteo: "Wind & meteorology (separate layer)",
      compassAria: "Wind direction compass",
      era5LagPill:
        "ERA5 latency: data missing (null) after 2026-12-13 23:00Z",
      meteoLabels: {
        lybe_metar_measured:
          "LYBE METAR (measured, ~19.4 km NNE of Barič)",
        ecmwf_ifs_nwp: "ECMWF IFS (NWP model, ~9 km grid)",
        era5_reanalysis:
          "ERA5 (reanalysis, ~25–31 km; ends 2026-12-13 23:00Z)",
      },
      windLabel: "Wind",
      dirFromLabel: "dir FROM",
      windCalmText: "CALM (no direction)",
      windZeroSpeedText: "0 m/s (grid direction undefined)",
      windVrbText: "VRB (variable direction, raw METAR)",
      windDirMissingText: "N/A (unspecified direction)",
      windMissingText: "N/A (missing reading)",
      meteoCoordStation: (lat, lon, elev, km, bearing) =>
        `Station: ${lat.toFixed(4)}°N, ${lon.toFixed(4)}°E (${elev} m · ~${km} km ${bearing} of Barič)`,
      meteoCoordGrid: (lat, lon, elev, km, bearing) =>
        `Grid center: ${lat.toFixed(4)}°N, ${lon.toFixed(4)}°E (${elev} m · ~${km} km ${bearing} of Barič)`,
      tempLabel: "Temp",
      rhLabel: "RH",
      meteoNoteHtml:
        'Meteorological convention: the listed angle is the direction the wind blows <strong>FROM</strong> (0° = from North, 90° = from East); the arrow points where it blows <strong>TO</strong>. For <strong>CALM</strong> (0 m/s), <strong>VRB</strong> (variable direction from raw METAR), and <strong>N/A</strong> (missing), the arrow is hidden. This is <strong>not</strong> a plume trajectory.',
      hGzzjz: "Ad-hoc GZZJZ sites (24h samples)",
      gzzjzIntro:
        "Separate from regular SEPA stations. Exact WGS84 coordinates and analytical standards were not published in public notices (Reports #1–#11).",
      gzzjzCoordsLineHtml:
        "WGS84 coordinates verified: <strong>NO</strong> (approximate settlement centroid).",
      gzzjzLinkByNum: (num) => `Official notice (Report #${num})`,
      gzzjzLinkFallback: (n) => `Official notice #${n}`,
      gzzjzCopy: {
        "GZZJZ-MM1": {
          label: "MM1: Mala Moštanica — Restoran Duboko",
          summary:
            "Formaldehyde, acrolein, and benzene were not detected in published results (Reports #5, #6, #10, #11). In #7 and #8, formaldehyde and acrolein were not detected and the benzene analysis was still in progress. NO2, PM10, Pb, As, Ni, Cd, and benzo(a)pyrene were described as typical for the area.",
        },
        "GZZJZ-MM2": {
          label: "MM2: Mala Moštanica — near A1 repeater (relocated Dec 15 to new site in settlement)",
          summary:
            "Sampling was interrupted repeatedly (first after 7 h in Report #5; further outages in Reports #6, #7, #8, #10, #11) due to power outages — insufficient air volume for laboratory analysis. Because outages persisted, MM2 was relocated on Dec 15, 2026 to an unspecified new site in Mala Moštanica (Report #7), where power interruptions continued.",
        },
        "GZZJZ-MM3": {
          label: "MM3: Mislođin — near transformer substation",
          summary:
            "24h formaldehyde (MAC = 100 µg/m³; dates in parentheses are report publication dates, exact 24h sampling intervals were not published): #5 (pub. Dec 13): 121.1 µg/m³ | #6 (pub. Dec 14): 106.2 µg/m³ | #7 (pub. Dec 15): 24.9 µg/m³ | #8 (pub. Dec 16): 10.3 µg/m³ | #10 (pub. Dec 17): 28.7 µg/m³ | #11 (pub. Dec 18): 17.0 µg/m³. Report #8 also notes multi-day lab turnaround for PM10/metals (sampling started Dec 12, published Dec 16). Analytical method not specified in notices.",
        },
        "GZZJZ-MM4": {
          label: "MM4: FK Radnički Obrenovac stadium",
          summary:
            "Sampling from Dec 15, 2026: in Report #8 (pub. Dec 16), formaldehyde, acrolein, and nitrogen dioxide were not detected (benzene was not reported for MM4 in Report #8); in Reports #10–#11 (pub. Dec 17–18), formaldehyde, acrolein, and benzene were not detected. Described as typical for the area: NO2 (Reports #10 and #11) and PM10, Pb, As, Ni, Cd, and benzo(a)pyrene (for MM4 in Report #11 only).",
        },
      },
      hProv: "Data provenance",
      provRows: (prov) => [
        [
          "SEPA snapshot",
          `${prov.sepa_snapshot_id} · <a href="https://opendata.kosava.cloud/" target="_blank" rel="noopener noreferrer">opendata.kosava.cloud</a>`,
        ],
        [
          "ZIP SHA-256",
          `<code>${prov.sepa_source_zip_sha256.slice(0, 16)}…</code> · preliminary`,
        ],
        [
          "SEPA license",
          "Open Data License (Serbia e-Government Law, Art. 26 — CC BY equiv.)",
        ],
        [
          "Meteorology",
          "LYBE METAR (IEM/NOAA); ECMWF IFS &amp; ERA5 (Open-Meteo API, CC BY 4.0 / Copernicus C3S)",
        ],
        [
          "GZZJZ notices",
          `${prov.gzzjz_reports_count} (Reports #1–#11, <a href="https://www.zdravlje.org.rs/" target="_blank" rel="noopener noreferrer">zdravlje.org.rs</a>)`,
        ],
        [
          "Basemap",
          "Local vector extract — &copy; OpenStreetMap contributors (ODbL), 0 external tile requests",
        ],
        [
          "Formaldehyde in SEPA",
          prov.formaldehyde_in_sepa_api
            ? "YES"
            : "<strong>NO (absent from API dictionary)</strong>",
        ],
      ],
      footer:
        "VolMax Studio Lab · ENV-03 research prototype (static archive) · No plume animation or spatial concentration interpolation · For official guidance, consult SEPA and GZZJZ Belgrade.",
      fetchErrHtml: (err) =>
        `Failed to load data/baric_bundle.json (${err}). Refresh the page or serve locally via HTTP (<code>python3 -m http.server 8765</code>).`,
      placeNames: {
        Beograd: "Belgrade",
        "Novi Beograd": "New Belgrade",
      },
      riverNames: {
        Dunav: "Danube",
      },
    },
  };

  const helpers = {
    EVENT_DATE_CET,
    EVENT_DAY_START_UTC,
    EVENT_DAY_END_UTC,
    classifyIncidentPhase,
    classifyWindState,
    getI18n: () => I18N,
  };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = helpers;
  }
  if (typeof window !== "undefined") {
    window.__ENV03_HELPERS__ = helpers;
  }
  if (typeof document === "undefined") {
    return;
  }

  function resolveInitialLang() {
    try {
      const q = new URLSearchParams(window.location.search).get("lang");
      if (q === "en" || q === "sr") return q;
    } catch (_) {}
    try {
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (saved === "en" || saved === "sr") return saved;
    } catch (_) {}
    return "sr";
  }

  function t() {
    return I18N[state.lang === "en" ? "en" : "sr"];
  }

  const state = {
    lang: resolveInitialLang(),
    bundle: null,
    basemap: null,
    selectsPopulated: false,
    param: "PM2.5",
    meteoKey: "lybe_metar_measured",
    hourIdx: 0,
    eventStartIdx: 0,
    eventEndIdx: 0,
    startupIdx: 0,
    selectedStationId: "16",
    showNearby: false,
    showGzzjz: false,
    showBasemap: true,
    playing: false,
    playTimer: null,
    hitTargets: [],
  };

  const langSrBtn = document.getElementById("langSr");
  const langEnBtn = document.getElementById("langEn");
  const appTitleEl = document.getElementById("appTitle");
  const appSubtitleEl = document.getElementById("appSubtitle");
  const statusBadgeEl = document.getElementById("statusBadge");
  const disclaimerBannerEl = document.getElementById("disclaimerBanner");
  const lblParamEl = document.getElementById("lblParam");
  const lblMeteoEl = document.getElementById("lblMeteo");
  const lblNearbyEl = document.getElementById("lblNearby");
  const lblGzzjzEl = document.getElementById("lblGzzjz");
  const lblBasemapEl = document.getElementById("lblBasemap");
  const legSepaEl = document.getElementById("legSepa");
  const legMissingEl = document.getElementById("legMissing");
  const legBaricEl = document.getElementById("legBaric");
  const legGzzjzEl = document.getElementById("legGzzjz");
  const axisMidEl = document.getElementById("axisMid");
  const chartNoteEl = document.getElementById("chartNote");
  const hStationEl = document.getElementById("hStation");
  const lblStationSelectEl = document.getElementById("lblStationSelect");
  const hMeteoEl = document.getElementById("hMeteo");
  const windCompassEl = document.getElementById("windCompass");
  const meteoNoteEl = document.getElementById("meteoNote");
  const hGzzjzEl = document.getElementById("hGzzjz");
  const gzzjzIntroEl = document.getElementById("gzzjzIntro");
  const hProvEl = document.getElementById("hProv");
  const appFooterEl = document.getElementById("appFooter");

  const mapCanvas = document.getElementById("mapCanvas");
  const mctx = mapCanvas.getContext("2d");
  const tsCanvas = document.getElementById("tsCanvas");
  const tctx = tsCanvas.getContext("2d");

  const paramSelect = document.getElementById("paramSelect");
  const meteoSelect = document.getElementById("meteoSelect");
  const toggleNearby = document.getElementById("toggleNearby");
  const toggleGzzjz = document.getElementById("toggleGzzjz");
  const toggleBasemap = document.getElementById("toggleBasemap");
  const timeSlider = document.getElementById("timeSlider");
  const currentTimeLabel = document.getElementById("currentTimeLabel");
  const phaseBadge = document.getElementById("phaseBadge");
  const incidentBand = document.getElementById("incidentBand");
  const btnPre = document.getElementById("btnPre");
  const btnIncident = document.getElementById("btnIncident");
  const btnPost = document.getElementById("btnPost");
  const btnPlay = document.getElementById("btnPlay");
  const stationSelect = document.getElementById("stationSelect");
  const stationMeta = document.getElementById("stationMeta");
  const meteoTypeBadge = document.getElementById("meteoTypeBadge");
  const era5LagPill = document.getElementById("era5LagPill");
  const meteoReadout = document.getElementById("meteoReadout");
  const windArrow = document.getElementById("windArrow");
  const windNoData = document.getElementById("windNoData");
  const windNoDataText = document.getElementById("windNoDataText");
  const gzzjzList = document.getElementById("gzzjzList");
  const provMeta = document.getElementById("provMeta");
  const chartTitle = document.getElementById("chartTitle");
  const basemapAttrib = document.getElementById("basemapAttrib");

  // Web Mercator helpers for clean local vector projection
  function lon2x(lon, z) {
    return ((lon + 180) / 360) * 256 * Math.pow(2, z);
  }
  function lat2y(lat, z) {
    const rad = (lat * Math.PI) / 180;
    return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * 256 * Math.pow(2, z);
  }

  function getBounds() {
    if (state.showNearby) {
      return { minLat: 44.54, maxLat: 44.87, minLon: 19.96, maxLon: 20.52, zoom: 11 };
    }
    return { minLat: 44.55, maxLat: 44.84, minLon: 19.97, maxLon: 20.47, zoom: 11 };
  }

  function project(lat, lon) {
    const b = getBounds();
    const pad = 34;
    const w = mapCanvas.width - 2 * pad;
    const h = mapCanvas.height - 2 * pad;
    const x0 = lon2x(b.minLon, b.zoom);
    const x1 = lon2x(b.maxLon, b.zoom);
    const y0 = lat2y(b.maxLat, b.zoom);
    const y1 = lat2y(b.minLat, b.zoom);
    const scale = Math.min(w / (x1 - x0), h / (y1 - y0));
    const ox = pad + (w - (x1 - x0) * scale) / 2;
    const oy = pad + (h - (y1 - y0) * scale) / 2;
    return {
      x: ox + (lon2x(lon, b.zoom) - x0) * scale,
      y: oy + (lat2y(lat, b.zoom) - y0) * scale,
      scale,
      x0,
      y0,
      ox,
      oy,
      zoom: b.zoom,
    };
  }

  function valueColor(val, param) {
    if (val === null || val === undefined) return "#cbd5e1";
    // Visual relative bins only (NOT regulatory health thresholds!)
    const maxRef = param === "CO" ? 3.0 : param === "SO2" ? 120 : param === "NO2" ? 100 : param === "O3" ? 100 : 120;
    const t = Math.max(0, Math.min(1, val / maxRef));
    if (t < 0.35) return "#0f766e";
    if (t < 0.65) return "#d97706";
    return "#b91c1c";
  }

  function unitFor(param) {
    const found = state.bundle.parameters.find((p) => p.code === param);
    return found ? found.unit : "";
  }

  function visibleStations() {
    return state.bundle.stations.filter((st) => state.showNearby || st.group === "regional_5");
  }

  function traceRing(ring) {
    for (let i = 0; i < ring.length; i++) {
      const p = project(ring[i][0], ring[i][1]);
      if (i === 0) mctx.moveTo(p.x, p.y);
      else mctx.lineTo(p.x, p.y);
    }
    mctx.closePath();
  }

  function strokeLines(lines, color, width) {
    if (!lines || !lines.length) return;
    mctx.beginPath();
    for (const seg of lines) {
      for (let i = 0; i < seg.length; i++) {
        const p = project(seg[i][0], seg[i][1]);
        if (i === 0) mctx.moveTo(p.x, p.y);
        else mctx.lineTo(p.x, p.y);
      }
    }
    mctx.strokeStyle = color;
    mctx.lineWidth = width;
    mctx.lineJoin = "round";
    mctx.lineCap = "round";
    mctx.stroke();
  }

  function drawVectorBasemap() {
    const bm = state.basemap;
    if (!bm) return;

    mctx.save();
    // Clip strictly to canvas so geometry bleeds cleanly at edges
    mctx.beginPath();
    mctx.rect(0, 0, mapCanvas.width, mapCanvas.height);
    mctx.clip();

    // 1. Water polygons (outer + inner holes cut via evenodd fill rule)
    if (bm.water_polygons && bm.water_polygons.length) {
      mctx.fillStyle = "#bfdbfe";
      mctx.strokeStyle = "#93c5fd";
      mctx.lineWidth = 0.8;
      for (const poly of bm.water_polygons) {
        mctx.beginPath();
        if (poly.outer && poly.outer.length >= 3) traceRing(poly.outer);
        if (poly.holes) {
          for (const hole of poly.holes) {
            if (hole.length >= 3) traceRing(hole);
          }
        }
        mctx.fill("evenodd");
        mctx.stroke();
      }
    }

    // 2. River centerlines
    if (bm.waterways) {
      strokeLines(bm.waterways.tributary, "#93c5fd", 1.2);
      strokeLines(bm.waterways.major, "#60a5fa", 2.2);
    }

    // 3. Roads (primary -> trunk -> motorway casing + core)
    if (bm.roads) {
      strokeLines(bm.roads.primary, "#cbd5e1", 1.0);
      strokeLines(bm.roads.trunk, "#dfc89b", 1.5);
      strokeLines(bm.roads.motorway, "#c89d66", 2.6);
      strokeLines(bm.roads.motorway, "#fde68a", 1.4);
    }

    // 4. River labels
    const langDict = t();
    if (bm.river_labels && bm.river_labels.length) {
      mctx.font = "italic 10px Inter, sans-serif";
      mctx.textAlign = "center";
      mctx.fillStyle = "rgba(37,99,235,0.85)";
      for (const rl of bm.river_labels) {
        const p = project(rl.lat, rl.lon);
        const rName = (langDict.riverNames && langDict.riverNames[rl.name]) || rl.name;
        mctx.fillText(rName, p.x, p.y - 4);
      }
    }

    // 5. Settlement labels (skip Barič because the red reference diamond already labels it)
    if (bm.places && bm.places.length) {
      mctx.textAlign = "center";
      for (const pl of bm.places) {
        if (pl.name === "Barič") continue;
        const p = project(pl.lat, pl.lon);
        if (p.x < 10 || p.x > mapCanvas.width - 10 || p.y < 28 || p.y > mapCanvas.height - 14) continue;
        if (pl.tier === 1) {
          mctx.font = "bold 10.5px Inter, sans-serif";
          mctx.fillStyle = "#475569";
        } else if (pl.tier === 2) {
          mctx.font = "9.5px Inter, sans-serif";
          mctx.fillStyle = "#475569";
        } else {
          mctx.font = "8.5px Inter, sans-serif";
          mctx.fillStyle = "#64748b";
        }
        const pName = (langDict.placeNames && langDict.placeNames[pl.name]) || pl.name;
        mctx.fillText(pName, p.x, p.y + 3);
      }
    }

    mctx.restore();
  }

  function renderMap() {
    const b = getBounds();
    const basemapActive = Boolean(state.showBasemap && state.basemap);
    mctx.clearRect(0, 0, mapCanvas.width, mapCanvas.height);

    // Neutral offline canvas base + optional bundled vector basemap
    mctx.fillStyle = basemapActive ? "#f4f5f0" : "#f1f5f9";
    mctx.fillRect(0, 0, mapCanvas.width, mapCanvas.height);
    if (basemapActive) {
      drawVectorBasemap();
    }

    // Lat/lon gridlines (always visible for coordinate orientation)
    mctx.strokeStyle = basemapActive ? "rgba(15,23,42,0.10)" : "#cbd5e1";
    mctx.lineWidth = 1;
    mctx.font = "10px ui-monospace, monospace";
    mctx.fillStyle = "#475569";
    for (let lat = 44.55; lat <= 44.90; lat += 0.05) {
      const p1 = project(lat, b.minLon);
      const p2 = project(lat, b.maxLon);
      mctx.beginPath();
      mctx.moveTo(0, p1.y);
      mctx.lineTo(mapCanvas.width, p2.y);
      mctx.stroke();
      mctx.fillText(lat.toFixed(2) + "°N", 6, p1.y - 3);
    }
    for (let lon = 20.0; lon <= 20.55; lon += 0.05) {
      const p1 = project(b.maxLat, lon);
      const p2 = project(b.minLat, lon);
      mctx.beginPath();
      mctx.moveTo(p1.x, 0);
      mctx.lineTo(p2.x, mapCanvas.height);
      mctx.stroke();
      mctx.fillText(lon.toFixed(2) + "°E", p1.x + 3, mapCanvas.height - 6);
    }

    function drawTag(text, x, y, color, font, align) {
      mctx.save();
      mctx.font = font;
      mctx.textAlign = align || "left";
      const tw = mctx.measureText(text).width;
      const rx = align === "right" ? x - tw - 3 : align === "center" ? x - tw / 2 - 3 : x - 3;
      mctx.fillStyle = "rgba(255,255,255,0.88)";
      mctx.fillRect(rx, y - 10, tw + 6, 13);
      mctx.fillStyle = color;
      mctx.fillText(text, x, y);
      mctx.restore();
    }

    // Approximate Barič industrial zone reference point (NOT an exact release point)
    const bp = project(state.bundle.reference_point_baric_approx.lat, state.bundle.reference_point_baric_approx.lon);
    mctx.save();
    mctx.translate(bp.x, bp.y);
    mctx.rotate(Math.PI / 4);
    mctx.fillStyle = "#dc2626";
    mctx.fillRect(-6, -6, 12, 12);
    mctx.strokeStyle = "#7f1d1d";
    mctx.lineWidth = 1.5;
    mctx.strokeRect(-6, -6, 12, 12);
    mctx.restore();
    const langDict = t();
    drawTag(langDict.baricTag, bp.x + 6, bp.y - 15, "#7f1d1d", "bold 11px Inter, sans-serif", "center");

    // Optional GZZJZ extraordinary points (approximate settlement centroids only)
    if (state.showGzzjz) {
      const gOffsets = {
        "GZZJZ-MM1": [22, -16, "left"],
        "GZZJZ-MM2": [22, 14, "left"],
        "GZZJZ-MM3": [0, 30, "center"],
        "GZZJZ-MM4": [-20, -22, "right"],
      };
      state.bundle.gzzjz_extraordinary_points.forEach((gp) => {
        const pt = project(gp.approx_lat, gp.approx_lon);
        // Dashed uncertainty ring (visual marker warning)
        mctx.save();
        mctx.strokeStyle = "#7c3aed";
        mctx.setLineDash([4, 3]);
        mctx.lineWidth = 1.2;
        mctx.beginPath();
        mctx.arc(pt.x, pt.y, 18, 0, Math.PI * 2);
        mctx.stroke();
        mctx.restore();

        mctx.save();
        mctx.translate(pt.x, pt.y);
        mctx.rotate(Math.PI / 4);
        mctx.fillStyle = "rgba(124,58,237,0.85)";
        mctx.fillRect(-5, -5, 10, 10);
        mctx.restore();

        const [ox, oy, al] = gOffsets[gp.id] || [12, -8, "left"];
        drawTag(`${gp.id} ${langDict.approxSuffix}`, pt.x + ox, pt.y + oy, "#5b21b6", "10px Inter, sans-serif", al);
      });
    }

    // SEPA Stations (exact WGS84 coordinates from stations.csv)
    state.hitTargets = [];
    const unit = unitFor(state.param);
    visibleStations().forEach((st) => {
      const pt = project(st.lat, st.lon);
      const arr = st.series[state.param];
      const val = arr ? arr[state.hourIdx] : undefined;
      const isSelected = st.station_id === state.selectedStationId;
      const r = isSelected ? 14 : st.group === "regional_5" ? 11 : 8;

      mctx.beginPath();
      mctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      if (val === null || val === undefined) {
        mctx.fillStyle = "#e2e8f0";
        mctx.fill();
        mctx.save();
        mctx.setLineDash([3, 2]);
        mctx.strokeStyle = isSelected ? "#0f172a" : "#64748b";
        mctx.lineWidth = isSelected ? 2.5 : 1.5;
        mctx.stroke();
        mctx.restore();
      } else {
        mctx.fillStyle = valueColor(val, state.param);
        mctx.fill();
        mctx.strokeStyle = isSelected ? "#0f172a" : "#ffffff";
        mctx.lineWidth = isSelected ? 3 : 1.5;
        mctx.stroke();
      }

      const lblVal = val === null || val === undefined ? "n/a" : `${val}`;
      const font = st.group === "regional_5" ? "bold 11px Inter, sans-serif" : "10px Inter, sans-serif";
      const label = `${st.station_name} [${lblVal}${val !== null && val !== undefined ? " " + unit : ""}]`;
      // Non-overlapping label placement on regional-5 default view
      let lx = pt.x + r + 5;
      let ly = pt.y + 4;
      let align = "left";
      if (st.station_id === "53") { lx = pt.x - r - 6; ly = pt.y - 12; align = "right"; }
      else if (st.station_id === "16") { lx = pt.x - r - 6; ly = pt.y + 20; align = "right"; }
      else if (st.station_id === "91") { lx = pt.x - r - 6; ly = pt.y + 4; align = "right"; }
      drawTag(label, lx, ly, "#0f172a", font, align);

      state.hitTargets.push({ id: st.station_id, x: pt.x, y: pt.y, r: r + 8 });
    });

    // Corner notice inside canvas
    const noticeText = basemapActive ? langDict.canvasNoticeOn : langDict.canvasNoticeOff;
    mctx.font = "10.5px Inter, sans-serif";
    const noticeW = Math.min(mapCanvas.width - 16, mctx.measureText(noticeText).width + 14);
    mctx.fillStyle = "rgba(255,255,255,0.9)";
    mctx.fillRect(8, 8, noticeW, 22);
    mctx.fillStyle = "#334155";
    mctx.fillText(noticeText, 14, 23);
  }

  function renderTimeSeries() {
    const st = state.bundle.stations.find((s) => s.station_id === state.selectedStationId);
    const w = tsCanvas.width;
    const h = tsCanvas.height;
    const padL = 44, padR = 14, padT = 14, padB = 24;
    const pw = w - padL - padR;
    const ph = h - padT - padB;
    tctx.clearRect(0, 0, w, h);
    tctx.fillStyle = "#f8fafc";
    tctx.fillRect(0, 0, w, h);

    const langDict = t();
    if (!st || !st.series[state.param]) {
      chartTitle.textContent = langDict.chartNotMeasured(st ? st.station_name : "—", state.param);
      tctx.fillStyle = "#64748b";
      tctx.font = "12px Inter, sans-serif";
      tctx.fillText(langDict.chartNoDataBody, padL + 10, h / 2);
      return;
    }

    const arr = st.series[state.param];
    const n = arr.length;
    const unit = unitFor(state.param);
    chartTitle.textContent = langDict.chartSeriesTitle(st.station_name, st.station_id, state.param, unit, st.missing_hours[state.param], n);

    let maxV = 1;
    for (const v of arr) {
      if (v !== null && v > maxV) maxV = v;
    }
    maxV *= 1.1;

    // Missing hour vertical grey bands (NEVER bridged!)
    tctx.fillStyle = "#e2e8f0";
    for (let i = 0; i < n; i++) {
      if (arr[i] === null) {
        const x = padL + (i / (n - 1)) * pw;
        tctx.fillRect(x, padT, Math.max(1.2, pw / n + 0.5), ph);
      }
    }

    // Horizontal grid
    tctx.strokeStyle = "#cbd5e1";
    tctx.lineWidth = 1;
    tctx.font = "10px ui-monospace, monospace";
    tctx.fillStyle = "#475569";
    for (let g = 0; g <= 4; g++) {
      const val = (maxV * g) / 4;
      const y = padT + ph - (g / 4) * ph;
      tctx.beginPath();
      tctx.moveTo(padL, y);
      tctx.lineTo(w - padR, y);
      tctx.stroke();
      tctx.fillText(val.toFixed(val < 5 ? 1 : 0), 4, y + 3);
    }

    // Event calendar day band: 12.12.2026 CET (11.12. 23:00Z – 12.12. 23:00Z)
    const evX0 = padL + (state.eventStartIdx / (n - 1)) * pw;
    const evX1 = padL + (state.eventEndIdx / (n - 1)) * pw;
    tctx.save();
    tctx.fillStyle = "rgba(245, 158, 11, 0.22)";
    tctx.fillRect(evX0, padT, Math.max(2, evX1 - evX0), ph);
    tctx.strokeStyle = "#b45309";
    tctx.setLineDash([4, 3]);
    tctx.beginPath();
    tctx.moveTo(evX0, padT);
    tctx.lineTo(evX0, padT + ph);
    tctx.moveTo(evX1, padT);
    tctx.lineTo(evX1, padT + ph);
    tctx.stroke();
    tctx.restore();

    // Line segments broken at every null
    tctx.strokeStyle = "#0f766e";
    tctx.lineWidth = 1.6;
    let inSeg = false;
    tctx.beginPath();
    for (let i = 0; i < n; i++) {
      const v = arr[i];
      if (v === null) {
        inSeg = false;
        continue;
      }
      const x = padL + (i / (n - 1)) * pw;
      const y = padT + ph - (Math.max(0, v) / maxV) * ph;
      if (!inSeg) {
        tctx.moveTo(x, y);
        inSeg = true;
      } else {
        tctx.lineTo(x, y);
      }
    }
    tctx.stroke();

    // Current slider hour cursor
    const cx = padL + (state.hourIdx / (n - 1)) * pw;
    tctx.strokeStyle = "#0f172a";
    tctx.lineWidth = 1.5;
    tctx.beginPath();
    tctx.moveTo(cx, padT);
    tctx.lineTo(cx, padT + ph);
    tctx.stroke();

    const cv = arr[state.hourIdx];
    if (cv !== null) {
      const cy = padT + ph - (Math.max(0, cv) / maxV) * ph;
      tctx.fillStyle = "#0f172a";
      tctx.beginPath();
      tctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
      tctx.fill();
    }

    tctx.fillStyle = "#475569";
    tctx.font = "10px ui-monospace, monospace";
    tctx.fillText(state.bundle.timeline_utc[0].slice(0, 10), padL, h - 6);
    tctx.fillText(langDict.chartEventTick, evX0 - 16, h - 6);
    tctx.fillText(state.bundle.timeline_utc[n - 1].slice(0, 10), w - padR - 62, h - 6);
  }

  function formatUtcAndCet(isoUtc) {
    const dt = new Date(isoUtc);
    const cet = new Date(dt.getTime() + 3600 * 1000);
    const cetStr = cet.toISOString().slice(0, 16).replace("T", " ") + " CET";
    return `${isoUtc} (${cetStr} · UTC+1)`;
  }

  function renderPanels() {
    const langDict = t();
    const tStr = state.bundle.timeline_utc[state.hourIdx];
    currentTimeLabel.textContent = formatUtcAndCet(tStr);
    const phase = classifyIncidentPhase(tStr, state.lang);
    phaseBadge.textContent = phase.label;
    phaseBadge.className = "phase-badge " + phase.cssClass;

    if (stationSelect && stationSelect.value !== state.selectedStationId) {
      stationSelect.value = state.selectedStationId;
    }

    const st = state.bundle.stations.find((s) => s.station_id === state.selectedStationId);
    if (st) {
      const arr = st.series[state.param];
      const val = arr ? arr[state.hourIdx] : undefined;
      const miss = arr ? st.missing_hours[state.param] : state.bundle.timeline_utc.length;
      const unit = unitFor(state.param);
      const valTxt = val === undefined ? langDict.stNotMeasured : val === null ? langDict.stNullHour : `${val} ${unit}`;
      const sl = langDict.stLabels;
      stationMeta.innerHTML = [
        [sl.station, `${st.station_name} (ID ${st.station_id})`],
        [sl.municipality, `${st.municipality} · ${st.group === "regional_5" ? langDict.stGroupReg : langDict.stGroupBg}`],
        [sl.coords, `${st.lat.toFixed(5)}°N, ${st.lon.toFixed(5)}°E ${langDict.stDistSuffix(st.dist_to_baric_km)}`],
        [sl.paramHour, `${state.param}: <strong>${valTxt}</strong>`],
        [sl.time, formatUtcAndCet(tStr)],
        [sl.missing30d, `${miss} / ${state.bundle.timeline_utc.length} h`],
        [sl.source, langDict.stSourceVal],
        [sl.status, langDict.stStatusHtml],
      ]
        .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
        .join("");
    }

    // Separate Meteorology readout
    const met = state.bundle.meteorology[state.meteoKey];
    const ws = met.series.wind_speed_ms[state.hourIdx];
    const wd = met.series.wind_dir_from_deg[state.hourIdx];
    const tmp = met.series.temp_c[state.hourIdx];
    const rh = met.series.rh_pct[state.hourIdx];
    meteoTypeBadge.textContent = met.type;
    const isEra5Lag = state.meteoKey === "era5_reanalysis" && tStr >= "2026-12-14T00:00:00Z";
    era5LagPill.hidden = !isEra5Lag;

    const srcStatus = met.series.wind_dir_status ? met.series.wind_dir_status[state.hourIdx] : undefined;
    const wState = classifyWindState(ws, wd, srcStatus, state.lang);
    if (windCompassEl) {
      windCompassEl.setAttribute("data-wind-state", wState.state);
    }

    if (wState.showArrow) {
      // Base SVG arrow at rotate(0) has shaft at N (y=16) and tip at S (y=60),
      // which ALREADY represents 0° (wind FROM North blowing TOWARD South).
      // Therefore SVG clockwise rotation equals wd % 360 (0->S, 90->W, 180->N, 270->E).
      windArrow.setAttribute("transform", `rotate(${wState.angleDeg} 38 38)`);
      windArrow.setAttribute("visibility", "visible");
      windArrow.style.display = "";
      windNoData.setAttribute("visibility", "hidden");
      windNoData.style.display = "none";
    } else {
      // Completely hide arrow and clear stale rotation when calm, VRB, or missing
      windArrow.removeAttribute("transform");
      windArrow.setAttribute("visibility", "hidden");
      windArrow.style.display = "none";
      windNoData.setAttribute("visibility", "visible");
      windNoData.style.display = "";
      if (windNoDataText) {
        windNoDataText.textContent = wState.badge;
        const fs = wState.badge.length >= 5 ? "8.5" : wState.badge.length === 4 ? "9.5" : "11";
        windNoDataText.setAttribute("font-size", fs);
      }
    }

    let windLine = "";
    if (wState.state === "dir") {
      windLine = `${langDict.windLabel}: ${ws} m/s · ${langDict.dirFromLabel}: ${wd}°`;
    } else if (wState.state === "calm") {
      windLine = `${langDict.windLabel}: ${ws} m/s · ${langDict.windCalmText}`;
    } else if (wState.state === "zero_speed") {
      windLine = `${langDict.windLabel}: ${langDict.windZeroSpeedText}`;
    } else if (wState.state === "vrb") {
      windLine = `${langDict.windLabel}: ${ws} m/s · ${langDict.windVrbText}`;
    } else if (wState.state === "dir_missing") {
      windLine = `${langDict.windLabel}: ${ws} m/s · ${langDict.dirFromLabel}: ${langDict.windDirMissingText}`;
    } else {
      windLine = `${langDict.windLabel}: ${langDict.windMissingText} · ${langDict.dirFromLabel}: N/A`;
    }

    let coordLine = "";
    if (Number.isFinite(met.lat) && Number.isFinite(met.lon)) {
      coordLine = `<div class="muted small">${langDict.meteoCoordStation(
        met.lat,
        met.lon,
        met.elevation_m,
        met.dist_to_baric_km,
        met.bearing_from_baric
      )}</div>`;
    } else if (Number.isFinite(met.grid_lat) && Number.isFinite(met.grid_lon)) {
      coordLine = `<div class="muted small">${langDict.meteoCoordGrid(
        met.grid_lat,
        met.grid_lon,
        met.elevation_m,
        met.dist_to_baric_km,
        met.bearing_from_baric
      )}</div>`;
    }

    const metLabel = (langDict.meteoLabels && langDict.meteoLabels[state.meteoKey]) || met.label;
    meteoReadout.innerHTML =
      `<div><strong>${metLabel}</strong></div>` +
      `<div>${windLine}</div>` +
      `<div>${langDict.tempLabel}: ${tmp === null ? "null" : tmp + " °C"} · ${langDict.rhLabel}: ${rh === null ? "null" : rh + " %"}</div>` +
      coordLine;
  }

  function applyStaticTranslations() {
    const langDict = t();
    const isEn = state.lang === "en";
    document.documentElement.lang = isEn ? "en" : "sr";
    document.title = langDict.pageTitle;

    if (langSrBtn) {
      langSrBtn.classList.toggle("active", !isEn);
      langSrBtn.setAttribute("aria-pressed", String(!isEn));
    }
    if (langEnBtn) {
      langEnBtn.classList.toggle("active", isEn);
      langEnBtn.setAttribute("aria-pressed", String(isEn));
    }

    if (appTitleEl) appTitleEl.textContent = langDict.appTitle;
    if (appSubtitleEl) appSubtitleEl.innerHTML = langDict.appSubtitleHtml;
    if (statusBadgeEl) statusBadgeEl.textContent = langDict.statusBadge;
    if (disclaimerBannerEl) disclaimerBannerEl.innerHTML = langDict.disclaimerHtml;
    if (lblParamEl) lblParamEl.textContent = langDict.lblParam;
    if (lblMeteoEl) lblMeteoEl.textContent = langDict.lblMeteo;
    Array.from(meteoSelect.options).forEach((opt) => {
      if (langDict.meteoOptions[opt.value]) {
        opt.textContent = langDict.meteoOptions[opt.value];
      }
    });
    if (lblNearbyEl) lblNearbyEl.textContent = langDict.lblNearby;
    if (lblGzzjzEl) lblGzzjzEl.textContent = langDict.lblGzzjz;
    if (lblBasemapEl) lblBasemapEl.textContent = langDict.lblBasemap;
    mapCanvas.setAttribute("aria-label", langDict.mapAria);
    if (legSepaEl) legSepaEl.innerHTML = langDict.legSepaHtml;
    if (legMissingEl) legMissingEl.innerHTML = langDict.legMissingHtml;
    if (legBaricEl) legBaricEl.innerHTML = langDict.legBaricHtml;
    if (legGzzjzEl) legGzzjzEl.innerHTML = langDict.legGzzjzHtml;
    if (basemapAttrib) basemapAttrib.innerHTML = langDict.basemapAttribHtml;
    btnPre.textContent = langDict.btnPre;
    btnIncident.textContent = langDict.btnIncident;
    btnPost.textContent = langDict.btnPost;
    btnPlay.textContent = state.playing ? langDict.btnPause : langDict.btnPlay;
    incidentBand.setAttribute("title", langDict.incidentBandTitle);
    timeSlider.setAttribute("aria-label", langDict.sliderAria);
    if (axisMidEl) axisMidEl.textContent = langDict.axisMid;
    if (!state.bundle) chartTitle.textContent = langDict.chartTitleDefault;
    if (chartNoteEl) chartNoteEl.textContent = langDict.chartNote;
    tsCanvas.setAttribute("aria-label", langDict.chartAria);
    if (hStationEl) hStationEl.textContent = langDict.hStation;
    if (lblStationSelectEl) lblStationSelectEl.textContent = langDict.lblStationSelect;
    stationSelect.setAttribute("aria-label", langDict.stationSelectAria);
    if (hMeteoEl) hMeteoEl.textContent = langDict.hMeteo;
    if (windCompassEl) windCompassEl.setAttribute("aria-label", langDict.compassAria);
    era5LagPill.textContent = langDict.era5LagPill;
    if (meteoNoteEl) meteoNoteEl.innerHTML = langDict.meteoNoteHtml;
    if (hGzzjzEl) hGzzjzEl.textContent = langDict.hGzzjz;
    if (gzzjzIntroEl) gzzjzIntroEl.textContent = langDict.gzzjzIntro;
    if (hProvEl) hProvEl.textContent = langDict.hProv;
    if (appFooterEl) appFooterEl.textContent = langDict.footer;
  }

  function populateSelectsOnce() {
    if (state.selectsPopulated || !state.bundle) return;
    state.bundle.parameters.forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p.code;
      opt.textContent = `${p.code} (${p.unit})`;
      paramSelect.appendChild(opt);
    });
    paramSelect.value = state.param;

    state.bundle.stations.forEach((st) => {
      const opt = document.createElement("option");
      opt.value = st.station_id;
      stationSelect.appendChild(opt);
    });
    stationSelect.value = state.selectedStationId;
    state.selectsPopulated = true;
  }

  function renderStatic() {
    populateSelectsOnce();
    const langDict = t();

    // Update station option group prefixes in-place without duplicating <option> nodes
    Array.from(stationSelect.options).forEach((opt) => {
      const st = state.bundle.stations.find((s) => s.station_id === opt.value);
      if (st) {
        const grpLbl = st.group === "regional_5" ? langDict.grpRegOpt : langDict.grpBgOpt;
        opt.textContent = `[${grpLbl}] ${st.station_name} (ID ${st.station_id})`;
      }
    });
    stationSelect.value = state.selectedStationId;
    paramSelect.value = state.param;

    gzzjzList.innerHTML = state.bundle.gzzjz_extraordinary_points
      .map((gp) => {
        const ov = langDict.gzzjzCopy && langDict.gzzjzCopy[gp.id];
        const label = ov ? ov.label : gp.label;
        const summary = ov ? ov.summary : gp.summary;
        const links = (gp.source_urls || [])
          .filter((u) => typeof u === "string" && u.startsWith("https://"))
          .map((u, i) => {
            const m = u.match(/\/(\d+)-informacija(?:-br)?-(\d+)/i);
            const lbl = m ? langDict.gzzjzLinkByNum(m[2]) : langDict.gzzjzLinkFallback(i + 1);
            return `<a href="${u}" target="_blank" rel="noopener noreferrer">${lbl}</a>`;
          })
          .join("");
        const linksHtml = links ? `<div class="gzzjz-links">${links}</div>` : "";
        return (
          `<div class="gzzjz-item"><strong>${label}</strong><div>${summary}</div>` +
          `<div class="muted">${langDict.gzzjzCoordsLineHtml}</div>` +
          `${linksHtml}</div>`
        );
      })
      .join("");

    const prov = state.bundle.provenance;
    provMeta.innerHTML = langDict
      .provRows(prov)
      .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
      .join("");

    if (basemapAttrib) {
      basemapAttrib.hidden = !state.showBasemap;
    }
  }

  function updateAll() {
    renderMap();
    renderTimeSeries();
    renderPanels();
  }

  function setLanguage(lang, updateUrl = true) {
    const next = lang === "en" ? "en" : "sr";
    state.lang = next;
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch (_) {}
    if (updateUrl && window.history && typeof window.history.replaceState === "function") {
      try {
        const url = new URL(window.location.href);
        if (next === "en") url.searchParams.set("lang", "en");
        else url.searchParams.delete("lang");
        window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      } catch (_) {}
    }
    applyStaticTranslations();
    if (state.bundle) {
      renderStatic();
      updateAll();
    }
  }

  function setHour(idx) {
    state.hourIdx = Math.max(0, Math.min(state.bundle.timeline_utc.length - 1, idx));
    timeSlider.value = String(state.hourIdx);
    updateAll();
  }

  function stopPlay() {
    state.playing = false;
    btnPlay.textContent = t().btnPlay;
    if (state.playTimer) {
      clearInterval(state.playTimer);
      state.playTimer = null;
    }
  }

  applyStaticTranslations();

  Promise.all([
    fetch("data/baric_bundle.json").then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    }),
    fetch("data/basemap_bg_baric.json")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ])
    .then(([data, basemap]) => {
      state.bundle = data;
      state.basemap = basemap;
      const n = data.timeline_utc.length;
      timeSlider.max = String(n - 1);
      state.eventStartIdx = data.timeline_utc.indexOf(EVENT_DAY_START_UTC);
      state.eventEndIdx = data.timeline_utc.indexOf(EVENT_DAY_END_UTC);
      state.startupIdx = data.timeline_utc.indexOf("2026-12-12T00:00:00Z");
      if (state.eventStartIdx < 0) state.eventStartIdx = Math.floor(n * 0.75);
      if (state.eventEndIdx < 0) state.eventEndIdx = Math.min(n - 1, state.eventStartIdx + 24);
      if (state.startupIdx < 0) state.startupIdx = state.eventStartIdx;
      const leftPct = (state.eventStartIdx / (n - 1)) * 100;
      const widthPct = ((state.eventEndIdx - state.eventStartIdx) / (n - 1)) * 100;
      incidentBand.style.left = `${leftPct}%`;
      incidentBand.style.width = `${Math.max(0.5, widthPct)}%`;
      applyStaticTranslations();
      renderStatic();
      setHour(state.startupIdx);
    })
    .catch((err) => {
      document.body.insertAdjacentHTML(
        "afterbegin",
        `<div style="padding:12px;background:#fee2e2;color:#7f1d1d;">${t().fetchErrHtml(err)}</div>`
      );
    });

  if (langSrBtn) langSrBtn.addEventListener("click", () => setLanguage("sr", true));
  if (langEnBtn) langEnBtn.addEventListener("click", () => setLanguage("en", true));

  paramSelect.addEventListener("change", () => {
    state.param = paramSelect.value;
    updateAll();
  });
  meteoSelect.addEventListener("change", () => {
    state.meteoKey = meteoSelect.value;
    updateAll();
  });
  toggleNearby.addEventListener("change", () => {
    state.showNearby = toggleNearby.checked;
    updateAll();
  });
  toggleGzzjz.addEventListener("change", () => {
    state.showGzzjz = toggleGzzjz.checked;
    renderMap();
  });
  toggleBasemap.addEventListener("change", () => {
    state.showBasemap = toggleBasemap.checked;
    if (basemapAttrib) {
      basemapAttrib.hidden = !state.showBasemap;
    }
    renderMap();
  });
  stationSelect.addEventListener("change", () => {
    state.selectedStationId = stationSelect.value;
    const st = state.bundle.stations.find((s) => s.station_id === state.selectedStationId);
    if (st && st.group !== "regional_5" && !state.showNearby) {
      state.showNearby = true;
      toggleNearby.checked = true;
    }
    updateAll();
  });
  timeSlider.addEventListener("input", () => setHour(Number(timeSlider.value)));
  btnPre.addEventListener("click", () => {
    const idx = state.bundle.timeline_utc.indexOf("2026-12-11T11:00:00Z"); // 11.12. 12:00 CET
    if (idx >= 0) setHour(idx);
  });
  btnIncident.addEventListener("click", () => setHour(state.eventStartIdx)); // 12.12. 00:00 CET
  btnPost.addEventListener("click", () => {
    const idx = state.bundle.timeline_utc.indexOf("2026-12-13T11:00:00Z"); // 13.12. 12:00 CET
    if (idx >= 0) setHour(idx);
  });
  btnPlay.addEventListener("click", () => {
    if (state.playing) {
      stopPlay();
    } else {
      state.playing = true;
      btnPlay.textContent = t().btnPause;
      state.playTimer = setInterval(() => {
        if (state.hourIdx >= state.bundle.timeline_utc.length - 1) {
          stopPlay();
          return;
        }
        setHour(state.hourIdx + 1);
      }, 120);
    }
  });
  mapCanvas.addEventListener("click", (ev) => {
    const rect = mapCanvas.getBoundingClientRect();
    const sx = (ev.clientX - rect.left) * (mapCanvas.width / rect.width);
    const sy = (ev.clientY - rect.top) * (mapCanvas.height / rect.height);
    let best = null;
    let bestD = Infinity;
    for (const ht of state.hitTargets) {
      const d = Math.hypot(sx - ht.x, sy - ht.y);
      if (d <= ht.r && d < bestD) {
        best = ht;
        bestD = d;
      }
    }
    if (best) {
      state.selectedStationId = best.id;
      updateAll();
    }
  });
})(typeof globalThis !== "undefined" ? globalThis : this);
