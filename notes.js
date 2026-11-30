// Pure logic for the users' own additions to a recipe (favorite, made it,
// want to try, notes, ingredients, keywords). No DOM, so it runs in the browser (window.CookingNotes)
// and in Node (module.exports) for tests and scripts/import-notes.js.
//
// Two or more phones (one per person) edit notes. The rule:
// - A phone keeps its copy of a recipe's notes until the app has that edit,
//   then drops it.
// - Export always sends every copy on the phone; sending one twice is harmless.
// - If two people changed the same recipe, nothing is thrown away: the import
//   reports a conflict and the agent helps the users merge the two versions.
//
// Permanent: data/additions.json, committed.
//   { schemaVersion: 2, recipes: { key: { cookbookId, title, page, favorite,
//     made, want, notes, ingredients, keywords, updatedAt, version, lastFrom,
//     absorbed: { deviceId: editedAt } } } }
//   `version` goes up by one with every change, and `lastFrom` is the phone
//   that made it ("merge" for a resolved conflict). `absorbed` records the latest
//   edit taken from each phone, so that phone knows it can drop its copy.
//   A recipe whose additions were all cleared stays as an empty record, so the
//   phone that cleared it still finds its edit absorbed.
//
// Local (the phone's localStorage):
//   { schemaVersion: 2, deviceId, deviceName, entries: { key: { cookbookId,
//     title, page, favorite, made, want, hidden, notes, ingredients, keywords,
//     editedAt, base } } }
//   `made` means someone has cooked the recipe; `want` means someone wants to
//   try it. `hidden` keeps it out of search and lists unless the user asks
//   for hidden recipes. Files from before any of these existed read as false.
//   `base` is the app's version of the recipe when this phone started editing
//   it (null if the app had none). It's how the import tells "the app hasn't
//   changed since" from "someone else changed it too". `baseFields` is that
//   version's content, so two people's edits can be merged on their own
//   (merge3): marks and tags one by one, and notes when they don't clash.
(function (global) {
  "use strict";

  const SCHEMA = 2;

  function recipeKey(cookbookId, title) {
    return String(cookbookId || "") + "::" + String(title || "");
  }

  function randomId() {
    return Math.random().toString(36).slice(2, 10);
  }

  function emptyStore(deviceId) {
    return { schemaVersion: SCHEMA, deviceId: deviceId || randomId(), deviceName: "", entries: {} };
  }

  function emptyAdditions() {
    return { schemaVersion: SCHEMA, recipes: {} };
  }

  // Bring a store saved by an older app version up to date. Version 1 entries
  // had exportId/updatedAt and no base. If version 1 had already exported an
  // entry and that export was imported, drop it (the old rule).
  function upgradeStore(raw, additions) {
    const s = raw && raw.entries ? raw : emptyStore();
    if (!s.deviceId) s.deviceId = randomId();
    if (s.deviceName == null) s.deviceName = "";
    const imported = new Set((additions && additions.importedExports) || []);
    for (const [k, e] of Object.entries(s.entries)) {
      if (e.exportId && imported.has(e.exportId)) { delete s.entries[k]; continue; }
      if (!e.editedAt) e.editedAt = e.updatedAt || new Date(0).toISOString();
      if (!("base" in e)) e.base = null;
      delete e.exportId; delete e.exportedAt; delete e.updatedAt;
    }
    s.schemaVersion = SCHEMA;
    return s;
  }

  function upgradeAdditions(raw) {
    const a = raw && raw.recipes ? raw : emptyAdditions();
    for (const r of Object.values(a.recipes)) {
      if (!r.version) r.version = 1;
      if (!r.absorbed) r.absorbed = {};
    }
    a.schemaVersion = SCHEMA;
    return a;
  }

  // Trim, drop blanks, dedupe case-insensitively (first spelling wins).
  function cleanList(list) {
    const out = [];
    const seen = new Set();
    for (const raw of list || []) {
      const v = String(raw || "").replace(/\s+/g, " ").trim();
      if (!v) continue;
      const k = v.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(v);
    }
    return out;
  }

  function cleanFields(f) {
    return {
      favorite: !!(f && f.favorite),
      made: !!(f && f.made),
      want: !!(f && f.want),
      hidden: !!(f && f.hidden),
      notes: String((f && f.notes) || "").replace(/\s+$/, ""),
      ingredients: cleanList(f && f.ingredients),
      keywords: cleanList(f && f.keywords)
    };
  }

  function isEmpty(f) {
    return !f.favorite && !f.made && !f.want && !f.hidden && !f.notes && !f.ingredients.length && !f.keywords.length;
  }

  function sameFields(a, b) {
    const x = cleanFields(a), y = cleanFields(b);
    return x.favorite === y.favorite && x.made === y.made && x.want === y.want && x.hidden === y.hidden && x.notes === y.notes &&
      JSON.stringify(x.ingredients) === JSON.stringify(y.ingredients) &&
      JSON.stringify(x.keywords) === JSON.stringify(y.keywords);
  }

  // Has someone other than `deviceId` changed the app's copy since `base`?
  // If the last change came from this same phone, the newer edit just follows
  // on from its own earlier one.
  function changedByOthers(rec, base, deviceId) {
    const appVersion = rec ? rec.version : null;
    if (appVersion === base) return false;
    return !(rec && rec.lastFrom === deviceId);
  }

  function appRecord(additions, key) {
    return (additions && additions.recipes && additions.recipes[key]) || null;
  }

  // What the app had when this phone started editing the recipe. Null base
  // means the app had nothing, so it's known to be empty. Entries saved before
  // baseFields existed don't know, so they can't be merged automatically.
  function baseOf(e) {
    if (e.base == null) return cleanFields({});
    if (e.baseFields) return cleanFields(e.baseFields);
    return null;
  }

  // Combine two people's edits of one recipe, starting from what both began
  // with (`base`). Marks (favorite, made, want) and tags (ingredients,
  // keywords) merge one by one: whatever one side changed, added, or removed
  // is kept. Notes merge only when one side left them alone or both wrote the
  // same thing. Returns the merged fields, or null when the notes clash (or
  // the base is unknown) and a person has to decide.
  const MARKS = ["favorite", "made", "want", "hidden"];
  function merge3(baseRaw, appRaw, incomingRaw) {
    if (!baseRaw) return null;
    const base = cleanFields(baseRaw), a = cleanFields(appRaw), b = cleanFields(incomingRaw);
    const out = {};
    for (const m of MARKS) out[m] = b[m] !== base[m] ? b[m] : a[m];
    if (b.notes === base.notes || b.notes === a.notes) out.notes = a.notes;
    else if (a.notes === base.notes) out.notes = b.notes;
    else return null;
    for (const f of ["ingredients", "keywords"]) {
      const has = (list, v) => list.some((x) => x.toLowerCase() === v.toLowerCase());
      const removedBy = (side, v) => has(base[f], v) && !has(side[f], v);
      out[f] = cleanList(
        a[f].filter((v) => !removedBy(b, v))
          .concat(b[f].filter((v) => !has(base[f], v)))
      );
    }
    return out;
  }

  // What the app shows and searches for one recipe: the phone's copy if there
  // is one, otherwise the app's.
  //   status: "saved"    (only the app's copy, or nothing)
  //           "local"    (phone's copy, not in the app yet)
  //           "conflict" (phone's copy, and someone else changed the app's
  //                       copy since; merged at the next import)
  function effective(store, additions, key) {
    const local = store && store.entries && store.entries[key];
    const rec = appRecord(additions, key);
    if (local) {
      if (!changedByOthers(rec, local.base, store.deviceId)) {
        return Object.assign(cleanFields(local), { status: "local" });
      }
      // Someone else changed it too. If the two merge cleanly, show the merge
      // (the import will make the same one); otherwise show this phone's copy.
      const merged = merge3(baseOf(local), rec || {}, local);
      if (merged) return Object.assign(merged, { status: "local" });
      return Object.assign(cleanFields(local), { status: "conflict" });
    }
    return Object.assign(cleanFields(rec || {}), { status: "saved" });
  }

  // Save an edit. `recipe` is { cookbookId, title, page }.
  // Bringing a recipe back to exactly what the app has drops the phone's copy.
  function setEntry(store, additions, recipe, fields, now) {
    const key = recipeKey(recipe.cookbookId, recipe.title);
    const clean = cleanFields(fields);
    const prev = store.entries[key];
    const rec = appRecord(additions, key);
    if (sameFields(clean, rec || {})) {
      delete store.entries[key];
      return store;
    }
    // Normally the base stays what the app had at the first edit. But if the
    // phone was showing a clean merge with someone else's change (see
    // effective), this edit was made on top of the app's copy, so that copy
    // becomes the new base. That holds even when the result happens to equal
    // the phone's old copy (it undid the other person's change).
    let base = prev ? prev.base : (rec ? rec.version : null);
    let baseFields = prev ? (prev.baseFields || null) : (rec ? cleanFields(rec) : null);
    const rebase = !!(prev && rec && changedByOthers(rec, prev.base, store.deviceId) && merge3(baseOf(prev), rec, prev));
    if (rebase) {
      base = rec.version;
      baseFields = cleanFields(rec);
    }
    if (prev && !rebase && sameFields(clean, prev)) return store; // no real change
    store.entries[key] = Object.assign({
      cookbookId: recipe.cookbookId,
      title: recipe.title,
      page: recipe.page != null ? recipe.page : null
    }, clean, {
      editedAt: (now || new Date()).toISOString(),
      base,
      baseFields
    });
    return store;
  }

  function counts(store, additions) {
    let local = 0, conflict = 0;
    for (const k of Object.keys(store.entries)) {
      if (effective(store, additions, k).status === "conflict") conflict++; else local++;
    }
    return { local, conflict, total: local + conflict };
  }

  // Drop phone copies the app already has: either the app absorbed this
  // phone's edit (directly or in a merge), or the app's copy is identical.
  // Returns the number removed.
  function reconcile(store, additions) {
    let removed = 0;
    for (const [k, e] of Object.entries(store.entries)) {
      const rec = appRecord(additions, k);
      if (!rec) continue;
      const took = rec.absorbed && rec.absorbed[store.deviceId];
      // Also drop it when merging it into the app's copy changes nothing:
      // everything this phone did is already there.
      const merged = changedByOthers(rec, e.base, store.deviceId) ? merge3(baseOf(e), rec, e) : null;
      if ((took && took >= e.editedAt) || sameFields(e, rec) || (merged && sameFields(merged, rec))) {
        delete store.entries[k];
        removed++;
      }
    }
    return removed;
  }

  // An id that's readable in a file name: 2026-11-27-2045-k3f9
  function makeExportId(now, rand) {
    const d = now || new Date();
    const p = (n) => String(n).padStart(2, "0");
    const r = rand || Math.random().toString(36).slice(2, 6);
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}-${r}`;
  }

  // The export file: every copy on the phone. Null when there's nothing.
  function buildExport(store, opts) {
    const o = opts || {};
    const now = o.now || new Date();
    const keys = Object.keys(store.entries).sort();
    if (!keys.length) return null;
    return {
      kind: "cooking-app-notes-export",
      schemaVersion: SCHEMA,
      exportId: o.exportId || makeExportId(now),
      exportedAt: now.toISOString(),
      appVersion: o.appVersion || null,
      deviceId: store.deviceId,
      deviceName: store.deviceName || "",
      entries: keys.map((k) => {
        const e = store.entries[k];
        return {
          key: k, cookbookId: e.cookbookId, title: e.title, page: e.page,
          favorite: !!e.favorite, made: !!e.made, want: !!e.want, hidden: !!e.hidden, notes: e.notes, ingredients: e.ingredients, keywords: e.keywords,
          editedAt: e.editedAt, base: e.base, baseFields: e.baseFields || null
        };
      })
    };
  }

  // Older export files (schema 1) have no device or base. Treat each file as
  // its own device and its entries as starting from nothing, so they apply
  // cleanly to an empty recipe and conflict (never overwrite) otherwise.
  function normalizeExport(file) {
    if (!file || file.kind !== "cooking-app-notes-export" || !file.exportId) {
      throw new Error("Not a cooking-app notes export file.");
    }
    if (file.deviceId) return file;
    return Object.assign({}, file, {
      deviceId: "legacy-" + file.exportId,
      deviceName: "",
      entries: (file.entries || []).map((e) => Object.assign({}, e, {
        editedAt: e.editedAt || e.updatedAt || file.exportedAt, base: null
      }))
    });
  }

  function writeRecord(additions, key, e, content, absorbedFrom, lastFrom, now) {
    const prev = appRecord(additions, key);
    additions.recipes[key] = Object.assign(
      { cookbookId: e.cookbookId, title: e.title, page: e.page != null ? e.page : null },
      cleanFields(content),
      {
        updatedAt: (now || new Date()).toISOString(),
        version: (prev ? prev.version : 0) + 1,
        lastFrom: lastFrom,
        absorbed: Object.assign({}, prev ? prev.absorbed : {})
      }
    );
    for (const [device, editedAt] of absorbedFrom) {
      const a = additions.recipes[key].absorbed;
      if (!a[device] || a[device] < editedAt) a[device] = editedAt;
    }
  }

  // Merge export files into the permanent additions, oldest export first.
  // `resolutions` is { key: { favorite, made, want, hidden, notes, ingredients, keywords } }: the
  // merged result the users agreed on for a conflicted recipe.
  // Returns { applied, skipped, conflicts, resolved }. Conflicts not covered by
  // a resolution are left alone: the app keeps its copy, and each phone keeps
  // its own until the next import, so nothing is lost.
  function applyImports(additions, files, resolutions, now) {
    const res = resolutions || {};
    const report = { applied: [], merged: [], skipped: [], conflicts: [], resolved: [] };
    const sorted = files.map(normalizeExport)
      .sort((a, b) => String(a.exportedAt).localeCompare(String(b.exportedAt)));
    const conflictsByKey = new Map();

    for (const file of sorted) {
      const who = file.deviceName || file.deviceId;
      for (const raw of file.entries || []) {
        const key = raw.key || recipeKey(raw.cookbookId, raw.title);
        const e = Object.assign({}, raw, { key });
        const rec = appRecord(additions, key);
        const took = rec && rec.absorbed[file.deviceId];
        if (took && took >= e.editedAt) { report.skipped.push({ key, who }); continue; }
        if (rec && sameFields(e, rec)) {
          // Same content already there (e.g. both people made the same edit).
          rec.absorbed[file.deviceId] = e.editedAt;
          report.skipped.push({ key, who });
          continue;
        }
        if (!changedByOthers(rec, e.base, file.deviceId) && !conflictsByKey.has(key)) {
          writeRecord(additions, key, e, e, [[file.deviceId, e.editedAt]], file.deviceId, now);
          report.applied.push({ key, who });
          continue;
        }
        // Both changed it. Merge on their own when marks and tags are all that
        // differ, or the notes don't clash.
        const merged = !conflictsByKey.has(key) && merge3(baseOf(e), rec || {}, e);
        if (merged) {
          writeRecord(additions, key, e, merged, [[file.deviceId, e.editedAt]], "merge", now);
          report.merged.push({ key, who });
          continue;
        }
        if (!conflictsByKey.has(key)) {
          conflictsByKey.set(key, { key, app: rec ? cleanFields(rec) : null, incoming: [] });
        }
        conflictsByKey.get(key).incoming.push({ who, deviceId: file.deviceId, editedAt: e.editedAt, entry: e, fields: cleanFields(e) });
      }
    }

    for (const c of conflictsByKey.values()) {
      if (res[c.key]) {
        const first = c.incoming[0].entry;
        writeRecord(additions, c.key, first, res[c.key], c.incoming.map((i) => [i.deviceId, i.editedAt]), "merge", now);
        report.resolved.push(c.key);
      } else {
        report.conflicts.push({ key: c.key, app: c.app, incoming: c.incoming.map((i) => ({ who: i.who, fields: i.fields })) });
      }
    }
    return report;
  }

  const api = {
    recipeKey, emptyStore, emptyAdditions, upgradeStore, upgradeAdditions,
    cleanList, cleanFields, isEmpty, sameFields, merge3, effective, setEntry, counts,
    reconcile, makeExportId, buildExport, applyImports
  };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    global.CookingNotes = api;
  }
})(typeof self !== "undefined" ? self : this);
