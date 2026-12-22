import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const require = createRequire(import.meta.url);

const {
  EVENT_DATE_CET,
  EVENT_DAY_START_UTC,
  EVENT_DAY_END_UTC,
  classifyIncidentPhase,
  classifyWindState,
  getI18n,
} = require(path.join(repoRoot, "app.js"));

const bundle = JSON.parse(
  fs.readFileSync(path.join(repoRoot, "data", "baric_bundle.json"), "utf8")
);
const indexHtml = fs.readFileSync(path.join(repoRoot, "index.html"), "utf8");
const appJsRaw = fs.readFileSync(path.join(repoRoot, "app.js"), "utf8");
const bundleRaw = fs.readFileSync(
  path.join(repoRoot, "data", "baric_bundle.json"),
  "utf8"
);

test("classifyWindState separates DIR, CALM, VRB, dir_missing, and missing without guessing VRB", () => {
  // DIR
  assert.deepEqual(classifyWindState(2.5, 90, "dir", "sr"), {
    state: "dir",
    badge: null,
    showArrow: true,
    angleDeg: 90,
  });
  assert.deepEqual(classifyWindState(3.1, 360, undefined, "en"), {
    state: "dir",
    badge: null,
    showArrow: true,
    angleDeg: 0,
  });

  // CALM (never draws arrow)
  assert.deepEqual(classifyWindState(0, 0, "calm", "sr"), {
    state: "calm",
    badge: "TIŠINA",
    showArrow: false,
    angleDeg: null,
  });
  assert.deepEqual(classifyWindState(0, 0, "calm", "en"), {
    state: "calm",
    badge: "CALM",
    showArrow: false,
    angleDeg: null,
  });
  assert.deepEqual(classifyWindState(0, 0, undefined, "sr"), {
    state: "zero_speed",
    badge: "0 m/s",
    showArrow: false,
    angleDeg: null,
  });
  assert.deepEqual(classifyWindState(0, 0, undefined, "en"), {
    state: "zero_speed",
    badge: "0 m/s",
    showArrow: false,
    angleDeg: null,
  });

  // VRB (only when explicitly backed by sourceStatus === "vrb")
  assert.deepEqual(classifyWindState(1.54, null, "vrb", "sr"), {
    state: "vrb",
    badge: "VRB",
    showArrow: false,
    angleDeg: null,
  });
  assert.deepEqual(classifyWindState(1.54, null, "vrb", "en"), {
    state: "vrb",
    badge: "VRB",
    showArrow: false,
    angleDeg: null,
  });

  // No-guessing guardrail: ws > 0, wd missing, no sourceStatus === "vrb" -> dir_missing N/A
  for (const status of [undefined, null, "dir_missing", "dir"]) {
    const res = classifyWindState(1.54, null, status, "sr");
    assert.equal(res.state, "dir_missing");
    assert.equal(res.badge, "N/A");
    assert.equal(res.showArrow, false);
    assert.equal(res.angleDeg, null);
  }

  // Missing reading
  assert.deepEqual(classifyWindState(null, null, "missing", "sr"), {
    state: "missing",
    badge: "N/A",
    showArrow: false,
    angleDeg: null,
  });
  assert.deepEqual(classifyWindState(null, null, undefined, "en"), {
    state: "missing",
    badge: "N/A",
    showArrow: false,
    angleDeg: null,
  });

  // Sequential transitions: DIR -> CALM -> VRB -> MISSING -> DIR_MISSING -> DIR
  const seq = [
    [2.0, 180, "dir", "dir", true, 180, null],
    [0.0, 0, "calm", "calm", false, null, "TIŠINA"],
    [1.03, null, "vrb", "vrb", false, null, "VRB"],
    [null, null, "missing", "missing", false, null, "N/A"],
    [1.03, null, undefined, "dir_missing", false, null, "N/A"],
    [3.6, 260, "dir", "dir", true, 260, null],
  ];
  for (const [ws, wd, src, expState, expArrow, expAngle, expBadge] of seq) {
    const got = classifyWindState(ws, wd, src, "sr");
    assert.equal(got.state, expState);
    assert.equal(got.showArrow, expArrow);
    assert.equal(got.angleDeg, expAngle);
    assert.equal(got.badge, expBadge);
  }
});

