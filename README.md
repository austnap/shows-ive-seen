# Shows I've Seen

A personal theater diary: log every show you see (one entry per show and cast), rate it, review it, add a season and year, attach a photo of the program, and see stats. Plain HTML, CSS and JavaScript with no build step.

This repo holds the public site and the older claude.ai page it grew from:

| Folder | What it is | Where its data lives |
|---|---|---|
| `artifact/` | The source of the private claude.ai artifact, in the older design | The artifact's own database and upload store on claude.ai |
| `standalone/` | The public site at <https://shows.austin-napierski.com>, deployed by GitHub Pages | Firebase project `shows-ive-seen` (Cloud Firestore), plus the cover photos in `standalone/covers/` |

On the public site anyone can read the diary. Only Austin, signed in with Google through the "Owner sign-in" link at the bottom of the page, can add or change shows. Visitors get a read-only view: no Log a show or Upcoming, and show details without edit controls. The Want to see list stays private to the owner.

No credentials, tokens or secrets are in this repo. `standalone/firebase-config.js` holds the Firebase web config, which only names the project; what anyone may read or write is set by `firestore.rules`, which Firebase enforces on its servers.

`artifact/index.html` is byte-for-byte the live claude.ai page as of 2026-12-16 (SHA-256 `f59ad6ecc0c2ff885197e5242d07d51dbdf59427ef09bef973e87d29ac1e6e07`). It contains the subtitle "Austin's theater diary".

## Files

```
artifact/index.html             the claude.ai artifact page (HTML, CSS and JS in one file)
standalone/index.html           the public site's page shell
standalone/style.css            all of its styles
standalone/app.js               all of its logic
standalone/posters/             small (s/) and large (l/) copies of the covers, plus each poster's color (colors.json)
standalone/firebase-config.js   Firebase web config and a hash of the owner's email (ownerEmailSha256)
standalone/firebase-runtime.js  stands in for claude.ai's db and assets services using Firebase
standalone/vendor/firebase/     Firebase JS SDK 13.5.1 compat builds, unchanged (Apache-2.0)
standalone/covers/              program photos copied from the claude.ai artifact, named <upload id>.jpg
tools/make_posters.py           makes standalone/posters/ from standalone/covers/ (needs Pillow)
firestore.rules                 who can read and write what (anyone reads shows, only the owner writes)
firebase.json, .firebaserc      Firebase CLI settings, for the rules and the local emulators
tests/run_smoke.sh              runs the smoke test against local Firebase emulators
tests/smoke_site.py             end-to-end test of the public site with synthetic data
```

## Running it

### Public site

Every push to `main` publishes `standalone/` to GitHub Pages (`.github/workflows/pages.yml`). To try it locally against the real database (read-only unless you sign in as the owner):

1. Serve the folder: `python3 -m http.server 8777 --directory standalone`
2. Open <http://localhost:8777/> (`localhost` is an authorized sign-in domain in Firebase)

### Artifact (claude.ai)

`artifact/index.html` only runs inside claude.ai's artifact runtime, which provides `window.claude.use()`. Opened anywhere else it stops at startup because `claude` is not defined.

To change the live tracker, edit `artifact/index.html` and ask Claude to publish it to the existing artifact. Keep the capability declaration below as it is, or saved data can stop loading.

## Firebase setup

Project `shows-ive-seen` on the free Spark plan, created 2026-12-16:

- Authentication: Google sign-in on. Authorized domains include `shows.austin-napierski.com` and `localhost`.
- Cloud Firestore: default database in `nam5` (United States), standard edition.
- Rules: `firestore.rules`. After a change, paste the file into Firebase console > Firestore > Rules and publish, or run `npx firebase-tools deploy --only firestore:rules`.
- The owner: the Google account whose verified email, lowercased, has the SHA-256 hash in both `ownerEmailSha256` (`standalone/firebase-config.js`) and `firestore.rules`. The page uses the first to show edit controls; the rules use the second to allow writes. The hash keeps the address out of this public repo. To change owner, run `printf %s new@example.com | sha256sum` and update both.

