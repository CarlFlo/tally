# Architecture

Tally is one Go service serving an embedded React application and a permanent SQLite database. The architecture favors explicit domain ownership, bounded asynchronous work, backend-enforced security, and profile-specific state over generic frameworks or duplicated client state.

## Core ownership rules

- Shared TV metadata belongs to the deployment, never to a profile.
- Profiles own follows, favorites, preferences, localization, episode state, and notification preferences.
- Torrent search, downloader configuration, release assessment, automation policy, run history, and bad-infohash feedback are deployment-global because one shared downloader is authoritative.
- Authentication maps to opaque immutable profile IDs; authorization is role-based.
- SQLite is the source of truth for durable application state.
- Infrastructure configuration comes from environment variables; operator-editable application settings live in SQLite.
- Outbound provider work goes through the provider coordinator.
- Manual torrent search remains user-directed. Automatic torrent submission is allowed only through the guarded automation decision pipeline described below.

## Backend map

| Area | Responsibility |
| --- | --- |
| `main.go` | Small process entrypoint and top-level error handling |
| `internal/commands` | Startup/shutdown, configuration wiring, deployment lock, operator commands |
| `internal/api` | HTTP routes, authorization, validation, response handling, live events, SPA serving |
| `internal/auth` | Per-profile password/no-auth state, sessions, and recovery |
| `internal/profiles` | Profile lifecycle, roles, names, avatars, sensitive role changes |
| `internal/metadata` | TV metadata, persistence, follows/import queue, TVmaze, TMDB and Fanart.tv adapters |
| `internal/providers` | Bounded outbound request admission, retries, rate limits, circuits, telemetry, cancellation |
| `internal/jobs` | Scheduled/manual jobs, failure state, job history and alert creation |
| `internal/settings` | Durable editable settings and validation |
| `internal/notifications` | Bell-event subscriptions, notification outbox, release delivery, Webhook/Discord |
| `internal/activity` | Durable credential-free activity records |
| `internal/inbox` | Profile-scoped inbox/read/dismissal state |
| `internal/library` | Transactional library/follow changes |
| `internal/torrent` | Jackett discovery, normalized release metadata, confidence evaluation, local `.torrent` inspection, automation decisions/history/feedback, client adapters, qBittorrent protocol |
| `internal/database` | SQLite opening, migrations, validation, snapshots |
| `internal/backup` | Backup creation, verification, inventory, retention, restore |
| `internal/localization` | Bundled locale catalogs, validation, registry and filesystem watching |
| `internal/config` | Validated deployment/environment configuration |
| `web` | Embedded production frontend assets |

Keep new code in the owning domain. Prefer narrow interfaces at boundaries and concrete service types inside a domain. Avoid generic `utils`, global mutable runtime state, or a repository abstraction that hides important SQL transaction boundaries.

## Database and identity

SQLite runs with foreign keys and WAL enabled. Schema changes are explicit sequential migrations; schema 14 is current. Existing databases receive a validated pre-upgrade snapshot before migration. Migration work is transactional and validated before commit; downgrades from a newer unsupported schema are refused.

Profiles use generated opaque IDs. Each profile explicitly chooses Password or No authentication. Administrator privileges live in explicit role data rather than a special account ID. Database constraints protect invariants such as retaining an administrator while profiles remain, with API and UI checks providing additional defense in depth.

Sensitive administrator demotion/deletion re-authenticates the acting administrator when that administrator uses password authentication. Authorization is always enforced by the backend even when matching controls are hidden in the frontend.

Account security uses the session profile for both first-time password setup and changes. First-time setup requires the effective method to remain No authentication at write time. Changing an existing password requires the current password unless the session is restricted to replacing a temporary password. Only administrators can reset another profile's password through Profiles. A password-protected administrator confirms that action with their own credential.

The effective authentication method comes from the profile and its credential. A stored credential always requires a password. Profile listings, sign-in and passwordless selection use the same rule. Session issuance checks the current method or verified credential inside the issuing transaction. Password changes recheck the session after hashing, then replace the credential, revoke prior sessions and issue the new session in one transaction.

## Frontend state and navigation

React Router owns page navigation. The authenticated application shell, query cache, header, and live-event connection remain mounted while route content changes normally. Do not force full application remounts to solve local state problems.

