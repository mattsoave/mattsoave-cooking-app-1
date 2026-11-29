# Indian Instant Pot Cookbook (Urvashi Pitre)

- Photos, in filename order: the cover, three contents photos (chapter 2, chapters 3-4, chapters 5-6), two Recipe Index photos (pp. 148-149), and ten index photos (pp. 150-159).
- The book has three lists of recipes: the contents pages, a "Recipe Index" (every recipe under its Indian and English names, A-Z), and the full index. `toc.tsv` is the contents pages; `index.tsv` is the full index. The Recipe Index isn't transcribed into a file; it was used as a cross-check. Every contents recipe is in it at the same start page, so there were no misprints to catch.
- Titles combine the contents page's two lines the way the index prints them: "Murgh Makhani (Butter Chicken)". Titles with no English line stay as they are ("Chana Masala", "Paneer Biryani").
- Chapter 1 ("Indian Food, Easy & Fast") and the introduction have no recipes.
- The Recipe Index lists recipes the contents pages don't, all inside other pages: Basic Lassi with Variations and Cucumber Raita on p. 35, and Shrikhand with Greek Yogurt on p. 133. They're added with `add` in `overrides.json`, in the chapter of the page they're on. That makes 59 recipes.
- The Recipe Index also names eight lassi variations on p. 35. They're keywords on Basic Lassi with Variations, not their own recipes (see the decision in `open-questions.md`). Savory, Sweet, and What the Heck Is This Yumminess Lassi have no full-index entries, so they're listed under `keywords` in `overrides.json`.
- "Pantry staples, 9-12, 23-39" and the "recommended cooking times" and equipment entries aren't recipes; the build drops them (listed in `review.md`).
