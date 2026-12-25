const assert = require("assert");
const fs = require("fs");
const path = require("path");
const score = require("../score.js");
const books = require("../books.js");
const rooms = require("../rooms.js");

const root = path.join(__dirname, "..");
const catalog = JSON.parse(fs.readFileSync(path.join(root, "data/tables.json"), "utf8"));
const thinkers = catalog.thinkers.map((id) => JSON.parse(fs.readFileSync(path.join(root, "data/thinkers", id + ".json"), "utf8")));
const byId = Object.fromEntries(thinkers.map((thinker) => [thinker.id, thinker]));
const rel = catalog.relevance;
const named = rooms.namedRooms(catalog.tables);

function load(id) {
  const pack = books.readThinker(root, id);
  if (pack) books.install(id, pack.index, pack.texts);
  return pack;
}

function judge(thinker, text, relevance) {
  const card = score.scoreThinker(thinker, text, relevance);
  const pack = books.library.indexes[thinker.id];
  const merged = pack ? books.mergeScore(card, books.rankedEntries(thinker.id, text, relevance, 8), relevance) : card;
  return rooms.keepOnPoint(merged, text, relevance);
}

assert.strictEqual(named.length, 10);
assert.deepStrictEqual(named.map((table) => table.id), [
  "letters",
  "traditionalist",
  "classical",
  "modern",
  "christian",
  "ancient",
  "victorian",
  "eastern",
  "enlightenment",
  "founding"
]);
assert.ok(rooms.openTable(catalog.tables).id === "mixed");
assert.ok(catalog.tables.find((table) => table.id === "mixed").open);

named.forEach((table) => {
  table.thinkers.forEach(load);
});

const compass = {
  id: "compass",
  title: "A shared moral compass",
  text: "The importance of a shared moral compass in a society"
};
const speech = {
  id: "speech",
  title: "Anonymous speech",
  text: "Should anonymous speech be outlawed? A legislature is weighing a bill that would require platforms to verify every user's legal identity and remove anonymous accounts, on the ground that unnamed speech has become a public danger."
};
const silentStory = {
  id: "silent",
  title: "zzzz",
  text: "xyzzy plugh frobnitz"
};

const christian = catalog.tables.find((table) => table.id === "christian");
const one = rooms.rankRoom({
  table: christian,
  thinkers,
  stories: [compass],
  relevance: rel,
  judge
});
assert.ok(!one.empty);
assert.ok(one.optimal, "Christian room should find a speaker on a moral compass");
assert.ok(one.optimal.speaks);
assert.ok(one.optimal.overall > 0);
assert.ok(one.ranked[0].id === one.optimal.id);
assert.ok(one.optimal.perStory.length === 1);
assert.ok(one.optimal.evidence.length > 0, "the optimal chair should show grounded shelf evidence");
one.optimal.evidence.forEach((row) => {
  assert.ok(row.work && row.claim, "evidence must come from a real card or passage");
  if (row.quoted) assert.ok(row.verbatim);
  else assert.strictEqual(row.kind, "Summary");
});
const lewisScore = score.scoreThinker(byId.augustine, rooms.storyText(compass), rel);
assert.ok(lewisScore.speaks);

const two = rooms.rankRoom({
  table: christian,
  thinkers,
  stories: [compass, speech],
  relevance: rel,
  judge
});
assert.strictEqual(two.optimal.perStory.length, 2);
assert.ok(two.optimal.overall >= one.optimal.overall || two.ranked.some((row) => row.speaksOn === 2));
two.ranked.forEach((row) => {
  const sum = row.perStory.reduce((n, story) => n + story.score, 0);
  assert.strictEqual(row.overall, sum);
  assert.strictEqual(row.perStory.length, 2);
});
assert.ok(two.speakers.length >= 1);
if (two.ranked.some((row) => row.speaksOn === 2)) {
  assert.strictEqual(two.optimal.speaksOn, 2, "the optimal chair should cover as many submitted pieces as the room can");
}

const silent = rooms.rankRoom({
  table: christian,
  thinkers,
  stories: [silentStory],
  relevance: rel,
  judge
});
assert.strictEqual(silent.noneSpeak, true);
assert.strictEqual(silent.optimal, null);
assert.ok(silent.sitOuts.length === christian.thinkers.length);
silent.ranked.forEach((row) => {
  assert.ok(row.sitOut);
  assert.ok(!row.speaks);
});
const marsCards = rooms.rankRoom({
  table: christian,
  thinkers,
  stories: [{ id: "mars", title: "Mars", text: "Should we colonize Mars?" }],
  relevance: rel,
  judge: (thinker, text, relevance) => score.scoreThinker(thinker, text, relevance)
});
assert.strictEqual(marsCards.noneSpeak, true);
catalog.tables.find((table) => table.id === "victorian").thinkers.forEach(load);
const offTopic = rooms.rankRoom({
  table: catalog.tables.find((table) => table.id === "victorian"),
  thinkers,
  stories: [{
    id: "tidal",
    title: "Tidal turbines",
    text: "Should the harbor authority license offshore tidal turbine arrays near the shipping lane?"
  }],
  relevance: rel,
  judge
});
assert.strictEqual(offTopic.noneSpeak, true, "an unrelated story should leave the Victorian room sitting out");
assert.ok(offTopic.sitOuts.length === 6);

