/* VolMax ENV-03 Barič — Offline-capable local evidence explorer.
 * NO plume animation, NO spatial concentration interpolation, NO synthetic fill.
 */
(function (root) {
  "use strict";

  const EVENT_DATE_CET = "2026-12-12";
  const EVENT_DAY_START_UTC = "2026-12-11T23:00:00Z"; // 2026-12-12 00:00 CET (UTC+1)
  const EVENT_DAY_END_UTC = "2026-12-12T23:00:00Z";   // 2026-12-13 00:00 CET (exclusive)

  // Three-state date-only classification in Belgrade winter local time (CET = UTC+1).
  // Never classifies the whole event day as "after" without a verified intraday timestamp.
  function classifyIncidentPhase(isoUtc) {
    const ms = Date.parse(isoUtc);
    const cetDate = new Date(ms + 3600 * 1000).toISOString().slice(0, 10);
    if (cetDate < EVENT_DATE_CET) {
      return {
        key: "pre",
        label: "PRE DATUMA (pre 12.12.2026. CET)",
        cssClass: "pre",
        cetDate,
      };
    }
    if (cetDate === EVENT_DATE_CET) {
      return {
        key: "event_day",
        label: "DATUM DOGAĐAJA (12.12. CET) — UNUTARDNEVNI STATUS NEUTVRĐEN",
        cssClass: "event-day",
        cetDate,
      };
    }
    return {
      key: "post",
      label: "POSLE DATUMA (od 13.12.2026. CET)",
      cssClass: "post",
      cetDate,
    };
  }

  const helpers = {
    EVENT_DATE_CET,
    EVENT_DAY_START_UTC,
    EVENT_DAY_END_UTC,
    classifyIncidentPhase,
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

  const state = {
    bundle: null,
    basemap: null,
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
    if (bm.river_labels && bm.river_labels.length) {
      mctx.font = "italic 10px Inter, sans-serif";
      mctx.textAlign = "center";
      mctx.fillStyle = "rgba(37,99,235,0.85)";
      for (const rl of bm.river_labels) {
        const p = project(rl.lat, rl.lon);
        mctx.fillText(rl.name, p.x, p.y - 4);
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
        mctx.fillText(pl.name, p.x, p.y + 3);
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
    drawTag("Barič (pribl. zona)", bp.x + 6, bp.y - 15, "#7f1d1d", "bold 11px Inter, sans-serif", "center");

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
        drawTag(gp.id + " (pribl.)", pt.x + ox, pt.y + oy, "#5b21b6", "10px Inter, sans-serif", al);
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
    const noticeText = `Lokacije iz stations.csv · Bez interpolacije · ${
      basemapActive ? "Lokalna podloga (© OpenStreetMap contributors)" : "Offline koordinatna mreža"
    }`;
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

    if (!st || !st.series[state.param]) {
      chartTitle.textContent = `${st ? st.station_name : "—"} · ${state.param} (nije mereno na ovoj stanici)`;
      tctx.fillStyle = "#64748b";
      tctx.font = "12px Inter, sans-serif";
      tctx.fillText("Nema merenja za izabrani parametar na ovoj stanici.", padL + 10, h / 2);
      return;
    }

    const arr = st.series[state.param];
    const n = arr.length;
    const unit = unitFor(state.param);
    chartTitle.textContent = `${st.station_name} (ID ${st.station_id}) · ${state.param} [${unit}] · nedostaje ${st.missing_hours[state.param]}/${n} h`;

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
    tctx.fillText("12.12 CET", evX0 - 16, h - 6);
    tctx.fillText(state.bundle.timeline_utc[n - 1].slice(0, 10), w - padR - 62, h - 6);
  }

  function formatUtcAndCet(isoUtc) {
    const dt = new Date(isoUtc);
    const cet = new Date(dt.getTime() + 3600 * 1000);
    const cetStr = cet.toISOString().slice(0, 16).replace("T", " ") + " CET";
    return `${isoUtc} (${cetStr} · UTC+1)`;
  }

  function renderPanels() {
    const tStr = state.bundle.timeline_utc[state.hourIdx];
    currentTimeLabel.textContent = formatUtcAndCet(tStr);
    const phase = classifyIncidentPhase(tStr);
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
      const valTxt = val === undefined ? "Nije mereno na stanici" : val === null ? "null (nedostaje sat)" : `${val} ${unit}`;
      stationMeta.innerHTML = [
        ["Stanica", `${st.station_name} (ID ${st.station_id})`],
        ["Opština / mreža", `${st.municipality} · ${st.group === "regional_5" ? "Regionalnih 5" : "BG ≤25 km"}`],
        ["Koordinate", `${st.lat.toFixed(5)}°N, ${st.lon.toFixed(5)}°E (~${st.dist_to_baric_km} km od pribl. zone Bariča)`],
        ["Parametar / sat", `${state.param}: <strong>${valTxt}</strong>`],
        ["Vreme", formatUtcAndCet(tStr)],
        ["Nedostaje u 30d", `${miss} / ${state.bundle.timeline_utc.length} h`],
        ["Izvor", "SEPA HVD Open Data (CC BY equiv.)"],
        ["Status podatka", "<strong>preliminary (neverifikovano)</strong>"],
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

    if (wd !== null && wd !== undefined && Number.isFinite(wd)) {
      // Base SVG arrow at rotate(0) has shaft at N (y=16) and tip at S (y=60),
      // which ALREADY represents 0° (wind FROM North blowing TOWARD South).
      // Therefore SVG clockwise rotation equals wd % 360 (0->S, 90->W, 180->N, 270->E).
      windArrow.setAttribute("transform", `rotate(${wd % 360} 38 38)`);
      windArrow.setAttribute("visibility", "visible");
      windArrow.style.display = "";
      windNoData.setAttribute("visibility", "hidden");
      windNoData.style.display = "none";
    } else {
      // Completely hide arrow and clear stale rotation when direction is missing
      windArrow.removeAttribute("transform");
      windArrow.setAttribute("visibility", "hidden");
      windArrow.style.display = "none";
      windNoData.setAttribute("visibility", "visible");
      windNoData.style.display = "";
    }
    meteoReadout.innerHTML =
      `<div><strong>${met.label}</strong></div>` +
      `<div>Vetar: ${ws === null ? "null" : ws + " m/s"} · smer odakle: ${wd === null ? "null" : wd + "°"}</div>` +
      `<div>Temp: ${tmp === null ? "null" : tmp + " °C"} · RH: ${rh === null ? "null" : rh + " %"}</div>`;
  }

  function renderStatic() {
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
      const grpLbl = st.group === "regional_5" ? "Reg." : "BG≤25km";
      opt.textContent = `[${grpLbl}] ${st.station_name} (ID ${st.station_id})`;
      stationSelect.appendChild(opt);
    });
    stationSelect.value = state.selectedStationId;

    gzzjzList.innerHTML = state.bundle.gzzjz_extraordinary_points
      .map((gp) => {
        const links = (gp.source_urls || [])
          .filter((u) => typeof u === "string" && u.startsWith("https://"))
          .map((u, i) => {
            const m = u.match(/\/(\d+)-informacija(?:-br)?-(\d+)/i);
            const lbl = m ? `Zvanično saopštenje (Inf. br. ${m[2]})` : `Zvanično saopštenje #${i + 1}`;
            return `<a href="${u}" target="_blank" rel="noopener noreferrer">${lbl}</a>`;
          })
          .join("");
        const linksHtml = links ? `<div class="gzzjz-links">${links}</div>` : "";
        return (
          `<div class="gzzjz-item"><strong>${gp.label}</strong><div>${gp.summary}</div>` +
          `<div class="muted">Koordinate WGS84 verifikovane: <strong>NE</strong> (približan centroid naselja).</div>` +
          `${linksHtml}</div>`
        );
      })
      .join("");

    const prov = state.bundle.provenance;
    provMeta.innerHTML = [
      ["SEPA snapshot", `${prov.sepa_snapshot_id} · <a href="https://opendata.kosava.cloud/" target="_blank" rel="noopener noreferrer">opendata.kosava.cloud</a>`],
      ["ZIP SHA-256", `<code>${prov.sepa_source_zip_sha256.slice(0, 16)}…</code> · preliminary`],
      ["SEPA licenca", "Open Data License (Zakon o e-upravi RS, čl. 26 — ekv. CC BY)"],
      ["Meteorologija", "LYBE METAR (IEM/NOAA); ECMWF IFS &amp; ERA5 (Open-Meteo API, CC BY 4.0 / Copernicus C3S)"],
      ["GZZJZ saopštenja", `${prov.gzzjz_reports_count} (Inf. br. 1–11, <a href="https://www.zdravlje.org.rs/" target="_blank" rel="noopener noreferrer">zdravlje.org.rs</a>)`],
      ["Geografska podloga", "Lokalni vektorski izvod — &copy; OpenStreetMap contributors (ODbL), 0 eksternih tile zahteva"],
      ["Formaldehid u SEPA", prov.formaldehyde_in_sepa_api ? "DA" : "<strong>NE (odsutan u API rečniku)</strong>"],
    ]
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

  function setHour(idx) {
    state.hourIdx = Math.max(0, Math.min(state.bundle.timeline_utc.length - 1, idx));
    timeSlider.value = String(state.hourIdx);
    updateAll();
  }

  function stopPlay() {
    state.playing = false;
    btnPlay.textContent = "▶ Pusti";
    if (state.playTimer) {
      clearInterval(state.playTimer);
      state.playTimer = null;
    }
  }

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
      renderStatic();
      setHour(state.startupIdx);
    })
    .catch((err) => {
      document.body.insertAdjacentHTML(
        "afterbegin",
        `<div style="padding:12px;background:#fee2e2;color:#7f1d1d;">Greška pri učitavanju data/baric_bundle.json (${err}). Osvežite stranicu ili pokrenite lokalno preko HTTP servera (<code>python3 -m http.server 8765</code>).</div>`
      );
    });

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
      btnPlay.textContent = "⏸ Pauza";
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
