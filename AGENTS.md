# AGENTS.md — Cookbook Recipe Finder

A static PWA (no build step, no framework, no backend) hosted on GitHub Pages.
It searches recipe titles across a household's cookbooks and shows the
cookbook and page number. The data is built from photos of each cookbook's
index and table of contents: an agent transcribes the photos into plain rows,
and a script turns the rows into `data/recipes.json`.

Two people in the same household share the cookbooks and work on this app,
Matt (the repo owner) and a housemate, each with their own agent. "The user"
below means whichever of them you're working with. They share responsibility:
either can answer questions, approve commits, and push. Everything an agent
needs is in this file; it doesn't rely on anyone's personal steering.

## Data model

- `data/recipes.json` holds the recipes and **is committed** (unlike a typical
  personal PWA that keeps data in localStorage). It comes from processing photos,
  not from the phone, so committing it means it loads on any device with no
  import step. The repo is public; titles and page numbers are factual index
  data.
- Shape: `{ schemaVersion, cookbooks: [ { id, title, author?, source, recipes: [ { title, page, chapter?, keywords } ] } ] }`.
  - `source`: `"index"` (built from an index, with or without a TOC) or `"toc"`.
  - `page`: a number (`42`) or a string (`"112-114"`, `"124, 131-132"`).
  - `chapter`: from the TOC when the book has one. The app shows it after the
    book name.
  - `keywords`: the headings the index listed the recipe under (ingredients,
    categories, substitute pasta shapes). Searched only when the "Also search
    ingredients & categories" toggle is on.
- **Don't edit a book's entry in `recipes.json` by hand.** Change its intake
  files and rebuild (below).

## Intake files

One folder per book, `intake/<book-id>/`:

- `book.json`: `{ id, title, author?, source, groupBy? }`.
- `index.tsv`: one row per printed index line, in order (optional when the book
  has no index; see below). Columns `photo`,
  `level`, `text`, `pages`.
- Every TSV starts with a header line naming its columns, as listed here.
  The build script reads columns by name and fails without it.
- `toc.tsv` (optional): one row per TOC entry. Columns `photo`, `chapter`,
  `title`, `page` (the start page).
- `chapters.tsv` (optional, only without `toc.tsv`): for a contents page that
  lists chapters but not recipes. Columns `photo`, `chapter`, `page`; each
  recipe gets the last chapter starting at or before its first page.
- `overrides.json`: decisions made during review (see below).
- `notes.md`: book-specific context that isn't obvious from the other files.
- `review.md`: written by the build script. Don't edit it.

Photos live in `source-photos/<book-id>/` and are gitignored (big binaries in a
public repo). They aren't backed up anywhere else.

Photos often arrive as a Google Drive zip
(`drive-download-*.zip`) dropped into the book's folder, or straight into
`source-photos/` with the zip's name given in chat. A zip in `source-photos/`
with no book named is a new book: find the cover photo, make the book's id
from its title, and unzip into `source-photos/<book-id>/`. Otherwise unzip it
into the folder it was dropped in. Don't overwrite (`unzip -n`; on Windows,
`Expand-Archive` into an empty folder), check that every file in the zip is
there, then delete the zip. Drive zips list files out of order; the filenames
still sort into page order.

`intake/open-questions.md` holds questions for the users that don't block the
work, each with what was done in the meantime and what to change once answered.
Add new questions there instead of asking in chat; either user answers them in
bulk.

## Transcribing photos

- **Photo order:** photos are taken in page order, so filenames sort into page
  sequence within each part of the book. Order the rows of each TSV by
  filename. The TOC and the index are separate files, so it doesn't matter
  whether the TOC photos sort before or after the index photos. Check one
  photo's content (e.g. a chapter number) if the order looks off.
- **Large photos:** newer photos are full resolution (2–5 MB). Read a copy
  downsized to 1568px (`sips -Z 1568 <in> --out <scratch>/<name>`), not the
  original.
