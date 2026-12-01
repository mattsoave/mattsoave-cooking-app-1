// Pure Node tests for search.js (no dependencies). Run: node test/search.test.js
const assert = require("assert");
const { flattenRecipes, searchRecipes } = require("../search.js");

const data = {
  cookbooks: [
    {
      id: "a", title: "Book A", author: "Aa", source: "toc",
      recipes: [
        { title: "Chicken Parmesan", page: 10, chapter: "Poultry" },
        { title: "Crème Brûlée", page: 20 }
      ]
    },
    {
      id: "b", title: "Book B", author: "Bb", source: "index",
      recipes: [
        // An index lists the same recipe under several categories, with a range page.
        { title: "Grilled Chicken Salad", page: "5-6", keywords: ["chicken"] },
        { title: "Grilled Chicken Salad", page: "5-6", keywords: ["salads", "chicken"] },
        // Same title as Book A, different book + page: must stay separate.
        { title: "Chicken Parmesan", page: 88, keywords: ["chicken", "pasta"] }
      ]
    }
  ]
};

let pass = 0;
function t(name, fn) { fn(); pass++; console.log("ok -", name); }

const index = flattenRecipes(data);

t("flattens recipes with cookbook + page + source, deduping per cookbook", () => {
  // 2 (Book A) + Grilled Chicken Salad (deduped to 1) + Chicken Parmesan@88 = 4
  assert.strictEqual(index.length, 4);
  const cp = index.find((r) => r.title === "Chicken Parmesan" && r.cookbook === "Book A");
  assert.strictEqual(cp.page, 10);
  assert.strictEqual(cp.chapter, "Poultry");
  assert.strictEqual(cp.source, "toc");
});

t("same title in different cookbooks stays separate", () => {
  const both = index.filter((r) => r.title === "Chicken Parmesan");
  assert.strictEqual(both.length, 2);
  assert.deepStrictEqual(both.map((r) => r.cookbook).sort(), ["Book A", "Book B"]);
});

t("duplicate index entries collapse and merge keywords", () => {
  const salads = index.filter((r) => r.title === "Grilled Chicken Salad");
  assert.strictEqual(salads.length, 1);
  assert.strictEqual(salads[0].page, "5-6"); // range string preserved
  assert.deepStrictEqual(salads[0].keywords.sort(), ["chicken", "salads"]);
  assert.strictEqual(salads[0].source, "index");
});

t("empty query returns nothing", () => {
  assert.strictEqual(searchRecipes(index, "").length, 0);
  assert.strictEqual(searchRecipes(index, "   ").length, 0);
});

t("single-word substring match across cookbooks", () => {
  // Chicken Parmesan (A), Chicken Parmesan (B), Grilled Chicken Salad (B)
  const r = searchRecipes(index, "chicken");
  assert.strictEqual(r.length, 3);
});

t("multi-word is AND", () => {
  const r = searchRecipes(index, "grilled chicken");
  assert.strictEqual(r.length, 1);
  assert.strictEqual(r[0].title, "Grilled Chicken Salad");
});

t("keywords ignored by default (title-only)", () => {
  // "pasta" is a keyword on Chicken Parmesan (Book B) but in no title.
  assert.strictEqual(searchRecipes(index, "pasta").length, 0);
});

t("includeKeywords matches keywords too", () => {
  const r = searchRecipes(index, "pasta", { includeKeywords: true });
  assert.strictEqual(r.length, 1);
  assert.strictEqual(r[0].title, "Chicken Parmesan");
  assert.strictEqual(r[0].cookbook, "Book B");
});

t("title matches rank above keyword-only matches", () => {
  // "chicken" is in two titles and is a keyword on the Book B Parmesan.
  const r = searchRecipes(index, "chicken", { includeKeywords: true });
  assert.ok(r.length >= 2);
  // every title-containing result comes before any keyword-only result
  const titleHits = r.filter((x) => x.title.toLowerCase().includes("chicken"));
  assert.strictEqual(r.slice(0, titleHits.length).every((x) => x.title.toLowerCase().includes("chicken")), true);
});

