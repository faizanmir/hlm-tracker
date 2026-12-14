# CLAUDE.md — HLM Block Tracker: hosting handoff

The app is live at **https://hlm-tracker-jmelu.web.app** (Firebase Hosting). It is being migrated, one deployable step at a
time, to React + Vite + TypeScript: step 1 (Vite and TypeScript shell, Firebase Hosting) is done; the app code itself is
mostly the original vanilla module in `src/main.js`, with its pure logic in `src/model/` (step 2), its synced state in
`src/store.ts` (step 3), and the Rules tab (step 4), Block tab and empty state (step 5) Compare tab (step 6), Week log tab (step 7) and Train tab (step 8) in React. Each later step moves one more tab to React. The old GitHub Pages address redirects to the new one.

## What this is

A single-page web app for tracking Faizan's 11-week HLM powerlifting block day by day
(block runs Mon 5 Oct 2026 → Sun 20 Dec 2026). It was converted from his spreadsheet
`HLM_11_Week_Program_v2.xlsx`. For every session it shows the prescribed loads and logs
kg / reps / RPE / done per set, plus bar speed, left-trap notes, session notes, a weekly
recovery log (bodyweight, sleep/appetite/motivation 1–5) and the Week 11 max estimate.

Decisions already made by the user — do not reopen them:
- **Hosting:** Firebase Hosting, built with Vite. Public repo on GitHub.
- **Front end:** React + Vite + TypeScript (migration in progress), tests with Vitest + React Testing Library.
- **Backend:** Firebase **Firestore**.
- **Auth:** **Google sign-in** (Firebase Auth); data locked to the signed-in user's UID.

## Files

| File | Purpose |
|---|---|
| `index.html` | Page markup and CSS. Vite's entry: it loads `src/main.js`. |
| `src/main.js` | The app's state, Firestore sync, rendering and events (vanilla, until the React steps replace it). Imports Firebase from npm (`firebase@10.12.2`), `../program.js`, `../config.js` and `src/model/`. |
| `src/model/` | Pure TypeScript, no DOM or Firebase: `dates` (week and day of a date), `format`, `block` (`planBlock`, `pickBlock`), `logs` (log IDs, merge, legacy copy, auto-tick), `stats` (progress, best sets, weekly totals, max estimates), `upload` (CSV upload check and preview), `compare` (the Compare table's rows and changes), `charts` (chart scales and bar and line geometry), `weeklog` (praise and main-lift table), `train` (prescriptions, set inputs, ticks, the last-week line, the day's max estimate). Every input is a parameter, today's date included. Tests: `npm test` (Vitest, `src/**/*.test.ts`); `npm run build` runs them too. |
| `src/views/` | React views. `mount.tsx` (`sharedView`) lets React and the string renderers share `#app`: React renders the tabs that have moved (every tab and the no-plan state; the sign-in screen is still a string) and unmounts before any other tab writes `innerHTML`. Views get data and action callbacks as props; `src/main.js` builds them. Component tests use React Testing Library in jsdom. |
| `program.d.ts` | Types for `program.js` (which stays JavaScript for the MCP server). Change both together. |
| `program.js` | Pure program model shared with the MCP server: `validateProgram`, CSV import, overlap check, template. No DOM, no Firebase. |
| `package.json`, `vite.config.ts`, `tsconfig.json` | Build: `npm run build` type-checks (`tsc --noEmit`) and writes `dist/`. Dev server: `npm run dev`. Vite hashes asset file names, so a new release never mixes with cached old files. |
| `config.js` | `export const firebaseConfig = {...}`. **Currently placeholders (`REPLACE_ME`)**. While it holds placeholders the app shows a "Finish setup" screen. |
| `firestore.rules` | Security rules: only `users/{uid}/**` is readable/writable, and only by that uid. Everything else is denied. |
| `firebase.json` | Firestore rules, functions, and hosting (`dist/`, built before each deploy; `index.html` no-cache, `assets/` cached for a year). |
| `docs/index.html` | The page GitHub Pages serves at the old address: it redirects to the Firebase Hosting URL. |
| `functions/` | MCP server (Cloud Function `mcp`, asia-south1, Node 22). Connector URL `https://mcp-993488959745.asia-south1.run.app/mcp`. OAuth 2.1 with DCR + PKCE; sign-in is Firebase Google sign-in, owner only (`OWNER_UID` in gitignored `functions/.env`). Tests: `cd functions && npm test`. Deploy: `firebase deploy --only functions`. |
| `README.md` | Human-readable setup notes (the same steps as below, in short). |