- **Rotated photos:** some photos come in sideways or upside down, and they
  carry no EXIF orientation tag, so check them by eye. A landscape photo
  (4080×3072 instead of 3072×4080) is either a sideways page or an upright
  two-page spread, and a portrait photo can still be upside down. A contact
  sheet of 400px thumbnails shows all of a book's photos at once: make each
  thumbnail with `sips -Z 400`, pad it to a square with
  `sips -p 400 400 --padColor FFFFFF`, name them `01.jpg`, `02.jpg`, … in
  filename order, then tile them with
  `ffmpeg -i %02d.jpg -vf tile=6x6 -frames:v 1 sheet.jpg` (there's no
  ImageMagick on the Mac). Rotate the original in place with
  `sips -r 90|180|270` (degrees clockwise), then make the reading copy. Once a
  photo is rotated, nothing else depends on it, so don't record rotations in
  `notes.md`.
- **Two-page spreads:** a whole spread downsized to 1568px is too small to read
  reliably. Crop each half into its own reading copy first, for example
  `ffmpeg -i <in> -vf "crop=2200:3072:0:0,scale=-2:1568" <scratch>/<n>-L.jpg`
  and the same with `crop=2200:3072:1880:0` for the right page (the halves
  overlap a little so nothing at the gutter is lost). Rows still use the
  original photo's filename in the `photo` column. In an upside-down spread
  the right crop holds the earlier page, so check the printed page numbers
  and order the rows by them.
- **A long index (20+ pages):** split it across helper agents, each taking a
  run of consecutive pages and writing its own TSV from one shared brief that
  repeats the rules below. Join the files in page order, then check each seam:
  the last row of one file should lead into the first row of the next.
- **On Windows** there's no `sips` or `unzip`. In PowerShell, use
  `Expand-Archive` to unzip, and `System.Drawing` (`Add-Type -A System.Drawing`)
  to make downsized reading copies: load with `[Drawing.Image]::FromFile`,
  draw onto a smaller `Drawing.Bitmap`, and save as JPEG. Rotate with
  `$img.RotateFlip('Rotate90FlipNone')` (or `Rotate180`, `Rotate270`) and save
  over the original. PowerShell reports git's normal progress output as an
  error; check the text, not the exit code. Windows PowerShell's
  `Get-Content`/`Set-Content` can misread UTF-8 and break characters like
  "·" or "é", so change text files (`app.js`, TSVs, JSON) with a small Node
  script or the editor instead. Don't pipe `build-book.js --write` into
  `Select -First`: cutting the output can stop the script before it finishes
  writing `data/recipes.json`.
- **Index rows, exactly as printed:**
  - `level` is the indent: 0 flush left, 1 indented once, 2 twice. A row with
    no pages is a heading; a row with pages is an entry.
  - `text` without the comma that separates it from the page numbers. Join
    wrapped lines into one row.
  - `pages` as printed, with en dashes and short ranges (`102–4`). Italic photo
    pages aren't marked.
  - **Columns flow top to bottom, left column into the top of the right, then
    on to the next photo.** A sub-entry list can continue across a column or
    photo break; keep its level and don't invent a heading. The script carries
    the last heading over and lists each carry-over between photos in
    `review.md`. So skip a repeated heading printed at the break ("Beef
    (cont.)" or "Beef (continued)"), and skip "see also" lines that have no
    page.
  - Copy printed typos as they are and fix them in `overrides.json`, so the fix
    is visible.
- **Capitalization:** keep a title's capitalization as its source prints it
  (or as already stored), except that no title is all lowercase. The build
  script gives an all-lowercase title title case and lists it under
  "Overrides applied" in `review.md`; fix an odd result in `titles`.
- **TOC rows:** titles in normal capitalization (TOCs are often all caps),
  using the index's spelling and casing where it prints the same title. Drop a
  parenthetical that only repeats the title ("BRIAMI (briami)" is "Briami").
  `chapter` is the chapter name from the main contents page.
- Both the TOC and the index get photographed for every book. The agent decides
  whether the TOC is useful. When the main contents page lists only chapters,
  check whether each chapter's opening page lists its recipes (In Bibi's
  Kitchen does); if so, those pages are the TOC, with the chapter name from the
  main contents page. Otherwise use `chapters.tsv`, or skip the TOC.
