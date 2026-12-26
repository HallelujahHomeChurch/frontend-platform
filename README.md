# HHC Frontend Platform

Shared, versioned frontend packages for HHC web applications:

- `@hallelujahhomechurch/ui`
- `@hallelujahhomechurch/passport-scanner`
- `@hallelujahhomechurch/preferences`
- `@hallelujahhomechurch/account-client`
- `@hallelujahhomechurch/hhc-web-client`
- `@hallelujahhomechurch/donation-client`
- `@hallelujahhomechurch/donation-ui`
- `@hallelujahhomechurch/operations-client`

Packages are published to GitHub Packages from version tags.

### Persistent filters

Use `SearchInput` with a controlled `value`, `onChange`, `label` and translated
`clearLabel` for lists that stay visible. Pass `hideLabel` for a compact toolbar.
Clearing calls `onChange('')` once and returns focus to the input. Enter does
not submit the parent form. Keep filtering, paging and selection in the caller.
Use `ExpandableSearchField` for collapsible headers.

### Expandable header search

Set `--hhc-search-action-size` on `.hhc-expandable-search` at the site's
layout breakpoint. The default is 40px. The component positions the controls
and reserves text space. Consumers own the surrounding header and search behavior.
After packing, run `corepack pnpm test:consumers --search-browser` with Playwright
Chromium installed to check the packed field at 36px, 40px and 44px.

### Device passport scanning

Use `@hallelujahhomechurch/ui/passport` for the file picker, preview and
review controls. Each app owns consent, transport, field policy and the
operation deadline. The scanner normalizes JPEG/PNG files locally and loads
Tesseract only for recognition. Supply same-origin paths for the worker,
core and MRZ model. Never log photos, MRZ text or field values. A valid TD3
check digit does not validate spelling or punctuation. A partial result
contains only the number and expiry.

On the strongest band, look for local clipping or faded strokes next to
legible ink. For glare, cross-check local contrast against a moving mean
and limit this band to three passes, or four with a plausible read.
Only if one filter repeats a name and the other check is empty, try
the other filter at one more scale.
For shadows, keep the first contrast pass, then use a moving mean at up
to three scales before retrying with local contrast. Even lighting keeps the original
contrast passes. Keep the overall limit of 15 OCR jobs. Require
two consistent reads for the number and expiry and two matching names
before offering names. Reject conflicting numbers or expiry dates. These
passes never modify the file used for upload. An optional fourth argument to `scanPassport` receives
a possible lighting issue only if the first ranked band suggests one and
no checked reading survives. Use this to refine the existing failure
message. Never delay upload, request camera access or require a retake.

With Playwright browsers installed, run these synthetic checks from this repo.

```sh
corepack pnpm --filter @hallelujahhomechurch/passport-scanner bench
corepack pnpm --filter @hallelujahhomechurch/passport-scanner bench --full
corepack pnpm --filter @hallelujahhomechurch/passport-scanner bench --webkit
```

The quick set requires six exact reads and one rejection. The full set
also checks EXIF, glare, shadows, skew, single names and invalid documents.
Inspect omissions separately from wrong values. The script fails on a
wrong suggestion, a missed original two-name case, missing checked fields
for a single name, missing hints on fully obscured samples, a mismatched
hint or more than 15 attempts. The full suite requires 45/48 linear, 16/16 radial
and 12/16 white glare cases, including at least 12/16 at the strongest
original glare level. Use fewer than 237 OCR jobs for the original 64 glare
cases. Require 42/48 linear and 16/16 radial shadow cases (15/16 radial in
WebKit). These synthetic thresholds do not estimate real-world accuracy. Use `--full --webkit` for the same
suite in WebKit. All samples come from canvas.

### Package history

Version 1.1.90 adds admin.deadlines on the existing registration window
client. Check canSetDeadlines and preview all three exclusive instants before
applying with the same authority and control version. Preserve unchanged ISO
strings including fractional seconds and refresh the window after applying.
Member windows may include basicUntil and activityUntil. A personal passport
extension only affects the returned document. Deploy Operations first.
Household data uses the website's encrypted Account transport exclusively.

Version 1.1.88 sorts phone regions by locale without preselecting a region.
Version 1.1.87 added PhoneField, phoneDraft and resolvePhone to the UI
package. Keep one draft per person and purpose. Supply localized labels and the
same rules to the preview and submission. Resolve new or changed numbers before
submission and preserve untouched stored values, including unknown prefixes.
A leading + takes precedence over the region. A possible length does not prove
that a number is mobile or reachable. Pin the published version before use.

The 1.1.86 candidate adds native Radio, Checkbox and Textarea controls and
optional isDisabled on SearchableSelect. Native controls inherit fieldset locks.

The 1.1.85 candidate adds separate staff and member registration form
methods. An absent studioEnabled keeps existing registrations on the original
flow. A protected window may save drafts but cannot publish. Deploy Operations
and Gateway first and publish the package before updating consumer locks.

The 1.1.84 candidate adds annual guest policy query, preview and apply
to the staff client and optional policy and participant snapshots for members.
An absent policy preserves legacy intake. An empty list disables new guests.
Publish through the version-tag workflow before pinning consumers.

The 1.1.68 candidate supports isolated pending admission review. Use an empty
search and retain the entry and event versions, expected extra seats, and
controlled reason code through confirmation. A stale allocation requires a
fresh review. Do not include admission fields in cancellation commands.