The same primary links appear in the sticky header on desktop and a fixed bottom bar on narrow screens. The server's feature flags determine which links are available. Account and administration pages provide their own contextual navigation. Fixed save controls reserve space above the bottom bar.

Discovery, My Shows, show details and calendar lists use a shared loading surface for pending queries. The query owns readiness. Cached content remains visible during refresh, and Discovery detaches old results immediately when the search changes. Posters reserve their space and reveal independently of the data request. A CSS shimmer follows pending text and poster placeholders. Reduced motion skips both the shimmer and the fades.

Personal pages live under `/account/*`, starting at `/account/preferences`. Administration → About (`/settings/administration/about`) displays the application description, installed version and provider credits. The administrator's Settings link opens Jobs at `/settings/operations/jobs`. The former Schedules route (`/settings/maintenance/schedules`) redirects there. Deployment pages follow `/settings/<group>/<page>`, with groups for operations, maintenance, integrations and administration. The route definitions in `settingsRoutes.tsx` supply the sidebar links, section headings and redirects from earlier account, profile, admin, settings and system URLs. Deployment routes and their redirects share the administrator guard.

Account and Settings share a page layout with a persistent left sidebar and a section heading matching the selected link. At 1020 CSS pixels and below, a button beside the title opens the same navigation in a left drawer. Each section owns its drafts and requests only the data it displays. Feedback appears at the lower right, above mobile navigation and any visible save bar.

The parent route for Torrent search owns the page heading and section links. Search, Automation and Previous Runs load on demand inside that layout, keeping navigation available while a section loads or displays an error. Automation remains administrator-only and uses the shared unsaved changes bar. Downloads loads independently.

The server places the active profile's validated theme in the HTML before first paint; login and profile-picker pages use the browser appearance preference. The pre-paint bootstrap must preserve this server choice because local storage can be stale across profile changes. React continues to apply the bootstrap preference after loading.

Login, the header and Account → Interface (`/account/interface`) share the appearance picker. The login dropdown saves the browser theme. The header and Interface save the active profile's theme immediately and reflect the confirmed preference. The header leaves unsaved profile edits intact. Profile, language, date and time settings are on `/account/preferences`.

The shared logo uses the browser's local calendar and switches seasonal artwork at midnight. The seasonal registry supplies both the artwork and the date ranges shown in Diagnostics. Christmas runs from December 14 through 28 inclusive. Artwork stays outside the layout flow and ignores pointer events. Reduced motion keeps it static.

React Query owns server-read caching, deduplication, invalidation, and AbortSignals. Imperative actions that can be superseded use explicit latest-request ownership. Shared API transport is bounded so rapid navigation cannot create unbounded concurrent work or queues.

Calendar uses the same period calculation for navigation and prefetching. A month spans the four to six whole weeks that cover its dates, using the profile's week start. Calendar converts air times to the profile's timezone and discards date padding before applying the watched filter. Empty grids check `/api/shows/presence` for onboarding. This profile-scoped read shares library invalidation with My Shows.

Calendar fits the viewport between navigation bars. Month divides the available height evenly among weeks. Week and Agenda scroll inside the board when needed. CSS size containment keeps the upcoming list from determining the board height. Desktop pinning and compact density are local browser choices keyed by profile. Storage failures leave the choices usable in memory. Narrow screens open upcoming releases in a temporary drawer without changing desktop pinning. The month grid opens the day's releases in a dialog from the overflow button or by tapping the titles on phones.

The grid and upcoming list share a release card for episodes of the same show airing together. Different air times stay separate. Episodes without a time group together on their listed date. Agenda lists individual episodes. The preview uses data already loaded for the calendar. Watched and downloaded indicators are independent and require the whole group to have that state. Partly watched releases show progress.

The calendar clock updates on minute boundaries and at off-minute release transitions. Only countdowns in their final hour subscribe to the shared seconds clock. Both clocks pause in hidden tabs and refresh when the tab becomes visible.

Calendar backdrops default to on. Account → Interface saves `calendar_backdrop` for the active profile. The authenticated endpoint checks this preference and tries up to three followed shows per request. Each tab remembers the next position per profile in session storage. Reloading or returning to Calendar advances the rotation, including past shows with no suitable artwork. Changing periods keeps the current image. Successive passes through the library cycle through each show's qualifying backgrounds.

