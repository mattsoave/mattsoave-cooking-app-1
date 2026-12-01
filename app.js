// Cookbook Recipe Finder - app shell. Bump VERSION with CACHE in sw.js on release.
const VERSION = "46";

const $ = (id) => document.getElementById(id);
const els = {
  version: $("version"),
  search: $("search"),
  clear: $("clear"),
  kwToggle: $("kw-toggle"),
  results: $("results"),
  meta: $("meta"),
  hint: $("hint"),
  // "My notes" bar on the home screen
  mineBar: $("mine-bar"),
  mineSummary: $("mine-summary"),
  mineList: $("mine-list"),
  exportShare: $("export-share"),
  exportDownload: $("export-download"),
  // Recipe detail dialog
  dlg: $("detail"),
  dClose: $("d-close"),
  dFav: $("d-fav"),
  dFavLabel: $("d-fav-label"),
  dMade: $("d-made"),
  dMadeLabel: $("d-made-label"),
  dWant: $("d-want"),
  dWantLabel: $("d-want-label"),
  dHide: $("d-hide"),
  dHideNote: $("d-hide-note"),
  hiddenToggle: $("hidden-toggle"),
  hiddenToggleWrap: $("hidden-toggle-wrap"),
  hiddenToggleLabel: $("hidden-toggle-label"),
  // Favorites / Made / Want to try buttons under the search box
  listBtns: document.querySelectorAll(".list-btn"),
  listBanner: $("list-banner"),
  listBannerText: $("list-banner-text"),
  listOff: $("list-off"),
  dTitle: $("d-title"),
  dSub: $("d-sub"),
  dIndexWrap: $("d-index-wrap"),
  dIndexKw: $("d-index-kw"),
  dIng: $("d-ing"),
  dIngInput: $("d-ing-input"),
  dIngAdd: $("d-ing-add"),
  dKw: $("d-kw"),
  dKwInput: $("d-kw-input"),
  dKwAdd: $("d-kw-add"),
  dNotes: $("d-notes"),
  dStatus: $("d-status")
};

const N = CookingNotes;
let index = []; // flat list of recipe rows (see search.js), each with .mine
let rowsByKey = new Map();
let cookbookCount = 0;
let cookbookTitles = {}; // id -> title, for local entries whose recipe is gone
let additions = N.emptyAdditions(); // permanent, from data/additions.json
let reconcileMsg = "";

// Whether search also looks at keywords (index ingredients/categories, plus
// Matt's own ingredients and keywords). Default off: title-only search.
const KW_KEY = "cooking.includeKeywords";
let includeKeywords = localStorage.getItem(KW_KEY) === "1";
els.kwToggle.checked = includeKeywords;

// Whether search and lists include recipes marked hidden. Always starts off,
// and isn't saved, so hidden recipes stay hidden after a reload.
let includeHidden = false;

// Sort order for results: "standard" (search.js's ranking, or book then title
// for a list) or "random". Random uses a stored seed, so the order survives a
// reload; choosing Random, or tapping it again, picks a new seed.
const SORT_KEY = "cooking.sort";
const SEED_KEY = "cooking.sortSeed";
let sortMode = localStorage.getItem(SORT_KEY) === "random" ? "random" : "standard";
let sortSeed = localStorage.getItem(SEED_KEY) || newSeed();
if (sortMode === "random") localStorage.setItem(SEED_KEY, sortSeed);
function newSeed() {
  return String(Math.floor(Math.random() * 4294967296));
}
const sortBtns = document.querySelectorAll(".sort-btn");
function renderSort() {
  for (const b of sortBtns) b.setAttribute("aria-pressed", b.dataset.sort === sortMode ? "true" : "false");
}
for (const b of sortBtns) {
  b.addEventListener("click", () => {
    sortMode = b.dataset.sort;
    if (sortMode === "random") {
      sortSeed = newSeed();
      localStorage.setItem(SEED_KEY, sortSeed);
    }
    localStorage.setItem(SORT_KEY, sortMode);
    renderSort();
    render(els.search.value);
  });
}
renderSort();

// This phone's additions that the app doesn't have yet. See notes.js.
const NOTES_KEY = "cooking.myNotes";
let store = loadStore();
saveStore(); // keeps the phone ID stable from the first load

function loadStore() {
  try {
    const s = JSON.parse(localStorage.getItem(NOTES_KEY) || "null");
    if (s && s.entries) return N.upgradeStore(s);
  } catch (e) { console.warn("Bad notes store", e); }
  return N.emptyStore();
}
function saveStore() {
  localStorage.setItem(NOTES_KEY, JSON.stringify(store));
}