const founding = rooms.rankRoom({
  table: catalog.tables.find((table) => table.id === "founding"),
  thinkers,
  stories: [compass],
  relevance: rel,
  judge
});
assert.ok(founding.ranked.length === 6);
assert.ok(founding.speakers.length + founding.sitOuts.length === 6);

const all = rooms.rankAllRooms({
  tables: catalog.tables,
  thinkers,
  stories: [compass, speech],
  relevance: rel,
  judge
});
assert.strictEqual(Object.keys(all).length, 10);
named.forEach((table) => {
  assert.ok(all[table.id]);
  assert.strictEqual(all[table.id].ranked.length, table.thinkers.length);
});

const overlapIds = ["aristotle", "aquinas", "burke", "locke", "smith", "mill", "tocqueville", "plato", "cicero", "augustine"];
overlapIds.forEach((id) => {
  const tables = byId[id].tables || [];
  assert.ok(tables.includes("letters"), id + " should sit on the present shelf");
  assert.ok(tables.length >= 2, id + " should overlap another tradition");
});

const lettersRank = {
  roomId: "letters",
  optimal: { id: "aristotle", name: "Aristotle", speaks: true },
  runnerUp: { id: "chesterton", name: "Chesterton", speaks: true },
  noneSpeak: false,
  ranked: [
    { id: "aristotle", name: "Aristotle", speaks: true, sitOut: false, overall: 40 },
    { id: "chesterton", name: "Chesterton", speaks: true, sitOut: false, overall: 30 },
    { id: "lewis", name: "Lewis", speaks: true, sitOut: false, overall: 20 }
  ]
};
const ancientRank = {
  roomId: "ancient",
  optimal: { id: "aristotle", name: "Aristotle", speaks: true },
  runnerUp: { id: "plato", name: "Plato", speaks: true },
  noneSpeak: false,
  ranked: [
    { id: "aristotle", name: "Aristotle", speaks: true, sitOut: false, overall: 38 },
    { id: "plato", name: "Plato", speaks: true, sitOut: false, overall: 28 },
    { id: "cicero", name: "Cicero", speaks: true, sitOut: false, overall: 18 }
  ]
};
const christianRank = {
  roomId: "christian",
  optimal: { id: "augustine", name: "Augustine", speaks: true },
  runnerUp: { id: "aquinas", name: "Aquinas", speaks: true },
  noneSpeak: false,
  ranked: [
    { id: "augustine", name: "Augustine", speaks: true, sitOut: false, overall: 36 },
    { id: "aquinas", name: "Aquinas", speaks: true, sitOut: false, overall: 26 }
  ]
};

const overlap = rooms.assembleSeating({
  tables: catalog.tables,
  thinkers,
  rankings: { letters: lettersRank, ancient: ancientRank, christian: christianRank },
  picks: {
    letters: { action: "accept", thinkerId: "aristotle" },
    ancient: { action: "accept", thinkerId: "aristotle" },
    christian: { action: "accept", thinkerId: "augustine" }
  }
});
assert.strictEqual(overlap.ok, true);
assert.strictEqual(new Set(overlap.ids).size, overlap.ids.length, "duplicate chairs must not be seated twice");
assert.ok(overlap.ids.includes("aristotle"));
assert.ok(overlap.ids.includes("augustine"));
assert.ok(overlap.ids.includes("plato"), "the overlapping room should seat its runner-up");
assert.ok(!overlap.ids.includes("chesterton") || overlap.ids.filter((id) => id === "aristotle").length === 1);
assert.ok(overlap.conflicts.length >= 1);
assert.ok(overlap.replacements.some((row) => row.thinkerId === "plato" && row.replaced === "aristotle"));

const override = rooms.assembleSeating({
  tables: catalog.tables,
  thinkers,
  rankings: { letters: lettersRank, ancient: ancientRank },
  picks: {
    letters: { action: "override", thinkerId: "lewis" },
    ancient: { action: "override", thinkerId: "cicero" }
  }
});
assert.strictEqual(override.ok, true);
assert.deepStrictEqual(override.ids.slice().sort(), ["cicero", "lewis"]);

const skipped = rooms.assembleSeating({
  tables: catalog.tables,
  thinkers,
  rankings: { letters: lettersRank, ancient: ancientRank, christian: christianRank },
  picks: {
    letters: { action: "skip" },
    ancient: { action: "accept", thinkerId: "aristotle" },
    christian: { action: "skip" }
  }
});
assert.strictEqual(skipped.ok, false);
assert.ok(skipped.ids.length < 2);