test("classifyIncidentPhase preserves full-day CET event band in SR and EN", () => {
  assert.equal(EVENT_DATE_CET, "2026-12-12");
  assert.equal(EVENT_DAY_START_UTC, "2026-12-11T23:00:00Z");
  assert.equal(EVENT_DAY_END_UTC, "2026-12-12T23:00:00Z");

  assert.equal(classifyIncidentPhase("2026-12-11T22:59:59Z", "sr").key, "pre");
  assert.equal(classifyIncidentPhase("2026-12-11T23:00:00Z", "sr").key, "event_day");
  assert.equal(classifyIncidentPhase("2026-12-12T22:59:59Z", "en").key, "event_day");
  assert.equal(classifyIncidentPhase("2026-12-12T23:00:00Z", "en").key, "post");
});

test("baric_bundle.json LYBE wind_dir_status counts and audit hours match raw METAR", () => {
  const tl = bundle.timeline_utc;
  const lybe = bundle.meteorology.lybe_metar_measured;
  const ws = lybe.series.wind_speed_ms;
  const wd = lybe.series.wind_dir_from_deg;
  const st = lybe.series.wind_dir_status;
  assert.equal(st.length, tl.length);

  const counts = st.reduce((acc, s) => {
    acc[s] = (acc[s] || 0) + 1;
    return acc;
  }, {});
  assert.deepEqual(counts, { dir: 661, calm: 14, vrb: 43, missing: 1 });
  assert.deepEqual(lybe.raw_metar_verified_counts, counts);

  const calmHours = [
    "2026-12-02T00:00:00Z",
    "2026-12-17T00:00:00Z",
    "2026-12-17T03:00:00Z",
    "2026-12-18T08:00:00Z",
  ];
  for (const h of calmHours) {
    const i = tl.indexOf(h);
    assert.ok(i >= 0, h);
    assert.equal(ws[i], 0);
    assert.equal(st[i], "calm");
  }

  const vrbHours = [
    "2026-11-20T14:00:00Z",
    "2026-12-17T11:00:00Z",
    "2026-12-17T14:00:00Z",
    "2026-12-18T10:00:00Z",
  ];
  for (const h of vrbHours) {
    const i = tl.indexOf(h);
    assert.ok(i >= 0, h);
    assert.ok(ws[i] > 0, h);
    assert.equal(wd[i], null, h);
    assert.equal(st[i], "vrb", h);
  }

  const missIdx = tl.indexOf("2026-12-07T12:00:00Z");
  assert.ok(missIdx >= 0);
  assert.equal(ws[missIdx], null);
  assert.equal(wd[missIdx], null);
  assert.equal(st[missIdx], "missing");
});

test("M03 grid centers and M04 provenance metadata are accurate", () => {
  const ifs = bundle.meteorology.ecmwf_ifs_nwp;
  const era5 = bundle.meteorology.era5_reanalysis;
  const lybe = bundle.meteorology.lybe_metar_measured;

  assert.equal(ifs.grid_lat, 44.674866);
  assert.equal(ifs.grid_lon, 20.246532);
  assert.equal(ifs.dist_to_baric_km, 2.8);
  assert.equal("wind_dir_status" in ifs.series, false);
  assert.equal(ifs.series.wind_speed_ms.filter((v) => v === 0).length, 0);

  assert.equal(era5.grid_lat, 44.75);
  assert.equal(era5.grid_lon, 20.25);
  assert.equal(era5.dist_to_baric_km, 11.03);
  assert.equal("wind_dir_status" in era5.series, false);
  assert.equal(era5.series.wind_speed_ms.filter((v) => v === 0).length, 0);

  assert.equal(lybe.dist_to_baric_km, 19.46);

  const prov = bundle.provenance;
  assert.equal(prov.event_date_cet, "2026-12-12");
  assert.equal(prov.event_day_start_utc, "2026-12-11T23:00:00Z");
  assert.equal(prov.event_day_end_utc, "2026-12-12T23:00:00Z");
  assert.equal("incident_marker_utc" in prov, false);
  assert.ok(!prov.incident_note.includes("00:00 UTC"));
  assert.ok(prov.incident_note.includes("12.12.2026"));
});

