#!/usr/bin/env node
// Build one cookbook's recipe list from its raw index transcription.
//
//   node scripts/build-book.js <book-id>            build + print summary, write review.md
//   node scripts/build-book.js <book-id> --compare  also compare against data/recipes.json
//   node scripts/build-book.js <book-id> --write    replace the book in data/recipes.json
//
// Inputs (intake/<book-id>/):
//   book.json       { id, title, author?, source, groupBy? }
//                   groupBy "title" (default): one recipe per (title + page).
//                     For indexes that print a recipe under the same name everywhere.
//                   groupBy "page": one recipe per page span, title chosen from the
//                     entries that share it. For indexes that print a recipe under many
//                     names ("Kimchi" under Carbonara, "Kimchi Carbonara" under Bucatini).
//   index.tsv       one row per printed index line: photo, level, text, pages
//                   (level 0 = flush left, 1 = indented once, ...). A row with
//                   pages is an entry; a row without pages is a heading. Rows are
//                   transcribed exactly as printed, without the comma that separates
//                   the text from the page numbers.
//                   Optional when toc.tsv exists (a book with no index): the TOC
//                   alone gives the recipes, with no keywords.
//   overrides.json  decisions made during review:
//                     titles:     { "printed text": "corrected text" }  (applied before anything else)
//                                 a key "Heading › text" fixes only that sub-entry
//                     pageTitles: { "page": "title" | ["title", "title"] }  (groupBy page: pick or split)
//                     pages:      { "title": "page" }   corrected or display page
//                     add:        [ { chapter, title, page } ]  (with toc.tsv) recipes the TOC doesn't list
//                     keywords:   { "title": ["keyword", ...] }  extra keywords the index doesn't give
//                     pageShift:  { "from": 114, "by": -2 }  index pages printed off by a fixed amount
//                                 from some page on; shifts every index page >= from
//                     matchLowercase: true  (with toc.tsv) let lowercase index entries match a
//                                 TOC title, for an index that prints every recipe in lowercase
//                     indexPages: { "text" | "Heading › text": "pages" }  corrected pages for one
//                                 index line (as printed, before pageShift; not shifted)
//                     exclude:    [ "text or title", ... ]  non-recipes
//                     keep:       [ "text or title", ... ]  undo an automatic exclusion
//                     reviewed:   [ "flag key", ... ]       silence a flag after checking it
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const args = process.argv.slice(2);
const bookId = args.find((a) => !a.startsWith("--"));
const doCompare = args.includes("--compare");
const doWrite = args.includes("--write");

if (!bookId) {
  console.error("usage: node scripts/build-book.js <book-id> [--compare] [--write]");
  process.exit(1);
}

const dir = path.join(ROOT, "intake", bookId);
const book = readJson(path.join(dir, "book.json"));
const groupBy = book.groupBy || "title";
const overrides = Object.assign(
  { titles: {}, pageTitles: {}, pages: {}, keywords: {}, indexPages: {}, pageShift: null, exclude: [], excludeChapters: [], keep: [], reviewed: [] },
  fs.existsSync(path.join(dir, "overrides.json")) ? readJson(path.join(dir, "overrides.json")) : {}
);

