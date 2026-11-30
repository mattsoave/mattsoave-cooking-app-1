// Pure Node tests for notes.js (no dependencies). Run: node test/notes.test.js
const assert = require("assert");
const N = require("../notes.js");
const { flattenRecipes, searchRecipes } = require("../search.js");

let pass = 0;
function t(name, fn) { fn(); pass++; console.log("ok -", name); }

const moussaka = { cookbookId: "greek", title: "Moussaka", page: "95-96" };
const key = N.recipeKey("greek", "Moussaka");
let clock = 0;
const tick = () => new Date(Date.UTC(2026, 10, 28, 10, 0, clock++));

function phone(name) {
  const s = N.emptyStore("dev-" + name);
  s.deviceName = name;
  return s;
}
function edit(store, additions, fields) {
  N.setEntry(store, additions, moussaka, fields, tick());
}
function exp(store) {
  return N.buildExport(store, { now: tick() });
}
function imp(additions, files, resolutions) {
  return N.applyImports(additions, files, resolutions, tick());
}

t("cleanList trims, drops blanks, dedupes case-insensitively", () => {
  assert.deepStrictEqual(N.cleanList([" Ground beef ", "", "ground BEEF", "lamb"]), ["Ground beef", "lamb"]);
});

t("an edit creates a local copy; undoing it drops the copy", () => {
  const s = phone("matt"), a = N.emptyAdditions();
  edit(s, a, { notes: "Good", ingredients: ["ground beef"] });
  assert.strictEqual(N.effective(s, a, key).status, "local");
  assert.deepStrictEqual(N.counts(s, a), { local: 1, conflict: 0, total: 1 });
  edit(s, a, { notes: "" });
  assert.strictEqual(Object.keys(s.entries).length, 0);
});

t("export always sends every local copy, and re-importing it is harmless", () => {
  const s = phone("matt"), a = N.emptyAdditions();
  edit(s, a, { favorite: true });
  const f1 = exp(s);
  assert.strictEqual(exp(s).entries.length, 1, "still exported the second time");
  assert.strictEqual(imp(a, [f1]).applied.length, 1);
  const again = imp(a, [f1]);
  assert.strictEqual(again.applied.length, 0);
  assert.strictEqual(again.skipped.length, 1);
  assert.strictEqual(a.recipes[key].version, 1);
});

t("made it is saved, exported, and imported like a favorite", () => {
  const s = phone("matt"), a = N.emptyAdditions();
  edit(s, a, { made: true });
  assert.strictEqual(N.effective(s, a, key).made, true);
  assert.strictEqual(N.effective(s, a, key).status, "local");
  const f = exp(s);
  assert.strictEqual(f.entries[0].made, true);
  imp(a, [f]);
  assert.strictEqual(a.recipes[key].made, true);
  assert.strictEqual(N.reconcile(s, a), 1);
  assert.strictEqual(N.effective(s, a, key).made, true);
  // Unmarking it is a real change, not an empty no-op.
  edit(s, a, { made: false });
  assert.strictEqual(N.effective(s, a, key).status, "local");
  assert.strictEqual(N.effective(s, a, key).made, false);
});

t("records and export files from before made it read as not made", () => {
  assert.strictEqual(N.cleanFields({ favorite: true }).made, false);
  assert.strictEqual(N.isEmpty(N.cleanFields({ made: true })), false);
});

t("round trip: once the app has the edit, the phone drops its copy", () => {
  const s = phone("matt"), a = N.emptyAdditions();
  edit(s, a, { notes: "Good" });
  imp(a, [exp(s)]);
  assert.strictEqual(N.reconcile(s, a), 1);
  const e = N.effective(s, a, key);
  assert.strictEqual(e.status, "saved");
  assert.strictEqual(e.notes, "Good");
});

t("an edit made after exporting stays on the phone, and imports next time without a conflict", () => {
  const s = phone("matt"), a = N.emptyAdditions();
  edit(s, a, { notes: "v1" });
  const f1 = exp(s);
  edit(s, a, { notes: "v2" });
  imp(a, [f1]);
  assert.strictEqual(N.reconcile(s, a), 0, "v2 isn't in the app yet");
  assert.strictEqual(N.effective(s, a, key).status, "local", "not a conflict with yourself");
  const r = imp(a, [exp(s)]);
  assert.strictEqual(r.conflicts.length, 0);
  assert.strictEqual(a.recipes[key].notes, "v2");
  assert.strictEqual(N.reconcile(s, a), 1);
});

