# Slow Cooker Revolution (America's Test Kitchen)

- Photos: the cover, the main contents page (chapters only, p. 2), one opening page per chapter listing its recipes (these are the TOC), and the index pp. 141-144. The chapter names come from the main contents page.
- The cover says 60 recipes, and the chapter pages list 60. Twelve more are side recipes the index lists under "On the Side" (Buttery Croutons, Saffron Rouille, ...) and "Related Recipe(s)" (Toasted Bread Crumbs, ...). They're added in `overrides.json` with the chapter of the recipe they go with, for 72 in all.
- The index misprints Curried Chickpea Soup as "Curried Chicken Soup" under "Curried dishes"; fixed in `titles`.
- Six recipes have an index entry that adds a far-off page, a chapter-opener photo or a photo on another page (Old-Fashioned Chicken and Dumplings "8, 28"). Their pages are set to the recipe's own page in `pages`.
- The chapter pages mark some recipes "EASY PREP". The index doesn't, so it's added as the keyword "easy prep" in `keywords`.
- Excluded index text is cooking notes that would otherwise add a wrong keyword ("shredding, for soups and stews" put "beef" on Homey Chicken Stew).
- The index prints "Heading (cont.)" at column breaks and "see also" lines with no page; neither was transcribed.
