const assert = require("assert");
const fs = require("fs");
const path = require("path");
const docket = require("../docket.js");
const encounters = require("../encounters.js");
const ratings = require("../ratings.js");
const showprep = require("../showprep.js");

const root = path.join(__dirname, "..");
const night = JSON.parse(fs.readFileSync(path.join(root, "docket/2026-11-29.json"), "utf8"));
const report = JSON.parse(fs.readFileSync(path.join(root, "docket/2026-11-29-report.json"), "utf8"));
const catalog = encounters.normalizeCatalog(
  JSON.parse(fs.readFileSync(path.join(root, "data/encounters.json"), "utf8"))
);
const map = JSON.parse(fs.readFileSync(path.join(root, "data/encounter-map.json"), "utf8"));
const sitting = showprep.sittingFromNight(night, "p1");
assert.ok(sitting, "expected p1 on the Nov 29 night");
assert.strictEqual(showprep.sheetUrl("2026-11-29", "p1"), "showprep.html?night=2026-11-29&sitting=p1");
assert.strictEqual(showprep.sheetUrl("bad", "p1"), "");
assert.deepStrictEqual(showprep.sheetQuery({ search: "?night=2026-11-29&sitting=p1" }), {
  night: "2026-11-29",
  sitting: "p1"
});
assert.deepStrictEqual(showprep.sheetQuery({ search: "?night=11-29&sitting=p 1" }), {
  night: "",
  sitting: ""
});

assert.strictEqual(showprep.isExcludedDate("2026-10-27"), true);
assert.strictEqual(showprep.isExcludedDate("2026-10-28"), true);
assert.strictEqual(showprep.isExcludedDate("2026-11-18"), true);
assert.strictEqual(showprep.isExcludedDate("2026-11-29"), false);
assert.strictEqual(showprep.buildSheet({ date: "2026-10-27", sitting: sitting }).error, "not-on-docket");
assert.strictEqual(showprep.buildSheet({ night: { date: "2026-11-18", sittings: [sitting] }, sitting: sitting }).error, "not-on-docket");
assert.strictEqual(showprep.buildSheet({ night: night, sittingId: "nope" }).error, "missing-sitting");