t("the other person's edit, made from the app's current copy, just applies", () => {
  const m = phone("matt"), k = phone("kim"), a = N.emptyAdditions();
  edit(m, a, { notes: "Matt's note" });
  imp(a, [exp(m)]);
  edit(k, a, { notes: "Matt's note\nKim: add more garlic" }); // Kim's phone already has the app's copy
  const r = imp(a, [exp(k)]);
  assert.strictEqual(r.conflicts.length, 0);
  assert.strictEqual(a.recipes[key].notes, "Matt's note\nKim: add more garlic");
});

t("both people editing at the same time is a conflict; nothing is applied or lost", () => {
  const m = phone("matt"), k = phone("kim"), a = N.emptyAdditions();
  edit(m, a, { notes: "Matt's note" });
  edit(k, a, { notes: "Kim's note" });
  const r = imp(a, [exp(m), exp(k)]);
  assert.strictEqual(r.applied.length, 1, "the first one in goes in");
  assert.strictEqual(r.conflicts.length, 1);
  assert.strictEqual(r.conflicts[0].app.notes, "Matt's note");
  assert.strictEqual(r.conflicts[0].incoming[0].who, "kim");
  assert.strictEqual(r.conflicts[0].incoming[0].fields.notes, "Kim's note");

  N.reconcile(m, a);
  N.reconcile(k, a);
  assert.strictEqual(Object.keys(m.entries).length, 0, "Matt's is in the app");
  assert.strictEqual(N.effective(k, a, key).status, "conflict", "Kim keeps hers");
  assert.strictEqual(N.effective(k, a, key).notes, "Kim's note");
});

t("an unresolved conflict comes back at the next import", () => {
  const m = phone("matt"), k = phone("kim"), a = N.emptyAdditions();
  edit(m, a, { notes: "Matt's note" });
  edit(k, a, { notes: "Kim's note" });
  imp(a, [exp(m), exp(k)]);
  const r = imp(a, [exp(k)]);
  assert.strictEqual(r.conflicts.length, 1);
});

t("a resolution records both edits, so both phones drop their copies", () => {
  const m = phone("matt"), k = phone("kim"), a = N.emptyAdditions();
  edit(m, a, { notes: "Matt's note", ingredients: ["lamb"] });
  edit(k, a, { notes: "Kim's note", favorite: true });
  const fm = exp(m), fk = exp(k);
  imp(a, [fm, fk]); // Matt's applies, Kim's conflicts
  const merged = { notes: "Matt's note\nKim's note", ingredients: ["lamb"], keywords: [], favorite: true };
  const r = imp(a, [fk], { [key]: merged });
  assert.deepStrictEqual(r.resolved, [key]);
  assert.strictEqual(a.recipes[key].notes, "Matt's note\nKim's note");
  assert.strictEqual(a.recipes[key].lastFrom, "merge");
  assert.strictEqual(N.reconcile(m, a), 1);
  assert.strictEqual(N.reconcile(k, a), 1);
});

t("marks from two phones merge on their own (Janelle made + favorite, Matt favorite)", () => {
  const m = phone("matt"), j = phone("janelle"), a = N.emptyAdditions();
  edit(m, a, { favorite: true });              // Matt, before the app had anything
  edit(j, a, { favorite: true, made: true });  // Janelle, same time
  imp(a, [exp(j)]);                            // Janelle's goes in first
  // Matt's phone already shows both marks, and drops its copy: the app has
  // everything Matt did.
  assert.strictEqual(N.effective(m, a, key).made, true);
  assert.strictEqual(N.effective(m, a, key).status, "local");
  assert.strictEqual(N.reconcile(m, a), 1);
});