## Editing

- The public site is `standalone/index.html`, `style.css` and `app.js`. A new file must also be added to the copy list in `.github/workflows/pages.yml`, or it won't be published.
- Every show has one poster element that stays on the page. Each view (Stage, Wall, Stars, Years, Theaters, a show page) only works out where the posters go, and `put()` moves them there.
- No framework, bundler or package install. Edit and reload.
- Values from storage are escaped with `esc()` before they go into HTML. Keep that for anything new you render.
- `artifact/index.html` keeps the older design and is not mirrored from `standalone/`.
- Owner-only controls carry the class `owner` or sit behind a `ro()` check.
- Phones come first. The wall has 3 columns below 340px, 4 below 500px and up to 14 on wide screens. The page color comes from the poster on show.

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

### On the public site (Firebase)

`firebase-runtime.js` supplies the same `claude.use("db")` and `claude.use("assets")` calls the page already makes:

- Documents: Cloud Firestore collections `shows` and `upcoming`, same fields as above, updated live with `onSnapshot`.
- Program photos copied from claude.ai: static files `standalone/covers/<id>.jpg`, served by GitHub Pages. The runtime swaps each `/_blob/<id>` address for `./covers/<id>.jpg`.
- New program photos: Firestore collection `covers`, one document per photo (`{data: <JPEG data URL>, at: <ms>}`), with IDs starting `fs-`. The runtime shrinks a photo until it fits in one document (under about 700 KB). Firebase Storage would need the paid Blaze plan, so it is not used.
- Owner check: `<html>` carries the class `ro` until the signed-in account's verified email matches `ownerEmailSha256`. `claude.use()` waits for the saved sign-in to load, so the page knows which mode to start in, and the page reloads when someone signs in or out.
- Write errors from the rules come back as `invalid_argument`, so the page shows "You can view this list but not change it."
- Free-plan limits to keep in mind: 50,000 document reads a day and 1 GiB stored. A visit reads one document per show, which is ample for a personal site.

### View settings

The public site keeps the wall's sort, filter and wall or list choice in localStorage under `showsLook`. The artifact uses `showsUI`, `rateIdx` and `dateIdx`. None of them hold diary content.

## Dependencies

- Fonts: Google Fonts (League Gothic and Instrument Sans; the artifact uses DM Serif Display and Work Sans), loaded from `fonts.googleapis.com` and `fonts.gstatic.com`. Offline, the page falls back to system fonts.
- Firebase JS SDK, served from this site (`standalone/vendor/firebase/`), talking to Google's Firebase servers (`firestore.googleapis.com`, `identitytoolkit.googleapis.com`, `securetoken.googleapis.com`, and `shows-ive-seen.firebaseapp.com` for the sign-in popup).
- Tests only: Python 3 with Playwright, Node (for `npx firebase-tools`) and Java (for the emulators; current firebase-tools wants Java 25, and `FIREBASE_TOOLS=firebase-tools@14` works with older ones).

## Testing

```
tests/run_smoke.sh
```

It starts the Firestore and Auth emulators with the real `firestore.rules` (the owner set to a test account), serves `standalone/` on port 8777, and runs `tests/smoke_site.py`. It never touches the real database. It checks:

- a visitor sees real zeros, no edit controls, no Upcoming, and the Owner sign-in link
- the owner can log a show, rate it, add a season, review and photo, and add a Want to see entry, and it all persists after a reload
- a visitor sees the owner's changes live, including the photo, and gets read-only show details
- the rules refuse writes from visitors and from other signed-in accounts, and refuse visitors reading the Want to see list
- search, filters, swiping, and no sideways scrolling at small phone, phone, sideways phone and desktop sizes

Set `CHROME_PATH` to use an installed Chrome and `SHOTS=<folder>` to keep screenshots.