Version 1.1.67 added separate Account family request and review
transports and Operations finance and assignment actions. Always bind
a member pass to the selected entry. Preserve session authentication,
CSRF, private caching and explicit user review for every write. A lost
response requires reconciliation before retry. Keep the same query
through reminder preview, recipient review and confirmation. Permissions,
pilot enrollment and intake remain server decisions.

Use the reviewed program revision for publication. Keep the current
event, program and surface revisions together for conditional form
review. A successful preview reserves no seats. Registration pages use
the anonymous client and expire at the earlier of the two deadlines.
Report downloads require a fresh, single-use review for the same scope.

The 1.1.66 candidate adds the registration client and a private, paged
event catalog. Use the signed-in user's existing session. A zero retention
ceiling disables creation, and intake remains disabled independently.
Never infer authority from the presence of a method. On a stale selection,
reload and review before issuing a new confirmation. Do not auto-submit.
The registration routes are optional during a service rollback.

The 1.1.64 tag stopped before publication at the renderer image scan.
The 1.1.65 candidate pins the fixed Debian login.defs and passwd packages
and carries forward the optional Drawer updates.

The 1.1.64 candidate adds an optional `fullScreenOnMobile` prop to the UI
Drawer. It fills viewports up to 640px wide, accounts for safe areas, and
provides a 44px close button. Existing callers retain the default dimensions.
Pin the published version before opting in. This release does not mount any
administration feature or change the bulletin renderer.

The 1.1.63 candidate adds Operations booking searches, rescheduling, the staff
queue, affected reservations, handoff confirmation and single-recipient notices.
The public snapshot identifies the producer OpenAPI Git blob in
`x-hhc-public-contract-source`. It excludes private routes and keeps
`ReservationSettings.bookingChurchId` and `churchOptions` optional for older
responses. Use the search helpers to serialize equipment as a single filter.

Keep the reservation version, idempotency key and body together when retrying a
write. For a notice, use the issue's version and the selected booking's own
`affectedVersion`. A queued notice does not confirm delivery. The API rechecks
permissions and eligibility. Verify the deployed API and Gateway, then pin an
actually published package before enabling these operations in consumers.

Coordinated release 1.1.38 adds one durable bulletin publication-update command,
a member-facing availability outcome, staged metadata corrections and explicit
deletion eligibility. The command requires current write and publish scopes;
replays use the original key, version and body. Refresh the issue after an
accepted response to observe current availability. Existing methods and optional
producer fields remain backward compatible. Publish through the normal reviewed
tag workflow before consumers pin this version.

Coordinated release 1.1.37 is prepared with source-bound Simplified publication
history, independent initial-notification submission status and exact saved-proof
Simplified publication recovery. Each edition's published revision remains the
availability authority. Notification acceptance records downstream command
acceptance; it does not establish email or push delivery. Recovery replays retain
their original historical receipt. Optional capabilities and projections preserve
compatibility with older producers.

The bulletin publication reliability additions from 1.1.36 retain explicit
PDF publication options, exact qualified-draft recovery receipts and optional
Admin production progress through the existing transport. Omitted publication
options preserve the legacy request; recovery never retries a mutation
automatically. A replay returns the original receipt, so refresh current state
before interpreting availability. Capability fields are server evidence, not
client authorization. The progress contract reserves layout/publication phases;
the current producer reports scan/recognition/reconciliation, while existing
channel states remain authoritative. Builds and local tarballs do not establish a
registry release: verify the normal version-tag workflow and registry integrity
before consumers pin the exact published version. Package publication does not
activate producer capabilities or deploy an Admin consumer.

## Isolated bulletin renderer

The bulletin worker uses the same compiled renderer, CSS, fixed assets and legal
fonts as the UI. Build a new, checksum-verified bundle after `pnpm build`:

```sh
node scripts/verify-bulletin-renderer-v13.mjs --base-ref origin/main
node scripts/package-bulletin-renderer.mjs artifacts/bulletin-renderer /path/to/verified/assets
docker build -f tools/bulletin-renderer/Dockerfile -t hhc-bulletin-renderer:verify artifacts/bulletin-renderer
```

For V13 native verification, set `HHC_BULLETIN_TEMPLATE_DIR` to the directory
of checksum-verified assets and run the shared and version-specific suites:

```sh
HHC_TEST_RENDERER_V13=1 node --test --test-concurrency=1 scripts/measure-bulletin-layout.test.mjs scripts/measure-bulletin-layout-v13.test.mjs
```

V13 draws a frame around the text of each marked topic heading and preserves
the Scripture font for emphasized scripture spans. Its verifier checks V1–V12 recursively.
Published manifests select their original renderer by version and digest.

The image runs as a non-root user. Its CLI accepts an input JSON file and the
bundled assets directory (`/opt/bulletin-renderer/assets`); `--compose` additionally
produces a saved layout. Input contains the exact `submissionJSON`, its SHA-256
`expectedContentHash`, and bounded `timeoutMs`. Output is JSON only; failures emit
one non-content-bearing error code. Run without network, with a read-only root,
bounded writable `/tmp`, memory/CPU limits and an external process deadline.

The release workflow verifies the tag belongs to `main`, tests/scans the image,
and publishes a tag containing both renderer hash and commit. Consumers must pin
the registry's immutable image digest, not a mutable tag. An artifact mismatch
must block use; an image build or local test does not freeze or publish V1.

V3 retains the immutable V1/V2 paper templates and fonts, and improves draft
composition and visible-glyph measurement. Previously published manifests retain
their original renderer. Re-extract an older failing draft to propose a V3
candidate through the existing comparison flow; do not rewrite published data.