t("one person's mark and the other's tags merge; neither is lost", () => {
  const m = phone("matt"), k = phone("kim"), a = N.emptyAdditions();
  edit(m, a, { made: true, ingredients: ["lamb"] });
  edit(k, a, { want: true, ingredients: ["eggplant"], keywords: ["weeknight"] });
  const r = imp(a, [exp(m), exp(k)]);
  assert.strictEqual(r.conflicts.length, 0);
  assert.strictEqual(r.merged.length, 1);
  const f = N.cleanFields(a.recipes[key]);
  assert.strictEqual(f.made, true);
  assert.strictEqual(f.want, true);
  assert.deepStrictEqual(f.ingredients, ["lamb", "eggplant"]);
  assert.deepStrictEqual(f.keywords, ["weeknight"]);
  assert.strictEqual(N.reconcile(m, a), 1);
  assert.strictEqual(N.reconcile(k, a), 1);
});

t("removing a mark or tag carries over in a merge, and isn't undone by the other side", () => {
  const m = phone("matt"), k = phone("kim"), a = N.emptyAdditions();
  edit(m, a, { favorite: true, ingredients: ["lamb", "feta"] });
  imp(a, [exp(m)]); N.reconcile(m, a);
  // Both start from { favorite, lamb, feta }.
  edit(m, a, { favorite: false, ingredients: ["lamb", "feta"] });           // Matt unfavorites
  edit(k, a, { favorite: true, ingredients: ["lamb"], keywords: ["quick"] }); // Kim drops feta, adds a keyword
  const r = imp(a, [exp(m), exp(k)]);
  assert.strictEqual(r.conflicts.length, 0);
  const f = N.cleanFields(a.recipes[key]);
  assert.strictEqual(f.favorite, false, "Matt's unfavorite stands");
  assert.deepStrictEqual(f.ingredients, ["lamb"], "Kim's removal stands");
  assert.deepStrictEqual(f.keywords, ["quick"]);
});

t("notes merge when only one side changed them; a real clash still waits for a person", () => {
  const m = phone("matt"), k = phone("kim"), a = N.emptyAdditions();
  edit(m, a, { notes: "Matt's note" });
  edit(k, a, { favorite: true });
  let r = imp(a, [exp(m), exp(k)]);
  assert.strictEqual(r.conflicts.length, 0);
  assert.strictEqual(a.recipes[key].notes, "Matt's note");
  assert.strictEqual(a.recipes[key].favorite, true);

  const a2 = N.emptyAdditions(), m2 = phone("matt"), k2 = phone("kim");
  edit(m2, a2, { notes: "Matt's note", made: true });
  edit(k2, a2, { notes: "Kim's note", made: true });
  r = imp(a2, [exp(m2), exp(k2)]);
  assert.strictEqual(r.conflicts.length, 1);
  assert.strictEqual(N.effective(k2, a2, key).status, "conflict");
});

t("editing a recipe while it shows a merge builds on the app's copy", () => {
  const m = phone("matt"), k = phone("kim"), a = N.emptyAdditions();
  edit(m, a, { keywords: ["quick"] });
  edit(k, a, { made: true });
  imp(a, [exp(m)]);
  // Kim's phone shows { made, quick }; she removes "quick" there.
  const shown = N.effective(k, a, key);
  assert.deepStrictEqual(shown.keywords, ["quick"]);
  edit(k, a, Object.assign({}, shown, { keywords: [] }));
  imp(a, [exp(k)]);
  const f = N.cleanFields(a.recipes[key]);
  assert.strictEqual(f.made, true);
  assert.deepStrictEqual(f.keywords, [], "her removal of Matt's keyword stands");
});

t("an accidental tap and untap leaves nothing to send, so it can't undo the other person's mark", () => {
  const m = phone("matt"), k = phone("kim"), a = N.emptyAdditions();
  edit(k, a, { made: true });
  edit(m, a, { made: true });
  edit(m, a, { made: false }); // oops, untapped
  assert.strictEqual(Object.keys(m.entries).length, 0, "nothing left on Matt's phone");
  imp(a, [exp(k)]);
  assert.strictEqual(a.recipes[key].made, true);
});