## Architecture (enough to debug, not to rewrite)

- **The app has no program of its own.** Every block, the HLM block included, is a plan document in `programs/`.
  The HLM block's loads were generated once from the spreadsheet formulas and checked against it; they now live only in
  `programs/hlm` (refs = 1RM inputs, `sections` = rules, warnings and open items). Change them there, through the MCP server.
- **Data model (Firestore):**
  ```
  users/{uid}/settings/main     { s, b, d, updatedAt }                  // 1RM inputs for version 1 programs only
  users/{uid}/sessions/w4-mon   { sets: { "<exerciseId>": { "<setIndex>": {w, r, rpe, done} } },
                                  warm: {"0":true,...}, extra: {"<exerciseId>": {"<fieldId>": value}}, notes, done, updatedAt }
                                // set entries may also hold time and dist (cardio). Older docs keep bar speed and trap notes
                                // at speed: {exerciseId} and trap: {exerciseId}; the app still reads them (extraVal).
  users/{uid}/weeks/w4          { bw, sleep, appetite, motivation, note, updatedAt }
  ```
  Session IDs: `w{1..11}-{mon|tue|wed|thu|fri|sat|sun}`. At most 77 session docs plus 11 week docs plus 1 settings doc.
  ```
  users/{uid}/programs/{programId}   plans; version 2 format documented above validatePlanV2() in program.js
  users/{uid}/sessions/{programId}~w1-mon , users/{uid}/weeks/{programId}~w1   logs for those plans
  users/{uid}/program_history/{programId}~{savedAt}   replaced versions {programId, savedAt, program}
  users/{uid}/settings/migration     { hlmLogs: true } once the HLM logs are copied to hlm~ IDs
  ```
  Every view reads the selected block through `B`, built by `planBlock()` from a version 2 plan only.
  Version 1 programs are upgraded on read (`upgradeV1`, 1RM inputs from settings/main).
  `programs/hlm` is the HLM block as a version 2 plan: rules, warnings and open items are its `sections`, the 1RMs its `refs`.
  With no valid program the app shows an empty state (upload, data tools). A version 1 program with no 1RM inputs set
  shows its percentage loads as percentages.
  HLM logs started at unprefixed IDs (w4-mon, w4). `migrateHLMLogs()` copies them to hlm~ IDs (fill-only, bar speed and trap
  into `extra`), checks the copy against the server, then sets settings/migration; only then does the app read hlm~ IDs.
  The originals are never changed or deleted. It runs once per sign-in, so sets logged since by an old app version are added.
  A program that fails `validateProgram()` is skipped and listed on the Block tab.
- **Store** (`src/store.ts`, `createStore`): the synced data (`store.data`: sessions, weeks, programs, settings, migration),
  one live listener per collection under `users/{uid}`, and the sync status. It reaches Firestore only through a `Remote`
  (`src/remote.ts` in the app, a fake in `src/store.test.ts`), and timers and the online flag are passed in too.
- **Writes** go through `store.patch(col, id, fragment)`. It merges the fragment locally, debounces for 500 ms per document,
  then merge-writes **only the changed fields**, so two devices editing different sets of the same day don't clobber each
  other. Signing out (or in as someone else) sends any edit still waiting for its debounce first.
- **Reads:** a document with an unsent local edit skips incoming snapshots. `store.subscribe` fires after each snapshot;
  the page doesn't redraw while an input has focus (`requestRender` waits). One-off writes (CSV upload, JSON import,
  HLM log copy) still call Firestore directly from `src/main.js`.
- **Offline:** `initializeFirestore(..., {localCache: persistentLocalCache({tabManager: persistentMultipleTabManager()})})`.
- **Auth:** `signInWithPopup(GoogleAuthProvider)`. The popup is used on purpose, not a redirect: redirect sign-in breaks under browser storage
  partitioning when the page's domain (`*.web.app`) differs from the auth domain (`*.firebaseapp.com`).