els.version.textContent = "v" + VERSION;

// Escape text before inserting as HTML.
function esc(s) {
  return (s || "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

// Bold the matched query terms inside a title.
function highlight(title, query) {
  const terms = CookingSearch._norm(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return esc(title);
  let out = "";
  let i = 0;
  const lower = title.toLowerCase();
  while (i < title.length) {
    let matched = 0;
    for (const t of terms) {
      if (lower.startsWith(t, i)) { matched = t.length; break; }
    }
    if (matched) {
      out += "<mark>" + esc(title.slice(i, i + matched)) + "</mark>";
      i += matched;
    } else {
      out += esc(title[i]);
      i += 1;
    }
  }
  return out;
}

function keyOf(row) {
  return N.recipeKey(row.cookbookId, row.title);
}

// Refresh one row's view of Matt's additions (local if any, else permanent).
function refreshMine(row) {
  row.mine = N.effective(store, additions, keyOf(row));
}

function subLine(row) {
  const page = row.page != null ? `<span class="page-pill">p.&nbsp;${esc(String(row.page))}</span>` : "";
  const chapter = row.chapter ? ` &middot; ${esc(row.chapter)}` : "";
  return `<span class="cookbook">${esc(row.cookbook)}</span>${chapter} ${page}`;
}

function madeMark(m) {
  return m && m.made ? `<span class="made-mark" aria-label="Made it">&#10003;</span>` : "";
}

function wantMark(m) {
  return m && m.want ? `<span class="want-mark" aria-label="Want to try">&#9873;&#xFE0E;</span>` : "";
}

function marks(m) {
  return (m && m.hidden ? `<span class="hidden-mark">hidden</span>` : "") +
    (m && m.favorite ? `<span class="fav-star" aria-label="Favorite">&#9733;</span>` : "") +
    madeMark(m) + wantMark(m);
}

// Short summary of Matt's additions for a result card.
function mineLine(row) {
  const m = row.mine;
  if (!m) return "";
  const bits = [].concat(m.ingredients, m.keywords);
  let text = bits.join(", ");
  if (m.notes) text += (text ? " · " : "") + "notes";
  // A favorite or made mark with nothing else still gets a line while it's
  // only on this phone.
  if (!text && m.status !== "saved") {
    text = [m.favorite && "favorite", m.made && "made it", m.want && "want to try"].filter(Boolean).join(", ");
  }
  if (!text) return "";
  const dot = m.status === "saved" ? "" : `<span class="dot" title="Only on this phone"></span>`;
  return `<div class="recipe-mine">${dot}${esc(text)}</div>`;
}

// ---- Lists: Favorites / Made / Want to try ----
// One list can be on at a time. While it's on, the list shows with no search
// words, and search looks only inside it. The banner says so.

// `the` + `many` reads as a phrase: "your favorites", "the recipes you've made".
const LIST_NAMES = {
  favorite: { the: "your", many: "favorites", one: "favorite", button: "Favorite" },
  made: { the: "the", many: "recipes you've made", one: "recipe you've made", button: "Made it" },
  want: { the: "the", many: "recipes you want to try", one: "recipe you want to try", button: "Want to try" }
};
let activeList = null;

// How many recipes are on a list. With a search typed, only those that match it.
function listCount(list, q) {
  if (q) return CookingSearch.searchRecipes(index, q, { includeKeywords, list, includeHidden }).length;
  return CookingSearch.listRecipes(index, list, { includeHidden }).length;
}

// The "Include hidden recipes" checkbox only shows once something is hidden.
function renderHiddenToggle() {
  const n = index.reduce((c, row) => c + (row.mine && row.mine.hidden ? 1 : 0), 0);
  els.hiddenToggleWrap.hidden = n === 0 && !includeHidden;
  els.hiddenToggleLabel.textContent = `Include hidden recipes (${n})`;
}

function renderLists(q) {
  for (const b of els.listBtns) {
    const list = b.dataset.list;
    const n = listCount(list, q);
    b.setAttribute("aria-pressed", activeList === list ? "true" : "false");
    b.querySelector(".n").textContent = n ? `(${n})` : "";
  }
  if (!activeList) {
    els.listBanner.hidden = true;
    els.search.placeholder = "Search recipe titles\u2026";
    return;
  }
  const n = listCount(activeList); // banner keeps the whole list
  const name = n === 1 ? LIST_NAMES[activeList].one : LIST_NAMES[activeList].many;
  els.listBanner.hidden = false;
  els.listBannerText.textContent = `Only searching ${LIST_NAMES[activeList].the} ${n} ${name}.`;
  els.search.placeholder = activeList === "favorite"
    ? "Search your favorites\u2026"
    : `Search ${LIST_NAMES[activeList].many}\u2026`;
}

for (const b of els.listBtns) {
  b.addEventListener("click", () => {
    activeList = activeList === b.dataset.list ? null : b.dataset.list;
    render(els.search.value);
  });
}
els.listOff.addEventListener("click", () => {
  activeList = null;
  render(els.search.value);
});

function render(query) {
  const q = query.trim();
  els.clear.style.display = q ? "block" : "none";
  renderLists(q);
  renderHiddenToggle();

  if (!q && !activeList) {
    els.results.innerHTML = "";
    els.meta.textContent = "";
    els.hint.style.display = "block";
    els.hint.textContent =
      cookbookCount > 0
        ? `Type a keyword to search ${index.length} recipes across ${cookbookCount} cookbooks.`
        : "Type a keyword to find which cookbook a recipe is in.";
    renderMineBar();
    return;
  }

  els.mineBar.hidden = true;
  els.hint.style.display = "none";
  const names = activeList && LIST_NAMES[activeList];
  let matches = q
    ? CookingSearch.searchRecipes(index, q, { includeKeywords, list: activeList, includeHidden })
    : CookingSearch.listRecipes(index, activeList, { includeHidden });
  if (sortMode === "random") matches = CookingSearch.shuffled(matches, sortSeed);
  // Hidden recipes that would match, so the count line can say they're left out.
  const hiddenOut = includeHidden ? 0 : (q
    ? CookingSearch.searchRecipes(index, q, { includeKeywords, list: activeList, includeHidden: true })
    : CookingSearch.listRecipes(index, activeList, { includeHidden: true })).length - matches.length;
  const hiddenNote = hiddenOut ? ` (${hiddenOut} hidden)` : "";

  if (!activeList) {
    els.meta.textContent = matches.length
      ? `${matches.length} recipe${matches.length === 1 ? "" : "s"}${hiddenNote}`
      : "";
  } else if (!q) {
    els.meta.textContent = matches.length
      ? `${matches.length} ${matches.length === 1 ? names.one : names.many}${sortMode === "random" ? ", shuffled" : ", by book"}${hiddenNote}`
      : "";
  } else {
    els.meta.textContent = matches.length
      ? `${matches.length} of ${names.the} ${names.many} ${matches.length === 1 ? "matches" : "match"}${hiddenNote}`
      : "";
  }

  if (!matches.length) {
    els.results.innerHTML = "";
    els.hint.style.display = "block";
    if (hiddenOut) {
      els.hint.textContent = `Only hidden recipes match. Turn on "Include hidden recipes" to see ${hiddenOut === 1 ? "it" : "them"}.`;
    } else if (activeList && !q) {
      els.hint.textContent = `No ${names.many} yet. Open a recipe and tap ${names.button}.`;
    } else if (activeList) {
      els.hint.textContent = `None of ${names.the} ${names.many} match "${q}". Tap Search all recipes to look in every book.`;
    } else {
      els.hint.textContent = includeKeywords
        ? `No recipes or ingredients match "${q}".`
        : `No recipe titles match "${q}". Turn on "Also search ingredients & categories" to broaden it.`;
    }
    return;
  }

  const terms = CookingSearch._norm(q).split(/\s+/).filter(Boolean);
  els.results.innerHTML = matches
    .map((r) => {
      // When a result matched via keywords (its title doesn't contain the
      // query), show which keyword(s) matched so the hit isn't mysterious.
      let kwHint = "";
      if (includeKeywords) {
        const titleN = CookingSearch._norm(r.title);
        const titleHasAll = terms.every((t) => CookingSearch.matchesTerm(titleN, t));
        if (!titleHasAll) {
          const matched = CookingSearch.extraTerms(r).filter((k) =>
            terms.some((t) => CookingSearch.matchesTerm(CookingSearch._norm(k), t))
          );
          if (matched.length) {
            kwHint = `<div class="recipe-kw">matches: ${esc([...new Set(matched)].join(", "))}</div>`;
          }
        }
      }
      return `<li><button class="recipe" data-key="${esc(keyOf(r))}">
        <div class="recipe-title">${marks(r.mine)}${highlight(r.title, q)}</div>
        <div class="recipe-sub">${subLine(r)}</div>
        ${kwHint}
        ${mineLine(r)}
      </button></li>`;
    })
    .join("");
}

// ---- "My notes" bar: what's on this phone and the export buttons ----

function renderMineBar() {
  const c = N.counts(store, additions);
  if (!c.total && !reconcileMsg) { els.mineBar.hidden = true; return; }
  els.mineBar.hidden = false;

  let summary = "";
  if (c.total) {
    summary = `${c.total} change${c.total === 1 ? "" : "s"} on this phone ${c.total === 1 ? "isn't" : "aren't"} in the app yet.`;
    if (c.conflict) summary += ` ${c.conflict} also changed in the app since; they'll be merged at the next import.`;
  }
  els.mineSummary.textContent = [reconcileMsg, summary].filter(Boolean).join(" ");

  const keys = Object.keys(store.entries).sort((a, b) =>
    store.entries[a].title.localeCompare(store.entries[b].title));
  els.mineList.innerHTML = keys.map((k) => {
    const e = store.entries[k];
    const label = N.effective(store, additions, k).status === "conflict" ? "to merge" : "not in app yet";
    return `<li><button class="mine-item" data-key="${esc(k)}">
      <span>${marks(e)}${esc(e.title)}</span><span class="mine-state">${label}</span></button></li>`;
  }).join("");

  els.exportDownload.hidden = !c.total;
  els.exportShare.hidden = !c.total || !canShareFiles();
}

function canShareFiles() {
  try {
    return !!(navigator.canShare &&
      navigator.canShare({ files: [new File(["{}"], "t.json", { type: "application/json" })] }));
  } catch (e) { return false; }
}

// Export every change on this phone. Nothing is marked: a change stays on the
// phone until a release's additions.json has it, so exporting again is harmless.
let askedForTap = false; // told the user to tap again once already
async function doExport(how) {
  if (!store.deviceName && !askedForTap) {
    const name = (prompt("Name this phone (e.g. your first name), so merged notes can say whose is whose:") || "").trim();
    if (name) { store.deviceName = name; saveStore(); }
  }
  const file = N.buildExport(store, { appVersion: VERSION });
  if (!file) return;
  const who = (store.deviceName || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const name = `cooking-notes-${who ? who + "-" : ""}${file.exportId}.json`;
  const blob = new File([JSON.stringify(file, null, 2) + "\n"], name, { type: "application/json" });

  if (how === "share") {
    try {
      // Android Chrome refuses to share a .json file (NotAllowedError) but
      // shares plain text files, so share the same contents as .txt.
      const txt = new File([blob], name.replace(/\.json$/, ".txt"), { type: "text/plain" });
      await navigator.share({ files: [txt], title: txt.name });
      askedForTap = false;
    } catch (e) {
      if (e && e.name === "AbortError") return; // the user closed the share sheet
      console.warn("Share failed", e);
      if (e && e.name === "NotAllowedError" && !askedForTap) {
        askedForTap = true;
        // The browser only shares straight after a tap. Asking for the phone's
        // name (first export) or a slow phone can use the tap up, so ask for
        // another tap instead of quietly downloading.
        alert("Sharing needs one more tap. Tap Share export again.");
        return;
      }
      alert(`This phone couldn't share the file (${(e && e.name) || "unknown error"}), so it was downloaded instead.`);
      download(blob);
    }
  } else {
    download(blob);
  }
}

function download(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---- Recipe detail dialog ----

let current = null; // the row being edited
let draft = null;   // { favorite, made, want, hidden, notes, ingredients, keywords } shown in the dialog

function rowForKey(key) {
  if (rowsByKey.has(key)) return rowsByKey.get(key);
  // A local entry whose recipe isn't in the data any more (e.g. retitled).
  const e = store.entries[key];
  if (!e) return null;
  const row = {
    title: e.title, page: e.page, chapter: null, keywords: [],
    cookbook: cookbookTitles[e.cookbookId] || e.cookbookId, cookbookId: e.cookbookId,
    missing: true
  };
  refreshMine(row);
  return row;
}

function openDetail(row) {
  current = row;
  refreshMine(row);
  const m = row.mine;
  draft = { favorite: m.favorite, made: m.made, want: m.want, hidden: m.hidden, notes: m.notes, ingredients: m.ingredients.slice(), keywords: m.keywords.slice() };
  renderFav();

  els.dTitle.textContent = row.title;
  els.dSub.innerHTML = subLine(row) +
    (row.missing ? `<div class="warn">This recipe isn't in the recipe list any more.</div>` : "");
  els.dIndexWrap.hidden = !row.keywords.length;
  els.dIndexKw.innerHTML = row.keywords.map((k) => `<span class="chip ro">${esc(k)}</span>`).join("");
  els.dNotes.value = draft.notes;
  els.dIngInput.value = "";
  els.dKwInput.value = "";
  renderChips();
  renderStatus();

  history.pushState({ detail: true }, "");
  els.dlg.showModal();
  els.dlg.scrollTop = 0;
}

function renderFav() {
  els.dFav.setAttribute("aria-pressed", draft.favorite ? "true" : "false");
  // Short, fixed labels so all three fit on a phone; the filled color shows
  // which are on.
  els.dFavLabel.textContent = "Favorite";
  els.dMade.setAttribute("aria-pressed", draft.made ? "true" : "false");
  els.dMadeLabel.textContent = "Made it";
  els.dWant.setAttribute("aria-pressed", draft.want ? "true" : "false");
  els.dWantLabel.textContent = "Want to try";
  els.dHide.setAttribute("aria-pressed", draft.hidden ? "true" : "false");
  els.dHide.textContent = draft.hidden ? "Unhide this recipe" : "Hide this recipe";
  els.dHideNote.textContent = draft.hidden
    ? "Hidden from search and lists unless \u201cInclude hidden recipes\u201d is on."
    : "Keeps it out of search and lists, for recipes you'll never make.";
}

els.dHide.addEventListener("click", () => {
  draft.hidden = !draft.hidden;
  renderFav();
  saveDraft();
});

els.dWant.addEventListener("click", () => {
  draft.want = !draft.want;
  renderFav();
  saveDraft();
});

els.dFav.addEventListener("click", () => {
  draft.favorite = !draft.favorite;
  renderFav();
  saveDraft();
});

els.dMade.addEventListener("click", () => {
  draft.made = !draft.made;
  renderFav();
  saveDraft();
});

function renderChips() {
  const chips = (list, field) => list.map((v, i) =>
    `<span class="chip">${esc(v)}<button data-field="${field}" data-i="${i}" aria-label="Remove ${esc(v)}">&times;</button></span>`
  ).join("");
  els.dIng.innerHTML = chips(draft.ingredients, "ingredients");
  els.dKw.innerHTML = chips(draft.keywords, "keywords");
}

function renderStatus() {
  const m = current.mine;
  const has = !N.isEmpty(N.cleanFields(m));
  let text = "";
  if (m.status === "local") text = "Saved on this phone. Not in the app yet.";
  else if (m.status === "conflict") text = "Saved on this phone. Someone else changed this recipe in the app too; the two will be merged at the next import.";
  else if (has) text = "Saved in the app.";
  els.dStatus.textContent = text;
}

// Save after every change; the local entry holds the recipe's full state.
function saveDraft() {
  N.setEntry(store, additions, current, draft);
  saveStore();
  refreshMine(current);
  renderStatus();
}

function addFromInput(field, input) {
  const v = input.value.trim();
  if (!v) return;
  draft[field] = N.cleanList(draft[field].concat(v));
  input.value = "";
  renderChips();
  saveDraft();
  input.focus();
}

els.dIngAdd.addEventListener("click", () => addFromInput("ingredients", els.dIngInput));
els.dKwAdd.addEventListener("click", () => addFromInput("keywords", els.dKwInput));
els.dIngInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); addFromInput("ingredients", els.dIngInput); }
});
els.dKwInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); addFromInput("keywords", els.dKwInput); }
});
function removeChip(e) {
  const b = e.target.closest("button[data-field]");
  if (!b) return;
  draft[b.dataset.field].splice(Number(b.dataset.i), 1);
  renderChips();
  saveDraft();
}
els.dIng.addEventListener("click", removeChip);
els.dKw.addEventListener("click", removeChip);
els.dNotes.addEventListener("input", () => {
  draft.notes = els.dNotes.value;
  saveDraft();
});