V4 retains V3's measurement and the frozen paper templates. Dense body/lyrics
pages may use bottom whitespace down to a 24pt margin, without adding source
pages or reducing the 12pt composition floor. Line-by-line lyrics use a 1.2
minimum leading and cap source gaps at 6pt; prose retains 1.25 and 12pt gaps.
V1–V3 manifests remain supported.
Deploy V4-capable readers before producing V4 drafts.

## License

The source and published packages are publicly visible but remain all rights
reserved. See [LICENSE](LICENSE).

## Development

```sh
corepack pnpm install
corepack pnpm test
corepack pnpm lint
corepack pnpm build
corepack pnpm pack:packages
corepack pnpm test:consumers
```

V10 keeps V1–V9 rendering immutable and adds a dense-cover fallback only when the
V9 composition cannot fit. Long canonical title/subtitle use separate rows;
Word questions and the weekly verse use measured sizing down to 9pt, while
source text, anchors and PDF page correspondence remain intact. Missing glyphs,
untrusted assets and content that cannot fit at that floor still fail closed.
Deploy V10-capable web/admin consumers before enabling the producer. Native
verification uses `HHC_TEST_RENDERER_V10=1` and the V10 measurement suite.

CI builds the packages and isolated renderer image once, then verifies ten
renderer shards with at most ten concurrent runners. Each shard executes suites
serially; containers may use two CPUs with the existing 2 GiB memory limit. The host commands retain
default/V6–V11 coverage; the container commands retain default/V3–V11 coverage.
The same-run workspace/image artifacts expire after one day and must pass SHA-256
verification before use. The required `verify` check accepts only successful jobs
and complete, same-commit, same-run and same-attempt shard receipts. Package release uses the
same shard runner for its ten container validations, then publishes only after
its independent dependency/image scans, tag checks and aggregate gate succeed.
Only the publisher can write packages, and it restores the checksum-verified
packages and image built by preparation. Rerun all jobs after a failure: artifacts
are scoped to the run attempt, so rerunning only failed jobs fails closed.

Consumers install exact package versions from GitHub Packages. Local development
requires a GitHub token with `read:packages`; GitHub Actions uses its repository
`GITHUB_TOKEN`.

## Unified auth and Operations contract 1.0.10

Authenticated sessions carry top-level opaque `permissions: string[]`; an empty
list remains authenticated. Product-neutral AuthN exposes only exact-match plus
wildcard `hasPermission()`. Admin destinations and Operations scoped roles live
in AuthZ modules, with no broad CMS compatibility aliases.

The Operations contract uses stable Account-bound members, one active church,
multiple family/small-group/fellowship affiliations, scoped responsibilities,
and direct bulletin entitlements. Qualification and validity-window fields are
not part of the contract.
# Bulletin ebook presentation

`bulletinPaperPresentation(document)` applies back-panel spacing and centers the
retained content on every paper page, without a binding margin. It translates
text, headings and frames together; widths, vertical coordinates, fragments,
source pages, page numbers and background art remain unchanged. Website paper,
thumbnails and Admin desktop/iPad previews use this same presentation. Original
PDF comparison and mobile reflow retain their existing behavior.

`bulletinBackPanelPresentation(document)` returns paper-only frame geometry for
Website and Admin previews. It spaces announcement/prayer panels after either a
framed or unframed summary without changing text widths, anchors, or source pages.
An unframed summary receives its own solid border around that page's text and
label, excluding the vertical sidebar tagline. Repeated presentation is stable.
When vertical spacing cannot fit, it retains original vertical geometry while
still aligning horizontal frame padding. Stored manifests and frozen V1–V8
renderers remain unchanged; mobile reflow does not use this helper.

V8 reuses the immutable V7 fonts and renderer with measured normal-tracking
canonical titles, single-line boxed headings/speakers and adjacent cover
date/issue fields. It never substitutes source text or adds source pages to fit.
Use the V7 assets and CSS with the V8 digest; deploy V8-capable consumers before
enabling the producer. Verify with `node scripts/verify-bulletin-renderer-v8.mjs`;
native acceptance uses `HHC_TEST_RENDERER_V8=1`. V1–V7 remain immutable.

V9 resolves the three church values from the immutable `templateSnapshot` in
each document, not from current website settings. Traditional and Simplified
documents carry their own server-converted values; the browser does not convert
them. V9 reuses verified V7 fonts/assets/CSS and V8 page composition, while measuring
the snapshot text itself. Invalid snapshots fail closed; text that cannot fit
within the bounded single-line church-value slots reports the affected page and
slot instead of clipping or adding pages. Body text retains its 12pt floor.
Deploy V9-capable readers before enabling V9 extraction. Verify with
`node scripts/verify-bulletin-renderer-v9.mjs --base-ref origin/main`; native
regression uses `HHC_TEST_RENDERER_V9=1`. V1–V8 remain immutable.

Renderer V5 keeps V1–V4 immutable and uses a 24pt cover bottom margin so complete
weekly verses fit without truncation, smaller type, or an extra cover page.
Install 1.0.43 in both readers before enabling the V5 extractor producer.
Verify with `node scripts/verify-bulletin-renderer-v5.mjs`; the native regression
suite uses `HHC_TEST_RENDERER_V5=1`.

