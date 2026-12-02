# The Complete Cooking for Two Cookbook (America's Test Kitchen)

- The recipe list comes from the spread that opens each of the 17 chapters (photos 3-19), which lists the chapter's recipes with start pages under small headings ("Hearty Soups", "Chowders"). Chapter names are the full titles from the main contents page (photo 2).
- Indented lines on those pages are variations with no page of their own. Each is its own recipe. Lines starting "with" build the title from the parent: appended when the parent has no "with" ("Hearty Chicken Noodle Soup with Leeks, Fennel, and Orzo"), and replacing the parent's "with ..." part when it has one ("Sautéed Pork Cutlets with Lemon-Caper Sauce"). Other lines are full titles as printed.
- A variation's page is the index's page for it, which is often the page after its parent (Curried Lentil Soup is 40; Lentil Soup is 39). These are set in `pages`.
- Retitled to the index's names: the three omelet fillings are "... Omelet Filling" (p. 334), and the two sauces printed under Grilled Shrimp Skewers are Spicy Lemon-Garlic Sauce and Chermoula Sauce (p. 267).
- The FAST (red square) and LIGHT (yellow square) labels became the keywords "fast" and "light", and each recipe's small heading became a keyword ("chowders", "main course salads"), except "Vegetable Side Dishes A-Z", which only repeats the chapter name.
- The intro section, "The Basics of Cooking for Two" (pp. 2-25), has no recipe list, but its "putting leftover ingredients to work" pages (pp. 9-13) hold short recipes the index prints in bold, such as Quick Kimchi and Mexican Beer and Tomato Cocktail (Chavela). Those 35 are added with `add` under that chapter.
- The index lists the photos on each chapter's opening spread, so ranges like "Classic Beef Stew, 44, 46–47" start on the opener. Those are trimmed to the recipe's own pages in `pages`.
- Creamy Curried Cauliflower Soup: the chapter page prints 34 and the index prints 35. The chapter page wins.
- Index heading "Pepper(s) (Bell)" is renamed "Bell Pepper(s)" in `titles` so the keyword reads "bell pepper".
- The index (pp. 418-440) was transcribed from photos split into single pages.
