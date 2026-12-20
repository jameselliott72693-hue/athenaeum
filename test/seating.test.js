const assert = require("assert");
const fs = require("fs");
const path = require("path");
const seating = require("../seating.js");

const root = path.join(__dirname, "..");
const forbidden = ["Greens", "boro"].join("");

function memory(initial) {
  const data = Object.assign({}, initial);
  return {
    getItem(key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem(key, value) { data[key] = String(value); },
    dump() { return data; }
  };
}

assert.deepStrictEqual(seating.idsOf(null), []);
assert.deepStrictEqual(seating.idsOf(["augustine", "", "  ", "aquinas"]), ["augustine", "aquinas"]);
assert.strictEqual(seating.canClear([]), false);
assert.strictEqual(seating.canClear(["augustine"]), true);
assert.deepStrictEqual(seating.cleared(), []);

const store = memory({
  "athenaeum.seated": JSON.stringify(["augustine", "aquinas"]),
  "athenaeum.table": JSON.stringify("christian"),
  "athenaeum.minutes": JSON.stringify([{ id: "kept" }])
});
assert.strictEqual(seating.persistSeated(store, seating.cleared(), "christian"), true);
assert.deepStrictEqual(JSON.parse(store.dump()["athenaeum.seated"]), []);
assert.strictEqual(JSON.parse(store.dump()["athenaeum.table"]), "christian");
assert.deepStrictEqual(JSON.parse(store.dump()["athenaeum.minutes"]), [{ id: "kept" }]);
assert.strictEqual(seating.persistSeated(null, [], "christian"), false);
assert.strictEqual(seating.persistSeated({ setItem() { throw new Error("full"); } }, [], "christian"), false);

assert.strictEqual(seating.isSittingHash("#s=abc"), true);
assert.strictEqual(seating.isSittingHash("#t=%7B%7D"), true);
assert.strictEqual(seating.isSittingHash("#thinker=augustine"), false);
assert.strictEqual(
  seating.placeAfterClear({ pathname: "/index.html", search: "?sitting=abc&keep=1", hash: "#s=packed" }),
  "/index.html?keep=1"
);
assert.strictEqual(
  seating.placeAfterClear({ pathname: "/index.html", search: "", hash: "#thinker=augustine" }),
  "/index.html#thinker=augustine"
);
assert.strictEqual(
  seating.placeAfterClear({ pathname: "/index.html", search: "?sitting=abc", hash: "#t=%7B%22topic%22%3A%22x%22%7D" }),
  "/index.html"
);

const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");
const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
const catalog = JSON.parse(fs.readFileSync(path.join(root, "data/tables.json"), "utf8"));

assert.ok(html.includes('id="clear-table"'));
assert.ok(html.includes("Clear the table"));
assert.ok(html.includes('id="clear-table" disabled'));
assert.ok(html.includes('aria-disabled="true"'));
assert.ok(html.includes('src="seating.js"'));
assert.ok(html.indexOf('src="seating.js"') < html.indexOf('src="app.js"'));
assert.ok(html.includes('id="clear-note"'));
assert.ok(html.includes('id="seat-count"'));
assert.ok(html.includes('min="2" max="12"'));

assert.ok(app.includes("function clearTable()"));
assert.ok(app.includes("function syncClearControl()"));
assert.ok(app.includes('$("clear-table").addEventListener("click", clearTable)'));
assert.ok(app.includes("btn.disabled = !ready"));
assert.ok(app.includes('saveJson("athenaeum.seated", state.seated)'));
assert.ok(app.includes("dropSittingPlace()"));
assert.ok(app.includes("state.undo = null"));
assert.ok(!/clearTable[\s\S]{0,400}Store\.remove/.test(app));
assert.ok(!app.includes("docket/archive"));

assert.ok(/\.table-head\s*\{[^}]*display:\s*flex/.test(css));
assert.ok(/button\s*\{[^}]*min-height:\s*44px/.test(css));
assert.ok(/#clear-table\s*\{\s*width:\s*100%;\s*\}/.test(css) || css.includes("#clear-table { width: 100%; }"));
assert.ok(css.includes("html[data-theme=\"dark\"]"));
assert.ok(readme.includes("Clear the table empties every seated chair"));

catalog.tables.forEach((table) => {
  assert.strictEqual(table.limits.min, 2, table.id);
  assert.strictEqual(table.limits.hardMax, 12, table.id);
});

["index.html", "app.js", "seating.js", "styles.css", "README.md", "test/seating.test.js"].forEach((file) => {
  assert.ok(!fs.readFileSync(path.join(root, file), "utf8").includes(forbidden), file);
});

console.log("seating clear-table checks passed");