test("G01-G03 notice fixes hold in both SR and EN, and G04 is excluded", () => {
  const i18n = getI18n();
  const enG = i18n.en.gzzjzCopy;
  const byId = Object.fromEntries(
    bundle.gzzjz_extraordinary_points.map((g) => [g.id, g])
  );

  // G01 — MM4
  const mm4Sr = byId["GZZJZ-MM4"].summary;
  const mm4En = enG["GZZJZ-MM4"].summary;
  assert.match(mm4Sr, /Inf\. br\. 8.*azot dioksida/i);
  assert.match(mm4Sr, /benzen nije naveden.*Inf\. br\. 8/i);
  assert.match(mm4Sr, /Inf\. br\. 10–11.*benzen/i);
  assert.match(mm4En, /Report #8.*nitrogen dioxide/i);
  assert.match(mm4En, /benzene was not reported.*Report #8/i);
  assert.match(mm4En, /Reports #10–#11.*benzene/i);
  // R4.2: Report #10 gives only NO2 for MM4; PM10, metals and benzo(a)pyrene appear only in Report #11
  assert.match(mm4Sr, /NO2 \(Inf\. br\. 10 i 11\) i PM10.*benzo\(a\)piren \(za MM4 samo u Inf\. br\. 11\)/);
  assert.match(mm4En, /NO2 \(Reports #10 and #11\) and PM10.*benzo\(a\)pyrene \(for MM4 in Report #11 only\)/);

  // MM1 (R4.2): Report #6 also covers all three; benzene was pending in #7 and #8
  assert.match(byId["GZZJZ-MM1"].summary, /5, 6, 10, 11\).*7 i 8.*benzena je bila u toku/);
  assert.match(enG["GZZJZ-MM1"].summary, /#5, #6, #10, #11\).*#7 and #8.*benzene analysis was still in progress/);

  // G02 — MM2
  const mm2 = byId["GZZJZ-MM2"];
  assert.match(mm2.summary, /5.*6.*7.*8.*10.*11/);
  assert.match(mm2.summary, /15\.12\.2026\..*premešteno/i);
  assert.match(mm2.outage_note, /5, 6, 7, 8, 10, 11/);
  assert.ok(mm2.source_urls.some((u) => u.includes("/1729-informacija-7-")));
  assert.match(enG["GZZJZ-MM2"].label, /relocated Dec 15/i);
  assert.match(enG["GZZJZ-MM2"].summary, /#6, #7, #8, #10, #11/);
  assert.match(enG["GZZJZ-MM2"].summary, /relocated on Dec 15, 2026/i);

  // G03 — MM3
  const mm3 = byId["GZZJZ-MM3"];
  assert.deepEqual(
    mm3.formaldehyde_series_24h.map((x) => x.value_ug_m3),
    [121.1, 106.2, 24.9, 10.3, 28.7, 17.0]
  );
  assert.match(mm3.summary, /datumi objave/i);
  assert.match(mm3.summary, /tačni 24h intervali uzorkovanja nisu objavljeni/i);
  assert.match(mm3.summary, /kašnjenje.*PM10\/metale.*12\.12\..*16\.12\./i);
  assert.match(enG["GZZJZ-MM3"].summary, /publication dates/i);
  assert.match(enG["GZZJZ-MM3"].summary, /exact 24h sampling intervals were not published/i);
  assert.match(enG["GZZJZ-MM3"].summary, /121\.1.*106\.2.*24\.9.*10\.3.*28\.7.*17\.0/);
  assert.match(enG["GZZJZ-MM3"].summary, /turnaround for PM10\/metals.*Dec 12.*Dec 16/i);

  // G04 excluded
  assert.ok(!indexHtml.includes("03:45"));
  assert.ok(!appJsRaw.includes("03:45"));
  assert.ok(!bundleRaw.includes("03:45"));
});
