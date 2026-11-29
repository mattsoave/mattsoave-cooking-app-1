# Notes: Sous Vide at Home

- By Lisa Q. Fetterman with Meesha Halm and Scott Peabody (from the cover photo). Subtitle: "The Modern Technique for Perfectly Cooked Meals".
- 15 photos in one Drive zip: the cover (`...035822151`), the main contents page (`...035834153`), the eight chapter openers (`...035926090` to `...040246905`), and the index pp. 276–280 (`...040306567` to `...040349558`). None were rotated.
- Built from the chapter-opener TOCs and the index: 99 recipes, every TOC entry (Matt wants components included). The main contents page lists only chapters and front and back matter (foreword, getting started, conversion charts), which aren't recipes and aren't in `toc.tsv`.
- The chapter openers print white text on black, with each page number set a little below its title's line. The titles and numbers pair up one to one in order, and the index agrees with every pairing except the two below.
- Index pages that disagree with the TOC (the TOC page is used; both flags are marked reviewed):
	- Carrots with Yogurt-Dill Dressing and Sunflower Seeds: the index says 174 (the same page as Beet Salad with Goat Gouda and Pistachios) in both places it's listed; the TOC says 177. Matt confirmed 177.
	- Grapefruit and Earl Grey Margarita: the index says 246, the page of Grapefruit and Earl Grey Tequila, which the margarita uses; the TOC says 247. Probably a spread, so 247 is fine.
- Two inverted index entries were landing on the wrong recipe by page span, so `titles` in `overrides.json` maps them to their real titles: "Sunflower Seeds, Carrots with..." (174, which would otherwise go to the beet salad) and "Margarita, Grapefruit and Earl Grey" (246, which would otherwise go to the tequila).
- "Appogato" and "Piña Kayada" are spelled as printed in the TOC and the index.
- The "See also" lines under Apples, Brandy, Bread, and Fruit are printed as their own sub-lines, so they're transcribed as level-1 rows with no pages.
- The index's technique and gear entries (bags, water bath, food safety, temperature, meal planning) are dropped; the review file lists them.
