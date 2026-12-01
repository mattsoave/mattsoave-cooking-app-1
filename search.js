// Pure search logic, no DOM. Works in the browser (attaches to window) and in
// Node (module.exports) so it can be unit-tested. This is the single seam:
// swap substring matching for fuzzy search, or add chapter/cookbook filters,
// and only this file changes.
(function (global) {
  "use strict";

  // Flatten the nested cookbook data into a flat list of recipe rows that the
  // UI and the search both work from.
  //
  // Dedupe is per-cookbook, keyed by (title + page): an index page lists the
  // same recipe under many categories, so collapse those to one row and merge
  // the keywords. The same title in a DIFFERENT cookbook stays a separate row -
  // showing which cookbook(s) a recipe is in is the whole point of the app.
  function flattenRecipes(data) {
    const cookbooks = (data && data.cookbooks) || [];
    const rows = [];
    const seen = new Map();
    for (const cb of cookbooks) {
      for (const r of cb.recipes || []) {
        const title = r.title || "";
        const page = r.page != null ? r.page : null;
        const keywords = Array.isArray(r.keywords) ? r.keywords.slice() : [];
        const key = (cb.id || cb.title) + "\u0000" + norm(title) + "\u0000" + String(page);
        if (seen.has(key)) {
          const existing = seen.get(key);
          for (const k of keywords) {
            if (!existing.keywords.includes(k)) existing.keywords.push(k);
          }
          if (!existing.chapter && r.chapter) existing.chapter = r.chapter;
          continue;
        }
        const row = {
          title: title,
          page: page, // number or a range string like "112-114"
          chapter: r.chapter || null,
          keywords: keywords, // from index pages; not searched yet (see searchRecipes)
          cookbook: cb.title || "",
          author: cb.author || null,
          cookbookId: cb.id || null,
          source: cb.source || null // "toc" | "index"
        };
        seen.set(key, row);
        rows.push(row);
      }
    }
    return rows;
  }

  // Normalize for matching: lowercase, strip accents, collapse whitespace.
  function norm(s) {
    return (s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim();
  }

  // Everything besides the title that the keyword toggle searches: the index
  // keywords plus Matt's own ingredients and keywords (row.mine, set by app.js
  // from notes.js). Notes text isn't searched.
  function extraTerms(row) {
    const mine = row.mine || {};
    return [].concat(row.keywords || [], mine.ingredients || [], mine.keywords || []);
  }

  // Split a query into words; every word must match (AND).
  // By default we only match the recipe TITLE. With opts.includeKeywords, a word
  // may also match the recipe's keywords (the index categories/ingredients), so
  // "tomato" can surface recipes that list tomato as an ingredient even when the
  // title doesn't say it. Keywords are already carried on every row by
  // flattenRecipes, so this is the only place that changes.
  // The users' lists: "favorite", "made", "want" (fields on row.mine).
  const LISTS = ["favorite", "made", "want"];
  function inList(row, list) {
    return !!(row.mine && row.mine[list]);
  }

  // Hidden recipes (row.mine.hidden) stay out of search and lists unless
  // opts.includeHidden is set.
  function visible(row, opts) {
    return !(row.mine && row.mine.hidden) || !!(opts && opts.includeHidden);
  }

  // Every recipe on one list, by book then title (for browsing a list with no
  // search words).
  function listRecipes(index, list, opts) {
    return index.filter((row) => inList(row, list) && visible(row, opts)).sort((a, b) =>
      norm(a.cookbook).localeCompare(norm(b.cookbook)) ||
      norm(a.title).localeCompare(norm(b.title)));
  }

  // opts.list ("favorite", "made" or "want") searches only inside that list.
  // opts.includeHidden also searches recipes marked hidden.
  function searchRecipes(index, query, opts) {
    const includeKeywords = !!(opts && opts.includeKeywords);
    const list = opts && opts.list;
    const terms = norm(query).split(/\s+/).filter(Boolean);
    if (terms.length === 0) return [];
    const pool = index.filter((row) => (!list || inList(row, list)) && visible(row, opts));
    const found = matchesTerm;
    const results = pool.filter((row) => {
      const title = norm(row.title);
      if (terms.every((t) => found(title, t))) return true;
      if (!includeKeywords) return false;
      const hay = title + " " + norm(extraTerms(row).join(" "));
      return terms.every((t) => found(hay, t));
    });
    // Rank, in tiers:
    //   0  every word is a whole word in the title ("egg" in "Fancy French
    //      Egg Salad" or "Jammy Eggs", not "Eggplant" or "Veggies")
    //   1  the title contains every word, some only inside longer words
    //   2  keyword-only matches where every word is a whole keyword word
    //   3  other keyword-only matches
    // Inside each tier: favorites first (row.mine.favorite, set by app.js),
    // then titles that start with the query, then alphabetical. So a favorite
    // eggplant recipe sits above other eggplant recipes, but below every egg
    // recipe.
    const fav = (row) => (row.mine && row.mine.favorite ? 0 : 1);
    const q = norm(query);
    function tier(row) {
      const t = norm(row.title);
      if (terms.every((x) => wholeTerm(t, x))) return 0;
      if (terms.every((x) => t.includes(x))) return 1;
      const hay = t + " " + norm(extraTerms(row).join(" "));
      return terms.every((x) => wholeTerm(hay, x)) ? 2 : 3;
    }
    const starts = (row) => (norm(row.title).startsWith(q) ? 0 : 1);
    const tiers = new Map(results.map((row) => [row, tier(row)]));
    results.sort((a, b) =>
      (tiers.get(a) - tiers.get(b)) ||
      (fav(a) - fav(b)) ||
      (starts(a) - starts(b)) ||
      norm(a.title).localeCompare(norm(b.title)));
    return results;
  }

  // Words that mean the same food: other spellings, nicknames cookbook authors
  // use in titles, and names from other countries. Searching any one finds the
  // others too, but only as a whole word, so "sal" (salad) never matches
  // "salsa" or "salt". Add a group here when a title uses a name nobody would
  // search for. Write each word in its singular form.
  const SAME = [
    ["chile", "chili", "chilli"],
    ["yogurt", "yoghurt", "yog"],
    ["cucumber", "cuke"],
    ["mozzarella", "mozz"],
    ["anchovy", "chovy"],          // 'Chovies
    ["pepper", "pepp"],            // Jammy Pepps
    ["broccoli", "brocco"],        // Low & Slow Brocco Rabe
    ["celery", "cel"],             // Ants on a Log Cel Sal
    ["salad", "sal"],              // The Cae Sal
    ["caesar", "cae"],
    ["parmesan", "parm"],          // Parmy Frico
    ["kielbasa", "k-bas"],         // K-bas & Cabbage Soup
    ["vegetable", "veggie"],
    ["shrimp", "prawn"],
    ["chickpea", "garbanzo"],
    ["eggplant", "aubergine"],
    ["zucchini", "courgette"],
    ["scallion", "green onion", "spring onion"]
  ];
  const sameAs = new Map();
  for (const group of SAME) for (const w of group) sameAs.set(w, group);

  // What a typed word could be the plural of: "eggs" -> egg, "berries" ->
  // berry, "tomatoes" -> tomato, "leaves" -> leaf.
  function baseForms(p) {
    const out = [p];
    if (p.length > 4 && p.endsWith("ies")) out.push(p.slice(0, -3) + "y");
    if (p.length > 4 && p.endsWith("ves")) out.push(p.slice(0, -3) + "f", p.slice(0, -3) + "fe");
    if (p.length > 3 && p.endsWith("es")) out.push(p.slice(0, -2));
    if (p.length > 3 && p.endsWith("s") && !p.endsWith("ss")) out.push(p.slice(0, -1));
    return out;
  }

  // Every word a typed word stands for: itself, what it's a plural of, and
  // their other names from SAME.
  const altCache = new Map();
  function alternatives(term) {
    if (altCache.has(term)) return altCache.get(term);
    const out = new Set();
    for (const b of baseForms(term)) {
      out.add(b);
      for (const w of sameAs.get(b) || []) out.add(w);
    }
    const list = [...out];
    altCache.set(term, list);
    return list;
  }

  // Is the typed word in this text as a whole word, in any of its forms?
  function wholeTerm(text, term) {
    return alternatives(term).some((a) => hasWord(text, a));
  }

  // Does the typed word match this text at all? Its letters anywhere in the
  // text, or any of its forms as a whole word ("cheese" finds "Cheesy",
  // "eggs" finds "Egg Salad", "chile" finds "Chili Crisp").
  function matchesTerm(text, term) {
    return text.includes(term) || wholeTerm(text, term);
  }

  // Does word `w` count as the search word `p`? The same word, a plural
  // (eggs, tomatoes, berries, leaves), a describing form cookbook authors use
  // (lemony, herby, tomatoey, peanutty, garlicky, cheesy, smoky), or an "-ed"
  // form (salted, spiced, charred, curried). Other words that only start with
  // it don't count: "eggplant", "eggless", "peanutbutter".
  function wordFits(w, p) {
    if (w === p) return true;
    if (!w.startsWith(p)) {
      const stem1 = p.slice(0, -1), stem2 = p.slice(0, -2);
      if (p.endsWith("e") && w === stem1 + "y") return true;                      // cheese -> cheesy
      if (p.endsWith("y") && (w === stem1 + "ies" || w === stem1 + "ied")) return true; // berries, curried
      if (p.endsWith("f") && w === stem1 + "ves") return true;                    // leaf -> leaves
      if (p.endsWith("fe") && w === stem2 + "ves") return true;                   // knife -> knives
      return false;
    }
    const rest = w.slice(p.length);
    const lastLetter = p[p.length - 1];
    return ["s", "es", "y", "ey", "ies", "ed"].includes(rest) ||
      (lastLetter === "e" && rest === "d") ||       // spice -> spiced
      rest === lastLetter + "y" ||                  // peanutty
      rest === lastLetter + "ed" ||                 // char -> charred
      (lastLetter === "c" && rest === "ky");        // garlicky
  }

  // Is `term` a whole word in `text` (both normalized)? See wordFits for
  // which endings count. "egg" is a word in "jammy eggs" but not in
  // "eggplant" or "veggies".
  function hasWord(text, term) {
    const words = text.split(/[^a-z0-9]+/).filter(Boolean);
    const parts = term.split(/[^a-z0-9]+/).filter(Boolean);
    if (!parts.length) return text.includes(term);
    // A term with punctuation inside ("piri-piri") must match its words in a row.
    for (let i = 0; i + parts.length <= words.length; i++) {
      let ok = true;
      for (let j = 0; j < parts.length; j++) {
        const w = words[i + j], p = parts[j];
        const last = j === parts.length - 1;
        if (!(last ? wordFits(w, p) : w === p)) { ok = false; break; }
      }
      if (ok) return true;
    }
    return false;
  }

  // Random order that stays the same for a given seed. Each recipe's place
  // comes from a hash of the seed and the recipe (book + title), so a recipe
  // keeps its relative place across searches until the seed changes.
  function hash(str) {
    let h = 2166136261; // FNV-1a, 32-bit
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function shuffled(rows, seed) {
    const s = String(seed);
    const keyed = rows.map((row) => [hash(`${s}\u0000${row.cookbookId}::${row.title}`), row]);
    keyed.sort((a, b) => a[0] - b[0] || norm(a[1].title).localeCompare(norm(b[1].title)));
    return keyed.map((k) => k[1]);
  }

  const api = { flattenRecipes, searchRecipes, listRecipes, inList, visible, shuffled, LISTS, extraTerms, matchesTerm, SAME, _norm: norm };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    global.CookingSearch = api;
  }
})(typeof self !== "undefined" ? self : this);
