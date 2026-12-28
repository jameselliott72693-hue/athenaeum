const assert = require("assert");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const docket = require("../docket.js");

const index = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/index.json"), "utf8"));
const archive = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/archive.json"), "utf8"));
assert.ok(Array.isArray(index.nights) && index.nights.length);
assert.ok(Array.isArray(archive.nights) && archive.nights.length);
const dates = index.nights.map((night) => night.date);
assert.deepStrictEqual(dates, dates.slice().sort().reverse());
const archiveDates = archive.nights.map((night) => night.date);
assert.deepStrictEqual(archiveDates, [
  "2026-11-13",
  "2026-11-12",
  "2026-11-11",
  "2026-11-10",
  "2026-11-09",
  "2026-11-08",
  "2026-11-07",
  "2026-11-06",
  "2026-11-05",
  "2026-11-04",
  "2026-11-03",
  "2026-11-02",
  "2026-11-01",
  "2026-10-31",
  "2026-10-30",
  "2026-10-29",
  "2026-10-26",
  "2026-10-25",
  "2026-10-24",
  "2026-10-23",
  "2026-10-22"
]);
assert.deepStrictEqual(archiveDates, archiveDates.slice().sort().reverse());
function assertPlain(value, label) {
  if (value == null) return;
  assert.strictEqual(typeof value, "string", label);
  assert.ok(!/<[a-z!/]/i.test(value), label);
}