Administrators configure TMDB and Fanart.tv independently under Integrations → Artwork. The revisioned `artwork` application setting holds both credentials. Reads return configured flags and empty fields. The signed-in bootstrap includes a nonzero artwork revision when a provider is configured, so changing providers updates poster URLs. Provider credentials travel only in request headers to fixed API origins. CDN downloads use separate unauthenticated requests.

The artwork adapters match shows by TVDB ID, or IMDb ID when no TVDB ID is available. Calendar staggers TMDB and Fanart.tv across consecutive library positions and flips each position's preferred source on the next pass. It stops at the first suitable listing and falls back to TVmaze if neither yields suitable artwork. If the selected file fails or its dimensions differ, the browser can request the unused provider at the same rotation position once. The server checks follows and preferences again.

The coordinator caches public listings for seven days. TMDB resolves an external ID before listing images. Statistics labels these operations separately. The disposable provider cache links the validated match to its listing by cache key. Repeat backdrop reads fetch just the listing body in one query while both entries remain fresh. Replacing or deleting the match drops the link, and an expired or missing listing requires a new lookup.

The proxy checks source, size and format, and streams originals to disk. The browser only reveals an original landscape background of at least 1920 × 1080 when its decoded dimensions match. The artwork stays centered in the visible main area, crops proportionally and fades into the page at the edges. Its original dimensions limit its size.

Posters resolve on demand through `/api/images/poster`. Library requests require a follow and use stored IDs. Discovery can supply exact external IDs before a show is followed. The endpoint tries TMDB, then Fanart.tv. The existing poster component retains the stored image as a final fallback. Listing shows never waits on these lookups.

The administrator-only artwork cache endpoint measures completed files in `cache/images` and tagged response bodies in the provider cache. New filenames distinguish posters from backdrops. Earlier hash-only images remain readable and clearable. The coordinator prefixes artwork response keys with `artwork:` so a clear never removes unrelated provider responses. Older untagged responses expire under normal maintenance. Totals exclude database overhead and browser caches. SQLite may reuse freed pages without shrinking the database file.

Artwork credential checks are administrator-only, uncached requests through the provider coordinator. Each check sends only the selected draft or saved credential. TMDB validates the token directly. Fanart.tv checks access to a fixed public TV listing. Only a verified response counts as success. The browser discards pending results when the field changes.

Image commits, artwork listing writes, maintenance and cache clearing publish an `artwork-cache` hint. The existing live stream batches invalidations and only an active cache panel requests updated totals. Reconnection revalidates the panel.

The Calendar route owns the backdrop. Leaving Calendar or switching profiles removes the image immediately. Reduced motion skips the entrance fade and slow desktop zoom.

Discovery checks follow status only for the TVmaze IDs in the response. While a new search term settles, the dialog releases the previous query and hides its actions. Pending library changes take precedence over cached search results.

Components clean up dialogs, listeners, observers, timers, subscriptions, and asynchronous work on unmount. Durable writes may complete after navigation, but callbacks from an abandoned page must not mutate or navigate the newly active page.

Overlays that are meaningful navigation state should participate in browser history. For example, opening Calendar show details pushes overlay state so browser Back closes the overlay before leaving the Calendar page.

Live events invalidate only relevant resources. They should refresh visible server state without overwriting dirty form drafts or causing input-driven requests to restart unnecessarily.

## Draft state versus applied state

Forms should distinguish draft values from authoritative saved state. Profile language selection is a draft until Save profile succeeds; only then does the saved locale become authoritative. Similar forms should not visually imply persistence before the backend accepts the change.

Settings forms with more than one editable value use staged saving. Edits remain in a local draft and must not reach the backend until the shared **Unsaved changes** bar's primary **Save changes** action is pressed. The bar is fixed and centered at the bottom of the viewport, provides a secondary **Revert changes** action that restores the last authoritative values, and appears only while the draft differs from saved state. Dirty settings register both browser-exit protection and an in-app navigation warning. A test or preview action may run against the draft, but it must not persist the settings. A control is immediate-save only when the product explicitly defines that single action as its own save operation; one-shot actions such as adding or removing a show are not converted into staged settings.

