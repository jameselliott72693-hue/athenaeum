(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AthenaeumRatings = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const STORAGE_KEY = "athenaeum:ratings";
  const VERSION = 1;
  const STANCES = { concur: 1, disagree: 1 };

  function escapeText(text) {
    return String(text == null ? "" : text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function escapeAttr(text) {
    return escapeText(text).replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function chairKey(name) {
    return String(name || "").trim().toLowerCase().replace(/\s+/g, " ");
  }

  function nightDate(date) {
    const text = String(date || "");
    return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
  }

  function sittingId(id) {
    const text = String(id || "");
    return /^[A-Za-z0-9-]+$/.test(text) ? text : "";
  }

  function responseId(date, sitting, name) {
    const day = nightDate(date);
    const sit = sittingId(sitting);
    const key = chairKey(name);
    if (!day || !sit || !key) return "";
    return day + "/" + sit + "/" + key;
  }

  function parseResponseId(id) {
    const text = String(id || "");
    const match = text.match(/^(\d{4}-\d{2}-\d{2})\/([A-Za-z0-9-]+)\/(.+)$/);
    if (!match) return null;
    const thinker = chairKey(match[3]);
    if (!thinker || thinker !== match[3]) return null;
    return { date: match[1], sittingId: match[2], thinker };
  }

  function clampStars(value) {
    const n = typeof value === "string" && /^[1-5]$/.test(value) ? Number(value) : value;
    if (!Number.isInteger(n) || n < 1 || n > 5) return 0;
    return n;
  }

  function normalizeStance(value) {
    const text = String(value || "");
    return STANCES[text] ? text : "";
  }

  function normalizeRating(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { stars: 0, stance: "" };
    }
    return {
      stars: clampStars(raw.stars),
      stance: normalizeStance(raw.stance)
    };
  }

  function isEmptyRating(rating) {
    return !rating || (!rating.stars && !rating.stance);
  }

  function emptyState() {
    return { version: VERSION, ratings: {} };
  }

  function parseState(text) {
    if (text == null || text === "") return emptyState();
    let raw;
    try {
      raw = typeof text === "string" ? JSON.parse(text) : text;
    } catch (err) {
      return emptyState();
    }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return emptyState();
    const ratings = {};
    const source = raw.ratings && typeof raw.ratings === "object" && !Array.isArray(raw.ratings) ? raw.ratings : {};
    Object.keys(source).forEach((id) => {
      if (!parseResponseId(id)) return;
      const rating = normalizeRating(source[id]);
      if (!isEmptyRating(rating)) ratings[id] = rating;
    });
    return { version: VERSION, ratings };
  }

  function load(storage) {
    try {
      if (!storage || typeof storage.getItem !== "function") return emptyState();
      return parseState(storage.getItem(STORAGE_KEY));
    } catch (err) {
      return emptyState();
    }
  }

  function save(storage, state) {
    try {
      if (!storage || typeof storage.setItem !== "function") return false;
      const next = parseState(state);
      storage.setItem(STORAGE_KEY, JSON.stringify(next));
      return true;
    } catch (err) {
      return false;
    }
  }

  function getRating(state, id) {
    if (!parseResponseId(id) || !state || !state.ratings) return { stars: 0, stance: "" };
    return normalizeRating(state.ratings[id]);
  }

  function writeRating(state, id, rating) {
    const parsed = parseResponseId(id);
    const base = state && typeof state === "object" ? state : emptyState();
    const ratings = Object.assign({}, base.ratings || {});
    if (!parsed) return { version: VERSION, ratings };
    const next = normalizeRating(rating);
    if (isEmptyRating(next)) delete ratings[id];
    else ratings[id] = next;
    return { version: VERSION, ratings };
  }

  function setStars(state, id, stars) {
    const current = getRating(state, id);
    return writeRating(state, id, { stars: clampStars(stars), stance: current.stance });
  }

  function toggleStars(state, id, stars) {
    const want = clampStars(stars);
    const current = getRating(state, id);
    if (!want) return writeRating(state, id, { stars: 0, stance: current.stance });
    return setStars(state, id, want === current.stars ? 0 : want);
  }

  function setStance(state, id, stance) {
    const current = getRating(state, id);
    return writeRating(state, id, { stars: current.stars, stance: normalizeStance(stance) });
  }

  function toggleStance(state, id, stance) {
    const want = normalizeStance(stance);
    const current = getRating(state, id);
    if (!want) return writeRating(state, id, { stars: current.stars, stance: "" });
    return setStance(state, id, want === current.stance ? "" : want);
  }

  function thinkerTally(state, name) {
    const key = chairKey(name);
    const out = { concur: 0, disagree: 0, starsSum: 0, starsCount: 0, average: 0 };
    if (!key || !state || !state.ratings) return out;
    Object.keys(state.ratings).forEach((id) => {
      const parsed = parseResponseId(id);
      if (!parsed || parsed.thinker !== key) return;
      const row = normalizeRating(state.ratings[id]);
      if (row.stance === "concur") out.concur += 1;
      else if (row.stance === "disagree") out.disagree += 1;
      if (row.stars) {
        out.starsSum += row.stars;
        out.starsCount += 1;
      }
    });
    out.average = out.starsCount ? out.starsSum / out.starsCount : 0;
    return out;
  }

  function allTallies(state) {
    const keys = {};
    if (state && state.ratings) {
      Object.keys(state.ratings).forEach((id) => {
        const parsed = parseResponseId(id);
        if (parsed) keys[parsed.thinker] = true;
      });
    }
    const out = {};
    Object.keys(keys).forEach((key) => {
      out[key] = thinkerTally(state, key);
    });
    return out;
  }

  function formatAverage(avg) {
    if (!Number.isFinite(avg)) return "";
    const rounded = Math.round(avg * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  }

  function tallyPhrase(tally) {
    if (!tally) return "";
    const hasStance = (tally.concur || 0) > 0 || (tally.disagree || 0) > 0;
    const hasStars = (tally.starsCount || 0) > 0;
    if (!hasStance && !hasStars) return "";
    const parts = ["Concur " + (tally.concur || 0), "Disagree " + (tally.disagree || 0)];
    if (hasStars) parts.push("Avg " + formatAverage(tally.average));
    return parts.join(" · ");
  }

  function statusText(rating) {
    const row = normalizeRating(rating);
    const parts = [];
    if (row.stars) parts.push(row.stars === 1 ? "1 star" : row.stars + " stars");
    if (row.stance === "concur") parts.push("I concur");
    else if (row.stance === "disagree") parts.push("I disagree");
    return parts.length ? parts.join(". ") + "." : "Rating cleared.";
  }

  function starLabel(n) {
    return n === 1 ? "1 star" : n + " stars";
  }

  function controlsHtml(id, name, rating) {
    const parsed = parseResponseId(id);
    if (!parsed) return "";
    const row = normalizeRating(rating);
    const key = parsed.thinker || chairKey(name);
    const stars = [1, 2, 3, 4, 5].map((n) => {
      const checked = row.stars === n;
      const filled = row.stars >= n && row.stars > 0;
      const cls = filled ? " class=\"is-filled\"" : "";
      return `<button type="button" role="radio" class="star-btn" data-stars="${n}" aria-label="${starLabel(n)}" aria-checked="${checked ? "true" : "false"}"${cls}>★</button>`;
    }).join("");
    const concur = row.stance === "concur";
    const disagree = row.stance === "disagree";
    return `<div class="response-rating" data-response-id="${escapeAttr(id)}" data-thinker="${escapeAttr(key)}">
      <p class="kicker">Your rating</p>
      <div class="star-rating" role="radiogroup" aria-label="Rate this response from 1 to 5 stars">${stars}</div>
      <div class="stance-toggles" role="group" aria-label="Do you concur or disagree with this response?">
        <button type="button" data-stance="concur" aria-pressed="${concur ? "true" : "false"}">I concur</button>
        <button type="button" data-stance="disagree" aria-pressed="${disagree ? "true" : "false"}">I disagree</button>
      </div>
      <p class="visually-hidden" role="status" data-rating-status>${escapeText(row.stars || row.stance ? statusText(row) : "")}</p>
    </div>`;
  }

  function paintControls(box, rating) {
    if (!box || typeof box.querySelectorAll !== "function") return;
    const row = normalizeRating(rating);
    box.querySelectorAll("[data-stars]").forEach((button) => {
      const n = clampStars(button.getAttribute("data-stars"));
      const checked = row.stars === n;
      const filled = row.stars >= n && row.stars > 0;
      button.setAttribute("aria-checked", checked ? "true" : "false");
      button.classList.toggle("is-filled", filled);
    });
    box.querySelectorAll("[data-stance]").forEach((button) => {
      const stance = normalizeStance(button.getAttribute("data-stance"));
      button.setAttribute("aria-pressed", row.stance === stance ? "true" : "false");
    });
    const status = box.querySelector("[data-rating-status]");
    if (status) status.textContent = row.stars || row.stance ? statusText(row) : "";
  }

  function hintHtml() {
    return `<p class="hint rating-storage-note">Your ratings stay in this browser, on this device.</p>`;
  }

  function tallySpan(name, phrase) {
    const key = chairKey(name);
    if (!key) return "";
    const text = String(phrase || "");
    const hidden = text ? "" : " hidden";
    return `<span class="thinker-tally" data-thinker-tally="${escapeAttr(key)}"${hidden}>${escapeText(text)}</span>`;
  }

  function bind(root, options) {
    options = options || {};
    const storage = options.storage;
    let state = options.state ? parseState(options.state) : load(storage);
    const onChange = options.onChange;

    function commit(next) {
      state = next;
      save(storage, state);
      if (typeof onChange === "function") onChange(state);
    }

    function refresh(box) {
      if (!box) return;
      const id = box.getAttribute("data-response-id");
      paintControls(box, getRating(state, id));
    }

    function onClick(event) {
      const target = event && event.target;
      if (!target || typeof target.closest !== "function") return;
      const star = target.closest("[data-stars]");
      const stanceBtn = target.closest("[data-stance]");
      const box = (star || stanceBtn) && target.closest(".response-rating[data-response-id]");
      if (!box) return;
      const id = box.getAttribute("data-response-id");
      if (!parseResponseId(id)) return;
      if (star) {
        commit(toggleStars(state, id, star.getAttribute("data-stars")));
        refresh(box);
        return;
      }
      if (stanceBtn) {
        commit(toggleStance(state, id, stanceBtn.getAttribute("data-stance")));
        refresh(box);
      }
    }

    function onKey(event) {
      const target = event && event.target;
      if (!target || typeof target.closest !== "function") return;
      const star = target.closest("[data-stars]");
      const box = star && target.closest(".response-rating[data-response-id]");
      if (!box) return;
      const key = event.key;
      const move = key === "ArrowRight" || key === "ArrowDown" || key === "ArrowLeft" || key === "ArrowUp" || key === "Home" || key === "End";
      if (!move) return;
      if (typeof event.preventDefault === "function") event.preventDefault();
      const id = box.getAttribute("data-response-id");
      const current = getRating(state, id).stars;
      let next;
      if (key === "Home") next = 1;
      else if (key === "End") next = 5;
      else if (key === "ArrowRight" || key === "ArrowDown") next = current ? Math.min(5, current + 1) : 1;
      else next = current ? Math.max(1, current - 1) : 5;
      commit(setStars(state, id, next));
      refresh(box);
      const button = box.querySelector("[data-stars=\"" + next + "\"]");
      if (button && typeof button.focus === "function") button.focus();
    }

    if (root && typeof root.addEventListener === "function") {
      root.addEventListener("click", onClick);
      root.addEventListener("keydown", onKey);
    }
    return {
      getState() { return state; },
      setState(next) { state = parseState(next); },
      unbind() {
        if (root && typeof root.removeEventListener === "function") {
          root.removeEventListener("click", onClick);
          root.removeEventListener("keydown", onKey);
        }
      }
    };
  }

  return {
    STORAGE_KEY, VERSION,
    chairKey, responseId, parseResponseId,
    normalizeRating, emptyState, parseState,
    load, save, getRating,
    setStars, toggleStars, setStance, toggleStance,
    thinkerTally, allTallies, tallyPhrase, formatAverage, statusText,
    controlsHtml, paintControls, hintHtml, tallySpan, bind,
    escapeText, escapeAttr
  };
});
