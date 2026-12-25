(function () {
  const Rooms = window.AthenaeumRooms;
  const Score = window.Athenaeum;
  const Books = window.AthenaeumBooks;
  const $ = (id) => document.getElementById(id);
  const state = {
    tables: [],
    thinkers: [],
    relevance: null,
    stories: [],
    picks: {},
    keepRoom: {},
    rankings: {},
    scoring: false,
    roomId: ""
  };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function applyTheme(next) {
    const dark = next === "dark";
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    const button = $("theme");
    if (button) {
      button.textContent = dark ? "Light" : "Dark";
      button.setAttribute("aria-pressed", dark ? "true" : "false");
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#14110e" : "#1c1712");
    try { localStorage.setItem("athenaeum.theme", dark ? "dark" : "light"); } catch (err) { /* ignore */ }
  }

  function persist() {
    Rooms.saveState(localStorage, {
      stories: state.stories,
      picks: state.picks,
      keepRoom: state.keepRoom
    });
  }

  function storyKey() {
    return Rooms.usableStories(state.stories).map((story) => story.id + ":" + Rooms.storyText(story)).join("|");
  }

  function persistRankings() {
    try {
      sessionStorage.setItem("athenaeum.rooms.rankings", JSON.stringify({
        key: storyKey(),
        rankings: state.rankings
      }));
    } catch (err) { /* ignore */ }
  }

  function restoreRankings() {
    try {
      const raw = sessionStorage.getItem("athenaeum.rooms.rankings");
      if (!raw) return;
      const data = JSON.parse(raw);
      if (!data || data.key !== storyKey() || !data.rankings) return;
      state.rankings = data.rankings;
    } catch (err) { /* ignore */ }
  }

  function byId(id) {
    return state.thinkers.find((thinker) => thinker.id === id);
  }

  function judge(thinker, text, rel) {
    const card = Score.scoreThinker(thinker, text, rel);
    if (!Books || !Books.ready(thinker.id)) return card;
    return Books.mergeScore(card, Books.rankedEntries(thinker.id, text, rel, 8), rel);
  }

  function readUrl() {
    const params = new URLSearchParams(location.search);
    state.roomId = params.get("id") || "";
  }

  function roomHref(id) {
    return "rooms.html?id=" + encodeURIComponent(id);
  }

  function evidenceHtml(rows) {
    if (!rows || !rows.length) return "<li>No passage on this shelf matches.</li>";
    return rows.map((row) => {
      const place = `${esc(row.work)}${row.loc ? ", " + esc(row.loc) : ""}`;
      if (row.quoted) {
        return `<li><span class="meta">${esc(row.kind)}.</span> ${place}: “${esc(row.claim)}”</li>`;
      }
      return `<li><span class="meta">Summary, not a quotation.</span> ${place}: ${esc(row.claim)}</li>`;
    }).join("");
  }

  function storyLabel(story, index) {
    const title = String(story.title || "").trim();
    if (title) return title;
    const text = Rooms.storyText(story);
    return text.length > 72 ? text.slice(0, 69) + "…" : (text || `Story ${index + 1}`);
  }

  function renderStories() {
    const host = $("story-list");
    if (!state.stories.length) {
      host.innerHTML = `<li class="empty">The queue is empty. Add a story, a discourse, or a question.</li>`;
      return;
    }
    host.innerHTML = state.stories.map((story, index) => {
      const text = Rooms.storyText(story);
      return `<li class="story-item">
        <div>
          <strong>${esc(storyLabel(story, index))}</strong>
          <p class="hint">${esc(text)}</p>
        </div>
        <button type="button" data-drop-story="${esc(story.id)}">Remove</button>
      </li>`;
    }).join("");
  }

  function pickLabel(roomId) {
    const pick = state.picks[roomId];
    const ranking = state.rankings[roomId];
    if (pick && pick.action === "skip") return "Skipped";
    if (!pick) return ranking && ranking.optimal ? `Recommended: ${ranking.optimal.name}` : (ranking && ranking.noneSpeak ? "No chair can speak" : "Not yet chosen");
    if (pick.action === "override") {
      const person = byId(pick.thinkerId);
      return person ? `Chosen: ${person.name}` : "Chosen";
    }
    if (pick.action === "accept" && ranking && ranking.optimal) return `Accepted: ${ranking.optimal.name}`;
    if (ranking && ranking.optimal) return `Recommended: ${ranking.optimal.name}`;
    if (ranking && ranking.noneSpeak) return "No chair can speak";
    return "Not yet chosen";
  }

  function renderOverview() {
    const host = $("room-cards");
    const rooms = Rooms.namedRooms(state.tables);
    host.innerHTML = rooms.map((room) => {
      const ranking = state.rankings[room.id];
      const n = Rooms.thinkersInRoom(room, state.thinkers).length;
      const optimal = ranking && ranking.optimal;
      const note = ranking
        ? (optimal ? `Optimal: ${optimal.name}` : (ranking.noneSpeak ? "Every chair sits out" : "Scored"))
        : `${n} chairs`;
      return `<a class="room-card" href="${esc(roomHref(room.id))}">
        <span class="kicker">${esc(room.tradition)}</span>
        <strong>${esc(room.name)}</strong>
        <span class="meta">${esc(room.blurb)}</span>
        <span class="room-card-foot">${esc(pickLabel(room.id))}</span>
      </a>`;
    }).join("");
  }

  function perStoryHtml(row) {
    return (row.perStory || []).map((story, index) => {
      const label = storyLabel({ title: story.title, text: story.text }, index);
      const speak = story.speaks ? "can speak" : "sits out";
      return `<li><strong>${esc(label)}</strong> · score ${esc(String(Math.round(story.score * 10) / 10))} · ${speak}</li>`;
    }).join("");
  }

  function renderOptimal(ranking) {
    const panel = $("optimal-panel");
    if (!ranking || ranking.empty) {
      panel.hidden = true;
      panel.innerHTML = "";
      return;
    }
    panel.hidden = false;
    if (!ranking.optimal) {
      panel.innerHTML = `<p class="kicker">Optimal thinker</p>
        <h3>No chair in this room can speak</h3>
        <p class="hint">Every chair sits out. The shelf has nothing on the submitted stories or discourses.</p>`;
      return;
    }
    const row = ranking.optimal;
    const person = row.thinker || byId(row.id);
    const pick = state.picks[ranking.roomId];
    const accepted = pick && pick.action === "accept";
    panel.innerHTML = `<p class="kicker">Optimal thinker</p>
      <div class="optimal-head">
        ${person ? `<img class="avatar" src="${esc(person.portrait)}" alt="" width="64" height="64" />` : ""}
        <div>
          <h3>${esc(row.name)}</h3>
          <p class="meta">Overall relevance ${esc(String(Math.round(row.overall * 10) / 10))} across ${row.perStory.length} submitted ${row.perStory.length === 1 ? "piece" : "pieces"} · speaks on ${row.speaksOn}</p>
          ${accepted ? `<p class="meta">Accepted for this room.</p>` : ""}
        </div>
      </div>
      <p class="hint">The ranking uses the same shelf scores as the reading room: curated cards, then passages from the public-domain books when the index is loaded.</p>
      <div class="row-btns">
        <button type="button" class="solid" data-accept="${esc(ranking.roomId)}">${accepted ? "Accepted" : `Accept ${esc(row.name)}`}</button>
        <button type="button" data-skip="${esc(ranking.roomId)}">Skip this room</button>
      </div>
      <p class="kicker">Per story</p>
      <ul class="room-breakdown">${perStoryHtml(row)}</ul>
      <p class="kicker">From this chair’s shelf</p>
      <ul class="room-evidence">${evidenceHtml(row.evidence)}</ul>`;
  }

  function renderRank(ranking) {
    const host = $("room-rank");
    if (!ranking) {
      host.innerHTML = `<p class="empty">Score this room to rank its chairs against the queue.</p>`;
      return;
    }
    if (ranking.empty) {
      host.innerHTML = `<p class="empty">Add a story or discourse before scoring.</p>`;
      return;
    }
    host.innerHTML = ranking.ranked.map((row, index) => {
      const person = row.thinker || byId(row.id);
      const optimal = ranking.optimal && ranking.optimal.id === row.id;
      const pick = state.picks[ranking.roomId];
      const chosen = pick && ((pick.action === "accept" && optimal) || (pick.action === "override" && pick.thinkerId === row.id));
      const sit = row.sitOut ? " sits-out" : "";
      const top = optimal ? " is-optimal" : "";
      return `<article class="rank-card${top}${sit}${chosen ? " is-chosen" : ""}">
        <div class="rank-card-head">
          <span class="rank-num">${index + 1}</span>
          ${person ? `<img class="avatar" src="${esc(person.portrait)}" alt="" width="48" height="48" />` : ""}
          <div>
            <strong>${esc(row.name)}</strong>
            <span class="meta">${row.sitOut ? "Sits out. Nothing on this shelf is on the point." : `Overall ${Math.round(row.overall * 10) / 10} · speaks on ${row.speaksOn} of ${row.perStory.length}`}</span>
          </div>
        </div>
        ${row.sitOut ? "" : `<ul class="room-breakdown">${perStoryHtml(row)}</ul>
        <details class="works"><summary>Matched works and passages</summary><ul>${evidenceHtml(row.evidence)}</ul></details>`}
        <div class="row-btns">
          ${row.sitOut ? "" : `<button type="button" data-override-room="${esc(ranking.roomId)}" data-override-thinker="${esc(row.id)}">Choose ${esc(row.name)}</button>`}
        </div>
      </article>`;
    }).join("");
  }

  function renderDetail() {
    const overview = $("rooms-overview");
    const detail = $("room-detail");
    const room = Rooms.roomById(state.tables, state.roomId);
    if (!room) {
      overview.hidden = false;
      detail.hidden = true;
      return;
    }
    overview.hidden = true;
    detail.hidden = false;
    $("room-kicker").textContent = room.tradition;
    $("room-heading").textContent = room.name;
    $("room-blurb").textContent = room.blurb;
    const ranking = state.rankings[room.id] || null;
    renderOptimal(ranking);
    renderRank(ranking);
  }

  function currentPlan() {
    return Rooms.seatingPlan({
      tables: state.tables,
      thinkers: state.thinkers,
      picks: state.picks,
      rankings: state.rankings,
      keepRoom: state.keepRoom,
      stories: state.stories
    });
  }

  function renderAssembly() {
    const host = $("assembly-list");
    const rooms = Rooms.namedRooms(state.tables);
    host.innerHTML = rooms.map((room) => {
      const ranking = state.rankings[room.id];
      const pick = state.picks[room.id] || { action: "skip" };
      const options = ranking
        ? ranking.ranked.filter((row) => row.speaks).map((row) =>
          `<option value="${esc(row.id)}"${pick.action === "override" && pick.thinkerId === row.id ? " selected" : ""}>${esc(row.name)}</option>`
        ).join("")
        : "";
      return `<div class="assembly-row">
        <div>
          <strong>${esc(room.name)}</strong>
          <span class="meta">${esc(pickLabel(room.id))}</span>
        </div>
        <div class="row-btns">
          <button type="button" data-accept="${esc(room.id)}" ${ranking && ranking.optimal ? "" : "disabled"}>Accept pick</button>
          <label class="visually-hidden" for="override-${esc(room.id)}">Override ${esc(room.name)}</label>
          <select id="override-${esc(room.id)}" data-override-select="${esc(room.id)}" ${options ? "" : "disabled"}>
            <option value="">Override…</option>
            ${options}
          </select>
          <button type="button" data-skip="${esc(room.id)}">Skip</button>
        </div>
      </div>`;
    }).join("");

    const plan = currentPlan();
    const note = $("assembly-note");
    const err = $("assembly-err");
    err.textContent = "";
    if (!Rooms.usableStories(state.stories).length) {
      note.textContent = "Add stories to the queue, score the rooms, then accept the chairs you want at the open table.";
    } else if (plan.conflicts && plan.conflicts.length) {
      const lines = plan.conflicts.map((conflict) => {
        const person = byId(conflict.thinkerId);
        const kept = Rooms.roomById(state.tables, conflict.keptRoom);
        const other = Rooms.roomById(state.tables, conflict.otherRoom);
        const runner = conflict.runnerUp ? byId(conflict.runnerUp) : null;
        const name = person ? person.name : conflict.thinkerId;
        const keptName = kept ? kept.name : conflict.keptRoom;
        const otherName = other ? other.name : conflict.otherRoom;
        if (runner) return `${name} was chosen in both ${keptName} and ${otherName}. ${keptName} keeps ${name}; ${otherName} seats ${runner.name}.`;
        return `${name} was chosen in both ${keptName} and ${otherName}. ${otherName} has no other chair who can speak, so that room adds no second chair.`;
      });
      note.textContent = lines.join(" ");
    } else if (plan.ok) {
      const names = plan.ids.map((id) => (byId(id) || {}).name || id).join(", ");
      note.textContent = `${plan.ids.length} chairs ready for the open table: ${names}.`;
    } else {
      note.textContent = plan.message || "";
    }
    $("bring-table").disabled = !plan.ok;
  }

  function render() {
    renderStories();
    renderOverview();
    renderDetail();
    renderAssembly();
  }

  async function scoreRooms(ids) {
    const stories = Rooms.usableStories(state.stories);
    const status = $("rooms-status");
    if (!stories.length) {
      status.textContent = "Add a story or discourse before scoring.";
      return;
    }
    state.scoring = true;
    status.textContent = "Checking the shelves…";
    status.setAttribute("aria-busy", "true");
    const thinkerIds = [];
    ids.forEach((id) => {
      const room = Rooms.roomById(state.tables, id);
      Rooms.thinkersInRoom(room, state.thinkers).forEach((thinker) => {
        if (!thinkerIds.includes(thinker.id)) thinkerIds.push(thinker.id);
      });
    });
    if (Books) {
      try { await Books.ensure(thinkerIds); } catch (err) { /* cards still answer */ }
    }
    ids.forEach((id) => {
      const room = Rooms.roomById(state.tables, id);
      if (!room) return;
      state.rankings[id] = Rooms.rankRoom({
        table: room,
        thinkers: state.thinkers,
        stories,
        relevance: state.relevance,
        judge
      });
    });
    state.scoring = false;
    status.removeAttribute("aria-busy");
    status.textContent = ids.length === 1 ? "This room is ranked from the queue." : "Every room is ranked from the queue.";
    persistRankings();
    render();
  }

  function addStory(title, text) {
    const story = {
      id: Rooms.newStoryId(),
      title: String(title || "").trim(),
      text: String(text || "").trim()
    };
    if (Rooms.storyText(story).length < 3) return false;
    state.stories.push(story);
    state.rankings = {};
    persist();
    persistRankings();
    render();
    return true;
  }

  async function readJson(url, required) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error("Could not load " + url);
      return await response.json();
    } catch (err) {
      if (required) throw err;
      return null;
    }
  }

  async function boot() {
    const catalog = await readJson("data/tables.json", true);
    state.tables = catalog.tables || [];
    state.relevance = catalog.relevance;
    const ids = Array.isArray(catalog.thinkers) ? catalog.thinkers : [];
    const loaded = await Promise.all(ids.map((id) => readJson(`data/thinkers/${id}.json`, false)));
    state.thinkers = loaded.filter((row) => row && row.id);
    const saved = Rooms.loadState(localStorage);
    state.stories = saved.stories;
    state.picks = saved.picks;
    state.keepRoom = saved.keepRoom;
    restoreRankings();
    readUrl();
    const theme = (() => { try { return localStorage.getItem("athenaeum.theme"); } catch (err) { return null; } })();
    const prefer = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    applyTheme(theme === "dark" || theme === "light" ? theme : prefer);
    $("theme").addEventListener("click", () => {
      applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
    });
    $("story-form").addEventListener("submit", (event) => {
      event.preventDefault();
      if (addStory($("story-title").value, $("story-text").value)) {
        $("story-title").value = "";
        $("story-text").value = "";
      } else {
        $("rooms-status").textContent = "Give the story a few more words.";
      }
    });
    $("story-clear").addEventListener("click", () => {
      state.stories = [];
      state.rankings = {};
      persist();
      persistRankings();
      render();
    });
    $("story-list").addEventListener("click", (event) => {
      const btn = event.target.closest("[data-drop-story]");
      if (!btn) return;
      state.stories = state.stories.filter((story) => story.id !== btn.dataset.dropStory);
      state.rankings = {};
      persist();
      persistRankings();
      render();
    });
    $("story-samples").addEventListener("click", (event) => {
      const btn = event.target.closest("[data-text]");
      if (!btn) return;
      addStory(btn.dataset.title, btn.dataset.text);
    });
    $("score-all").addEventListener("click", () => {
      scoreRooms(Rooms.namedRooms(state.tables).map((room) => room.id));
    });
    $("score-room").addEventListener("click", () => {
      if (state.roomId) scoreRooms([state.roomId]);
    });
    document.addEventListener("click", (event) => {
      const accept = event.target.closest("[data-accept]");
      if (accept) {
        const roomId = accept.dataset.accept;
        const ranking = state.rankings[roomId];
        if (!ranking || !ranking.optimal) return;
        state.picks[roomId] = { action: "accept", thinkerId: ranking.optimal.id };
        persist();
        render();
        return;
      }
      const skip = event.target.closest("[data-skip]");
      if (skip) {
        state.picks[skip.dataset.skip] = { action: "skip", thinkerId: null };
        persist();
        render();
        return;
      }
      const override = event.target.closest("[data-override-thinker]");
      if (override) {
        state.picks[override.dataset.overrideRoom] = {
          action: "override",
          thinkerId: override.dataset.overrideThinker
        };
        persist();
        render();
      }
    });
    $("assembly-list").addEventListener("change", (event) => {
      const select = event.target.closest("[data-override-select]");
      if (!select || !select.value) return;
      state.picks[select.dataset.overrideSelect] = { action: "override", thinkerId: select.value };
      persist();
      render();
    });
    $("bring-table").addEventListener("click", () => {
      const plan = currentPlan();
      if (!plan.ok) {
        $("assembly-err").textContent = plan.message;
        return;
      }
      Rooms.writeBring(localStorage, plan);
      location.href = "index.html?fromRooms=1";
    });
    render();
    if (Rooms.usableStories(state.stories).length) {
      const room = state.roomId && Rooms.roomById(state.tables, state.roomId);
      if (room && !state.rankings[room.id]) scoreRooms([room.id]);
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    boot().catch((err) => {
      const main = document.querySelector("main");
      if (main) main.insertAdjacentHTML("afterbegin", `<p class="err">The shelf could not be loaded. Open this page through the site, not as a loose file. ${esc(err && err.message)}</p>`);
    });
  });
})();