Every editable control, including its checked state, visual styling, and on/off label, must render from the draft. The saved snapshot is used only for dirty comparison, revert, and the eventual persistence request; it must not hide a draft change from the user.

Immediate toggles are appropriate only when the product intentionally defines the toggle itself as the save action. Keep those semantics explicit instead of mixing auto-save and staged-save behavior in one control group.

When authoritative state changes invalidate derived UI, render feedback from the new state rather than capturing stale derived values. Localization-sensitive toast messages, for example, should resolve their translation after the new locale is active.

## Localization

Locale catalogs are server-owned and loaded from the persistent data directory. English is the canonical key contract and final fallback; Ukrainian is bundled as an additional locale. Operators may add validated locale files without rebuilding Tally.

Profile locale is authoritative. The browser does not auto-select locale from browser preferences. Locale changes update document language/direction metadata and all frontend translation consumers.

User-facing frontend text belongs in the localization catalogs. Provider metadata, raw server logs, protocol identifiers, and unstable provider errors remain untranslated unless a stable application error code exists.

See `LOCALIZATION.md` for catalog format and authoring rules.

## Provider and asynchronous work

All production external-provider requests use the coordinator. It centralizes admission limits, response-size bounds, retries, Retry-After handling, rate limiting, circuit state, cancellation, caching policy, and telemetry.

The coordinator writes each provider event and its daily counters in one transaction. Statistics covers today and the preceding 29 UTC days. A conditional cache hit contacts the provider and reuses the saved body. The stored avoided count includes these revalidations for compatibility, so the API subtracts them when reporting local checks. A failed transfer counts as a failure even after a successful HTTP status.

The coordinator publishes a `statistics` hint after committing request history and counters or saving provider state. Changes to follows and scan times also invalidate upcoming scans. The live stream carries only the hint. The active Statistics page batches updates and reloads the administrator-only snapshot. Recent requests shows up to 100 newest matches and Next metadata checks shows up to 100 checks in due order.

Statistics briefly highlights changed values and requests newer than the last displayed snapshot. The initial snapshot and older rows revealed by filters stay still. Reduced motion disables the highlights.

Recent requests saves provider, activity, result and result exclusion per profile. The server filters retained history before applying the row limit. The chart and provider totals cover all activity in their reporting window. A retry can also match a failure, and a fresh cache hit counts as a local check.

The provider filter groups TMDB, Fanart.tv and TVmaze with their respective image requests. Saved image-provider filters resolve to the matching provider group.

Recent requests lists attempts separately, including retries, and explains local checks using their recorded reason. Tally resolves TVmaze show names from the local library after limiting the history. Artwork listings and downloads record the show title when the request has show context, including results in Discovery before they are followed. Context sent through a browser image request is verified against the library or signed by the server for that profile and artwork request. Older artwork requests without context display the operation alone. Provider operation names come from fixed labels to keep credentials, URLs and query strings out of history.

Shared requests continue only while at least one caller still needs the result. When the last waiter leaves, downstream HTTP work and admission waits are cancelled. Queued work must be removable on cancellation, and every acquired concurrency slot must be released on all success/error paths.

The Jobs page shows schedule controls and run history together. The jobs response includes previews for saved cron expressions. Only changed expressions need a separate preview request. A single draft holds the cron expression for one job, preserving its original revision across live updates. The enabled switch immediately saves the persisted expression with the new state. Only a successful toggle of the same job advances the draft’s revision. Running, cancelling and resuming jobs are immediate actions.

Background jobs are bounded and cancellable. Schedules are persisted, wake the scheduler when relevant state changes, and use deployment timezone for execution. Profile timezone affects presentation, not server execution semantics. Torrent automation is a normal scheduler job with a 15-minute cadence and is disabled by default while the feature is experimental. The persisted scheduler-job enabled state is the single server-wide automation master switch; there is no second automation-settings toggle.

The scheduler supplies the run ID through the request context. The provider coordinator attaches it to attempts and cache events so Jobs can report TVmaze, Jackett and qBittorrent activity. A scheduled metadata run checks a limited batch of followed shows due for an update. Each full TVmaze sync requests show details, episodes and seasons. The next check depends on show status and upcoming air dates.

Torrent automation checks local tracking records before requesting a qBittorrent listing. Completion and pending magnet verification share a single listing per run. An ambiguous submission needs a fresh listing to see the result.

