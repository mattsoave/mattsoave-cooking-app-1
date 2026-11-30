# Cooking with Beer (Mark Dredge)

- Photos: the cover, the contents page (the TOC, 67 recipes in six chapters; the Introduction's essays are left out), and the index pp. 142-143.
- The index prints nearly every recipe in lowercase ("coffee Stout pancakes"), so `matchLowercase` lets those entries match their TOC title.
- For 12 recipes the index gives the page after the TOC's (Hefeweizen French Toast 24 in the TOC, 25 in the index), probably the page the recipe text starts after its photo. The TOC page is used; the flags are marked reviewed.
- Sauces, sides, and other components with their own index entry (Smoky Bacon Ketchup, Hop Salt, Guacamole, Stout Mash, ...) are recipes under the components rule, 31 in `add`, titled in normal capitalization and mapped from the index text in `titles`. That makes 98 recipes.
- Variations become keywords: the cheese sauce's mac 'n' cheese, cauliflower cheese, croque monsieur, rarebit burger, and Welsh rarebit on The Ultimate Beer Cheese Sauce, and the two soda bread variations on Beer Soda Bread.
- The index's beer-style entries (Belgian Blonde, IPA, Stout, ...) point at the beer-style guide on pp. 10-14 and are dropped.