// Closing: the x button, Esc, or Android's back button (via history).
els.dClose.addEventListener("click", () => els.dlg.close());
els.dlg.addEventListener("close", () => {
  // Typed into an add box but didn't press Add: keep it rather than lose it.
  if (els.dIngInput.value.trim()) addFromInput("ingredients", els.dIngInput);
  if (els.dKwInput.value.trim()) addFromInput("keywords", els.dKwInput);
  if (history.state && history.state.detail) history.back();
  current = null;
  render(els.search.value);
});
window.addEventListener("popstate", () => {
  if (els.dlg.open) els.dlg.close();
});

// ---- App notes: ideas for changing the app, kept on this phone only ----

const APP_NOTES_KEY = "cooking.appNotes";
const an = {
  dlg: $("app-notes"),
  open: $("app-notes-open"),
  close: $("an-close"),
  text: $("an-text"),
  copy: $("an-copy"),
  clear: $("an-clear"),
  status: $("an-status")
};
let anStatusTimer = 0;

function anSay(msg) {
  an.status.textContent = msg;
  clearTimeout(anStatusTimer);
  anStatusTimer = setTimeout(() => { an.status.textContent = ""; }, 2500);
}
function anSave() {
  localStorage.setItem(APP_NOTES_KEY, an.text.value);
}