V6 adds the verified historical four-row cover header in Traditional and
Simplified Chinese, including the distinct Gospel-goals wording. Native and
outlined historical covers retain their source staircase and page dimensions;
substitute fonts receive a full line allocation. V1–V5 source and artifacts
remain immutable. Deploy the coordinated 1.0.48 Admin and Website packages
before enabling the V6 producer. Verify with
`node scripts/verify-bulletin-renderer-v6.mjs --base-ref origin/main`; native
acceptance uses real verified assets and `HHC_TEST_RENDERER_V6=1`.

V7 preserves explicit inline-size proportions when composing Word questions.
Simplified body text may use the existing pinned Traditional serif faces for
rare glyphs absent from the Simplified faces, without substituting characters.
Paper and ebook use the same fallback; unknown glyphs still block conversion.
The V7 Traditional emphasis face is the reader's already-published true-bold
Noto Serif TC, not the legacy WenKai face. Import `bulletin-paper-v7.css` after
the existing paper styles and use `BULLETIN_RENDERER_V7_ASSETS` for this profile.
V1–V6 remain immutable. Deploy V7-capable consumers, including their exact
asset allowlists, before enabling the V7 producer.

`BulletinEbook` renders a single semantic chapter (`cover`, `body`, `worship`,
`back`) from the same canonical document as the paper reader. Import
`@hallelujahhomechurch/ui/bulletin-paper.css` for the existing licensed fonts
and `@hallelujahhomechurch/ui/bulletin-ebook.css` for reflow-only styling.
It does not alter the digest-pinned paper renderer or stored source geometry.

Hosts own navigation, authorization, watermarking, and progress. Use
`bulletinChapters` / `bulletinChapterForAnchor` for chapter membership and
`bulletinMobileDetails` for the shared default-hidden production metadata policy.
Search and annotation indexes must use the full canonical document, not visible
chapters. Reveal details when targeting a hidden sentence; original sentence IDs
and Unicode-scalar offsets remain unchanged.

## Donation Sandbox source gate

The Donation packages originated with the delivery 1A API contract. Subsequent
coordinated releases, including the verified v1.1.35 release, published both
packages; the earlier local-only publication status is historical. Publication
does not accept or deploy a bank integration or enable Sandbox operations. Keep
canonical API compatibility and independent runtime/consumer acceptance gates.
Consumers must use an actually published exact version through the normal
coordinated tag workflow; local tarball overrides are development evidence only.

`createSandboxDonationClient` fixes routes to Admin Sandbox and receives existing
Account runtime token/401-refresh functions. `DonationForm` accepts a typed
transport and optional actor-keyed session-storage key, allowing later Website
reuse without adding donation logic to generic UI. No recurring choices or
card-entry fields are exposed. Minor units are validated as integers; one stable
intent is locked and retried. Pending metadata contains only a key, amount and
creation time. Expiry/corruption replaces these fields with only `{blocked:true}`
and fails closed rather than creating another payment. A bounded mounted timer
also expires the metadata; startup/submit checks handle suspended browser timers.
A correlated create/retry order response clears it. The Admin
permission catalog includes the explicit `donations:sandbox:test` destination;
other staff grants do not imply this capability.

## Returning-visitor navigation

`createNavigationPresentation` stores allowlisted navigation IDs separately from
verified auth and access. Pass the store to `createBrowserAccountAuthRuntime`,
subscribe to its display snapshot, and capture each authorization source's writer
before starting its request. Only successful verification renews that source's
seven-day TTL; unavailable responses must not call the writer. Never use the
presentation snapshot for route guards, data requests, or mutations.

Snapshots contain a subject ID for comparison, source timestamps, and navigation
IDs only. Names, avatars, credentials, and private content remain live-only.
Storage invalidation fences late writes across same-origin tabs. Cross-origin
account changes still require background verification; the shared SSO hint is
not identity proof. `runtime.signOut()` pauses auth work while global logout is
pending and invalidates stale session and callback completions.

## Church statement dismissal

Release v1.0.47 adds Website client `getStatementDismissal`/`dismissStatement`
and optional async token refresh for these idempotent requests. The preferences
package exports `statementRefKey`, `readAnonymousStatementDismissal` and
`writeAnonymousStatementDismissal`. Anonymous storage matches statement ID and
published version; the shared cookie only bridges WWW/Account in one browser.
No day or expiration timestamp participates in the display decision. Publish the
reviewed version before updating consumer registry lockfiles.

## Expandable header search

`ExpandableSearchField` keeps its existing inline and header-overlay behavior.
Optional `closeLabel` adds a back button that closes without submitting or
clearing the draft and returns focus to the search trigger. `onExpandedChange`
reports open/close transitions so a consumer can reserve navigation space or
pause scroll-driven header hiding. Header height, opaque background, breakpoints,
and search routing belong to the consuming application. IME confirmation does
not submit a query. `allowEmptySubmit` optionally forwards an empty submission so
a consumer can clear an active URL query; its default preserves existing consumers.
No query provider or results UI is included.

The Website client accepts optional `q` in `listMemberRecordingsPage` and
`listMemberLivestreams({q, signal})`. The existing live-list AbortSignal call remains
compatible. Only the two member search GET paths are synchronized with the canonical
CMS search contract; unrelated domains retain their existing package contract.
Release CMS and Gateway producers before enabling consumer search.

## Live thumbnail client

`LiveCoverScope` separates persistent defaults from a `{recordingId, captureId}`
event. Use `get/setLiveCoverSettings` for revision-fenced explicit saves;
`uploadLiveCover` and `getLiveCoverUpload` prepare a fixed image before selecting
it. `getLiveCoverContent` and `getMemberLiveCover` return authenticated private
Blobs with cancellation and no redirects. Consumers must validate image type/size,
revoke object URLs and discard them on account/scope/authorization changes.
No private image URL belongs in persistent storage or an image optimizer.

