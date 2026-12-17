# Dr. M. Balamuralikrishna: static searchable archive

Live site: https://ryendluri.github.io/balamurali.org/

A self-contained static site (plain HTML, CSS and JavaScript, no server, no database,
no build tools) for searching recordings and compositions of Dr. M. Balamuralikrishna.

- `docs/` is the website. Host it on GitHub Pages (Settings > Pages > Deploy from
  branch > `/docs`), or open it with any static web server.
- `tools/build.py` regenerates `docs/data.js` from a Postgres data-only dump.

## Updating from a new database dump

    python3 -I tools/build.py path/to/new-dump.sql docs

Needs only Python 3 (standard library). User accounts, e-mail addresses,
favourites and other private tables in the dump are ignored and never published.

## Editing songs on the site (owner only)

Open `edit.html` on the site (https://ryendluri.github.io/balamurali.org/edit.html).
It is not linked from the public pages and asks search engines not to index it.
Sign in with a GitHub fine-grained personal access token that has
**Contents: Read and write** on this repository only. The token stays in your browser.

Each Save commits a small change to `docs/edits.js`, and GitHub Pages republishes
the site in a few minutes. `app.js` applies `edits.js` on top of `data.js`:

- an edited recording stores only the fields you changed, so a rebuild from a newer
  dump keeps your changes and still picks up database fixes to other fields;
- recordings and compositions added on the page get ids from 900001 up, clear of
  database ids;
- "Hide from site" leaves a database recording out without deleting it.

`tools/build.py` never touches `edits.js`. If you later put the same change into
the database, open the recording on `edit.html` and press "Undo my changes" (or
"Delete this recording" for one you added) so it is not doubled.

## Schema notes

`tools/parse_dump.py` reads both pg_dump formats: `COPY ... FROM stdin` blocks
(which name their columns) and plain `INSERT` statements. `tools/build.py` maps
fields by column name; the `SCHEMA` lists there give the column order for older
INSERT-only dumps. The current site is built from the final dump of 15 Dec 2026.

## One-file version to download and share

    python3 -I tools/bundle.py docs mbk-archive.html

Produces a single HTML file with everything inlined. It opens by double-click,
works offline (YouTube links need internet; videos open on YouTube rather than
playing inside the file, because YouTube blocks players in local files).
