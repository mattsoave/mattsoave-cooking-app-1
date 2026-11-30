#!/usr/bin/env node
// Merge notes exported from the app into data/additions.json.
//
//   node scripts/import-notes.js <export.json> [more.json ...]       # dry run: what would change, plus conflicts
//   node scripts/import-notes.js <export.json> ... --write           # write data/additions.json
//   node scripts/import-notes.js <export.json> ... --resolve merged.json --write
//   node scripts/import-notes.js --check                             # additions whose recipe is gone
//
// When two people changed the same recipe, marks and tags merge on their own
// (each change, addition, or removal is kept; see merge3 in notes.js), and so
// do notes that only one of them changed. A conflict is left when both changed
// the notes differently. The script never picks one: it prints the app's copy
// and each incoming copy, and leaves the recipe as it is. The agent proposes a merge, the users agree on it, and it goes in
// a resolutions file: { "<key>": { "favorite", "made", "want", "hidden", "notes", "ingredients", "keywords" } }.
// Rerun with the same export files plus --resolve. Unresolved conflicts stay
// on each phone, so nothing is lost; they come back at the next import.
// See notes.js for the rules.
"use strict";
const fs = require("fs");
const path = require("path");
const N = require("../notes.js");

const root = path.join(__dirname, "..");
const additionsPath = path.join(root, "data", "additions.json");
const recipesPath = path.join(root, "data", "recipes.json");

function readJson(p) { return JSON.parse(fs.readFileSync(p, "utf8")); }

function recipeKeys() {
  const data = readJson(recipesPath);
  const keys = new Set();
  for (const cb of data.cookbooks || []) {
    for (const r of cb.recipes || []) keys.add(N.recipeKey(cb.id, r.title));
  }
  return keys;
}

// Stable, diff-friendly output: recipes sorted by key.
function writeAdditions(additions) {
  const sorted = {};
  for (const k of Object.keys(additions.recipes).sort()) sorted[k] = additions.recipes[k];
  fs.writeFileSync(additionsPath, JSON.stringify({ schemaVersion: additions.schemaVersion, recipes: sorted }, null, 2) + "\n");
}

function show(label, f) {
  if (!f) { console.log(`    ${label}: (nothing)`); return; }
  console.log(`    ${label}:`);
  console.log(`      favorite: ${f.favorite ? "yes" : "no"}`);
  console.log(`      made it: ${f.made ? "yes" : "no"}`);
  console.log(`      want to try: ${f.want ? "yes" : "no"}`);
  console.log(`      hidden: ${f.hidden ? "yes" : "no"}`);
  if (f.ingredients.length) console.log(`      ingredients: ${f.ingredients.join(", ")}`);
  if (f.keywords.length) console.log(`      keywords: ${f.keywords.join(", ")}`);
  if (f.notes) console.log(`      notes: ${JSON.stringify(f.notes)}`);
}

function main() {
  const args = process.argv.slice(2);
  const write = args.includes("--write");
  const check = args.includes("--check");
  const ri = args.indexOf("--resolve");
  const resolvePath = ri >= 0 ? args[ri + 1] : null;
  const files = args.filter((a, i) => !a.startsWith("--") && !(ri >= 0 && i === ri + 1));
  const additions = N.upgradeAdditions(fs.existsSync(additionsPath) ? readJson(additionsPath) : null);
  const known = recipeKeys();

  if (check || !files.length) {
    const orphans = Object.keys(additions.recipes).filter((k) => !known.has(k));
    console.log(`${Object.keys(additions.recipes).length} recipes with additions.`);
    if (orphans.length) {
      console.log(`\nNot in recipes.json (retitled or removed? rename the key and title):`);
      for (const k of orphans) console.log("  - " + k);
      process.exitCode = 1;
    } else {
      console.log("Every addition matches a recipe.");
    }
    if (!files.length) return;
  }

  const exports = files.map((f) => readJson(f));
  const resolutions = resolvePath ? readJson(resolvePath) : {};
  const r = N.applyImports(additions, exports, resolutions);

  for (const f of exports) {
    console.log(`${f.exportId}: ${(f.entries || []).length} entries from ${f.deviceName || f.deviceId || "an older app version"}`);
  }
  console.log("");
  for (const x of r.applied) console.log(`  + ${x.key} (from ${x.who})`);
  for (const x of r.merged) console.log(`  ~ ${x.key} (from ${x.who}, merged on its own with the app's copy)`);
  for (const k of r.resolved) console.log(`  = ${k} (merged)`);
  console.log(`  ${r.skipped.length} already in the app`);
  for (const k of new Set([...r.applied.map((x) => x.key), ...r.merged.map((x) => x.key), ...r.resolved])) {
    if (!known.has(k)) console.log(`  ? ${k} isn't in recipes.json; check the title`);
  }

  if (r.conflicts.length) {
    console.log(`\n${r.conflicts.length} conflict(s): both people changed these recipes. Merge with the users, then rerun with --resolve.`);
    for (const c of r.conflicts) {
      console.log(`\n  ${c.key}`);
      show("in the app now", c.app);
      for (const i of c.incoming) show(`from ${i.who}`, i.fields);
    }
  }

  if (write) {
    writeAdditions(additions);
    console.log(`\nWrote ${path.relative(root, additionsPath)}. Bump the version and ship it; each phone then drops what the app now has.`);
  } else {
    console.log("\nDry run. Add --write to save.");
  }
}

main();