Publish the reviewed shared client through the existing version/tag workflow
before pinning Admin and Website registry lockfiles. Local packed builds do not
prove a package release or production acceptance. C1 and OBS wire contracts remain
unchanged.

## Broadcast event stream keys

The K1 client adds `getBroadcastStreamKey`, `setBroadcastStreamKey`, and
`bindBroadcastStreamKey` independently of B1 views and capabilities. Reads return
configuration metadata only. Management and binding send the secret in the JSON
body with OAuth authorization, disable caching, and reject redirects. Keep the
same secret, operation key, and expected revision when retrying an uncertain save;
these methods never retry a mutation or fall back to unkeyed binding themselves.
Publish the coordinated 1.0.64 package before consumers pin that registry version.

## Reusable broadcast source

K2 adds `getBroadcastSource`, `setBroadcastSourceStreamKey`,
`setBroadcastSourceTarget`, `resolveBroadcastSource`, and `bindBroadcastSource`.
The singleton source keeps one credential across explicitly prepared events.
Source and event revisions remain separate; preparing an event may require
refreshing its revision. `inputBusy` describes input occupancy; `canRotate`
controls credential reset. No method guesses a target, retries a mutation, or
falls back to K1/B1. Retry an uncertain bind with the exact original input and
operation key, without resolving a newer target. Secrets use JSON bodies only;
transport disables caching and redirects. Existing K1 and B1 types stay unchanged.
Publish coordinated 1.0.65 before consumers pin its registry version.

## Email correction client

The Account client exports `createAccountDataRequestsClient` and the typed flat
Email correction catalog, reauthentication, application and Admin contracts.
Use an existing application request adapter, honoring its `auth: false`,
`csrf: false`, `retry: false` and `credentials: 'omit'` options for the public
body-only verification POST. `createAccountSessionClient().dataRequests` reuses
its existing request/CSRF transport and configured fetcher. Protected Gateway
routes still require the application's current bearer-token adapter.

Keep proof, target and nonce in memory. After an uncertain submission, query
`submission` with the original nonce; never create a replacement intent or
silently retry with new input. Only true 401 uses the host's existing auth
recovery; factor rejection and temporary unavailability preserve the draft.
Responses retain server version, time and allowed actions. Errors normalize
feature `errorCode` and middleware `error_code`, retaining status, request ID,
server time and original `Retry-After`. Public verification needs no login or
CSRF bootstrap. Successful submission schedules durable notification effects;
it does not establish mailbox delivery.

The `data-requests` Admin destination (`/data-requests`) requires existing `*`
and follows all existing destinations. Navigation presentation remains separate
from live authorization. Publish coordinated 1.0.70 after the Account contract
and Gateway route releases are accepted, before consumers pin that version.

## Completed live recording metadata

Version 1.0.71 adds optional `isBroadcast` and `broadcastStartedAt` to recording
metadata. Broadcast origin persists after publication. Start time describes the
platform's verified public-live transition, not encoder start or scheduled time;
missing historical evidence remains absent. K4/B1/C1 ingest contracts are unchanged.

## Bulletin review and navigation 1.0.72

Adds optional job `resultRevision` (omitted means old producer; null means no
result), fixed-area review locations, source-verified header speaker start IDs
in the redacted member projection, and superseded learning evidence revisions.
The cover settings write method remains for source compatibility but is
deprecated: new producers return 410. Remove the Admin settings editor before
releasing that producer. Consumers continue to tolerate older optional fields.
Frozen renderer versions, assets and hashes are unchanged.

## Shared media player

Import `HlsPlayer` and player types from `@hallelujahhomechurch/ui/player`, and
load `@hallelujahhomechurch/ui/player.css` once in the host. The isolated entry
works in React/Vite and Next.js without routing or utility-CSS dependencies.
The host supplies an already-authorized playback URL, translated labels and
video ref; it owns session refresh and access failures. `onNavigate` optionally
integrates client routing, while ordinary links preserve native navigation.
Member hosts must continue supplying their session watermark. Staff previews
may omit it and set `muted` for autoplay. Use `controls={false}` and
`initialQuality="480p"` for passive list previews: these retain the same live
reserve, authenticated engine and watermark without controls or automatic focus.
The host owns hover activation, single-preview ownership and disposal.

Live timelines reuse the VOD sprite appearance and authenticated relative
`previews/index.vtt` route. Index refreshes occur at most once per five seconds
while hovering or scrubbing; only cues inside the current playable window are
shown. Index parsing is bounded to twelve hours, 25,920 cues and 2 MiB;
individual sprites retain the 1 MiB limit. Missing or denied previews fall back
to time only. Session/capture and
live-to-VOD changes discard the old index and private in-memory images.

Live playback targets 90 seconds behind the lesser of native seekable and the
backend verified end. The timeline ends at that target; its right endpoint and
the Live button both resume normal-speed following while playing; a paused
right-end seek preserves pause and speed. The Live button explicitly resumes.
Fresh automatic entry waits for 90 verified, seekable seconds before positioning
and playing once. Restored bookmarks and ended recordings bypass this wait;
explicit Play or a DVR seek preserves the viewer's choice when more media arrives.
The live indicator tolerates
20 seconds of segment-update jitter, but excludes DVR, pause, non-1x playback and
loading. Automatic recovery uses that same tolerance and moves forward only. `live.ended` exposes the complete
verified tail after ending; an interrupted stream must leave it false. The
90-second holdback adds client buffering; end-to-end delay still depends on
ingest and publication latency. Media validation, credentialed requests, private
preview caching, native HLS and quality-switch bookmark/frame protection remain
in the shared player.

