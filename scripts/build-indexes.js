#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const docket = require("../docket.js");

const ROOT = path.join(__dirname, "..");
const EXCLUDED_DATES = new Set(["2026-10-27", "2026-10-28", "2026-11-18"]);
const SHELF_PATH = "data/thinkers-index.json";
const NIGHTS_PATH = "docket/thinkers-nights.json";
const SEARCH_PATH = "docket/search-index.json";

function readJson(root, rel) {
  return JSON.parse(fs.readFileSync(path.join(root, rel), "utf8"));
}

function nightsFrom(root, rel) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) return [];
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  return data.nights || [];
}

function writeJson(root, rel, payload) {
  const out = path.join(root, rel);
  fs.writeFileSync(out, JSON.stringify(payload, null, 2) + "\n");
}

function compactWorks(works) {
  return (Array.isArray(works) ? works : []).filter((work) => work && work.title).map((work) => {
    const row = { title: String(work.title) };
    if (work.url) row.url = String(work.url);
    if (work.note) row.note = String(work.note);
    return row;
  });
}

function compactThinker(file) {
  if (!file || !file.id) return null;
  const row = { id: String(file.id) };
  if (file.name) row.name = String(file.name);
  if (file.years) row.years = String(file.years);
  if (file.place) row.place = String(file.place);
  if (file.epithet) row.epithet = String(file.epithet);
  if (file.dossier) row.dossier = String(file.dossier);
  if (file.tableId) row.tableId = String(file.tableId);
  if (file.portrait) row.portrait = String(file.portrait);
  const works = compactWorks(file.works);
  if (works.length) row.works = works;
  return row;
}

function compactQuote(quote, fields) {
  if (!quote || quote.verified !== true || !quote.text) return null;
  const row = { text: String(quote.text), verified: true };
  fields.forEach((field) => {
    if (quote[field]) row[field] = String(quote[field]);
  });
  return row;
}

function compactChair(chair) {
  if (!chair || !chair.name) return null;
  const row = { name: String(chair.name) };
  if (chair.roster_id) row.roster_id = String(chair.roster_id);
  if (chair.years) row.years = String(chair.years);
  if (chair.tradition) row.tradition = String(chair.tradition);
  if (chair.portrait) row.portrait = String(chair.portrait);
  if (chair.paraphrase_only) row.paraphrase_only = true;
  const works = (Array.isArray(chair.works) ? chair.works : []).map((work) => String(work || "").trim()).filter(Boolean);
  if (works.length) row.works = works;
  if (!chair.paraphrase_only) {
    const quotes = (chair.quotes || []).map((quote) => compactQuote(quote, ["work", "location", "source_url", "passage_url", "archived"])).filter(Boolean);
    if (quotes.length) row.quotes = quotes;
  }
  return row;
}

function compactSitting(sitting) {
  if (!sitting) return null;
  const row = {};
  if (sitting.id != null && String(sitting.id) !== "") row.id = String(sitting.id);
  if (sitting.section) row.section = String(sitting.section);
  if (sitting.headline) row.headline = String(sitting.headline);
  if (sitting.question) row.question = String(sitting.question);
  const agreed = sitting.briefing && sitting.briefing.agreed ? String(sitting.briefing.agreed) : "";
  const split = sitting.briefing && sitting.briefing.split ? String(sitting.briefing.split) : "";
  if (agreed || split) row.briefing = { agreed, split };
  row.chairs = (sitting.chairs || []).map(compactChair).filter(Boolean);
  return row;
}

function compactSearchSitting(sitting) {
  if (!sitting) return null;
  const row = {};
  if (sitting.id != null && String(sitting.id) !== "") row.id = String(sitting.id);
  if (sitting.headline) row.headline = String(sitting.headline);
  if (sitting.question) row.question = String(sitting.question);
  row.chairs = (sitting.chairs || []).map((chair) => {
    const name = chair && chair.name ? String(chair.name).trim() : "";
    return name ? { name } : null;
  }).filter(Boolean);
  const quotes = (sitting.quotes || []).map((quote) => compactQuote(quote, ["work"])).filter(Boolean);
  if (quotes.length) row.quotes = quotes;
  return row;
}