t("the same edit from both phones isn't a conflict", () => {
  const m = phone("matt"), k = phone("kim"), a = N.emptyAdditions();
  edit(m, a, { favorite: true });
  edit(k, a, { favorite: true });
  const r = imp(a, [exp(m), exp(k)]);
  assert.strictEqual(r.conflicts.length, 0);
  assert.strictEqual(N.reconcile(k, a), 1);
});

t("clearing a recipe's additions keeps an empty record so the phone still drops its copy", () => {
  const s = phone("matt"), a = N.emptyAdditions();
  edit(s, a, { notes: "old" });
  imp(a, [exp(s)]);
  N.reconcile(s, a);
  edit(s, a, { notes: "" });
  assert.strictEqual(N.effective(s, a, key).status, "local");
  imp(a, [exp(s)]);
  assert.ok(a.recipes[key], "record kept");
  assert.strictEqual(N.isEmpty(N.cleanFields(a.recipes[key])), true);
  assert.strictEqual(N.reconcile(s, a), 1);
});

t("an old-style phone store and export file upgrade without losing anything", () => {
  const a = N.upgradeAdditions({ schemaVersion: 1, importedExports: ["old1"], recipes: {} });
  const old = { schemaVersion: 1, entries: {
    [key]: { cookbookId: "greek", title: "Moussaka", page: 95, notes: "kept", ingredients: [], keywords: [], updatedAt: "2026-11-27T00:00:00Z", exportId: null },
    "greek::Briami": { cookbookId: "greek", title: "Briami", notes: "imported", ingredients: [], keywords: [], updatedAt: "2026-11-27T00:00:00Z", exportId: "old1" }
  } };
  const s = N.upgradeStore(old, { importedExports: ["old1"] });
  assert.ok(s.deviceId);
  assert.deepStrictEqual(Object.keys(s.entries), [key], "the already-imported one is dropped");
  assert.strictEqual(s.entries[key].base, null);
  const r = imp(a, [{ kind: "cooking-app-notes-export", exportId: "old2", exportedAt: "2026-11-27T01:00:00Z",
    entries: [{ key, cookbookId: "greek", title: "Moussaka", notes: "from an old file", updatedAt: "2026-11-27T00:00:00Z" }] }]);
  assert.strictEqual(r.applied.length, 1);
  assert.strictEqual(a.recipes[key].notes, "from an old file");
});

t("search with the toggle on also matches my ingredients and keywords", () => {
  const index = flattenRecipes({ cookbooks: [{ id: "greek", title: "Greek", recipes: [{ title: "Moussaka", page: 95 }] }] });
  index[0].mine = { notes: "", ingredients: ["ground beef"], keywords: ["weeknight"] };
  assert.strictEqual(searchRecipes(index, "beef").length, 0, "title-only by default");
  assert.strictEqual(searchRecipes(index, "beef", { includeKeywords: true }).length, 1);
  assert.strictEqual(searchRecipes(index, "weeknight", { includeKeywords: true }).length, 1);
});

t("favorites come first among title matches, and a favorite keyword-only match stays below them", () => {
  const index = flattenRecipes({ cookbooks: [{ id: "b", title: "B", recipes: [
    { title: "Chicken Soup", page: 1 }, { title: "Lemon Chicken", page: 2 }, { title: "Roast Lamb", page: 3, keywords: ["chicken stock"] }
  ] }] });
  const byTitle = (x) => index.find((r) => r.title === x);
  byTitle("Roast Lamb").mine = { favorite: true, ingredients: [], keywords: [] };
  byTitle("Lemon Chicken").mine = { favorite: true, ingredients: [], keywords: [] };
  const titles = searchRecipes(index, "chicken", { includeKeywords: true }).map((r) => r.title);
  assert.deepStrictEqual(titles, ["Lemon Chicken", "Chicken Soup", "Roast Lamb"]);
});

t("want to try is saved, exported, and imported like made it", () => {
  const s = phone("matt"), a = N.emptyAdditions();
  edit(s, a, { want: true });
  assert.strictEqual(N.effective(s, a, key).want, true);
  const f = exp(s);
  assert.strictEqual(f.entries[0].want, true);
  imp(a, [f]);
  assert.strictEqual(a.recipes[key].want, true);
  assert.strictEqual(N.reconcile(s, a), 1);
  assert.strictEqual(N.cleanFields({ made: true }).want, false, "older records read as not wanted");
  assert.strictEqual(N.isEmpty(N.cleanFields({ want: true })), false);
});