function checkNightList(nights) {
nights.forEach((night, i) => {
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(night.date));
  if (i) assert.ok(night.date < nights[i - 1].date);
  assert.ok(night.file || night.report, night.date);
  let sittingIds = null;
  if (night.file) {
  const file = path.join(__dirname, "../docket", night.file);
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.strictEqual(data.date, night.date);
  assert.strictEqual(data.schema_version, "1.0");
  assert.strictEqual(data.integrity.reconstructions, true);
  sittingIds = new Set(data.sittings.map((sitting) => sitting.id));
  data.sittings.forEach((sitting) => {
    const verified = new Set(sitting.quotes.filter((quote) => quote.verified === true).map((quote) => quote.text));
    const paragraphs = [sitting.setup, sitting.moderator.opening, sitting.moderator.closing]
      .concat(sitting.chairs.flatMap((chair) => chair.turn));
    paragraphs.forEach((paragraph) => {
      const safe = docket.sanitizeParagraph(paragraph.html, sitting.quotes);
      assert.ok(!/<script/i.test(safe), sitting.id);
      const found = [...safe.matchAll(/<q class="vq">([\s\S]*?)<\/q>/g)].map((match) => docket.decodeEntities(match[1]));
      found.forEach((text) => assert.ok(verified.has(text), `${sitting.id} marked a quote that is not verified`));
    });
    sitting.chairs.forEach((chair) => {
      if (chair.portrait == null) assert.strictEqual(docket.portraitPath(chair.portrait), "", sitting.id);
      else {
        const mapped = docket.portraitPath(chair.portrait);
        assert.ok(mapped.indexOf("images/") === 0, chair.portrait);
        assert.ok(!mapped.includes("assets/"), chair.portrait);
        assert.ok(fs.existsSync(path.join(__dirname, "..", mapped)), mapped);
      }
      const quotes = chair.paraphrase_only ? [] : chair.quotes;
      chair.turn.forEach((paragraph) => {
        const safe = docket.sanitizeParagraph(paragraph.html, quotes);
        if (chair.paraphrase_only) assert.ok(!/<q /.test(safe), chair.name);
      });
      const modern = docket.plainModern(chair.modern_read);
      assert.ok(modern.length > 0, chair.name);
      assert.ok(!/[“”"]/.test(modern), chair.name);
    });
  });
  }
  if (night.report) {
    const report = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket", night.report), "utf8"));
    assert.strictEqual(report.date, night.date);
    assert.strictEqual(report.schema_version, "1.0");
    assert.ok(report.title && report.date_long);
    assert.ok(Array.isArray(report.sections) && report.sections.length);
    const linked = new Set();
    report.sections.forEach((section) => {
      assert.ok(section.name);
      assertPlain(section.name, section.name);
      section.stories.forEach((story) => {
        assert.ok(/^[a-z]+-\d+$/.test(story.id), story.id);
        ["headline", "summary", "side_a", "side_b", "question_underneath"].forEach((key) => {
          assert.ok(story[key], story.id + " " + key);
          assertPlain(story[key], story.id + " " + key);
        });
        assertPlain(story.thinkers_note, story.id);
        assertPlain(story.side_a_label, story.id);
        assertPlain(story.side_b_label, story.id);
        if (story.sitting_id != null) linked.add(story.sitting_id);
        if (sittingIds) {
          if (story.sitting_id != null) assert.ok(sittingIds.has(story.sitting_id), story.sitting_id);
        } else {
          assert.strictEqual(story.sitting_id, null, story.id);
        }
        (story.sources || []).forEach((source) => {
          assert.ok(source.name);
          assert.strictEqual(docket.httpUrl(source.url), source.url, source.url);
          if (source.archived != null) assert.strictEqual(docket.httpUrl(source.archived), source.archived, source.archived);
        });
        (report.note_links || []).forEach((link) => assert.strictEqual(docket.httpUrl(link.url), link.url));
      });
    });
    if (sittingIds) sittingIds.forEach((id) => assert.ok(linked.has(id), id));
    const html = docket.reportHtml(report, sittingIds ? [...sittingIds] : []);
    assert.ok(html.includes('id="news-report"'), night.date);
    assert.ok(!/<script/i.test(html), night.date);
    if (sittingIds) {
      assert.ok(html.includes('class="tap-target" href="#sitting-p1"'));
    }
    else assert.ok(!html.includes("The sitting"));
  }
});
}
checkNightList(index.nights);
checkNightList(archive.nights);

const poisoned = docket.sanitizeParagraph(
  'Before <q class="vq">Not a real quote</q> <script>alert(1)</script> <span class="cite">(nowhere)</span>',
  [{ text: "A real sentence.", verified: true }]
);
assert.ok(!/<q /.test(poisoned));
assert.ok(!/<script/i.test(poisoned));
assert.ok(poisoned.includes("Not a real quote"));
assert.ok(poisoned.includes('<span class="cite">(nowhere)</span>'));

const kept = docket.sanitizeParagraph(
  '<q class="vq">A real sentence.</q>',
  [{ text: "A real sentence.", verified: true }]
);
assert.ok(kept.includes('<q class="vq">A real sentence.</q>'));

assert.strictEqual(index.nights[0].date, "2026-12-27");
assert.strictEqual(index.nights[0].file, "2026-12-27.json");
assert.strictEqual(index.nights[0].report, "2026-12-27-report.json");
assert.strictEqual(index.nights[1].date, "2026-12-20");
assert.strictEqual(index.nights[1].file, "2026-12-20.json");
assert.strictEqual(index.nights[1].report, "2026-12-20-report.json");
assert.strictEqual(index.nights[2].date, "2026-12-13");
assert.strictEqual(index.nights[2].file, "2026-12-13.json");
assert.strictEqual(index.nights[2].report, "2026-12-13-report.json");
assert.strictEqual(index.nights[3].date, "2026-12-06");
assert.strictEqual(index.nights[3].file, "2026-12-06.json");
assert.strictEqual(index.nights[3].report, "2026-12-06-report.json");
assert.strictEqual(index.nights[4].date, "2026-11-29");
assert.strictEqual(index.nights[4].file, "2026-11-29.json");
assert.strictEqual(index.nights[4].report, "2026-11-29-report.json");
assert.strictEqual(index.nights[5].date, "2026-11-22");
assert.strictEqual(index.nights[5].file, "2026-11-22.json");
assert.strictEqual(index.nights[5].report, "2026-11-22-report.json");
assert.strictEqual(index.nights[6].date, "2026-11-17");
assert.strictEqual(index.nights[6].file, "2026-11-17.json");
assert.strictEqual(index.nights[6].report, "2026-11-17-report.json");
assert.strictEqual(index.nights[7].date, "2026-11-16");
assert.strictEqual(index.nights[7].file, "2026-11-16.json");
assert.strictEqual(index.nights[7].report, "2026-11-16-report.json");
assert.strictEqual(index.nights[8].date, "2026-11-15");
assert.strictEqual(index.nights[8].file, "2026-11-15.json");
assert.strictEqual(index.nights[8].report, "2026-11-15-report.json");
assert.strictEqual(index.nights[9].date, "2026-11-14");
assert.strictEqual(index.nights[9].file, "2026-11-14.json");
assert.strictEqual(index.nights[9].report, "2026-11-14-report.json");
assert.strictEqual(index.nights.length, 10);
assert.ok(!dates.includes("2026-11-13"));
assert.ok(!dates.includes("2026-11-12"));
assert.ok(!dates.includes("2026-11-11"));
assert.ok(!dates.includes("2026-11-10"));
assert.ok(!dates.includes("2026-11-09"));
assert.ok(!dates.includes("2026-11-08"));
assert.ok(!dates.includes("2026-11-07"));
assert.ok(!dates.includes("2026-11-06"));
assert.ok(!dates.includes("2026-11-05"));
assert.ok(!dates.includes("2026-11-04"));
assert.ok(!dates.includes("2026-11-03"));
assert.ok(!dates.includes("2026-11-02"));
assert.ok(!dates.includes("2026-11-01"));
assert.ok(!dates.includes("2026-10-31"));
assert.ok(!dates.includes("2026-10-30"));
assert.ok(!dates.includes("2026-10-29"));
assert.ok(!dates.includes("2026-10-26"));
assert.ok(!dates.includes("2026-10-25"));
assert.ok(!dates.includes("2026-10-24"));
assert.ok(!dates.includes("2026-10-23"));
assert.ok(!dates.includes("2026-10-22"));
assert.ok(!dates.includes("2026-10-27"));
assert.ok(!dates.includes("2026-10-28"));
assert.deepStrictEqual(
  archive.nights.map((night) => [night.date, night.label, night.file, night.report]),
  [
    ["2026-11-13", "Friday, November 13, 2026", "2026-11-13.json", "2026-11-13-report.json"],
    ["2026-11-12", "Thursday, November 12, 2026", "2026-11-12.json", "2026-11-12-report.json"],
    ["2026-11-11", "Wednesday, November 11, 2026", "2026-11-11.json", "2026-11-11-report.json"],
    ["2026-11-10", "Tuesday, November 10, 2026", "2026-11-10.json", "2026-11-10-report.json"],
    ["2026-11-09", "Monday, November 9, 2026", "2026-11-09.json", "2026-11-09-report.json"],
    ["2026-11-08", "Sunday, November 8, 2026", "2026-11-08.json", "2026-11-08-report.json"],
    ["2026-11-07", "Saturday, November 7, 2026", "2026-11-07.json", "2026-11-07-report.json"],
    ["2026-11-06", "Friday, November 6, 2026", "2026-11-06.json", "2026-11-06-report.json"],
    ["2026-11-05", "Thursday, November 5, 2026", "2026-11-05.json", "2026-11-05-report.json"],
    ["2026-11-04", "Wednesday, November 4, 2026", "2026-11-04.json", "2026-11-04-report.json"],
    ["2026-11-03", "Tuesday, November 3, 2026", "2026-11-03.json", "2026-11-03-report.json"],
    ["2026-11-02", "Monday, November 2, 2026", "2026-11-02.json", "2026-11-02-report.json"],
    ["2026-11-01", "Sunday, November 1, 2026", "2026-11-01.json", "2026-11-01-report.json"],
    ["2026-10-31", "Saturday, October 31, 2026", "2026-10-31.json", "2026-10-31-report.json"],
    ["2026-10-30", "Friday, October 30, 2026", "2026-10-30.json", "2026-10-30-report.json"],
    ["2026-10-29", "Thursday, October 29, 2026", "2026-10-29.json", "2026-10-29-report.json"],
    ["2026-10-26", "Monday, October 26, 2026", "2026-10-26.json", "2026-10-26-report.json"],
    ["2026-10-25", "Sunday, October 25, 2026", "2026-10-25.json", "2026-10-25-report.json"],
    ["2026-10-24", "Saturday, October 24, 2026", "2026-10-24.json", "2026-10-24-report.json"],
    ["2026-10-23", "Friday, October 23, 2026", "2026-10-23.json", "2026-10-23-report.json"],
    ["2026-10-22", "Thursday, October 22, 2026", "2026-10-22.json", "2026-10-22-report.json"]
  ]
);
archive.nights.forEach((night) => {
  assert.ok(fs.existsSync(path.join(__dirname, "../docket", night.file)), night.file);
  assert.ok(fs.existsSync(path.join(__dirname, "../docket", night.report)), night.report);
});
const decemberTwentySeventh = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-12-27.json"), "utf8"));
assert.strictEqual(decemberTwentySeventh.date, "2026-12-27");
assert.strictEqual(decemberTwentySeventh.date_long, "Week of Dec 21 to Dec 27");
assert.strictEqual(decemberTwentySeventh.sittings.length, 9);
assert.strictEqual(decemberTwentySeventh.integrity.quotes_verified, 68);
const decemberTwentySeventhSections = decemberTwentySeventh.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(decemberTwentySeventhSections, { Political: 3, Cultural: 3, Religious: 3 });
const decemberTwentieth = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-12-20.json"), "utf8"));
assert.strictEqual(decemberTwentieth.date, "2026-12-20");
assert.strictEqual(decemberTwentieth.date_long, "Week of Dec 14 to Dec 20");
assert.strictEqual(decemberTwentieth.sittings.length, 10);
assert.strictEqual(decemberTwentieth.integrity.quotes_verified, 86);
const decemberTwentiethSections = decemberTwentieth.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(decemberTwentiethSections, { Political: 4, Cultural: 3, Religious: 3 });
const decemberThirteenth = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-12-13.json"), "utf8"));
assert.strictEqual(decemberThirteenth.date, "2026-12-13");
assert.strictEqual(decemberThirteenth.date_long, "Week of Dec 7 to Dec 13");
assert.strictEqual(decemberThirteenth.sittings.length, 10);
assert.strictEqual(decemberThirteenth.integrity.quotes_verified, 106);
const decemberThirteenthSections = decemberThirteenth.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(decemberThirteenthSections, { Political: 4, Cultural: 3, Religious: 3 });
const decemberSixth = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-12-06.json"), "utf8"));
assert.strictEqual(decemberSixth.date, "2026-12-06");
assert.strictEqual(decemberSixth.date_long, "Week of Nov 30 to Dec 6");
assert.strictEqual(decemberSixth.sittings.length, 10);
assert.strictEqual(decemberSixth.integrity.quotes_verified, 114);
const decemberSixthSections = decemberSixth.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(decemberSixthSections, { Political: 4, Cultural: 3, Religious: 3 });
const novemberTwentyNinth = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-11-29.json"), "utf8"));
assert.strictEqual(novemberTwentyNinth.date, "2026-11-29");
assert.strictEqual(novemberTwentyNinth.date_long, "Week of Nov 23 to Nov 29");
assert.strictEqual(novemberTwentyNinth.sittings.length, 10);
assert.strictEqual(novemberTwentyNinth.integrity.quotes_verified, 89);
const novemberTwentyNinthSections = novemberTwentyNinth.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(novemberTwentyNinthSections, { Political: 3, Cultural: 3, Religious: 4 });
const novemberTwentySecond = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-11-22.json"), "utf8"));
assert.strictEqual(novemberTwentySecond.date, "2026-11-22");
assert.strictEqual(novemberTwentySecond.date_long, "Week of Nov 16 to Nov 22");
assert.strictEqual(novemberTwentySecond.sittings.length, 9);
assert.strictEqual(novemberTwentySecond.integrity.quotes_verified, 89);
const novemberTwentySecondSections = novemberTwentySecond.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(novemberTwentySecondSections, { Political: 3, Cultural: 3, Religious: 3 });
const novemberSeventeenth = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-11-17.json"), "utf8"));
assert.strictEqual(novemberSeventeenth.date, "2026-11-17");
assert.strictEqual(novemberSeventeenth.sittings.length, 12);
assert.strictEqual(novemberSeventeenth.integrity.quotes_verified, 97);
const novemberSeventeenthSections = novemberSeventeenth.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(novemberSeventeenthSections, { Political: 4, Cultural: 4, Religious: 4 });
const novemberSixteenth = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-11-16.json"), "utf8"));
assert.strictEqual(novemberSixteenth.date, "2026-11-16");
assert.strictEqual(novemberSixteenth.sittings.length, 10);
assert.strictEqual(novemberSixteenth.integrity.quotes_verified, 73);
const novemberSixteenthSections = novemberSixteenth.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(novemberSixteenthSections, { Political: 4, Cultural: 3, Religious: 3 });
const novemberFifteenth = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-11-15.json"), "utf8"));
assert.strictEqual(novemberFifteenth.date, "2026-11-15");
assert.strictEqual(novemberFifteenth.sittings.length, 10);
assert.strictEqual(novemberFifteenth.integrity.quotes_verified, 82);
const novemberFifteenthSections = novemberFifteenth.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(novemberFifteenthSections, { Political: 4, Cultural: 3, Religious: 3 });
const novemberFourteenth = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-11-14.json"), "utf8"));
assert.strictEqual(novemberFourteenth.date, "2026-11-14");
assert.strictEqual(novemberFourteenth.sittings.length, 11);
assert.strictEqual(novemberFourteenth.integrity.quotes_verified, 87);
const novemberFourteenthSections = novemberFourteenth.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(novemberFourteenthSections, { Political: 4, Cultural: 4, Religious: 3 });
const novemberThirteenth = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-11-13.json"), "utf8"));
assert.strictEqual(novemberThirteenth.date, "2026-11-13");
assert.strictEqual(novemberThirteenth.sittings.length, 9);
assert.strictEqual(novemberThirteenth.integrity.quotes_verified, 68);
const novemberThirteenthSections = novemberThirteenth.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(novemberThirteenthSections, { Political: 3, Cultural: 3, Religious: 3 });
const novemberTwelfth = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-11-12.json"), "utf8"));
assert.strictEqual(novemberTwelfth.date, "2026-11-12");
assert.strictEqual(novemberTwelfth.sittings.length, 9);
assert.strictEqual(novemberTwelfth.integrity.quotes_verified, 80);
const novemberTwelfthSections = novemberTwelfth.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(novemberTwelfthSections, { Political: 3, Cultural: 3, Religious: 3 });
const novemberEleventh = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-11-11.json"), "utf8"));
assert.strictEqual(novemberEleventh.date, "2026-11-11");
assert.strictEqual(novemberEleventh.sittings.length, 12);
assert.strictEqual(novemberEleventh.integrity.quotes_verified, 90);
const novemberEleventhSections = novemberEleventh.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(novemberEleventhSections, { Political: 4, Cultural: 4, Religious: 4 });
const novemberTenth = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-11-10.json"), "utf8"));
assert.strictEqual(novemberTenth.date, "2026-11-10");
assert.strictEqual(novemberTenth.sittings.length, 11);
assert.strictEqual(novemberTenth.integrity.quotes_verified, 88);
const novemberTenthSections = novemberTenth.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(novemberTenthSections, { Political: 4, Cultural: 3, Religious: 4 });
const novemberNinth = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-11-09.json"), "utf8"));
assert.strictEqual(novemberNinth.date, "2026-11-09");
assert.strictEqual(novemberNinth.sittings.length, 9);
assert.strictEqual(novemberNinth.integrity.quotes_verified, 89);
const novemberNinthSections = novemberNinth.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(novemberNinthSections, { Political: 3, Cultural: 3, Religious: 3 });
const novemberEighth = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-11-08.json"), "utf8"));
assert.strictEqual(novemberEighth.date, "2026-11-08");
assert.strictEqual(novemberEighth.sittings.length, 9);
assert.strictEqual(novemberEighth.integrity.quotes_verified, 84);
const novemberEighthSections = novemberEighth.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(novemberEighthSections, { Political: 3, Cultural: 3, Religious: 3 });
const novemberSeventh = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-11-07.json"), "utf8"));
assert.strictEqual(novemberSeventh.date, "2026-11-07");
assert.strictEqual(novemberSeventh.sittings.length, 10);
assert.strictEqual(novemberSeventh.integrity.quotes_verified, 68);
const novemberSeventhSections = novemberSeventh.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(novemberSeventhSections, { Political: 4, Cultural: 3, Religious: 3 });
const novemberSixth = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-11-06.json"), "utf8"));
assert.strictEqual(novemberSixth.date, "2026-11-06");
assert.strictEqual(novemberSixth.sittings.length, 9);
assert.strictEqual(novemberSixth.integrity.quotes_verified, 50);
const novemberSixthSections = novemberSixth.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(novemberSixthSections, { Political: 3, Cultural: 3, Religious: 3 });
const novemberFifth = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-11-05.json"), "utf8"));
assert.strictEqual(novemberFifth.date, "2026-11-05");
assert.strictEqual(novemberFifth.sittings.length, 10);
assert.strictEqual(novemberFifth.integrity.quotes_verified, 48);
const novemberFifthSections = novemberFifth.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(novemberFifthSections, { Political: 4, Cultural: 3, Religious: 3 });
const novemberFourth = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-11-04.json"), "utf8"));
assert.strictEqual(novemberFourth.sittings.length, 10);
assert.strictEqual(novemberFourth.integrity.quotes_verified, 58);
const novemberFourthSections = novemberFourth.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(novemberFourthSections, { Political: 3, Cultural: 3, Religious: 4 });
const novemberThird = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-11-03.json"), "utf8"));
assert.strictEqual(novemberThird.sittings.length, 9);
assert.strictEqual(novemberThird.integrity.quotes_verified, 94);
const novemberThirdSections = novemberThird.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(novemberThirdSections, { Political: 3, Cultural: 3, Religious: 3 });
const novemberSecond = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-11-02.json"), "utf8"));
assert.strictEqual(novemberSecond.sittings.length, 11);
assert.strictEqual(novemberSecond.integrity.quotes_verified, 117);
const novemberSecondSections = novemberSecond.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(novemberSecondSections, { Political: 3, Cultural: 4, Religious: 4 });
const november = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-11-01.json"), "utf8"));
assert.strictEqual(november.sittings.length, 10);
assert.strictEqual(november.integrity.quotes_verified, 99);
const novemberSections = november.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(novemberSections, { Political: 3, Cultural: 3, Religious: 4 });
const saturday = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-10-31.json"), "utf8"));
assert.strictEqual(saturday.sittings.length, 10);
assert.strictEqual(saturday.integrity.quotes_verified, 92);
const saturdaySections = saturday.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(saturdaySections, { Political: 4, Cultural: 3, Religious: 3 });
const friday = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-10-30.json"), "utf8"));
assert.strictEqual(friday.sittings.length, 11);
assert.strictEqual(friday.integrity.quotes_verified, 114);
const fridaySections = friday.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(fridaySections, { Political: 4, Cultural: 3, Religious: 4 });
const thursday = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-10-29.json"), "utf8"));
assert.strictEqual(thursday.sittings.length, 12);
assert.strictEqual(thursday.integrity.quotes_verified, 94);
const thursdaySections = thursday.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(thursdaySections, { Political: 3, Cultural: 4, Religious: 5 });
const monday = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-10-26.json"), "utf8"));
assert.strictEqual(monday.sittings.length, 10);
assert.strictEqual(monday.integrity.quotes_verified, 77);
const mondaySections = monday.sittings.reduce((counts, sitting) => {
  counts[sitting.section] = (counts[sitting.section] || 0) + 1;
  return counts;
}, {});
assert.deepStrictEqual(mondaySections, { Political: 3, Cultural: 3, Religious: 4 });
const sunday = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-10-25.json"), "utf8"));
assert.strictEqual(sunday.sittings.length, 11);
assert.ok(!sunday.sittings.some((sitting) => sitting.id === "r4"));
const openable = docket.openableNights(index.nights, archive.nights);
assert.strictEqual(docket.nightFromLocation({ search: "", hash: "" }, index.nights), "2026-12-27");
assert.strictEqual(docket.nightFromLocation({ search: "", hash: "" }, openable), "2026-12-27");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-10-22", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-10-23", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "", hash: "#night=2026-10-22" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-10-22", hash: "" }, openable), "2026-10-22");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-10-23", hash: "" }, openable), "2026-10-23");
assert.strictEqual(docket.nightFromLocation({ search: "", hash: "#night=2026-10-22" }, openable), "2026-10-22");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-10-24", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-10-25", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-10-26", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-10-29", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-10-30", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-10-31", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-10-24", hash: "" }, openable), "2026-10-24");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-10-25", hash: "" }, openable), "2026-10-25");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-10-26", hash: "" }, openable), "2026-10-26");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-10-29", hash: "" }, openable), "2026-10-29");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-10-30", hash: "" }, openable), "2026-10-30");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-10-31", hash: "" }, openable), "2026-10-31");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-01", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-02", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-03", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-04", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-05", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-06", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-01", hash: "" }, openable), "2026-11-01");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-02", hash: "" }, openable), "2026-11-02");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-03", hash: "" }, openable), "2026-11-03");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-04", hash: "" }, openable), "2026-11-04");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-05", hash: "" }, openable), "2026-11-05");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-06", hash: "" }, openable), "2026-11-06");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-07", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-08", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-09", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-10", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-11", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-12", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-13", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-07", hash: "" }, openable), "2026-11-07");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-08", hash: "" }, openable), "2026-11-08");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-09", hash: "" }, openable), "2026-11-09");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-10", hash: "" }, openable), "2026-11-10");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-11", hash: "" }, openable), "2026-11-11");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-12", hash: "" }, openable), "2026-11-12");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-13", hash: "" }, openable), "2026-11-13");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-14", hash: "" }, index.nights), "2026-11-14");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-15", hash: "" }, index.nights), "2026-11-15");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-16", hash: "" }, index.nights), "2026-11-16");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-17", hash: "" }, index.nights), "2026-11-17");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-22", hash: "" }, index.nights), "2026-11-22");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-11-29", hash: "" }, index.nights), "2026-11-29");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-12-06", hash: "" }, index.nights), "2026-12-06");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-12-13", hash: "" }, index.nights), "2026-12-13");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-12-20", hash: "" }, index.nights), "2026-12-20");
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-12-27", hash: "" }, index.nights), "2026-12-27");
assert.strictEqual(docket.nightFromLocation({ search: "?night=1999-01-01", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightFromLocation({ search: "?night=garbage", hash: "" }, index.nights), "");
assert.strictEqual(docket.nightQuery({ search: "?night=1999-01-01", hash: "" }), "1999-01-01");
assert.strictEqual(docket.nightQuery({ search: "?night=garbage", hash: "#night=2026-10-22" }), "garbage");
assert.strictEqual(docket.nightQuery({ search: "", hash: "#night=2026-10-22" }), "2026-10-22");
assert.strictEqual(docket.nightQuery({ search: "", hash: "#sitting-p1" }), "");
assert.strictEqual(docket.nightQuery({ search: "", hash: "" }), "");
assert.strictEqual(docket.portraitPath("assets/madison.svg"), "images/madison.svg");
assert.strictEqual(docket.portraitPath("images/locke.svg"), "images/locke.svg");
assert.strictEqual(docket.portraitPath("assets/../madison.svg"), "");
assert.strictEqual(docket.portraitPath("https://example.com/a.svg"), "");
assert.strictEqual(docket.portraitPath(null), "");
assert.strictEqual(docket.portraitPath(""), "");
assert.strictEqual(docket.nightUrl("2026-10-22"), "docket.html?night=2026-10-22");
assert.strictEqual(docket.placeUrl("2026-10-23", "#sitting-p1"), "docket.html?night=2026-10-23#sitting-p1");
assert.strictEqual(docket.placeUrl("2026-10-23", "#story-political-1"), "docket.html?night=2026-10-23#story-political-1");
assert.strictEqual(docket.placeUrl("2026-10-23", "#night=2026-10-22"), "docket.html?night=2026-10-23");
assert.strictEqual(docket.placeUrl("2026-10-23", ""), "docket.html?night=2026-10-23");
assert.strictEqual(docket.sideLabel(null, "One side"), "One side");
assert.strictEqual(docket.sideLabel("  ", "The other side"), "The other side");
assert.strictEqual(docket.sideLabel("Hawks", "One side"), "Hawks");
assert.strictEqual(docket.httpUrl("javascript:alert(1)"), "");
assert.strictEqual(docket.httpUrl("https://example.com/a?b=1&c=2"), "https://example.com/a?b=1&c=2");
assert.deepStrictEqual(
  docket.noteParts("Also noted (Al Jazeera); done.", [{ name: "Al Jazeera", url: "https://www.aljazeera.com/news/x" }]),
  [
    { text: "Also noted (" },
    { text: "Al Jazeera", url: "https://www.aljazeera.com/news/x" },
    { text: "); done." }
  ]
);
const poisonedStory = docket.reportStoryHtml({
  id: "political-1",
  number: 1,
  headline: "<script>alert(1)</script>",
  summary: "A summary",
  sources: [{ name: "Bad <b>", url: "javascript:alert(1)" }, { name: "NYT", url: "https://example.com/a?b=1&c=2" }],
  side_a: "Left",
  side_a_label: null,
  side_b: "Right",
  side_b_label: null,
  question_underneath: "A question",
  thinkers_note: "<img src=x>",
  sitting_id: null
}, "Political", false);
assert.ok(!/<script/i.test(poisonedStory));
assert.ok(!/javascript:/i.test(poisonedStory));
assert.ok(poisonedStory.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
assert.ok(poisonedStory.includes("&lt;img src=x&gt;"));
assert.ok(poisonedStory.includes("One side"));
assert.ok(poisonedStory.includes("The other side"));
assert.ok(poisonedStory.includes('href="https://example.com/a?b=1&amp;c=2"'));
assert.ok(poisonedStory.includes('class="tap-target"'));
assert.ok(!poisonedStory.includes(">archived<"));
const archivedStory = docket.reportStoryHtml({
  id: "political-3",
  number: 3,
  headline: "A court order",
  summary: "The order is cited.",
  sources: [
    { name: "Ninth Circuit order", url: "https://cdn.ca9.uscourts.gov/datastore/opinions/2026/10/30/26-7231.pdf", archived: "https://web.archive.org/web/20261031190939id_/https://cdn.ca9.uscourts.gov/datastore/opinions/2026/10/30/26-7231.pdf" },
    { name: "Bad archive", url: "https://example.com/story", archived: "javascript:alert(1)" },
    { name: "No archive", url: "https://example.com/plain" }
  ],
  side_a: "One",
  side_b: "Two",
  question_underneath: "A question"
}, "Political", false);
assert.ok(archivedStory.includes('class="tap-target source-archived"'));
assert.ok(archivedStory.includes("https://web.archive.org/web/20261031190939id_/https://cdn.ca9.uscourts.gov/datastore/opinions/2026/10/30/26-7231.pdf"));
assert.ok(!/javascript:/i.test(archivedStory));
assert.strictEqual(archivedStory.split(">archived<").length - 1, 1);
const novemberReport = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-11-01-report.json"), "utf8"));
const circuit = novemberReport.sections.flatMap((section) => section.stories).flatMap((story) => story.sources || []).find((source) => source.name === "Ninth Circuit order");
const waybackPdf = /^https:\/\/web\.archive\.org\/web\/\d+id_\/https:\/\/cdn\.ca9\.uscourts\.gov\/datastore\/opinions\/2026\/10\/30\/26-7231\.pdf$/;
assert.ok(circuit, "November 1 Ninth Circuit source");
assert.ok(waybackPdf.test(circuit.url), circuit.url);
assert.ok(waybackPdf.test(circuit.archived), circuit.archived);
assert.strictEqual(docket.httpUrl(circuit.url), circuit.url);
assert.strictEqual(docket.httpUrl(circuit.archived), circuit.archived);
assert.ok(!novemberReport.sections.some((section) => (section.stories || []).some((story) => (story.sources || []).some((source) => source.url === "https://cdn.ca9.uscourts.gov/datastore/opinions/2026/10/30/26-7231.pdf"))));
assert.ok(poisonedStory.includes('target="_blank"'));
const tapCss = fs.readFileSync(path.join(__dirname, "../styles.css"), "utf8");
assert.ok(/a\.tap-target\s*\{[^}]*min-height:\s*24px/.test(tapCss));
assert.ok(/a\.tap-target\s*\{[^}]*min-width:\s*24px/.test(tapCss));
assert.ok(poisonedStory.includes('rel="noopener"'));
assert.ok(!poisonedStory.includes("The sitting"));
const october = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-10-22-report.json"), "utf8"));
assert.strictEqual(docket.storyIdForSitting(october, "p1"), "political-1");
assert.strictEqual(docket.storyIdForSitting(october, "missing"), "");

const thinkers = new Set(fs.readdirSync(path.join(__dirname, "../data/thinkers")).map((name) => name.replace(/\.json$/, "")));
index.nights.concat(archive.nights).filter((entry) => entry.file).forEach((entry) => {
  const night = JSON.parse(fs.readFileSync(path.join(__dirname, "../docket", entry.file), "utf8"));
  night.sittings.forEach((sitting) => {
    sitting.chairs.forEach((chair) => {
      if (chair.roster_id) assert.ok(thinkers.has(chair.roster_id), chair.name + " " + chair.roster_id);
    });
  });
});

assert.strictEqual(docket.READ_STORAGE_KEY, "athenaeum:docket:read");
assert.deepStrictEqual(docket.parseReadState("not json"), {});
assert.deepStrictEqual(docket.parseReadState("[]"), {});
assert.deepStrictEqual(docket.parseReadState(JSON.stringify({
  "2026-10-24": true,
  "2026-10-23": "2026-10-25T00:00:00.000Z",
  "2026-10-22": false,
  "nope": true
})), {
  "2026-10-24": true,
  "2026-10-23": "2026-10-25T00:00:00.000Z"
});
const nights = [
  { date: "2026-10-24", label: "Saturday, October 24, 2026" },
  { date: "2026-10-23", label: "Friday, October 23, 2026" }
];
assert.strictEqual(docket.isNightRead({ "2026-10-24": true }, "2026-10-24"), true);
assert.strictEqual(docket.isNightRead({}, "2026-10-24"), false);
assert.strictEqual(docket.unreadCount(nights, { "2026-10-24": true }), 1);
assert.strictEqual(docket.unreadHint(nights, {}), "2 nights unread");
assert.strictEqual(docket.unreadHint(nights, { "2026-10-24": true }), "1 night unread");
assert.strictEqual(docket.unreadHint(nights, { "2026-10-24": true, "2026-10-23": true }), "All nights read");
assert.strictEqual(docket.nightMenuLabel(nights[0], {}), "● Unread, Saturday, October 24, 2026");
assert.strictEqual(docket.nightMenuLabel(nights[1], { "2026-10-23": true }), "✓ Read, Friday, October 23, 2026");
const marked = docket.withNightRead({ "2026-10-22": true }, "2026-10-24", true, "2026-10-25T12:00:00.000Z");
assert.strictEqual(marked["2026-10-24"], "2026-10-25T12:00:00.000Z");
assert.strictEqual(docket.withNightRead(marked, "2026-10-24", false)["2026-10-24"], undefined);
const memory = { store: {}, getItem(key) { return this.store[key] || null; }, setItem(key, value) { this.store[key] = value; } };
assert.strictEqual(docket.saveReadMap(memory, marked), true);
assert.deepStrictEqual(docket.loadReadMap(memory), marked);
assert.deepStrictEqual(docket.loadReadMap({ getItem() { throw new Error("blocked"); } }), {});
assert.strictEqual(docket.saveReadMap({ setItem() { throw new Error("blocked"); } }, marked), false);
assert.deepStrictEqual(docket.loadReadMap(null), {});

const found = docket.searchNights([
  {
    date: "2026-11-01",
    label: "Sunday, November 1, 2026",
    night: {
      sittings: [{
        id: "p1",
        headline: "A pledge and a conscience",
        question: "Loyalty versus conscience",
        chairs: [{ name: "Thomas Aquinas" }, { name: "Immanuel Kant" }],
        quotes: [
          { text: "every will at variance with reason", work: "Summa Theologica", verified: true },
          { text: "not verified", work: "Secret", verified: false }
        ]
      }]
    },
    report: {
      sections: [{
        stories: [{
          id: "political-1",
          headline: "A Democrat endorses the Republican",
          summary: "A primary pledge broke.",
          sitting_id: "p1"
        }]
      }]
    }
  }
], "aquinas");
assert.strictEqual(found.length, 1);
assert.strictEqual(found[0].kind, "thinker");
assert.strictEqual(found[0].href, "docket.html?night=2026-11-01#sitting-p1");
const quoted = docket.searchNights([{
  date: "2026-11-01",
  label: "Sunday",
  night: { sittings: [{ id: "p1", chairs: [], quotes: [{ text: "every will at variance with reason", work: "Summa", verified: true }] }] }
}], "variance");
assert.strictEqual(quoted[0].kind, "quotation");
assert.strictEqual(quoted[0].sittingId, "p1");
const stories = docket.searchNights([{
  date: "2026-11-01",
  label: "Sunday",
  report: { sections: [{ stories: [{ id: "political-1", headline: "Mail ballots", summary: "A court order", sitting_id: "p3" }] }] }
}], "ballots");
assert.strictEqual(stories[0].kind, "story");
assert.strictEqual(stories[0].href, "docket.html?night=2026-11-01#sitting-p3");
assert.deepStrictEqual(docket.searchNights([{ date: "2026-11-01", night: { sittings: [] } }], "a"), []);
const unsafe = docket.searchResultHtml([{ kind: "story", date: "2026-11-01", label: "<b>", title: "<script>", excerpt: "x", href: "docket.html?night=2026-11-01#sitting-p1" }]);
assert.ok(!/<script/i.test(unsafe));
assert.ok(unsafe.includes("&lt;script&gt;"));
assert.ok(unsafe.includes('href="docket.html?night=2026-11-01#sitting-p1"'));
const pageJs = fs.readFileSync(path.join(__dirname, "../docket-page.js"), "utf8");
assert.ok(pageJs.includes('id="docket-search"'));
assert.ok(pageJs.includes("searchNights"));
assert.ok(pageJs.includes("chairUrl"));
assert.ok(pageJs.includes("On the shelf"));

const groups = docket.splitGroups(
  "Aquinas, a formed conscience; Kant, Cicero, the pledge; Burke, fight within; Washington, Thoreau.",
  ["Thomas Aquinas", "Immanuel Kant", "Edmund Burke", "George Washington", "Henry David Thoreau", "Cicero"]
);
assert.deepStrictEqual(groups.map((group) => group.slice().sort()), [
  ["Thomas Aquinas"],
  ["Cicero", "Immanuel Kant"],
  ["Edmund Burke"],
  ["George Washington", "Henry David Thoreau"]
]);
const chairRecords = [{
  date: "2026-11-01",
  label: "Sunday, November 1, 2026",
  night: {
    sittings: [{
      id: "p1",
      section: "Political",
      headline: "A pledge",
      briefing: { split: "Aquinas, a formed conscience; Kant, the pledge." },
      chairs: [
        {
          name: "Thomas Aquinas",
          roster_id: "aquinas",
          years: "1225–1274",
          tradition: "Classical Christian",
          quotes: [{ text: "every will at variance with reason", work: "Summa Theologica", location: "I-II, Q. 19", verified: true, source_url: "https://www.gutenberg.org/ebooks/17897" }]
        },
        { name: "Immanuel Kant", quotes: [] }
      ]
    }]
  }
}];
const chairRows = [{ id: "2026-11-01/p1", subject: "moral", count: 2 }];
const aquinas = docket.chairPage("thomas aquinas", chairRecords, chairRows);
assert.strictEqual(aquinas.name, "Thomas Aquinas");
assert.strictEqual(aquinas.rosterId, "aquinas");
assert.strictEqual(aquinas.sittings.length, 1);
assert.strictEqual(aquinas.sittings[0].href, "docket.html?night=2026-11-01#sitting-p1");
assert.strictEqual(aquinas.quotes.length, 1);
assert.strictEqual(aquinas.quotes[0].work, "Summa Theologica");
assert.strictEqual(aquinas.quotes[0].location, "I-II, Q. 19");
assert.strictEqual(aquinas.agrees[0].name, "Immanuel Kant");
assert.strictEqual(aquinas.agrees[0].count, 1);
assert.strictEqual(aquinas.disagrees[0].name, "Immanuel Kant");
assert.strictEqual(docket.chairPage("Nobody", chairRecords, chairRows), null);
const chairHtml = docket.chairPageHtml(aquinas);
assert.ok(chairHtml.includes("Summa Theologica"));
assert.ok(chairHtml.includes("I-II, Q. 19"));
assert.ok(chairHtml.includes("index.html#thinker=aquinas"));
assert.ok(chairHtml.includes("Agrees most often with"));
assert.ok(chairHtml.includes("Disagrees most often with"));
assert.ok(!/<script/i.test(docket.chairPageHtml({ name: "<script>", rosterId: "", years: "", tradition: "", sittings: [], quotes: [], agrees: [], disagrees: [] })));
assert.ok(docket.chairPageHtml(null).includes("no sitting"));
assert.strictEqual(docket.chairUrl("Thomas Aquinas"), "docket.html?chair=Thomas%20Aquinas");
assert.strictEqual(docket.chairQuery({ search: "?chair=Thomas%20Aquinas", hash: "" }), "Thomas Aquinas");
const realAquinas = docket.chairPage("Thomas Aquinas", [{
  date: "2026-11-01",
  label: "Sunday, November 1, 2026",
  night: JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/2026-11-01.json"), "utf8"))
}], JSON.parse(fs.readFileSync(path.join(__dirname, "../docket/agreements.json"), "utf8")).discussions);
assert.ok(realAquinas.sittings.length >= 1);
assert.ok(realAquinas.quotes.length >= 1);
realAquinas.quotes.forEach((quote) => {
  assert.ok(quote.work, quote.text);
  assert.ok(quote.location, quote.text);
});
assert.ok(realAquinas.agrees.length >= 1);

const menu = [
  { date: "2026-11-08", label: "Live", file: "2026-11-08.json" },
  { date: "2026-11-01", label: "Flagged", file: "2026-11-01.json", archived: true }
];
const stored = [{ date: "2026-10-22", label: "Stored", file: "2026-10-22.json" }];
assert.deepStrictEqual(docket.liveNights(menu, stored).map((night) => night.date), ["2026-11-08"]);
assert.deepStrictEqual(docket.archivedNights(menu, stored).map((night) => night.date), ["2026-11-01", "2026-10-22"]);
assert.strictEqual(docket.openableNights(menu, stored)[0].date, "2026-11-08");
assert.ok(docket.openableNights(menu, stored).some((night) => night.date === "2026-10-22"));
assert.strictEqual(docket.nightFromLocation({ search: "?night=2026-10-22", hash: "" }, docket.openableNights(menu, stored)), "2026-10-22");
assert.ok(docket.archiveListHtml([]).includes("No nights are in the archive"));
const archiveHtml = docket.archiveListHtml(stored);
assert.ok(archiveHtml.includes('href="docket.html?night=2026-10-22"'));
assert.ok(archiveHtml.includes("Stored"));
assert.ok(!docket.archiveListHtml([{ date: "2026-10-22", label: "<script>" }]).includes("<script>"));
assert.deepStrictEqual(docket.liveNights(index.nights, archive.nights).map((night) => night.date), dates);
assert.deepStrictEqual(docket.archivedNights(index.nights, archive.nights).map((night) => night.date), [
  "2026-11-13",
  "2026-11-12",
  "2026-11-11",
  "2026-11-10",
  "2026-11-09",
  "2026-11-08",
  "2026-11-07",
  "2026-11-06",
  "2026-11-05",
  "2026-11-04",
  "2026-11-03",
  "2026-11-02",
  "2026-11-01",
  "2026-10-31",
  "2026-10-30",
  "2026-10-29",
  "2026-10-26",
  "2026-10-25",
  "2026-10-24",
  "2026-10-23",
  "2026-10-22"
]);
[
  "2026-11-13",
  "2026-11-12",
  "2026-11-11",
  "2026-11-10",
  "2026-11-09",
  "2026-11-08",
  "2026-11-07",
  "2026-11-06",
  "2026-11-05",
  "2026-11-04",
  "2026-11-03",
  "2026-11-02",
  "2026-11-01",
  "2026-10-31",
  "2026-10-30",
  "2026-10-29",
  "2026-10-26",
  "2026-10-25",
  "2026-10-24",
  "2026-10-23",
  "2026-10-22"
].forEach((date) => {
  assert.ok(docket.archiveListHtml(archive.nights).includes(`href="docket.html?night=${date}"`), date);
});
assert.ok(!index.nights.some((night) => night.archived === true));
assert.strictEqual(docket.quoteSourceUrl({ verified: true, source_url: "https://www.gutenberg.org/ebooks/17897" }), "https://www.gutenberg.org/ebooks/17897");
assert.strictEqual(docket.quoteSourceUrl({ verified: true, source_url: "https://www.gutenberg.org/ebooks/17897", passage_url: "https://www.gutenberg.org/files/17897/17897-h/17897-h.htm#Q19" }), "https://www.gutenberg.org/files/17897/17897-h/17897-h.htm#Q19");
assert.strictEqual(docket.quoteSourceUrl({ verified: true, source_url: "https://www.gutenberg.org/ebooks/17897", passage_url: "javascript:alert(1)" }), "https://www.gutenberg.org/ebooks/17897");
assert.strictEqual(docket.quoteSourceUrl({ verified: true, text: "A line." }), "");
assert.strictEqual(docket.quoteSourceUrl({ verified: false, source_url: "https://example.com/a" }), "");
const linked = docket.quoteCitationHtml({ verified: true, work: "Summa", location: "Q. 19", source_url: "https://www.gutenberg.org/ebooks/17897" });
assert.ok(linked.includes("Read in the original"));
assert.ok(linked.includes('href="https://www.gutenberg.org/ebooks/17897"'));
const unlinked = docket.quoteCitationHtml({ verified: true, work: "A book", location: "somewhere" });
assert.ok(!unlinked.includes("href="));
assert.ok(!unlinked.includes("Read in the original"));
assert.ok(unlinked.includes("A book"));
const realQuote = realAquinas.quotes.find((quote) => quote.source_url);
assert.ok(realQuote);
assert.ok(docket.quoteCitationHtml(realQuote).includes(realQuote.source_url));
assert.ok(fs.readFileSync(path.join(__dirname, "../README.md"), "utf8").includes("archive it instead of deleting"));
assert.strictEqual(docket.audioSrc("audio/2026-11-08.mp3"), "docket/audio/2026-11-08.mp3");
assert.strictEqual(docket.audioSrc("docket/audio/2026-11-08.mp3"), "docket/audio/2026-11-08.mp3");
assert.strictEqual(docket.audioSrc("https://example.com/nights/2026-11-08.mp3"), "https://example.com/nights/2026-11-08.mp3");
assert.strictEqual(docket.audioSrc("../secret.mp3"), "");
assert.strictEqual(docket.audioSrc("javascript:alert(1)"), "");
assert.strictEqual(docket.audioSrc(""), "");
const player = docket.audioHtml("audio/2026-11-08.mp3");
assert.ok(player.includes("<audio"));
assert.ok(player.includes("controls"));
assert.ok(player.includes('src="docket/audio/2026-11-08.mp3"'));
assert.ok(player.includes("Audio edition"));
assert.strictEqual(docket.audioHtml(""), "");
assert.strictEqual(docket.audioHtml(null), "");
assert.deepStrictEqual(
  index.nights.filter((night) => night.audio).map((night) => [night.date, night.audio]),
  [["2026-12-27", "audio/2026-12-27.mp3"], ["2026-12-20", "audio/2026-12-20.mp3"], ["2026-12-13", "audio/2026-12-13.mp3"], ["2026-12-06", "audio/2026-12-06.mp3"], ["2026-11-29", "audio/2026-11-29.mp3"], ["2026-11-22", "audio/2026-11-22.mp3"], ["2026-11-17", "audio/2026-11-17.mp3"], ["2026-11-16", "audio/2026-11-16.mp3"], ["2026-11-15", "audio/2026-11-15.mp3"], ["2026-11-14", "audio/2026-11-14.mp3"]]
);
assert.deepStrictEqual(
  archive.nights.filter((night) => night.audio).map((night) => [night.date, night.audio]),
  [["2026-11-13", "audio/2026-11-13.mp3"], ["2026-11-12", "audio/2026-11-12.mp3"], ["2026-11-11", "audio/2026-11-11.mp3"], ["2026-11-10", "audio/2026-11-10.mp3"], ["2026-11-09", "audio/2026-11-09.mp3"], ["2026-11-08", "audio/2026-11-08.mp3"]]
);
const decemberTwentySeventhAudio = fs.readFileSync(path.join(__dirname, "../docket/audio/2026-12-27.mp3"));
assert.strictEqual(crypto.createHash("md5").update(decemberTwentySeventhAudio).digest("hex"), "21b2b6fdce0cea76a0aa6cf6481eb05e");
assert.strictEqual(decemberTwentySeventhAudio.length, 10139684);
const decemberTwentiethAudio = fs.readFileSync(path.join(__dirname, "../docket/audio/2026-12-20.mp3"));
assert.strictEqual(crypto.createHash("md5").update(decemberTwentiethAudio).digest("hex"), "b8dca544dcef6e701dfc4a660c7c60a5");
assert.strictEqual(decemberTwentiethAudio.length, 11277836);
const decemberThirteenthAudio = fs.readFileSync(path.join(__dirname, "../docket/audio/2026-12-13.mp3"));
assert.strictEqual(crypto.createHash("md5").update(decemberThirteenthAudio).digest("hex"), "6d5c1ddfd4ee41a4e90299c3b1625d6f");
assert.strictEqual(decemberThirteenthAudio.length, 11298692);
const decemberSixthAudio = fs.readFileSync(path.join(__dirname, "../docket/audio/2026-12-06.mp3"));
assert.strictEqual(crypto.createHash("md5").update(decemberSixthAudio).digest("hex"), "6bd988344496c70c28952670a5810984");
assert.strictEqual(decemberSixthAudio.length, 10902020);
const novemberTwentyNinthAudio = fs.readFileSync(path.join(__dirname, "../docket/audio/2026-11-29.mp3"));
assert.strictEqual(crypto.createHash("md5").update(novemberTwentyNinthAudio).digest("hex"), "36ce7259b0f9995b03f972360d6713ab");
assert.strictEqual(novemberTwentyNinthAudio.length, 10864940);
const novemberTwentySecondAudio = fs.readFileSync(path.join(__dirname, "../docket/audio/2026-11-22.mp3"));
assert.strictEqual(crypto.createHash("md5").update(novemberTwentySecondAudio).digest("hex"), "c106dcf3742b96439088da352cf6bf9e");
assert.strictEqual(novemberTwentySecondAudio.length, 11988980);
const novemberSeventeenthAudio = fs.readFileSync(path.join(__dirname, "../docket/audio/2026-11-17.mp3"));
assert.strictEqual(crypto.createHash("md5").update(novemberSeventeenthAudio).digest("hex"), "3867b4cdb7229c0d0d95f1a860d0b793");
assert.strictEqual(novemberSeventeenthAudio.length, 10636460);
const novemberSixteenthAudio = fs.readFileSync(path.join(__dirname, "../docket/audio/2026-11-16.mp3"));
assert.strictEqual(crypto.createHash("md5").update(novemberSixteenthAudio).digest("hex"), "0f7da4ef78a0beb5a5e842a0a0e20929");
assert.strictEqual(novemberSixteenthAudio.length, 11552516);
const novemberFifteenthAudio = fs.readFileSync(path.join(__dirname, "../docket/audio/2026-11-15.mp3"));
assert.strictEqual(crypto.createHash("md5").update(novemberFifteenthAudio).digest("hex"), "39c34419d108ed7c0cb9415caf4569d7");
assert.strictEqual(novemberFifteenthAudio.length, 12142388);
const novemberFourteenthAudio = fs.readFileSync(path.join(__dirname, "../docket/audio/2026-11-14.mp3"));
assert.strictEqual(crypto.createHash("md5").update(novemberFourteenthAudio).digest("hex"), "bbcfd5b4100a30ed6bed762dcbd98cab");
assert.strictEqual(novemberFourteenthAudio.length, 11334188);
const novemberThirteenthAudio = fs.readFileSync(path.join(__dirname, "../docket/audio/2026-11-13.mp3"));
assert.strictEqual(crypto.createHash("md5").update(novemberThirteenthAudio).digest("hex"), "f9110193b1fe6f28c057f13cd0a5f1c3");
assert.strictEqual(novemberThirteenthAudio.length, 11515964);
const novemberTwelfthAudio = fs.readFileSync(path.join(__dirname, "../docket/audio/2026-11-12.mp3"));
assert.strictEqual(crypto.createHash("md5").update(novemberTwelfthAudio).digest("hex"), "06137f3fe7c112c35e6e8e4d214b903b");
assert.strictEqual(novemberTwelfthAudio.length, 11394692);
const novemberEleventhAudio = fs.readFileSync(path.join(__dirname, "../docket/audio/2026-11-11.mp3"));
assert.strictEqual(crypto.createHash("md5").update(novemberEleventhAudio).digest("hex"), "ae33787a60649764655c0ada8e04bfe9");
assert.strictEqual(novemberEleventhAudio.length, 12156044);
const novemberTenthAudio = fs.readFileSync(path.join(__dirname, "../docket/audio/2026-11-10.mp3"));
assert.strictEqual(crypto.createHash("md5").update(novemberTenthAudio).digest("hex"), "736bfb966844e131789136bd3b6b6823");
assert.strictEqual(novemberTenthAudio.length, 12211052);
const novemberNinthAudio = fs.readFileSync(path.join(__dirname, "../docket/audio/2026-11-09.mp3"));
assert.strictEqual(crypto.createHash("md5").update(novemberNinthAudio).digest("hex"), "c9f56af74beb3b856ba7e4864652813e");
assert.strictEqual(novemberNinthAudio.length, 12719732);
const novemberAudio = fs.readFileSync(path.join(__dirname, "../docket/audio/2026-11-08.mp3"));
assert.strictEqual(crypto.createHash("md5").update(novemberAudio).digest("hex"), "ca410c7cfbfc4e87e80de0cded2094d9");
assert.ok(fs.readFileSync(path.join(__dirname, "../docket-page.js"), "utf8").includes("audioHtml"));
assert.ok(fs.readFileSync(path.join(__dirname, "../docket-page.js"), "utf8").includes("archive.json"));

console.log("docket tests passed", index.nights.map((entry) => entry.date).join(", "));
