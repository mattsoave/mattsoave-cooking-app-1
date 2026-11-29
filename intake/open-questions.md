# Open questions

Questions for Matt that don't block the work. Agents add new ones here instead of asking in chat, each with what was done in the meantime and what to change once it's answered. Answer inline (or reply with the number, like "2: yes") and the agent will apply it and move the item to Answered.

## Open

None right now.

## Answered

- What the F**k Should I Make for Dinner?, the two out-of-pattern pages: cookshelf's numbers are right. Steamed Lobster with Saffron Butter is on 52 and Salmon with Honey and Soy is on 100.
- Barefoot Contessa Foolproof, the sauces, frostings, and toppings made inside other recipes: yes, they're their own recipes. The 11 the index names are added with `add` in `intake/barefoot-contessa-foolproof/overrides.json`, each at its index page and in the chapter of the recipe it belongs to. The book now has 99 recipes. For future books: components with their own index entry count as recipes, even when the contents page doesn't list them.
- Barefoot Contessa Foolproof, Chocolate Peanut Butter Globs: "Globs" is right (checked on the recipe page), as the index prints it.
- Cook This Book, the "Zhoozh It!" sauces and toppings: yes, they're their own recipes. The 33 the index names (Kimchi Ranch, Chile Crisp, Lemony Yog, Craggy Croutons, and so on) are added with `add` in `intake/cook-this-book/overrides.json`, in a "Zhoozh It!" chapter at their index pages. The book now has 128 recipes.
- In Bibi's Kitchen, grandmothers' names in titles: no change. Titles keep the index's form without the "Ma ___'s" ("Kicha (Eritrean Flatbreads)", not "Ma Gehennet's Kicha"), apart from Ma Vicky's Famous Lasagna, which the index prints that way.

- Show the chapter in search results: yes. Every recipe in every book already carries its chapter in `data/recipes.json`, and the result line already shows it ("Book · Chapter · p. N"), so nothing changed. Chapters are stored per recipe rather than looked up from page ranges in the app; the build script derives them from page ranges only for a book whose contents page lists chapters without recipes (Tapas, `chapters.tsv`).
- Sous Vide at Home, Carrots with Yogurt-Dill Dressing and Sunflower Seeds: p. 177, as the chapter opener says (confirmed by Matt). The index's 174 is the beet salad's page. No change.

- Tapas, the uncertain spots: p. 79 is "Sardines Marinated in Sherry Vinegar", with a variation using trout or salmon, so it's one recipe under that title (pages stay 78-79 as indexed; salmon and trout are keywords). P. 38 is "Sautéed Garlic Mushrooms", with a "Sautéed Garlic Zucchini" variation, so the two are one recipe, 38-39, with zucchini as a keyword. P. 77, "Salmon in Mojo Sauce", was right. Tapas now has 41 recipes.
- Anything's Pastable chapter 1: included, for consistency with the other books. The pangrattatos are indexed at p. 24 (the shared method page) plus their own page, so they show as "24, 26" and so on rather than a span like 24-29. The Jarred Tomato Sauce Decision Tree is 30-33 (the TOC gives 30; the index's buying tips, using tips, and decision tree run 30–33). Fun with Pangrattatos has no index entries. The book now has 75 recipes.
- Tapas part-opener pages: there are none, so the reconstructed titles stay, apart from the two confirmed above.
- Tapas book name: the full title, "Tapas: A Classic Collection of Spanish-Style Recipes", is fine. No change.
- Japanese Soul Cooking, which TOC entries count: all of them. The 20 sauces, stocks, coatings, and section intros are back in, so the book has 114 recipes. The five section intros (Furai, Korokke, Itame, Chahan, Wafu Pasta) have no index entries, so they have no keywords; their flags are marked reviewed.
- Indian-ish, which TOC entries count: all of them, including the Essentials chapter (the how-tos and the essays), the 10 condiments, and Raita. The index's notes on pp. 32 and 34 now land on On Chhonk, the Greatest Indian Cooking Technique Ever and A Few of Our Favorite Things as keywords.
- Indian-ish, Kachumber (Salads!): split into the five salads the index names (Basic Kachumber, Beet and Avocado Kachumber, Mung Bean and Potato Kachumber, Avocado, Corn, and Tomato Kachumber, Daikon Radish Kachumber). They're added with a new `add` key in `overrides.json`, and "Kachumber (Salads!)" itself is in `exclude`. Pages are first–last as the index prints them (each starts at the shared p. 106). With everything included, the book has 96 recipes.
- Anything's Pastable, real title on pp. 80–82: the TOC prints "Scallion Oil Bucatini with Runny Eggs". My guess ("Bucatini with Scallion Oil and Runny Eggs") was wrong; the TOC title is now used.
- Anything's Pastable, real title on pp. 188–189: the TOC prints "Garlic-and-Herb Cheese and Potatoes with Pasta Mista". My guess ("Pasta Mista with Garlic-and-Herb Cheese and Potatoes") was wrong; the TOC title is now used.
- Anything's Pastable recipe count: the cover says 81; the app had 65 with chapter 1 excluded, and has 75 (every TOC entry) now that it's included. The remaining gap is probably sub-recipes with no TOC line, such as Yogurt-Garlic Sauce (p.186) and the pesto variations (p.22). Matt is fine with the gap.
- Anything's Pastable author: Dan Pashman is correct (confirmed by Matt). No change needed in `intake/anythings-pastable/book.json`.
- Delete the old markdown sources: yes, once the TSV branch was merged. Done in the merge commit, along with rewriting AGENTS.md for the TSV process.
- Guessed keywords for TOC-only books: skip for now; may come back to it later. If revisited, it touches the TOC capture format (`toc.tsv` now exists), `scripts/build-book.js`, `search.js` (same toggle as index keywords or its own?), the "likely: …" label in `app.js`, tests, and AGENTS.md. Guesses should disappear if that book's index photos arrive later.
- Smarter search matching: not needed. "bean" already matches "beans" because matching is by substring; "beans" not matching "bean" is fine. Checked 2026-11-27: "bean" finds 5 titles, "beans" finds 4 (all but White Bean Soup (fasolada)).
- Greek: Stuffed Grape Leaves with Egg-Lemon Sauce (dolmadakia me avgolemono) is page 7 (the index's page 4 is a misprint). Recorded in `intake/my-big-fat-greek-cookbook/overrides.json`.
- Greek: Roasted Cod with Onions and Potatoes (bakaliaros plaki) is page 110 (the index says 109). Same file.
- Pastable: skip component recipes; collapse page lists to first–last except Kimchi alla Gricia ("124, 131-132"); merge dual-named recipes keeping both names; keep all three Pasta Pizzas. Skipping components was later reversed (chapter 1 is now included, see above). Dual names come from the TOC in its order, e.g. "Ciceri e Tria (Fried and Boiled Noodles with Chickpeas)". Recorded in `intake/anythings-pastable/overrides.json`.
