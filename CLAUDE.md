# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

**Grant Receipt Assistant** — a plain HTML/CSS/JS web app (no framework, no bundler, no build step) backed by Firebase (Firestore + Storage). It helps a researcher upload grant-expense receipts and see a pass/needs-fix/rejected verdict before submitting to the finance office.

This is a homework project (`SCOPE.md` literally calls it "Week 6 homework"). Real OCR, the Rule Engine, and the LLM explanation are **not implemented** — they're faked:
- `app/js/data.js`'s `window.mockRuleEngine()` fakes the pass/fix/reject decision.
- `app/new-receipt.html`'s step 2 ("ตรวจสอบข้อมูล") randomly fills in amount/date/category/vendor and pretends AI/OCR read them from an attached file.

Read `SCOPE.md` and `BACKLOG.md` before assuming a feature is real vs. mocked/deferred — they're the authoritative list of what's actually built this week vs. intentionally cut to a later sprint. Don't trust older doc prose in `docs/` about "what this system is" without checking these two files and the dated spec files in `docs/01-requirements/01-spec/` first (there can be more than one spec file; list the directory rather than assuming a filename).

## Commands

- **Run locally**: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/static-server.ps1 -Port 4173`, then open `http://localhost:4173/index.html` (see "Running the app locally" below for why, and the `file://` alternative).
- **Seed sample data**: browser-only — open `app/seed.html` while signed in and click the button. No CLI equivalent (see "Running the app locally" below).
- **Deploy Firestore rules**: `firebase deploy --only firestore:rules` (add `,storage:rules` to include Storage rules too — see "Deploying rules" below for why that one's normally skipped).
- **Deploy Firestore indexes**: `firebase deploy --only firestore:indexes` (needed after adding a new collection-group query — see "Firestore data model" below).
- **Deploy the live site**: `firebase deploy --only hosting` — `firebase.json`'s `hosting.public` is `"app"`, deploying straight to https://grant-receipt-assistant.web.app (the README's "Live app" link). Not otherwise documented in this file before now; no CI/CD wired up, so this is a manual step.
- **Run the tests**: `node --test tests/rule-engine.test.js tests/budget-parser.test.js tests/budget-file-reader.test.js tests/eval.test.js tests/proxy.test.js tests/ocr-client.test.js tests/document-classifier.test.js tests/llm-verdict.test.js tests/ai-client.test.js tests/receipt-pipeline.test.js tests/batch-lib.test.js tests/document-pipeline.test.js tests/bundle-lib.test.js tests/pii-mask.test.js tests/ocr-router.test.js` (Node's built-in runner, no `package.json`/install needed — rule tests run against the real 2570 `ruleItems` in `app/js/data.js`). Pass file paths explicitly; `node --test tests/` fails on Windows.
- **Local Thai OCR (research only, not part of the app)**: `research/ocr/` runs iApp's OpenThai 2.0 OCR Text (4 MB ONNX, CPU-only, Apache-2.0; recommended by the project owner's thesis advisor) fully offline. Run `research/ocr/.venv/Scripts/python research/ocr/read_receipt.py <image-or-pdf>` — it prints each line with its confidence and writes `research/ocr/output/<file>.json`. The venv, the model, `samples/` and `output/` are gitignored (receipts can contain personal data). To rebuild on a fresh machine: `python -m venv .venv`, then `pip install onnxruntime opencv-python-headless pyclipper numpy pillow pypdfium2 huggingface_hub`, then `hf download iapp/OpenThai2.0-OCR-Text --local-dir OpenThai2.0-OCR-Text`. OCR returns plain lines, not fields, so amount, date and vendor still need a separate extraction step.
- **Evaluation harness (thesis Phase 4)**: `node research/eval/run-eval.js <cases.csv> [--baseline] [--show-prompt <id>]` compares rule-engine verdicts (and optionally an LLM-only baseline) with finance officers' verdicts; see `research/eval/README.md`. Real cases go in the gitignored `research/eval/data/`.
- **Batch runner (thesis Paper 1, Stage B)**: `node research/batch/run-batch.js <cases-dir> [--verdict-mode llm|rule]` runs many receipt cases through the same app modules as the live site and writes JSON+CSV to `research/batch/output/`; see `research/batch/README.md`. Real cases go in the gitignored `research/batch/data/`. `node research/batch/run-bundle.js <cases-dir> [--verdict-mode llm|rule]` does the same for whole-project scanned files (Stage C).
- **Local OCR service for the app**: `research/ocr/.venv/Scripts/python research/ocr/server.py` (127.0.0.1:8765). `new-receipt.html` uses it automatically when it's running. Default mode is `auto` (OpenThai + Typhoon, pages routed by `app/js/ocr-router.js`); `--engine openthai` / `--engine typhoon` force one engine for comparison runs. Typhoon needs Ollama running.
- **AI proxy**: `proxy/` is a Cloudflare Worker, deployed by the owner with `npx wrangler deploy` (needs their Cloudflare login); see `proxy/README.md`.
- **Lint/build**: none exist. No `package.json`, no bundler — this is intentional (see "Running the app locally" below).

## Running the app locally

There's no dev server config committed for Node or Python — **check what's actually installed before assuming `npm`/`node`/`python` work** (in at least one dev environment for this repo none of them were present, only PowerShell). Fallback used previously: `scripts/static-server.ps1`, a dependency-free static file server:

```
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/static-server.ps1 -Port 4173
```
Then open `http://localhost:4173/index.html`. Opening `app/*.html` directly via `file://` also works for viewing, but the Firestore/Storage SDK is loaded as classic `<script>` tags (compat build) specifically so it *can* run over `file://` — don't switch these to ES module imports.

Seeding sample data into Firestore is done exclusively from the browser: `app/seed.html`'s button, backed by `app/js/data.js` (the data) + `app/js/seed.js` (the writer). There used to be a Node-based alternative (`package.json` + `scripts/seed-firestore.mjs`) but it was removed — it wrote the old flat top-level structure and had drifted out of sync with the nested structure below; keeping two parallel sources of seed data/structure was more of a liability than a convenience given Node isn't reliably available in this repo's dev environments anyway.

No lint/test/build commands exist in this repo.

## Firestore data model — nested by ownership

Collections are nested to mirror the ownership cardinalities in `docs/02-design/02-technical/db-spec.md`'s ER model (not a flat/FK style):

```
users/{userId}/projects/{projectId}/receipts/{receiptId}/files/{fileId}
fundSources/{fundSourceId}/ruleVersions/{ruleVersionId}/ruleItems/{ruleItemId}
```

`Project.fundSourceId` stays a plain reference field (not a path segment) — one fund source funds many projects owned by different users, so it isn't an ownership relationship. `db-spec.md` deliberately stays engine-agnostic (no Firestore paths in it) because `docs/02-design/02-technical/technology-stack.md` was never formally decided; the physical nesting above is an implementation detail layered on top, not something to add back into `db-spec.md`.

