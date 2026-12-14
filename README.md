# trackr

Day-by-day tracker for training blocks. Each block is a plan with final numbers, written and changed through an MCP server.
Built with Vite, hosted on Firebase Hosting (https://trackr-lift.web.app); data in Firebase Firestore behind Google sign-in.

## Data model

```
users/{uid}/programs/{id}         plans with final numbers (format: above validatePlanV2 in program.js, or MCP program_format);
                                  lastChange {at, reason} when Claude saved a change with a reason
users/{uid}/program_history/{id}~{savedAt}   every replaced or deleted plan version
users/{uid}/sessions/{id}~w4-mon  { sets: { "bench-main": { "0": {w,r,rpe,time,dist,done} } }, warm, extra, ready, notes, done }
users/{uid}/weeks/{id}~w4         the plan's weekly check-in fields, e.g. { bw, sleep, note }
users/{uid}/settings/profile      { weightClass, heightCm, birthDate, trainingYears, maxes, goals, notes, bar, plates }
users/{uid}/settings/main         { s, b, d }                       // old 1RM inputs, no longer used
```

Writes are field-level merges (`setDoc(..., {merge:true})` with only the changed fragment),
so two devices editing different sets of the same session don't overwrite each other.
Firestore's persistent local cache keeps the app usable offline; writes sync on reconnect.

## Setup (one-time, ~10 min)

1. **Firebase project** — https://console.firebase.google.com → Add project (Analytics off is fine).
2. **Firestore** — Build → Firestore Database → Create database → production mode → region `asia-south1` (Mumbai).
   Rules tab → paste `firestore.rules` → Publish.
3. **Auth** — Build → Authentication → Get started → Sign-in method → Google → Enable.
4. **Web app** — Project settings → Your apps → `</>` (Web) → register → copy the config object into `config.js`.
5. **Deploy** — `firebase deploy --only hosting` builds the app and publishes it at `https://<project-id>.web.app`.

## Local dev

```
npm install
npm run dev     # http://localhost:5173
npm run build   # type-check, then write dist/
```
Add `localhost` to Firebase authorized domains (it is there by default).

## Export / import

Block tab → Your data → Export JSON (backup) / Import JSON (restore, overwrites matching documents).
