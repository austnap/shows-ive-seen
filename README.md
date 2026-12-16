# Shows I've Seen

A personal theater diary: log every show you see (one entry per show and cast), rate it, review it, add a season and year, attach a photo of the program, and see stats. It is a single HTML page with no build step.

This repo holds two versions of the same page:

| Folder | What it is | Where its data lives |
|---|---|---|
| `artifact/` | The exact source of the private claude.ai artifact | The artifact's own database and upload store on claude.ai |
| `standalone/` | The same page plus a small local runtime, so it runs in any browser | This browser only (localStorage and IndexedDB). Starts empty |

No diary entries, cover images, IDs, credentials, tokens or secrets are in this repo. All saved data lives in claude.ai (artifact) or in your browser (standalone), never in these files.

`artifact/index.html` is byte-for-byte the live page as of 2026-12-16 (SHA-256 `f59ad6ecc0c2ff885197e5242d07d51dbdf59427ef09bef973e87d29ac1e6e07`). It contains the subtitle "Austin's theater diary" and a built-in lookup that maps common show titles to drawn cover icons. It contains no saved entries. The standalone copy uses the subtitle "My theater diary" instead.

## Files

```
artifact/index.html          the claude.ai artifact page (HTML, CSS and JS in one file)
standalone/index.html        the same page, loading local-runtime.js, generic subtitle
standalone/local-runtime.js  stands in for claude.ai's db and assets services using browser storage
tests/smoke_standalone.py    end-to-end test of the standalone build with synthetic data
```

## Running it

### Standalone (any browser, no account)

1. Serve the folder: `python3 -m http.server 8777 --directory standalone`
2. Open <http://localhost:8777/>

Opening `standalone/index.html` directly as a file also worked in Chrome during testing. Other browsers may restrict storage for `file://` pages, so a local server is the safer choice.

It starts empty. Everything you add stays in that browser profile, on that device, for that address. A different browser, profile or port starts empty. Clearing site data deletes it, and there is no sync or backup, so treat it as a local sandbox, not a second copy of the claude.ai diary.

### Artifact (claude.ai)

`artifact/index.html` only runs inside claude.ai's artifact runtime, which provides `window.claude.use()`. Opened anywhere else it stops at startup because `claude` is not defined. Use the standalone build to run it locally.

To change the live tracker, edit `artifact/index.html` and ask Claude to publish it to the existing artifact. Keep the capability declaration below as it is, or saved data can stop loading.

## Editing

- Everything is in `index.html`: styles in `<style>`, markup in `<body>`, and all logic in the last `<script>` block (one block, wrapped in `{ }`).
- No framework, bundler or package install. Edit and reload.
- Values from storage are escaped with `esc()` before they go into HTML. Keep that for anything new you render.
- If you change the page, copy the change into both `artifact/index.html` and `standalone/index.html`. The only intended differences between them are the `<script src="./local-runtime.js">` line and the subtitle.
- Narrow layouts: posters show 2 columns at 430px and below, 3 columns up to 600px, larger cards from 601 to 900px, and the original desktop grid above 900px.

## Storage

### Data model

Collection `shows` (one document per show + cast, which the page calls a production):

| Field | Type | Meaning |
|---|---|---|
| `title` | string | Show name |
| `venue` | string | Theater or cast, e.g. `Ruth (Cast 2)` |
| `n` | number | Order logged (diary order) |
| `count` | number ≥ 1 | Times seen with this cast |
| `rating` | 0 or 1, 2, 2.5, 3, 3.5, 4, 4.5, 5 | 0 = not rated. Words: 5 Masterpiece, 4 Great, 3 Good, 2 Weak, 1 Bad. Half steps exist for Weak, Good and Great |
| `fav` | boolean | Favorite |
| `review` | string ≤ 5000 | Comments |
| `cover` | string | Upload ID of the program photo, or empty for a drawn cover |
| `date` | `YYYY` or empty | Year seen. Older entries may hold `YYYY-MM` or `YYYY-MM-DD`, which the page shows as a season |
| `season` | `winter`, `spring`, `summer`, `fall` or empty | Season seen |
| `dateNote` | string | Note on where the date came from |

Collection `upcoming` (Want to see list):

| Field | Type | Meaning |
|---|---|---|
| `title` | string | Show name |
| `venue` | string | Theater |
| `date` | `YYYY-MM-DD` or empty | Planned date |
| `cover` | string | Upload ID, or empty |

How the stats count: Productions = number of `shows` documents. Total viewings = sum of `count`. Show titles = distinct titles with a trailing "Jr" ignored, so Frozen Jr counts as Frozen.

### On claude.ai (artifact)

- Documents: the artifact database, through `claude.use("db")`, collections `shows` and `upcoming`, updated live with `onSnapshot`.
- Program photos: the artifact upload store, through `claude.use("assets")`. Photos are scaled to at most 1200px on the long side (JPEG) before upload and shown from `/_blob/<id>`.
- Declared capabilities: `{"db": {"rules": [{"path": "", "read": "view", "write": "interact"}]}, "assets": {}}`
- The artifact is private to its owner. Sharing is controlled on claude.ai, not in this code.

### In the standalone build

`local-runtime.js` supplies the same `claude.use("db")` and `claude.use("assets")` calls the page already makes:

- Documents: localStorage keys `sis-local:v1:shows` and `sis-local:v1:upcoming`. Each holds a JSON object keyed by document ID.
- Program photos: IndexedDB database `sis-local-covers`, store `covers`. The runtime swaps `/_blob/<id>` image addresses for local images.
- Several open tabs stay in sync through the browser's `storage` event.
- If the browser blocks storage, the page shows its "could not be loaded" error instead of zeros.
- localStorage usually holds about 5 MB, which is ample for text. Photos go to IndexedDB, which allows much more.

### View settings (both versions)

The page also keeps a few view settings in localStorage: `showsUI` (sort, filter, theater, grid or list), `rateIdx` and `dateIdx` (place in Rate all and Add dates). They hold no diary content.

## Dependencies

- Fonts: Google Fonts (DM Serif Display and Work Sans), loaded from `fonts.googleapis.com` and `fonts.gstatic.com`. Offline, the page falls back to Georgia and the system sans-serif.
- No other libraries, CDNs or network calls. The standalone build sends nothing anywhere.
- Tests only: Python 3 and Playwright (`pip install playwright && playwright install chromium`).

## Testing

```
python3 -m http.server 8777 --directory standalone &
python3 tests/smoke_standalone.py
```

The smoke test uses synthetic entries only. It checks:

- starting empty with real zeros
- logging a show, then a rating, season, review and photo
- totals, and that everything persists after a reload
- adding a Want to see entry and moving it to the diary with "I saw it"
- storage keys, isolation between browser profiles, the blocked-storage error, and the 2-column narrow layout with no sideways scrolling

Set `CHROME_PATH` to use an installed Chrome, or `SIS_URL` to test another address.