const sheet = showprep.buildSheet({
  night: night,
  sitting: sitting,
  report: report,
  catalog: catalog,
  map: map,
  ratingsState: ratings.emptyState()
});
assert.strictEqual(sheet.error, "");
assert.strictEqual(sheet.date, "2026-11-29");
assert.strictEqual(sheet.sittingId, "p1");
assert.ok(sheet.question.indexOf("Who should hold the power") === 0);
assert.ok(sheet.hook, "hook should be drawn from the sitting");
const setup = sitting.setup.text;
const opening = sitting.moderator.opening.text;
assert.ok(setup.indexOf(sheet.hook.replace(/…$/, "")) === 0 || opening.indexOf(sheet.hook.replace(/…$/, "")) === 0, "hook must be taken from setup or opening");
assert.ok(sheet.hook.indexOf("Dec. 11") >= 0, "hook should not break on month abbreviations");
assert.ok(sheet.segments.question === sitting.question);
assert.ok(sheet.segments.chairs.length === sitting.chairs.length);
sheet.segments.chairs.forEach((row, i) => {
  assert.strictEqual(row.name, sitting.chairs[i].name);
  assert.ok(row.summary);
  assert.ok(!/[“”"]/.test(row.summary), row.name + " summary must not carry quote marks");
  assert.strictEqual(row.summary, docket.plainModern(sitting.chairs[i].modern_read));
});
assert.ok(sheet.segments.agreed);
assert.ok(sheet.segments.split);
assert.ok(sheet.quotes.length > 0);
assert.strictEqual(sheet.quotes.length, sitting.quotes.filter((quote) => quote.verified === true).length);
sheet.quotes.forEach((quote) => {
  const source = sitting.quotes.find((item) => item.id === quote.id);
  assert.ok(source, quote.id);
  assert.strictEqual(source.verified, true);
  assert.strictEqual(quote.text, source.text);
  assert.ok(quote.author || quote.speaker);
  assert.ok(quote.work);
});

const fake = JSON.parse(JSON.stringify(sitting));
fake.quotes = fake.quotes.concat([{
  id: "not-real",
  text: "This invented line must never appear as a quotation.",
  work: "Nowhere",
  author: "Nobody",
  verified: false,
  speaker: "Nobody"
}]);
const guarded = showprep.verifiedQuotes(fake);
assert.ok(!guarded.some((quote) => quote.id === "not-real" || /invented line/.test(quote.text)));
assert.ok(showprep.verifiedQuotes(sitting).every((quote) => quote.text));

assert.ok(sheet.news, "news context comes from the matching report story");
assert.ok(sheet.news.headline);
assert.ok(sheet.news.sources.length);
assert.ok(sheet.news.sources.every((source) => source.name && source.url.indexOf("http") === 0));
assert.ok(sheet.discussion.length >= 2 && sheet.discussion.length <= 3);
assert.strictEqual(sheet.discussion[0], sitting.question);

const themes = encounters.themesForSitting(sitting, night.date, map);
assert.ok(themes.length);
const wantedType = showprep.preferredPairType(night.date, sitting.id);
const expectedWork = encounters.worksFor(catalog, themes, wantedType, 1)[0]
  || encounters.worksFor(catalog, themes, "", 1)[0];
assert.ok(expectedWork);
assert.strictEqual(sheet.pairing.id, expectedWork.id);
assert.strictEqual(showprep.pickPairing(catalog, themes, night.date, sitting.id).id, expectedWork.id);
assert.ok(expectedWork.themes.some((id) => themes.indexOf(id) >= 0), "pairing must share a sitting theme");

assert.strictEqual(sheet.yourTake, null);

const emptyHtml = showprep.sheetHtml(sheet);
assert.ok(emptyHtml.indexOf("Hook") >= 0);
assert.ok(emptyHtml.indexOf("Segment outline") >= 0);
assert.ok(emptyHtml.indexOf("Key quotes") >= 0);
assert.ok(emptyHtml.indexOf("News context") >= 0);
assert.ok(emptyHtml.indexOf("Discussion questions") >= 0);
assert.ok(emptyHtml.indexOf("Pairing") >= 0);
assert.ok(emptyHtml.indexOf("Your take") < 0);
assert.ok(emptyHtml.indexOf("News figures are context only") >= 0);
sheet.quotes.forEach((quote) => {
  assert.ok(emptyHtml.indexOf("<q class=\"vq\">" + docket.escapeText(quote.text) + "</q>") >= 0, quote.id);
});
assert.ok(emptyHtml.indexOf("This invented line must never appear as a quotation.") < 0);
assert.ok(/Paraphrase, not a quotation/.test(emptyHtml));
assert.ok(!/<q class="vq">[^<]*modern/i.test(emptyHtml));
sitting.chairs.forEach((chair) => {
  const modern = docket.plainModern(chair.modern_read);
  const idx = emptyHtml.indexOf(docket.escapeText(modern));
  assert.ok(idx >= 0, chair.name);
  const window = emptyHtml.slice(Math.max(0, idx - 80), idx);
  assert.ok(/Paraphrase, not a quotation/.test(window), chair.name + " modern read should be labeled");
  assert.ok(emptyHtml.indexOf('"' + modern + '"') < 0);
});
assert.ok(emptyHtml.indexOf(docket.escapeText(expectedWork.title)) >= 0);

let state = ratings.emptyState();
const madison = ratings.responseId("2026-11-29", "p1", "James Madison");
const hamilton = ratings.responseId("2026-11-29", "p1", "Alexander Hamilton");
state = ratings.setStars(state, madison, 4);
state = ratings.setStance(state, madison, "concur");
state = ratings.setStars(state, hamilton, 2);
state = ratings.setStance(state, hamilton, "disagree");
const rated = showprep.buildSheet({
  night: night,
  sitting: sitting,
  report: report,
  catalog: catalog,
  map: map,
  ratingsState: state
});
assert.ok(rated.yourTake);
assert.strictEqual(rated.yourTake.rows.length, sitting.chairs.length);
const madisonRow = rated.yourTake.rows.find((row) => row.name === "James Madison");
const hamiltonRow = rated.yourTake.rows.find((row) => row.name === "Alexander Hamilton");
const augustineRow = rated.yourTake.rows.find((row) => row.name === "Augustine");
assert.deepStrictEqual(madisonRow, { name: "James Madison", stars: 4, stance: "concur", pushback: false });
assert.deepStrictEqual(hamiltonRow, { name: "Alexander Hamilton", stars: 2, stance: "disagree", pushback: true });
assert.deepStrictEqual(augustineRow, { name: "Augustine", stars: 0, stance: "", pushback: false });
const ratedHtml = showprep.sheetHtml(rated);
assert.ok(ratedHtml.indexOf("Your take") >= 0);
assert.ok(ratedHtml.indexOf("4 stars") >= 0);
assert.ok(ratedHtml.indexOf("I concur") >= 0);
assert.ok(ratedHtml.indexOf("I disagree") >= 0);
assert.ok(ratedHtml.indexOf("Good segment to push back on.") >= 0);
assert.ok(ratedHtml.indexOf("Alexander Hamilton") >= 0);

const otherNight = ratings.emptyState();
const elsewhere = ratings.responseId("2026-11-22", "p1", "James Madison");
const onlyElsewhere = ratings.setStance(ratings.setStars(otherNight, elsewhere, 5), elsewhere, "concur");
const hidden = showprep.buildSheet({
  night: night,
  sitting: sitting,
  report: report,
  catalog: catalog,
  map: map,
  ratingsState: onlyElsewhere
});
assert.strictEqual(hidden.yourTake, null);
assert.ok(showprep.sheetHtml(hidden).indexOf("Your take") < 0);

const page = fs.readFileSync(path.join(root, "docket-page.js"), "utf8");
assert.ok(page.indexOf("showPrepLink") >= 0);
assert.ok(page.indexOf("Show prep") >= 0);
assert.ok(fs.readFileSync(path.join(root, "docket.html"), "utf8").indexOf("showprep.js") >= 0);
assert.ok(fs.existsSync(path.join(root, "showprep.html")));
assert.ok(fs.existsSync(path.join(root, "showprep-page.js")));

const htmlPage = fs.readFileSync(path.join(root, "showprep.html"), "utf8");
assert.ok(htmlPage.indexOf('id="show-prep-print"') < 0);
assert.ok(fs.readFileSync(path.join(root, "showprep-page.js"), "utf8").indexOf("Print / Save as PDF") >= 0);
assert.ok(fs.readFileSync(path.join(root, "showprep-page.js"), "utf8").indexOf("window.print()") >= 0);

console.log("showprep tests passed");
