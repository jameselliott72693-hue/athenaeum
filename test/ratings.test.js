const assert = require("assert");
const fs = require("fs");
const path = require("path");
const ratings = require("../ratings.js");

function memory() {
  const data = {};
  return {
    data,
    getItem(key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem(key, value) { data[key] = String(value); },
    removeItem(key) { delete data[key]; }
  };
}

assert.strictEqual(ratings.STORAGE_KEY, "athenaeum:ratings");
assert.strictEqual(ratings.VERSION, 1);
assert.strictEqual(ratings.chairKey("  James   Madison "), "james madison");
assert.strictEqual(ratings.responseId("2026-11-29", "p1", "James Madison"), "2026-11-29/p1/james madison");
assert.strictEqual(ratings.responseId("11-29", "p1", "James Madison"), "");
assert.strictEqual(ratings.responseId("2026-11-29", "p 1", "James Madison"), "");
assert.strictEqual(ratings.responseId("2026-11-29", "p1", "  "), "");
assert.deepStrictEqual(ratings.parseResponseId("2026-11-29/p1/james madison"), {
  date: "2026-11-29",
  sittingId: "p1",
  thinker: "james madison"
});
assert.strictEqual(ratings.parseResponseId("2026-11-29/p1/James Madison"), null);
assert.strictEqual(ratings.parseResponseId("nope"), null);
assert.strictEqual(ratings.parseResponseId("2026-11-29/p1/"), null);

const id = ratings.responseId("2026-11-29", "p1", "James Madison");
const id2 = ratings.responseId("2026-11-29", "p2", "James Madison");
const ham = ratings.responseId("2026-11-29", "p1", "Alexander Hamilton");
const later = ratings.responseId("2026-11-22", "p3", "James Madison");
let state = ratings.emptyState();
assert.deepStrictEqual(ratings.getRating(state, id), { stars: 0, stance: "" });
assert.strictEqual(ratings.tallyPhrase(ratings.thinkerTally(state, "James Madison")), "");

state = ratings.toggleStars(state, id, 4);
assert.deepStrictEqual(ratings.getRating(state, id), { stars: 4, stance: "" });
state = ratings.toggleStars(state, id, 4);
assert.deepStrictEqual(ratings.getRating(state, id), { stars: 0, stance: "" });
state = ratings.toggleStars(state, id, 5);
state = ratings.toggleStars(state, id, 2);
assert.deepStrictEqual(ratings.getRating(state, id), { stars: 2, stance: "" });
state = ratings.setStars(state, id, 0);
assert.deepStrictEqual(ratings.getRating(state, id), { stars: 0, stance: "" });
assert.strictEqual(Object.prototype.hasOwnProperty.call(state.ratings, id), false);

state = ratings.toggleStance(state, id, "concur");
assert.deepStrictEqual(ratings.getRating(state, id), { stars: 0, stance: "concur" });
state = ratings.toggleStance(state, id, "concur");
assert.deepStrictEqual(ratings.getRating(state, id), { stars: 0, stance: "" });
assert.strictEqual(Object.prototype.hasOwnProperty.call(state.ratings, id), false);
state = ratings.toggleStance(state, id, "concur");
state = ratings.toggleStance(state, id, "disagree");
assert.deepStrictEqual(ratings.getRating(state, id), { stars: 0, stance: "disagree" });
state = ratings.toggleStars(state, id, 3);
assert.deepStrictEqual(ratings.getRating(state, id), { stars: 3, stance: "disagree" });
state = ratings.toggleStance(state, id, "disagree");
assert.deepStrictEqual(ratings.getRating(state, id), { stars: 3, stance: "" });

state = ratings.setStars(state, "bad-id", 5);
assert.deepStrictEqual(state.ratings, { [id]: { stars: 3, stance: "" } });
state = ratings.toggleStance(state, id, "not-a-stance");
assert.deepStrictEqual(ratings.getRating(state, id), { stars: 3, stance: "" });
state = ratings.setStars(state, id, 9);
assert.deepStrictEqual(ratings.getRating(state, id), { stars: 0, stance: "" });
assert.strictEqual(Object.prototype.hasOwnProperty.call(state.ratings, id), false);

state = ratings.emptyState();
state = ratings.toggleStars(state, id, 5);
state = ratings.toggleStance(state, id, "concur");
state = ratings.toggleStars(state, id2, 3);
state = ratings.toggleStance(state, id2, "concur");
state = ratings.toggleStance(state, later, "disagree");
state = ratings.toggleStars(state, later, 4);
state = ratings.toggleStance(state, ham, "disagree");
state = ratings.toggleStars(state, ham, 2);

const madison = ratings.thinkerTally(state, "James Madison");
assert.strictEqual(madison.concur, 2);
assert.strictEqual(madison.disagree, 1);
assert.strictEqual(madison.starsCount, 3);
assert.strictEqual(madison.starsSum, 12);
assert.strictEqual(madison.average, 4);
assert.strictEqual(ratings.tallyPhrase(madison), "Concur 2 · Disagree 1 · Avg 4");

const hamilton = ratings.thinkerTally(state, "Alexander Hamilton");
assert.strictEqual(hamilton.concur, 0);
assert.strictEqual(hamilton.disagree, 1);
assert.strictEqual(hamilton.average, 2);
assert.strictEqual(ratings.tallyPhrase(hamilton), "Concur 0 · Disagree 1 · Avg 2");

const empty = ratings.thinkerTally(state, "Augustine");
assert.strictEqual(empty.concur, 0);
assert.strictEqual(empty.disagree, 0);
assert.strictEqual(empty.starsCount, 0);
assert.strictEqual(ratings.tallyPhrase(empty), "");

const starsOnly = ratings.thinkerTally(ratings.setStars(ratings.emptyState(), id, 5), "James Madison");
assert.strictEqual(ratings.tallyPhrase(starsOnly), "Concur 0 · Disagree 0 · Avg 5");

const mixedAvg = ratings.emptyState();
const a = ratings.setStars(mixedAvg, id, 5);
const b = ratings.setStars(a, id2, 4);
assert.strictEqual(ratings.formatAverage(ratings.thinkerTally(b, "james madison").average), "4.5");
const c = ratings.setStars(b, later, 4);
assert.strictEqual(ratings.tallyPhrase(ratings.thinkerTally(c, "James Madison")), "Concur 0 · Disagree 0 · Avg 4.3");

const tallies = ratings.allTallies(state);
assert.ok(tallies["james madison"]);
assert.ok(tallies["alexander hamilton"]);
assert.strictEqual(tallies["augustine"], undefined);
assert.strictEqual(tallies["james madison"].concur, 2);

const store = memory();
assert.strictEqual(ratings.save(store, state), true);
const loaded = ratings.load(store);
assert.deepStrictEqual(loaded.ratings[id], { stars: 5, stance: "concur" });
assert.deepStrictEqual(loaded.ratings[ham], { stars: 2, stance: "disagree" });
assert.deepStrictEqual(ratings.thinkerTally(loaded, "James Madison"), madison);
assert.deepStrictEqual(ratings.load({ getItem() { throw new Error("blocked"); } }), ratings.emptyState());
assert.strictEqual(ratings.save({ setItem() { throw new Error("full"); } }, state), false);
assert.deepStrictEqual(ratings.load(null), ratings.emptyState());
assert.deepStrictEqual(ratings.parseState("not json"), ratings.emptyState());
assert.deepStrictEqual(ratings.parseState("[]"), ratings.emptyState());
assert.deepStrictEqual(ratings.parseState(JSON.stringify({
  version: 9,
  ratings: {
    "2026-11-29/p1/james madison": { stars: 4, stance: "concur", extra: true },
    "bad": { stars: 5, stance: "concur" },
    "2026-11-29/p2/james madison": { stars: "3", stance: "nope" },
    "2026-11-29/p3/james madison": { stars: 0, stance: "" },
    "2026-11-29/p4/james madison": { stars: 9, stance: "concur" }
  }
})).ratings, {
  "2026-11-29/p1/james madison": { stars: 4, stance: "concur" },
  "2026-11-29/p2/james madison": { stars: 3, stance: "" },
  "2026-11-29/p4/james madison": { stars: 0, stance: "concur" }
});

const html = ratings.controlsHtml(id, "James Madison", { stars: 4, stance: "concur" });
assert.ok(html.includes('data-response-id="2026-11-29/p1/james madison"'));
assert.ok(html.includes('data-thinker="james madison"'));
assert.ok(html.includes('role="radiogroup"'));
assert.ok(html.includes('aria-label="Rate this response from 1 to 5 stars"'));
assert.ok(html.includes('aria-label="4 stars"'));
assert.ok(html.includes('aria-checked="true"'));
assert.ok(html.includes('class="is-filled"'));
assert.ok(html.includes("I concur"));
assert.ok(html.includes("I disagree"));
assert.ok(html.includes('data-stance="concur" aria-pressed="true"'));
assert.ok(html.includes('data-stance="disagree" aria-pressed="false"'));
assert.ok(html.includes('role="status"'));
assert.ok(html.includes("4 stars. I concur."));
assert.ok(!html.includes("<script"));
assert.strictEqual(ratings.controlsHtml("bad", "James Madison", { stars: 5 }), "");
const unsafe = ratings.controlsHtml(id, "James Madison", { stars: 1, stance: "disagree" });
assert.ok(unsafe.includes("1 star. I disagree."));
assert.strictEqual(ratings.statusText({}), "Rating cleared.");

const fake = {
  filled: [],
  pressed: [],
  status: { textContent: "" },
  querySelectorAll(sel) {
    if (sel === "[data-stars]") {
      return [1, 2, 3, 4, 5].map((n) => {
        const btn = {
          n,
          attrs: { "data-stars": String(n) },
          classList: { on: false, toggle(name, value) { if (name === "is-filled") this.on = !!value; } },
          getAttribute(name) { return this.attrs[name]; },
          setAttribute(name, value) { this.attrs[name] = value; }
        };
        this.filled.push(btn);
        return btn;
      });
    }
    if (sel === "[data-stance]") {
      return ["concur", "disagree"].map((stance) => {
        const btn = {
          attrs: { "data-stance": stance },
          getAttribute(name) { return this.attrs[name]; },
          setAttribute(name, value) { this.attrs[name] = value; }
        };
        this.pressed.push(btn);
        return btn;
      });
    }
    return [];
  },
  querySelector(sel) { return sel === "[data-rating-status]" ? this.status : null; }
};
ratings.paintControls(fake, { stars: 3, stance: "disagree" });
assert.deepStrictEqual(fake.filled.map((btn) => btn.attrs["aria-checked"]), ["false", "false", "true", "false", "false"]);
assert.deepStrictEqual(fake.filled.map((btn) => btn.classList.on), [true, true, true, false, false]);
assert.deepStrictEqual(fake.pressed.map((btn) => btn.attrs["aria-pressed"]), ["false", "true"]);
assert.strictEqual(fake.status.textContent, "3 stars. I disagree.");

const box = {
  id,
  rating: { stars: 0, stance: "" },
  getAttribute(name) { return name === "data-response-id" ? this.id : ""; },
  querySelectorAll() { return []; },
  querySelector() { return null; }
};
const clicks = [];
const origin = {
  listeners: {},
  addEventListener(type, fn) { this.listeners[type] = fn; },
  removeEventListener(type, fn) { if (this.listeners[type] === fn) delete this.listeners[type]; }
};
function eventFor(btn, attrs) {
  return {
    target: {
      closest(sel) {
        if (sel === "[data-stars]" && attrs["data-stars"]) return { getAttribute(name) { return attrs[name]; } };
        if (sel === "[data-stance]" && attrs["data-stance"]) return { getAttribute(name) { return attrs[name]; } };
        if (sel === ".response-rating[data-response-id]") return box;
        return null;
      }
    }
  };
}
const live = memory();
const ctl = ratings.bind(origin, {
  storage: live,
  onChange(next) { clicks.push(next); }
});
origin.listeners.click(eventFor(null, { "data-stars": "4" }));
assert.strictEqual(ratings.getRating(ctl.getState(), id).stars, 4);
origin.listeners.click(eventFor(null, { "data-stars": "4" }));
assert.strictEqual(ratings.getRating(ctl.getState(), id).stars, 0);
origin.listeners.click(eventFor(null, { "data-stance": "concur" }));
assert.strictEqual(ratings.getRating(ctl.getState(), id).stance, "concur");
origin.listeners.click(eventFor(null, { "data-stance": "concur" }));
assert.strictEqual(ratings.getRating(ctl.getState(), id).stance, "");
origin.listeners.click(eventFor(null, { "data-stance": "disagree" }));
origin.listeners.click(eventFor(null, { "data-stance": "concur" }));
assert.deepStrictEqual(ratings.getRating(ctl.getState(), id), { stars: 0, stance: "concur" });
assert.strictEqual(ratings.load(live).ratings[id].stance, "concur");
assert.ok(clicks.length >= 6);
origin.listeners.keydown({
  key: "ArrowRight",
  preventDefault() {},
  target: eventFor(null, { "data-stars": "1" }).target
});
assert.strictEqual(ratings.getRating(ctl.getState(), id).stars, 1);
origin.listeners.keydown({
  key: "End",
  preventDefault() {},
  target: eventFor(null, { "data-stars": "1" }).target
});
assert.strictEqual(ratings.getRating(ctl.getState(), id).stars, 5);
ctl.unbind();
assert.strictEqual(origin.listeners.click, undefined);

const span = ratings.tallySpan("James Madison", "Concur 2 · Disagree 1 · Avg 4");
assert.ok(span.includes('data-thinker-tally="james madison"'));
assert.ok(span.includes("Concur 2 · Disagree 1 · Avg 4"));
assert.ok(!span.includes(" hidden"));
assert.ok(ratings.tallySpan("James Madison", "").includes(" hidden"));
assert.ok(ratings.hintHtml().includes("this browser, on this device"));
assert.ok(ratings.tallySpan("<script>", "<img>").includes("&lt;script&gt;"));
assert.ok(!ratings.tallySpan("<script>", "<img>").includes("<script>"));

const root = path.join(__dirname, "..");
const page = fs.readFileSync(path.join(root, "docket.html"), "utf8");
const pageJs = fs.readFileSync(path.join(root, "docket-page.js"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
assert.ok(page.includes('src="ratings.js"'));
assert.ok(page.indexOf('src="ratings.js"') < page.indexOf('src="docket-page.js"'));
assert.ok(pageJs.includes("AthenaeumRatings"));
assert.ok(pageJs.includes("controlsHtml"));
assert.ok(pageJs.includes("data-thinker-tally"));
assert.ok(pageJs.includes("hintHtml"));
assert.ok(css.includes(".response-rating"));
assert.ok(css.includes(".thinker-tally"));
assert.ok(css.includes(":focus-visible"));
assert.ok(readme.includes("athenaeum:ratings"));

console.log("ratings tests passed");