- **Lesson pages aren't recipes.** Some chapter openers mix technique pages
  ("Getting Started", "Core Techniques", "How to Fry Eggs") with recipes
  (ATK Cooking School Cookbook). Leave the technique entries out of `toc.tsv`.
- **The same dish listed twice** (a step-by-step tutorial and the recipe
  itself, Chocolate Chip Cookies on 596 and 612) is one recipe. Keep the
  recipe's TOC row, drop the tutorial's, and set the page in `pages` to
  `"612 (step-by-step p. 596)"`.

## Building a book

```
node scripts/build-book.js <book-id>            # build, print a summary, write review.md
node scripts/build-book.js <book-id> --compare  # also compare with data/recipes.json
node scripts/build-book.js <book-id> --write    # replace the book in data/recipes.json
```

How the script decides what's a recipe:

- **With `toc.tsv` and no `index.tsv`:** for a book with no index. The TOC
  alone gives the titles, chapters, and pages, with no keywords. Set
  `"source": "toc"`. If the book has no printed contents either, a recipe list
  from a site like cookshelf.app can stand in (screenshots go in the photo
  folder like any photo); say where it came from in the book's `notes.md`.
- **With `toc.tsv`:** the TOC is the list of recipes and the source of titles,
  chapters, and start pages. An index entry printed with a TOC title (or the
  title minus its parenthetical) goes to that recipe; if its page span doesn't
  include the TOC page, it's flagged as a likely index misprint and the TOC page
  wins. Other entries are grouped by page span, and each group goes to the TOC
  recipe whose start page is inside the span; when two TOC recipes fall inside
  one span, each entry goes to the title it shares the most words with.
  Index entries that match no TOC recipe (notes, gear, people, components) are
  dropped and listed in `review.md`. A TOC recipe with no index match keeps its
  TOC page and gets flagged. Other rules in this mode:
  - Index entries printed with an excluded title (a sauce in `exclude`) are
    dropped, so they don't attach to a recipe on the same page.
  - Lowercase entries ("about", "cooking", "Sauces › yakisoba") are never
    taken as a recipe title and don't set a recipe's page span; they can
    still add keywords.
  - An entry whose span covers several TOC recipes but shares no words with
    any of them ("Tenkasu › about, 117, 149") is dropped.
  - A capitalized entry naming a dish that isn't the recipe's title ("Zaru
    Soba" in Cold Soba Variations) becomes a keyword.
  - People ("Vicky, Ma", "Winfrey, Oprah") aren't guessed in this mode. A
    person whose name shares a word with a title attaches to that recipe ("Ma"
    put every grandmother on Ma Vicky's Famous Lasagna), so put every person
    the index lists in `exclude`.
- **Without a TOC, `groupBy: "title"` (default):** one recipe per
  (title + page). For indexes that print each recipe under the same name
  everywhere (the Greek book).
- **Without a TOC, `groupBy: "page"`:** one recipe per page span, with the
  title picked from the entries that share it. For indexes that print recipes
  under many names. Non-recipes are guessed (headings with their own page,
  "notes on", "origins of", "Surname, First"), and entries like "Blender, 17"
  need `exclude`. Spans given the same title are merged into one recipe
  covering all of them ("14" and "14-15" become 14-15). For an index in
  lowercase index phrasing (Tapas), set every title in `pageTitles` and say in
  the book's notes that the titles are reconstructed.

Pages are collapsed to first–last (`68, 69–70` becomes `68-70`), as decided
early on. The exception: when an extra index page is far from the recipe and
isn't part of it (a photo on a chapter opener made Old-Fashioned Chicken and
Dumplings "8, 28"), set the recipe's own page in `pages`. When it's unclear
whether a page belongs to the recipe, keep the range and add it to
`open-questions.md`, or ask the user.
With `toc.tsv`, an index line whose page groups belong to different recipes
("mushrooms, 38–39, 58, 68, 123") also gives its keyword to the recipe that
starts on each group's first page, when exactly one does. It doesn't change
any recipe's pages. Groups a page apart ("313, 314") count as one.
Sub-headings keep their parent as a keyword ("vinegar › white" gives "white
vinegar" as well as "vinegar").

`overrides.json` keys:

- `titles`: `{ "printed text": "corrected text" }`, applied to index rows first.
  A key `"Heading › text"` (heading without its "(s)" or "See also" part, as
  in review.md) changes only that sub-entry, for a sub-entry whose
  text is also a heading or another recipe ("Tilapia › Kachumber" is
  Kachumber Tilapia, not the Kachumber salads).
- `pages`: `{ "title": "page" }`, a corrected or display page.
- `pageTitles`: `{ "span": "title" or ["title", ...] }`, for `groupBy: "page"`.
- `add`: `[ { chapter, title, page } ]`, with `toc.tsv`: recipes the TOC
  doesn't give their own line, treated as extra TOC rows (the five kachumbers
  under Indian-ish's "Kachumber (Salads!)"). Usually paired with an `exclude`
  for the umbrella entry. Also for components the TOC doesn't list one by
  one: sauces, dressings, frostings, and toppings with their own index entry
  are recipes too (decided for Cook This Book and Barefoot Contessa
  Foolproof). Give each its index page, a title in normal order ("Hollandaise
  Sauce, Easy" is Easy Hollandaise Sauce), and the chapter of the recipe it
  belongs to or its own section. Don't ask again.
- `keywords`: `{ "title": ["keyword", ...] }`, extra keywords for a recipe,
  such as the names of variations the index doesn't list, or a label the
  TOC prints next to recipes ("EASY PREP" in Slow Cooker Revolution became
  the keyword "easy prep").
- `matchLowercase`: `true`, with `toc.tsv`, for an index that prints every
  recipe in lowercase ("coffee Stout pancakes", Cooking with Beer). Lowercase
  entries then match a TOC title and set its page span like any title.
- `pageShift`: `{ "from": 114, "by": -2 }`, for an index whose page numbers
  are off by a fixed amount from some page on (Magnificent Meals in a Bowl).
  Every index page at or after `from` moves by `by`. Confirm where the shift
  starts with the user before relying on it.
- `indexPages`: `{ "text" or "Heading › text": "pages" }`, the corrected pages
  for one index line, as they should have been printed. It replaces the
  printed pages and isn't shifted by `pageShift`.
- `exclude`: titles or index text that aren't recipes. With `toc.tsv`, it
  matches an entry's printed text only ("shredding, for soups and stews"),
  not a "Heading › text" key, and drops every entry printed that way. Use it
  for cooking notes that would add a wrong keyword to a recipe on that page.
- `excludeChapters`: TOC chapters to leave out entirely.
- `keep`: undo an automatic non-recipe guess.
- `reviewed`: flag keys from `review.md` that have been checked.

## Adding a cookbook

1. The user adds photos to `source-photos/<book-id>/`.
2. Create `intake/<book-id>/book.json` and transcribe the photos into
   `index.tsv` (and `toc.tsv`).
3. Run the build script and read `review.md`. Resolve each flag in
   `overrides.json`, or add it to `open-questions.md` if the user has to decide.
   Rerun until there are no errors.
4. Run with `--write`, then `node test/search.test.js`.
5. Bump the version when shipping (see below). Commit and push only when the
   user asks.

When naming a recipe to the user (in chat, flags, or open questions), use its full
title as stored, e.g. "Ciceri e Tria (Fried and Boiled Noodles with
Chickpeas)", not a shortened form. Shortened titles make one recipe read like
two.

## Search

- All matching lives in `search.js` (`flattenRecipes`, `searchRecipes`) — the
  single seam, no DOM. Case/accent-insensitive, multi-word AND, substring match.
  `searchRecipes(index, query, { includeKeywords })`:
  - default (toggle off): matches **title only**.
  - `includeKeywords: true`: also matches a recipe's `keywords`, so "tomato"
    surfaces recipes that list tomato even when the title doesn't. It also
    matches the users' own ingredients and keywords (`row.mine`, see My notes).
    Notes text isn't searched. Title matches rank above keyword-only matches.
  - Order, in tiers: every search word is a whole word in the title
    (`wordFits` counts plurals like eggs, tomatoes, berries and the
    describing forms authors use: lemony, herby, tomatoey, peanutty,
    garlicky, cheesy, smoky); the title contains every word but some only
    inside longer words ("Eggplant", "Eggless", "Veggies"). `wordFits` also
    counts "-ed" forms (salted, spiced, charred, curried) and odd plurals
    (leaves, knives). A typed plural counts as its singular ("eggs" finds
    Egg Salad, `baseForms`). Words in a `SAME` group in `search.js` find each
    other: other spellings (chile, chili, chilli), the nicknames authors put
    in titles (cukes, mozz, 'chovies, pepps, brocco, cel sal, cae sal, parmy,
    k-bas, yog), and other names (shrimp and prawns, chickpea and garbanzo).
    These forms are found even when the letters aren't in the title, but
    only as whole words, so "salad" doesn't find "Salsa". When a new book
    titles a dish with a nickname, add a group to `SAME`. Then: keyword-only matches on whole words; other
    keyword-only matches. Inside each tier, favorites (`row.mine.favorite`)
    come first, then titles starting with the query, then alphabetical. So a
    favorite eggplant recipe stays below every egg recipe, as the users asked.
  - `list: "favorite" | "made" | "want"`: search only recipes on that list (see
    Lists under My notes). `listRecipes(index, list)` returns a whole list.
- The toggle ("Also search ingredients & categories") is a checkbox in the
  header; `app.js` persists it in `localStorage` (`cooking.includeKeywords`,
  default off) and shows a "matches: …" hint on keyword-only hits.
- Sort order: a "Sort: Standard | Random" toggle sits under the list pills.
  Standard is the ranking above (or book then title for a list). Random
  orders results with `shuffled(rows, seed)` in `search.js`, which hashes the
  seed with each recipe's book and title, so the same seed gives the same
  order and narrowing a search keeps recipes in the same relative order.
  `app.js` saves the mode and seed in `localStorage` (`cooking.sort`,
  `cooking.sortSeed`), so a random order survives closing the app. Choosing
  Random, or tapping it again, picks a new seed. A list's count line says
  "shuffled" instead of "by book".
- `flattenRecipes` also dedupes by (title + page) within a book, as a backstop.
- `app.js` is the shell: load, render, highlight, recipe detail, export,
  service worker.

## App notes

The icon next to the app title opens an "App notes" sheet, a scratch pad for
ideas about changing the app. It saves as the user types (`localStorage`,
`cooking.appNotes`), on that phone only: it isn't exported, imported, or
committed. Copy puts the text on the clipboard so the user can paste it to
their agent; Clear empties it after a confirm.

## My notes (the users' additions to a recipe)

Tapping a recipe opens a detail screen where the user marks it as a favorite
and adds their own ingredients (specific ones like "ground beef", not the full
list), keywords (free tagging), and written notes. The book's index keywords
show there read-only. Favorites show a star on result cards and in the My notes
list, and come first in search results. Both users' notes merge into one
shared set; there are no per-person notes.

"Made it" (`made: true`) marks a recipe someone has cooked, and "Want to try"
(`want: true`) one someone means to cook. Both work like a favorite: a toggle
next to the favorite button (labels stay short and fixed so all three fit on a
phone; the filled color shows which are on), saved on the same entry, a mark on
result cards and in the My notes list (✓ made, ⚑ want to try). Neither changes
the search order. Records and export files from before they existed read as
false.

**Lists.** Under the search box, "★ Favorites", "✓ Made", and "⚑ Want to try"
buttons (with counts) each show one list. One list is on at a time; tapping it
again turns it off. While a list is on, an empty search shows the whole list
by book then title (`listRecipes`), and search looks only inside the list
(`searchRecipes(..., { list })`). The pressed pill, the search placeholder,
the count line, and the no-results hint say so; there's no separate banner
(the pill already shows it). The list resets on reload.

**Hidden.** "Hide this recipe" at the bottom of the detail screen sets
`hidden: true`, for a recipe nobody will make. It's saved, exported, imported,
and merged like made it. Hidden recipes stay out of search and the lists
unless "Include hidden recipes (N)" in the header is on; that checkbox only
appears once something is hidden, starts off, and isn't saved, so hidden
recipes stay hidden after a reload. While it's off, the count line says how
many hidden recipes were left out ("2 recipes (1 hidden)"), and the
no-results hint says when only hidden recipes match. A hidden recipe shows a
"hidden" pill on its card. `searchRecipes` and `listRecipes` take
`{ includeHidden }`.

- **Two layers.** Edits are saved on the phone first (`localStorage`,
  `cooking.myNotes`). The permanent copy is `data/additions.json`, committed
  and loaded alongside `recipes.json`. It's separate from `recipes.json` so
  that rebuilding a book never touches the notes. The repo is public, so notes
  are too once they're imported.
- **Notes on a phone can be lost.** Until they're imported, they live only in
  that browser. Uninstalling the app or clearing site data erases them, so
  export first.
- **Key:** `<cookbook id>::<recipe title>`. A rebuild that retitles a recipe
  orphans its additions. The build script warns and lists them in
  `review.md` ("Notes left without a recipe", with the recipe now on the same
  page as the likely new title); `node scripts/import-notes.js --check` lists
  them for every book. Fix by renaming the key (and `title`) in
  `additions.json`. A phone that still holds a copy under the old title can
  bring the old key back on its next export; `--check` catches that too.
- **A phone's copy holds the recipe's full state**, not a diff. Clearing
  everything on a recipe imports as an empty record.
- **The rules** (all logic in `notes.js`, no DOM, tested in
  `test/notes.test.js`):
  - A phone keeps its copy of a recipe until the app has that edit, then drops
    it on load and says so on the My notes card.
  - Export (home screen, My notes card) always sends every copy on the phone,
    as `cooking-notes-<phone name>-<id>.json`. Exporting twice is harmless.
    The first export asks for a phone name so conflicts can say whose
    version is whose.
  - If two people changed the same recipe, it merges on its own where it
    can (`merge3`): each phone remembers what the app had when it started
    editing (`base`, `baseFields`), so the merge keeps every mark or tag one
    person changed, added, or removed, and the notes when only one person
    changed them (or both wrote the same). The phone shows the merged result
    straight away, and drops its copy on load when the app already has
    everything it did. People almost always mark rather than unmark, and an
    accidental tap and untap leaves nothing to send, so it can't undo the
    other person's mark.
  - Only notes that both people changed differently are a conflict. Nothing
    is thrown away: the app keeps its copy, the other phone keeps its own
    (shown as "to merge"), and the import reports the conflict. A phone copy
    saved before `baseFields` existed, on a recipe the app already had, also
    can't merge on its own and is a conflict. A person editing their own note
    again after it was imported isn't a conflict.
- **Importing** (the agent does this when a user hands over export files):
  1. `node scripts/import-notes.js <file> [...]` is a dry run. Pass every file
     the users handed over; order doesn't matter.
     Lines starting `~` merged on their own; no action needed.
  2. For each conflict, show the user the app's copy and the incoming one,
     propose a merge (usually keeping both notes), and agree on it with them.
     Put the agreed results in a scratch JSON file keyed by recipe key, each
     value holding `favorite`, `made`, `want`, `hidden`, `notes`, `ingredients`, and
     `keywords`.
  3. Rerun with the same files, `--resolve <that file>` and `--write`. A
     conflict left out stays unresolved and comes back next time, so nothing
     is lost if the users want to decide later.
  4. Ship: bump the version, commit, push. Each phone then drops what the app
     has.
  5. Delete the imported files from `notes-to-import/`. This is safe even with
     a conflict left for later: the phone keeps its copy and the next export
     sends it again.
- Export files are gitignored (`cooking-notes-*.json` and `.txt`, and
  everything in `notes-to-import/`); the data lives on in `additions.json`.
  Share gives a `.txt` file (Android Chrome won't share `.json`) and Download
  gives `.json`; both hold the same JSON, and the import script reads either.
  Users usually drop them in `notes-to-import/`.
- **Marking recipes for a user in chat** ("mark these as made"): don't edit
  `additions.json` by hand. Build an export in Node with `notes.js`: an
  `emptyStore()` with a device name like "Matt (via agent)", one `setEntry`
  per recipe with its full state (start from the app's current record so
  existing notes and tags are kept), then `buildExport`. Save the file in
  `notes-to-import/` and import it as above, so the usual merge and conflict
  checks run. Then delete the file.

## Version rule

- `VERSION` in `app.js` and `CACHE` in `sw.js` change together, once per release,
  in the commit that ships the change. Don't bump while iterating.
- Before bumping, `git fetch` and compare with `origin/main`. If the current
  version was never pushed, it already covers everything since; don't bump
  again.
- Add any new file the page needs to `SHELL` in `sw.js`. The intake files and
  the script aren't needed by the page.

## Tests

- `node test/search.test.js` runs the search-logic tests (pure Node, no deps).
- `node test/notes.test.js` runs the My notes lifecycle tests.
- After changing `scripts/build-book.js`, run every book with `--compare` and
  check that nothing changed unexpectedly.

## Checking UI changes

Checking the UI in a browser is useful but not always critical. If Playwright
doesn't work on the machine, skip the browser check unless the user asks for
one.

- Install `playwright-core` in a scratch folder and point it at the Chromium
  Playwright caches (`~/Library/Caches/ms-playwright/chromium-*/`). Use mobile
  emulation at 390px wide.
- Start the static server inside the test script, bound to `127.0.0.1`, and
  log page errors.
- On an Amazon laptop, install with `--registry=https://registry.npmjs.org/`;
  the internal registry returns a 401 for it.

## Design

- Every color comes from a theme variable in `index.html`, with a dark-mode
  value.
- Phone first.
- Rounded rectangles use `--radius` and `--corner` (squircles where the
  browser supports them). Pills, chips, and buttons stay fully round.

## Local preview

- `python3 -m http.server 8000 --bind 127.0.0.1` then open
  `http://127.0.0.1:8000/`. A phone can only install from the https Pages URL.

## Hosting

- GitHub Pages, public repo `mattsoave/mattsoave-cooking-app-1`, branch `main`,
  folder `/ (root)`. Site: https://mattsoave.github.io/mattsoave-cooking-app-1/
- The branch is `main`, not `mainline` (personal repo).
- Both users have push access. Push only when the user asks, naming the
  branch: `git push origin main`.
- After a push, Pages can serve old files for about 10 minutes. On desktop,
  press Shift-Cmd-R, then Cmd-R. On a phone, close and reopen the app a couple
  of times. If a normal reload shows an old version but a hard reload shows the
  new one, the service worker cache is stale.

## Working in git

- Before starting work, `git fetch` and compare `main` with `origin/main`. The
  other user may have pushed since your last session. If `main` is behind,
  bring it up to date: fast-forward it (`git merge --ff-only origin/main`),
  or, if it also has local commits, rebase them onto `origin/main`
  (`git rebase origin/main`) and re-check the version. Local commits that
  aren't on GitHub yet are normal (another chat on this machine may have made
  them); build on top of them, and remember a push sends them too.
- Run `git push` as its own command, not chained with others or inside a
  script. Kiro Crew's push rule refuses a push it can't check before it runs.
- Before editing, check the branch (`git branch --show-current`) and
  `git status --short`. If there are changes you didn't make, flag them
  instead of editing on top of them. Stage files by name.
- Both users' agents may work at the same time. Use a separate worktree for
  parallel work (`git worktree add -b <branch> ../<folder> main`).
- Merge a single-commit branch by rebasing it onto `main`, then
  `git merge --ff-only`. Merge a multi-commit branch with `--no-ff`.
- Commit titles state the main point; the body says what changed and why, in
  plain language.