Prefer event-driven refresh and filesystem watchers to frequent polling. Watchers are intentionally not masked by a polling fallback on unusual network filesystems unless a future requirement explicitly adds one.

## Torrent capabilities and decision pipeline

Torrent search, torrent downloading, and automatic download policy are independent backend-authoritative capabilities. New installations start with torrent downloads disabled. Startup preserves the operator's saved setting. Disabling any required capability prevents automatic submission, including if it changes while a run is already evaluating candidates.

The responsibility split is deliberate:

1. **Jackett is discovery.** It returns normalized search metadata and opaque server-side selections. Useful Torznab attributes such as category, infohash, external IDs, seed counts, grabs, and ratio factors are retained when supplied. Provider/indexer name is normalized from Jackett. Uploader/author is retained when an indexer exposes it, but uploader metadata is optional and must never be assumed to exist for every result.
2. **Tally is inspection and decision.** A shared evaluator determines release confidence from authoritative episode context and separates confidence from release preference. For shortlisted candidates, Tally preserves both the retrievable `.torrent` URL and magnet when Jackett supplies them. It prefers the `.torrent`, fetches it through the provider coordinator, parses it locally, derives/verifies the infohash, and inspects the complete file tree before submission. If no usable `.torrent` metadata can be obtained, a High-confidence magnet may use the stricter metadata-only fallback path.
3. **qBittorrent is execution.** It receives only a candidate that has passed the automatic decision pipeline. Manual submissions remain available according to the download capability.

Confidence expresses how likely a result is the intended release; quality/size preferences rank otherwise acceptable releases. Manual Jackett discovery returns normalized result rows without first resolving TV metadata. Authoritative episode context, confidence, bad-hash/trust signals, and runtime-aware size evidence are resolved lazily when a result is expanded or submitted. For free-text queries, that later evaluation is promoted to authoritative episode context only when Tally can conservatively parse one season/episode and resolve exactly one show/episode. Resolution checks shared local metadata first, then the normal cached TVmaze provider path; remote resolution is read-only and never follows or persists the show. TVmaze resolution is best-effort enrichment: provider failure does not block the underlying Jackett search. Ambiguous, unavailable, or unresolved metadata leaves the free-text evaluation unscored. Automatic download always requires **High confidence + no hard rejection**. A retrievable `.torrent` must additionally pass local payload verification. A magnet may be auto-submitted only when no usable `.torrent` payload is available and the same identity, trust, history, swarm, and runtime-aware size rules pass; the run remains explicitly `Unverified`. Medium, Low, Rejected, season-pack/multi-episode, mismatched, suspicious, sample-only, or previously blocked candidates are never auto-submitted.

Automation release rules are split into rejection filters and ranking preferences. Minimum seeders, include/exclude keywords, release-group allowlists, and uploader allowlists can remove candidates before deep inspection. An active uploader allowlist is intentionally strict: a result with missing uploader metadata cannot satisfy it. Preferred release groups, uploaders, and Jackett providers/indexers are ranking signals only; they may materially reorder otherwise valid candidates but can never raise confidence or override a wrong-show, wrong-episode, blocked-payload, bad-infohash, or verification rejection. Trust and preference therefore remain subordinate to correctness.

Release-group identity is parsed from the release name. Uploader identity is used only when normalized provider metadata supplies it. Provider/indexer preference uses the normalized Jackett provider name and remains usable even when uploader metadata is absent. Release age is evaluated when Jackett supplies a publish timestamp. The configured release delay also acts as a hold window starting from the first qualifying known release. Once that first release has aged through the window, every currently acceptable candidate competes normally, including a newer better release; missing or unparseable timestamps remain neutral, and the episode-air-time guard still prevents premature searches. Runtime-aware size profiling is a separate validity/ranking signal: Tally uses episode runtime when available and show runtime as fallback, divides candidate size by runtime, and evaluates MB/minute against separate live-action and animated ranges. Manual episode-aware search exposes that same Jackett-size ÷ resolved-runtime MB/min value in the expanded result metadata, including when the episode context was resolved read-only through cached TVmaze metadata. Missing runtime or size is neutral. The active range may reject implausible outliers and its fit score may rank otherwise valid releases, but it never changes show/episode confidence. These rules are deployment-global, versioned settings and are included in each immutable Previous Runs settings snapshot.