t("accent-insensitive", () => {
  const r = searchRecipes(index, "creme brulee");
  assert.strictEqual(r.length, 1);
  assert.strictEqual(r[0].title, "Crème Brûlée");
});

t("prefix match sorts first", () => {
  const r = searchRecipes(index, "chicken");
  assert.strictEqual(r[0].title, "Chicken Parmesan"); // starts with query
});

t("whole words rank above words inside longer words (egg, not eggplant or veggies)", () => {
  const idx = flattenRecipes({ cookbooks: [{ id: "b", title: "B", recipes: [
    { title: "Roasted Eggplant", page: 1 },
    { title: "So Many Veggies Bowl", page: 2 },
    { title: "Jammy Eggs with Yogurt", page: 3 },
    { title: "Fancy French Egg Salad", page: 4 },
    { title: "Eggplant Parmesan", page: 5 }
  ] }] });
  const titles = searchRecipes(idx, "egg").map((x) => x.title);
  assert.deepStrictEqual(titles.slice(0, 2), ["Fancy French Egg Salad", "Jammy Eggs with Yogurt"]);
  assert.deepStrictEqual(titles.slice(2), ["Eggplant Parmesan", "Roasted Eggplant", "So Many Veggies Bowl"]);
});

t("a whole word can end in s or es (tomato finds tomatoes first)", () => {
  const idx = flattenRecipes({ cookbooks: [{ id: "b", title: "B", recipes: [
    { title: "Tomatoland Pie", page: 1 }, { title: "Stewed Tomatoes", page: 2 }
  ] }] });
  assert.deepStrictEqual(searchRecipes(idx, "tomato").map((x) => x.title), ["Stewed Tomatoes", "Tomatoland Pie"]);
});

t("describing forms count as the whole word (peanutty, lemony, garlicky, cheesy); eggless doesn't", () => {
  const idx = flattenRecipes({ cookbooks: [{ id: "b", title: "B", recipes: [
    { title: "Peanut Butter Bars", page: 1 }, { title: "Peanutty Pork Noodles", page: 2 },
    { title: "Lemony Yog", page: 3 }, { title: "Garlicky Panko", page: 4 },
    { title: "Cheesy Grits", page: 5 }, { title: "Smoky Mayo", page: 6 },
    { title: "Herby Peas", page: 7 }, { title: "Tomatoey Toast", page: 8 },
    { title: "Mixed Berries", page: 9 }, { title: "Eggless Pancakes", page: 10 },
    { title: "Fancy Egg Salad", page: 11 }
  ] }] });
  const first = (q) => searchRecipes(idx, q).map((x) => x.title);
  assert.deepStrictEqual(first("peanut"), ["Peanut Butter Bars", "Peanutty Pork Noodles"]);
  const wholeWord = (q, title) => { const r = searchRecipes(idx, q); return r.findIndex((x) => x.title === title); };
  // Each is found, and ranks as a whole-word match (first).
  for (const [q, title] of [["lemon", "Lemony Yog"], ["garlic", "Garlicky Panko"], ["cheese", "Cheesy Grits"],
    ["smoke", "Smoky Mayo"], ["herb", "Herby Peas"], ["tomato", "Tomatoey Toast"], ["berry", "Mixed Berries"]]) {
    assert.strictEqual(wholeWord(q, title), 0, `${q} -> ${title}`);
  }
  assert.deepStrictEqual(first("egg"), ["Fancy Egg Salad", "Eggless Pancakes"], "eggless is below egg");
});