- **Backup:** Block tab → "Your data" → Export JSON / Import JSON (batch write) / Sign out.
- The glue code was tested against in-memory stubs of the Firebase SDK: fragment writes, snapshot round-trip, gate screens.
  **It has never run against a real Firebase project.** Treat the first real run as the real test.

## Runbook

Run these on the user's Mac. Ask before anything that costs money or can't be undone.

### 0. Preflight
```bash
node -v; npm -v; git --version
firebase --version || npm i -g firebase-tools
gh --version && gh auth status          # install via `brew install gh` and `gh auth login` if missing
```

### 1. Ask the user before pushing anything public
The repo **and** the hosted site are public. The program itself is no longer in the code: it lives in each user's
Firestore. Earlier commits still contain the HLM program and its personal Open items text. Commits also carry the user's
git author email; ask if they want a GitHub noreply address instead.

### 2. Firebase project
```bash
firebase login
# The project ID must be globally unique, e.g. hlm-tracker-<random 4-6 chars>
firebase projects:create <PROJECT_ID> --display-name "HLM Tracker"
firebase use --add <PROJECT_ID>          # writes .firebaserc
```

### 3. Firestore (Mumbai region)
```bash
firebase firestore:databases:create "(default)" --location=asia-south1 --project <PROJECT_ID>
firebase deploy --only firestore:rules --project <PROJECT_ID>
```
If `firestore:databases:create` isn't available in the installed CLI version, create the database in the console instead
(Build → Firestore Database → Create → production mode → `asia-south1`), then deploy the rules.

### 4. Web app config → `config.js`
```bash
firebase apps:create WEB "HLM Tracker" --project <PROJECT_ID>
firebase apps:sdkconfig WEB <APP_ID> --project <PROJECT_ID>
```
Copy `apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId` into `config.js`, keeping the
`export const firebaseConfig = {...}` shape. These values identify the project and are **not secrets**; committing them is normal.
Access is enforced by the rules plus sign-in.

### 5. Google sign-in (the user does this in the console; the CLI can't)
Firebase console → Authentication → Get started → Sign-in method → **Google → Enable** (choose a support email) → Save.
`localhost` and the project's `*.web.app` and `*.firebaseapp.com` domains are authorized by default. Walk the user through it and wait for confirmation.

### 6. Local smoke test
```bash
npm install && npm run dev      # http://localhost:5173 (localhost is an authorized sign-in domain)
```
Sign in with Google → tick one set → check that the Firestore console shows `users/<uid>/sessions/<id>`
holding only the fields you touched.

### 7. Deploy
```bash
firebase deploy --only hosting     # runs npm run build first, then publishes dist/
firebase deploy --only functions   # the MCP server, when functions/ or program.js changed
```
Push to GitHub as usual; GitHub Pages serves only `docs/` (the redirect), so a push does not deploy the app.

### 8. Verify on the live URL (desktop, then phone)
1. The sign-in screen appears; Google popup sign-in succeeds. `*.web.app` is an authorized domain by default.
2. Train tab opens on today's week and day. Ticking an empty set fills in the prescribed kg and reps; the status shows Saving… → Saved.
3. Open the same day on a second device: the tick appears live.
4. In an incognito window signed into a different Google account, the logs are empty (the rules isolate users).
5. Block tab → Export JSON downloads a file.

## Open question for the user (not a blocker)
The spreadsheet has **Overhead Press** on Thursdays (and in the deloads). The user earlier mentioned permanently replacing OHP
with a **Machine Shoulder Press**. Ask whether to rename it. If yes, change the `ohp` exercise's name in `programs/hlm`
(normal, deload and test Thursdays) and keep the id `ohp` so any data already logged still lines up.

## Don't
- Change exercise IDs in a plan that has logs (stored data is keyed by exercise ID).
- Switch auth to redirect, loosen `firestore.rules`, or add an email allowlist to the rules (the repo is public).
- Add dependencies beyond the agreed migration set (react, react-dom, firebase, vite, @vitejs/plugin-react, typescript,
  @types/react, @types/react-dom, vitest, @testing-library/react, @testing-library/user-event, jsdom) without asking.
