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

  // Every recipe on one list, by book then title (for browsing a list with no
  // search words).
  function listRecipes(index, list) {
    return index.filter((row) => inList(row, list)).sort((a, b) =>
      norm(a.cookbook).localeCompare(norm(b.cookbook)) ||
      norm(a.title).localeCompare(norm(b.title)));
  }

  // opts.list ("favorite", "made" or "want") searches only inside that list.
  function searchRecipes(index, query, opts) {
    const includeKeywords = !!(opts && opts.includeKeywords);
    const list = opts && opts.list;
    const terms = norm(query).split(/\s+/).filter(Boolean);
    if (terms.length === 0) return [];
    const pool = list ? index.filter((row) => inList(row, list)) : index;
    // A word matches if its letters are in the text, or a form of it is a
    // whole word there ("cheese" finds "Cheesy", see wordFits).
    const found = (text, t) => text.includes(t) || hasWord(text, t);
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
      if (terms.every((x) => hasWord(t, x))) return 0;
      if (terms.every((x) => t.includes(x))) return 1;
      const hay = t + " " + norm(extraTerms(row).join(" "));
      return terms.every((x) => hasWord(hay, x)) ? 2 : 3;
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

  // Does word `w` count as the search word `p`? The same word, a plural
  // (eggs, tomatoes, berries), or a describing form cookbook authors use:
  // lemony, herby, tomatoey, peanutty (doubled letter), garlicky, cheesy and
  // smoky (the "e" dropped). Other words that only start with it don't count:
  // "eggplant", "eggless", "peanutbutter".
  function wordFits(w, p) {
    if (w === p) return true;
    if (!w.startsWith(p)) {
      // cheese -> cheesy, smoke -> smoky, berry -> berries
      if (p.endsWith("e") && w === p.slice(0, -1) + "y") return true;
      if (p.endsWith("y") && w === p.slice(0, -1) + "ies") return true;
      return false;
    }
    const rest = w.slice(p.length);
    const lastLetter = p[p.length - 1];
    return ["s", "es", "y", "ey", "ies"].includes(rest) ||
      rest === lastLetter + "y" ||            // peanutty
      (lastLetter === "c" && rest === "ky");  // garlicky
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

  const api = { flattenRecipes, searchRecipes, listRecipes, inList, LISTS, extraTerms, _norm: norm };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    global.CookingSearch = api;
  }
})(typeof self !== "undefined" ? self : this);