Publish the coordinated package version through the existing tag workflow
before consumers pin its registry version; packed candidates are local evidence.

## Reader bookmark contract candidate

The Website client exports `BulletinReaderBookmark` and four typed bookmark
mutations through the existing private state/mutation methods. Bookmark CAS is
required for rename/delete/reanchor and forbidden on create. `state.bookmarks`
remains optional for older producers and offline snapshots; absence means the
capability is unavailable. Deploy the compatible Website API producer first,
then merge/publish this SDK and pin the actual published version in consumers.
Local packed consumer builds do not establish registry publication or real-device
cross-account/cross-device acceptance. This change does not publish a package.

### Optional player seek diagnostics

`@hallelujahhomechurch/ui/player` accepts an optional `onDiagnostic` callback.
It observes at most three fixed eight-second seek windows per player, retains
24 recent events per window, and samples at most four decoded video frames.
The payload includes safe media timing/state, the selected HLS/native backend,
actual media-source kind, frame-callback support and allowlisted HLS error codes.
It contains no media URL, identifier, watermark, raw error, pixel or audio data.
The observer never changes playback or recovery and cleans up on source change
or unmount. Reporter failures are isolated.

This source change does not publish a package. Coordinate a reviewed package
version, normal publication and exact consumer upgrade before claiming deployed
diagnostics; source tests do not establish physical-device playback acceptance.

## Source-linked bulletin correction (V11)

V11 adds private, source-bound raster illustrations to paper and continuous
reading, preserves source pages and validates illustration/text overlap. Dense
ordinary body pages may receive bounded extra spacing; section headings and
speaker separators move together. Cover, back and sparse pages retain natural
whitespace. This does not change the frozen V1–V10 artifacts.

The SDK adds Admin source-parts/source-repairs with exact source, canonical,
online and draft revision checks. Only the owning API chooses sanitized pixels,
Asset ownership and geometry. Missing image bytes remain visible as an authoring
placeholder; member access and publication still require complete verified bytes.
Publish a reviewed coordinated package version through the existing tag workflow,
then pin real registry versions/lockfiles in Admin and Website before activating
V11 production output. Local tarball tests are candidate evidence only.

CI builds the workspace once in `prepare`. The required `immutable` job first requires successful preparation, then verifies the same-run workspace archive checksum and runs mutation/removal checks on those built packages in parallel with renderer shards. This archive is a one-day CI verification input, not a published package or image. The final aggregate requires both immutable and renderer validation; failed, cancelled or unexpectedly skipped preparation or immutable validation cannot pass. Proven documentation-only changes retain their existing classification path. Version-tag publication retains its own immutable source guard and renderer coverage.

CI and tag-release preparation already build all packages, so they invoke the exact recursive `test:run` command directly instead of repeating the local root `pretest` builds. Policy tests pin that command, the build-only pretest and absence of posttest; changes to those hooks require an explicit workflow review. Local `pnpm test` remains unchanged.

