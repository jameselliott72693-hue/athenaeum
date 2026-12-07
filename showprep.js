(function (root, factory) {
  const docket = typeof require === "function" ? require("./docket.js") : root.AthenaeumDocket;
  const encounters = typeof require === "function" ? require("./encounters.js") : root.AthenaeumEncounters;
  const ratings = typeof require === "function" ? require("./ratings.js") : root.AthenaeumRatings;
  const api = factory(docket, encounters, ratings);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AthenaeumShowPrep = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (D, E, R) {
  const EXCLUDED_DATES = { "2026-10-27": 1, "2026-10-28": 1, "2026-11-18": 1 };
  const PAIR_TYPES = ["film", "song", "poem"];
  const TYPE_LABELS = { film: "Film", song: "Song", poem: "Poem" };

  function isExcludedDate(date) {
    return !!EXCLUDED_DATES[String(date || "")];
  }

  function nightDate(date) {
    const text = String(date || "");
    return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
  }

  function sittingId(id) {
    const text = String(id || "");
    return /^[A-Za-z0-9-]+$/.test(text) ? text : "";
  }

  function sheetQuery(location) {
    const search = location && location.search != null ? location.search : "";
    const params = new URLSearchParams(search);
    return {
      night: nightDate(params.get("night")),
      sitting: sittingId(params.get("sitting"))
    };
  }

  function sheetUrl(date, id) {
    const day = nightDate(date);
    const sit = sittingId(id);
    if (!day || !sit) return "";
    return "showprep.html?night=" + encodeURIComponent(day) + "&sitting=" + encodeURIComponent(sit);
  }

  function sittingFromNight(night, id) {
    const wanted = sittingId(id);
    if (!night || !wanted) return null;
    return (night.sittings || []).find((sitting) => sitting && sittingId(sitting.id) === wanted) || null;
  }

  function storyForSitting(report, id) {
    const wanted = sittingId(id);
    if (!report || !wanted) return null;
    const sections = report.sections || [];
    for (let i = 0; i < sections.length; i++) {
      const stories = sections[i].stories || [];
      for (let j = 0; j < stories.length; j++) {
        if (stories[j] && stories[j].sitting_id === wanted) return stories[j];
      }
    }
    return null;
  }

  function plainText(value) {
    if (value == null) return "";
    if (typeof value === "string") return value.replace(/\s+/g, " ").trim();
    if (typeof value === "object" && value.text != null) return String(value.text).replace(/\s+/g, " ").trim();
    return String(value).replace(/\s+/g, " ").trim();
  }

  function firstSentences(text, maxSentences, maxChars) {
    const body = plainText(text);
    if (!body) return "";
    const limit = Number.isFinite(maxChars) ? maxChars : 320;
    const cap = Number.isFinite(maxSentences) ? maxSentences : 2;
    const marked = body
      .replace(/\b(Mr|Mrs|Ms|Dr|St|No|Nos|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|Gen|Col|Rev|vs|etc|vol|Vol|pp|cf|al)\./g, "$1\u2024")
      .replace(/\b([A-Z])\./g, "$1\u2024");
    const parts = [];
    const re = /[^.!?]+(?:[.!?]+|$)/g;
    let match;
    while ((match = re.exec(marked)) && parts.length < cap) {
      const next = match[0].replace(/\u2024/g, ".").trim();
      if (!next) continue;
      if (parts.length && parts.join(" ").length + 1 + next.length > limit) break;
      parts.push(next);
    }
    let out = parts.join(" ");
    if (!out) out = body;
    if (out.length > limit) {
      out = out.slice(0, limit).replace(/\s+\S*$/, "").trim();
      if (out && !/[.!?…]$/.test(out)) out += "…";
    }
    return out;
  }

  function hookText(sitting) {
    const setup = sitting && sitting.setup ? plainText(sitting.setup) : "";
    const opening = sitting && sitting.moderator && sitting.moderator.opening
      ? plainText(sitting.moderator.opening)
      : "";
    return firstSentences(setup || opening, 2, 320);
  }

  function chairSummary(chair) {
    if (!chair) return "";
    const modern = D && D.plainModern ? D.plainModern(chair.modern_read) : String(chair.modern_read || "").replace(/[“”"]/g, "").trim();
    if (modern) return modern;
    const turns = chair.turn || [];
    const first = turns[0] ? plainText(turns[0]) : "";
    return firstSentences(first.replace(/[“”"]/g, ""), 2, 240);
  }

  function quoteKey(quote) {
    return quote && quote.id ? String(quote.id) : (quote && quote.text ? String(quote.text) : "");
  }

  function verifiedQuotes(sitting) {
    const out = [];
    const seen = {};
    function add(quote) {
      if (!quote || quote.verified !== true) return;
      const text = plainText(quote.text);
      if (!text) return;
      const key = quoteKey(quote) || text;
      if (seen[key]) return;
      seen[key] = true;
      out.push({
        id: quote.id || "",
        text: text,
        author: quote.author || quote.speaker || "",
        speaker: quote.speaker || "",
        work: quote.work || "",
        location: quote.location || "",
        edition: quote.edition || "",
        source_url: quote.source_url || "",
        archived: quote.archived || ""
      });
    }
    (sitting && sitting.quotes ? sitting.quotes : []).forEach(add);
    ((sitting && sitting.chairs) || []).forEach((chair) => {
      if (chair && chair.paraphrase_only) return;
      (chair.quotes || []).forEach(add);
    });
    return out;
  }

  function finishClause(text) {
    const body = plainText(text);
    if (!body) return "";
    return /[.!?]$/.test(body) ? body : body + ".";
  }

  function discussionQuestions(sitting) {
    const questions = [];
    const seen = {};
    function push(text) {
      const body = plainText(text);
      if (!body || seen[body]) return;
      seen[body] = true;
      questions.push(body);
    }
    if (sitting && sitting.question) push(sitting.question);
    const briefing = (sitting && sitting.briefing) || {};
    if (briefing.split) {
      push("The chairs split over this: " + finishClause(briefing.split) + " What is the strongest point on each side?");
    }
    if (briefing.agreed) {
      push("They agreed that " + finishClause(briefing.agreed) + " What follows from that agreement, and what still depends on where they split?");
    }
    if (questions.length < 2 && sitting && sitting.question) {
      push("What is at stake in this question, and what would a fair hearing of each chair require?");
    }
    if (questions.length < 3) {
      push("If you closed the sitting in your own words, what would you leave standing, and what would you push back on?");
    }
    return questions.slice(0, 3);
  }

  function preferredPairType(date, id) {
    const key = String(date || "") + "/" + String(id || "");
    let hash = 0;
    for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
    return PAIR_TYPES[hash % PAIR_TYPES.length];
  }

  function pickPairing(catalog, themes, date, id) {
    if (!E || !E.worksFor) return null;
    const wanted = preferredPairType(date, id);
    const typed = E.worksFor(catalog, themes, wanted, 1);
    if (typed && typed[0]) return typed[0];
    const any = E.worksFor(catalog, themes, "", 1);
    return (any && any[0]) || null;
  }

  function themesFor(sitting, date, map) {
    if (E && E.themesForSitting) return E.themesForSitting(sitting, date, map);
    return (sitting && sitting.themes) || [];
  }

  function newsContext(report, sitting) {
    const story = storyForSitting(report, sitting && sitting.id);
    if (!story) return null;
    const sources = (story.sources || []).map((source) => {
      if (!source || !source.name) return null;
      const url = D && D.httpUrl ? D.httpUrl(source.url) : (source.url || "");
      if (!url) return null;
      const archived = D && D.httpUrl ? D.httpUrl(source.archived) : (source.archived || "");
      return { name: String(source.name), url: url, archived: archived || "" };
    }).filter(Boolean);
    if (!plainText(story.summary) && !plainText(story.headline) && !sources.length) return null;
    return {
      headline: plainText(story.headline),
      summary: plainText(story.summary),
      sources: sources
    };
  }

  function buildTake(date, sitting, ratingsState) {
    if (!R || !sitting) return null;
    const chairs = sitting.chairs || [];
    const state = ratingsState || R.emptyState();
    const rows = [];
    let found = false;
    chairs.forEach((chair) => {
      const id = R.responseId(date, sitting.id, chair && chair.name);
      const rating = id ? R.getRating(state, id) : { stars: 0, stance: "" };
      const empty = !rating || (!rating.stars && !rating.stance);
      if (!empty) found = true;
      rows.push({
        name: chair && chair.name ? String(chair.name) : "",
        stars: rating.stars || 0,
        stance: rating.stance || "",
        pushback: rating.stance === "disagree"
      });
    });
    if (!found) return null;
    return { rows: rows };
  }

  function segmentOutline(sitting) {
    const chairs = ((sitting && sitting.chairs) || []).map((chair) => ({
      name: chair && chair.name ? String(chair.name) : "",
      summary: chairSummary(chair)
    })).filter((row) => row.name);
    const briefing = (sitting && sitting.briefing) || {};
    const closing = sitting && sitting.moderator && sitting.moderator.closing
      ? firstSentences(plainText(sitting.moderator.closing), 2, 280)
      : "";
    return {
      question: (sitting && sitting.question) || "",
      chairs: chairs,
      agreed: plainText(briefing.agreed),
      split: plainText(briefing.split),
      closing: closing
    };
  }

  function errorSheet(code, message, date, id) {
    return {
      error: code,
      message: message,
      date: nightDate(date),
      sittingId: sittingId(id)
    };
  }

  function buildSheet(opts) {
    const options = opts || {};
    const night = options.night || null;
    const date = nightDate((night && night.date) || options.date);
    const id = sittingId(options.sittingId || (options.sitting && options.sitting.id));
    if (!date || isExcludedDate(date)) {
      return errorSheet("not-on-docket", "This night is not on the docket.", date, id);
    }
    const sitting = options.sitting || sittingFromNight(night, id);
    if (!sitting) {
      return errorSheet("missing-sitting", "This sitting is not on that night.", date, id);
    }
    const catalog = options.catalog || null;
    const map = options.map || null;
    const themes = themesFor(sitting, date, map);
    const pairingWork = pickPairing(catalog, themes, date, sitting.id);
    const pairing = pairingWork ? {
      id: pairingWork.id,
      type: pairingWork.type,
      typeLabel: TYPE_LABELS[pairingWork.type] || pairingWork.type,
      title: pairingWork.title,
      creator: pairingWork.creator,
      year: pairingWork.year,
      why: pairingWork.why,
      url: pairingWork.url
    } : null;
    return {
      error: "",
      date: date,
      dateLong: (night && (night.date_long || night.date)) || date,
      title: (night && night.title) || "The Athenaeum",
      sittingId: sittingId(sitting.id),
      section: sitting.section || "",
      number: sitting.number != null ? sitting.number : "",
      headline: sitting.headline || "",
      question: sitting.question || "",
      hook: hookText(sitting),
      segments: segmentOutline(sitting),
      quotes: verifiedQuotes(sitting),
      news: newsContext(options.report, sitting),
      discussion: discussionQuestions(sitting),
      pairing: pairing,
      themes: themes,
      yourTake: buildTake(date, sitting, options.ratingsState)
    };
  }

  function escapeText(text) {
    return D && D.escapeText ? D.escapeText(text) : String(text == null ? "" : text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function escapeAttr(text) {
    return D && D.escapeAttr ? D.escapeAttr(text) : escapeText(text).replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function httpUrl(url) {
    return D && D.httpUrl ? D.httpUrl(url) : (/^https?:\/\/\S+$/.test(String(url || "").trim()) ? String(url).trim() : "");
  }

  function sourceItem(source) {
    const href = httpUrl(source.url);
    const name = escapeText(source.name);
    const link = href
      ? `<a class="tap-target" href="${escapeAttr(href)}" target="_blank" rel="noopener">${name}</a>`
      : name;
    const archived = httpUrl(source.archived);
    const extra = archived
      ? ` <a class="tap-target source-archived" href="${escapeAttr(archived)}" target="_blank" rel="noopener">archived</a>`
      : "";
    const address = href ? `<span class="show-prep-url">${escapeText(href)}</span>` : "";
    return `<li>${link}${extra}${address ? " " + address : ""}</li>`;
  }

  function stanceLabel(stance) {
    if (stance === "concur") return "I concur";
    if (stance === "disagree") return "I disagree";
    return "";
  }

  function starsLabel(stars) {
    if (!stars) return "No star rating";
    return stars === 1 ? "1 star" : stars + " stars";
  }

  function sheetHtml(sheet) {
    if (!sheet || sheet.error) {
      const message = (sheet && sheet.message) || "This sitting could not be opened.";
      return `<div class="show-prep-error"><h1>Show prep</h1><p class="err" role="alert">${escapeText(message)}</p></div>`;
    }
    const kickerParts = ["The Athenaeum", "Show prep"];
    if (sheet.section) kickerParts.push(sheet.section + (sheet.number !== "" ? " · " + sheet.number : ""));
    const hook = sheet.hook
      ? `<section class="show-prep-section" aria-labelledby="show-prep-hook">
          <h2 id="show-prep-hook">Hook</h2>
          <p>${escapeText(sheet.hook)}</p>
        </section>`
      : "";
    const chairs = (sheet.segments.chairs || []).map((chair) => {
      const flag = chair.summary ? ` <span class="note-flag">Paraphrase, not a quotation.</span>` : "";
      const summary = chair.summary ? `<p>${escapeText(chair.summary)}</p>` : "";
      return `<li><p class="show-prep-chair-head"><strong>${escapeText(chair.name)}</strong>${flag}</p>${summary}</li>`;
    }).join("");
    const closeParts = [];
    if (sheet.segments.agreed) closeParts.push(`<p><strong>Agreed.</strong> ${escapeText(sheet.segments.agreed)}</p>`);
    if (sheet.segments.split) closeParts.push(`<p><strong>Split.</strong> ${escapeText(sheet.segments.split)}</p>`);
    if (!closeParts.length && sheet.segments.closing) closeParts.push(`<p>${escapeText(sheet.segments.closing)}</p>`);
    const segments = `<section class="show-prep-section" aria-labelledby="show-prep-outline">
      <h2 id="show-prep-outline">Segment outline</h2>
      ${sheet.segments.question ? `<p class="show-prep-lead"><strong>The question.</strong> ${escapeText(sheet.segments.question)}</p>` : ""}
      ${chairs ? `<ol class="show-prep-chairs">${chairs}</ol>` : ""}
      ${closeParts.length ? `<div class="show-prep-close"><h3>Where the table came out</h3>${closeParts.join("")}</div>` : ""}
    </section>`;
    const quotes = (sheet.quotes || []).map((quote) => {
      const who = quote.speaker || quote.author;
      const cite = [quote.author, quote.work, quote.location].filter(Boolean).join(", ");
      const href = httpUrl(quote.source_url);
      const archived = httpUrl(quote.archived);
      const source = href
        ? `<a class="tap-target" href="${escapeAttr(href)}" target="_blank" rel="noopener">${escapeText(cite || "Source")}</a>`
        : escapeText(cite);
      const arch = archived
        ? ` <a class="tap-target source-archived" href="${escapeAttr(archived)}" target="_blank" rel="noopener">archived</a>`
        : "";
      const speaker = who ? `<span class="show-prep-speaker">${escapeText(who)}</span>` : "";
      return `<figure class="show-prep-quote">
        <blockquote><p><q class="vq">${escapeText(quote.text)}</q></p></blockquote>
        <figcaption>${speaker}${speaker && (cite || href || arch) ? " · " : ""}${source}${arch}</figcaption>
      </figure>`;
    }).join("");
    const quotesSection = quotes
      ? `<section class="show-prep-section" aria-labelledby="show-prep-quotes">
          <h2 id="show-prep-quotes">Key quotes</h2>
          <p class="hint">A line in quotation marks is a verified verbatim public-domain passage, cited to its work and place.</p>
          ${quotes}
        </section>`
      : "";
    const news = sheet.news
      ? `<section class="show-prep-section" aria-labelledby="show-prep-news">
          <h2 id="show-prep-news">News context</h2>
          <p class="hint">News figures are context only.</p>
          ${sheet.news.headline ? `<p class="show-prep-lead">${escapeText(sheet.news.headline)}</p>` : ""}
          ${sheet.news.summary ? `<p>${escapeText(sheet.news.summary)}</p>` : ""}
          ${sheet.news.sources.length ? `<ul class="show-prep-sources">${sheet.news.sources.map(sourceItem).join("")}</ul>` : ""}
        </section>`
      : "";
    const discussion = (sheet.discussion || []).length
      ? `<section class="show-prep-section" aria-labelledby="show-prep-discussion">
          <h2 id="show-prep-discussion">Discussion questions</h2>
          <ol class="show-prep-discussion">${sheet.discussion.map((item) => `<li>${escapeText(item)}</li>`).join("")}</ol>
        </section>`
      : "";
    const pairing = sheet.pairing
      ? `<section class="show-prep-section" aria-labelledby="show-prep-pairing">
          <h2 id="show-prep-pairing">Pairing</h2>
          <p class="kicker">${escapeText(sheet.pairing.typeLabel)}</p>
          <p class="show-prep-lead"><strong>${escapeText(sheet.pairing.title)}</strong> <span class="meta">${escapeText([sheet.pairing.creator, sheet.pairing.year].filter(Boolean).join(" · "))}</span></p>
          ${sheet.pairing.why ? `<p>${escapeText(sheet.pairing.why)}</p>` : ""}
          ${httpUrl(sheet.pairing.url) ? `<p><a class="tap-target" href="${escapeAttr(httpUrl(sheet.pairing.url))}" target="_blank" rel="noopener">Open a source</a> <span class="show-prep-url">${escapeText(httpUrl(sheet.pairing.url))}</span></p>` : ""}
        </section>`
      : "";
    const takeRows = sheet.yourTake ? sheet.yourTake.rows.map((row) => {
      const bits = [starsLabel(row.stars)];
      const stance = stanceLabel(row.stance);
      if (stance) bits.push(stance);
      const flag = row.pushback
        ? ` <span class="show-prep-flag">Good segment to push back on.</span>`
        : "";
      return `<li><strong>${escapeText(row.name)}</strong> · ${escapeText(bits.join(" · "))}${flag}</li>`;
    }).join("") : "";
    const yourTake = sheet.yourTake
      ? `<section class="show-prep-section show-prep-take" aria-labelledby="show-prep-take">
          <h2 id="show-prep-take">Your take</h2>
          <p class="hint">These marks stay in this browser, on this device. A disagree is often the strongest place to press in a show.</p>
          <ul class="show-prep-take-list">${takeRows}</ul>
        </section>`
      : "";
    return `<article class="show-prep-sheet">
      <div class="show-prep-banner">
        <div class="show-prep-banner-row">
          <p class="kicker">${escapeText(kickerParts.join(" · "))}</p>
          <p class="meta">${escapeText(sheet.dateLong)}${sheet.date && sheet.date !== sheet.dateLong ? " · " + escapeText(sheet.date) : ""}</p>
        </div>
        ${sheet.headline ? `<p class="show-prep-headline">${escapeText(sheet.headline)}</p>` : ""}
        <h1>${escapeText(sheet.question || "Show prep")}</h1>
      </div>
      ${hook}
      ${segments}
      ${quotesSection}
      ${news}
      ${discussion}
      ${pairing}
      ${yourTake}
    </article>`;
  }

  return {
    isExcludedDate, sheetQuery, sheetUrl, sittingFromNight, storyForSitting,
    firstSentences, hookText, chairSummary, verifiedQuotes, discussionQuestions,
    preferredPairType, pickPairing, buildTake, buildSheet, sheetHtml
  };
});