const twoRooms = rooms.assembleSeating({
  tables: catalog.tables,
  thinkers,
  rankings: { ancient: ancientRank, christian: christianRank },
  picks: {
    ancient: { action: "accept", thinkerId: "aristotle" },
    christian: { action: "accept", thinkerId: "augustine" }
  }
});
assert.strictEqual(twoRooms.ok, true);
assert.strictEqual(twoRooms.ids.length, 2);
assert.strictEqual(twoRooms.tableId, "mixed");

const manyIds = ["letters", "traditionalist", "classical", "modern", "christian", "ancient", "victorian", "eastern", "enlightenment", "founding"];
const fakeRankings = {};
const fakePicks = {};
const unique = {
  letters: "lewis",
  traditionalist: "kirk",
  classical: "hayek",
  modern: "rawls",
  christian: "pascal",
  ancient: "marcus",
  victorian: "arnold",
  eastern: "confucius",
  enlightenment: "kant",
  founding: "madison"
};
manyIds.forEach((id) => {
  fakeRankings[id] = {
    optimal: { id: unique[id], speaks: true },
    ranked: [{ id: unique[id], speaks: true, sitOut: false, overall: 10 }]
  };
  fakePicks[id] = { action: "accept", thinkerId: unique[id] };
});
const ten = rooms.assembleSeating({
  tables: catalog.tables,
  thinkers,
  rankings: fakeRankings,
  picks: fakePicks
});
assert.strictEqual(ten.ok, true);
assert.strictEqual(ten.ids.length, 10);
assert.ok(ten.ids.length >= 2 && ten.ids.length <= 12);

const tooManyTables = catalog.tables.concat([
  { id: "extra-a", name: "Extra A", thinkers: ["chesterton"], limits: { min: 2, hardMax: 12 } },
  { id: "extra-b", name: "Extra B", thinkers: ["smith"], limits: { min: 2, hardMax: 12 } },
  { id: "extra-c", name: "Extra C", thinkers: ["mill"], limits: { min: 2, hardMax: 12 } }
]);
const thirteenRankings = Object.assign({}, fakeRankings, {
  "extra-a": { optimal: { id: "chesterton", speaks: true }, ranked: [{ id: "chesterton", speaks: true }] },
  "extra-b": { optimal: { id: "smith", speaks: true }, ranked: [{ id: "smith", speaks: true }] },
  "extra-c": { optimal: { id: "mill", speaks: true }, ranked: [{ id: "mill", speaks: true }] }
});
const thirteenPicks = Object.assign({}, fakePicks, {
  "extra-a": { action: "accept", thinkerId: "chesterton" },
  "extra-b": { action: "accept", thinkerId: "smith" },
  "extra-c": { action: "accept", thinkerId: "mill" }
});
const thirteen = rooms.assembleSeating({
  tables: tooManyTables,
  thinkers,
  rankings: thirteenRankings,
  picks: thirteenPicks
});
assert.strictEqual(thirteen.ok, false);
assert.ok(thirteen.ids.length > 12);

const prompt = rooms.promptFromStories([compass, speech]);
assert.ok(prompt.topic.length >= 8);
assert.ok(prompt.topic.length <= 180);
assert.ok(prompt.brief.indexOf("anonymous") >= 0 || prompt.brief.indexOf("Anonymous") >= 0);

const plan = rooms.seatingPlan({
  tables: catalog.tables,
  thinkers,
  rankings: { ancient: ancientRank, christian: christianRank },
  picks: {
    ancient: { action: "accept", thinkerId: "aristotle" },
    christian: { action: "accept", thinkerId: "augustine" }
  },
  stories: [compass, speech]
});
assert.strictEqual(plan.ok, true);
assert.strictEqual(plan.tableId, "mixed");
assert.ok(plan.topic);
assert.ok(plan.ids.length >= 2 && plan.ids.length <= 12);

const store = {
  data: {},
  getItem(key) { return Object.prototype.hasOwnProperty.call(this.data, key) ? this.data[key] : null; },
  setItem(key, value) { this.data[key] = String(value); },
  removeItem(key) { delete this.data[key]; }
};
assert.ok(rooms.saveState(store, { stories: [compass], picks: { christian: { action: "accept", thinkerId: "augustine" } }, keepRoom: {} }));
assert.strictEqual(rooms.loadState(store).stories[0].id, "compass");
assert.ok(rooms.writeBring(store, plan));
assert.deepStrictEqual(rooms.readBring(store).ids, plan.ids);
assert.ok(rooms.clearBring(store));
assert.strictEqual(rooms.readBring(store), null);

const html = fs.readFileSync(path.join(root, "rooms.html"), "utf8");
const page = fs.readFileSync(path.join(root, "rooms-page.js"), "utf8");
const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
assert.ok(html.includes("Tradition rooms"));
assert.ok(html.includes("Bring to the table"));
assert.ok(html.includes('src="rooms.js"'));
assert.ok(html.includes('src="books.js"'));
assert.ok(page.includes("Score every room") || html.includes("Score every room"));
assert.ok(index.includes('href="rooms.html"'));
assert.ok(!html.includes(["Greens", "boro"].join("")));
assert.ok(!page.includes(["Greens", "boro"].join("")));

console.log("rooms tests passed");