t("plurals, -ed forms, and other spellings and names find the same recipes", () => {
  const idx = flattenRecipes({ cookbooks: [{ id: "b", title: "B", recipes: [
    { title: "Fancy French Egg Salad", page: 1 },
    { title: "Armenian Spiced Lamb", page: 2 }, { title: "Salted Almonds", page: 3 },
    { title: "Charred Broccoli", page: 4 }, { title: "Curried Lentils", page: 5 },
    { title: "Chili Crisp Pasta", page: 6 }, { title: "Green Chile Sauce", page: 7 },
    { title: "Spicy Cukes", page: 8 }, { title: "Big Shells with Escarole, 'Chovies & Mozz", page: 9 },
    { title: "Ants on a Log Cel Sal", page: 10 }, { title: "The Cae Sal", page: 11 },
    { title: "Plantains with Coconut and Prawns", page: 12 }, { title: "Stuffed Grape Leaves", page: 13 },
    { title: "K-bas & Cabbage Soup", page: 14 }, { title: "Salsa Verde", page: 15 }, { title: "Lemony Yog", page: 16 }
  ] }] });
  const titles = (q) => searchRecipes(idx, q).map((x) => x.title);
  const finds = (q, title) => assert.ok(titles(q).includes(title), `"${q}" should find ${title}`);
  finds("eggs", "Fancy French Egg Salad");                 // 1: typing a plural
  finds("spice", "Armenian Spiced Lamb");                  // 2: -ed forms
  finds("char", "Charred Broccoli");
  finds("curry", "Curried Lentils");
  finds("chile", "Chili Crisp Pasta");                     // 3: spellings
  finds("chili", "Green Chile Sauce");
  finds("cucumber", "Spicy Cukes");                        // 4: nicknames
  finds("anchovies", "Big Shells with Escarole, 'Chovies & Mozz");
  finds("mozzarella", "Big Shells with Escarole, 'Chovies & Mozz");
  finds("celery salad", "Ants on a Log Cel Sal");
  finds("caesar", "The Cae Sal");
  finds("kielbasa", "K-bas & Cabbage Soup");
  finds("yogurt", "Lemony Yog");
  finds("shrimp", "Plantains with Coconut and Prawns");    // 5: two names
  finds("leaf", "Stuffed Grape Leaves");                   // 6: odd plurals
  // Nicknames only count as whole words: "salad" doesn't find Salsa Verde.
  assert.ok(!titles("salad").includes("Salsa Verde"));
  // And the salted almonds rank as a whole-word match for "salt".
  assert.strictEqual(titles("salt")[0], "Salted Almonds");
});

t("favorites come first only inside a tier: a favorite eggplant stays below every egg recipe", () => {
  const idx = flattenRecipes({ cookbooks: [{ id: "b", title: "B", recipes: [
    { title: "Roasted Eggplant", page: 1 }, { title: "Eggplant Parmesan", page: 2 },
    { title: "Fancy French Egg Salad", page: 3 }, { title: "Jammy Eggs", page: 4 }
  ] }] });
  const byTitle = (x) => idx.find((r) => r.title === x);
  byTitle("Roasted Eggplant").mine = { favorite: true, ingredients: [], keywords: [] };
  byTitle("Jammy Eggs").mine = { favorite: true, ingredients: [], keywords: [] };
  assert.deepStrictEqual(searchRecipes(idx, "egg").map((x) => x.title),
    ["Jammy Eggs", "Fancy French Egg Salad", "Roasted Eggplant", "Eggplant Parmesan"]);
});

t("shuffled gives the same order for the same seed and a new one for another seed", () => {
  const { shuffled } = require("../search.js");
  const recipes = [];
  for (let i = 0; i < 30; i++) recipes.push({ title: `Recipe ${i}`, page: i });
  const idx = flattenRecipes({ cookbooks: [{ id: "b", title: "B", recipes }] });
  const order = (seed) => shuffled(idx, seed).map((r) => r.title).join("|");
  assert.strictEqual(order("123"), order("123"), "same seed, same order");
  assert.notStrictEqual(order("123"), order("456"), "new seed, new order");
  assert.notStrictEqual(order("123"), idx.map((r) => r.title).join("|"), "not the standard order");
  assert.strictEqual(shuffled(idx, "123").length, idx.length);
  // A subset keeps the same relative order, so narrowing a search doesn't reshuffle.
  const sub = idx.filter((r, i) => i % 3 === 0);
  const full = shuffled(idx, "123").filter((r) => sub.includes(r)).map((r) => r.title);
  assert.deepStrictEqual(shuffled(sub, "123").map((r) => r.title), full);
});

console.log(`\n${pass} tests passed`);
