# Magnificent Meals in a Bowl Cookbook (Gabrielle Garcia)

- Photos: the cover, the two contents pages (the TOC, 88 recipes in six chapters), and the index pp. 142-144.
- The index marks vegetarian recipes with * and vegan ones with **. The marks aren't in `index.tsv` (they'd break title matching); they're the keywords "vegetarian" and "vegan" in `keywords`, with vegan recipes getting both.
- Dressings and sauces each have their own index entry under "sauces and dressings", so all 55 are recipes (`add`), in the chapter of the bowl they go with. That makes 143 recipes.
- From p. 114 on, the index prints pages 2 higher than the book (it puts Chicken, Citrus & Wild Rice on 142, where the index starts). Matt checked: BBQ Pork & Polenta starts on 112, as the contents says. `pageShift` moves every index page from 114 on back by 2, and the dressings in `add` use the corrected pages.
- The index also puts Creamy Pesto Sauce, basil, and pesto on 112-13, but the sauce is part of Pesto, Greens & Grains on 116 (Matt checked). Fixed in `indexPages`.
- The index lists Quick Greek Rice Bowls at 119; the contents page's 141 is used.