Practical consequences of this nesting, all handled in `app/js/receipts.js` and `app/js/new-receipt.js`:
- Listing "all my receipts across every project" requires `db.collectionGroup("receipts")`, not `db.collection("receipts")`.
- `collectionGroup(...).orderBy(...)` (and even a plain collection-group `.where(...)` with no `orderBy`) needs Firestore indexes that aren't created automatically — normally you'd discover this from a runtime error in the browser (with a direct Console link baked in) the first time the exact query executes. **These are now defined in `firestore.indexes.json` and deployed** (`firebase deploy --only firestore:indexes`, 2026-09-10) so new environments/collaborators don't have to hit the error and click through Console manually: a composite index on the `receipts` collection group (`ownerUserId` ASC, `uploadedAt` DESC — covers `app/js/receipts.js`'s query) and a single-field override enabling `ownerUserId` at `COLLECTION_GROUP` scope (covers the plain equality scan in `app/js/new-receipt.js`'s `nextReceiptId()`). Verified live: both queries succeed with no index errors. If a new collection-group query is added later on a different field, expect to hit this again and add it to `firestore.indexes.json` rather than leaving it as a manual Console step.
- The owning project for a receipt fetched via a collection-group query is `doc.ref.parent.parent` (parent of the `receipts` collection), which is `null` for a legacy top-level receipt doc — code must handle that.

### Quick reference — every collection path and every status value

**Firestore collection paths** (7 total — no other collections exist):
- `users/{userId}` — profile doc (`fullName`, `email`, `roleType`, `isAdmin`, `privacyConsentAcceptedAt`)
- `users/{userId}/projects/{projectId}` — `projectName`, `fundSourceId`, `ownerUserId`, `createdAt`
- `users/{userId}/projects/{projectId}/budgetLines/{lineId}` — the project's approved budget estimate (table 17.2): `order`, `group`, `itemName`, `multiplierText`, `installmentAmounts[3]`, `total`, `ruleCategory`, `sourceFileName`, `importedAt` (added 2026-11-15, see below)
- `users/{userId}/projects/{projectId}/receipts/{receiptId}` — see status values below
- `users/{userId}/projects/{projectId}/receipts/{receiptId}/files/{fileId}` — attached-file metadata (demo-only, no real Storage — see "Deploying rules" above)
- `fundSources/{fundSourceId}` — `fundSourceName`, `fundSourceCode`
- `fundSources/{fundSourceId}/ruleVersions/{ruleVersionId}` — `versionLabel`, `isActive`, `importedByUserId`
- `fundSources/{fundSourceId}/ruleVersions/{ruleVersionId}/ruleItems/{ruleItemId}` — `categoryName`, `rateType`, `rateAmount`, `unit`, `requiredEvidenceType`, `note`, `evidenceChainId` (added 2026-09-12, see below)
- `documentTypes/{documentTypeId}` — `documentName`, `formCode`, `requiredFields[]`, `validityChecks[]`, `sourceExcerpt` (added 2026-09-12, see below)
- `evidenceChains/{evidenceChainId}` — `chainName`, `steps[]`, `conditionalSteps[]` (added 2026-09-12, see below)

**All `receipt.status` values** (exactly 4 persisted values — the `STATUS` map in `app/js/rule-engine.js` — set at creation; changed afterwards only by a revised-receipt submission or the dev-only re-check — there is no "edit status" UI). Listed least to most severe; a receipt's status is its most severe finding:
| Value | Meaning | CSS class |
|---|---|---|
| `ผ่าน` | Passes estimate, regulations and attachment checks | `.chip-status--pass` |
| `ต้องแก้ไข` | Fixable: amount over a whole-amount cap, missing attachments/attestations, invalid amount | `.chip-status--fix` |
| `ต้องชี้แจง/ขออนุมัติ` | Over the approved estimate line, or not in the estimate at all (added 2026-11-15) | `.chip-status--approval` |
| `ไม่เข้าเงื่อนไข` | Category not allowed / no matching rule for this fund source | `.chip-status--reject` |

A 4th value, `รอตรวจสอบ` (pending/"awaiting check"), exists only as a **transient UI state** shown during `new-receipt.html` step 2 (before the user submits) — it is never written to Firestore as `receipt.status`; `.chip-status--pending` is its CSS class and also the fallback class for any unrecognized status string.

Other boolean/flag fields that look status-like but aren't the receipt's status: `receipt.isExported` (export-report tracking, feature deferred — see `BACKLOG.md` FR-10/FR-21), `project`/`user` docs have no status field at all, `ruleVersion.isActive` (which rule version is currently enforced, not a receipt state).

### Known Firestore Security Rules gotcha (already hit twice — don't reintroduce it)

A `match` block **nested inside** a recursive-wildcard block does not reliably grant access to that nested subcollection, even though the path is exactly what you'd expect:

```
// This does NOT work for reading receipts/{id}/files — tested against the live project:
match /{path=**}/receipts/{receiptId} {
  allow read, write: if true;
  match /files/{fileId} { allow read, write: if true; }  // <- denied at runtime
}
```

The fix (already applied in `firestore.rules`) is to declare the full concrete path separately from the wildcard rule:

```
match /users/{userId}/projects/{projectId} {
  match /receipts/{receiptId} {
    allow read, write: if true;
    match /files/{fileId} { allow read, write: if true; }
  }
}
// separate rule, needed only for the collectionGroup("receipts") query itself:
match /{path=**}/receipts/{receiptId} {
  allow read, write: if true;
}
```

## Deploying rules — two separate Console pages, and edits do nothing until Published

Editing `firestore.rules`/`storage.rules` locally has **zero effect** on the live database/bucket until they're actually deployed — there are two ways to do that:

- **Manual (always works, no setup):** copy `firestore.rules` into Firebase Console → Firestore Database → **Rules** tab → Publish, and `storage.rules` into Console → **Storage** → Rules tab (a different page) → Publish.
- **CLI (`firebase deploy --only firestore:rules,storage:rules`):** `firebase.json` + `.firebaserc` (project `grant-receipt-assistant`) are already committed, wired to deploy exactly these two rule files. Requires Node.js + `npm install -g firebase-tools` + an interactive `firebase login` once (opens a browser against the developer's own Google account — not something an agent can do unattended) — none of that is guaranteed to be present in every dev environment for this repo (see "Running the app locally" above), so treat the manual path as the reliable fallback.

Both rule sets are **owner-scoped** locally (`request.auth.uid` must match the `userId`/`uid` path segment) now that Firebase Auth (email/password) is wired in — but check which deploy method above was actually used before assuming the live rules match what's in the repo:

- **`firestore.rules` is deployed and live** (via `firebase deploy --only firestore:rules`, 2026-09-05) — Firestore genuinely enforces owner-based access now.
- **`storage.rules` is NOT deployed** — Firebase Storage itself was never provisioned on this project (Console → Storage now requires upgrading to the Blaze billing plan first, a deliberate user decision involving a credit card, not something to do as a side effect of a rules deploy). File attachment in `new-receipt.html` is optional/demo-only anyway (see `SCOPE.md`), so this was deferred rather than blocking on it — `receipts.js` already renders a "no real file attached — demo mode" fallback when a receipt has no `fileReference`. Revisit if/when Storage is actually set up.

`ACL.md` documents the design/reasoning behind this rule set. Every collection-group `receipts` query/rule additionally relies on a denormalized `ownerUserId` field on the receipt doc itself (see below) — a query without a matching `.where("ownerUserId", "==", uid)` clause gets rejected outright, not silently filtered.

## Auth (Firebase email/password) — added 2026-09-05

- `app/login.html`/`app/js/login.js` and `app/signup.html`/`app/js/signup.js` are standalone pages (no `nav.js`/app chrome). Signup collects a full name (`fullName` field, no longer defaulted to the email) and writes the new user's own `users/{uid}` doc with `isAdmin: false`, then redirects to `projects.html` so the fresh account (which owns zero projects) can create its first one — self-service project creation (FR-23) is implemented, see below.
- `app/js/auth-guard.js` is loaded after `js/nav.js` on every other page in `app/`. It redirects to `login.html` if there's no signed-in user, injects the signed-in email + a logout control into the nav bar's `#navUser` badge, and resolves `window.AUTH_READY` with the current user — **every page script that calls Firestore must `await window.AUTH_READY` first** (see `app/js/receipts.js`, `app/js/new-receipt.js`) since `onAuthStateChanged` resolves asynchronously even for an already-signed-in session.
- `app/js/seed.js` seeds `app/js/data.js`'s template data under `firebase.auth().currentUser.uid` (safe to read synchronously there — the button can't be reached without `auth-guard.js` already having let the page through) instead of the old hardcoded `user001`. `app/js/data.js` itself is unchanged and still just template data. The `users/{uid}` write uses `{ merge: true }` (not a full overwrite) so it doesn't clobber an existing `isAdmin: true` flag; the `fundSources`/`ruleVersions`/`ruleItems` writes are wrapped in a try/catch and silently skipped for non-admin accounts (see below) — the result message reports "ข้าม" for those collections when that happens.
- **`ownerUserId` convention**: any code that writes a `receipts` doc (`new-receipt.js`, `seed.js`) must set an `ownerUserId` field equal to the owning uid — this is what the collection-group Firestore rule checks, since a wildcard `{path=**}/receipts/{receiptId}` rule has no `{userId}` path variable to compare against. Adding a new collection-group query on another nested collection later will need the same pattern (a denormalized owner field + a matching `.where(...)` + a matching wildcard rule).

## Projects (self-service, FR-23) and admin-gated fund sources (partial FR-11) — added 2026-09-10

- `app/projects.html`/`app/js/projects.js` lets a signed-in researcher list and create their own `users/{uid}/projects/{projectId}` docs — the previously-deferred FR-23 (`BACKLOG.md` used to note this was cut to a later sprint; it's now implemented). Project IDs follow the same sequential-per-owner convention as receipts (`project001`, `project002`, ... scanned via `users/{uid}/projects`, not a collection group since projects aren't shared across users). The fund-source `<select>` on this page only *reads* `fundSources` — creating a project requires picking an existing fund source, it can't create one.
- **`isAdmin` convention**: `users/{uid}` now has an `isAdmin` boolean (default `false`, set at signup). There is no self-service promotion UI — flipping a user to `isAdmin: true` is a manual Firebase Console edit (document this to whoever needs first-admin access). `app/fund-sources.html`/`app/js/fund-sources.js` is gated on this flag: it reads the signed-in user's own `users/{uid}` doc, and shows an access-denied banner instead of the form when `isAdmin` isn't `true`. This client-side check is cosmetic only — the real enforcement is in `firestore.rules` (see below), so a non-admin can't bypass it by editing the page's JS.
- `firestore.rules`' `fundSources` (and nested `ruleVersions`/`ruleItems`) rule now splits read/write: read stays open to any signed-in user (a researcher must see fund source names to populate the dropdown on `projects.html`), write requires `get(/databases/$(database)/documents/users/$(request.auth.uid)).data.isAdmin == true`. **Deployed 2026-09-10** (`firebase deploy --only firestore:rules`) — verified live: a non-admin's direct `fundSources` write now gets `permission-denied`, reads still succeed.
- **Self-promotion hole (found and fixed 2026-09-10):** the original `users/{userId}` rule was a single `allow read, write: if ... uid == userId`, which let any account set its *own* `isAdmin: true` via the client SDK — completely defeating the admin gate above. Fixed by splitting the rule: `read`/`delete` stay owner-only as before, but `create`/`update` additionally require `request.resource.data.get('isAdmin', false) == resource.data.get('isAdmin', false)` (update) / `== false` (create) — i.e. a normal write can't change `isAdmin` at all, in either direction. Setting `isAdmin: true` now genuinely requires the Firebase Console or Admin SDK (bypasses rules), matching the documented "no self-service admin promotion" design. Verified live: self-promote attempt → `permission-denied`; ordinary field updates (e.g. `fullName`) still succeed.

## Admin Dashboard + Rule Editor + fund-source delete — added 2026-09-10 (reverses FR-12/NFR-05's admin restriction)

- **This is a deliberate reversal of a previously-confirmed spec decision, not scope creep.** The original spec (`docs/01-requirements/01-spec/20260816-01-grant-receipt-verification.md`, FR-12/NFR-05, and the 2026-08-16 Q&A log) explicitly said admin has *no* access to individual researchers' receipt data. The project owner explicitly overrode this on 2026-09-10 to let admin see full receipt detail (including whose it is) for management reporting — see `docs/05-log/20260910-log.md` for the full reasoning and the list of downstream docs (`architecture.md`, `db-spec.md`, `api-spec.md`, `detailed-design/access-control.md`, etc.) that still describe the *old* restriction and haven't been synced yet. Don't "fix" `firestore.rules` back to the old owner-only-everywhere model based on what those older docs say — the spec file itself and this section are the current source of truth.
- **`app/admin-dashboard.html`/`app/js/admin-dashboard.js`**: admin-only (same client-side `isAdmin` gate pattern as `fund-sources.js`). Runs `db.collectionGroup("receipts").orderBy("uploadedAt", "desc").get()` with **no** `.where("ownerUserId", ...)` — that absence is what makes it an admin-wide view instead of "my receipts" (`receipts.js`'s equivalent query always has that `where`). For each receipt it resolves the owning project (`doc.ref.parent.parent`), that project's fund source name, the owning user's `fullName`/`email` (via `receipt.ownerUserId`), and its `files` subcollection — all cached by ID in local maps to avoid redundant reads across receipts sharing the same project/user/fund source. All aggregation (status/category/fund-source breakdowns, totals) happens client-side from that one fetch; no additional composite-index queries. Breakdown bars are plain CSS (`.bar-row*` in `style.css`) — no charting library, consistent with the rest of the app. Status breakdown reuses the existing `--color-success/warning/error` tokens (same colors as `.chip-status--*`); category/fund-source breakdowns use a single neutral hue since each bar is already directly labeled (no categorical-palette decision needed there).
- **`app/js/fund-sources.js` now also supports**: deleting a fund source (cascades through its `ruleVersions`/`ruleItems` client-side, then deletes the `fundSources` doc itself — no check for in-use projects; they'll just show the existing "(ไม่พบแหล่งทุน)" fallback string afterward, deliberately kept simple) and a full rule editor per fund source (add/edit/delete `ruleItems` under that fund source's one implicit "active" `ruleVersion`, created automatically the first time a rule item is added — there's no version-history UI, by design, since nothing asked for one). The card list uses event delegation on `#fund-source-list` (one click listener, `data-action`/`data-fs-id`/`data-ri-id` attributes) rather than per-card `getElementById`, because unlike every other page here there can be many repeated cards+forms on one page.
- **`ruleItems` schema changed** from the old `{ categoryName, maxAmount }` to `{ categoryName, rateType, rateAmount, unit, requiredEvidenceType, note }`, where `rateType` is one of `"เพดานตามจริง"` / `"เหมาจ่าย"` / `"ต่อหน่วย"` / `"ตามข้อเสนอโครงการ"`. This isn't arbitrary — it's grounded in an actual university research-fund manual PDF the project owner shared (see `docs/05-log/20260910-log.md`), which showed real rules include flat-per-trip/per-night rates, per-km rates, and categories (researcher/staff compensation) with no fund-source-level cap at all (the number comes from that specific project's own funding proposal instead). `requiredEvidenceType`/`note` are storage-only reference fields shown in the UI — there is **no enforcement** of required attachment types and **no comparison against the original project proposal document**; both are explicitly deferred (see `BACKLOG.md` Sprint 4) at the project owner's direction. Legacy `{ categoryName, maxAmount }` docs (seeded before this change) are normalized on read in both `fund-sources.js` (`normalizeRuleItem`) and `new-receipt.js` (`checkAgainstRules`) by treating a missing `rateType` as `"เพดานตามจริง"` with `rateAmount = maxAmount` — don't assume every `ruleItem` in a live database already has the new fields.
- **`app/js/new-receipt.js`'s checker is now data-driven, not hardcoded.** `window.mockRuleEngine` in `data.js` is dead code (nothing calls it anymore, left in place for reference) — `new-receipt.js` has its own `checkAgainstRules(fundSourceId, category, amount)` that looks up the project's fund source's active `ruleVersion` → matching `ruleItems` doc by `categoryName`. For `rateType` `"เพดานตามจริง"`/`"เหมาจ่าย"` it does a real numeric comparison (pass/ต้องแก้ไข) against `rateAmount`. For `"ต่อหน่วย"`/`"ตามข้อเสนอโครงการ"` there's no fixed cap to check automatically (receipts don't capture a quantity like km driven), so it passes on category match and surfaces the rate/`note` as explanation text for a human to review — it does not pretend to auto-validate what genuinely can't be. This is still a **mock**, not a real Rule Engine (FR-04 is still open) — it's just reading real Firestore data now instead of two hardcoded numbers. The dropdown of categories on `new-receipt.html` is still the static global list from `data.js`, not filtered per fund source — a category with no matching `ruleItem` for the selected project's fund source is rejected at check time (`"ไม่เข้าเงื่อนไข"`), not hidden from the dropdown ahead of time.
- **`firestore.rules` admin read bypass**: a new `isAdmin()` helper function (defined once, used everywhere admin needs a bypass) adds `|| isAdmin()` to the **read** condition on `users/{userId}`, `users/{userId}/projects/{projectId}`, the nested concrete `receipts/{receiptId}` and `files/{fileId}` rules, and the top-level `/{path=**}/receipts/{receiptId}` collection-group rule. **Every write rule for those paths is unchanged** — admin gets read-only cross-user access, never write. Verified live (throwaway admin test account): dashboard correctly reads another account's receipts/project/user doc; a non-admin still gets `permission-denied` running the same no-`where` collection-group query or reading another user's doc directly (regression-checked — the bypass didn't loosen anything for non-admins).
- **`firestore.indexes.json`**: added an explicit `fieldOverrides` entry for `uploadedAt` (`DESCENDING`, `COLLECTION_GROUP` scope) alongside the existing `ownerUserId` one — this is what the dashboard's no-`where`, `orderBy`-only collection-group query needs. Deployed and verified (took longer than the usual ~1-2 min to finish building this time).

## Nav visibility, seed-data removal, project→receipts→upload flow, privacy consent — added 2026-09-10

- **Admin nav links are no longer statically rendered.** `app/js/nav.js`'s `menuItems` array only has the four researcher-facing links now; the two admin links live in a separate `window.ADMIN_NAV_ITEMS` array and a `window.showAdminNavLinks()` function it exposes (appends `<a>`s to `.proto-bar__nav`). `app/js/auth-guard.js` calls that function after checking `users/{uid}.isAdmin` via Firestore (fire-and-forget, doesn't block `AUTH_READY`) — so a non-admin's nav bar simply never has the links, instead of showing them and blocking on click like before. **Every page that loads `auth-guard.js` must also load `firebase-firestore-compat.js`** now (this is why `app/index.html` gained that script tag — it previously didn't need Firestore at all).
- **The "🌱 ใส่ข้อมูลตัวอย่าง" (seed) link is gone from `nav.js` and from every page that used to link to it** (`index.html`'s footer, `receipts.html`'s empty-state banner, `new-receipt.html`'s "no projects" help text) — those now point at `projects.html`/`new-receipt.html` instead, since real project/receipt creation exists now. `app/seed.html`/`app/js/seed.js` themselves are untouched and still work if opened by direct URL; they're just not linked from the UI anymore.
- **Project-scoped receipts + upload**: `app/js/projects.js`'s project cards each get two links: `receipts.html?projectId={id}` and `new-receipt.html?projectId={id}`. `app/js/receipts.js` reads `?projectId=` from `location.search`, and if present, filters the (already-fetched) receipt list client-side to that project (`doc.ref.parent.parent.id === filterProjectId` — no new query/index needed) and replaces `#pageIntro`'s content with a project-specific heading, a back-link to `projects.html`, and an upload button. `app/js/new-receipt.js` reads the same param and pre-selects that project in the dropdown (still changeable, not locked).
- **Lightweight privacy consent** (partial FR-13/FR-14, see `BACKLOG.md` Sprint 3 — not full PDPA compliance): `new-receipt.html` has a `#privacyConsentCard` checkbox, shown only when the signed-in user's `users/{uid}` doc has no `privacyConsentAcceptedAt` field yet. `step1Button`'s click handler blocks (with a warning) until it's checked; on first successful proceed it writes `privacyConsentAcceptedAt: serverTimestamp()` via `.set(..., {merge:true})` (allowed by the existing owner-update rule since it doesn't touch `isAdmin`) and the card stays hidden on all future visits. This exists specifically because admin can now read full receipt detail (see the FR-12 reversal above) — researchers need to be told that before they upload.
- **Delete receipt button** (partial FR-18, Right to Erasure — see `BACKLOG.md` Sprint 3): each `.receipt-entry` on `receipts.html` gets a `data-action="delete-receipt"` button (event delegation on `#receipt-list`, since ids can't repeat per-card — same pattern as `fund-sources.js`'s per-card buttons). It deletes the receipt's `files` subcollection docs then the receipt doc itself, via `db.doc(entry.dataset.receiptPath)` (the path was stashed on the card as `data-receipt-path` when rendered, taken from `doc.ref.path`) — **no new `firestore.rules` needed**: the existing concrete-path rule (`users/{userId}/... : allow write: if request.auth.uid == userId`) already covers `delete` (Firestore's `write` permission is create+update+delete together), so a signed-in user can only ever delete a receipt whose path contains their own uid; verified live that attempting to delete a receipt under a different uid's path still gets `permission-denied`. Does **not** delete anything from Storage (no Storage-side rule/data exists to delete — see the "Storage.rules is NOT deployed" note above) and is an immediate hard delete, not a request/audit-trail workflow.

## documentTypes/evidenceChains — evidence-chain schema (added 2026-09-12)

- **Why this exists**: `ruleItems` (above) only answers "is the amount over the cap?" — it says nothing about whether the *right set of supporting documents* is attached. The project owner shared a second real university manual, "คู่มือการกรอกแบบฟอร์มและตัวอย่างใบเสร็จโครงการวิจัย" (47 pages, forms วจ.1–วจ.9), which showed every expense category actually needs a *chain* of documents, not one receipt — e.g. domestic travel needs a pre-trip approval form (วจ.3) **before** travel, an HR leave form, a post-trip report (วจ.4) **after**, plus the actual payment evidence and an ID copy. Amount-cap checking alone can't express "was this filed in the right order with the right paperwork," so this is a deliberately separate schema layered on top of `ruleItems`, not a replacement for it.
- **`documentTypes/{id}`**: defines what one specific document must contain to count as valid — `documentName`, `formCode` (e.g. `"วจ.1"`, or `"-"` for a generic document like a tax invoice), `requiredFields[]` (Thai field names, human-readable, not a validation DSL), `validityChecks[]` (free-text rules like "ID card must not be expired on the payment date"), `sourceExcerpt` (one-line provenance note back to the source manual). Top-level collection (not nested under `fundSources`) because these forms are university-wide — reused across every fund source and every category, e.g. `id-card-copy` is referenced from `chain-travel-domestic`, `chain-honorarium`, and `chain-research-assistant` alike.
- **`evidenceChains/{id}`**: defines the *ordered set* of `documentTypes` a given expense category needs — `chainName`, `steps[]` (`{ order, timing: "before"|"after"|"with", required, documentTypeIds[], note? }` — `documentTypeIds` is an array because some steps accept alternatives, e.g. a cash payment to an individual can use either วจ.1 or วจ.2, not both), and `conditionalSteps[]` for rules that trigger only above a threshold (e.g. `{ when: { field: "amount", op: ">", value: 100000 }, addStep: { documentTypeIds: ["procurement-committee-cert"] } }` — a purchase/hire over ฿100,000 needs a 3-person procurement committee signature instead of the project head signing alone). This is why it's a separate `conditionalSteps` array rather than a field on `ruleItem`: the committee-signature rule is keyed off the *amount actually spent*, evaluated per receipt, not a static property of the category.
- **`ruleItems` gained one field**: `evidenceChainId` (nullable), a plain reference to `evidenceChains/{id}` — many `ruleItems` share one chain (e.g. `ค่าวัสดุ` and `ค่าจ้างเหมาบริการ` both point at `chain-purchase`), so this is many-to-one, not embedded. `app/js/fund-sources.js`'s rule editor now has a dropdown for it (populated from a one-time `evidenceChains` fetch on page load into `evidenceChainsById`, same pattern as `RATE_TYPES`) and shows the resolved chain name in each rule-item row instead of the raw ID. `normalizeRuleItem()` defaults missing/legacy `evidenceChainId` to `null` (shows as "(ไม่ระบุชุดเอกสาร)") so pre-2026-09-12 rule items don't break.
- **Access control**: same pattern as `fundSources` exactly — top-level, no owner, `allow read: if request.auth != null; allow write: if isAdmin();` for both new collections in `firestore.rules`. **Deployed live 2026-09-12** (`firebase deploy --only firestore:rules`).
- **Seed data**: `app/js/data.js` has 16 `documentTypes` (วจ.1–วจ.9 plus generic ones: ID card copy, vehicle registration copy, full/abbreviated tax invoice, procurement-committee certificate, attendee sign-in sheet) and 5 `evidenceChains` (`chain-travel-domestic`, `chain-honorarium`, `chain-research-assistant`, `chain-purchase`, `chain-meeting-refreshment`) derived directly from the source manual's forms. `app/js/seed.js` writes both collections inside the same admin-only try/catch as `fundSources`/`ruleVersions`/`ruleItems` (same "silently skipped for non-admin, reported as ข้าม in the result message" behavior).
- **What's still NOT built**: nothing reads `evidenceChainId`/`evidenceChains`/`documentTypes` at receipt-check time yet — `new-receipt.js`'s `checkAgainstRules()` still only checks `rateType`/`rateAmount` as before. This section is schema + seed data only, laid down ahead of the still-unimplemented real OCR/LLM check (FR-02/FR-04/FR-05, see `SCOPE.md`/`BACKLOG.md`) so that whenever that gets built, the LLM prompt can look up just the one `evidenceChain` (and only the `documentTypes` inside its `steps`) relevant to the receipt's category — not the whole 47-page manual — which was the actual token-economy motivation for this design (see chat log / no separate doc for that reasoning yet).
- **วจ.9 (`petty-cash-ledger-vj9`) was removed from `data.js` on 2026-11-15:** the revised manual (p.34) marks it ยกเลิก (cancelled). A live Firestore doc with that ID may still exist from earlier seeding. It's harmless, since no chain references it, and can be deleted with `firebase firestore:delete documentTypes/petty-cash-ledger-vj9`.

## แนบไฟล์จริงผ่าน Google Drive (แทน Firebase Storage) — added 2026-09-16

- **Why**: Firebase Storage was never provisioned on this project (Console → Storage requires upgrading to the Blaze billing plan, a deliberate user decision the project owner didn't want to make just to test the upload flow — see "Deploying rules" above). The project owner asked to actually test real file upload/verification without upgrading, so real file storage was switched to Google Drive instead, which needs no billing plan change.
- **`app/js/google-drive.js`** (new file) does the Drive-side work, loaded on `new-receipt.html` only (the only page that uploads files) after `https://accounts.google.com/gsi/client` (Google Identity Services, loaded via classic `<script>` like the Firebase compat SDKs — no bundler here either). It is a second, separate auth layer from Firebase Auth: the signed-in researcher must explicitly click a **"เชื่อมต่อ Google Drive"** button (`#connectDriveButton` in `new-receipt.html` step 1) to authorize their own Google account via an OAuth token client (`google.accounts.oauth2.initTokenClient`), scope `drive.file` only (the app can see/manage only files it created itself, not the whole Drive).
- **`firebase-storage-compat.js` and the old `storage.ref(...).put(file)` call in `new-receipt.js` are removed** — `new-receipt.html` no longer loads the Storage SDK at all. `storage.rules` and the `if (firebase.storage) window.storage = ...` guard in `firebase-config.js` are left in place (harmless, just unused) rather than deleted, in case Storage does get provisioned later.
- **File organization**: each uploaded file goes to `Grant Receipt Assistant/{receiptId}/` in the connected Google account's own Drive (folders auto-created via the Drive API on first use, cached in-memory per page load). After upload, the file's permission is set to "anyone with the link can view" (`googleDriveUploadReceiptFile`'s `makeFileViewableByAnyoneWithLink`) — this mirrors the old Storage `getDownloadURL()`'s effectively-public-if-you-have-the-link behavior, so `fileReference` (stored on the `files/{fileId}` Firestore doc, same field name as before) still works as a plain clickable link for both `receipts.js` and `admin-dashboard.js` without any changes to how they render it.
- **Known limitations (acceptable for testing/demo, not production-grade)**: the OAuth access token lasts ~1 hour with no refresh token (no backend to hold one) — expiring mid-session just means clicking "เชื่อมต่อ Google Drive" again; `new-receipt.js`'s step-2 submit handler blocks with a warning (rather than silently failing) if files are attached but `googleDriveIsConnected()` is false. Deleting a receipt (`receipts.js`) still only deletes the Firestore file-reference docs, not the actual file in Drive (same limitation the old Storage-not-provisioned setup already had — not a regression).
- **Still required before this actually works**: a real OAuth Client ID from Google Cloud Console, since `GOOGLE_DRIVE_CLIENT_ID` in `google-drive.js` is a placeholder (`YOUR_CLIENT_ID.apps.googleusercontent.com`). Steps are written inline as a comment in that file — enable the Google Drive API and create a Web OAuth client on the same `grant-receipt-assistant` GCP project (Firebase project = GCP project already, no new project needed), with `http://localhost:4173` (or whatever port `scripts/static-server.ps1` runs on) as an authorized JavaScript origin. This is a manual Google Cloud Console step tied to the project owner's own Google account — not something to do unattended.

## AI receipt reading (Level 1, test only) — added 2026-09-16

- **Why**: course homework (Assignment 3, week 8) requires integrating an AI assistant into the Hackathon project, with the AI button working on the **live** site the instructor opens from the README. Chosen task: replace `new-receipt.js`'s `randomAiData()` mock (FR-02) with real AI receipt reading.
- **`app/js/receipt-ai.js`** (new) calls OpenRouter's chat-completions API with `"google/gemini-2.5-flash-lite"` (the exact model slug the assignment requires), vision-capable, sending the receipt image as a base64 data URL and asking for strict JSON (`vendorName`/`date`/`amount`/`category`). Only accepts image input (jpg/jpeg/png) — no separate OCR software involved, the vision model reads the text itself.
- **PDF support (`app/js/pdf-to-image.js`, new)**: since OpenRouter's `image_url` content type expects an image, not a PDF, this renders the **first page only** of an attached PDF to a canvas via pdf.js (loaded as an ES module from cdnjs, `type="module"` script tag — pdf.js 6.x dropped its classic UMD build) and converts it to a PNG `File` before handing it to `receipt-ai.js`. This requires an http(s) origin (module scripts don't load over `file://`), which this page already needs anyway for Firestore/Google Drive OAuth.
- **`app/js/new-receipt.js`'s step-1 handler** now picks the first attached file (image or PDF) and, if `window.OPENROUTER_API_KEY` is set, calls `window.analyzeReceiptWithAI()` (via `window.convertPdfFirstPageToImageFile()` first if it's a PDF); any other case (no file, no key, or the call/conversion throwing) falls back to `randomAiData()` as before, with a note shown next to the file name in step 2 saying which path was actually used, and an **"🤖 AI suggestion"** label (`#aiSuggestionLabel` in `new-receipt.html`) shown only when the real AI path actually ran — satisfies the assignment's "AI suggestion label" requirement without mislabeling the demo/mock path as AI output.
- **Key handling — deliberately different from a typical production setup, chosen to match this assignment's actual rules**: `app/js/ai-config.local.js` holds `window.OPENROUTER_API_KEY` and is **gitignored** (see `.gitignore`); `app/js/ai-config.example.js` is the committed placeholder template. The assignment's security checklist only checks *"search GitHub repo for `sk-or` — must not appear"* — it does not forbid the key from reaching the deployed site. Since `firebase deploy --only hosting` uploads whatever static files exist locally regardless of git-tracking status, `ai-config.local.js` **is deployed** to `grant-receipt-assistant.web.app` so the instructor can actually test the live AI button, while staying permanently absent from git history (verified via `git log --all -p | grep sk-or-v1` → zero matches). This means the key **is** readable by any visitor via dev tools/network tab on the live site — a real production integration would need a server-side proxy (e.g. Cloudflare Workers, discussed and deferred — needs no billing card unlike Firebase Cloud Functions) instead, but that's out of scope for this homework's actual grading criteria.

## AI receipt checking agent (Level 2 agentic, test only) — added 2026-09-16

- **Why**: the assignment's Level 2 tier requires a multi-step agentic workflow (read multiple sources → summarize for user → write results → log actions), with an explicit constraint from the project owner: the agent must judge a receipt **only** against the rules already entered into this system (`ruleItems`/`evidenceChains`/`documentTypes` in Firestore) — never outside knowledge, never an invented rule — and must say how to fix the documents when something's wrong.
- **The compliance verdict (`ผ่าน`/`ต้องแก้ไข`/`ไม่เข้าเงื่อนไข`) is still 100% deterministic** — `checkAgainstRules()` in `new-receipt.js`, a plain numeric comparison against Firestore's `ruleItems` data, completely unchanged in behavior. The agent below **never** decides that verdict; this is what makes "checks only the entered rules, never invents one" true by construction instead of a prompt-only promise. `checkAgainstRules()` now also returns `evidenceChainId` (from the matched `ruleItem`, added 2026-09-16) so the agent can look up the right evidence chain without a second lookup.
- **`app/js/receipt-check-agent.js`** (new), model `"google/gemini-2.5-flash-lite"` (same as Level 1), four-step workflow:
  1. **Read multiple sources** — `gatherEvidenceSources()` fetches the `evidenceChains/{id}` doc the matched `ruleItem` points to, then every `documentTypes/{id}` doc referenced by its `steps`/`conditionalSteps` — all straight Firestore reads, nothing from the model's own knowledge.
  2. **Summarize for user** — one OpenRouter call (`summarizeWithAi()`) whose prompt includes only the receipt's category/amount, the deterministic verdict + its explanation, and the fetched evidence-chain steps/document names. The prompt explicitly forbids using outside knowledge or inventing rules/documents, and explicitly forbids claiming to have seen or verified the researcher's actually-attached files (the agent never receives them) — it can only state what the rules require, not confirm compliance of the attachments themselves.
  3. **Write results** — `new-receipt.js`'s `step2Button` handler takes the returned explanation string and `receiptRef.update({ aiExplanation: ... })`s it, overwriting the deterministic-only explanation with the enriched one (status itself is untouched).
  4. **Log actions** — every run (AI-backed or fallback) writes one doc to `receipts/{receiptId}/agentLogs/{logId}` (`usedAi`, `model`, `evidenceChainId`, `documentTypeIds`, `finalExplanation`, `durationMs`, ...) — a new subcollection kept deliberately separate from the receipt's own fields and from `files`, serving as this agent's audit trail ("maintain separate folder for operation logs" — the closest equivalent to a filesystem folder in a Firestore-backed app with no server to write actual log files to).
- **No API key / AI call failure → `fallbackExplanation()`**: still lists the evidence chain's required documents (pure Firestore data, no AI needed for that part) appended to the deterministic explanation, so the researcher isn't left with less information just because AI wasn't available — and a log entry is still written (`usedAi: false`).
- **`firestore.rules`**: added a `match /agentLogs/{logId}` block under the concrete `receipts/{receiptId}` path, identical owner-read/owner-write + admin-read pattern as `files`. Deployed together with the AI receipt reading changes above.
- **The whole `receipt-check-agent.js` call in `new-receipt.js` is wrapped in its own try/catch**, separate from the receipt-save try/catch — so a failure here (AI call, or the `agentLogs` write itself) never blocks a receipt that already saved successfully; it just falls back to the deterministic explanation and logs a warning to the console.

## `fundsource002` ruleItems corrected to match the real manual — 2026-09-16

- **Why**: `app/js/data.js`'s seed `ruleItems` for `fundsource002` ("ทุนภายในมหาวิทยาลัย ปี 2569") were placeholder mock numbers, not the actual rates from the manual referenced when the `rateType` schema was designed (`docs/05-log/20260910-log.md`, "คู่มือบริหารจัดการโครงการวิจัยมหาวิทยาลัยแม่ฟ้าหลวง (ฉบับนักวิจัย) 2566"). The project owner asked for these to be corrected to the real documented figures and for the agent to cite the manual when explaining a result.
- **Travel split into 4 real rate categories** (the manual has no single flat "ค่าเดินทาง" cap — it's genuinely 4 different rate structures): `ค่าพาหนะ (รถยนต์ส่วนตัว)` (ต่อหน่วย, 3.5 บาท/กม.), `ค่าแท็กซี่` (เหมาจ่าย, 700 บาท/คน/ครั้ง), `ค่าที่พักบ้านญาติ` (เหมาจ่าย, 400 บาท/คน/คืน), `ค่าที่พัก (โรงแรม)` (เพดานตามจริง, 1,600 บาท/วัน). The old generic `ค่าเดินทาง` category is kept in `categories`/`ruleItems` **only for `fundsource001` (สกว.)** — a different funding body this manual doesn't cover — not for `fundsource002` anymore.
- **`ค่าตอบแทนวิทยากร` and `ค่าจ้างเหมาบริการ` changed from a mock `เพดานตามจริง` cap to `ตามข้อเสนอโครงการ`** (no fund-level cap) for `fundsource002`, per the manual's explicit statement that compensation/hiring categories have no fund-level ceiling and instead follow each project's own funding proposal.
- **`ค่าวัสดุ` for `fundsource002` is still a mock number (1,500 บาท)** — no specific figure for this category was ever recorded from the manual, and rather than invent one, its `note` field says so explicitly (`"(mock — ยังไม่มีตัวเลขจากคู่มือจริงบันทึกไว้สำหรับหมวดนี้ อย่าอ้างว่ามาจากคู่มือ)"`), and both `checkAgainstRules()` and the Level 2 agent's prompt surface `note` to the user/AI, so nothing here silently claims to be manual-sourced when it isn't.
- **Every manual-sourced `ruleItem`'s `note` field now cites the source** (`"อ้างอิงคู่มือบริหารจัดการโครงการวิจัยมหาวิทยาลัยแม่ฟ้าหลวง (ฉบับนักวิจัย) 2566"`). `checkAgainstRules()` in `new-receipt.js` was fixed to append `item.note` to `aiExplanation` for **every** `rateType` branch (previously only the `ต่อหน่วย`/`ตามข้อเสนอโครงการ` branch did this) — so the citation reaches the deterministic explanation, and from there the Level 2 agent's prompt (which includes that explanation verbatim), regardless of which rate type matched.
- **This only changes the seed template (`app/js/data.js`) — it does not retroactively touch already-seeded live Firestore data.** `firebase deploy` (Hosting/Firestore rules) never touches Firestore documents. If `fundsource002`'s old `ruleItems` already exist live (e.g. seeded before today), re-run `app/seed.html` while signed in as an admin account (`.set()` with the same fixed IDs, safe to re-run — see `app/js/seed.js`) to overwrite them with the corrected figures.

## Categories rebuilt around the real 2570 budget manual, down to a single fund source — 2026-09-16

- **Why**: the project owner reported the AI's category classification (Level 1) wasn't accurate, shared the actual source document — "หลักการและวิธีการกำหนดค่าใช้จ่ายและงบประมาณ โครงการวิจัยที่เสนอขอรับเงินอุดหนุนจากมหาวิทยาลัยแม่ฟ้าหลวง ประจำปีงบประมาณ พ.ศ. 2570" (a Google Drive link, fetched and read directly — a **different, newer document** than the 2566 manual referenced earlier the same day, with some different numbers), and asked for `categories`/`ruleItems` to be rebuilt to match it exactly. Separately, the project owner deleted `fundsource001` (สกว.) from the live site via `fund-sources.html`'s admin UI, leaving only `fundsource002` ("ทุนภายในมหาวิทยาลัย ปี 2569") — so `app/js/data.js` was simplified to match: **one `fundSources` entry, one `ruleVersions` entry (`versionLabel: "2570.1"`)**, both `projects` now point at it. The IDs (`fundsource002`/`ruleversion002`) were deliberately **kept as-is, not renamed**, even though `fundsource001` is now free — reusing the ID that's actually still live on Firestore means re-running `seed.html` overwrites the existing doc in place; picking a fresh/renamed ID would instead create a second, duplicate fund source alongside the one already live.
- **`categories` is no longer the 5 broad accounting buckets the manual uses for budget-setting** (ค่าจ้าง/ค่าตอบแทน, ค่าใช้สอย, ค่าวัสดุ, ค่าสาธารณูปโภค, ค่าครุภัณฑ์) — those 5 buckets group many line items with *different* rates each (e.g. "ค่าใช้สอย" alone covers everything from taxi fare to computer materials), so a receipt-level category has to be the specific **line item**, not the bucket, for `checkAgainstRules()`'s numeric comparison to mean anything. `categories` is now 23 line-item-level entries (grouped by bucket only in a code comment for readability), each backed by exactly one `ruleItem` with that line item's real rate/cap from the manual — except `"ค่าตอบแทนคณะผู้วิจัย"`, kept in the list with **no matching `ruleItem` on purpose**, since the manual explicitly lists it under "มหาวิทยาลัยไม่สนับสนุนให้ตั้งงบประมาณ" (not supported at all). This replaces the old `"ค่าอาหาร"` always-rejected placeholder — which turned out to be inaccurate, since the manual does allow meal costs in a meeting/training context (now `"ค่าอาหารกลางวัน (ประชุม/อบรม)"` / `"ค่าอาหารว่างและเครื่องดื่ม (ประชุม/อบรม)"`, ฿150 / ฿50 per person per meal).
- **All 22 real `ruleItems`** (`ruleitem001`–`ruleitem022`) carry the manual's actual figures, e.g.: student assistant pay ฿60(academic)/฿30(general) per hour, volunteer/informant compensation ≤฿100/person/time, hotel ≤฿1,800/day (or a flat ฿800/day alternative, noted), economy-class flight ≤฿5,500 round trip, taxi flat ฿700/person, personal-vehicle mileage ฿4/km, meeting lunch ≤฿150/person/meal, refreshments ≤฿50/person/meal, computer/office supplies ≤฿5,000 each, utilities ≤฿3,000 total. Items the manual leaves to committee discretion or expresses as a % of project budget (service outsourcing ≤25% of the ค่าใช้สอย budget, manuscript-review honorarium ≤10% of project budget, equipment purchases ≤25% of project budget, "other materials") are `rateType: "ตามข้อเสนอโครงการ"` rather than a fabricated flat cap — consistent with the existing rule that a `note`-worthy % or discretion clause isn't force-fit into `rateAmount`.
- **Every `ruleItem`'s `note` cites `"คู่มือฯ ปีงบประมาณ 2570"` plus the specific clause** (e.g. "จ้างได้ไม่เกิน 25% ของงบประมาณทั้งโครงการ") — surfaced via `checkAgainstRules()`'s always-appended-`note` fix from earlier the same day, so both the deterministic explanation and the Level 2 agent's prompt cite the source.
- **`evidenceChainId` assignments**: the 5 travel-related categories (เบี้ยเลี้ยง/ที่พัก/เครื่องบิน/แท็กซี่/พาหนะส่วนตัว) all point at `chain-travel-domestic`; the 2 student-assistant categories at `chain-research-assistant`; the 3 honorarium/compensation-for-a-person categories at `chain-honorarium`; the 2 meeting-food categories at `chain-meeting-refreshment`; everything else (service outsourcing, lab fees, vehicle rental, fuel, materials, utilities, equipment) at `chain-purchase` (which already had the >฿100,000 procurement-committee-certificate conditional step, a good fit for equipment purchases specifically). No new `evidenceChains`/`documentTypes` were needed — the existing 5 chains from 2026-09-12 already covered every real line item.
- **Demo `receipts` seed entries rewritten** to use the new category names and land on a specific status each (ต่อหน่วย mileage → always "ผ่าน" since there's no fixed cap to exceed; ฿6,500 office-supplies receipt → "ต้องแก้ไข" against the ฿5,000 cap; "ค่าตอบแทนคณะผู้วิจัย" → "ไม่เข้าเงื่อนไข" since no `ruleItem` matches, demonstrating the not-supported case).
- **Same caveat as above applies**: this is the seed template only. Category names changed again, and `ruleItems` were renumbered `ruleitem001`–`ruleitem022` from scratch — the old `ruleitem005`–`ruleitem011` docs (from the previous correction pass) were stale, orphaned entries pointing at category names no longer in the dropdown. **Deleted directly from live Firestore** via `firebase firestore:delete "fundSources/fundsource002/ruleVersions/ruleversion002/ruleItems/ruleitem00X" -f` for each stale ID (project-owner-level CLI access, bypasses Firestore Security Rules the same way `firebase deploy` does — used here instead of asking the project owner to click through `fund-sources.html` by hand, since the project owner explicitly asked for the unused data to be deleted).
- **`app/js/seed.js`/`app/seed.html` gained a second button, "อัปเดตเฉพาะระเบียบ/กฎ"** (admin-only), added specifically so pushing corrected `ruleItems` to Firestore doesn't also reseed the demo `users`/`projects`/`receipts`/`files` the project owner no longer wants touched. The shared write logic (`documentTypes`/`evidenceChains`/`fundSources`/`ruleVersions`/`ruleItems`) was extracted into `seedRules()`, called by both this new button and the original full "ใส่ข้อมูลตัวอย่าง" button. **This button only overwrites/adds by ID — it does not delete** a stale `ruleItem` whose ID no longer appears in `data.js` (same `.set()`-by-fixed-ID limitation as before), so a future category rename will need the same manual/CLI cleanup step above.

## Rule engine extracted into a pure module — 2026-11-14

- **Why**: the project owner's M.Sc. thesis (DSR) uses this app as its prototype; its core claim is "rules decide, the LLM only explains", and the thesis's technical-evaluation phase needs to run the decision logic offline against historical receipts labelled by finance officers. That requires the decision to be a pure, versioned, testable function rather than code tangled with Firestore reads inside `new-receipt.js`.
- **`app/js/rule-engine.js`**: `RuleEngine.evaluate({ category, amount }, ruleSet)` — no Firestore/DOM/network. UMD-style export: `window.RuleEngine` in the browser, `require()` in Node. Returns `{ status, reasonCode, autoVerified, explanation, citation, ruleItemId, ruleVersionId, fundSourceId, evidenceChainId, engineVersion }`. `reasonCode` is a machine-readable enum (`NO_FUND_SOURCE`, `NO_ACTIVE_RULE_VERSION`, `CATEGORY_NOT_IN_RULES`, `INVALID_AMOUNT`, `AMOUNT_EXCEEDS_CAP`, `WITHIN_CAP`, `NO_FIXED_CAP`) for evaluation/error analysis. `autoVerified: false` marks the `ต่อหน่วย`/`ตามข้อเสนอโครงการ` cases that pass on category alone without a real amount check. **Bump `ENGINE_VERSION` whenever decision logic changes.**
- **`new-receipt.js`'s `checkAgainstRules()`** now only loads the active rule set (`loadActiveRuleSet()` — fetches *all* `ruleItems` of the active version, not just the matching category) and calls the engine; it copies `explanation` → `aiExplanation` because `receipt-check-agent.js` and the persisted receipt field still use that name. Behavior is the same as before except a non-positive/NaN amount now returns `ต้องแก้ไข` (`INVALID_AMOUNT`) instead of passing.
- **New `receipt.ruleCheck` field** (`engineVersion`, `reasonCode`, `autoVerified`, `fundSourceId`, `ruleVersionId`, `ruleItemId`) is written on every new receipt, so each verdict can be traced back to the exact rule and engine version. Receipts created before 2026-11-14 don't have it.
- `fund-sources.js` still has its own `normalizeRuleItem()` copy for display; it was left as is.

### Evidence-completeness check (engine 1.1.0) — added 2026-11-14

- **Why**: the project owner (who administers these grants) said the most common real errors are missing attachments, figures not matching the summary sheet, and a forgotten parcel-inspection stamp — and that receipts are really checked against the project's approved budget estimate first, regulations second. Amount caps alone catch almost none of that. This is the first of those gaps closed; budget-estimate matching and summary-sheet matching are not built yet.
- **The rule engine now enforces `evidenceChains`** (previously reference-only). `RuleEngine.requiredEvidence(category, amount, ruleSet)` resolves the chain for a category, including `conditionalSteps` triggered by the amount (e.g. procurement-committee cert over ฿100,000). `evaluate(receipt, ruleSet, documentNames)` takes `receipt.evidence = { documentTypeIds, attestationIds }`. A required step is satisfied by any one of its `documentTypeIds`; `required: false` steps never fail. Missing documents/attestations turn a pass into `ต้องแก้ไข` (`MISSING_EVIDENCE` / `MISSING_ATTESTATION`); if the amount already failed, the amount stays the primary `reasonCode` and the gaps are added to `findings[]`. No `evidence` passed → `EVIDENCE_NOT_CHECKED` finding and `autoVerified: false`. `ruleSet.evidenceChains` is a `{ id: chain }` map.
- **New `attestations[]` on an evidence chain** (`{ id, text }`): things that must be *on* a document rather than a separate document. Only one so far: `inspection-stamp` on `chain-purchase` (from `tax-invoice-full`'s `validityChecks`). Live Firestore won't have it until an admin presses "อัปเดตเฉพาะระเบียบ/กฎ" on `seed.html`; until then the engine simply doesn't require it.
- **Evidence is self-reported for now**: `new-receipt.html` step 2 has a checklist (`#evidenceChecklist`) rendered from `requiredEvidence()` (so it always matches what the engine checks), re-rendered on category/amount change with ticks preserved. Nothing verifies the attached files actually are those documents — the design intent is that OCR document classification can fill `evidence` later with no engine change. Receipts now also store `providedDocumentTypeIds`, `confirmedAttestations` (both `null` when the category has no chain) and `ruleCheck.findings`.

### Budget-estimate check (engine 1.2.0) — added 2026-11-15

- **Why**: the project owner said finance checks each receipt against the project's approved budget estimate first and the regulations second; outside the estimate the researcher must request approval. The revised forms manual ("คู่มือการกรอกแบบฟอร์มและตัวอย่างใบเสร็จ ฉบับปรับปรุง", 52 pages) confirms it on p.3: "ชี้แจงเหตุผลทุกครั้ง กรณีใช้จ่ายเกิน 110% หรือเกินประมาณการที่ตั้งไว้". Decisions by the project owner: flag at **over 100%** of a line (not 110%), compare against the **whole-project line total** (installment amounts stored, not enforced), and import the estimate by **uploading the university's 17.2 helper spreadsheet**.
- **Engine**: `receipt.budget = { line: { id, itemName, total } | null, spentBefore }`. `line: null` → `NOT_IN_ESTIMATE`; `spentBefore + amount > total` → `OVER_ESTIMATE`; both give `ต้องชี้แจง/ขออนุมัติ`. No `budget` → `ESTIMATE_NOT_CHECKED` and `autoVerified: false`. `evaluate()` now gathers findings in three groups (budget → regulation → evidence); status is the most severe finding, `reasonCode` is the first non-"not checked" finding of that severity in group order. `findings[]` entries carry `group` and `status`.
- **Per-unit cap fix**: when a receipt is tied to an estimate line, a regulation cap that has a `unit` (per person/meal/night/day) is no longer compared against the whole receipt total (that wrongly flagged a ฿3,000 lunch for 20 people against ฿150/person). It becomes `PER_UNIT_CAP_VIA_ESTIMATE` (pass, not auto-verified) and the estimate check does the work. Whole-amount caps (`unit: null`, e.g. office supplies ฿5,000) still apply. Without an estimate the old behaviour is unchanged.
- **`app/budget.html` / `app/js/budget.js`** (linked as "ประมาณการ" on each project card): shows current lines with spent / remaining / % per line (from receipts' `budgetLineId`, essentially the manual's p.3 report), and imports an `.xlsx`/`.csv` via SheetJS (`xlsx@0.18.5` from cdnjs). Import **replaces** all lines (`line001`…, by order) — re-importing with a different order can mis-link existing receipts; the page warns when receipts are linked.
- **`app/js/budget-parser.js`** (pure, UMD, tested in `tests/budget-parser.test.js`): picks the sheet whose name contains "17.2", reads group header rows (`หมวด…` in column B, A empty) and line rows (A = number, B = item, C = multiplier text, D–F = installments, G = total), skips blank/subtotal rows, warns when installments ≠ total. `guessRuleCategory()` maps the university's official item names (the dropdown list on the helper file's "Sheet2") to `data.js` categories; the user can override per line before saving. **Four official items have no regulation category in `data.js` yet** — ค่าธรรมเนียมจริยธรรมการวิจัยในมนุษย์, ค่าธรรมเนียมอื่น, ค่าถ่ายเอกสาร, ค่าจัดทำรูปเล่มรายงานวิจัย — so receipts against them are rejected as `CATEGORY_NOT_IN_RULES` until `ruleItems` are added.
- **`new-receipt.html` step 2** shows "ตัดจากรายการไหนในประมาณการ" only when the project has `budgetLines`; choosing a line sets the category from `line.ruleCategory`; a choice is required (including "ไม่อยู่ในประมาณการ"). `spentBefore` is a plain `where("budgetLineId", "==", id)` query on the project's own `receipts` subcollection. Receipts store `budgetLineId` (`null` for not-in-estimate or no estimate).
- **`firestore.rules`** gained `match /budgetLines/{lineId}` under projects (owner write, owner/admin read). Deployed (confirmed 2026-11-27: `firebase deploy --only firestore:rules` reported the live rules already match the repo).
- **Known pending work from the revised manual (not done)**: วจ.9 is cancelled (p.34); every payment document needs a "จ่ายแล้ว" stamp; the "ตรวจรับพัสดุ" stamp also applies to วจ.1/2/6 and needs inspection photos; compensation, TOR hire, travel and equipment need committee approval before acting; a tax invoice or delivery note alone isn't valid without a receipt or voucher. `data.js` still reflects the unrevised manual.

### Rules updated to the revised forms manual — 2026-11-15 (rule set 2570.2)

- **Source:** "คู่มือการกรอกแบบฟอร์มและตัวอย่างใบเสร็จ ฉบับปรับปรุง" (52 pages). Each change below was checked against the PDF text itself; pages 49–50 are image-only and were checked visually. Each rule cites its page in its `note` or step `note`.
- **Paid stamp:** every evidence chain now requires the `paid-stamp` attestation ("จ่ายแล้ว", pp.6, 8, 23, 25–27).
- **Committee pre-approval:** a new `committee-pre-approval` document type is a required `before` step for compensation (`chain-honorarium`, `chain-research-assistant`), travel (`chain-travel-domestic`), TOR service hire and van rental (new `chain-service-hire`, which also requires the new `tor-document`), and equipment plus software (new `chain-equipment`). Sources: p.3, and pp.47–48 ("ไม่ว่าราคาเท่าใด").
- **`chain-purchase` is now goods only** (materials, computer materials, other materials, fuel). It requires the new `inspection-photos` document type (p.49: "ทุกครั้งที่มีการตรวจรับพัสดุ") plus the `paid-stamp` and `inspection-stamp` attestations.
- **New `chain-fee-payment`** covers lab fees, utilities, ethics fee, other fees, photocopying and report binding. It needs only a receipt and the paid stamp: fees aren't parcels, and p.6 limits the inspection stamp to purchases of goods and services.
- **Receipts:** `tax-invoice-full` is renamed "ใบเสร็จรับเงิน/ใบกำกับภาษีเต็มรูปแบบ" and its validity check says an invoice, delivery note or bill alone is not valid (p.40). `tax-invoice-abbreviated` notes the postage rule: payment certificate plus a certified copy of the receipt (p.41; the manual prints "วจ.4", which looks like a typo for วจ.2).
- **Five new categories and `ruleItems`** (`ruleitem023`–`027`) cover the official 17.2 line items that had no rule:
  - ค่าธรรมเนียมการขอจริยธรรมการวิจัยในมนุษย์: cap ฿1,500 per project, from the RS-01 proposal template, not the 2570 budget manual;
  - ค่าธรรมเนียมอื่นๆ;
  - ค่าถ่ายเอกสาร;
  - ค่าจัดทำรูปเล่มรายงานวิจัย;
  - ค่าวัสดุโปรแกรมคอมพิวเตอร์/ค่าลิขสิทธิ์โปรแกรม, split out from computer materials because software needs pre-approval.
  
  The 17.2 importer's matcher (`budget-parser.js`) now maps every official item.
- **3-person inspection committee — confirmed by finance 2026-11-17:** required only above ฿100,000 (p.37). The p.50 example with a 3-person committee on a ฿3,243 purchase is just an example. The ฿100,000 conditional step stays as is.
- **Live Firestore** gets these only when an admin presses "อัปเดตเฉพาะระเบียบ/กฎ" on `seed.html`.

### Rate × quantity check, fuel and lodging corrections — 2026-11-15 (engine 1.3.0, rule set 2570.3)

- **Rate × quantity from the estimate:** the owner said hours and kilometres are stated in the estimate's multiplier column (for example "60 บาท x 100 ชม.", "200 กม. x 2 x 4 บาท x 3 ครั้ง").
  - At import, `budget-parser.js` `parseMultiplier()` stores `unitPrice` (the factor containing "บาท") and `quantity` (the product of the other factors) on each `budgetLines` doc.
  - It warns at import when unitPrice × quantity ≠ the line total.
  - Blank template dots or text without "x" give `null`.
- **How the engine uses it:** when a receipt's estimate line has a `quantity`, the regulation allowance = `rateAmount × quantity`. Cumulative spending on the line above that allowance gives `OVER_RATE_ALLOWANCE` (ต้องแก้ไข); otherwise the result is `WITHIN_RATE_ALLOWANCE`, which counts as fully auto-verified.
  - This applies to `ต่อหน่วย` items (student assistant pay per hour, mileage per km).
  - It also applies to capped items that have a unit (per person/meal, per night, per day). Those were previously only `PER_UNIT_CAP_VIA_ESTIMATE` (not verified).
  - Lines imported before this change have no `quantity`. They keep the old not-verified behaviour until the estimate is re-imported.
- **Per-proposal items:** `ตามข้อเสนอโครงการ` items tied to an estimate line now give `PER_PROPOSAL_VIA_ESTIMATE` and count as verified, because the approved estimate is their cap.
- **Fuel (`ruleitem016`/`017`):** changed to `ตามข้อเสนอโครงการ`. The manual says ฿1,500/฿2,000 per vehicle-day is for budgeting only, and actual reimbursement follows the receipt. It was previously, and wrongly, used as a cap.
- **Lodging split into two categories:**
  - "ค่าที่พัก (โรงแรม)" (`ruleitem012`): actual cost ≤ ฿1,800/day, receipt required.
  - "ค่าที่พัก (เหมาจ่าย พักบ้านญาติ/บ้านตนเอง)" (`ruleitem028`): flat ฿800/day. It uses the new `chain-travel-flat-lodging`, whose payment step is a payment certificate (วจ.2) instead of a receipt. Finance confirmed on 2026-11-17 that วจ.2 alone is enough (rule set 2570.4 records this in the notes; no logic change).
  - The importer guesses hotel unless the item mentions เหมาจ่าย or บ้านญาติ.
- **Wording when a check can't run (engine 1.3.1):** the owner said every expense must follow the approved estimate. So instead of "can't auto-verify, ask finance", the explanation tells the researcher to upload the estimate file (no estimate yet), or to re-upload it with the multiplier filled in (line has no quantity). `explain()` now always appends unverified findings at the end; before, the "no estimate" note was dropped for capped categories.

## AI provider, local OCR, summary check, evaluation harness — 2026-11-15 (engine 1.4.0)

- **Why**: the OpenRouter key in `ai-config.local.js` is the instructor's paid key, valid only for the course. The thesis needs a provider the owner can keep using, ideally one where receipts don't leave the machine (EC/PDPA).
- **`app/js/ai-client.js`** is now the only place that calls an LLM (`receipt-ai.js` and `receipt-check-agent.js` both go through it). It's UMD, so the eval scripts reuse it. `window.AI_CONFIG = { provider, endpoint, apiKey, model, visionModel }` picks `openrouter` / `ollama` (local, free) / `proxy` / `custom`, all OpenAI-compatible chat completions. The old `window.OPENROUTER_API_KEY` still works. With `provider: "proxy"`, it sends the signed-in user's Firebase ID token instead of a key.
- **`proxy/worker.js`** (Cloudflare Worker, **not deployed**): holds the upstream key as a secret and forwards requests. It verifies the Firebase ID token signature (RS256 against Google's JWKs, plus `aud`/`iss`/`exp`), and checks the origin allowlist and the model allowlist. `firebase.json` hosting serves only `app/`, so `proxy/` never ships to Hosting. Tested in `tests/proxy.test.js` with a locally generated key pair (`env.TEST_JWKS`).
- **Local OCR in the app**: `research/ocr/server.py` binds 127.0.0.1 only and answers allowed origins only. It sends `Access-Control-Allow-Private-Network`, so the live https site can call it too. `app/js/ocr-client.js` probes `/health` (1.5 s timeout).
  - In step 1, when OCR is up, its lines (marked where confidence < 0.9) go to the AI with the image.
  - Without AI, `extractFields()` pulls the amount, date (Buddhist era → ISO) and vendor from the OCR text, and the user picks the category.
  - Checked with a generated receipt image (no real receipts): the right fields, 0.2 s. The OCR sometimes drops Thai tone marks, e.g. "เครือง".
- **Summary-sheet check**: `receipt.summary = { amount }` is the amount the researcher wrote in the "สรุปรายรับ-จ่ายเงินโครงการ" ledger (revised manual pp.2–4).
  - If it differs from the receipt → `SUMMARY_AMOUNT_MISMATCH` (ต้องแก้ไข); equal → `SUMMARY_MATCHES`; blank → no finding.
  - It's a new finding group, `summary`, between regulation and evidence.
  - The field is optional in `new-receipt.html` step 2 (`#summaryAmount`), and receipts store `summaryAmount`.
  - Category-level totals of the summary sheet are not checked (the sheet isn't imported).
- **`research/eval/`**: `lib.js` (CSV parsing, rule set from `data.js`, `computeMetrics`: accuracy, Cohen's kappa, macro F1, missed problems, false alarms), `baseline.js` (the LLM-only verdict from the same rules as text, via `AiClient`), and `run-eval.js` (writes `output/*.md` + `.json`).
  - `cases.example.csv` is made up; EX11 deliberately disagrees, as a case rules can't see.
  - The baseline was not run against any paid API.

## Deactivate instead of delete, Drive privacy, full receipt deletion — 2026-11-17 (engine 1.5.0)

- **Why:** while syncing `docs/`, the owner decided FR-35/FR-37 (spec `docs/01-requirements/01-spec/20261117-02-*.md`), and the review found that deleting a receipt left its `agentLogs` behind.
- **Receipt delete (`receipts.js`)**, in this order:
  1. Delete the Drive files.
  2. Delete `agentLogs`, then `files`, then the receipt.
  - If any Drive delete fails, nothing is deleted and the user is asked to reconnect.
  - The card carries `data-drive-file-ids` (from `driveFileId`, or parsed from the old `fileReference` link).
  - Drive must be connected *before* the confirm dialog, because the OAuth popup needs the click gesture.
  - `receipts.html` now loads GIS + `google-drive.js`. A 404 counts as already deleted.
- **Drive sharing (`google-drive.js`):** no more "anyone with the link".
  - Files are shared (no notification email) with `appConfig/driveSharing.adminEmails`. `seedRules()` adds the clicking admin's email to that list.
  - If the list can't be read, files stay owner-only.
  - On every `googleDriveConnect()`, `restrictLegacyPublicFiles()` removes the `anyone` permission from older app-created files (scope `drive.file` sees only those).
  - New `files` docs store `driveFileId`.
- **`firestore.rules`:** new `appConfig/{id}` (read: signed in, write: admin). Deployed (confirmed 2026-11-27).
- **Deactivate, not delete (`fund-sources.js`):** the delete buttons for fund sources and rule items are now toggles.
  - Fund source: `isActive` + `deactivatedAt`. Rule item: `isActive`. A missing field means active.
  - `projects.js` hides inactive fund sources from the new-project dropdown.
  - `seed.js` writes fund sources and rule items with `{merge:true}`, so "อัปเดตเฉพาะระเบียบ/กฎ" doesn't reactivate them.
- **Engine 1.5.0:**
  - `findRuleItem` ignores `isActive === false`, so the category becomes `CATEGORY_NOT_IN_RULES`.
  - `ruleSet.fundSourceActive === false` adds a leading `FUND_SOURCE_INACTIVE` notice to `findings` and the explanation. It does not change status or `autoVerified` (the owner's choice: "ตรวจต่อ แต่เตือน").
  - `new-receipt.js`'s `loadActiveRuleSet` reads the fund source doc to set it.
- **Still not built:** server-side verdicts (the Trusted Server Service), FR-36 estimate versioning, FR-20 consent withdrawal.

## Estimate import from Word and PDF — 2026-11-20

- **Why:** the owner asked whether the 17.2 estimate could be imported from Word or PDF as well as Excel. Proposals are often kept as Word or PDF.
- **`app/js/budget-file-reader.js`** (UMD) is the single entry point: `readBudgetFile(file)` → `{ rows, kind }`. `budget.js` passes `rows` to `BudgetParser.parseRows`.
  - **Excel/CSV:** SheetJS, as before.
  - **`.docx`:** JSZip 3.10.1 (cdnjs) unzips the file. `docxXmlToTables()` reads `w:tbl/w:tr/w:tc` with regexes and expands `gridSpan` so merged cells keep column positions. `pickBudgetTable()` picks the table that has "รายการ" plus "รวม"/"งวด".
  - **`.pdf`:** text PDFs only, via pdf.js 6.3.289 (dynamic `import()`).
    - `pdfItemsToRows()` groups text into lines by y, joins touching Thai fragments into phrases, and takes column centres from the header phrases.
    - Each phrase goes to the column it overlaps most. Left-aligned names, right-aligned numbers and long names all land in the right column this way; an earlier nearest-centre rule put long names in the "ลำดับ" column.
    - A PDF with under 20 characters of text is treated as scanned (see the 2026-11-24 note below).
  - **Scanned PDFs and `.jpg`/`.png` (added 2026-11-24, at the owner's request):** these are sent to the local OCR server.
    - `research/ocr/server.py` now returns each line's `box` as a flat `{x, y, w, h}` in page pixels. It is not the engine's 4 corners, because receipts store OCR lines in Firestore and Firestore rejects nested arrays.
    - `ocrPagesToRows()` works **per page**, because each scanned page has its own size and position, and the RS-01 proposal's page 1 has another table (the item-17 summary, with "งวดที่" but no "รายการ").
      - A page counts only when it has a "รายการ..." header plus at least 2 money headers (งวด/รวม) within 4 line heights of it.
      - Text above the header is dropped.
      - A box joins the current row when its centre is no more than ¼ line height below the row's first box. Amounts in the real form sit a little lower than the item name.
      - Rows are emitted in fixed columns under a synthetic header row (ลำดับ/รายการ/ตัวคูณ/งวดที่ 1–3/รวม), so `detectColumns()` always finds them.
      - `kind` is `"scan"`, and the page shows a stronger check-every-row warning.
    - The RS-01 form differs from the helper spreadsheet. Its headers are "งวด 1" and "(แตกตัวคูณ...)", it has no row-number column, and groups are numbered ("1. หมวดค่าตอบแทน"). Header regexes accept "งวด", "งวดที่" and OCR's "งวดที", and group rows drop the leading number.
    - `pdfItemsToRows()` (text PDFs) now counts a line as a header only with at least 2 header phrases, and drops lines before the first header.
    - OCR misses single digits (row numbers, zero amounts). So `parseRows(rows, { orderOptional: true })`, used for scans only:
      - accepts a row without a number when it has an item name and an amount
      - skips "รวม..." rows
      - joins a text-only row to the previous item only when that name has an unclosed "(" or the row starts with "(". Lists of people's names and "- ..." sub-bullets under an item are not joined.
    - The guesser maps "เชื้อเพลิงและหล่อลื่น" (RS-01 wording) to the fuel categories.
    - **Verified** on a real scanned RS-01 proposal (owner's file, not in the repo): 14 lines, every installment, total and multiplier correct. The lines sum to the form's grand total of 148,400. Category guesses are right except two generic materials, which go to ค่าวัสดุอื่นๆ. Also checked with a generated 200-dpi table image.
    - An OCR server started before this change returns no boxes. The page then says to restart it.
  - `.doc` is rejected with "save as .docx".
- **`budget-parser.js`:** `detectColumns()` finds columns from header rows (ลำดับ / รายการ / ตัวคูณ / งวดที่ 1–3 / รวม). The header may span two rows, and it falls back to the helper file's fixed positions. A group row is now any row with exactly one filled cell starting with "หมวด" (Word/PDF merge it across the row). Item numbers like "1." are accepted.
- **UI:** `budget.html` accepts `.docx`/`.pdf`. Word and PDF imports show an info banner asking the user to check every row, with a stronger warning for PDF.
- **Verified:** a generated `.docx` (merged header and group cells) and a reportlab text PDF (Tahoma, Thai) both imported all 5 lines, with correct installments, `unitPrice`/`quantity` and category guesses. A scanned PDF and a `.doc` show the right messages, and `.xlsx` is unchanged. No real proposal file has been tested yet.

## Research-direction pivot (Paper 1): LLM decides, no confirm step, auto evidence detection — 2026-11-24

- **Why:** the project owner's thesis advisor changed Paper 1's direction. It's now an OCR+LLM system that reads and judges grant-expense documents, measured against finance officers' verdicts on ~100 real projects' real documents — no live research participants, so FR-20 consent withdrawal is no longer relevant and stays deferred along with server-side verdicts, FR-36 estimate versioning, and deploying the proxy worker/Storage rules. The owner confirmed this changes the **live app itself** (`new-receipt.html`/`new-receipt.js`), not just a side research script, and confirmed Mistral OCR specifically — but then asked to keep using the existing **OpenThai 2.0 OCR** (`research/ocr/server.py` + `app/js/ocr-client.js`) instead of adding a Mistral connector; no Mistral OCR code exists in this repo.
- **`new-receipt.html`/`new-receipt.js` lost the "ตรวจสอบและแก้ไขข้อมูล" (step 2) editable review screen entirely.** There is no longer any point where a human edits what OCR/AI read before it's checked. Step 1 (upload) now does everything in one click: OCR every attached file → read amount/date/category/vendor → classify each attached file's document type → check evidence/budget/regulations → get a verdict → save → show the result (step 3). Step 2 in the UI is now just a "กำลังตรวจสอบ" progress screen (`#aiProcessingText`), not a form. The `#summaryAmount` field (optional, compared against the receipt amount) moved up into step 1, since it's independent ledger data the researcher types in, not a correction of what OCR/AI read — it's the one remaining piece of manual input in the whole flow, by design.
- **`app/js/llm-verdict.js` (new)**: implements `verdictMode: 'llm'`, the new default (`window.VERDICT_CONFIG = { mode: 'llm' | 'rule' }` in `ai-config.local.js`/`.example.js`, same single-config-file pattern as `AI_CONFIG`). `rulesAsText(ruleSet, documentNames)` converts the active rule version's `ruleItems`/`evidenceChains` into reference-numbered text — the reference code is literally the Firestore doc id (`[ruleitem001]`, `[chain-purchase]`), not an invented number, so an LLM's `rule_refs` in its response are real ids, not something it made up. `buildPrompt()` adds the combined OCR text of every attached file plus the AI-read category/amount, and demands JSON-only: `{ verdict: "pass"|"fail", issues: [{type, description}], rule_refs: [...], recommendation: "..." }`. `evaluateWithLlm()` calls `AiClient.chat()` at `temperature: 0` (per the owner's requirement) and never throws — a bad/unparseable response or a network failure becomes `{ verdict: null, error: "..." }` instead, so the caller can fall back. Model name stays whatever `AI_CONFIG.model` already is (the owner said don't change it) — UMD module, Node-testable (`tests/llm-verdict.test.js`), reusing the exact pattern `research/eval/baseline.js` already established for "rules as text to an LLM".
- **`app/js/rule-engine.js` is untouched and still runs on every receipt regardless of `verdictMode`** — the owner was explicit it must not be deleted. Its result (budget/evidence/regulation findings, `autoVerified`, etc.) is always computed and saved under `receipt.ruleCheck` for audit and for comparing against the LLM verdict later (Stage B). In `verdictMode: 'rule'` it's still what decides `receipt.status`/`aiExplanation`, unchanged from before this pivot. In `verdictMode: 'llm'` (the default now), the LLM's own `pass`/`fail` decides `receipt.status` (`fail` → `"ต้องแก้ไข"`, the engine's 4-way severity doesn't apply to the LLM's binary schema) and its `recommendation`/`issues` become `aiExplanation` — `js/receipt-check-agent.js` (Level 2, explains the deterministic result) is skipped in this mode specifically so it doesn't overwrite the LLM's own explanation with one about the rule-engine's result instead; it still runs as before in `verdictMode: 'rule'`. An LLM call that fails/isn't configured falls back to the rule-engine's result and says so in the explanation.
- **Automatic evidence detection replaces the evidence checklist the researcher used to tick by hand.** The owner's own words: when OCR reads a file, look at which document it actually is and check completeness automatically. `app/js/document-classifier.js` (new) does this with a keyword-match heuristic — not a real document-classification model — matching each attached file's OCR text against `documentTypes`' `documentName`/`formCode` (e.g. a file whose OCR text contains "วจ.3" classifies as `travel-approval-vj3`); longest keyword match wins when several could match. `detectAttestations()` separately looks for the literal stamp keywords ("จ่ายแล้ว", "ตรวจรับพัสดุ") across every attached file's OCR text, since those live on the document rather than being a separate file. Both results feed `rule-engine.js`'s existing `evidence = { documentTypeIds, attestationIds }` input unchanged — the engine itself didn't need to change (its evidence-checking code was already written to accept evidence from anywhere, "ภายหลังจะมาจาก OCR จำแนกประเภทเอกสารอัตโนมัติก็ได้" per its own 2026-11-14 comment). Each attached file's `files/{fileId}` doc now also stores `documentTypeId` (the guess). This is heuristic/best-effort, same caveat as the rest of this codebase's "not a real model yet" placeholders — a future document-classification model can replace `classifyDocument()` without touching `rule-engine.js` or the Firestore shape.
- **New `receipt` fields, never overwritten/discarded**: `ocrRaw` (array, one entry per attached file: `{ fileName, text, lines: [{text, confidence}] }` — the full OCR output, kept even when AI/LLM calls fail downstream), `documentClassification` (array: `{ fileName, documentTypeId }`, `null` id = couldn't classify), `llmVerdict` (the LLM's full raw response plus `model`, `promptVersion`, `durationMs`, `error` — `null` when `verdictMode` is `'rule'`), `verdictMode` (which mode produced this receipt's `status`, since old and new receipts may have been judged differently). `providedDocumentTypeIds`/`confirmedAttestations` are now the auto-detected ones, not researcher-ticked ones — same field names as before so `rule-engine.js`/`receipts.html` don't need to change.
- **Stage B — batch runner (done 2026-11-24):** `app/js/receipt-pipeline.js` (new, UMD) now holds the post-OCR steps (`classifyAttachedFiles`, `buildEvidence`, `decideVerdict`), and both `new-receipt.js` and `research/batch/lib.js` call it, so the live app and the batch runner can't drift apart. `research/batch/run-batch.js` reads case folders (`meta.json` with `fundSourceId`, `category`, `amount`, `financeVerdict`, and `files[]`, each with either `path` to a real file OCR'd through `OcrClient`, or `ocrText` to skip OCR). It reuses `research/eval/lib.js` (`loadRuleSet`, `normalizeLabel`, `computeMetrics`) and `research/eval/baseline.js` (`loadAiConfig`, so the AI config file is `research/eval/ai-config.local.json`). Each run writes `runMeta` (OCR model, LLM model, prompt version, rule-set version, verdict mode) plus every case's raw OCR, raw LLM output and timing to JSON, and a one-row-per-case CSV. Category/amount come from `meta.json`, not re-read by AI, so decision accuracy is measured separately from field-reading accuracy. Budget estimate and summary-sheet checks are not part of batch cases yet. `cases.example/` holds two synthetic `ocrText`-only cases; real data goes in gitignored `research/batch/data/`. In Node, `ocr-client.js` always uses its default endpoint (127.0.0.1:8765) because the UMD `root` isn't the global there.
- **Review fixes (2026-11-24, prompt 1.1.0):**
  - **The LLM now gets the project's estimate.** It was only getting OCR text and rules, so in the default `llm` mode it couldn't see the budget, the owner's first check. `LlmVerdict.estimateAsText()` adds every estimate line (code, group, item, multiplier, total, spent before this receipt, remaining). It does not pass the rule engine's findings or the document-classifier's guesses, so the LLM judges on its own. `new-receipt.js`'s `estimateWithSpent()` builds this; spent-per-line comes from `budgetLineId` on earlier receipts, which is the rule engine's category match, not the LLM's choice.
  - **An estimate is required before uploading.** This matches the owner's real process (register project → attach estimate → check receipts). `new-receipt.html` shows `#estimateNotice` with a link to `budget.html?projectId=` when the chosen project has no `budgetLines`, and the upload button refuses. The batch runner likewise refuses cases without `estimate` in `meta.json`.
  - **Batch:** stops up front if real files need OCR and the server is unreachable, rather than judging every case without OCR text. Adds an `ocrErrors` column. Reports pass/fail metrics (`computeBinaryMetrics`) as the main result, since the LLM answers only pass/fail. Accepts `--verdict-mode` before or after the folder and rejects unknown modes.
  - An unreadable amount is stored as `null` instead of `NaN` (the page showed "฿NaN").
  - The owner redacts sensitive data in documents by hand during the prototype phase, so the app does no automatic PII masking yet. All attached files' OCR text goes to the LLM and into Firestore.
- **Stage C — whole-project scanned files (done 2026-11-24).** The owner's decisions: the LLM groups documents into expense items; the LLM splits and classifies pages, with keywords as the fallback; non-payment documents use the existing `documentTypes.requiredFields` (no per-type schema); stage results go in a new `importBatches` collection.
  - **`app/js/document-pipeline.js`** (UMD, `PROMPT_VERSION` 1.0.0) runs the stages. Every AI call is injected through `deps`, never throws, and falls back while recording `method` plus the reason in `error`.
    - `splitAndClassify`: one LLM call returns page ranges and types. `validateSplit` requires a contiguous cover of pages 1..N. Fallback is `splitByKeywords`: a page with a document heading starts a new document.
    - `extractDocumentFields`: payment documents (`PAYMENT_TYPE_IDS`: full/abbreviated tax invoice, วจ.1, วจ.2, วจ.6) get the existing receipt fields (amount/date/vendor/category). Others get a map keyed by their `requiredFields`. Fallback uses `OcrClient.extractFields`, which gives no category.
    - `groupIntoExpenses`: each item has exactly one payment document. A supporting document may sit in several items (one วจ.3 for a whole trip). Leftovers are `unassigned`, not dropped. Fallback (`payment-order`): each payment document starts an item and following documents attach to it.
    - `evaluateGroup`: matches the estimate line by category, then runs the same rule engine / `LlmVerdict` / `decideVerdict` as a single upload. The caller adds each item's amount to the line's `spentBefore` before the next item.
  - **OCR:** `research/ocr/server.py` now accepts PDFs (pypdfium2 at 200 dpi, one page at a time, up to 300 MB on localhost) and returns `pages[]`; `OcrClient.pagesOf()` turns either result into numbered pages. `new-receipt.js` sends whole PDFs, so every page is OCR'd, not just page 1. `batch-import.js` renders pages in the browser (`window.forEachPdfPageImage`) and OCRs them one by one, which shows progress and sidesteps any size cap.
  - **Classifier fix:** `document-classifier.js` now ignores Thai tone marks and spaces on both sides (`normalize`). Tested on a real OpenThai run, where "ที่" came back as "ที" and broke keyword matches.
  - **`app/batch-import.html` / `app/js/batch-import.js`:** linked as "นำเข้าไฟล์สแกนทั้งโครงการ" on each project card.
    - Requires consent, an estimate, the OCR server and a Drive connection. One `importBatches/importNNN` per file.
    - The original file is uploaded to Drive once, with resumable upload above 5 MB (added in `google-drive.js`). Each created receipt's `files` docs link to it with `importBatchId` + page range and no `driveFileId`. `receipts.js` skips `importBatchId` files when deleting, so deleting one receipt can't delete the shared scan.
    - Receipts carry `importBatchId`, `sourcePages`, and `documentClassification` (with document ids and pages). `ocrRaw` is null on these receipts; the raw OCR lives in the batch's `pages` subcollection.
  - **`app/js/receipt-store.js`** (browser) holds the Firestore reads both upload pages share (reference data, active rule set, budget lines, estimate with spent, next receipt number). `new-receipt.js` now delegates to it.
  - **`firestore.rules`** gained `importBatches/{id}` with `pages`/`documents` (owner write, owner+admin read). Deployed (confirmed 2026-11-27).
  - **Batch:** `research/batch/run-bundle.js` + `bundle-lib.js` run the same pipeline per project folder. `expectedItems` are matched to generated items by (file, first page of the payment document). Output is JSON plus `-items.csv` / `-documents.csv` for per-stage error analysis. `bundles.example/` is synthetic.
  - **Verified:** a generated 3-page Thai scan ran through the real OCR server and pipeline and came out as 3 documents and 2 items with correct amounts. The browser pages were only syntax-checked, because they need a Firebase login. No real LLM run (no key here).
  - **Not built:** deleting an import batch (and its Drive file), re-running one stage on a stored batch, and admin-dashboard views of import batches.

## Delete project — 2026-11-24

- **What it is:** each card on `projects.html` has a trash-icon button (`.project-card__delete`, 44px, top-right corner, `aria-label` "ลบโครงการ …"). It deletes the project and everything under it, because Firestore does not delete subcollections with their parent.
- **Card layout (2026-11-25, owner's request):** the buttons are "อัปโหลดใบเสร็จ" (primary, first), then "ประมาณการและใบเสร็จ" (`budget.html`), then "นำเข้าไฟล์สแกนทั้งโครงการ". The separate "ใบเสร็จในโครงการนี้" button is gone.
- **`budget.html` is now "ประมาณการและใบเสร็จ".** The table's last column, "ใบเสร็จและคำแนะนำ" (`td.receipts-cell`, 320–460px wide, cells top-aligned), lists the receipts whose `budgetLineId` is that line. A line with none shows "ยังไม่มีใบเสร็จ". The page uses `.page-shell--wide` (max 1440px) so the table fits without sideways scrolling on a wide screen; on phones the column stacks under the line's numbers like the others. Each receipt shows:
  - status chip, amount, date, vendor
  - file links (from the receipt's `files`)
  - `aiExplanation` in a `<details>`, always collapsed (the owner found it too long). Collapsed, it shows a 2-line preview (CSS line-clamp) and "ดูรายละเอียด ▾"; opening hides the preview and shows the full text.
  
  Receipts with no `budgetLineId`, or one that no longer exists, are listed after the table as "ใบเสร็จที่ไม่อยู่ในประมาณการ". Grouping is redone on every render, so a re-import regroups them.
  
  The page header links to `new-receipt.html` and to `receipts.html?projectId=`. That page still exists, and deleting a single receipt is still done there. Verified on the owner's live project: 3 receipts under 2 lines, and advice is open on the two that need fixing.
- **What it deletes:**
  - receipts, with their `agentLogs` and `files`
  - `budgetLines`
  - `importBatches`, with their `pages` and `documents`
  - the project doc itself
  - Firestore deletes go in write batches of at most 400.
- **Two-click flow:**
  1. The first click reads what's there and shows a confirm panel in the card listing the counts.
  2. The confirm click is a fresh user gesture, so the Drive OAuth popup is allowed there.
- **Drive files go first,** same rule as single-receipt delete. These are the receipts' own files plus each import batch's original scan (`importBatches.driveFileId`). If any Drive delete fails, nothing in Firestore is deleted.
- **Rules and IDs:**
  - No rule change was needed: owner `write` already covers delete on every path.
  - A collection whose rules aren't deployed (`permission-denied` on read) is treated as empty, since nothing could have been written there either.
  - Project IDs are max+1, so deleting the last project frees its ID for the next one. That's safe because nothing under it remains.
- **Page change:** `projects.html` now loads GIS and `google-drive.js`.
- **Verified:** in the browser, only up to the confirm panel and Cancel. A real delete was not run on live data.

## Averaging within a budget group (ถัวเฉลี่ยภายในหมวด) — 2026-11-25 (engine 1.6.0, rule set 2570.5, prompt 1.2.0)

- **The rule (from the owner, who administers these grants):** spending on a line already in the estimate may go over that line without explanation, as long as the whole group's spending stays within the group's total. Example: office supplies 100 + computer supplies 100 = group 200; actual 50 + 120 = 170 is fine.
- **Exceptions:**
  - The compensation group (ค่าตอบแทน/ค่าจ้าง) and the equipment group (ครุภัณฑ์) never average. `RuleEngine.groupAllowsAveraging(groupName)` checks the group name with `/ตอบแทน|ค่าจ้าง|ครุภัณฑ์/`.
  - Items with a percentage limit must not exceed their own estimate line (the owner's answer). They have `averaging: false` on their `ruleItems` in `data.js`:
    - all travel items (ruleitem011–015, 028). The owner said the estimate-preparation table caps travel at 25%; that figure is not recorded or checked anywhere in the repo.
    - ค่าจ้างเหมาบริการ (006)
    - plus 001, 002, 005 and 022, which sit in non-averaging groups anyway.
  - A receipt not in the estimate at all still needs approval.
- **Engine:** `RuleEngine.budgetFromEstimate(category, estimate)` builds the `budget` input, now with `group: { name, total, spentBefore }`. All callers use it: `new-receipt.js` (via `estimateWithSpent`; `spentOnLine` was removed), `document-pipeline.js` and `research/batch/lib.js`.
  - Over the line but averaged → `AVERAGED_WITHIN_GROUP` (status ผ่าน), with `averagedAmount`. The message says how much it went over and that it was averaged.
  - Otherwise → `OVER_ESTIMATE`. The message says why: the group can't average, the item is no-averaging, or the whole group is over.
- **LLM prompt 1.2.0:** `rulesAsText` marks no-averaging items. `estimateAsText` adds per-group totals and states the averaging rule.
- **Rule editor (`fund-sources.js`):** each rule row has a "ห้ามถัว" checkbox, saved immediately with `{ averaging: !checked }` and `merge`. The add-rule form has "ห้ามถัวเฉลี่ยในหมวด" and saves `averaging` on new rules. Only syntax-checked: the signed-in test account is not an admin.
- **Estimate page:**
  - Each group row shows set / spent / remaining and whether the group averages.
  - A group over its total gets "หมวดเกินประมาณการ".
  - An over-line row that averages shows "ถัวจ่ายในหมวด" instead of "เกินประมาณการ".
  - "ห้ามถัว" tags no-averaging items, but only inside averaging groups.
  - The page loads `rule-engine.js` for this. It reads `averaging` from `data.js`, not live Firestore.
- **Not done yet:**
  - Live Firestore gets `averaging: false` only after an admin presses "อัปเดตเฉพาะระเบียบ/กฎ" on `seed.html`. Until then the live engine averages travel too.
  - Receipts already saved keep the status they were given.

## Prompt 1.3.0: precomputed budget numbers + budget_check — 2026-11-25

- **Why:** with prompt 1.2.0 the LLM still called averaged spending "over the estimate", and once quoted another receipt's amount. The owner chose to keep the LLM as the judge, give it the arithmetic, and make it show its steps.
- **`RuleEngine.budgetFacts(estimate, ruleSet, amount)`:** for every estimate line, the numbers "if this receipt belongs to this line": line spent after, line total, group spent after, group total, and whether the group and the line may average. Facts only, no verdict.
- **Prompt:**
  - `estimateAsText(estimate, ruleSet, amount)` appends those numbers to each line.
  - A 5-step "ขั้นตอนตรวจประมาณการ" tells the model to pick the line, use the given numbers without calculating, and classify the result as `within` / `averaged` / `over` / `not_in_estimate`. `averaged` is explicitly not a problem.
  - The reply JSON now starts with `budget_check` { line_id, line_total_after, line_budget, group_total_after, group_budget, averaging_allowed, result }.
- **Saving:** `evaluateWithLlm` parses it (`cleanBudgetCheck`: numbers are coerced, an unknown `result` becomes null). It is saved as `llmVerdict.budget_check` on upload, import and re-check, and the batch CSV has `llmVerdict.budget_check.result`.
- **First run on the owner's two receipts (gemini-2.5-flash-lite, via re-check):**
  - **receipt001:** the right line and correct copied numbers (line 9,957.94/5,000, group 9,957.94/47,700, averaging allowed), but it still answered `over`. Its issue text compared ฿5,210.28 with ฿5,000; that is really the per-purchase regulation cap for computer materials, mislabelled as the estimate.
  - **receipt002:** copied the wrong line number (4,747.66 instead of 9,957.94), answered `within`, and returned **pass**, ignoring the missing inspection photos and paid stamp that it flagged before. This is a false pass, and the receipt's live status is now ผ่าน. The earlier verdicts are in `verdictHistory`.
- **Conclusion so far:** giving the numbers fixed the arithmetic only partly. The small model still gets the averaging logic wrong, and the longer prompt may have pushed the evidence checks out. Not yet decided: change model, use the rule engine for the budget part (option 3), or shorten the prompt.

## Prompt 1.4.0: four-item checklist, Qwen3 as the judge — 2026-11-25

- **Model:** the owner switched the verdict model to `qwen/qwen3-235b-a22b-2507` (open weights, Apache 2.0, no thinking mode) via OpenRouter, in the gitignored `ai-config.local.js` (`AI_CONFIG.model`). Reading receipt images still uses `google/gemini-2.5-flash-lite` (`visionModel`), since this Qwen model has no vision. With prompt 1.3.0, Qwen got the averaging right on both receipts but passed both with no issues at all.
- **Prompt 1.4.0** (`checklistText()` in `llm-verdict.js`): the model fills four checks before the verdict:
  1. `budget_check` (unchanged);
  2. `cap_check` — the regulation's per-time cap, stated as separate from the estimate (`within`/`over`/`not_applicable`/`not_in_rules`);
  3. `documents_check` — required documents of the category's chain vs. what the OCR text shows (`required`/`found`/`missing`, `complete`/`missing`);
  4. `attestations_check` — the same for stamps.
  `pass` only if all four pass. `rulesAsText` now prints each rule item's evidence chain id, so the model can find the right chain.
- **Contradiction guard:** if the LLM answers `pass` while one of its own checks failed, `evaluateWithLlm` sets `verdict` to `fail`, keeps the original in `verdict_reported`, and lists the failed checks in `failed_checks`. It uses only the LLM's own item results, never the rule engine's. A non-empty `missing` with result `complete` counts as `missing`.
- **`LlmVerdict.record(llm)`** is now the single Firestore shape for `receipt.llmVerdict`, used by `new-receipt.js`, `batch-import.js` and `receipt-recheck.js`. The batch CSV gained the three new check results and `verdict_reported`.
- **Re-check on the owner's two receipts (Qwen3, 18–30 s each):** both `ต้องแก้ไข`, matching the rule engine. receipt001: averaged, over the ฿5,000 cap, no inspection photos, no paid stamp. receipt002: averaged, within cap, no photos, no paid stamp. The LLM itself answered `fail`, so the guard didn't fire.
- **Remaining LLM errors:** on receipt002 it missed the inspection stamp ("ได้รับพัสดุ…" is in the OCR text; the keyword classifier finds it). It also asked for the project head's signature, because the inspection-stamp attestation text said "…และหัวหน้าโครงการลงนามแล้ว" and OCR cannot read signatures. **Rule set 2570.6** (same day, owner's decision) drops that wording: the text is now the stamp only, with "ตรวจรับพัสดุ" / "ได้รับพัสดุ...เรียบร้อยแล้ว" as examples. Live Firestore gets it after an admin presses "อัปเดตเฉพาะระเบียบ/กฎ" (done 2026-11-25).
- **Re-check under 2570.6:** overall verdicts still correct, but item-level results got worse. receipt002 still misses the inspection stamp: OCR reads it as "ได้รับพัสดุตามใบส่งของเรียบร้อยมล้อ", and the model won't accept the misspelling. The model also pulled documents from other categories' chains: committee pre-approval for receipt001; the 3-person committee (>฿100,000 only) for a ฿4,747 receipt. Item results also differed between two runs of the same prompt at temperature 0, so record that as a limitation and run experiments more than once. This led to prompt 1.5.x (next section).

## Prompt 1.5.x: one evidence chain, quoted evidence, stamp-evidence guard — 2026-11-25

- **`research/prompt-log.md` is the research log for all prompt rounds** (A–K): ground truth for the two test receipts, per-round changes, scores, observations and limitations. Append to it whenever the prompt changes. It holds no personal data.
- **Prompt 1.5.5 (current)** — `rulesAsText(ruleSet, names, { category, amount })` prints all rule items but **only this category's evidence chain** (`chainForReceiptText`):
  - required, optional and conditional steps, with each amount condition precomputed as "applies" or "not needed for this receipt";
  - stamps with explicit keywords (`attestationKeywords`: the quoted words in the attestation text, cut at "...").
  
  Called without the third argument, it lists every chain as before. Other instructions:
  - the budget check is an explicit ก/ข/ค decision table;
  - `documents_check.found` and `attestations_check.found` are `[{ name, quote }]`, where quote is the OCR line used as evidence. OCR misspellings are allowed, but a stamp's quote must contain one of its keywords;
  - issue types use the checklist item names, which `ReceiptPipeline.ISSUE_LABELS` translates;
  - the advice must never suggest switching category to avoid a cap.
- **Stamp-evidence guard (`guardAttestationEvidence`, since 1.5.3).** It handles a found stamp whose quote lacks the stamp's keyword:
  - Matching uses the Thai consonant skeleton, ignoring vowels and tone marks, so OCR drop-outs still match.
  - A failing stamp moves to `missing`, is recorded in `llmVerdict.attestations_rejected`, and gets a `missing_stamp` issue.
  - It can only remove evidence the model cited. It never adds a stamp, and never uses the keyword classifier or rule engine.
  - It exists because three prompt wordings could not stop the model claiming a "จ่ายแล้ว" stamp from lines like "…E-TAX เรียบร้อยแอ้ว".
- **`ReceiptRecheck.recheck(ref, uid, { dryRun: true })`** returns the full result without writing, used to run repeated trials.
- **Results on the two receipts:** 1.5.4 was fully correct 10/10 and 1.5.5 6/6 (the model alone 9/10 and 5/6; the guard caught the rest). Both receipts are saved live under 1.5.5. This is the tuning set, so it is not a reportable accuracy.
- **Rule set 2570.7 — line ceilings, not per-receipt caps (owner, 2026-11-25).** The ฿5,000 for computer and office supplies and the ฿3,000 for utilities are ceilings for budgeting that line in the estimate, not per-receipt caps.
  - The owner's example: a ฿5,000 line, then a ฿5,000 ink receipt plus a ฿1,500 CD receipt. That is over the estimate and averaged within the materials group, so it passes.
  - `ruleitem018`, `019` and `021` are now `ตามข้อเสนอโครงการ` (`rateAmount: null`), with the old figure explained in `note`.
  - No unit-less cap remains in `data.js`; every remaining cap has a unit.
  - Results under 2570.7 with prompt 1.5.5: fully correct 3/3 and 6/7. The one miss was receipt002's inspection stamp, a false negative the guard cannot fix. It is logged as a residual error, not tuned away.
  - The guard's user-facing issue now just says the stamp is missing. The wrongly cited quote stays only in `attestations_rejected`.
- **Ground truth corrected:** receipt001 has a damaged inspection stamp. OCR reads it as "ได้รับพัสดตามใจศ่๑๑ี" (80% confidence). The LLM finds it; the rule engine's keyword classifier misses it ("พัสด" has no ุ).

## Stamp keywords — 2026-11-25

- **`document-classifier.js` `ATTESTATION_KEYWORDS`:** each stamp now has a list of phrases, and any one counts. `inspection-stamp` accepts "ตรวจรับพัสดุ" and "ได้รับพัสดุ". The second comes from the owner's real stamp, "ได้รับพัสดุตามใบส่งของเรียบร้อยแล้ว", which OCR read correctly but the old single keyword missed. A general phrase like "ได้รับสินค้า" does not count.
- **Re-check result:** with this change, receipt002 now has `inspection-stamp`. It is still ต้องแก้ไข: no inspection photos, and no "จ่ายแล้ว" stamp in the OCR text.
- **Redaction:** the owner covered page 1's stamp while blanking a signature. Signatures are never checked (OCR cannot read handwriting), so they need no stand-in. Stamps must not be covered.

## Re-check saved receipts — 2026-11-25

- **Why:** the owner asked that receipts saved before the averaging rule be judged again under it.
- **`app/js/receipt-recheck.js` (`window.ReceiptRecheck.recheck(receiptRef, uid)`)** re-runs the check on a saved receipt with the current regulations, estimate and prompt. It uses the same modules as upload: `RuleEngine`, `LlmVerdict` and `ReceiptPipeline.decideVerdict`.
  - **No new reading:** no OCR, no AI field reading. It reuses `confirmed*`, `providedDocumentTypeIds`, `confirmedAttestations` and `summaryAmount`.
  - **OCR text for the LLM:** from `ocrRaw` (single upload) or `importBatches/{id}/pages` by `documentClassification` page ranges (scanned-project import).
  - **"Spent before":** counts every receipt in the project now, minus this receipt's own amount on its own line.
  - **History kept:** the old result (status, explanation, verdictMode, ruleCheck, llmVerdict, budgetLineId, checkedAt) is appended to `verdictHistory` with `arrayUnion` before the new one is written. `recheckedAt` is set.
  - **Stamps are detected again** from the stored OCR text with the current keywords, and saved to `confirmedAttestations`. Document types are not re-detected.
  - **AI check:** `AiClient.isConfigured()` is called with no argument. Passing `{}` overrides the legacy `OPENROUTER_API_KEY` and reads as "not configured".
- **Development only (owner, 2026-11-25):** re-checking is for tuning prompts. Real users must not re-check. `budget.js` shows the buttons only when `DEV_TOOLS` is true, i.e. the page is opened on localhost, 127.0.0.1 or [::1]; they are not shown on the live site.
- **`budget.html`:**
  - each receipt has a "ตรวจใหม่" button, and the header has "ตรวจใหม่ทุกใบ" (asks to confirm first);
  - the page reloads after re-checking;
  - it now also loads `receipt-store.js`, `ai-config.local.js`, `ai-client.js`, `llm-verdict.js` and `receipt-recheck.js`.
- **Run on the owner's project (receipt001/002, computer materials):**
  - The rule engine now gives `AVERAGED_WITHIN_GROUP` for both.
  - Both stay ต้องแก้ไข for real reasons: inspection photos missing, the "จ่ายแล้ว"/"ตรวจรับพัสดุ" stamps not found in the OCR text, and receipt001's ฿5,210.28 over the ฿5,000-per-purchase cap for computer materials.
  - The LLM (prompt 1.2.0) still said "ยอดเกินประมาณการ" despite the averaging rule. For receipt002 it also quoted receipt001's amount. Keep both as LLM error examples for the thesis.

## Project name on receipts, date-dependent inspection photos — 2026-11-27 (engine 1.7.0, rule set 2570.8, prompt 1.6.1)

- **Why:** the owner noticed receipt003 passed although the buyer on the receipt was a different project. Nothing checked the project name. The owner's rule: financial evidence that has a buyer field must be in the name "ชื่อโครงการ โดย ชื่อหัวหน้าโครงการ"; the project name may be abbreviated. Mismatch → ต้องแก้ไข. Both the rule engine and the LLM check it.
- **Rule engine (`checkProjectName`, finding group `project`, between summary and evidence):** `receipt.project = { name, ocrText }`.
  - Candidate lines in the OCR text: lines starting with "โครงการ…"/"(โครงการ…", lines with "ชื่อโครงการ", and "<name> โดย <person>" lines (not ชำระ/โอน/จ่าย/ลงชื่อ… โดย). Signature lines like "…หัวหน้าโครงการ" are not candidates.
  - `projectNameMatches()`: Thai consonant skeleton + Latin/digits, with the "โครงการ(วิจัย)" prefix removed; match when ≥60% of the document name's bigrams are in the project name (abbreviations are a subset) or ≥80% the other way.
  - Any mismatching candidate → `PROJECT_NAME_MISMATCH` (ต้องแก้ไข); all match → `PROJECT_NAME_MATCHES`; no candidate → no finding.
  - The project name comes from the project doc (`projectName`). Callers pass it: `new-receipt.js` (from the dropdown), `receipt-recheck.js`, `document-pipeline.js` (`ctx.projectName`, set by `batch-import.js`), and the batch runners (optional `projectName` in `meta.json`).
- **LLM prompt 1.6.x:** the prompt now states the project name and the receipt date. Checklist item 5 `project_check` { quote, result: match/mismatch/not_found }; mismatch fails the verdict (contradiction guard). **1.6.1 guard (`guardProjectEvidence`):** 1.6.0 answered "match" for receipt002/003 although its own quote named another project, so a "match" whose quote (text before " โดย") fails `RuleEngine.projectNameMatches` becomes mismatch; the original is kept in `llmVerdict.project_rejected`. Like the stamp guard, it only uses the model's own quote. Batch CSV has `llmVerdict.project_check.result`.
- **Inspection photos only from 22 Apr 2569 (owner, 2026-11-27):** `inspection-photos` moved from a required step to a `conditionalSteps` entry `{ field: "date", op: ">=", value: "2026-04-22" }` in `chain-purchase` and `chain-equipment` (still optional in `chain-service-hire`).
  - Conditions now support `field: "date"` (ISO string compare). `RuleEngine.conditionApplies(when, { amount, date })` and `describeCondition(when)` are shared by the engine, the LLM prompt, the eval baseline and the Level 2 agent. An unreadable date counts as "applies" (photos required) and the step note says so.
  - `requiredEvidence(category, facts, ruleSet)` takes `{ amount, date }` (a bare number still works). `addStep.order` keeps the step in its old position. `evaluate()` takes `receipt.date` (`confirmedDate`).
  - **Live Firestore keeps 2570.7 (photos always required) until an admin presses "อัปเดตเฉพาะระเบียบ/กฎ" on `seed.html`.**

## Edit project, contract period — 2026-11-27 (engine 1.8.0, prompt 1.7.0)

- **Why:** the owner asked for a way to rename a project, and said a receipt's date must fall within the project's contract period.
- **Project doc fields:** `contractStartDate`, `contractEndDate` (ISO `YYYY-MM-DD` strings), plus `updatedAt` after an edit. Required when creating a project on `projects.html` (end may not be before start). Projects created earlier have none until edited.
- **Edit button (pencil, `.project-card__edit`) on each project card** opens an inline panel to change the name and the contract period, saved with `update()`. No rule change was needed (owner write). Receipts already checked keep their result; new checks use the new name/period. Each card shows the period, or "ยังไม่ได้กรอก" in the fix colour.
- **Contract extensions (owner, same day):** a project can be extended. A "ขยายระยะเวลาโครงการ" button (shown once the period is filled in) adds `{ endDate, note, addedAt }` to the project's `contractExtensions` array; the new end must be after the current end, and "ลบการขยายครั้งล่าสุด" removes the last one. **The latest extension's end date is the contract end.** `RuleEngine.contractOf(projectDoc)` → `{ start, end, originalEnd, extensionCount }` is the one place this is computed; every caller (new-receipt, batch-import, recheck, batch runner with `contractExtensions` in `meta.json`) uses it. Messages and the LLM prompt mention the extension and the original end. The card lists each extension.
- **Rule engine 1.8.0 (`checkContractPeriod`, finding group `period`, first in `GROUP_ORDER`):** `receipt.contract = { start, end }`.
  - Date outside (inclusive bounds) → `OUTSIDE_CONTRACT_PERIOD`, status **ไม่เข้าเงื่อนไข** (can't be fixed by adding documents). It is reported even when the category check rejects early.
  - Inside → `WITHIN_CONTRACT_PERIOD`.
  - No period on the project, or no readable receipt date → `CONTRACT_PERIOD_NOT_CHECKED` (pass, unverified, message tells the user what to do).
  - `contract` not passed at all → no finding.
- **LLM prompt 1.7.0:** the prompt states the contract period; checklist item 6 `period_check` { receipt_date, result: within/outside/unknown }; outside fails the verdict, and `ReceiptPipeline.decideVerdict` turns a fail whose own `period_check` is outside into **ไม่เข้าเงื่อนไข** (owner confirmed 2026-11-27), so both modes give the same status; other LLM fails stay ต้องแก้ไข. `guardPeriodEvidence` turns a "within" into "outside" when the model's own `receipt_date` is outside the given period (original in `period_rejected`). Batch CSV has `llmVerdict.period_check.result`.
- **Callers:** `new-receipt.js` and `batch-import.js` (per-project map from the project docs), `receipt-recheck.js` (project doc), `document-pipeline.js` (`ctx.contract`), batch runners (`contractStart`/`contractEnd` in `meta.json`).

## Receipt amount = grand total incl. VAT — 2026-11-27

- **Bug found on the owner's computer-materials receipts:** tax invoices print both "รวมมูลค่าสินค้า / SUB TOTAL" (pre-VAT) and "รวมเงินทั้งสิ้น" (paid). receipt002 was stored as ฿4,747.66 (subtotal) instead of ฿5,080.00, and receipt001 was ฿5,210.28 until a revision re-read it as ฿5,575.00.
- **`OcrClient.extractFields` / `findAmount`:** grand-total keywords (รวมเงินทั้งสิ้น, รวมทั้งสิ้น, ยอดสุทธิ, grand/net total) come first, taking the largest; lines with มูลค่าสินค้า/ก่อนภาษี/sub total/VAT/ส่วนลด/ทอน are skipped. Previously it scanned bottom-up and took the first "รวม/total" line, which OpenThai places on the subtotal.
- **AI prompts** (`receipt-ai.js`, `document-pipeline.js` field extraction) now say the amount is the grand total including VAT, never the subtotal. The scanned-import amounts had come from the LLM, not the fallback.
- **Saved receipts are not changed by this fix.**

## Revised receipts (ส่งฉบับแก้ไข) — 2026-11-26

- **Why:** the owner asked that a researcher can upload a corrected version of a receipt that didn't pass. They wanted both kinds of correction: adding missing documents to the same receipt, and a new receipt replacing the old one.
- **Entry point:** a "ส่งฉบับแก้ไข" button on every receipt whose status isn't ผ่าน (`ReceiptPipeline.isRevisable`), on `receipts.html` and `budget.html`. It opens `new-receipt.html?projectId=…&revise=receiptNNN`. Available to real users, unlike the dev-only re-check.
- **Same receipt doc, same ID, in both modes,** so the estimate's spent total never counts it twice. The project dropdown is locked; at least one file is required.
  - **เพิ่มเอกสารที่ขาด (`append`):** only the new files are OCR'd. The old files' stored OCR text and document-type guesses (`ReceiptRecheck.storedOcr`, which now also returns `files` and `classification`, including for scanned-import receipts) are joined in front (`ReceiptPipeline.revisionInputs`). Amount/date/category/vendor are kept from the old receipt, not re-read.
  - **แทนที่ทั้งชุด (`replace`):** the normal upload flow on the new files only. Old `files` docs get `supersededAt` + `supersededByRevision` (after the new uploads succeed) and are hidden in receipts, budget and the admin file count; Drive files are kept, and deleting the receipt still deletes them.
- **Checking:** same rule engine / LLM / `decideVerdict` as upload. The estimate subtracts this receipt's old amount from its old line (`ReceiptStore.estimateExcluding`, now shared with re-check).
- **Saved:** the receipt is updated in place. The previous result goes into `verdictHistory` via `ReceiptPipeline.revisionSnapshot` (`kind: "revision"`, `revision`, `revisionMode`, old status/explanation/ruleCheck/llmVerdict/fields, and `ocrRaw` text only, no line confidences, to stay under Firestore's 1 MB doc limit). New fields: `revisionCount`, `revisedAt`; new `files` docs carry `revision`. `ocrRaw` now holds every file used in the check. No rule change needed (owner write covers update).
- **Verified:** tests (pure helpers) and in the browser on the owner's project: buttons appear on both ต้องแก้ไข receipts, the revise page shows the old result and the two modes, stored OCR loads for a scanned-import receipt, and the estimate exclusion is correct (9,957.94 → 5,210.28 on line011). A real submission (Drive upload + live write) was not run.

## Personal data masked before anything leaves the machine — 2026-11-29 (prompt 1.8.0, pipeline prompt 1.1.0)

- **Why:** the owner asked how to check unredacted documents without leaking ID-card data. Until now, the receipt image went to the vision model, all OCR text (ID-card pages included) went to the verdict LLM, and raw OCR text was stored in Firestore (`ocrRaw`, `importBatches/pages`).
- **`app/js/pii-mask.js` (UMD, `VERSION` 1.1.0)** masks OCR text right after the local OCR, before any AI call or Firestore write. All of it is regex heuristics, so heavily garbled OCR can still slip through.
  - **13-digit numbers** (ID card or tax ID, grouped or not, no checksum check) become `[เลขประจำตัว 13 หลัก]`.
  - **Phone numbers, emails and bank accounts** become a placeholder (`[เบอร์โทร]` and so on). A 10–12-digit number counts as an account only on a line containing "บัญชี".
  - **Birth dates** (after เกิดวันที่/Date of Birth) become `[ปิดไว้]`.
  - **Addresses** become `[ที่อยู่]`, from the first address part to the end of the line. Any company name before it is kept.
  - **Names** with a title (นาย/นาง/นางสาว/ผศ./ดร. ..., Mr./Mrs.) or after ข้าพเจ้า/ชื่อ-สกุล become `[บุคคล-A]`. The same spelling gets the same label within a session (one receipt, or one imported file), so the LLM can still match the payee to the ID-card holder.
- **Kept unmasked (1.1.0, owner's decision):** the university's tax ID `0994000209983` (`PiiMask.KEEP_NUMBERS`). It is public, and the buyer's tax ID on an invoice must be checked against it. Abbreviations such as จ./อ./ต. preceded by a Thai letter or dot (company names like "เจ.ไอ.บี.") and "ต.ค." (October) do not count as address words.
- **ID-card pages** are detected by card words plus an issue or expiry date, and are replaced by a summary: holder label, whether the number is present, expiry as ISO or ตลอดชีพ, and whether the "สำเนาถูกต้อง" certification is present. The summary contains the `id-card-copy` document name, so the classifier still finds it. If a card is copied onto a voucher or receipt page, that page is masked line by line and the summary is appended. Masking is idempotent: already-masked text and summaries pass through unchanged.
- **Never masked:** company names, project names (only the person after "โดย"), amounts, receipt dates and stamps. Checked on the owner's receipt001 and receipt003: same document classes, same stamps, same project-name result. Raw text there had 7 thirteen-digit numbers and 3 phone numbers; none were left after masking.
- **Callers:**
  - `new-receipt.js`: masks inside `ocrAllFiles`, with one session per upload. Append revisions continue the labels from `storedOcr`'s `maskSession`. Receipts store `piiMaskVersion`.
  - `batch-import.js`: one session per file. Pages stored in `importBatches/pages` are masked, and batches store `piiMaskVersion`.
  - `ReceiptRecheck.storedOcr`: masks stored text every time, so old receipts saved with raw text are masked before re-check and revision.
  - `research/batch/lib.js` and `bundle-lib.js`: mask both real OCR results and prepared `ocrText`/`pages`. `runMeta` records `piiMaskVersion`.
- **No images to AI by default:** `receipt-ai.js` reads fields from the masked OCR text with the main model (`vision: false`). An image is sent only with `window.PRIVACY_CONFIG = { sendImagesToAi: true }`. `new-receipt.js` therefore refuses an upload with files when local OCR is not running, and the live site cannot upload without the user's local OCR server.
- **Prompts:** `PiiMask.PROMPT_NOTE` tells the model what the placeholders mean and not to report masked data as missing. It is used in `llm-verdict.js` (prompt 1.8.0), `document-pipeline.js` split and extract (1.1.0) and `receipt-ai.js`.
- **Old data masked in place (2026-11-29, owner's request):** the owner's Firestore records were rewritten with `PiiMask.maskDeep` (pii-mask 1.1.0). It masks every string in plain objects and arrays, keeps Timestamps and other values, and edits JSON strings (raw LLM replies) only when something in them is masked.
  - **What was rewritten:** receipts' `ocrRaw`, `verdictHistory`, `llmVerdict` and `aiExplanation`, and the import batch's `pages`. Changed receipts got `piiMaskVersion` and `piiMaskedAt`.
  - **Not rewritten:** `status` and every other field (the script refused any change to `status`).
  - **Results:**
    - 0 other 13-digit numbers, phone numbers or titled names are left; the university tax ID is still present (14 occurrences).
    - A no-save re-check of receipt001–003 gave the same results.
  - The script was a one-off run in the browser; it is not in the repo. The raw text is gone for good.
- **Names can be left unmasked (pii-mask 1.5.0, owner 2026-12-07):** `createSession(existingText, { maskNames })`, or in the browser `window.PRIVACY_CONFIG.maskNames === false`, sets `session.keepNames`; `maskNames()` then returns the line unchanged and the ID-card summary shows the holder's real name. Everything else (13-digit numbers, phones, accounts, emails, addresses, birth dates) is still masked. Reason: "[บุคคล-A]" in the advice left the owner unable to tell which person's document to fix. The owner uploads **only fictional names** while testing and will get EC before real documents. Only the owner's gitignored `ai-config.local.js` sets `maskNames: false`; `ai-config.example.js` and the Node batch runners keep masking. Receipts and import batches store `piiNamesMasked` (false = names were sent to the AI and stored in Firestore).
- **Not done:**
  - Original files on Google Drive are still unmasked; option: black out OCR boxes before upload.
  - Names without a title or label, and English names on non-card pages without Mr./Mrs., are not caught.

## Several receipts in one file, duplicate warning, "view text sent to AI" — 2026-11-29 (engine 1.9.1, prompt 1.9.3)

- **What happened:** the owner uploaded one PDF holding two tax invoices (฿5,575 and ฿5,080) as a revision of both computer-materials receipts. receipt002's replacement read ฿5,575, so it became a duplicate of receipt001. receipt001's appended file also brought in the other invoice's stamps.
- **`OcrClient`:**
  - `grandTotals(lines)` returns the distinct grand totals (not subtotal, VAT or discount).
  - `receiptTotals(ocrResult)` returns `{ totals, pages }`.
  - `keepReceiptPages(ocrResult, amount)` drops pages holding another receipt's total. A page with several totals goes through `keepReceiptSegments`.
  - `keepReceiptSegments(lines, amount)` splits at receipt-heading lines. A segment with no total joins the next one; the split moves back to a "บริษัท/ร้าน/หจก" line up to 8 lines above the heading, without crossing the previous total.
- **`new-receipt.js` splits automatically (owner's request: "จำแนกรายการให้เลย"):** `planReceiptParts(ocrNew, files)` turns one upload into one or more parts. Each part runs the same `processPart()` (the old steps 2–7: read, classify, budget, rule engine, LLM, duplicate check, save, Drive upload), and `showCheckResults` shows every receipt saved.
  - **New upload, one file with 2+ grand totals:** one receipt per total. Each part keeps only that receipt's pages and segments (`keepReceiptPages`); other attached files go with every part, and the file is uploaded to Drive once per receipt. The summary-ledger amount is not applied when there are several parts.
  - **Revision:** the old receipt is matched automatically, first by the old amount being among the totals, then by exactly one receipt whose OCR date equals the old date.
  - **Otherwise** (no match, or several multi-receipt files): `#multiReceiptSection` asks the user, offering a total, "all together", or cancel.
  - Receipts store `multiReceiptChoice` [{ fileName, totals, chosen, method: split / revision-amount / revision-date / user }], and `aiModeNote` says what happened.
  - Checked against the real two-invoice text: a new upload splits into ฿5,575 + ฿5,080, the revision of 002 matches by amount, a changed amount matches by date, and no match asks the user. The split has not been run end-to-end, because that needs a Drive login.
  - **Duplicate warning:** before saving, if another receipt in the project has the same `confirmedAmount` and the same (or a missing) date, an in-page card (`#duplicateSection`, `askDuplicate()`) asks "บันทึกต่อ" or "ไม่บันทึกใบนี้". It used to be `confirm()`, which the owner's test aborted with a misleading error: a browser can suppress dialogs, so `confirm()` may return false without ever showing.
    - Skipping drops only that receipt; the other split receipts still go through. Step 3 lists what was saved and what was skipped as possible duplicates.
    - A user-cancelled multi-receipt choice is shown without the "เช็ค Firestore Rules..." suffix (`err.userCancelled`).
- **Engine 1.9.1:** `findUniversityTaxId` accepts 11–15-digit numbers within edit distance 2 (OCR dropped a digit: "099400209983").
- **Prompt 1.9.3:**
  - It says digits may be missing or extra.
  - `guardProjectEvidence` turns a "match" whose quote is not a project-name line (`projectNameCandidates` finds nothing, e.g. "ที่อยู่ : มหาวิทยาลัยแม่ฟ้าหลวง") into **not_found**, not mismatch. It adds no issue for that case.
- **`budget.html` "ดูข้อความที่ส่งให้ AI":** a `<details class="line-receipt__aitext">` on each receipt that has OCR text. It loads on open (capture `toggle` listener) through `ReceiptRecheck.storedOcr`, the same masked text re-check sends, and shows how many placeholders were masked. It is available to every user, not only on localhost.
- **Data repaired:** receipt001's and receipt002's stored text was cut to their own invoice. receipt002's amount went back to ฿5,080, with `amountCorrections` and `multiReceiptChoice` (`appliedTo: "stored text"`). Both were re-checked and saved: **ผ่าน**, with rule engine and LLM agreeing on every item.

## Pre-approval not checked (rule set 2570.9), several documents in one file — 2026-11-29

- **Committee pre-approval is no longer checked** (owner: "อันนี้ไม่ต้องตรวจ"). All 6 `committee-pre-approval` steps in `data.js` (honorarium, research assistant, both travel chains, service hire, equipment) are now `required: false`, with a note saying so. The rule set is **2570.9**.
  - **Live Firestore** gets this only when an **admin** account presses "อัปเดตเฉพาะระเบียบ/กฎ" on `seed.html`. The owner's usual Chrome account is not an admin (it got permission-denied).
  - The synthetic `bundles.example` voucher item now expects ผ่าน.
- **One file, several documents:** `DocumentClassifier.classifyDocuments(text, types)` returns every type that has a *heading line*, i.e. a keyword within 12 characters of the start of a line after leading punctuation. A keyword in mid-sentence, such as "...ไม่สามารถออกใบเสร็จรับเงินได้", does not count. If no line is a heading, it falls back to the old whole-text `classifyDocument`.
  - `ReceiptPipeline.classifyAttachedFiles` now returns `{ fileName, documentTypeId (first), documentTypeIds }`.
  - `buildEvidence` and `taxInvoiceText` use the union of `documentTypeIds`, falling back to `documentTypeId` for old records.
- **Re-check re-detects document types** for single-upload receipts (`ocrRaw`) from the stored text, and saves `providedDocumentTypeIds` and `documentClassification`; the previous value goes into `verdictHistory`. Scanned-import receipts keep the types from the split stage.
- **Receipt dates OCR cannot read** (e.g. handwritten), owner's decision: `new-receipt.html` step 2 shows `#manualDateSection` (date input, plus "ข้าม") **only** when the read date is not ISO `YYYY-MM-DD`, files were attached, and this is not an append revision. `askManualDate()` waits for the user.
  - Receipts store `dateSource`: `ai` / `ocr` / `manual` / `previous` / `demo` / null. `aiModeNote` says when the date was typed or skipped.
  - Skipping leaves the date empty, so the contract-period check is reported as not checked.
  - Scanned-project import has no such prompt.
  - Recorded as a thesis limitation in `research/prompt-log.md` §3, with Typhoon OCR as an untried alternative.

## Split satang, ID-card dates, per-person caps — 2026-11-29 (prompt 1.9.2, document-pipeline prompt 1.2.0, pii-mask 1.3.0)

- **Found on receipt004** (volunteer compensation, 2 vouchers of ฿100 each plus ID card copies in one PDF): the amount was read as ฿10,000 and the date as an ID-card date, so it came out "outside the contract".
- **Amounts:** OCR splits "100.00" into the lines "100" and "00". `OcrClient.extractFields` now joins them back (`joinSplitSatang`). The field-reading prompts (`receipt-ai.js`, `document-pipeline.js` extract) explain this, tell the model to cross-check against the amount in words, and to sum the vouchers of different payees (a duplicate copy counts once).
- **Dates:** the prompts say never to use the birth, issue or expiry date from an ID card, and to answer null if the receipt's own date can't be found.
- **pii-mask 1.3.0:**
  - The birth-date line is matched without the tone mark ("เกิดวันที").
  - A page with a 13-digit number plus a birth line counts as an ID card even when OCR missed the card heading.
  - Bare date lines within 4 lines of a birth line become `[วันที่บนสำเนาบัตร]`, on every path including re-masking stored text. The expiry date stays in the card summary.
  - Masking stored `lines` arrays must use `maskLines` (context), not `maskDeep` (each string alone).
- **LLM prompt 1.9.2:** a cap unit containing "คน" (e.g. "บาท ต่อ คน/ครั้ง") counts as a per-unit cap, so the result is not_applicable. `guardCapUnit` turns an "over" whose own unit is per person/meal/night/day/km/hour into not_applicable; the original is kept in `cap_rejected`.
- **receipt004 corrected by hand:** ฿200 and 2025-09-06, with old values in `amountCorrections`/`dateCorrections`. It was re-checked and saved. Both checkers now agree on within contract, within estimate, missing committee pre-approval and missing paid stamp.
- **Known limit still open:** one PDF holding several documents gets one document type. receipt004 is classified as `id-card-copy` only, so the rule engine also reports the voucher (วจ.1/วจ.6) as missing; the LLM reads every page and does not.

## Test mode for real documents — added 2026-11-29, removed 2026-12-07

- **Removed at the owner's request (2026-12-07):** the checkbox on `new-receipt.html`, `app/js/test-mode.js` and its test are gone. Project names on uploaded documents are now always checked as read; there is no substitution of the project/researcher name any more.
- **What it was:** on localhost only, it rewrote the buyer/project-name lines of the OCR text to the selected web project and a made-up head ("ผศ.ดร.วิจัย หวังวิเคราะห์") before masking, so the owner could test with real documents made out to their real project. Receipts it touched stored `testSubstitution`.
- **Old data:** none left. The owner's project003 was emptied on 2026-12-06, so no live receipt carries `testSubstitution`. The `research/prompt-log.md` rounds that used it (P onward, 2026-11-29) still mention it.

## Buyer tax ID on full tax invoices — 2026-11-29 (engine 1.9.0, prompt 1.9.1)

- **The rule:** on a full tax invoice (`tax-invoice-full`), the buyer must be the university, with tax ID `0994000209983`. There is no written rule in the manual. The source is the example full tax invoices in the revised forms manual, pp.36–37: customer "มหาวิทยาลัยแม่ฟ้าหลวง", Tax ID 0994000209983, annotated "ระบุชื่อโครงการ". The owner chose to follow the manual and to check full tax invoices only (abbreviated invoices and plain receipts have no buyer tax ID).
- **Rule engine (`checkBuyerTaxId`, finding group `buyer`, after `project`):** `receipt.buyer = { taxInvoiceText }`, the OCR text of documents classified `tax-invoice-full`. `ReceiptPipeline.taxInvoiceText(ocrByFile, classification)` builds it; `document-pipeline.js` uses the group's members. It is null when there is no full tax invoice, and then there is no finding.
  - The number is found (`RuleEngine.findUniversityTaxId`, which allows up to 2 misread digits in the same positions) → `BUYER_TAX_ID_MATCHES`.
  - The number is not found → `BUYER_TAX_ID_NOT_FOUND`, **ต้องแก้ไข**. The message asks for a new invoice in the university's name, or a clearer scan.
  - Callers: new-receipt, re-check, scanned import, batch runner.
- **LLM prompt 1.9.1:** 1.9.0 answered not_found on 2 of the owner's 3 invoices. It quoted the seller's tax ID, and the shop name, so 1.9.1 tells it to search every line for the exact number (often near รหัสลูกค้า/Customer/TAX ID; OCR may read "TAX TD") and to ignore the seller's number. Result: 3/3 match. Checklist item 7 `buyer_tax_check` { quote, result: match/not_found/not_applicable }. `not_found` fails the verdict.
  - **Guard:** `guardBuyerTaxEvidence` turns a "match" into not_found when the model's own quote lacks the number. The original is kept in `buyer_tax_rejected`.
  - **Records:** `record()` and the batch CSV (`llmVerdict.buyer_tax_check.result`) include it. `ISSUE_LABELS.buyer_tax_check` is "เลขผู้เสียภาษีผู้ซื้อไม่ใช่มหาวิทยาลัย".
- **Masking:** `PiiMask` keeps any 13-digit number within 2 digits of the university's, so OCR misreads still reach the checkers. Masked numbers become `[เลขประจำตัว 13 หลัก]`, so an invoice made out to someone else reads as not_found.
- **Fixtures:** synthetic full-tax-invoice texts in tests and in `research/batch/cases.example` / `bundles.example` now include the university's tax ID.

## Advice in Thai — 2026-11-25

- **Why:** the owner saw raw LLM codes in the advice ("amount_exceeded:", "missing_attachment:", "[chain-purchase]") and asked for Thai.
- **Saving:** `ReceiptPipeline.decideVerdict()` (llm mode) now writes the recommendation, then one line per issue as "• <Thai label>: <description>". `issueLabel()` maps known codes (`ISSUE_LABELS`), then guesses from keywords (missing/exceed/estimate/date/category…), and falls back to "ข้อสังเกต". The prompt does not fix a set of issue codes, so new ones may appear.
- **Display:** `ReceiptPipeline.humanizeAdvice(text, names)` rewrites snake_case codes before ":" and `[id]` references when advice is shown, so receipts saved earlier show Thai too.
  - `referenceNames(RECEIPT_DATA, estimateLines)` gives the names: ruleItems → category, evidenceChains → ชุดเอกสาร“…”, documentTypes → document name, estimate lines → รายการ “…” ในประมาณการ.
  - Unknown ids fall back to a generic phrase by prefix (line…, ruleitem…, chain-…).
  - It is used on budget, receipts, admin dashboard, new-receipt step 3 and batch import. `receipts.html` and `admin-dashboard.html` now load `data.js` and `receipt-pipeline.js` for this.
  - Names come from `data.js`, not live Firestore, so a rule renamed only in Firestore shows the `data.js` name.
- **Stored data is unchanged:** `aiExplanation` and `llmVerdict` keep the original text for research. `.rule-callout__explain` and the admin explain row keep line breaks (`white-space: pre-line`).

## Synthetic test cases, and an OCR-tolerant document classifier — 2026-12-06

- **Why:** real documents cannot be used until research ethics approval, so the pipeline had nothing to run against. `research/batch/make-synthetic-cases.js` generates `research/batch/cases.synthetic/` (58 cases, gitignored nothing — there is no real personal data in them). It reads rates and evidence chains from `app/js/data.js`, so no figures are duplicated. See `research/batch/README.md` for the case list and the standing warning that these numbers are verification, not accuracy.
  - **L1 (48 cases)** clean OCR text: one happy-path case per expense category (28), plus 20 edge conditions one at a time (at the estimate exactly, 1 baht over with and without averaging, outside the contract by 1 day each way, before/after the 22 Apr 2569 inspection-photo date, over ฿100,000, each stamp missing, wrong project name, wrong buyer tax ID, no matching `ruleItem`).
  - **L2 (10 cases)** the same documents with OCR text corrupted by the eight failure modes already recorded in `research/prompt-log.md` §3. Their `financeVerdict` is still "ผ่าน", because the documents are complete; a mismatch is the system's error.
- **The first run put every failure in one place.** 54/58, and all 4 misses were in `document-classifier.js`'s keyword matching, none in the rule engine.
- **`document-classifier.js` now matches in three tiers**, the more certain tier always winning, and within a tier the longer keyword:
  1. `normalize` substring, exactly as before (tone marks and spaces stripped);
  2. **consonant skeleton** (`consonantSkeleton`, the same idea as `llm-verdict.js`): Thai consonants, Latin letters and digits only. `normalize` strips only U+0E48–U+0E4C, so it never handled the vowels OCR drops just as often (ุ ู ิ ี ั), e.g. "ได้รับพัสดุ" read as "ได้รับพัสด". Digits are kept so form codes still tell วจ.1 from วจ.6;
  3. **bounded edit distance** on the skeleton, for keywords of 6+ consonants only (distance 1, or 2 from 10 consonants). **Form codes never enter this tier** — one wrong digit turns วจ.1 into วจ.4, a different document.
- **Short stamp keywords get a line-level rule instead.** "จ่ายแล้ว" has 4 consonants, too few to search for loosely inside a text without matching noise. But a stamp is a short line standing on its own, so `stampLineMatch` compares a whole line against the whole keyword and requires their lengths to be within 0.6–1.8×. That tolerates "จ่ายมล้อ" (the real "แล้ว" → "มล้อ" misread) without matching "ขอรับรองว่าได้จ่ายเงินจริง".
- **Result: 57/58, kappa 0.958.** L1 stayed 48/48, so the looser matching added no false positives. The one remaining miss (L2-08, a heading with ~35% of its characters garbled) is left as is on purpose: there is not enough left to tell it from another document type, and loosening further would trade "not found" for "guessed wrong".
- **Level 3 (`research/batch/cases.level3/`, handwritten paper)** closes the gap the synthetic text cases cannot reach: handwriting, crooked stamps, shadows, folds, camera compression. Only documents that are genuinely handwritten in practice are in it — the owner's rule, 2026-12-06. The materials case was dropped entirely because its main document is a shop-printed tax invoice; วจ.3 and วจ.4 are printed complete so nothing is written on them. Two cases remain: L3-02 (ค่าตอบแทนอาสาสมัคร ฿200, วจ.6 ×2 + ID stand-in) and L3-03 (ค่าเบี้ยเลี้ยง ฿1,050, ใบลา + วจ.2 handwritten; วจ.3/วจ.4 printed). Both expect ผ่าน — the first round measures whether the system can read real paper, not whether it can catch an error.
- **`research/ocr/forms/level3-forms.html` renders two PDFs** from one source: `-guide.pdf` (grey ✎ hints naming the exact value, dates included, for every blank) and `-blank.pdf` (`.hint{display:none}`, the one to print and write on). They must stay separate: a hint printed on the sheet that gets written on lands in the OCR text, so every value appears twice and the system passes by reading print rather than handwriting — and a printed "จ่ายแล้ว" would satisfy the stamp check with no stamp present. Re-render with Playwright at `emulateMedia({media:'print'})`, `page.pdf({format:'A4'})`; check each `.sheet` fits 680×1017 CSS px at the print content width before shipping (an earlier version overflowed, measured only at the default 1280px viewport).
- **All persona data is fictional**: two volunteers with full name/age/birth date/address and non-existent provinces, four name-only signatories. Both 13-digit numbers deliberately **fail** the Thai national-ID checksum, so neither can match a real person, while still exercising `pii-mask.js`'s 13-digit rule and its ID-card page detection (card words + 13 digits + a birth line). Birth dates are real calendar dates on purpose — an impossible date would not match `pii-mask.js`'s date pattern, so masking would silently fail while appearing to work.

## Claude API as an AI provider — 2026-12-06

- **Why:** the OpenRouter key is the instructor's, valid only for the course. The owner chose to move to the Claude API on their own key.
- **`provider: "anthropic"` in `app/js/ai-client.js`.** The Messages API is not OpenAI-compatible, so `provider: "custom"` could not be pointed at it; the adapter lives in the one place that already calls an LLM, and every caller (`llm-verdict.js`, `receipt-ai.js`, `document-pipeline.js`, `receipt-check-agent.js`, `research/eval/baseline.js`, both batch runners) is unchanged.
  - `POST https://api.anthropic.com/v1/messages`, headers `x-api-key`, `anthropic-version: 2026-10-21`, and `anthropic-dangerous-direct-browser-access: true` (without it the browser call fails CORS).
  - `toAnthropicBody()` moves `role: "system"` messages into the top-level `system` field and adds the required `max_tokens` (16000). `toAnthropicContent()` converts an OpenAI `image_url` data URL into `{ type: "image", source: { type: "base64", media_type, data } }`; a non-data URL throws rather than being sent.
  - `readAnthropicText()` joins the `text` blocks and throws on `stop_reason: "refusal"` instead of returning an empty string.
  - `output_config.effort` defaults to `"medium"` (Claude Opus 5.5's own default; the other providers have no equivalent). Server-side refusal fallback is on (`betas: ["server-side-fallback-2026-07-01"]`, `fallbacks: "default"`).
- **`temperature: 0` is silently dropped on this provider, and that is a research-relevant change.** Current Claude models removed `temperature`/`top_p`/`top_k` — sending one returns HTTP 400, so the adapter omits it rather than making every call site conditional. The owner's "temperature 0 always" requirement therefore has no equivalent here; `research/prompt-log.md` already records that temperature 0 did not make OpenRouter runs reproducible either, so repeated trials stay necessary. `new-receipt.js`'s user-facing note still says "temperature 0" and was not changed.
- **Config** (`app/js/ai-config.local.js`, gitignored): `{ provider: "anthropic", apiKey: "sk-ant-…", model: "claude-opus-5-5", effort: "medium" }`. `visionModel` can stay unset — Claude models read images themselves, so one model covers both. The Node scripts read the same shape from `research/eval/ai-config.local.json`.
- **Key exposure:** `firebase deploy --only hosting` uploads `ai-config.local.js` whatever its git status, so an Anthropic key put there is readable by any visitor to the live site — unlike the course OpenRouter key, this one is billed to the owner. Use it on localhost only, or deploy `proxy/worker.js` (still not deployed) and switch to `provider: "proxy"`. A warning to this effect is in `ai-config.example.js`.
- **Live since 2026-12-06** (local machine): the first build sent `betas` in the JSON body; it must be the `anthropic-beta` header (fixed). A `"วางคีย์ตรงนี้"` placeholder key counts as not configured. The owner's key is a team budget (~$500); they cannot see the balance, so measure cost with `count_tokens` (free) instead.
- **First Claude pilot (3 synthetic cases, prompt 1.9.4, pii-mask 1.4.0):** both wrong answers in round 1 were pipeline bugs, not the model — pii-mask gave one person two labels (card holder kept a role word as surname) and read the issue date as expiry when both sat on one line; the stamp guard rejected "จ่ายมล้อ" that the classifier accepts (guard now also accepts `DocumentClassifier.stampInText`). After the fixes 3/3. See `research/prompt-log.md` round S.
- **Prompt 1.10.0 (after the 58-case synthetic run, prompt-log rounds T–U):** `RuleEngine.budgetFacts` now also returns `rateAllowance`/`rateCalc` (rate × estimate quantity, same condition as `checkRateAllowance`), shown per estimate line in the prompt; `cap_check` compares per-unit caps against it and gains result `invalid_amount` (amount ≤ 0 or unreadable, counts as failed). `guardCapUnit` keeps an "over" when the system's own allowance for the model's chosen line is exceeded. Claude had passed a ฿5,000 hotel receipt against a ฿1,800 × 2-day allowance and a ฿0 receipt.
- **Prompt 1.11.0 (2026-12-07, prompt-log round W):** the owner couldn't tell which document the advice meant. `OcrClient.textWithPages()` puts "--- หน้า N ---" before each page of a multi-page file (real page numbers, kept after `keepReceiptPages`), used for the text sent to the LLM in `new-receipt.js` and `research/batch/lib.js`; the prompt requires every issue and the recommendation to name the file, page, and the form name/code as printed on the document (not the chain's "วจ.6 หรือ วจ.1"). Receipts saved earlier have no page markers in their stored text.
- **Earlier note:** before 2026-12-06 the adapter was verified only by `tests/ai-client.test.js` (pure request/response conversion). Structured outputs (`output_config.format`) would replace `llm-verdict.js`'s JSON-from-text parsing and its guards, but were left alone.

## LLM-based OCR: Typhoon OCR 1.5 through Ollama — 2026-12-08

- **Why:** the thesis advisor recommended an LLM-based OCR; the owner wanted one that is free and keeps documents on the machine. OpenThai 2.0 could not read handwritten dates, project names or "สำเนาถูกต้อง" (prompt-log round V).
- **`research/ocr/typhoon_engine.py`:** `TyphoonOCR.read(image)` posts the page to a local Ollama (`http://127.0.0.1:11434/api/chat`, model `scb10x/typhoon-ocr1.5-3b`, pulled 2026-12-08, 3.2 GB) with the verbatim v1.5 prompt from the official `typhoon-ocr` package (the model card says it works with that prompt only), image longest side 1800 px, temperature 0.1, top_p 0.6, repeat_penalty 1.1. It forces CPU (`num_gpu: 0`) because Ollama on the owner's AMD RX 550X (Vulkan) crashed mid-page; `TYPHOON_GPU=1` lifts that. `markdown_to_lines()` turns the Markdown/HTML output into plain lines: table rows as "a | b", `<figure>` replaced by "[รูปภาพ]" (a model's description of a picture must never pass for a stamp), page numbers dropped.
- **`research/ocr/server.py --engine typhoon`** serves the same `/ocr` API with Typhoon; the default is still OpenThai. Typhoon lines have **no `confidence` key** (the app then adds no "OCR ไม่มั่นใจ" note; a JSON `null` would read as low confidence in JS, so the key is left out) and `box: null`, so the scanned-estimate importer on `budget.html` still needs `--engine openthai`. Ollama errors come back as HTTP 502 with a Thai message.
- **`research/ocr/compare_ocr.py <file>`** runs both engines, saves full text to the gitignored `research/ocr/output/`, and prints only timings and keyword lines.
- **Which engine read each document is recorded:** `/health` reports the engine; `OcrClient.engineName()` keeps it after `isAvailable()`. Receipts store `ocrEngine` (null when nothing was OCR'd), import batches use it instead of the old hard-coded "OpenThai2.0-OCR-Text", and both batch runners write it to `runMeta.ocrModel` (or "(prepared … — no OCR run)" for text-only cases). Same commit fixed a ReferenceError from pii-mask 1.5.0: `batch-import.js` read `session.keepNames` outside the function that defines `session`.
- **First comparison (fictional 4-page handwritten file, prompt-log round X):** Typhoon read both handwritten dates, both project-name lines and both "สำเนาถูกต้อง", none or few of which OpenThai got, but missed one "(วจ.1" heading. Speed on this CPU: 125–172 s/page versus under a second for OpenThai; 100 real projects would take days, so a GPU or server is needed before real data. Not yet run through the app's actual check.

## OCR routed per page: OpenThai first, Typhoon for handwriting — 2026-12-09 (ocr-router 1.0.0)

- **Why:** Typhoon reads handwriting but takes ~2–3 min/page on CPU; OpenThai is under a second but misses handwriting. The owner decided (grill-me session, 2026-12-09) to classify each page and send only the pages that need it to Typhoon.
- **`research/ocr/server.py` default is now `--engine auto`:** both engines loaded, one lock each. `POST /ocr?engine=openthai|typhoon&pages=1,3` picks the engine and (PDF only) the pages. `/health` returns `mode`, `engines` and `typhoonReady` (re-checks Ollama). `--engine openthai|typhoon` forces that engine and ignores `?engine=`, so single-engine runs for the thesis comparison stay possible.
- **`app/js/ocr-router.js` (UMD, `window.OcrRouter`):** `read(file, { OcrClient, DocumentClassifier }, { documentTypesById, onProgress })`:
  1. OpenThai reads every page; `routePage()` classifies each page's text with `DocumentClassifier.classifyDocuments`.
  2. Typhoon re-reads a page when it is a hand-filled form (`HANDWRITTEN_TYPE_IDS`: วจ.1, 2, 5, 6, 7, 8, attendee sign-in sheet — a printed form filled in by hand counts as handwritten), when its type can't be told, or when it is a tax invoice/receipt (`FIELD_CHECK_TYPE_IDS`) with no readable amount or date. Travel forms, leave forms, ID cards etc. keep OpenThai's text (the owner didn't pick them).
  3. Typhoon's text replaces OpenThai's for those pages; the OpenThai-pass document types are kept as `documentTypeHints` (Typhoon once lost a "(วจ.1" heading). `ReceiptPipeline.classifyAttachedFiles` unions them in (`documentTypeHintsOf`, restricted to `keptPages` when a multi-receipt file was split); `DocumentPipeline.splitByKeywords` falls back to them.
  4. Result carries `routing: [{ page, engine, reason, documentTypeIds }]` and `engine` "auto: OpenThai… + Typhoon…".
  5. Typhoon needed but not ready (or a 502 from Ollama) → throws `code: "TYPHOON_UNAVAILABLE"`, and every caller **stops** (owner's choice: no partial results). A server in a forced mode, or an old server without `mode`, is read once as before.
- **Callers:** `new-receipt.js` (`ocrAllFiles`; receipts' `ocrRaw[]` entries store `documentTypeHints` and `ocrRouting`), `batch-import.js` (per page image; `importBatches/pages` store `ocrEngine`, `ocrRouteReason`, `documentTypeHints`; batches store `ocrRouterVersion`), `ReceiptRecheck.storedOcr` (passes stored hints through), `research/batch/lib.js` and `bundle-lib.js` (CSV column `ocrTyphoonPages`, `runMeta.ocrRouterVersion`, `ocrModel` says "auto (…)"). `budget-file-reader.js`'s scanned-estimate import always asks for `engine=openthai` (it needs boxes).
- **Open:** the thesis measurement (OpenThai only vs Typhoon only vs routed) waits on the advisor.

## Item summary as the receipt's display name — 2026-12-06 (document-pipeline prompt 1.3.0)

- **Why:** the owner asked to name receipts by what was bought instead of `receipt001`. Doc IDs stay sequential (everything references them); a display field was added instead.
- **`receipt.confirmedItemSummary`** (string or null): a short Thai summary of what the money paid for, e.g. "หมึกพิมพ์ HP 682 2 กล่อง, แผ่น CD-R 1 แพ็ค". The AI reads it alongside amount/date/vendor/category: `receipt-ai.js` (single upload) and `document-pipeline.js` payment-field extraction (scanned import, `itemSummary`). The prompt text is `ReceiptPipeline.ITEM_SUMMARY_PROMPT` (copied in `document-pipeline.js`, which doesn't load receipt-pipeline at prompt time); `cleanItemSummary()` strips masked `[...]` placeholders, trims, caps at 80 chars, and turns empty/"null" into null.
- **No AI → null.** The OCR-only fallback and demo data have no item summary. An append revision keeps the old one; `revisionSnapshot` stores it in `verdictHistory`.
- **Display only, never checked:** `ReceiptPipeline.receiptTitle(r, id)` returns the summary or the receipt ID. It is the card title on `receipts.html` and the first line of each receipt on `budget.html` (ID shown small beside it via `.receipt-card__id`), the left-pane subtitle, the step-3 result card, the revise summary, the batch-import result and a second line under the vendor in the admin table. New CSS: `.receipt-card__title`, `.receipt-card__id`, `.line-receipt__title`.
- **Verified:** tests; one live Claude call on a synthetic receipt returned the expected summary. The pages were not viewed with real data (the owner's project had just been emptied).

## Demo site, demo mode, and the QA bot — 2026-12-10

- **Why**: the owner presents this system at the ADT-RAISE Non-Degree Final Pitching (19 Dec 2026, Chiang Mai). Judges need a link they can sign up for and play with, kept apart from the research app, where leaked demo data does not matter. The research site's privacy gates (a local OCR server is required, Google Drive is required for attachments) make that impossible for a visitor, so a demo mode relaxes exactly those two.
- **`app/js/demo-config.js`** sets `window.DEMO_CONFIG`. It turns on when the hostname contains `demo` (e.g. `grant-receipt-demo.web.app`), or with `?demo=1` while developing (stored in localStorage; `?demo=0` clears it). One codebase serves both sites — there is no separate build.
  - `sendImagesToAi`: the receipt image goes straight to the vision model instead of requiring local OCR.
  - `skipGoogleDrive`: files are not uploaded to Drive, and the `files` doc stores `fileReference: null`, `driveFileId: null`. The connect button and its help text on `new-receipt.html` are replaced with a line saying the file is read but not stored.
  - `autoSeedSampleProject`: an account with zero projects gets the sample project on first visit to `projects.html`.
- **`app/js/demo-starter.js`** writes, under the signed-in user's own uid, `project001` (with a contract period), 11 `budgetLines` (a table-17.2 estimate totalling ฿96,500) and 4 receipts covering all four statuses. Checked against `data.js`: every `ruleCategory` is a real category with a matching `ruleItem`, and every line's installments sum to its total. The project carries `isDemoSample: true`, and `reset()` refuses to delete a first project that lacks it. **Every visitor gets their own copy** — no shared account, so one person deleting data affects only themselves. `projects.html` shows a demo banner with a two-click "รีเซ็ตข้อมูลตัวอย่าง" button (two clicks instead of `confirm()`, which a browser can suppress silently).
- **`firebase.json` hosting is now an array of two sites** (`grant-receipt-assistant`, `grant-receipt-demo`), both serving `app/`. Using `site` rather than `target` avoids a `firebase target:apply` step. **The demo site must exist before the next `firebase deploy --only hosting`, or both deploys fail**: `firebase hosting:sites:create grant-receipt-demo` (the id is global, so pick another and change it in `firebase.json` if taken). The new domain also has to be added under Authentication → Settings → Authorized domains, or sign-up on the demo site fails.
- **`app/js/qa-bot.js`** is a floating Q&A widget on every signed-in page (`index`, `projects`, `receipts`, `budget`, `new-receipt`, `batch-import`, `admin-dashboard`, `fund-sources`). It reads `documentTypes`, `evidenceChains` and each active fund source's active `ruleVersion`/`ruleItems` from Firestore, turns them into prompt text, and answers through `AiClient`. The prompt allows those rules only, requires "not in the system" instead of a guess, forbids printing reference ids such as `[ruleitem001]` to the user, and forbids advice that works around a rule (e.g. switching category to dodge a cap). No rate or form name is hardcoded in the file, so editing rules at `fund-sources.html` changes the answers. The widget does not render when `AiClient.isConfigured()` is false. Styles are the `.qa-*` block in `style.css`, built from existing tokens, so theme and accent follow.
- **Key exposure, closed 2026-12-11**: the proxy is deployed and `ai-config.local.js` no longer holds a key (next section). The only key-shaped string left under `app/` is the Firebase Web API key in `firebase-config.js`, which is public by design.

## The AI proxy speaks Claude as well — 2026-12-11

- **Why:** the demo site needs a working AI button, and `firebase deploy --only hosting` publishes `ai-config.local.js` with whatever key is in it. `proxy/worker.js` was written when the project used OpenRouter, so it only spoke OpenAI-compatible chat completions; the owner's key is now an Anthropic one, whose Messages API has a different body, different auth header and a different response shape.
- **The worker does not translate.** `app/js/ai-client.js` already converts OpenAI-shaped messages into an Anthropic body (`toAnthropicBody`, covered by `tests/ai-client.test.js`), so the browser keeps doing that and the worker only swaps in the secret key and the right headers. Putting a second copy of that conversion in the worker would have been two implementations of one rule.
- **`proxy/worker.js`:**
  - new var `UPSTREAM_WIRE`: `anthropic` or `openai` (default, so an OpenRouter setup keeps working unchanged).
  - accepts `/v1/messages` as well as `/v1/chat/completions`; any other path is still 404.
  - forwards an allowlist of fields only (`ANTHROPIC_FIELDS` / `OPENAI_FIELDS`), never the whole body the browser sent. `temperature` is dropped on the Anthropic path, as current Claude models answer 400 to it.
  - on the Anthropic path it sends `x-api-key` + `anthropic-version`, and `anthropic-beta` only when the body carries `fallbacks`. `ANTHROPIC_VERSION` must stay in step with `ai-client.js`.
  - new var `MAX_OUTPUT_TOKENS` clamps `max_tokens` (or sets it, on the OpenAI path), so a visitor cannot order a very long answer on the owner's credit.
  - **wrong-shape guard:** wire `anthropic` with a body that has no `max_tokens` is an OpenAI-shaped request, i.e. `wire: "anthropic"` is missing from the config. The worker answers 400 saying exactly that, instead of letting Anthropic return an opaque error.
- **`app/js/ai-client.js`:** `provider: "proxy"` plus `wire: "anthropic"` now takes the Anthropic branch but sends the Firebase ID token as `Authorization` instead of `x-api-key`, and leaves the `anthropic-*` headers to the worker. The ID-token lookup moved into `proxyIdToken(cfg, opts)`, shared by both branches; `opts.idToken` overrides it (used by the tests). Direct `provider: "anthropic"` is unchanged.
- **`proxy/wrangler.toml`** now points at `https://api.anthropic.com/v1/messages` with `UPSTREAM_WIRE = "anthropic"`, allows the three Claude models, caps output at 16000 tokens, and lists the demo site's two domains in `ALLOWED_ORIGINS`. **A new site must be added there or its calls fail CORS.**
- **Deployed 2026-12-11** at `https://grant-receipt-ai-proxy.gra-mfu.workers.dev` (the owner's own Cloudflare account; `gra-mfu` is the account-wide workers.dev subdomain, shared by any future worker). `app/js/ai-config.local.js` is now `{ provider: "proxy", wire: "anthropic", endpoint: ".../v1/messages", model: "claude-opus-5-5", effort: "medium" }` and holds **no key**. The key lives in the Cloudflare secret `UPSTREAM_API_KEY` and in the gitignored `research/eval/ai-config.local.json`, which sits outside `app/` and so is never deployed — that second copy is what the Node batch/eval runners still use, direct to Anthropic.
- **Verified live** (2026-12-11, no AI call and no cost): allowed origin preflight 204, other origin 403, no/garbage token 401, unknown path 404, `localhost:4173` reaches the auth check. A brand-new workers.dev subdomain fails the TLS handshake for a few minutes until its certificate is issued (`curl` reports `SEC_E_ILLEGAL_MESSAGE`, Node reports `fetch failed`) — wait and retry rather than redeploying. **Still unverified:** no signed-in request has gone through the worker to the real Claude API, since that needs a browser login. Worth watching on the first real run: whether a long Opus answer outlives Cloudflare's connection timeout — `proxy/README.md` says to drop to Sonnet or a lower `effort` if so.


## Demo site: images at verdict, cheaper model, usage cap — 2026-12-11

- **Why:** on the demo site there is no local OCR, so `ocrTextCombined` is `"(OCR อ่านไม่ได้/ไม่ได้เปิด OCR)"` for every file and the four text-reading checks — documents, attestations, project name, buyer tax ID — came back "not found" on a complete receipt. The budget, period, cap and category checks were unaffected, since they run off the AI-read fields. Measured with `count_tokens` (free): an A4 page is 2,250 image tokens against ~10,000 for the verdict prompt, so attaching the image costs about 10% more per receipt.
- **`llm-verdict.js` (prompt 1.12.0):** `evaluateWithLlm(..., { images: [dataUrl] })` sends `[{type:"text"},{type:"image_url"}...]` instead of a bare string and sets `vision: true`; falsy entries are filtered. `buildPrompt` adds `IMAGES_NOTE` when `extra.imagesAttached`, which tells the model to read stamps, buyer name and tax ID off the image, to quote what it sees there when there is no OCR line to quote, and not to assume something is present. The guards (`guardAttestationEvidence` and friends) still check those quotes, so they keep working on image-sourced evidence.
- **`new-receipt.js`:** `verdictImagesFor(files)` runs only when `SEND_IMAGES_TO_AI`, caps at `MAX_VERDICT_IMAGES = 3`, and reuses `toImageFile` — so **a PDF contributes its first page only**, the same limit the field-reading step already had. Each image goes through `downscaleForAi` first (long edge 1568 px, JPEG 0.9, original returned on any failure): Anthropic resizes to that edge anyway, and three untouched 5 MB photos would have blown the worker's 8 MB body cap. The field-reading call still sends its image untouched — that path is live and was left alone. `receipt-ai.js` now exports `window.fileToDataUrl` rather than having a second copy.
- **Cheaper model on the demo only.** `DEMO_CONFIG.model = "claude-sonnet-5-5"`, applied in `AiClient.resolveConfig` **after** the caller's config, so it wins even where a page passes `{ config: window.AI_CONFIG }`. It reads `root.DEMO_CONFIG || globalThis.DEMO_CONFIG`: in Node there is no such global, so the batch and eval runners keep the model in `research/eval/ai-config.local.json`, and the `globalThis` branch is what makes it testable. `ai-config.local.js` is deliberately left on `claude-opus-5-5` — the owner's localhost research runs read the same file. Per receipt: about ฿3.1 on Opus, ฿1.7 on Sonnet (at $4/$20 and $2/$10 per MTok, ~33 THB/USD; output tokens estimated, input measured). The proxy's `ALLOWED_MODELS` already lists all three Claude models, so no redeploy was needed.
- **Usage cap:** `DEMO_CONFIG.maxChecks = 10` per account, counted at `users/{uid}.demoCheckCount` and incremented by `results.length` (a multi-receipt file counts as several). Read once at page load into `demoChecksUsed`, then kept in step locally. **Client-side only** — anyone editing the page's JS, or clearing the field, gets around it; it is there to stop honest over-use, not an attacker. No rules change was needed: the existing owner-update rule allows it because `isAdmin` is untouched. A hard cap would need per-uid state in the worker (Cloudflare KV), which is not built.
- **Verified:** 243 tests pass, including new ones for the image content shape, the images-only prompt note, and the demo model override. **Not verified:** nothing has been run through the browser on the demo site — no signed-in upload has exercised the image-at-verdict path end to end.


## UI/shared code conventions

- **Code identifiers are English, UI text is Thai.** All `.js`/`.html` variable names, function names, and DOM `id`/`name` attributes that JS hooks into (`getElementById`, etc.) must be English — e.g. `warningBox`, `signupButton`, `nextProjectId()`. Thai stays in: `.textContent`/`.innerHTML` string literals shown to the user, `<label>`/button visible text, `<option>` text, banner/warning messages, and comments (comments may stay Thai — existing convention). Mock/reference *data content* in `app/js/data.js` (fund source names, categories, Thai vendor names) is real domain data, not a code identifier — leave it Thai. This was a full repo-wide migration on 2026-09-10 (the codebase previously used Thai variable/function names and Thai DOM ids like `id="ข้อความเตือน"` throughout `app/js/*.js`); don't reintroduce Thai identifiers in new code.
- `app/js/nav.js` renders the top nav bar into every page's `<div id="nav"></div>`; the link list lives in that one file only — edit it there, not per-page. The `#navUser` badge it renders is overwritten by `app/js/auth-guard.js` once auth state resolves (see above) — don't hardcode role/user text there anymore.
- `app/css/style.css` holds the design tokens and every component class. **`docs/02-design/DESIGN.md` documents it** (rewritten 2026-11-15 from the shipped build, with a machine-readable sidecar at `.impeccable/design.json`). Keep the two in sync when the visual system changes. `PRODUCT.md` at the repo root records users, purpose and accessibility needs; the Impeccable design skill reads both.
- **Redesign — 2026-11-15**, replacing the 2026-09-10 "Classical" serif/gold look the project owner found unattractive. The direction was pinned by the owner's reference images of modern SaaS apps, mainly the "Goalest" productivity app. A first pass used an indigo side rail; the owner said it felt heavy (ทึบ) and asked for something airier (โปร่ง), so it now looks like this:
  - **Shell and colour:** a **white side rail**; an airy blue-grey ground; deep-navy ink; a sky-blue accent; white rounded cards with soft shadows and no hairline borders; and pill status chips.
  - **Committed colour field:** the single saturated area is `--color-pane`, a sky-blue gradient. It is used for the brand mark and for the receipts list pane.
  - **`receipts.html` is list/detail on wide screens.** The left `.receipt-pane` holds the list and the right `.receipt-detail` shows only the `.receipt-entry.is-selected`; `receipts.js` builds both. Below 960px the pane is hidden and every entry stacks.
  - **Pane contrast:** the gradient is deliberately deeper than the reference's bright cyan, so white text on it stays legible for older readers.
  - **Night mode + selectable accent (2026-11-15):** `app/js/theme.js` loads without `defer` in every page's `<head>`, so there's no flash. It stores mode (light / dark / auto, where auto follows the OS; **default is light** until the user picks, per the owner) and accent in `localStorage` per device. It writes `html[data-theme]` / `html[data-accent]`, and `style.css` keys off both.
    - **Accent tokens:** all are computed from `--accent-h` / `--accent-c` with fixed lightness, so every accent keeps the same contrast. The picker (`.theme-picker` in `nav.js`) offers sky (default), lavender, indigo, teal, plum and graphite.
    - **No green, yellow, orange or red accents, on purpose:** accent hues stay ≥35° from the receipt-status hues, so an accent never reads as a verdict. The owner first asked for orange, pink and green, then agreed to these replacements.
    - **New pages:** any new page must add `<script src="js/theme.js"></script>` right after the stylesheet link. It must also use tokens rather than literal colours, or it will break in dark mode; use `--color-on-accent` for text on solid accent fills and `--color-accent-deep` for accent text on a white surface.
  Key facts:
  - **Font is Anuphan** (Thai + Latin in one family, Google Fonts `@import` at the top of `style.css`). The old Cormorant/Lora faces had no Thai glyphs.
  - **Class and token names are a hard contract.** JS-generated markup and inline styles reference them, so change values, never names. Legacy token names (`--color-stone`, `--sp-*`, `--color-content-*`, `--color-border-*`, the `--color-accent-100…900` ramp, now indigo) are kept as aliases at the bottom of `:root`.
  - **Status never relies on colour alone.** Each status chip and `.rule-callout--*` panel draws its own glyph via CSS mask (`--icon-pass/fix/approval/reject/pending`: check / pencil / question / cross / clock).
  - **Signature move:** the step-3 verdict (`#checkResult .receipt-card__status .chip-status`) is an inked rubber stamp. It has a double rule, sits at -2deg with 19px text, and has one `stamp-in` animation that respects reduced motion.
  - **Shell markup lives in `app/js/nav.js`:** inline Lucide-style SVG icons, plus a full `label` and a `short` label per item. Below 960px the brand/account bar scrolls away and the nav becomes a fixed bottom tab bar using the short labels. Below 600px, action rows with `justify-content:flex-end` stack full width with the primary on top, and `budget.html`'s table becomes stacked cards using `data-label` attributes from `budget.js`.
  - **Accessibility floors** (older users are part of the audience): 16px body text, 14px minimum UI text, inputs at least 46px tall with 16px text, buttons at least 44px tall, and no skipped heading levels. Every page goes h1 → h2 (section/card titles) → h3 (item titles); JS-generated card titles in `projects.js` and `fund-sources.js` are h3.
  - **Admin dashboard** has four status tiles (including `#statApproval`). Each receipt's explanation is a full-width `tr.explain-row` under the receipt, not a column.
  - **Verification:** an independent Impeccable finish review ran two rounds over desktop (1440) and phone (390) screenshots taken with a temporary in-memory Firestore stub, since the real pages need a Firebase login. Its remaining items were fixed and re-measured afterwards. Full-page screenshots paint `position: fixed` elements (desktop rail, mobile tab bar) only in the first viewport; that's a capture artifact, not a layout bug.
- Firestore doc IDs are sequential (`receipt001`, `receipt002`, ...), not auto-IDs, **scoped per owner** — `app/js/new-receipt.js` scans existing IDs of the current user only (via `collectionGroup` + `.where("ownerUserId", ...)`) and increments, specifically so seeded/manually-created data stays human-readable in the Console.

## The `docs/` folder is a separate concern: an Obsidian SDLC vault

`docs/` follows a numbered-phase structure (`01-requirements/` → `02-design/` → `03-testing/` → `04-retrospectives/` → `05-log/`) cross-linked with Obsidian `[[wikilinks]]`, kept in sync by paired agents/skills in `.claude/agents/` and `.claude/skills/` (e.g. `sync-architecture`, `sync-api-db`, `sync-test-plan`, `audit-pipeline`). When asked to update architecture/API/DB/test-plan/prototype docs, prefer invoking the matching skill/agent over hand-editing those files directly, so cross-file consistency and the `docs/05-log/{date}-log.md` write-up stay consistent with how this vault has been maintained.

`docs/02-design/01-prototypes/20260816-01-v1/` is a static clickable-HTML mockup covering the *full* planned scope (7 journeys). It is not the running app — `app/` only implements the "Journey 1" slice (upload → review → verify → my receipts) that `SCOPE.md` scoped in for this week, deliberately restyled to match the prototype's design system rather than sharing its markup.

Ignore `.claude/worktrees/` — it holds stale git worktrees from earlier agent sessions, not part of the live app or docs tree. One entry there (`agent-and-agent-skill-41e4fa`) has an **uncommitted, not-yet-applied** edit to `.claude/agents/api-db-writer.md`: it adds a rule requiring that agent to stop and ask the user (with ≥3 options + tradeoffs) before making an irreversible data-modeling call it can't derive from existing docs. None of the committed `.claude/agents/*.md` files currently have this rule at all — this diff is the only place it exists. Don't delete that worktree without either applying the diff to the real file first or explicitly confirming with the user that it's no longer wanted.

## The front door: login and signup redesigned — 2026-12-11

- **Why:** on the demo site a judge clicks the link, `auth-guard.js` sends them to
  `login.html`, and that page was a centred 420px card on an empty ground. It said nothing
  about what the system is, gave no hint that they must sign up first, and was the only
  place in the build that centred its typography — every other page is left-aligned and
  asymmetric (`docs/02-design/DESIGN.md`).
- **`login.html` / `signup.html` are now a two-column split** (`.auth-split`, new CSS at the
  end of `style.css`, all new class names — no existing token or class changed). Left is the
  app’s one committed colour field, `--color-pane`, the same surface the receipts list uses:
  product statement, three things the system actually checks, and the four status chips.
  Right is the form on `--color-raised`, left-aligned, no card. Below 860px they stack and the
  pane becomes the header, which keeps the `h1` and the h1 → h2 order.
- **Form ids are unchanged** (`email`, `password`, `fullName`, `confirmPassword`, `warningBox`,
  `loginButton`, `signupButton`), so `login.js` / `signup.js` were not touched. The text link to
  the other page is now a full-width `btn-secondary`, because signing up is the action a
  first-time visitor needs.
- **Both pages now load `js/demo-config.js`** (plain, not deferred) plus a small inline script
  that un-hides `[data-demo-only]`. On the demo host that reveals a block stating: sign up with
  any email, data is per-account, a sample project is included, 10 checks per account, and do
  not upload real documents containing personal data. The research site renders none of it.
- **Checked** at 1440 and 375, light and dark, with the demo block on and off, and with a
  non-default accent; no console errors; 243 tests still pass. No signed-in page was changed.


## Home page rewritten, scanned import hidden on the demo — 2026-12-11

- **The three "ขั้นตอนการใช้งาน" cards on `index.html` described a flow deleted on 2026-11-24.**
  Step 1 still said "แนบไฟล์หลักฐาน แล้วกรอก/ยืนยันยอดเงิน วันที่ และหมวดค่าใช้จ่ายก่อนส่งตรวจ";
  the editable review screen has not existed since the LLM-judge pivot. The page also never
  mentioned the budget estimate, which is the first check finance actually makes. Rewritten
  from the shipped behaviour: upload → the system reads and checks → result with advice.
- **New section "ระบบตรวจอะไรให้บ้าง"** lists the seven checks the verdict prompt actually runs
  (contract period, estimate incl. averaging, regulation cap, required documents, stamps,
  project name on the document, buyer tax ID). Taken from `llm-verdict.js`'s checklist and
  `rule-engine.js`'s finding groups — if either gains or loses a check, update this list too.
- **"ผลตรวจมี 4 แบบ"** is now chip + meaning per row, from the status table in this file, instead
  of four bare chips. New CSS: `.home-lede`, `.step-grid`/`.step`/`.step__num`,
  `.check-list`, `.status-key` (documented in `docs/02-design/DESIGN.md`). No existing class or
  token was renamed or changed. Second CTA is now `projects.html`, not `receipts.html`.
- **`batch-import.html` is unreachable on the demo site.** It needs the local OCR server and a
  Google Drive connection, neither of which exists there, so its button is dropped from the
  project card when `DEMO_CONFIG.enabled` (`projects.js`), the page itself shows a
  `[data-demo-only]` banner pointing at `new-receipt.html`, and the OCR-unavailable message no
  longer names `research/ocr/server.py` to a visitor. `batch-import.html` now loads
  `demo-config.js` plus the same inline reveal script as the auth pages.
- **The demo banner on `projects.html`** now says what to try first (the "ประมาณการและใบเสร็จ"
  button) and states the 10-check cap alongside the no-real-documents warning.
- **Checked** at 1440 and 390, light and dark, with a non-default accent, using a temporary
  login-free copy of `index.html` (deleted afterwards) since the real page needs Firebase auth.
  243 tests pass. The `projects.html` demo banner and card were checked as static markup only.

## Demo-path fixes on the upload and list pages, Thai dates — 2026-12-11

- **A judge could save a receipt the system invented.** With no file attached, `new-receipt.js`
  falls back to `randomAiData()` and saves a fabricated receipt; the page even advertised it
  ("ถ้ายังไม่ได้แนบไฟล์หรือระบบอ่านไม่ได้ จะใช้**ข้อมูลจำลอง**แทน"). On the demo site a file is now
  required (`DEMO.enabled && files.length === 0` → warn), and the intro plus the file-field label
  (`#fileFieldLabel`, new id) are rewritten in the `DEMO.skipGoogleDrive` block so neither
  mentions mock data. **The research site is unchanged** — the mock path stays for the owner's
  own testing.
- **`verdictModeNote` stated two things that are no longer true** on either site: that the verdict
  came "จากผล OCR" (the demo site sends the image, there is no local OCR) and that it ran at
  "temperature 0" (`ai-client.js` drops `temperature` on the Anthropic provider, because current
  Claude models answer 400 to it — CLAUDE.md already flagged this note as stale). Replaced with
  what actually happens, on both sites.
- **The "AI suggestion" label used `chip-status--pass`** — a green verdict chip for something that
  is not a verdict, sitting next to the real verdict chip. It now uses a new `.chip-neutral`
  (accent-soft on accent-900). The English wording is kept: it is the course assignment's
  "AI suggestion label" requirement.
- **Receipt dates were printed as raw ISO** (`2026-02-14`) on the result card, the receipts list
  and pane, the revision summary and the estimate page, while project cards already showed Thai
  Buddhist-era dates. A reader saw a "2026" receipt beside a "2568–2569" contract and read it as
  outside the contract. All five now use `thaiDate()`, which calls `RuleEngine.thaiDate` when the
  page loads the engine and otherwise falls back to a local three-line copy (`new-receipt.js`,
  `budget.js` inside their IIFEs; `receipts.js` at file scope, since its renderers are top-level).
  Stored values are untouched — ISO everywhere in Firestore and in every check.
- **Developer jargon removed from user-facing text**: `receipts.html`'s tab title no longer says
  "(เชื่อม Firestore จริง)", its loading line no longer names Firestore, and the upload page's
  failure message drops the "เช็ค Firestore Rules / Google Drive" suffix on the demo site (kept on
  the research site, where it is the right advice). `seed.html` and `fund-sources.js` keep theirs —
  they are admin tools.
- **Checked** by rendering the result screen and the receipts list/detail as static copies at 1440
  (deleted afterwards), since both need a Firebase login. 243 tests pass. Deployed to the demo site
  only; **the research site still serves the previous build** until `firebase deploy --only
  hosting:grant-receipt-assistant` is run.

## No more fabricated receipts — 2026-12-11 (both sites)

- **Why it mattered more than it looked.** `randomAiData()` does not produce inert junk: it picks a
  **real** category from `RECEIPT_DATA.categories`, an amount of ฿100–4,800 and a date within the
  last 14 days. So the saved receipt matches a real `budgetLines` row, gets a `budgetLineId`, and
  counts in that line's `spentBefore`. Every genuine receipt uploaded afterwards on the same line
  is then judged against a wrong remaining figure — on the research site that corrupts the thesis
  data, not just the display.
- **Three paths reached it; all three are closed.**
  1. **No file attached.** Now blocked for both sites in the `step1Button` handler (it was
     demo-only since earlier today). There is nothing to check without a document.
  2. **The AI call threw.** It used to fabricate immediately. It now stops and saves nothing.
     (An OCR fallback was tried first and then **reversed the same day** at the owner's decision:
     OCR cannot name the expense category, so the saved receipt matched no estimate line and no
     `ruleItem`, came out as ไม่เข้าเงื่อนไข even when the receipt was fine, and was then
     indistinguishable from a genuine ไม่เข้าเงื่อนไข when analysing results for the thesis.
     `fieldsFromOcr()` stays — it is still the deliberate "no AI configured" OCR-only branch,
     which is a chosen mode rather than a failure.)
  3. **Neither AI nor OCR available.** Now stops instead of inventing.
- **Stopping is safe at that point**: `aiData` is computed before anything is written to Firestore
  or uploaded to Drive, so a thrown `readFailed()` leaves nothing partial. The error carries
  `plainMessage: true`, which the `step1Button` catch uses (alongside the existing
  `userCancelled`) to show the message as written instead of appending the
  "เช็ค Firestore Rules / Google Drive" suffix. A failed attempt does not increment
  `demoCheckCount`, since that runs only after a successful save.
- **`randomAiData()` and `SAMPLE_VENDORS` are kept but unreachable**, the same way
  `window.mockRuleEngine` is kept in `data.js`, with a comment saying never to call it from a
  path that saves a receipt. The file header was corrected too — it still described the old
  fallback.
- **Copy fixed in the base HTML, not in the demo block.** `#step1Intro` advertised the mock
  ("ถ้ายังไม่ได้แนบไฟล์หรือระบบอ่านไม่ได้ จะใช้**ข้อมูลจำลอง**แทน") and the file label said
  "ไม่บังคับสำหรับโหมดสาธิตนี้". Both now state the real rule for both sites, so the earlier
  demo-only rewrites of those two strings were removed — one source of truth.
- **`app/dev-mock-check.html` (new, never deployed)** lists this account's receipts whose stored
  `aiModeNote` (or `verdictHistory`) mentions ข้อมูลตัวอย่าง, with the amount, date, status and
  whether it is tied to a `budgetLineId`. Read-only; it deletes nothing. It is localhost-gated
  *and* listed in both `firebase.json` hosting `ignore` arrays, so `firebase deploy` leaves it out
  (verified: the deploy still uploads 49 files and the live URL returns 404). Needed because the
  Firebase CLI has no Firestore read/query command and there is no gcloud on this machine, so the
  only way to read the owner's own data is through their own signed-in browser session.
- **Checked:** the page loads clean on localhost and correctly asks for sign-in; it has **not** been
  run against the owner's data yet — that needs their login. 243 tests pass. Deployed to the demo
  site; **the research site still serves the previous build.**

## AI read fails → nothing is saved — 2026-12-11 (owner's decision, reversing the morning's fallback)

- **The question was where a failed AI read should land**, on the research site only (the demo has
  no local OCR at all, so a failed read there already had nothing to fall back to and simply
  stops). Keeping the receipt preserved the upload and the Drive file; dropping it keeps the
  research data clean. The owner chose **drop it**: a receipt saved without a category is marked
  ไม่เข้าเงื่อนไข by the engine, which is the same verdict a genuinely ineligible receipt gets, so
  the two cannot be told apart later when measuring the system's accuracy.
- **What the user sees:** "AI อ่านใบเสร็จไม่สำเร็จ (…) — ไม่ได้บันทึกใบเสร็จนี้ไว้ ไฟล์ที่เลือกไว้ยังอยู่
  กดตรวจอีกครั้งได้เลย". The file input is not cleared, so retrying is one click. Nothing was
  written to Firestore or uploaded to Drive at that point, and `demoCheckCount` is not touched.
- **Still saved without a category**, deliberately: the `else if (primaryOcrResult)` branch, which
  runs only when no AI is configured at all. That is a mode someone chooses, not a failure, and it
  is the one caller left for `fieldsFromOcr()`.
- 243 tests pass. Deployed to the demo site; the research site still serves the previous build.

## Estimate table made readable — 2026-12-11

- **Two columns were called almost the same thing.** The header read
  `รายการ | ตั้งไว้ | ใช้ไปแล้ว | คงเหลือ | ใช้ไป | ใบเสร็จและคำแนะนำ` — "ใช้ไปแล้ว" is the baht figure and
  "ใช้ไป" was the percentage bar. The bar column is now **สัดส่วนที่ใช้**, in the `<th>` and in its
  `data-label` (which is what the phone layout prints).
- **The money columns were left-aligned**, so ฿6,000.00 and ฿15,000.00 did not line up and could not
  be compared by eye. `ตั้งไว้`, `ใช้ไปแล้ว` and `คงเหลือ` are now right-aligned with
  `font-variant-numeric: tabular-nums` (selected by `data-label`, so the total row and the group
  rows follow automatically). The ≤600px layout turns those cells into flex rows, where
  `text-align` does nothing, so the phone view is unchanged.
- **The group header row was one `colspan="6"` cell** holding "ตั้งไว้ … · ใช้ไป … · คงเหลือ …" as a
  run-on string that lined up with nothing. It is now five cells — name (with the averaging rule
  under it), the three figures in their own columns, and the over-budget chip — so a group total
  sits directly above the lines it sums. `.group-row__sum` is gone; `.group-row__rule` is now a
  block under the name. Two phone rules were added so the group's figures render as compact
  labelled rows rather than inheriting the group heading's padding and size.
- **Not changed, and worth a decision:** "ใช้ไปแล้ว" counts **every** receipt carrying a
  `budgetLineId`, whatever its status — `budget.js`'s `spentByLine` and
  `ReceiptStore.estimateWithSpent` (which feeds the rule engine's `spentBefore`) agree on this, so
  the page and the verdict never disagree. But a receipt that came out ไม่เข้าเงื่อนไข can still
  carry a line id (for example when the category matched and only the contract-period check
  failed), and that money will never be disbursed, so it eats the line's remaining balance and can
  push a later genuine receipt over the estimate. Changing it means changing both places together.
- Checked at 1440 and 390 against a static copy of the table built from `demo-starter.js`'s own
  figures (deleted afterwards). 243 tests pass. **Deployed to the demo site only** — the research
  site deploy was refused by the permission check on this turn and is still on the previous build.

## A receipt that cannot be claimed no longer uses up its estimate line — 2026-12-11 (engine 1.10.0)

- **The owner's rule:** "ถ้าเบิกไม่ได้ไม่ต้องกินวงเงิน". A receipt whose status is **ไม่เข้าเงื่อนไข**
  will never be paid from this fund, so its amount must not reduce the line's remaining balance.
  Receipts that are **ต้องแก้ไข** or **ต้องชี้แจง/ขออนุมัติ** still count: once the documents are
  fixed or the approval is granted, that money does get claimed.
- **One shared function, because two places read it.** `RuleEngine.countsAgainstEstimate(status)`
  (`status !== STATUS.REJECT`) is used by `budget.js`'s `spentByLine` *and* by
  `ReceiptStore.estimateWithSpent`, which feeds `spentBefore` into the rule engine and into the
  LLM prompt. If these two ever disagree the page shows one number and the verdict uses another.
  An unknown or missing status counts — safer than making a line look emptier than it is.
- **`estimateExcluding` had to be guarded too:** it subtracts the receipt's own amount when
  re-checking or revising, but a REJECT receipt was never added, so subtracting would have pushed
  `spentBefore` below the truth. It now subtracts only when the receipt was counted.
- **`research/batch/bundle-lib.js`** applies the same check when it accumulates `spentBefore`
  across the items of one scanned project, so a batch run measures what the live app does.
- **The receipt is still listed** under its line on `budget.html`, with a new red note
  "ไม่นับในยอดใช้ไป (เบิกจากทุนนี้ไม่ได้)" (`.line-receipt__uncounted`). Without it the amount
  appears in the receipt but not in the column total, which reads as an arithmetic bug.
- **Receipts already saved keep their stored status**, so a line's total changes as soon as the
  page is reloaded — no migration needed, and nothing in Firestore was rewritten.
- New test in `tests/rule-engine.test.js`; 244 tests pass. Deployed to the demo site; the research
  site is still on the previous build.

## Upload page and Q&A widget: first look at them rendered — 2026-12-11

- Both had only ever been read as source. Rendered with login-free copies (deleted afterwards),
  two things showed up.
- **Connecting Google Drive is required before attaching files on the research site** — the upload
  is refused without it — but it was a `btn-sm` secondary button under the dropzone with grey
  help text, i.e. the weakest element on the page, sitting between a required field and an
  optional one. It is now a `.field-step` box (new class): title, help text, `btn-md` button.
  All four ids are unchanged (`driveStep` is new). Demo mode strips the box's class and removes
  the title, since there is no Drive step there.
- **The Q&A widget used emoji as icons** (💬 on the floating button, ✕ for close). Every other
  icon in the build is an inline Lucide-style SVG; emoji render per-platform and ignore
  `currentColor`, so they never followed the accent. Both are SVG now. The textarea placeholder
  was a full example question that wrapped to two lines inside a two-row box; it is now
  "พิมพ์คำถามที่นี่" (the example questions are already there as suggestion chips).
- **A rule that was nearly a bug:** the first draft of the CSS re-declared `.qa-fab { display:
  inline-flex }` at the end of the file, *after* `.qa-fab--open { display: none }`. Same
  specificity, later wins — the floating button would have stayed visible on top of the open
  panel. Removed before it shipped; the comment in `style.css` says why not to re-add it.
- Checked at 1440 and 390, light and dark, with a non-default accent, no console errors; the
  button correctly disappears while the panel is open. 244 tests pass. **Deployed to the demo site
  only** — the research site needs its own deploy, which the permission check has been refusing.

## The last four pages, looked at rather than read — 2026-12-11

- **`batch-import.html`** had the same two faults as the upload page, plus one of its own.
  - The drop target's second line read "ต้องเปิด OCR ในเครื่อง (research/ocr/server.py) ไว้ก่อน" —
    a source path in the largest, first-read element on the page. The drop target now names the
    file types it accepts (matching `new-receipt.html`), and the requirement moved below into a
    `.field-step` box that explains *why* local OCR is used (documents never leave the machine
    while being read), with the path as a `<code>` chip at the end for whoever has to start it.
  - Connecting Google Drive was again a `btn-sm` with grey help text, though the import is
    refused without it. Now a second `.field-step`, worded to match the upload page.
  - New `.help-text code` chip style. It uses `var(--font-mono)`, which this design deliberately
    aliases to the body font (see the token's own comment) — the chip reads as code through its
    background and padding, not a different face.
- **`admin-dashboard.html` and `fund-sources.html` could not really be reviewed.** Their shells
  (heading, intro, "กำลังตรวจสอบสิทธิ์…") render fine, but every table, card and form on them is
  built by JS from Firestore behind an `isAdmin` check, so a login-free copy shows none of it.
  Reviewing them needs an admin session.
- **`seed.html` was left exactly as it is.** It is an internal tool, not linked from the UI, and
  it is honest about that: Firestore collection paths, a reference to `db-spec.md`, a 🌱 in the
  heading. Dressing it up would cost time and make it look like a page for researchers.
- Checked at 1440 and 390, no console errors. 244 tests pass. Deployed to the demo site; the
  research site still needs its own deploy.

## Two card fixes on the receipts and projects pages — 2026-12-11

- **The status chip sat in the same flex row as the action buttons** on a receipt's detail card.
  A chip is a bordered capsule, so next to "ส่งฉบับแก้ไข" and "ลบ" it reads as a third button, and
  the row crowded as soon as the item summary got long. The two controls now live in
  `.receipt-card__actions`, a full-width row below the card body with a hairline above it.
  - `.receipt-card` needed `flex-wrap: wrap` at every width for that row to break; it previously
    had it only below 560px.
  - That alone pushed the status chip onto its own line, because `.receipt-card__body` was
    `flex: 1 1 auto` — basis auto means "as wide as my content", so the chip no longer fit.
    Changed to `flex: 1 1 0`, which lets the body shrink and keeps the chip beside it. The 560px
    rule still overrides the basis, so the phone layout is unchanged.
- **The project card's edit and delete icons were absolutely positioned** in the corner, which
  forced `.project-card h3 { padding-right: 104px }` — a number tied to exactly two 44px buttons.
  They are now a `.project-card__tools` group inside a `.project-card__head` flex row with the
  title, so a long project name uses the full width and a third control would not need new
  arithmetic. The absolute positioning and the padding hack are gone; the hover colours stay.
- Event delegation in both files uses `closest()`, so the extra wrappers changed nothing there.
- Checked at 1440 and 390 with a deliberately long project name and item summary. 244 tests pass.
  Deployed to the demo site.

## The waiting screen and its three dialogs, seen for the first time — 2026-12-11

- **"กำลังตรวจสอบ" was a white card with one line of text and nothing moving.** A verdict call runs
  20–30 seconds, and OCR on a multi-page file longer; a still screen reads as a frozen one, and
  this is the screen a demo video sits on. Both it and `batch-import.html`'s progress card now
  carry `.progress-indeterminate` (new), which respects `prefers-reduced-motion`.
- **Found a real CSS bug while looking at the radio options.** `.field label { display: block }`
  overrides `.row { display: flex }` by source order, so the `gap` was ignored and the radio sat
  flush against its text in the "ไฟล์นี้มีใบเสร็จมากกว่าหนึ่งใบ" dialog and in the revision-mode
  picker. Measured it rather than guessing: `getComputedStyle` returned `display: block` with
  `gap: 8px`, and the gap between the control and the label was 0px. `.field label.row` now
  restores flex; the measured gap is 8px.
- **Radios had no styling at all** — checkboxes have been 20px with `accent-color` for a long
  time, radios were whatever the browser drew. Added the matching rule, and removed the inline
  `style="width:auto"` from the three places that would have overridden it (the multi-receipt
  options in `new-receipt.js`, both revision-mode radios in `new-receipt.html`).
- **Date inputs are capped at 260px.** A date field stretched across a 520px form row is harder to
  read, not easier.
- Checked at 1440 and 390, no console errors. 244 tests pass. Deployed to the demo site.

## Revision card, result banners and empty states — 2026-12-11

- **The revision card's two mode options stacked wrongly.** Fixing `.field label.row` back to flex
  earlier today was only half of it: `.row` also carries `flex-wrap: wrap`, and each option's text
  is a long sentence, so the text wrapped to the line *below* its own radio. `.field label.row`
  is now `flex-wrap: nowrap` with `min-width: 0` on the child span, so a long option wraps inside
  its own column beside the control. This card is likely to be opened by anyone trying the demo —
  the sample ต้องแก้ไข receipt has a "ส่งฉบับแก้ไข" button.
- **The estimate page's empty state was bare `<p>` text** while the equivalent states on projects
  and receipts are `banner--info`. Made it a banner, so "nothing here yet" looks the same
  everywhere instead of looking like something failed to render.
- **Checked and left alone:** the multi-receipt split banner, the skipped-duplicate warning, both
  other empty states, and the error/success banners. They render correctly at 1440 and 390.
- 244 tests pass. Deployed to the demo site.
- **Still never seen rendered:** `budget.html`'s import preview table (appears only after choosing
  an estimate file), `batch-import.html`'s per-item result list, and anything on the two admin
  pages. The first two need a real file, the admin pages need an admin session.

## Demo sample data rewritten as screenshot content — 2026-12-11

- **Why it matters more than it looks:** the pitch slides and the demo video are screenshots of
  this app, and on the demo site every string on screen comes from `demo-starter.js`. The sample
  data is the copy on the slide.
- **The sample project was named after this system** ("การพัฒนาระบบตรวจสอบใบเสร็จด้วย AI
  สำหรับงานวิจัย"), so a screenshot looked like the demo was auditing its own pitch. It is now an
  ordinary, non-specific research project that names no real person or team.
- **Two of the four receipts were the same kind of expense** (computer materials and office
  materials), so the screenshots showed one category twice and never showed the rate × quantity
  arithmetic. receipt001 is now a hotel bill charged to the ค่าที่พัก line — ฿7,200 for 2 people ×
  2 nights against the ฿1,800/person/night rate, which puts that calculation on screen. The four
  receipts now cover four different expense types *and* the four statuses: lodging ผ่าน, office
  materials ต้องแก้ไข, van rental ต้องชี้แจง/ขออนุมัติ, researcher compensation ไม่เข้าเงื่อนไข.
- **Every verdict's first sentence now answers the same question** — can this go to finance yet,
  and if not, how many things are missing. That sentence is what shows in the collapsed advice
  preview on `budget.html`, so it is the line most likely to be photographed.
- **receipt004's vendor was "-"**, which rendered as a stray "· -" in the card's meta line.
  Compensation has no vendor, so it now reads "เบิกจ่ายภายในโครงการ".
- **Verified with a script, not by eye:** every receipt's category matches its budget line's
  `ruleCategory`, and every amount is inside its line's total. Also confirmed the ฿2,000
  per-vehicle-day figure quoted in receipt003's explanation is a real rule (`ruleitem010`) and not
  something the sample text invented.
- **Existing demo accounts keep the old data** until the visitor presses "รีเซ็ตข้อมูลตัวอย่าง" on
  `projects.html`; `demo-starter.js` only seeds an account that has no project yet.
- 244 tests pass. Deployed to the demo site.

## The signed-in home page shows the user's own figures — 2026-12-11

- **The owner's words: the login page looks good but the pages inside look empty.** The diagnosis
  is not decoration — `index.html` was a brochure. A signed-in home page that says nothing about
  *you* is the emptiness. The build's Swiss discipline already calls for numerals as composition
  elements; the home page is where the user's own numbers belong.
- **`app/js/home-summary.js` (new)** fills `#homeSummary` on `index.html`: four `.stat-tile`
  figures (projects, receipts checked, passed, still to handle), then a `.bar-row` breakdown of
  the four statuses with counts, then the total of the receipts checked. **No new CSS class** —
  `.stat-tile` and `.bar-row` already existed for the admin dashboard.
  - Reads the user's own `users/{uid}/projects` and the `receipts` collection group filtered by
    `ownerUserId`, which is the query `receipts.js` already has an index for.
  - An account with no projects gets the first-step banner instead of four zeroes.
  - A failed read hides the block and logs a warning: the home page does not depend on it, and an
    error banner there would scare a user for nothing.
- **Caught a markup bug by measuring, again.** The bars rendered as empty tracks: I had used
  `<span>` for `.bar-row__track`/`__fill`, and `width`/`height` do not apply to inline elements,
  so the fill measured 0px inside a 664px track. `admin-dashboard.js` uses `<div>` — matched it.
- **The Q&A widget's suggestion chips ate the panel.** Four long questions wrapped to three rows
  above the compose box, leaving very little for the conversation. Now three chips with short
  labels (`{ label, question }` — the full question is still what gets asked), and they hide
  themselves the moment the first question is sent, giving the whole panel back to the answer.
- Checked at 1440 with a stubbed Firestore (deleted afterwards), including the first-question
  transition. 244 tests pass. Deployed to the demo site.

## Coloured rail, section dividers, tinted key column — 2026-12-11

- **The owner asked for the nav rail to be coloured like the login page**, the content to stay
  clean but be divided more clearly, and a faint tint on a table's important column.
- **Rail:** `.proto-bar` now uses `--color-pane`, the gradient from the auth pages' left pane.
  Nothing new entered the palette — the one committed colour field is simply used in a second
  place. Everything that sat on the white rail had to flip: brand and labels to white, brand mark
  to a white circle with accent-deep glyph, the active item to a solid white pill (highest
  contrast available on a coloured ground), hover and the theme button to white-alpha overlays.
  Both the phone top bar and the bottom tab bar follow. **Note for later: a coloured rail was
  tried on 2026-11-15 and rejected as ทึบ; that one was a flat indigo fill. This one reuses the
  gradient the owner picked for the login page.**
- **Dividers:** a hairline above every `h2` that is a section's own first child. Headings inside
  cards are untouched, since the card already divides.
- **Tinted column:** `คงเหลือ` on the estimate table carries `--color-accent-soft`, header cell
  included. It survives `:hover` (otherwise the column flickers as the mouse crosses rows) and is
  removed below 600px, where the table is stacked cards and one tinted row would read as selected.
- Checked at 1440 and 390, light and dark, with a non-default accent, using a preview that loads
  the real `nav.js`. 244 tests pass. Deployed to the demo site.

## Rail depth, lighter column tint — 2026-12-11 (owner's second pass)

- **"ตรงข้างๆกำลังดีแต่อยากเพิ่มมิติ แต่ตรงตารางหนาไป".**
- **Depth** is three shadows, no new colour and no second gradient: the rail casts
  `14px 0 34px -22px` onto the page (downward on phones, where it is a top bar), and the white
  active pill gets `0 3px 10px -4px` so it looks like it rests on the rail instead of being cut
  out of it.
- **The column tint went from solid to translucent**, `color-mix(..., var(--color-accent) 8%,
  transparent)`. The first version used `--color-accent-soft` mixed with the card colour, and
  measuring it showed why that was wrong as well as heavy: on a group row (which has a grey
  `--color-surface` background) the solid tint came out *lighter* than the cells either side —
  oklch 98.3% against 97.8% — so that cell read as a gap, not a highlight. A translucent fill
  tints whatever is behind it, so the column now reads as one continuous band through the head,
  the group rows and the line rows alike.
- Checked at 1440 and 390, light and dark, no console errors. 244 tests pass. Deployed to the
  demo site.

## Pastel accent, wider gradient, coloured table heads — 2026-12-11

- **Default accent** moved from indigo `h238 c0.13` to a softer `h243 c0.088` — chroma down a
  third, which is what reads as pastel. **Lightness per step is unchanged**, because
  `--color-accent` sits at 53% L precisely so white text on a primary button clears 4.5:1; a
  genuinely pale accent would fail that. The pastel therefore shows in the light UI (buttons,
  chips, tints) while the rail and auth pane stay deep — they carry white text and have no choice.
- **`--color-pane` has a much wider lightness sweep** in both themes: 53%→36% (was 51%→43%),
  with a mid stop. **The hue sweep stayed narrow on purpose.** A first attempt at 40° looked like
  two different colours at the two ends of a wide element; 18° deepens without changing colour.
- **`.admin-table th` is now the shell's colour** with white text — a flat mid tone rather than
  the gradient, for the same reason.
- **The highlighted column no longer cuts rows.** It was a `background` on the cell, which
  replaced whatever the row had: on hover the row's highlight stopped dead at that column, and on
  a group row the tint came out lighter than its neighbours. It is now an inset box-shadow
  overlay, so the row's own background runs underneath it unbroken. On the coloured head the
  overlay is white instead of accent, so the column reads from the head down.
- Checked at 1440, light and dark. 244 tests pass. Deployed to the demo site.

## The admin pages, finally rendered — 2026-12-11

- The owner made their account an admin, so these two pages were in reach at last. I still cannot
  sign in, so `admin-dashboard.html` was rendered with an in-memory Firestore stub (four
  synthetic receipts across two projects and two researchers) driving the **real**
  `admin-dashboard.js`. The stub file was deleted afterwards.
- **Live rule set is now 2570.9**, confirmed by the owner: the "ห้ามถัว" box is ticked on
  ค่าที่พัก (โรงแรม) in the rule editor, which only happens if `seedRules()` wrote. Live
  Firestore had been three revisions behind since 2026-11-25, so until today the app was averaging
  travel, demanding inspection photos on every purchase whatever the date, still requiring
  committee pre-approval, and still capping computer/office supplies per receipt.
- **Fixed on the dashboard:** `#receiptTable` has ten columns and was being squeezed into its
  container, which left "วันที่อัปโหลด" broken across three lines in a 58px column. (`#receiptTable
  th` deliberately sets `white-space: normal` — that is not the bug.) It now has
  `min-width: 1120px` and scrolls inside the wrapper that already had `overflow-x: auto`.
- **Left alone on the dashboard:** the three summary tiles sit in a `grid-3` above four status
  tiles in a `grid-4`, so the two rows do not share column edges, and the four status tiles repeat
  the numbers in the "แยกตามสถานะ" bars directly below them. Both are taste calls on an admin-only
  page the owner is the sole user of, and removing the tiles would be removing content.
- **`fund-sources.js`'s `ri-*` classes are JavaScript hooks, not missing styles.** Eight of them
  have no CSS, which looked alarming; reading the code shows they exist only for
  `querySelector` when the form is read, and the controls are sized by inline `flex` and the
  global input rules. Nothing to fix. Noted here so the next person does not chase it either.
- 244 tests pass. Deployed to the demo site.

## Admin dashboard rebuilt — 2026-12-11

- The owner's verdict on it was "ไม่สวยเลย". The two faults were the ones already noted and left
  alone the day before, so they got fixed properly this time.
- **One row of four tiles instead of three then four.** The old top row was
  `grid-3` above a `grid-4`, so no column edge lined up. The third tile also crammed two numbers
  into one value as "2 / 2" ("นักวิจัย / โครงการที่มีใบเสร็จ"). Split into two tiles — researchers
  and projects — which fills a `grid-4` with real figures and makes both readable.
- **The four status tiles are gone.** They printed the same four counts as the status bars
  immediately below them. The bars stay (they carry proportion as well as count) and the section
  is now titled สถานะใบเสร็จทั้งระบบ. Nothing was lost but the repetition.
- **Category and fund source sit side by side** in a `grid-2` under one heading, instead of two
  full-width cards stacked. Shorter page, and the two small breakdowns read as a pair.
- Rendered with an in-memory Firestore stub (five synthetic receipts, two projects, two
  researchers) driving the real `admin-dashboard.js`; checked at 1440 and 390. Stub deleted.
  244 tests pass. Deployed to the demo site.

## Chat button cleared the phone tab bar; total row banded — 2026-12-11

- **The floating Q&A button sat on the bottom tab bar on a phone.** The bar is
  `8 + 58 + 8 = 74px` plus `env(safe-area-inset-bottom)`, and `.qa-fab` was pinned at
  `bottom: 76px` — two pixels of clearance on a browser with no home indicator, and **none at all**
  on any phone that has one, which is every current iPhone and most Android. The panel was worse:
  `bottom: 72px` put its lower edge *behind* the bar. Both now sit at
  `calc(86px + env(safe-area-inset-bottom))`, so the 12px gap holds whatever the inset is, and the
  panel's `max-height` subtracts the inset too. Measured in the browser: bar top 770, button
  bottom 758, panel bottom 758 — 12px each.
- **The estimate table's "รวม" row now reads as a summary band** (`--color-accent-soft`, hover
  included so it does not flash). The column highlight is an inset overlay, so it still layers on
  top of the band instead of punching through it, and the row gets the card's bottom corners.
- 244 tests pass. Deployed to the demo site; **the research-site deploy was refused by the
  permission check this time** (it allowed the same command an hour earlier — it is not
  consistent), so that site is one build behind again.

## Chat button moved off the primary-action corner; Enter submits — 2026-12-11

- **The owner found it on an iPad: the floating button still covered things, including the
  upload button.** Two separate faults.
  1. **Wrong breakpoint.** The bottom tab bar appears at `max-width: 959px`, but the `.qa-fab` /
     `.qa-panel` mobile rules were written in a `max-width: 600px` block. Between 601 and 959 —
     iPad portrait exactly — the button kept its desktop position and sat on the tab bar.
     Measured at 768px: the button overlapped the bar by 54px. The block is now 959px to match,
     and the overlap is a 12px gap.
  2. **The bottom-right corner belongs to the primary action.** Every page here puts its main
     button in a `.row` with `justify-content: flex-end`, so on a short page that button sits
     bottom-right — under a fixed bottom-right FAB. The button and panel now anchor
     bottom-**left**, at `calc(var(--rail-w) + 20px)` on wide screens so they clear the rail, and
     `12px` once the rail becomes a top bar.
- **Enter submits on the auth pages.** Neither page is a `<form>` (both are a div of fields plus a
  button), so the browser gave no implicit submit. A `keydown` handler on each field now clicks
  the button, guarded on `disabled` so it cannot fire twice while a request is in flight.
  Verified by pressing Enter on empty fields and getting the validation message — no credentials
  were typed.
- 244 tests pass. Deployed to the demo site; the research-site deploy was refused by the
  permission check again.
## Indigo by default, no demo cap, bold in chatbot answers — 2026-12-12

- **Default accent is now indigo (คราม)**, not sky. `theme.js`'s `getAccent()` falls back to `"indigo"`, matching the logo and the pitch video; sky is still in the picker. A device that already stored a choice keeps it.
- **The 10-checks-per-account demo cap is off** (owner: plenty of credit left). `DEMO_CONFIG.maxChecks` is `0`, which `new-receipt.js` already treats as unlimited; the counting code stays so a number can be put back. The "10 ใบต่อบัญชี" wording was removed from `login.html`, `signup.html` and the `projects.js` demo banner. The proxy's per-call `MAX_OUTPUT_TOKENS` is unchanged.
- **`qa-bot.js` `formatAnswer()`** turns the model's `**bold**` and `#` headings into `<strong>` after escaping, so raw asterisks no longer show. Only `<strong>` tags the function creates itself can appear.
- Deployed to the demo site only; the research site was not redeployed.
- **Rule set 2570.10:** the chatbot still told users the project head must sign the inspection stamp. Live Firestore was already 2570.9; the wording came from `tax-invoice-full`'s `validityChecks` in `data.js`, which the 2570.6 change (stamp only, no signature) had missed. Now "กรณีซื้อสินค้า/บริการต้องมีตราประทับตรวจรับพัสดุด้วย (ตรวจเฉพาะตรา ไม่ตรวจลายเซ็น)". No logic change. **Live Firestore gets it only after an admin presses "อัปเดตเฉพาะระเบียบ/กฎ" on `seed.html`** (the recording account `tester1` is not an admin).