Jackett may expose a magnet, a retrievable `.torrent`, or both. Tally retains both transport alternatives and prefers the inspectable `.torrent`. A magnet cannot expose its file list before metadata exchange, so automatic magnet fallback begins as metadata-only and `Unverified`; it is permitted only after High-confidence identity and all configured metadata-level filters pass. Every automatic magnet submission also creates durable post-verification state keyed to the selected infohash. Before new discovery work, later Torrent automation runs ask qBittorrent for that Tally-owned torrent's resolved file list. Empty/unresolved metadata stays pending without busy-polling. Once files resolve, Tally applies the same video, executable/script, sample-only, show/episode identity, and submission-time MB/min rules used for inspectable torrents. A safe payload is appended as verified follow-up state. A rejected payload is stopped and removed with its partial files, its exact hash is globally blocked, and the reason is appended without rewriting the original decision. If the Tally-owned torrent or metadata never becomes available within the bounded follow-up window, the post-check becomes unavailable rather than inventing verification. If a fetched `.torrent` reveals a meaningful payload or identity failure before submission, that stronger evidence rejects the release and Tally does not bypass it by falling back to the magnet.

Deep inspection is intentionally lazy. Tally does not fetch every search result. The runner makes a cheap preliminary assessment, applies global release filters and preference ranking, creates a bounded shortlist, then fetches and verifies candidates sequentially until one becomes eligible or the shortlist is exhausted. A failed candidate does not prevent the next shortlisted candidate from being considered.

Background discovery is intentionally conservative. Each Torrent automation run has a deployment-global episode-search budget (default 5, bounded 1–25), and each episode has durable retry state with its next eligible Jackett search time. The default retry pacing is 30 minutes, then 2 hours, then 6 hours; operators can adjust the non-decreasing delays within bounded limits. The retry gate is persisted before an outbound automated search begins, so a timeout, provider error, process restart, or later scheduler tick cannot immediately repeat the same query. Automated Jackett discovery disables immediate provider retries and instead leaves recovery to the durable scheduler cadence, while still using the shared provider coordinator for rate limiting, Retry-After handling, request coalescing, circuit breaking, deadlines, and telemetry.

When more episodes are due than the per-run budget allows, the remainder stay unclaimed and are considered by later runs. By default, due episodes are ordered by most recent airstamp so newly released episodes are serviced before older backlog; operators may disable this recency priority to process the oldest due backlog first. Deep .torrent inspection has its own separately configurable shortlist cap (default 5, bounded 1–20), and individual torrent metadata fetches remain no-retry.
Torrent automation is explicit opt-in per show. The Torrent automation scheduler job enabled state is the server-wide master control, and the scheduler only considers shows whose deployment-global enrollment policy is `auto`. Unset/default shows are not automated; legacy `never` values are also treated as not enrolled for compatibility. Administrators can change the same enrollment state from the Automation page or the individual show page. The Automation page initially shows the current profile's My Shows whose provider status is `Running`; entering a search reveals any matching show from that profile's full My Shows list regardless of status or whether a future episode is currently known. A separate media-profile override is `auto`, `live`, or `animated`; `auto` classifies animation conservatively from persisted provider show type/genres, while an administrator can override the effective profile without rewriting provider metadata. Global search and download capability switches remain authoritative kill switches; the Torrent automation scheduler enabled state controls automatic execution, and notification choices remain profile-owned.

Runs are serialized/deduplicated per episode with database constraints and eligibility checks. Automatic discovery is for current releases, not historical season backfill: only episodes aired inside the configured retry window are eligible, the default window is 24 hours, and validation hard-caps it at 168 hours (7 days). `no suitable result` is a normal terminal result and is retried with bounded backoff during that window rather than lowering acceptance standards. Episodes marked downloaded in Tally's shared episode state are excluded from automation. Successful automation submissions are tracked separately in immutable run history so they are also not submitted twice unless a later magnet payload rejection explicitly re-opens the episode after backoff.

Immediately before a client side effect, the runner reloads capability settings. If qBittorrent returns an ambiguous error after submission, Tally reconciles against the selected infohash in the Tally category before deciding that the action failed, preventing blind duplicate retries.