an.open.addEventListener("click", () => {
  an.text.value = localStorage.getItem(APP_NOTES_KEY) || "";
  an.status.textContent = "";
  history.pushState({ appNotes: true }, "");
  an.dlg.showModal();
});
an.close.addEventListener("click", () => an.dlg.close());
// Tapping the dimmed area outside the sheet closes it.
an.dlg.addEventListener("click", (e) => { if (e.target === an.dlg) an.dlg.close(); });
an.dlg.addEventListener("close", () => {
  anSave();
  if (history.state && history.state.appNotes) history.back();
});
window.addEventListener("popstate", () => {
  if (an.dlg.open) an.dlg.close();
});
an.text.addEventListener("input", anSave);

an.copy.addEventListener("click", async () => {
  const t = an.text.value;
  if (!t.trim()) { anSay("Nothing to copy."); return; }
  try {
    await navigator.clipboard.writeText(t);
  } catch (e) {
    // Older browsers, or clipboard access refused: copy the selection instead.
    an.text.select();
    if (!document.execCommand("copy")) { anSay("Couldn't copy. Select the text and copy it."); return; }
  }
  anSay("Copied.");
});

an.clear.addEventListener("click", () => {
  if (!an.text.value) return;
  if (!confirm("Clear all app notes? This can't be undone.")) return;
  an.text.value = "";
  anSave();
  anSay("Cleared.");
});