function compactStory(story) {
  if (!story) return null;
  const row = {};
  if (story.id) row.id = String(story.id);
  if (story.headline) row.headline = String(story.headline);
  if (story.summary) row.summary = String(story.summary);
  if (story.sitting_id) row.sitting_id = String(story.sitting_id);
  return row;
}

function compactReport(report) {
  if (!report) return null;
  return {
    sections: (report.sections || []).map((section) => ({
      stories: ((section && section.stories) || []).map(compactStory).filter(Boolean)
    }))
  };
}

function loadNightFile(root, entry, key) {
  const name = entry && entry[key] ? String(entry[key]) : "";
  if (!name || name.includes("..") || name.includes("/") || name.includes("\\")) return null;
  const file = path.join(root, "docket", name);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function collectShelf(root) {
  const tables = readJson(root, "data/tables.json");
  const dir = path.join(root, "data/thinkers");
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => name.endsWith(".json")).sort() : [];
  const byId = new Map();
  files.forEach((name) => {
    const file = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
    const compact = compactThinker(file);
    if (compact) byId.set(compact.id, compact);
  });
  const thinkers = [];
  const seen = new Set();
  (tables.thinkers || []).forEach((id) => {
    const key = String(id);
    if (!byId.has(key) || seen.has(key)) return;
    seen.add(key);
    thinkers.push(byId.get(key));
  });
  [...byId.keys()].sort().forEach((id) => {
    if (seen.has(id)) return;
    seen.add(id);
    thinkers.push(byId.get(id));
  });
  return { version: 1, thinkers };
}

function collectThinkerNights(root) {
  const indexNights = nightsFrom(root, "docket/index.json");
  const archiveNights = nightsFrom(root, "docket/archive.json");
  const nights = [];
  docket.openableNights(indexNights, archiveNights).forEach((entry) => {
    if (!entry || !entry.date || EXCLUDED_DATES.has(entry.date) || !entry.file) return;
    const night = loadNightFile(root, entry, "file");
    if (!night) return;
    nights.push({
      date: String(entry.date),
      label: entry.label || night.date_long || String(entry.date),
      night: {
        date_long: night.date_long ? String(night.date_long) : "",
        sittings: (night.sittings || []).map(compactSitting).filter(Boolean)
      }
    });
  });
  return { version: 1, nights };
}

function collectSearch(root) {
  const indexNights = nightsFrom(root, "docket/index.json");
  const archiveNights = nightsFrom(root, "docket/archive.json");
  const nights = [];
  docket.liveNights(indexNights, archiveNights).forEach((entry) => {
    if (!entry || !entry.date || EXCLUDED_DATES.has(entry.date)) return;
    const night = loadNightFile(root, entry, "file");
    const report = loadNightFile(root, entry, "report");
    nights.push({
      date: String(entry.date),
      label: entry.label || (night && night.date_long) || String(entry.date),
      night: night ? { sittings: (night.sittings || []).map(compactSearchSitting).filter(Boolean) } : null,
      report: compactReport(report)
    });
  });
  return { version: 1, nights };
}

function build(root) {
  const base = root || ROOT;
  return {
    shelf: collectShelf(base),
    thinkerNights: collectThinkerNights(base),
    search: collectSearch(base)
  };
}

function write(root) {
  const base = root || ROOT;
  const built = build(base);
  writeJson(base, SHELF_PATH, built.shelf);
  writeJson(base, NIGHTS_PATH, built.thinkerNights);
  writeJson(base, SEARCH_PATH, built.search);
  return built;
}

module.exports = {
  EXCLUDED_DATES,
  SHELF_PATH,
  NIGHTS_PATH,
  SEARCH_PATH,
  compactThinker,
  compactSitting,
  compactSearchSitting,
  collectShelf,
  collectThinkerNights,
  collectSearch,
  build,
  write
};

if (require.main === module) {
  const built = write();
  console.log(`wrote ${built.shelf.thinkers.length} shelf records to ${SHELF_PATH}`);
  console.log(`wrote ${built.thinkerNights.nights.length} nights to ${NIGHTS_PATH}`);
  console.log(`wrote ${built.search.nights.length} live nights to ${SEARCH_PATH}`);
}