The optional recording/watch/live `publicId` and `resolveVideoWatch` contract follows
CMS `cbde4fd` (hhc-web-api PR #421). Public IDs are case-sensitive locators; the method
uses the protected member watch route and preserves auth, cancellation and no-store.
UUID methods and media grants are unchanged. Deploy the CMS/Gateway contracts and
complete the reviewed backfill before switching website link producers; older rows
and responses may omit `publicId` during rollout. Package publication is coordinated
with the shared-player release, not performed by this contract change alone.

## VOD foreground/background handoff

`HlsPlayer` accepts optional `backgroundAudioUrl` and
`playbackMediaRef: RefObject<HTMLMediaElement | null>`. The audio URL must
be the same authorized video's `audio/aac-hls-v1/index.m3u8`. Capability is
latched at mount; key by playback session and remount to remove or replace it.
Live and ordinary video playback keep their existing behavior.

Foreground picture and sound come from the video element. The normal Play
control also warms a muted audio element using the same user gesture. There is
no second player, mode selector or readiness UI. Foreground progress never
rate-corrects or seeks the video toward the standby audio clock. A completed
foreground seek positions only standby audio.

When hidden, audio takes the current position, speed, volume and user mute
setting; video is muted and paused. On return, both pause at a fixed audio
position until video has completed its seek and has a presentable frame. Video
then owns sound and picture again, while audio becomes muted standby. A brief
pause at the transition is expected. Explicit user pause/seek/settings win over
pending transitions and late play promises; an observed background-audio interruption stays
paused until a new Play command.

`playbackMediaRef` synchronously identifies video in foreground/returning and
audio while hidden. Consumers read the ref for sharing and bookmarks. Supply `playbackPauseRef`
and invoke it for every authority-driven stop (expiry, revocation, logout and
navigation). This opts into preserving armed handoff intent when iPhone pauses
foreground video before announcing hidden visibility. Interrupted foreground
controls show paused; explicit Play or background handoff can recover. Explicit
pause always cancels the intent and stops both media. Consumers without this ref
retain the legacy raw-pause contract. Controls and MediaSession listeners rebind when ownership changes.
Programmatic transition pauses do not overwrite user intent. Quality changes
retain the foreground video position and do not chase a moving standby clock.
Audio errors use the existing single `onError` bookmark contract; consumers may
perform one bounded ordinary-video fallback. Both media stop on failure/unmount.

Native HLS remains selected for companion playback on ManagedMediaSource
browsers. Hidden hls.js video loading is stopped, including delayed initialization,
and resumes at the handoff position. Native Safari has no stopLoad equivalent;
its paused video source stays intact and the browser may retain or extend its
buffer. Container fullscreen or the existing viewport fallback preserves both
media; native video-only fullscreen, PiP and remote playback remain disabled.

Automated tests and the separately approved iPhone feasibility spike do not
certify this integrated package on every device. Verify the integrated normal
Play → lock → unlock flow, user pause/seek, interruptions, expiry and foreground
quality switching on supported phones before claiming device acceptance.
Existing grant/session cookies and per-request media-path restrictions remain
required; no credentials or private URLs enter diagnostics.

Resume items expose the existing owner `sessionId` from
[HHC Web API #441](https://github.com/HallelujahHomeChurch/hhc-web-api/pull/441).
Publish this client only after that producer release. A present session ID must
be a UUID; an absent field remains accepted during producer rollback. It is a
correlation value for account-local dismissal, never an authorization credential.

Persistent media consumers can pass `HlsPlayer.mini` to expose an expand action
without recreating the media engine. On touch devices, the center expands and
the upper-left button controls the existing playback owner; desktop keeps center
playback and exposes expansion separately. `onMinimizeMove` reports a downward
touch displacement and returns to zero on cancellation; the consumer owns its
presentation animation and navigation. Keep `onMinimize` as the explicit,
keyboard-accessible alternative and respect reduced-motion preferences.

Hosts can optionally set `HlsPlayer.mini.compact` from their available layout;
when omitted, the existing pointer-based presentation remains compatible.
The pull surface reserves 24 CSS pixels on both sides for system navigation,
keeps controls as siblings, and cancels a pending pull on viewport changes,
secondary touch or native picture-in-picture. `onMinimizeMove` can return
`false` to cancel geometry that the host can no longer accept. Its optional
phase distinguishes tracking through zero from an actual reset, so a reversed
pull retains its original direction lock and interpolation origin. These source and automated
contracts still require native browser and physical-device acceptance.

Member recording card clients preserve optional nullable `playbackMediaVersion`
independently from nullable saved progress. The CMS producer must publish this
read-only authority field before consumers rely on it for first-watch local card
progress. A broadcast range version is supplied by the producer; consumers must
not infer it from package IDs. This card contract was split from the gesture candidate for independent
delivery. Local packing and generated types do not prove registry publication.

## Automatic bulletin publication inputs

The coordinated 1.1.34 client adds optional publisher-authorized `autoPublish` and
`notifySubscribers` inputs to PDF completion and online extraction, plus the
optional `OnlineBulletinState.automation` status/summary. Existing calls normalize
to draft behavior. Server permissions, source/version checks and publication proof
remain authoritative. Publish after the canonical CMS producer release, then pin
the published exact version in Admin. Existing renderer artifacts are unchanged.

## Operations public contract candidate

The Operations subset is synchronized from producer `74467d366b0f16659d4cc4c67e392eab62e89d9e` for optional managed-member email and the Admin meeting list collection IDs. The 20 pre-existing private service paths are removed from this browser SDK export; consumers must not use it for service-to-service calls. Email remains subject to the producer’s privacy scope. Admin consumers must keep their old-producer collection-ID fallback during the rollback window.

The coordinated 1.1.35 release carries this contract through the existing version-tag workflow after merge and required verification. That workflow publishes all seven packages and the immutable renderer image; it does not activate a consumer or change frozen renderer artifacts. Website/Admin must pin the actually published Operations client and registry lockfiles, retain the old-producer fallbacks, and pass their required checks before release. Earlier candidate artifacts remain identified by their original commit and SHA-256; candidate integration is development evidence only.

The registration pilot uses authenticated POSTs for participant preferences,
ticket review, event programs, and reports. Each change carries the current
event version. Copy into a blank draft only from a reviewed source. Omit the
page selection for the whole form. An empty array is invalid. Reviewers must
recheck free text, dates and references before publication. Report downloads
repeat the reviewed filter and reportVersion. Request a fresh preview after
expiry, revocation or uncertain delivery. Keep the workbook in memory until
the operator saves it and never send it to the assistant. No client enables
intake, handles passport images or delivers notifications.

Use createPublicRegistrationClient with the current site origin for event
information. Its list, home and page methods never use an account session,
send a referrer or follow a redirect. The page link must be a canonical UUID.
Keep raw links out of logs. Use manageRegistrationSurface only in the staff
client after reviewing public text. Neither client authorizes admission.

Version 1.1.72 accepts an optional boolean `shareContact` on `invite_email`
and `confirm` only. Ask each person separately before sharing their own name
and phone for emergency contact use. Omit the field for legacy requests.
Family lists and acknowledgements still return no contact details.

Version 1.1.71 supports private, in-account family invitations by verified
email. Send invite_email only on explicit submission. The generic acknowledgement
never identifies an account. Only the recipient sees a pending confirmation.
withdraw_email cancels all outstanding email invitations from this sender.
These operations send no email and never opt anyone into group registration.

Version 1.1.70 adds independent family links and bilateral automatic
companionship. Re-read the list after every change. Never persist an
invitation, email challenge, proof, preview or download. Only anonymous
guest requests may use the guest transport. It omits credentials and cannot
submit an application. Inbox consent never grants email delivery. Sensitive
reports and the separate group-booking workbook require current authorization
and an expiring proof. Reconcile handoff status after ambiguous responses.

## Registration windows (1.1.73)

Use `createRegistrationWindowsClient(options)` with the existing authenticated
Operations adapter. Admin can preview and save a schedule. The member query
returns the current phase, eligible mode and delegated desks. Use the returned
mode and revisions for review and explicit submission. Never promote a trial
receipt to a live application. Re-query after a schedule change, trial reset,
version conflict or uncertain write. Keep participant answers in memory only.
The API checks current eligibility and intake independently of SDK availability.

Account client 1.1.78 supports nickname and email fragments for family search.
Optional outgoing receipts are mapped to waiting rows with outgoing=true.
Only withdraw_sent accepts their IDs. Keep direct email invitations available
regardless of search results. Deploy the Account receiver before enabling this UI.

## Password transfer (1.1.82)

Import `passwordMemberTransfers(post, signerJwk)` and `passwordStaffTransfers(post)`
from `@hallelujahhomechurch/operations-client/secure-transfer`. Supply a trusted
ES256 public JWK string and an authenticated, same-origin POST transport that
preserves HTTP errors and never retries writes. Upgrade after the version 2
producer is ready. Keep the version 1 exports only for existing consumers.

Send with `send({ text, seconds, password }, onPrepared, signal)`. Supply 1–4,000
Unicode scalars of nonblank text and a nonblank password of 1–128 scalars.
Whitespace is significant. Share a strong unique password separately. The SDK
uses the signed transfer UUID to salt PBKDF2-SHA256 (600,000 iterations),
then HKDF-SHA256 for distinct AES-256-GCM and claim keys. Only the proof
digest accompanies the encrypted message. The proof itself goes to the server
only on claim. Never log requests, responses, inputs or derived material.

Staff use `inbox(signal)`, `count(signal)` and `claim(row, password, signal)`.
A wrong password (422) allows another attempt subject to cooldown (429).
A successful proof consumes the message even if the response is lost.
Clear plaintext on hide, timeout, navigation or identity change.

## Legacy device transfer browser candidate

Import only from `@hallelujahhomechurch/operations-client/secure-transfer`.
This experimental entry point performs no storage, authorization or network
requests. Keep application features off pending producer, trust and device review.

- In Admin, `createTransferDevice()` returns a non-extractable private CryptoKey
  and a public P-256 JWK. Keep the private key on the enrolled origin.
- Before `sealTransfer(context, approved, text, password?)`, independently
  verify the complete signed device list, freshness, membership and version.
  The SDK cannot establish those facts from supplied keys. The candidate
  accepts 1–32 unique devices and 1–4,000 Unicode code points of nonblank text.
  Send only the returned General JWE and authorized metadata.
- After an atomic claim, pass only the winning flattened envelope to
  `openClaimedTransfer(context, kid, privateKey, packet, password?)`. Obtain
  the expected context and device ID independently of the packet. Bind the
  transfer ID, opaque sender reference, roster version, epoch expiry in
  milliseconds and password mode. IDs and versions use 1–128 URL-safe
  alphanumeric, underscore or hyphen characters.
- Password mode nests a compact PBES2-HS512+A256KW JWE (220,000 iterations)
  inside the ECDH-ES+A256KW envelope. Both use A256GCM. The local input limit
  is 128 code points. Validate password policy and device performance before
  enabling. Retry locally within the same active claim only.

Cap the UTF-8 JSON envelope before parsing at 65,536 bytes for a General JWE
(`maxTransferBytes`) and 32,768 for a flattened claim (`maxClaimBytes`).
These limits exclude any surrounding API metadata. Callers must enforce authorization,
server expiry and the shorter claim display window, including after async
work. Clear sensitive state on hide, navigation or identity change. Never
log inputs, envelopes, keys, passwords or decrypted content.

## Registration office proofs and annual registration 1.1.81

Deploy the Account office challenge handler supporting signed-in staff without
an OTP before adopting this client. Each view, export, inspection and confirmation
still needs a new short-lived proof scoped to the event revision and purpose.
Confirmation also includes the inspected passenger, snapshot and inspection ID.
Operations validates the proof and the staff member's current access.

The Operations client supports event-specific administrators, original-order
changes, individual supplementation, booking handoff and manual room locking.
Read the family suggestion from the current event. Show the selecting person's
name only to the authorized family member. Submit the selected event identifiers
without names. A room preference does not register someone else.

### Passport country display

UI 1.1.89 exports passportCountries(locale) and passportCountryName(locale, value).
Use codes as form values. Display ISO alpha-2 and alpha-3 with the same localized
names. Leave unknown input unchanged. When updating labels or ISO data, build UI
and run `node scripts/passport-country-go.mjs | gofmt` to refresh the Operations
workbook snapshot in internal/registration/passport/countries_generated.go.

### Annual office deadlines 1.1.91

For an event manager with canSetBasicDeadlines, include the current assignmentId
in preview and apply. Preserve stayChangeUntil exactly. Only canSetDeadlines
allows changing all three dates. Re-read authority after successful changes.

### Individual room invitations 1.1.92

Use the participant revision with me.personStay for an eligible adult on the
original order. Keep status responses private and discard codes on navigation.
Require the participant capability before offering creation or a deferred
decision. Existing whole-order status and invitation actions remain available.