// toc.tsv (optional): photo, chapter, title, page. One row per recipe the table
// of contents lists, with its start page. Titles are transcribed in normal case
// (TOCs are often all caps), using the index's spelling where it differs.
// When present, the TOC is the list of recipes and the source of titles; the
// index only adds keywords and the page span.
const tocPath = path.join(dir, "toc.tsv");
const hasToc = fs.existsSync(tocPath);
let tocCache = null;

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function norm(s) {
  return (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
}

function words(s) {
  return new Set(norm(s).match(/[a-z0-9]+/g) || []);
}

function isSubset(a, b) {
  for (const x of a) if (!b.has(x)) return false;
  return true;
}

// "19–21" -> "19-21". "68, 69–70, 71–73" -> "68-73": first page to last, per Matt.
// Short ranges are expanded ("102–4" is 102-104). A single page stays a number.
function parsePages(raw) {
  const s = (raw || "").replace(/[–—]/g, "-").trim();
  if (!s) return null;
  const nums = [];
  for (const part of s.split(",")) {
    const m = part.trim().match(/^(\d+)(?:-(\d+))?$/);
    if (!m) return undefined;
    nums.push(Number(m[1]));
    if (m[2]) {
      let b = m[2];
      if (b.length < m[1].length) b = m[1].slice(0, m[1].length - b.length) + b;
      nums.push(Number(b));
    }
  }
  const lo = Math.min(...nums);
  const hi = Math.max(...nums);
  return lo === hi ? lo : `${lo}-${hi}`;
}

// pageShift: "114–15, 124" with { from: 114, by: -2 } -> "112-113, 122".
// Short ranges are expanded first so the shift can't misread them.
function shiftPages(raw, shift) {
  const s = (raw || "").replace(/[–—]/g, "-").trim();
  if (!s || !shift) return raw;
  const out = [];
  for (const part of s.split(",")) {
    const m = part.trim().match(/^(\d+)(?:-(\d+))?$/);
    if (!m) return raw; // parsePages reports it
    let a = Number(m[1]);
    let b = m[2];
    if (b && b.length < m[1].length) b = m[1].slice(0, m[1].length - b.length) + b;
    b = b ? Number(b) : null;
    const sh = (n) => (n >= shift.from ? n + shift.by : n);
    out.push(b == null ? String(sh(a)) : `${sh(a)}-${sh(b)}`);
  }
  return out.join(", ");
}

// Headings become keywords: "Cheese. See also Parmesan; Pecorino" -> "cheese",
// "Artichoke(s)" -> "artichoke".
function cleanHeading(h) {
  return h.replace(/\.\s*see\b.*$/i, "").replace(/\((e?s)\)$/i, "").trim();
}

// ---- 1. Read rows ----------------------------------------------------------
const indexPath = path.join(dir, "index.tsv");
const hasIndex = fs.existsSync(indexPath);
if (!hasIndex && !hasToc) {
  console.error(`${bookId}: needs index.tsv, toc.tsv, or both.`);
  process.exit(1);
}
const lines = hasIndex ? fs.readFileSync(indexPath, "utf8").split(/\r?\n/) : ["photo\tlevel\ttext\tpages"];
const header = lines.shift().split("\t");
const col = (name) => header.indexOf(name);
const rows = [];
const errors = [];
const pageNotes = []; // indexPages / pageShift, reported under "Overrides applied"
let lastHeading = null;
let shiftedCount = 0;
lines.forEach((line, i) => {
  if (!line.trim()) return;
  const f = line.split("\t");
  const row = {
    line: i + 2, // 1-based, after header
    photo: f[col("photo")],
    level: Number(f[col("level")]),
    text: (f[col("text")] || "").trim(),
    pagesRaw: (f[col("pages")] || "").trim()
  };
  if (overrides.titles[row.text]) row.text = overrides.titles[row.text];
  if (row.level === 0) lastHeading = cleanHeading(row.text);
  const ipKey = row.level > 0 && lastHeading ? `${lastHeading} › ${row.text}` : null;
  const fixed = (ipKey && overrides.indexPages[ipKey]) || overrides.indexPages[row.text];
  if (fixed != null) {
    if (String(fixed) !== row.pagesRaw) pageNotes.push(`index pages: "${ipKey || row.text}" ${row.pagesRaw} -> ${fixed}`);
    row.pagesRaw = String(fixed);
  } else if (overrides.pageShift && row.pagesRaw) {
    const shifted = shiftPages(row.pagesRaw, overrides.pageShift);
    if (shifted !== row.pagesRaw) shiftedCount++;
    row.pagesRaw = shifted;
  }
  if (!Number.isInteger(row.level) || row.level < 0) errors.push(`line ${row.line}: bad level "${f[col("level")]}"`);
  if (!row.text) errors.push(`line ${row.line}: empty text`);
  if (row.pagesRaw && parsePages(row.pagesRaw) === undefined) errors.push(`line ${row.line}: can't read pages "${row.pagesRaw}"`);
  rows.push(row);
});
const titleOverridesUsed = Object.keys(overrides.titles).filter((t) =>
  lines.some((l) => l.split("\t")[col("text")] === t)
);

// Photos are taken in page order, so filenames must not go backwards.
for (let i = 1; i < rows.length; i++) {
  if (rows[i].photo < rows[i - 1].photo) {
    errors.push(`line ${rows[i].line}: photo ${rows[i].photo} sorts before the previous row's photo`);
  }
}

// ---- 2. Rebuild hierarchy ----------------------------------------------------
const flags = []; // { key, kind, message }
const info = [];
const stack = []; // stack[level] = heading text (cleaned)
const entries = [];
let prevLevel = -1;
rows.forEach((row, i) => {
  if (row.level > prevLevel + 1) {
    errors.push(`line ${row.line}: level jumps from ${prevLevel} to ${row.level} ("${row.text}")`);
  }
  // A sub-entry at the start of a new photo belongs to the last heading on the
  // previous photo. Note it so the carry-over is visible in review.
  if (i > 0 && row.photo !== rows[i - 1].photo && row.level > 0) {
    info.push(`"${stack.slice(0, row.level).join(" › ")}" carries over from ${rows[i - 1].photo} to ${row.photo}`);
  }
  stack.length = row.level;
  // titles can also be keyed "Heading › text", to fix one sub-entry without
  // touching other rows printed with the same text.
  const scopedKey = row.level > 0 ? `${stack[row.level - 1]} › ${row.text}` : null;
  if (scopedKey && overrides.titles[scopedKey]) {
    row.text = overrides.titles[scopedKey];
    titleOverridesUsed.push(scopedKey);
  }
  // A sub-heading only makes sense with its parent: "vinegar › white" is
  // "white vinegar", "beans › lima" is "lima beans". Keep the parent too.
  const keywords = stack.map((h, j) => (j === 0 ? h : `${h} ${stack[j - 1]}`).toLowerCase());
  const parent = stack[row.level - 1] || null;
  stack[row.level] = cleanHeading(row.text);
  prevLevel = row.level;
  const next = rows[i + 1];
  if (row.pagesRaw) {
    entries.push({ row, keywords, parent, hasChildren: !!(next && next.level > row.level) });
  }
});

// ---- 3. Drop non-recipes -----------------------------------------------------
const exclude = new Set(overrides.exclude.map(norm));
const keep = new Set(overrides.keep.map(norm));
const reviewed = new Set(overrides.reviewed);
const applied = titleOverridesUsed.map((t) => `title: "${t}" -> "${overrides.titles[t]}"`);
if (shiftedCount) applied.push(`page shift: ${shiftedCount} index lines with pages from ${overrides.pageShift.from} on moved by ${overrides.pageShift.by}`);
applied.push(...pageNotes);
const autoExcluded = [];

function addFlag(key, kind, message) {
  if (reviewed.has(key)) return;
  if (!flags.some((f) => f.key === key)) flags.push({ key, kind, message });
}

const NOTE_RE = /\b(notes? (on|about)|origins? of|creation of|cooking methods?|history of)\b/i;
const PERSON_RE = /^[A-Z][\p{L}'’-]+, [A-Z]\p{L}+$/u;

// With a TOC, matching against it decides what's a recipe, so these
// guesses aren't needed.
const recipeEntries = hasToc ? entries : entries.filter((e) => {
  const t = e.row.text;
  const full = e.parent ? `${e.parent} ${t}` : t;
  if (exclude.has(norm(t)) || exclude.has(norm(full))) {
    applied.push(`excluded: "${t}"`);
    return false;
  }
  if (keep.has(norm(t)) || keep.has(norm(full))) return true;
  let why = null;
  if (e.hasChildren) why = "a heading with its own page";
  else if (NOTE_RE.test(t)) why = "an essay or note";
  else if (PERSON_RE.test(t)) why = "a person's name";
  if (why) {
    autoExcluded.push(`"${e.parent ? e.parent + " › " : ""}${t}, ${e.row.pagesRaw}" (line ${e.row.line}): ${why}`);
    return false;
  }
  return true;
});

// ---- 4. Group into recipes ---------------------------------------------------
const RANK = { exact: 3, derived: 2, "maybe-inverted": 1, fragment: 0 };
const STOP = new Set(["and", "with", "the", "a", "of", "in", "or"]);
let recipes;
const derivedTitles = [];
const tocReport = { excluded: [], notInIndex: [], unmatched: [] };
if (hasToc) recipes = buildWithToc(recipeEntries);
else if (groupBy === "page") recipes = groupByPage(recipeEntries);
else recipes = groupByTitle(recipeEntries);

function readToc() {
  if (tocCache) return tocCache;
  const tl = fs.readFileSync(tocPath, "utf8").split(/\r?\n/);
  const th = tl.shift().split("\t");
  const c = (name) => th.indexOf(name);
  const out = [];
  tl.forEach((line, i) => {
    if (!line.trim()) return;
    const f = line.split("\t");
    const r = { line: i + 2, photo: f[c("photo")], chapter: (f[c("chapter")] || "").trim(), title: (f[c("title")] || "").trim(), page: Number(f[c("page")]) };
    if (!r.title) errors.push(`toc line ${r.line}: empty title`);
    if (!Number.isInteger(r.page)) errors.push(`toc line ${r.line}: can't read page "${f[c("page")]}"`);
    if (out.length && r.photo < out[out.length - 1].photo) errors.push(`toc line ${r.line}: photo ${r.photo} sorts before the previous row's photo`);
    out.push(r);
  });
  // overrides.add: recipes the TOC doesn't list on its own line (the five
  // kachumbers under "Kachumber (Salads!)"), as { chapter, title, page }.
  for (const a of overrides.add || []) {
    if (!a.title || !Number.isInteger(a.page)) errors.push(`overrides.add: needs a title and a whole-number page (${JSON.stringify(a)})`);
    out.push({ line: "add", photo: null, chapter: a.chapter || "", title: a.title, page: a.page });
    applied.push(`added: "${a.title}" p.${a.page}`);
  }
  tocCache = out;
  return out;
}

function spanHas(span, page) {
  const [lo, hi] = String(span).split("-").map(Number);
  return page >= lo && page <= (Number.isNaN(hi) || hi === undefined ? lo : hi);
}

function contentWords(s) {
  return new Set([...words(s)].filter((w) => !STOP.has(w)));
}

function buildWithToc(list) {
  const exChapters = new Set(overrides.excludeChapters.map(norm));
  const exTitles = new Set(overrides.exclude.map(norm));
  const toc = readToc();
  const recs = [];
  const excludedPages = new Set();
  for (const t of toc) {
    if (exChapters.has(norm(t.chapter)) || exTitles.has(norm(t.title))) {
      tocReport.excluded.push(`"${t.title}" p.${t.page} (${exChapters.has(norm(t.chapter)) ? `chapter "${t.chapter}"` : "excluded title"})`);
      excludedPages.add(t.page);
      continue;
    }
    recs.push({ title: t.title, tocPage: t.page, chapter: t.chapter || null, keywords: [], spans: new Map() });
  }

  // An entry printed with a TOC recipe's title (with or without the Greek or
  // other parenthetical name) belongs to that recipe whatever its page. If its
  // page span doesn't include the TOC page, the index has probably misprinted
  // the page, so flag it.
  const byTitle = new Map();
  for (const r of recs) {
    byTitle.set(norm(r.title), r);
    const bare = r.title.replace(/\s*\([^)]*\)\s*$/, "");
    if (bare !== r.title && !byTitle.has(norm(bare))) byTitle.set(norm(bare), r);
  }
  // Index entries printed with an excluded TOC title (a sauce, a stock) are
  // dropped outright, so they can't land on a recipe that shares their page.
  const excludedTitles = new Set(exTitles);
  for (const t of toc) {
    if (recs.some((r) => r.title === t.title)) continue;
    excludedTitles.add(norm(t.title));
    excludedTitles.add(norm(t.title.replace(/\s*\([^)]*\)\s*$/, "")));
  }
  const misprints = new Map();
  const rest = [];
  for (const e of list) {
    if (excludedTitles.has(norm(e.row.text))) continue;
    // A lowercase entry ("Sauces › yakisoba", "Korokke › about") is a note or
    // an ingredient, never a recipe title, even when its words match one.
    // matchLowercase: for an index that prints every recipe in lowercase.
    const r = !overrides.matchLowercase && /^[a-z]/.test(e.row.text) ? null : byTitle.get(norm(e.row.text));
    if (!r) { rest.push(e); continue; }
    const span = String(parsePages(e.row.pagesRaw));
    assign(r, e, span, true);
    if (!spanHas(span, r.tocPage)) {
      const k = `${norm(r.title)}\u0000${span}`;
      if (!misprints.has(k)) misprints.set(k, { r, span, lines: [] });
      misprints.get(k).lines.push(e.row.line);
    }
  }
  for (const { r, span, lines } of misprints.values()) {
    addFlag(`index-page:${norm(r.title)}:${span}`, "index page",
      `The index prints "${r.title}" at ${span} (lines ${lines.join(", ")}), but the TOC says p.${r.tocPage}. Using the TOC page.`);
  }

  // Group the remaining entries by page span, then give each group to the TOC
  // recipe(s) whose start page falls inside the span.
  const groups = new Map();
  for (const e of rest) {
    const span = String(parsePages(e.row.pagesRaw));
    if (!groups.has(span)) groups.set(span, []);
    groups.get(span).push(e);
  }
  // A line whose page groups belong to different recipes ("mushrooms, 38–39,
  // 58, 68, 123") collapses to a span covering many recipes, so below it lands
  // on one recipe or is dropped. The recipe each page group starts on also
  // gets the line's keywords. Pages and titles don't change.
  const spread = (m, already) => {
    const parts = m.row.pagesRaw.split(",").map((x) => x.trim()).filter(Boolean);
    if (parts.length < 2) return;
    // Groups a page apart are one recipe (a photo page and the recipe page,
    // "313, 314"), so merge them into blocks first.
    const blocks = [];
    for (const part of parts) {
      const [plo, phi] = String(parsePages(part)).split("-").map(Number);
      const ptop = Number.isNaN(phi) || phi === undefined ? plo : phi;
      const last = blocks[blocks.length - 1];
      if (last && plo <= last.hi + 1) last.hi = Math.max(last.hi, ptop);
      else blocks.push({ lo: plo, hi: ptop });
    }
    if (blocks.length < 2) return;
    for (const b of blocks) {
      if (already && already.tocPage >= b.lo && already.tocPage <= b.hi) continue;
      // Only when exactly one recipe starts on the block's first page: an
      // index span starts on its recipe's first page, and a page shared by
      // two recipes (a bowl and its dressing) can't say which one is meant.
      const starts = recs.filter((r) => r.tocPage === b.lo);
      if (starts.length !== 1) continue;
      const terms = ownTerms(m);
      if (m.row.level === 0 && m.row.text.includes(",")) terms.push(m.row.text.split(",")[0].trim().toLowerCase());
      mergeKeywords(starts[0], terms.filter((t) => !isSubset(words(t), words(starts[0].title))));
    }
  };
  for (const [span, members] of groups) {
    const [lo, hi] = span.split("-").map(Number).concat([Number(span)]).slice(0, 2);
    const top = Number.isNaN(hi) ? lo : hi;
    const cands = recs.filter((r) => r.tocPage >= lo && r.tocPage <= top);
    if (!cands.length) {
      let onlyExcluded = false;
      for (const p of excludedPages) if (p >= lo && p <= top) onlyExcluded = true;
      if (!onlyExcluded) {
        const texts = [...new Set(members.map((m) => (m.parent ? `${m.parent} › ` : "") + m.row.text))];
        tocReport.unmatched.push(`p.${span}: ${texts.map((t) => `"${t}"`).join(", ")}`);
      }
      for (const m of members) spread(m, null);
      continue;
    }
    for (const m of members) {
      // With more than one recipe in the span, the entry goes to the one whose
      // title shares the most words with the entry (and its heading).
      let target = cands[0];
      if (cands.length > 1) {
        const w = contentWords(`${m.parent || ""} ${m.row.text}`);
        let best = -1;
        for (const r of cands) {
          const score = [...contentWords(r.title)].filter((x) => w.has(x)).length;
          if (score > best) { best = score; target = r; }
        }
        // Shares no words with any of them ("Tenkasu › about, 117, 149"):
        // a note spanning several recipes, not part of one.
        if (best === 0) {
          tocReport.unmatched.push(`p.${span}: "${(m.parent ? `${m.parent} › ` : "") + m.row.text}" (spans several recipes, matches none by name)`);
          spread(m, null);
          continue;
        }
      }
      assign(target, m, span);
      if (cands.length > 1) spread(m, target);
    }
  }

  // An entry's keywords: its headings, plus its own text when it's a
  // flush-left lowercase ingredient line with no heading ("mushrooms, 38–39").
  function ownTerms(m) {
    const t = m.row.text;
    if (m.row.level === 0 && /^[a-z]/.test(t) && !t.includes(",")) return m.keywords.concat([cleanHeading(t).toLowerCase()]);
    return m.keywords;
  }
  function assign(target, m, span, titled) {
    // Lowercase entries are notes ("about", "cooking"): they add keywords but
    // don't decide the recipe's page span. With matchLowercase, one printed
    // with the recipe's title (`titled`) does.
    if (titled || !/^[a-z]/.test(m.row.text)) target.spans.set(span, (target.spans.get(span) || 0) + 1);
    mergeKeywords(target, m.keywords);
    mergeKeywords(target, ownTerms(m).slice(m.keywords.length).filter((t) => !isSubset(words(t), words(target.title))));
    // A flush-left entry printed under another name is indexed under its
    // first term ("Pine Nuts, Marinated, ..." is listed under "pine nuts").
    // Skip it when the title already contains every word.
    if (m.row.level === 0 && m.row.text.includes(",")) {
      const term = m.row.text.split(",")[0].replace(/["“”]/g, "").trim().toLowerCase();
      if (!isSubset(words(term), words(target.title))) mergeKeywords(target, [term]);
    }
    // A capitalized entry with its own name that isn't the title is a dish
    // inside the recipe ("Zaru Soba" in Cold Soba Variations, "Asparagus
    // Kaki-Age" in Kaki-Age Variations). Keep its name as a keyword.
    const bare = m.row.text.replace(/\s*\([^)]*\)/g, "");
    if (/^[A-Z"“]/.test(bare) && !bare.includes(",") && !isSubset(contentWords(bare), contentWords(target.title))) {
      mergeKeywords(target, [bare.replace(/["“”]/g, "").toLowerCase()]);
    }
  }

  for (const r of recs) {
    // The displayed page is the index span that includes the TOC page (the
    // most common one if there are several). If no index span includes it,
    // use the TOC page.
    const good = [...r.spans.entries()].filter(([s]) => spanHas(s, r.tocPage)).sort((a, b) => b[1] - a[1]);
    if (!r.spans.size && !hasIndex) {
      r.page = r.tocPage;
    } else if (!r.spans.size) {
      r.page = r.tocPage;
      tocReport.notInIndex.push(`"${r.title}" p.${r.tocPage}`);
      addFlag(`not-in-index:${norm(r.title)}`, "not in index", `"${r.title}" (TOC p.${r.tocPage}) matched no index entry, so it has no keywords and uses the TOC page.`);
    } else if (!good.length) {
      r.page = r.tocPage;
    } else {
      r.page = asPage(good[0][0]);
      if (good.length > 1) {
        addFlag(`spans:${norm(r.title)}`, "page spans", `"${r.title}" matched index entries with different page spans: ${good.map(([s, n]) => `${s} (${n})`).join(", ")}. Using ${good[0][0]}.`);
      }
    }
    if (overrides.pages[r.title] != null && String(overrides.pages[r.title]) !== String(r.page)) {
      applied.push(`page: "${r.title}" ${r.page} -> ${overrides.pages[r.title]}`);
      r.page = asPage(overrides.pages[r.title]);
    }
  }
  return recs;
}

function groupByTitle(list) {
  const byKey = new Map();
  for (const { row, keywords } of list) {
    const title = row.text;
    let page = parsePages(row.pagesRaw);
    if (overrides.pages[title] != null && String(overrides.pages[title]) !== String(page)) {
      applied.push(`page: "${title}" ${page} -> ${overrides.pages[title]}`);
      page = asPage(overrides.pages[title]);
    }
    const half = title.length / 2;
    if (Number.isInteger(half) && title.slice(0, half) === title.slice(half)) {
      addFlag(`doubled:${norm(title)}`, "typo?", `"${title}" is the same text twice (line ${row.line}).`);
    }
    const key = norm(title) + "\u0000" + String(page);
    if (!byKey.has(key)) byKey.set(key, { title, page, keywords: [] });
    mergeKeywords(byKey.get(key), keywords);
  }
  const out = [...byKey.values()];
  // Same title at different pages: a misprint in the index, or two recipes.
  const pagesByTitle = new Map();
  for (const r of out) {
    if (!pagesByTitle.has(norm(r.title))) pagesByTitle.set(norm(r.title), []);
    pagesByTitle.get(norm(r.title)).push(r.page);
  }
  for (const [t, pages] of pagesByTitle) {
    if (pages.length > 1) {
      const title = out.find((r) => norm(r.title) === t).title;
      addFlag(`title-pages:${t}`, "conflict", `"${title}" appears at different pages: ${pages.join(", ")}.`);
    }
  }
  flagSharedPages(out);
  return out;
}

// Turn one printed entry into a candidate title, using the book's conventions:
//   "with Squash, ..." under Campanelle   -> "Campanelle with Squash, ..."
//   "alla Vodka with ..." under Casarecce -> "Casarecce alla Vodka with ..."
//   "Mom's Mushroom Ragù with" under Cascatelli -> "Mom's Mushroom Ragù with Cascatelli"
//   "Clam Miso Sauce, Linguine with"      -> "Linguine with Clam Miso Sauce"
// quality: exact (printed as a whole title) > derived (built by a rule above)
//   > maybe-inverted (has a comma before any "with", like "Dal, Mac 'n'")
//   > fragment (one word under a heading, like "Kimchi" under Carbonara).
function candidate(e) {
  let t = e.row.text;
  let how = "exact";
  if (e.row.level > 0 && /^[a-z]/.test(t) && e.parent) {
    t = `${e.parent} ${t}`;
    how = "derived";
  }
  const inv = t.match(/^(.*), ([^,]+ with)$/);
  if (inv) {
    t = `${inv[2]} ${inv[1]}`;
    how = "derived";
  } else if (e.row.level > 0 && / with$/.test(t) && e.parent) {
    t = `${t} ${e.parent}`;
    how = "derived";
  }
  if (how === "exact") {
    const w = t.indexOf(" with ");
    const c = t.indexOf(", ");
    if (c >= 0 && (w < 0 || c < w)) how = "maybe-inverted";
    else if (e.row.level > 0 && !/\s/.test(t)) how = "fragment";
  }
  return { title: t, how, level: e.row.level };
}

function groupByPage(list) {
  const groups = new Map();
  for (const e of list) {
    const key = String(parsePages(e.row.pagesRaw));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ e, c: candidate(e) });
  }
  const out = [];
  for (const [page, members] of groups) {
    let titles;
    const forced = overrides.pageTitles[page];
    if (forced) {
      titles = Array.isArray(forced) ? forced : [forced];
      applied.push(`page ${page}: ${titles.map((t) => `"${t}"`).join(" + ")}`);
    } else {
      const counts = new Map();
      for (const m of members) counts.set(norm(m.c.title), (counts.get(norm(m.c.title)) || 0) + 1);
      const best = members
        .map((m, i) => ({ ...m.c, i, n: counts.get(norm(m.c.title)) }))
        .sort((a, b) =>
          RANK[b.how] - RANK[a.how] || b.n - a.n || (b.level === 0) - (a.level === 0) || b.title.length - a.title.length || a.i - b.i
        )[0];
      titles = [best.title];
      if (best.how === "derived") derivedTitles.push(`p.${page}: "${best.title}"`);
      if (RANK[best.how] < RANK.derived) {
        addFlag(`title:${page}`, "title?", `Page ${page}: best title found is "${best.title}" (${best.how}). Set pageTitles["${page}"] if it's wrong.`);
      }
      // Two titles that aren't word-for-word variants of each other are
      // probably two recipes on the same pages (or one recipe with two names).
      const bw = words(best.title);
      const others = [...new Map(members.filter((m) => m.c.how !== "fragment").map((m) => [norm(m.c.title), m.c.title])).values()]
        .filter((t) => { const w = words(t); return !isSubset(w, bw) && !isSubset(bw, w); });
      if (others.length) {
        addFlag(`page-titles:${page}`, "same page",
          `Page ${page} has titles that don't match: "${best.title}" and ${others.map((t) => `"${t}"`).join(", ")}. Two recipes, or one with two names? Set pageTitles["${page}"].`);
      }
    }
    // With more than one title on a page, each entry goes to the title that
    // shares the most words with it (and its heading).
    const recs = titles.map((title) => ({ title, page: asPage(page), keywords: [] }));
    for (const m of members) {
      const w = words(`${m.e.parent || ""} ${m.e.row.text}`);
      let target = recs[0];
      let bestScore = -1;
      for (const r of recs) {
        const score = [...words(r.title)].filter((x) => w.has(x)).length;
        if (score > bestScore) { bestScore = score; target = r; }
      }
      mergeKeywords(target, m.e.keywords);
      // A flush-left entry printed under another name is indexed under its
      // first term: "Clam Miso Sauce, Linguine with" is listed under "clam miso sauce".
      // Skip it when the title already contains every word.
      if (m.e.row.level === 0 && norm(m.e.row.text) !== norm(target.title) && m.e.row.text.includes(",")) {
        const term = m.e.row.text.split(",")[0].trim().toLowerCase();
        if (!isSubset(contentWords(term), contentWords(target.title))) mergeKeywords(target, [term]);
      }
    }
    for (const m of members) {
      // A flush-left entry that names something other than the title (a
      // component like "aïoli", an alternate name like "squid") is a keyword.
      const target = recs.length === 1 ? recs[0] : null;
      if (target && m.e.row.level === 0 && !m.e.hasChildren && !m.e.row.text.includes(",") && !isSubset(contentWords(m.e.row.text), contentWords(target.title))) {
        mergeKeywords(target, [m.e.row.text.toLowerCase()]);
      }
    }
    for (const r of recs) {
      r.entries = members.length;
      out.push(r);
    }
  }
  // Groups given the same title are one recipe printed at slightly different
  // spans ("14" and "14-15"). Merge them into one span covering all of them.
  const merged = new Map();
  for (const r of out) {
    const k = norm(r.title);
    if (!merged.has(k)) { merged.set(k, { ...r, spans: [[r.page, r.entries]] }); continue; }
    const m = merged.get(k);
    mergeKeywords(m, r.keywords);
    m.spans.push([r.page, r.entries]);
  }
  const result = [];
  for (const m of merged.values()) {
    const nums = m.spans.flatMap(([p]) => String(p).split("-").map(Number));
    const lo = Math.min(...nums);
    const hi = Math.max(...nums);
    m.page = lo === hi ? lo : `${lo}-${hi}`;
    if (m.spans.length > 1) applied.push(`merged "${m.title}" from pages ${m.spans.map((s) => s[0]).join(", ")} -> ${m.page}`);
    if (overrides.pages[m.title] != null && String(overrides.pages[m.title]) !== String(m.page)) {
      applied.push(`page: "${m.title}" ${m.page} -> ${overrides.pages[m.title]}`);
      m.page = asPage(overrides.pages[m.title]);
    }
    delete m.spans;
    delete m.entries;
    result.push(m);
  }
  return result;
}

function asPage(v) {
  return /^\d+$/.test(String(v)) ? Number(v) : String(v);
}

function mergeKeywords(rec, keywords) {
  for (const k of keywords) if (!rec.keywords.includes(k)) rec.keywords.push(k);
}

function flagSharedPages(list) {
  const byPage = new Map();
  for (const r of list) {
    const p = String(r.page);
    if (!byPage.has(p)) byPage.set(p, []);
    byPage.get(p).push(r.title);
  }
  for (const [p, titles] of byPage) {
    if (titles.length > 1) {
      addFlag(`page-titles:${p}`, "same page", `Page ${p} has ${titles.length} titles: ${titles.map((t) => `"${t}"`).join(", ")}.`);
    }
  }
}

// chapters.tsv (optional, for books whose contents page lists only chapters):
// photo, chapter, page. Each recipe gets the last chapter starting at or before
// its first page. Not used when toc.tsv gives chapters directly.
const chaptersPath = path.join(dir, "chapters.tsv");
if (!hasToc && fs.existsSync(chaptersPath)) {
  const cl = fs.readFileSync(chaptersPath, "utf8").split(/\r?\n/);
  const ch = cl.shift().split("\t");
  const chapters = cl.filter((l) => l.trim()).map((l) => {
    const f = l.split("\t");
    return { chapter: f[ch.indexOf("chapter")].trim(), page: Number(f[ch.indexOf("page")]) };
  }).sort((a, b) => a.page - b.page);
  for (const r of recipes) {
    const first = Number(String(r.page).match(/\d+/)[0]);
    const c = chapters.filter((x) => x.page <= first).pop();
    if (c) r.chapter = c.chapter;
  }
}

recipes.sort((a, b) => norm(a.title).localeCompare(norm(b.title)));
for (const r of recipes) r.keywords.sort();

// ---- 5. Output ---------------------------------------------------------------
// Titles keep their source's capitalization, except that an all-lowercase
// title (index phrasing like "pasta e fagioli") gets title case. Small words
// stay lowercase unless they start the title or follow "(" or ":".
const SMALL = new Set(["a", "an", "and", "as", "at", "but", "by", "de", "del", "di", "e", "en", "for", "from", "in", "into", "la", "le", "of", "on", "or", "the", "to", "with", "y"]);
function titleCase(t) {
  let start = true;
  return t.replace(/[\p{L}\p{N}'’]+|[^\p{L}\p{N}'’]+/gu, (tok) => {
    if (!/[\p{L}\p{N}]/u.test(tok)) {
      if (/[(:\u2014\u2013]/.test(tok)) start = true;
      return tok;
    }
    const out = start || !SMALL.has(tok) ? tok.charAt(0).toUpperCase() + tok.slice(1) : tok;
    start = false;
    return out;
  });
}
for (const r of recipes) {
  if (!/\p{Lu}/u.test(r.title)) {
    const fixed = titleCase(r.title);
    applied.push(`capitalized: "${r.title}" -> "${fixed}"`);
    r.title = fixed;
  }
}

for (const [t, kws] of Object.entries(overrides.keywords)) {
  // Every recipe with this title, so a title the TOC lists twice gets them on both.
  const matches = recipes.filter((x) => x.title === t);
  if (!matches.length) { errors.push(`overrides.keywords: no recipe titled "${t}"`); continue; }
  for (const r of matches) mergeKeywords(r, kws.map((k) => k.toLowerCase()));
  applied.push(`keywords: "${t}" + ${kws.join(", ")}`);
}

const out = {
  id: book.id,
  title: book.title,
  ...(book.author ? { author: book.author } : {}),
  source: book.source || "index",
  recipes: recipes.map((r) => ({ title: r.title, page: r.page, ...(r.chapter ? { chapter: r.chapter } : {}), keywords: r.keywords }))
};

// Notes in data/additions.json are keyed by book id + title, so a rebuild that
// retitles or drops a recipe leaves its notes attached to nothing. List them,
// with the new recipe on the same page as a likely rename.
const orphanedNotes = [];
{
  const addPath = path.join(ROOT, "data", "additions.json");
  if (fs.existsSync(addPath)) {
    const titles = new Set(recipes.map((r) => r.title));
    for (const [key, e] of Object.entries(readJson(addPath).recipes || {})) {
      if (e.cookbookId !== book.id || titles.has(e.title)) continue;
      const samePage = recipes.filter((r) => String(r.page) === String(e.page)).map((r) => `"${r.title}"`);
      orphanedNotes.push(`\`${key}\` (p. ${e.page})` + (samePage.length ? `: same page now has ${samePage.join(", ")}` : ": no recipe on that page now"));
    }
  }
}

const photos = hasIndex ? [...new Set(rows.map((r) => r.photo))] : [...new Set(readToc().map((r) => r.photo).filter(Boolean))];
const appliedList = [...new Set(applied)];
const section = (title, items) => [`## ${title} (${items.length})`, ...(items.length ? items.map((x) => `- ${x}`) : ["- none"]), ""];
const review = [
  `# Review: ${book.title}`,
  "",
  `Generated by \`node scripts/build-book.js ${bookId}\`. Don't edit by hand; resolve flags in overrides.json and rerun.`,
  "",
  `- Photos: ${photos.length} (${photos.join(", ")})`,
  `- Printed rows: ${rows.length}, entries with pages: ${entries.length}`,
  `- Grouped by: ${!hasIndex ? "table of contents only (no index)" : hasToc ? "table of contents (index matched by page)" : groupBy}`,
  `- Recipes: ${recipes.length}`,
  "",
  ...section("Errors", errors),
  ...section("Flags to check", flags.map((f) => `[${f.kind}] ${f.message} (key: \`${f.key}\`)`)),
  ...(hasToc
    ? [
        ...section("TOC entries excluded", tocReport.excluded),
        ...section("Index entries matching no TOC recipe (dropped: notes, gear, people, components)", tocReport.unmatched)
      ]
    : section("Excluded automatically (add to \"keep\" to include)", autoExcluded)),
  ...section("Notes left without a recipe (rename the key and title in data/additions.json)", orphanedNotes),
  ...section("Overrides applied", appliedList),
  ...(groupBy === "page" ? section("Titles built from a heading or an inverted entry (spot-check)", derivedTitles) : []),
  ...section("Carry-overs between photos", info)
].join("\n");
fs.writeFileSync(path.join(dir, "review.md"), review);

console.log(`${book.title}: ${rows.length} rows -> ${entries.length} entries -> ${recipes.length} recipes`);
console.log(`errors: ${errors.length}, open flags: ${flags.length}, auto-excluded: ${autoExcluded.length}, overrides applied: ${appliedList.length}`);
console.log(`review: ${path.relative(ROOT, path.join(dir, "review.md"))}`);
if (orphanedNotes.length) console.log(`warning: ${orphanedNotes.length} note(s) in data/additions.json would have no recipe; see review.md`);

if (doCompare) compare(out);
if (doWrite) {
  if (errors.length) {
    console.error("not writing: fix the errors first");
    process.exit(1);
  }
  const dataPath = path.join(ROOT, "data", "recipes.json");
  const data = readJson(dataPath);
  const i = data.cookbooks.findIndex((c) => c.id === book.id);
  if (i >= 0) data.cookbooks[i] = out;
  else data.cookbooks.push(out);
  fs.writeFileSync(dataPath, formatData(data));
  console.log(`wrote ${book.id} into data/recipes.json`);
}

// Same layout as the hand-written file: one recipe per line, so diffs stay small.
function formatData(data) {
  const ind = (n) => " ".repeat(n);
  const val = (v) => (Array.isArray(v) ? `[${v.map((x) => JSON.stringify(x)).join(", ")}]` : JSON.stringify(v));
  const books = data.cookbooks.map((cb) => {
    const head = Object.entries(cb)
      .filter(([k]) => k !== "recipes")
      .map(([k, v]) => `${ind(6)}${JSON.stringify(k)}: ${JSON.stringify(v)}`);
    const recs = (cb.recipes || []).map((r) => {
      const fields = Object.entries(r).map(([k, v]) => `${JSON.stringify(k)}: ${val(v)}`);
      return `${ind(8)}{ ${fields.join(", ")} }`;
    });
    return `${ind(4)}{\n${head.join(",\n")},\n${ind(6)}"recipes": [\n${recs.join(",\n")}\n${ind(6)}]\n${ind(4)}}`;
  });
  const top = Object.entries(data)
    .filter(([k]) => k !== "cookbooks")
    .map(([k, v]) => `${ind(2)}${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  return `{\n${top.join(",\n")},\n${ind(2)}"cookbooks": [\n${books.join(",\n")}\n${ind(2)}]\n}\n`;
}

// Compare against the book's current entry in data/recipes.json. A partial
// transcription (a subset of photos) can't find every recipe, and its keywords
// can only be a subset of the full book's, so report those cases separately.
function compare(built) {
  const data = readJson(path.join(ROOT, "data", "recipes.json"));
  const current = data.cookbooks.find((c) => c.id === built.id);
  if (!current) {
    console.log("compare: book not in data/recipes.json yet");
    return;
  }
  const pg = (r) => String(r.page).replace(/[–—]/g, "-");
  const k = (r) => norm(r.title) + "\u0000" + pg(r);
  const cur = new Map(current.recipes.map((r) => [k(r), r]));
  const used = new Set();
  const notInCurrent = [];
  const titleDiffs = [];
  const extraKeywords = [];
  const missingKeywords = [];
  let matched = 0;
  for (const r of built.recipes) {
    let c = cur.get(k(r));
    if (!c) {
      // Same page, different title: report as a title difference.
      const samePage = current.recipes.filter((x) => pg(x) === pg(r) && !used.has(k(x)) && !built.recipes.some((b) => k(b) === k(x)));
      if (samePage.length === 1) {
        c = samePage[0];
        titleDiffs.push(`p.${r.page}: built "${r.title}", there "${c.title}"`);
      } else {
        notInCurrent.push(`${r.title} p.${r.page}`);
        continue;
      }
    }
    used.add(k(c));
    matched++;
    const extra = r.keywords.filter((x) => !(c.keywords || []).includes(x));
    if (extra.length) extraKeywords.push(`${r.title}: ${extra.join(", ")}`);
    const missing = (c.keywords || []).filter((x) => !r.keywords.includes(x));
    if (missing.length) missingKeywords.push(`${r.title}: ${missing.join(", ")}`);
  }
  const notBuilt = current.recipes.filter((x) => !used.has(k(x))).map((x) => `${x.title} p.${x.page}`);
  const list = (items) => items.map((x) => "\n    " + x).join("");
  console.log(`\ncompare with data/recipes.json (${current.recipes.length} recipes there):`);
  console.log(`  matched: ${matched}/${built.recipes.length} built recipes`);
  console.log(`  same page, different title (${titleDiffs.length}):${list(titleDiffs)}`);
  console.log(`  built but not there (${notInCurrent.length}):${list(notInCurrent)}`);
  console.log(`  there but not built (${notBuilt.length}):${list(notBuilt)}`);
  console.log(`  keywords built but not there (${extraKeywords.length}):${list(extraKeywords)}`);
  console.log(`  keywords there but not built (${missingKeywords.length}):${list(missingKeywords)}`);
}
