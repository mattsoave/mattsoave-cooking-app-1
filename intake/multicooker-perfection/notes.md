# Multicooker Perfection (America's Test Kitchen)

- A special issue (2019). Photos: the cover, the main contents page, one opening page per chapter listing its recipes, and the one-page "Index", which lists recipes by category, not by ingredient.
- The chapter pages are the TOC (`toc.tsv`), with chapter names from the main contents page. The chapter pages also print short variations under some recipes (Easy Beef Stew "with Bacon and Mushrooms"); these are keywords on their recipe in `keywords`, as decided for the lassis, Tapas, and the Quick Family Cookbook.
- The Index's categories (Beef and Veal, Pork, Chicken, Seafood, Vegetarian Entrées, Side Dishes, Desserts, ...) are in `index.tsv` as headings, so each recipe gets its category as a keyword. Variation lines under an Index entry weren't transcribed; they're covered by `keywords`.
- Strawberry Topping (p. 95, with the Cheesecake) has its own Index entry under "Sauces, Jams, and More", so it's a recipe under the components rule (`add`). That makes 75 recipes.
