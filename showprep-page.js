(function () {
  const D = window.AthenaeumDocket;
  const E = window.AthenaeumEncounters;
  const R = window.AthenaeumRatings;
  const S = window.AthenaeumShowPrep;
  const $ = (id) => document.getElementById(id);

  function applyTheme(theme) {
    const dark = theme === "dark";
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    const button = $("theme");
    if (!button) return;
    button.textContent = dark ? "Light" : "Dark";
    button.setAttribute("aria-pressed", dark ? "true" : "false");
    try { localStorage.setItem("athenaeum.theme", dark ? "dark" : "light"); } catch (err) { /* ignore */ }
  }

  function query() {
    return S.sheetQuery(window.location);
  }

  function backHref(date, id) {
    if (!date) return "docket.html";
    const hash = id ? "#sitting-" + id : "";
    return D.placeUrl ? D.placeUrl(date, hash) : ("docket.html?night=" + encodeURIComponent(date) + hash);
  }

  function toolsHtml(date, id, ready) {
    const printBtn = ready
      ? `<button type="button" id="show-prep-print">Print / Save as PDF</button>`
      : "";
    return `<div class="show-prep-tools">
      <a class="tap-target" href="${escapeAttr(backHref(date, id))}">Back to the sitting</a>
      ${printBtn}
    </div>`;
  }

  function escapeAttr(text) {
    return D.escapeAttr(text);
  }

  function paint(html, date, id, ready, title) {
    const host = $("show-prep");
    if (!host) return;
    host.removeAttribute("aria-busy");
    document.title = title || "Show prep · The Athenaeum";
    host.innerHTML = toolsHtml(date, id, ready) + html;
    const printBtn = $("show-prep-print");
    if (printBtn) printBtn.addEventListener("click", () => window.print());
  }

  function paintError(message, date, id) {
    paint(
      `<div class="show-prep-error"><h1>Show prep</h1><p class="err" role="alert">${D.escapeText(message)}</p></div>`,
      date,
      id,
      false,
      "Show prep · The Athenaeum"
    );
  }

  async function loadJson(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error("missing " + url);
    return response.json();
  }

  async function boot() {
    const theme = (() => { try { return localStorage.getItem("athenaeum.theme"); } catch (err) { return null; } })();
    const prefer = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    applyTheme(theme === "dark" || theme === "light" ? theme : prefer);
    const themeBtn = $("theme");
    if (themeBtn) {
      themeBtn.addEventListener("click", () => {
        applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
      });
    }

    const asked = query();
    if (!asked.night || !asked.sitting || S.isExcludedDate(asked.night)) {
      paintError("This night is not on the docket.", asked.night, asked.sitting);
      return;
    }

    const [index, archive] = await Promise.all([
      loadJson("docket/index.json"),
      loadJson("docket/archive.json").catch(() => ({ nights: [] }))
    ]);
    const openable = D.openableNights(index.nights || [], (archive && archive.nights) || []);
    const entry = openable.find((night) => night.date === asked.night);
    if (!entry || !entry.file) {
      paintError("This night is not on the docket.", asked.night, asked.sitting);
      return;
    }

    const [night, report, encountersRaw, mapRaw, ratingsState] = await Promise.all([
      loadJson("docket/" + entry.file),
      entry.report ? loadJson("docket/" + entry.report).catch(() => null) : Promise.resolve(null),
      loadJson("data/encounters.json").catch(() => null),
      loadJson("data/encounter-map.json").catch(() => null),
      Promise.resolve(R ? R.load(window.localStorage) : null)
    ]);

    const sitting = S.sittingFromNight(night, asked.sitting);
    if (!sitting) {
      paintError("This sitting is not on that night.", asked.night, asked.sitting);
      return;
    }

    const catalog = encountersRaw && E && E.normalizeCatalog ? E.normalizeCatalog(encountersRaw) : encountersRaw;
    const sheet = S.buildSheet({
      night: night,
      sitting: sitting,
      report: report,
      catalog: catalog,
      map: mapRaw,
      ratingsState: ratingsState
    });
    if (sheet.error) {
      paintError(sheet.message, asked.night, asked.sitting);
      return;
    }
    const title = (sheet.question ? sheet.question : "Show prep") + " · Show prep";
    paint(S.sheetHtml(sheet), asked.night, asked.sitting, true, title);
  }

  function start() {
    document.body.classList.add("show-prep-page");
    boot().catch((err) => {
      const host = $("show-prep");
      if (host) {
        host.removeAttribute("aria-busy");
        host.innerHTML = `<p class="err" role="alert">The show-prep sheet could not be loaded. Open this page through the site, not as a loose file.</p>`;
      }
      console.error(err);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