`Previous Runs` is the explainability surface. Each run stores immutable episode/show identity, query, settings snapshot, decision-engine version, decision steps, verification outcome, selected release/infohash, and timing. Magnet post-verification is stored as separate durable follow-up state so a run that was originally selected as `High · Unverified` remains historically accurate while later qBittorrent evidence is shown as Pending, Verified, Rejected, or Unavailable. Filtering records include the counts removed by seeders, keyword rules, release-group/uploader allowlists, confidence, MB/minute ranges, unusable transport, and bad-infohash history; shortlisted rows retain provider/uploader, preference signals, and both live-action and animated size-fit scores. The active media score is used in the decision while the inactive score remains debug-only. Credentials, authenticated provider URLs, cookies, and secrets are never stored there. Later `Mark as bad` feedback is appended instead of rewriting the original decision. A bad exact infohash is blocked globally from future automatic selection but remains visible in manual search with a warning. Detailed run history is pruned after the bounded retention period while the small bad-infohash set remains available to prevent repeat loops.

Episode downloaded state is deployment-global because there is one shared media/download environment; watched state remains profile-owned. A manual downloaded toggle therefore changes the episode for every profile that follows the show, while watched/unwatched and watch-history clearing affect only the acting profile. Unreleased episodes cannot be marked watched or downloaded: individual writes reject setting either state to true before release, and bulk season/show updates always operate on the released subset only; clearing stale state remains allowed. Tally keeps a durable episode-to-infohash link for episode-targeted manual and automated submissions. On each enabled Torrent automation run, it marks a released linked episode downloaded once the Tally-category torrent reaches the configured completion percentage (100% by default); submission alone never marks it. This supports external cleanup services that remove a completed torrent before Tally observes 100%. Schema migration promotes an episode to globally downloaded when any legacy profile had previously marked it downloaded. The Downloads page still reflects client-reported torrent state; media-import/renaming lifecycle management remains out of scope.

## Activity, logs, and notifications

Logs are the complete operational history appropriate to the current profile/administrator scope. Bell notifications are intentionally more selective and configurable so routine user-initiated saves do not become noise.

Activity records must not contain credentials. Notification delivery uses durable outbox/state where required and reloads authoritative settings before sending. Ambiguous or failed external deliveries must be observable without silently duplicating sends.

Torrent automation is global, but notification delivery remains profile-scoped. A shared torrent decision must not be duplicated merely because multiple profiles follow the same show.

## Backups and restore

Backup creation follows a pipeline: snapshot durable state, collect durable files, write the archive, verify it, publish it, and apply retention. The backup directory is the archive inventory source of truth; valid manually copied archives can be discovered without separate registration metadata.

Caches and environment-provided secrets are excluded. UI-managed credentials, automation settings, run state, episode-to-infohash download tracking, per-show automation enrollment, global episode downloaded state, per-show media-profile overrides, and bad-infohash feedback are durable application state and belong in protected backups.

Restore extracts into staging, validates archive paths/sizes/checksums, validates and upgrades the staged database when compatible, prepares durable files, and only then applies database state transactionally. A failed restore must leave the running state usable. Relational restore tests must account for foreign-key cascades and insertion/deletion ordering.

## Secrets and settings

Infrastructure configuration remains environment-owned. User/operator-managed integrations and schedules are stored in SQLite and applied without process restart where supported.

Secrets are revealed only in explicitly authorized settings views. General APIs, logs, errors, notifications, telemetry, activity records, automation history, and decision snapshots must not echo them. When editing a connection, an intentionally blank secret field means retain the saved secret unless the operation explicitly requests removal/replacement.

## Working on a change

Start from the domain entry point and matching tests. Preserve API contracts, transaction boundaries, authorization, provider-coordinator usage, localization, and existing UX unless the task explicitly changes them.

Use one outer `.page` container for normal pages and the shared page-header/navigation patterns rather than route-specific layout workarounds. Keep accessibility labels stable enough for both users and automated browser tests.

When a bug reveals a reusable engineering principle, capture the generalized lesson in `LESSONS.md`. Keep incident-specific history in Git rather than expanding architecture or roadmap files with dated narratives.

Validation expectations are defined in `VALIDATION.md`.