t("a list shows its recipes by book, and search with a list looks only inside it", () => {
  const { listRecipes } = require("../search.js");
  const index = flattenRecipes({ cookbooks: [
    { id: "z", title: "Zebra Book", recipes: [{ title: "Chicken Pie", page: 1 }] },
    { id: "a", title: "Apple Book", recipes: [{ title: "Lemon Chicken", page: 2 }, { title: "Chicken Soup", page: 3 }, { title: "Beef Stew", page: 4 }] }
  ] });
  const byTitle = (x) => index.find((r) => r.title === x);
  byTitle("Chicken Pie").mine = { made: true, ingredients: [], keywords: [] };
  byTitle("Beef Stew").mine = { made: true, want: false, ingredients: [], keywords: [] };
  byTitle("Lemon Chicken").mine = { want: true, ingredients: [], keywords: [] };
  assert.deepStrictEqual(listRecipes(index, "made").map((r) => r.title), ["Beef Stew", "Chicken Pie"], "Apple Book first");
  assert.deepStrictEqual(searchRecipes(index, "chicken", { list: "made" }).map((r) => r.title), ["Chicken Pie"]);
  assert.deepStrictEqual(searchRecipes(index, "chicken", { list: "want" }).map((r) => r.title), ["Lemon Chicken"]);
  assert.strictEqual(searchRecipes(index, "chicken", { list: "favorite" }).length, 0);
  assert.strictEqual(searchRecipes(index, "chicken").length, 3, "no list searches everything");
});

t("hidden is saved, exported, imported, and merged like made it", () => {
  const s = phone("matt"), a = N.emptyAdditions();
  edit(s, a, { hidden: true });
  assert.strictEqual(N.effective(s, a, key).hidden, true);
  const f = exp(s);
  assert.strictEqual(f.entries[0].hidden, true);
  imp(a, [f]);
  assert.strictEqual(a.recipes[key].hidden, true);
  assert.strictEqual(N.reconcile(s, a), 1);
  assert.strictEqual(N.cleanFields({ made: true }).hidden, false, "older records read as not hidden");
  assert.strictEqual(N.isEmpty(N.cleanFields({ hidden: true })), false);
  // One person hides it while the other marks it made: both survive.
  const b = N.emptyAdditions(), m = phone("matt"), k = phone("kim");
  edit(m, b, { hidden: true });
  edit(k, b, { made: true });
  imp(b, [exp(m), exp(k)]);
  assert.strictEqual(b.recipes[key].hidden, true);
  assert.strictEqual(b.recipes[key].made, true);
});

t("hidden recipes stay out of search and lists unless includeHidden is on", () => {
  const { listRecipes } = require("../search.js");
  const index = flattenRecipes({ cookbooks: [
    { id: "a", title: "Apple Book", recipes: [{ title: "Lemon Chicken", page: 2 }, { title: "Chicken Soup", page: 3 }] }
  ] });
  const byTitle = (x) => index.find((r) => r.title === x);
  byTitle("Chicken Soup").mine = { hidden: true, made: true, ingredients: [], keywords: [] };
  byTitle("Lemon Chicken").mine = { made: true, ingredients: [], keywords: [] };
  assert.deepStrictEqual(searchRecipes(index, "chicken").map((r) => r.title), ["Lemon Chicken"]);
  assert.strictEqual(searchRecipes(index, "chicken", { includeHidden: true }).length, 2);
  assert.deepStrictEqual(listRecipes(index, "made").map((r) => r.title), ["Lemon Chicken"]);
  assert.strictEqual(listRecipes(index, "made", { includeHidden: true }).length, 2);
  assert.strictEqual(searchRecipes(index, "soup", { list: "made" }).length, 0);
  assert.strictEqual(searchRecipes(index, "soup", { list: "made", includeHidden: true }).length, 1);
});

console.log(`\n${pass} passed`);
