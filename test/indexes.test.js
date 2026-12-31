const assert = require("assert");
const fs = require("fs");
const path = require("path");
const docket = require("../docket.js");
const thinkers = require("../thinkers.js");
const indexes = require("../scripts/build-indexes.js");

const root = path.join(__dirname, "..");

function hiddenWord() {
  return String.fromCharCode(71, 114, 101, 101, 110, 115, 98, 111, 114, 111);
}

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(root, rel), "utf8"));
}

function loadFullRecords() {
  const index = readJson("docket/index.json");
  const archive = readJson("docket/archive.json");
  const nights = docket.openableNights(index.nights || [], archive.nights || []);
  const records = [];
  nights.forEach((entry) => {
    if (!entry.file) return;
    const file = path.join(root, "docket", entry.file);
    if (!fs.existsSync(file)) return;
    const night = JSON.parse(fs.readFileSync(file, "utf8"));
    records.push({ date: entry.date, label: entry.label || night.date_long || entry.date, night });
  });
  return { index, archive, records };
}

function loadLiveCatalog() {
  const index = readJson("docket/index.json");
  const archive = readJson("docket/archive.json");
  return docket.liveNights(index.nights || [], archive.nights || []).map((entry) => {
    const nightFile = entry.file ? path.join(root, "docket", entry.file) : "";
    const reportFile = entry.report ? path.join(root, "docket", entry.report) : "";
    const night = nightFile && fs.existsSync(nightFile) ? JSON.parse(fs.readFileSync(nightFile, "utf8")) : null;
    const report = reportFile && fs.existsSync(reportFile) ? JSON.parse(fs.readFileSync(reportFile, "utf8")) : null;
    return {
      date: entry.date,
      label: entry.label || (night && night.date_long) || entry.date,
      night,
      report
    };
  });
}

function modelFrom(thinkerFiles, records) {
  const tables = readJson("data/tables.json");
  const agreements = readJson("docket/agreements.json");
  return thinkers.assemble({
    tables,
    thinkers: thinkerFiles,
    records,
    agreementRows: agreements.discussions || []
  });
}

const built = indexes.build(root);
const savedShelf = readJson(indexes.SHELF_PATH);
const savedNights = readJson(indexes.NIGHTS_PATH);
const savedSearch = readJson(indexes.SEARCH_PATH);

assert.deepStrictEqual(savedShelf, built.shelf, `${indexes.SHELF_PATH} is stale; run node scripts/build-indexes.js`);
assert.deepStrictEqual(savedNights, built.thinkerNights, `${indexes.NIGHTS_PATH} is stale; run node scripts/build-indexes.js`);
assert.deepStrictEqual(savedSearch, built.search, `${indexes.SEARCH_PATH} is stale; run node scripts/build-indexes.js`);

const again = indexes.build(root);
assert.deepStrictEqual(again, built);

const loaded = loadFullRecords();
const openable = docket.openableNights(loaded.index.nights || [], loaded.archive.nights || []);
const live = docket.liveNights(loaded.index.nights || [], loaded.archive.nights || []);
const nightDates = savedNights.nights.map((row) => row.date);
const searchDates = savedSearch.nights.map((row) => row.date);

openable.forEach((entry) => {
  if (!entry.file) return;
  assert.ok(nightDates.includes(entry.date), `${indexes.NIGHTS_PATH} is missing ${entry.date}`);
});
live.forEach((entry) => {
  assert.ok(searchDates.includes(entry.date), `${indexes.SEARCH_PATH} is missing ${entry.date}`);
});
assert.deepStrictEqual(nightDates, loaded.records.map((row) => row.date));
assert.deepStrictEqual(searchDates, live.map((row) => row.date));

const tables = readJson("data/tables.json");
const shelfIds = new Set(savedShelf.thinkers.map((row) => row.id));
(tables.thinkers || []).forEach((id) => {
  assert.ok(shelfIds.has(id), `${indexes.SHELF_PATH} is missing ${id}`);
  assert.ok(fs.existsSync(path.join(root, "data/thinkers", `${id}.json`)), id);
});

["2026-10-27", "2026-10-28", "2026-11-18"].forEach((date) => {
  assert.ok(!nightDates.includes(date), date);
  assert.ok(!searchDates.includes(date), date);
});

const files = (tables.thinkers || []).map((id) => readJson(`data/thinkers/${id}.json`));
const oldModel = modelFrom(files, loaded.records);
const newModel = modelFrom(savedShelf.thinkers, savedNights.nights);
assert.deepStrictEqual(newModel.thinkers, oldModel.thinkers);
assert.deepStrictEqual(newModel.pairs, oldModel.pairs);
assert.deepStrictEqual(newModel.traditions, oldModel.traditions);
assert.deepStrictEqual(newModel.eras, oldModel.eras);
assert.ok(newModel.byId.aristotle.quotes.length >= 1);
assert.ok(newModel.thinkers.some((row) => row.name === "Emer de Vattel"));
assert.ok(savedNights.nights.some((row) => row.date === "2026-11-13"));
assert.ok(savedNights.nights.some((row) => row.date === "2026-10-22"));

const fullCatalog = loadLiveCatalog();
const queries = [
  "Hayek",
  "Aquinas",
  "Aristotle",
  "Madison",
  "Juvenal",
  "justice",
  "liberty",
  "sunlight",
  "Ohio Supreme",
  "Vattel",
  "MacIntyre"
];
queries.forEach((query) => {
  const before = docket.searchNights(fullCatalog, query);
  const after = docket.searchNights(savedSearch.nights, query);
  assert.deepStrictEqual(after, before, query);
});
assert.strictEqual(docket.searchNights(savedSearch.nights, "Hayek").length, 1);
assert.ok(docket.searchNights(savedSearch.nights, "sunlight").some((row) => row.kind === "quotation"));
assert.ok(docket.searchNights(savedSearch.nights, "Ohio Supreme").some((row) => row.kind === "story"));
assert.deepStrictEqual(docket.searchNights(savedSearch.nights, "Vattel"), []);
assert.deepStrictEqual(docket.searchNights(fullCatalog, "Vattel"), []);
assert.ok(docket.searchNights(savedSearch.nights, "a").length === 0);

const thinkersPage = fs.readFileSync(path.join(root, "thinkers-page.js"), "utf8");
const docketPage = fs.readFileSync(path.join(root, "docket-page.js"), "utf8");
assert.ok(thinkersPage.includes("data/thinkers-index.json"));
assert.ok(thinkersPage.includes("docket/thinkers-nights.json"));
assert.ok(thinkersPage.includes("data/thinkers/${id}.json"));
assert.ok(docketPage.includes("docket/search-index.json"));
assert.ok(docketPage.includes("loadSearchCatalog"));
assert.ok(docketPage.includes("loadCatalog"));
assert.ok(fs.readFileSync(path.join(root, "README.md"), "utf8").includes("node scripts/build-indexes.js"));

[
  indexes.SHELF_PATH,
  indexes.NIGHTS_PATH,
  indexes.SEARCH_PATH,
  "scripts/build-indexes.js",
  "thinkers-page.js",
  "docket-page.js",
  "README.md",
  "test/indexes.test.js"
].forEach((name) => {
  const source = fs.readFileSync(path.join(root, name), "utf8");
  assert.ok(source.indexOf(hiddenWord()) < 0, name);
});

console.log("indexes", savedShelf.thinkers.length, "shelf", savedNights.nights.length, "nights", savedSearch.nights.length, "live");
console.log("indexes tests passed");
