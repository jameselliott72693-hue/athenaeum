(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.AthenaeumRooms = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const STORE_KEY = "athenaeum.rooms";
  const BRING_KEY = "athenaeum.rooms.bring";
  const STORE_VERSION = 1;

  function namedRooms(tables) {
    return (tables || []).filter((table) => table && !table.open);
  }

  function openTable(tables) {
    return (tables || []).find((table) => table && table.open) || null;
  }

  function roomById(tables, id) {
    return namedRooms(tables).find((table) => table.id === id) || null;
  }

  function thinkersInRoom(table, thinkers) {
    if (!table || table.open) return [];
    const ids = Array.isArray(table.thinkers) ? table.thinkers : [];
    const byId = Object.fromEntries((thinkers || []).map((thinker) => [thinker.id, thinker]));
    return ids.map((id) => byId[id]).filter(Boolean);
  }

  function storyText(story) {
    if (!story) return "";
    const title = String(story.title || "").trim();
    const text = String(story.text || "").trim();
    if (text.length >= 3) return text;
    return title;
  }

  function usableStories(stories) {
    return (stories || []).filter((story) => storyText(story).length >= 3);
  }

  function emptyScore() {
    return { idle: true, score: 0, speaks: false, tier: null, hits: 0, matches: [], topics: [] };
  }

  function evidenceOf(match) {
    const entry = (match && match.entry) || {};
    const verbatim = !!(entry.verbatim || entry.fromText);
    return {
      work: entry.work || "",
      loc: entry.loc || "",
      url: entry.url || "",
      topics: (match && match.hitTopics) || entry.topics || [],
      score: (match && match.score) || 0,
      verbatim,
      fromText: !!entry.fromText,
      kind: entry.fromText ? "From the full text" : (entry.verbatim ? "Quotation" : "Summary"),
      claim: entry.claim || "",
      quoted: verbatim
    };
  }

  function uniqueEvidence(rows) {
    const seen = new Set();
    const out = [];
    (rows || []).forEach((row) => {
      const key = `${row.work}||${row.loc}||${row.claim}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push(row);
    });
    return out;
  }

  function wordIn(blob, word) {
    return new RegExp("\\b" + String(word).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b").test(String(blob || "").toLowerCase());
  }

  function distinctiveWords(text) {
    const stop = new Set("a an the of to and or in on for with by from that this it is be as at into over than not no its his her their our your should would could may might must will shall about against under between what who when where which how ever they them take ask whether have has been was were are".split(" "));
    const generic = new Set("importance shared society social people human moral compass good life man men city state thing things make made public order common just only really very more most such every become require near ground".split(" "));
    return [...new Set(String(text || "").toLowerCase().match(/[a-z]{4,}/g) || [])].filter((w) => !stop.has(w) && !generic.has(w));
  }

  function matchOnPoint(match, text, rel) {
    const entry = (match && match.entry) || {};
    const blob = `${entry.claim || ""} ${entry.bears || ""}`;
    const topics = [];
    const lexicon = (rel && rel.lexicon) || {};
    Object.keys(lexicon).forEach((topic) => {
      if ((lexicon[topic] || []).some((key) => wordIn(text, key))) topics.push(topic);
    });
    const hitTopics = ((match && match.hitTopics) || []).filter((topic) => topics.includes(topic));
    const cardTopics = (entry.topics || []).filter((topic) => topics.includes(topic));
    const hits = distinctiveWords(text).filter((word) => wordIn(blob, word));
    if ((match && match.lexical || []).length) return true;
    if (entry.fromText) {
      if (topics.length) return hitTopics.length > 0 && (distinctiveWords(text).length === 0 || hits.length >= 2);
      return hits.length >= 2;
    }
    if (hitTopics.length || cardTopics.length) return true;
    if (topics.length) return hits.length >= 1;
    return hits.length >= 2;
  }

  function keepOnPoint(scored, text, rel) {
    if (!scored || scored.idle) return scored;
    const matches = (scored.matches || []).filter((match) => matchOnPoint(match, text, rel));
    const score = matches.reduce((n, match) => n + (match.score || 0), 0);
    const speakMin = (rel && rel.speakMin) || 4;
    const highMin = (rel && rel.highMin) || 28;
    const lowMax = (rel && rel.lowMax) || 2;
    let tier = "mid";
    if (score >= highMin) tier = "high";
    else if (score <= lowMax) tier = "low";
    return {
      idle: false,
      score,
      speaks: score >= speakMin && matches.length > 0,
      tier,
      hits: matches.length,
      matches,
      topics: scored.topics || []
    };
  }

  function scoreThinkerOnStories(thinker, stories, rel, judge) {
    const list = usableStories(stories);
    const scoreOne = typeof judge === "function" ? judge : null;
    if (!thinker || !list.length || !scoreOne) {
      return {
        id: thinker && thinker.id,
        name: thinker && thinker.name,
        idle: true,
        overall: 0,
        mean: 0,
        speaks: false,
        speaksOn: 0,
        sitOut: true,
        perStory: [],
        topics: [],
        evidence: []
      };
    }
    const perStory = list.map((story) => {
      const text = storyText(story);
      const scored = keepOnPoint(scoreOne(thinker, text, rel) || emptyScore(), text, rel);
      const matches = scored.matches || [];
      return {
        storyId: story.id || "",
        title: story.title || "",
        text,
        score: scored.score || 0,
        speaks: !!scored.speaks,
        tier: scored.tier || null,
        hits: scored.hits || matches.length,
        topics: scored.topics || [],
        matches,
        evidence: matches.slice().sort((a, b) => {
          const at = (a.hitTopics || []).length;
          const bt = (b.hitTopics || []).length;
          if (bt !== at) return bt - at;
          const ac = a.entry && a.entry.fromText ? 1 : 0;
          const bc = b.entry && b.entry.fromText ? 1 : 0;
          if (ac !== bc) return ac - bc;
          return (b.score || 0) - (a.score || 0);
        }).slice(0, 4).map(evidenceOf)
      };
    });
    const overall = perStory.reduce((n, row) => n + row.score, 0);
    const speaksOn = perStory.filter((row) => row.speaks).length;
    const speaks = speaksOn > 0;
    const topics = [];
    perStory.forEach((row) => {
      (row.topics || []).forEach((topic) => {
        if (!topics.includes(topic)) topics.push(topic);
      });
    });
    const evidence = uniqueEvidence(perStory.flatMap((row) => row.evidence)).slice(0, 8);
    return {
      id: thinker.id,
      name: thinker.name,
      idle: false,
      overall,
      mean: list.length ? overall / list.length : 0,
      speaks,
      speaksOn,
      sitOut: !speaks,
      perStory,
      topics,
      evidence
    };
  }

  function compareRank(a, b) {
    if (b.speaks !== a.speaks) return Number(b.speaks) - Number(a.speaks);
    if (b.speaksOn !== a.speaksOn) return b.speaksOn - a.speaksOn;
    if (b.overall !== a.overall) return b.overall - a.overall;
    return String(a.name || a.id).localeCompare(String(b.name || b.id));
  }

  function rankRoom(opts) {
    const table = opts.table;
    const thinkers = thinkersInRoom(table, opts.thinkers);
    const stories = usableStories(opts.stories);
    const rel = opts.relevance;
    const judge = opts.judge;
    const ranked = thinkers
      .map((thinker) => {
        const scored = scoreThinkerOnStories(thinker, stories, rel, judge);
        return Object.assign({ thinker }, scored);
      })
      .sort(compareRank);
    const speakers = ranked.filter((row) => row.speaks);
    const sitOuts = ranked.filter((row) => row.sitOut);
    return {
      roomId: table && table.id,
      roomName: table && table.name,
      tradition: table && table.tradition,
      stories: stories.map((story) => ({ id: story.id, title: story.title, text: storyText(story) })),
      ranked,
      speakers,
      sitOuts,
      optimal: speakers[0] || null,
      runnerUp: speakers[1] || null,
      empty: !stories.length,
      noneSpeak: stories.length > 0 && speakers.length === 0
    };
  }

  function rankAllRooms(opts) {
    const rooms = namedRooms(opts.tables);
    const rankings = {};
    rooms.forEach((table) => {
      rankings[table.id] = rankRoom({
        table,
        thinkers: opts.thinkers,
        stories: opts.stories,
        relevance: opts.relevance,
        judge: opts.judge
      });
    });
    return rankings;
  }

  function pickForRoom(roomId, picks, ranking) {
    const pick = picks && picks[roomId];
    if (!pick || pick.action === "skip") return { action: "skip", thinkerId: null };
    if (pick.action === "override" && pick.thinkerId) {
      return { action: "override", thinkerId: pick.thinkerId };
    }
    if (pick.action === "accept") {
      const optimal = ranking && ranking.optimal;
      return { action: "accept", thinkerId: optimal ? optimal.id : null };
    }
    return { action: "skip", thinkerId: null };
  }

  function nextAvailable(ranking, taken) {
    const rows = (ranking && ranking.ranked) || [];
    return rows.find((row) => row.speaks && !taken.has(row.id)) || null;
  }

  function assembleSeating(opts) {
    const tables = opts.tables || [];
    const mixed = openTable(tables);
    const limits = (mixed && mixed.limits) || { min: 2, hardMax: 12 };
    const rooms = namedRooms(tables);
    const picks = opts.picks || {};
    const rankings = opts.rankings || {};
    const keepRoom = opts.keepRoom || {};
    const chosen = [];
    const skipped = [];
    const silent = [];

    rooms.forEach((room) => {
      const ranking = rankings[room.id];
      const pick = pickForRoom(room.id, picks, ranking);
      if (pick.action === "skip" || !pick.thinkerId) {
        if (pick.action !== "skip" && ranking && ranking.noneSpeak) silent.push(room.id);
        skipped.push(room.id);
        return;
      }
      const roster = Array.isArray(room.thinkers) ? room.thinkers : [];
      if (!roster.includes(pick.thinkerId)) {
        skipped.push(room.id);
        return;
      }
      chosen.push({
        roomId: room.id,
        roomName: room.name,
        thinkerId: pick.thinkerId,
        action: pick.action
      });
    });

    const taken = new Set();
    const seated = [];
    const conflicts = [];
    const replacements = [];

    chosen.forEach((row) => {
      if (!taken.has(row.thinkerId)) {
        taken.add(row.thinkerId);
        seated.push(row);
        return;
      }
      const kept = seated.find((item) => item.thinkerId === row.thinkerId);
      const prefer = keepRoom[row.thinkerId];
      let loser = row;
      let winner = kept;
      if (prefer && kept && prefer === row.roomId) {
        winner = row;
        loser = kept;
        const idx = seated.findIndex((item) => item.roomId === kept.roomId);
        if (idx >= 0) seated[idx] = row;
      }
      const ranking = rankings[loser.roomId];
      const runner = nextAvailable(ranking, taken);
      conflicts.push({
        thinkerId: row.thinkerId,
        keptRoom: winner.roomId,
        otherRoom: loser.roomId,
        runnerUp: runner ? runner.id : null
      });
      if (runner) {
        taken.add(runner.id);
        const replacement = {
          roomId: loser.roomId,
          roomName: loser.roomName,
          thinkerId: runner.id,
          action: "runner-up",
          replaced: loser.thinkerId
        };
        if (prefer && kept && prefer === row.roomId) {
          const idx = seated.findIndex((item) => item.roomId === loser.roomId);
          if (idx >= 0) seated[idx] = replacement;
          else seated.push(replacement);
        } else {
          seated.push(replacement);
        }
        replacements.push(replacement);
      }
    });

    const ids = seated.map((row) => row.thinkerId);
    if (ids.length < limits.min) {
      return {
        ok: false,
        ids,
        tableId: mixed ? mixed.id : "mixed",
        seated,
        skipped,
        silent,
        conflicts,
        replacements,
        message: `Seat at least ${limits.min} chairs from the rooms. Accept a representative in another room, or keep a runner-up where two rooms chose the same chair.`
      };
    }
    if (ids.length > limits.hardMax) {
      return {
        ok: false,
        ids,
        tableId: mixed ? mixed.id : "mixed",
        seated,
        skipped,
        silent,
        conflicts,
        replacements,
        message: `The open table seats ${limits.hardMax} at most. Skip a room before bringing these chairs.`
      };
    }
    return {
      ok: true,
      ids,
      tableId: mixed ? mixed.id : "mixed",
      seated,
      skipped,
      silent,
      conflicts,
      replacements,
      message: ""
    };
  }

  function promptFromStories(stories) {
    const texts = usableStories(stories).map(storyText);
    if (!texts.length) return { topic: "", brief: "" };
    const first = texts[0];
    const topic = first.length <= 180 ? first : `${first.slice(0, 177)}…`;
    const briefParts = [];
    if (first.length > 180) briefParts.push(first);
    texts.slice(1).forEach((text) => briefParts.push(text));
    return { topic, brief: briefParts.join("\n\n") };
  }

  function seatingPlan(opts) {
    const assembled = assembleSeating(opts);
    const prompt = promptFromStories(opts.stories);
    return Object.assign({}, assembled, prompt);
  }

  function emptyState() {
    return { version: STORE_VERSION, stories: [], picks: {}, keepRoom: {} };
  }

  function loadState(storage) {
    if (!storage || typeof storage.getItem !== "function") return emptyState();
    try {
      const raw = storage.getItem(STORE_KEY);
      if (!raw) return emptyState();
      const data = JSON.parse(raw);
      if (!data || data.version !== STORE_VERSION) return emptyState();
      return {
        version: STORE_VERSION,
        stories: Array.isArray(data.stories) ? data.stories : [],
        picks: data.picks && typeof data.picks === "object" ? data.picks : {},
        keepRoom: data.keepRoom && typeof data.keepRoom === "object" ? data.keepRoom : {}
      };
    } catch (err) {
      return emptyState();
    }
  }

  function saveState(storage, state) {
    if (!storage || typeof storage.setItem !== "function") return false;
    try {
      storage.setItem(STORE_KEY, JSON.stringify({
        version: STORE_VERSION,
        stories: (state && state.stories) || [],
        picks: (state && state.picks) || {},
        keepRoom: (state && state.keepRoom) || {}
      }));
      return true;
    } catch (err) {
      return false;
    }
  }

  function writeBring(storage, plan) {
    if (!storage || typeof storage.setItem !== "function" || !plan || !plan.ok) return false;
    try {
      storage.setItem(BRING_KEY, JSON.stringify({
        ids: plan.ids,
        tableId: plan.tableId || "mixed",
        topic: plan.topic || "",
        brief: plan.brief || ""
      }));
      return true;
    } catch (err) {
      return false;
    }
  }

  function readBring(storage) {
    if (!storage || typeof storage.getItem !== "function") return null;
    try {
      const raw = storage.getItem(BRING_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.ids)) return null;
      return data;
    } catch (err) {
      return null;
    }
  }

  function clearBring(storage) {
    if (!storage || typeof storage.removeItem !== "function") return false;
    try {
      storage.removeItem(BRING_KEY);
      return true;
    } catch (err) {
      return false;
    }
  }

  function newStoryId() {
    return `story-${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 8)}`;
  }

  return {
    STORE_KEY,
    BRING_KEY,
    namedRooms,
    openTable,
    roomById,
    thinkersInRoom,
    storyText,
    usableStories,
    evidenceOf,
    matchOnPoint,
    keepOnPoint,
    scoreThinkerOnStories,
    rankRoom,
    rankAllRooms,
    assembleSeating,
    promptFromStories,
    seatingPlan,
    emptyState,
    loadState,
    saveState,
    writeBring,
    readBring,
    clearBring,
    newStoryId
  };
});