// ---- Wiring ----

function onOpenClick(e) {
  const b = e.target.closest("button[data-key]");
  if (!b) return;
  const row = rowForKey(b.dataset.key);
  if (row) openDetail(row);
}
els.results.addEventListener("click", onOpenClick);
els.mineList.addEventListener("click", onOpenClick);
els.exportDownload.addEventListener("click", () => doExport("download"));
els.exportShare.addEventListener("click", () => doExport("share"));
els.search.addEventListener("input", () => render(els.search.value));
els.clear.addEventListener("click", () => {
  els.search.value = "";
  els.search.focus();
  render("");
});
els.hiddenToggle.addEventListener("change", () => {
  includeHidden = els.hiddenToggle.checked;
  render(els.search.value);
});
els.kwToggle.addEventListener("change", () => {
  includeKeywords = els.kwToggle.checked;
  localStorage.setItem(KW_KEY, includeKeywords ? "1" : "0");
  render(els.search.value);
});

async function load() {
  let data;
  try {
    const res = await fetch("./data/recipes.json", { cache: "no-cache" });
    data = await res.json();
  } catch (e) {
    els.hint.textContent = "Could not load the recipe list.";
    console.error(e);
    return;
  }
  try {
    const res = await fetch("./data/additions.json", { cache: "no-cache" });
    if (res.ok) additions = await res.json();
  } catch (e) {
    console.warn("No additions.json", e);
  }
  additions = N.upgradeAdditions(additions);

  // Drop this phone's copies that the app now has.
  const removed = N.reconcile(store, additions);
  if (removed) {
    saveStore();
    reconcileMsg = `${removed} change${removed === 1 ? " is" : "s are"} now saved in the app and ${removed === 1 ? "was" : "were"} cleared from this phone.`;
  }

  index = CookingSearch.flattenRecipes(data);
  cookbookCount = (data.cookbooks || []).length;
  cookbookTitles = {};
  for (const cb of data.cookbooks || []) cookbookTitles[cb.id] = cb.title;
  rowsByKey = new Map();
  for (const row of index) {
    refreshMine(row);
    rowsByKey.set(keyOf(row), row);
  }
  render(els.search.value);
}

load();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((e) => console.warn("SW failed", e));
  });
}
