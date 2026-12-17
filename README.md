# Testable

**Plan a fair test before you collect data.**

Testable is a zero-API, offline-first fair-test planner for student experiments. You enter a question, two conditions, a measurable outcome, the standard deviation (SD), the smallest difference worth detecting, and whether the conditions use independent groups or a paired design. It returns:

- observations per condition and the total sample size, using the formula for the chosen design;
- an operational hypothesis and a decision rule written before data collection;
- the interval arithmetic needed to check that rule, with a worked illustration at the planned n;
- six design-specific validity checks;
- an optional biggest-threat field that travels with the plan;
- a share link that encodes the plan in the URL fragment;
- a one-page printable protocol card.

It does **not** collect results, compute p-values from student data, give advice, or call any API. It is a planning instrument, not an analysis tool.

This repository is the build candidate for STEM For Tomorrow 2026, derived from the five-day prototype. It is deliberately small, dependency-free, and honest about what is and is not verified.

## Run it

Requirements: Node 24 or newer. No install step, no dependencies.

```bash
node server.mjs
# Testable listening on http://0.0.0.0:4173
```

Open `http://localhost:4173`. The server binds `0.0.0.0` by default so a container host can reach it. Override with `PORT` and `HOST`:

```bash
PORT=4173 HOST=0.0.0.0 node server.mjs
```

The app is also plain static files (`index.html`, `styles.css`, `app.js`, `logic.mjs`). Serving the project root with any static file server works, but the included `server.mjs` adds the deny-by-default CSP and the `/healthz` endpoint.

Tests:

```bash
npm run check   # node --check syntax pass over server, logic, app, and tests
npm test        # equivalent to: node --test
```

Run one suite while iterating:

```bash
node --test logic.test.mjs
node --test form-state.test.mjs
node --test server.test.mjs
node --test page.test.mjs
```

The suite has no provider keys, makes no external requests, and does not touch GitHub, Discord, Devpost, or Open-Meteo.

## What is implemented

| Area | Implementation |
| --- | --- |
| Design | Explicit choice between independent groups and a paired / repeated-measures design. The formula, hypothesis, decision rule, assumption note, and first validity check all change with the choice. The three examples are labelled `groups`, `groups`, and `paired`. |
| Sample size | Independent groups: `n = 2 * (z0.975 + z0.80)^2 * (SD / delta)^2`. Paired: `n = (z0.975 + z0.80)^2 * (SD of differences / delta)^2`. Both use two-sided 95% confidence and 80% power and are clamped to 3–200 per condition with the raw value preserved. Known independent checks: 16, 63, 4. Known paired checks: 8 pairs, 32 pairs, a floored 3. |
| Validation | Required text, minimum question length, distinct conditions, a known design, positive finite numbers, decimal strings only, upper bounds, no `NaN`/`Infinity`. Errors are inline, linked from an error summary, and announced. After the first build attempt, every edit revalidates the whole form; a field only loses its error when it is actually valid. |
| Decision rule and method | Generated from the validated plan and the design. Claims support only when the observed difference reaches the target and the 95% interval excludes zero; otherwise the result is `inconclusive`, never “no effect”. The card also states `SE` and `difference ± 1.96 × SE`, then shows a worked interval at the planned n so the student can execute the rule without a calculator built into the app. |
| Threat field | Optional “biggest threat to validity”, normalized and limited to 200 characters. It appears on the card, in the plain-text export, in print, and in the share link. An empty value is shown as a prompt, not invented for the student. |
| Warnings | Cap at 200, floor at 3, target difference above 4× variation, target below 0.1× variation. |
| Share link | Versioned, allowlisted base64url JSON in `#p=`. Version 3 carries the design and threat; version 2 links open with the independent-groups default, and version 1 links open with an empty threat and the same default. Malformed, oversized, wrong-version, missing-field, unknown-design, and prototype-shaped payloads are rejected. The app remains usable after a bad link. |
| Persistence | URL fragment plus `localStorage` (`testable.plan.v1`). A blocked or full store falls back to memory with a visible warning. Reset clears the saved plan and the hash. |
| Export | Native print (one A4 protocol card), copy share link, copy plain text. Clipboard denial reveals a selectable textarea and does not claim success. |
| Result preview & states | The empty card previews the three outputs instead of drawing loading-style skeleton rules. Example chips expose an `aria-pressed` selected state that clears on edit or reset. Disclosures use a CSS chevron so the expand/collapse affordance is visible. The mobile header keeps an “Offline” label below 420px. |
| Offline home screen | “Setup check: Ready · no credentials.” No accounts or keys are required. Optional adapters are explicitly absent, not stubbed. |
| Server | Read-only static server, `GET`/`HEAD` only, `0.0.0.0`, path traversal and dotfile rejection, `nosniff`, no-referrer, permissions policy, and `default-src 'none'` / `connect-src 'none'` CSP. |

### Deliberate limits

- Planning only. The app never receives observations. The interval method is a formula and a worked illustration, not an analysis of collected data.
- Normal approximation with similar variation. The card says so; small samples are flagged.
- No accounts, class rosters, peer replication, cloud sync, PDF library, or AI tutor.
- No server-side plan store. Plans live in the browser and the share link.
- The validity section is a fixed six-item checklist plus the student-written optional threat. The first check is random assignment for independent groups and randomized order/counterbalancing for a paired design. The threat is free text and is not checked for quality; the checklist still forces assignment or order control, constraining, blinding, one change, a measurement pilot, and a pre-data change-of-mind note.
- A capped plan is explicitly underpowered. A floored plan explicitly meets or exceeds the target. Neither case repeats a bare “80% power” claim.

## Offline and credential behavior

The page makes **zero** cross-origin requests. It has no `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, remote fonts, remote images, analytics, or cookies. The included server sends:

```text
Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self';
  img-src 'self' data:; connect-src 'none'; ...; form-action 'none'
```

`connect-src 'none'` blocks every browser `fetch`, including a same-origin route. That is intentional for this build because no adapter is provisioned. It also means the setup copy cannot say “put it behind a same-origin route” without a CSP change; the disclosure and the steps below now say that explicitly.

The setup screen is the honest “offline home screen”: **no credentials are required**. If a weather or GitHub adapter is missing, the app does not show a disabled widget with fake values. It states that no adapter was provisioned and that the core planner never needs one. The `details` disclosure includes the setup path for adding one later.

### Provisioned adapters

The deployment's provisioned adapter list is **empty**. Therefore this build integrates **no adapters**:

- no `/__observer/api/weather` call;
- no `/__observer/api/github` call;
- no direct Open-Meteo or GitHub call;
- no placeholder “live” numbers.

This is a product decision, not a missing-key error. The event's hosted judging environment has no outbound network. A live-data core would fail there, and a forecast placed beside a student protocol could be mistaken for experimental evidence.

### Official API docs checked

The endpoints were checked to decide whether they belonged in this build. They are documented here so a future live integration can be built honestly; they are **not** called by this code.

| Service | Official reference | Relevant fields / terms | Status here |
| --- | --- | --- | --- |
| Open-Meteo | <https://open-meteo.com/en/docs> | Current `temperature_2m` and `precipitation`; `GET /v1/forecast`; free tier is non-commercial; attribution to Open-Meteo is required. | Not integrated. Not provisioned. |
| GitHub | <https://docs.github.com/en/rest/repos/repos#get-a-repository> | `GET /repos/{owner}/{repo}` returns public metadata including `name`, `description`, `stargazers_count`, `language`, `open_issues_count`; unauthenticated requests are rate-limited; an optional token raises limits. | Not integrated. Not provisioned. |

Host-provided proxy routes from the event catalog (`GET /__observer/api/weather?latitude=…&longitude=…` and `GET /__observer/api/github?owner=…&repo=…`) were also not used because no adapter was provisioned. The weather route is documented to return current `temperature_2m` and `precipitation`; the GitHub route is documented to return public repository metadata. Neither response is fabricated or cached in this build.

### If an adapter is added later

1. Provision it in the host and confirm egress in the target environment.
2. Either change `connect-src 'none'` to `connect-src 'self'` for the one same-origin route, or render the data into the page on the server. With the current policy the browser blocks a same-origin `fetch` too, so a route alone is not enough.
3. Keep the key in server environment variables. Never put it in HTML, JS, a share link, or a prompt.
4. Cap calls and cache within the 30-per-event-per-adapter-per-hour budget.
5. Show source, fetch time, units, and a clear “live” label only when the response is live. On failure, show an honest unavailable state; never substitute invented values.
6. Keep live context outside the protocol card. A weather forecast is not an experimental observation.
7. If server state is ever added, store it under `process.env.DATA_DIR` with `/tmp` fallback for tests. The current server is stateless and writes nothing.

## State and privacy

- No account, email, name, school, or location is requested.
- The plan is encoded in the URL fragment and optionally in `localStorage`.
- Plans saved before the threat field existed still restore; a missing threat becomes an empty string, and the card shows the prompt.
- Plans saved before the design field existed restore as independent groups. The share-link decoder applies the same default for versions 1 and 2.
- The server does not persist plans. `DATA_DIR` is intentionally unused; the process can run from a read-only project tree.
- Reset removes the local copy and the fragment.
- The plain-text export and print card are generated locally.
- The share link contains only the plan fields. Treat it as shareable by design; do not put private information in the question, condition, or threat fields.
- No credentials, tokens, or private data are present in this repository.

## Verification status

### Automated tests (authored)

`logic.test.mjs` covers:

- known independent and paired sample-size values and monotonicity;
- caps, floors, invalid numbers, and an unknown design;
- required fields, distinct conditions, a known design, length limits, decimal parsing;
- warning codes for large/tiny targets;
- design-specific decision-rule, hypothesis, assumption, checklist, and interval-method text;
- conditional inputs lines that say `underpowered` when capped and `≥80%` when floored;
- planning-table values, the 252 → 200 cap, and the inserted current-ratio row;
- share-link round-trip with Unicode and a paired design;
- optional threat trimming, bounds, v1/v2 compatibility, and protocol output;
- malformed, oversized, wrong-version, missing-design, bad-design, missing-field, and prototype-shaped links;
- strict decimal parsing and deterministic number formatting.

`form-state.test.mjs` covers the edit-time validation rule: a whitespace-only or still-too-short question keeps its error, only a field that became valid loses its error, and a valid form reports the ready message.

`server.test.mjs` covers:

- the planner page, the rendered about page, security headers, and CSP;
- JavaScript content type for `logic.mjs`;
- `/healthz` reporting `network: disabled`, `serverState: none`, `adapters: []`;
- `HEAD`, `405` with `Allow`, and plain `404`;
- dotfile, `node_modules`, and traversal rejection;
- port parsing and fallback.

`page.test.mjs` covers the static wiring without a browser:

- every `getElementById` target exists and IDs are unique;
- every form control has a label and all `aria-describedby` / `aria-labelledby` targets resolve;
- no remote scripts, styles, fonts, images, inline handlers, or network APIs;
- the offline setup screen names the empty adapter list and the actual `connect-src` change needed for a future adapter;
- the design selector, SD wording, interval-method block, and rendered about page are present;
- `0.0.0.0`, `PORT`, CSP, and no filesystem writes in `server.mjs`;
- print, narrow-viewport, focus-visible, and reduced-motion CSS;
- disclosure chevron, `aria-pressed` example state, empty preview, short mobile status label, result-panel top rule, and the visible table marker;
- package scripts and the documented commands.

**Not executed in this repair session:** the session had no shell or browser. All four suites above were authored or updated but not run here, and the Chromium checks below were not run. The supplied desktop and mobile renders are of the **pre-polish** state; they were inspected for defects, but the changed spacing, chevron, pressed chip, empty preview, mobile header, design selector, and interval block have not been rendered. Run `npm test` and the browser checks before claiming a green build.

### Browser checks still required

- Chromium desktop 1440×900 and mobile 360×800: full journey, no horizontal scroll.
- Keyboard-only: skip link, tab order, visible focus, error focus, copy and print buttons.
- 200% zoom and 320px width.
- `prefers-reduced-motion: reduce`.
- Print preview: one A4 page, no navigation, form, or export chrome; confirm the “Your plan” marker is absent.
- Clipboard denied: selectable fallback, no false “copied” message.
- `localStorage` denied or full: visible memory-only warning.
- Screen-reader pass over the error summary, result, warnings, and live status.
- Reopen a share link and confirm the plan restores, including the optional threat and the design; damage the fragment and confirm recovery. Open a v2 link and confirm it defaults to independent groups.
- Threat field: empty, filled, and 200-character values; confirm the card, print preview, and plain-text export agree.
- Design: build one independent-groups plan and one paired plan; confirm the sample size, hypothesis, decision rule, first validity check, inputs line, table unit, and interval method all change. Load each example and confirm its chip says `groups` or `paired`.
- Power wording: enter an SD/difference pair that caps at 200 and confirm the card says `underpowered`, not `80% power`. Enter a pair that floors at 3 and confirm it says the minimum meets or exceeds the target.
- Edit-time errors: submit an empty form, type a single space into the question, and confirm the question error and summary item stay visible. Fix the question and confirm only that error clears.
- New polish states: each `summary` shows a chevron and rotates it when open; the loaded example chip shows a selected state and clears after an edit; the empty card shows the three preview rows; the offline label remains visible and readable at 360px and 320px; a built plan scrolls into view on the single-column layout, and the desktop form no longer jumps.
- `about.html` at 360px and 1440px: no horizontal scroll, back links work, and the CSP/adapter explanation is readable without a network connection.

## Math notes

The design selector changes the formula, not just the wording.

Independent groups:

```text
n per condition = 2 * (z_(1-alpha/2) + z_power)^2 * (sigma / delta)^2
```

Paired / repeated measures:

```text
n pairs = (z_(1-alpha/2) + z_power)^2 * (sigma_diff / delta)^2
```

- `alpha = 0.05` two-sided → `z = 1.959963984540054`
- power `0.80` → `z = 0.8416212335729143`
- For independent groups, `sigma` is the SD of the outcome and the card assumes similar SDs in both conditions.
- For a paired design, `sigma_diff` is the SD of the within-pair differences (B minus A), not the SD of the raw outcome.
- `delta` is the smallest difference worth detecting, in the outcome's unit.
- Both formulas are planning targets, not guarantees. They assume an approximately normal outcome or difference (or enough observations for the normal approximation). The card states this.
- The planner caps at 200 per condition and floors at 3. The raw formula value is still shown in warnings and the cap note.
- A capped plan is underpowered for the requested target because it uses fewer observations than the formula asks for. A floored plan uses more than the formula asks for and therefore meets or exceeds the target. The inputs line, assumption note, cap note, protocol text, and live announcement all use this conditional wording.
- The decision rule asks the student to compute `difference ± 1.96 × SE`. The card provides the `SE` formula for the chosen design and a worked interval at the planned n. It does not receive or analyse observations.
- The build deliberately targets the science/mathematics and social-impact framing. It does not claim an AI or live-data feature.

## Reviewer repair pass (17 Dec 2026)

The review findings were addressed in priority order without changing the concept. Each row names the code that resolves it and the check that still needs a browser.

| Priority | Finding | Resolution and code | Remaining manual check |
| --- | --- | --- | --- |
| P0 | Independent-groups formula contradicted the “randomize the order” checklist. | Added `design` to `logic.mjs` validation and share schema v3; `sampleSizePerCondition` now uses the paired formula for `paired`; `buildDecisionRule`, `buildHypothesis`, `buildAssumptionNote`, and `buildValidityChecks` branch on design; `index.html` has a design selector; `app.js` examples are labelled and carry `design`. | Build one plan of each design and compare the card, checklist, table, and share round-trip. |
| P1 | “80% power” was printed even when the plan was capped. | `buildInputsLine` and `buildAssumptionNote` are conditional; `buildProtocolText`, the cap note, and `announceResult` say `underpowered` for a capped plan and `meets or exceeds` for a floored one. | Enter `SD=1, difference=0.05` and `SD=1, difference=3`; confirm neither card makes a bare 80% claim. |
| P1 | The decision rule asked for a confidence interval the app never explained. | `buildCiMethod` states the independent and paired `SE` formulas, the `± 1.96 × SE` interval, and a worked interval at the planned n; `index.html` renders it in `#out-method`; `buildProtocolText` includes it under `HOW TO CHECK THE RULE`. The tool remains planning-only. | Build a plan and check the worked interval arithmetic, including a `lower` prediction and a paired plan. |
| P2 | Errors vanished on any input, even while still invalid. | `form-state.mjs` exposes `afterEdit`; `app.js` revalidates the whole form after the first build attempt and `syncErrors` only removes a field error when that field is valid. `form-state.test.mjs` covers the whitespace and partial-fix cases. | Submit an empty form, type one space, then fix only one field in Chromium; confirm the summary tracks the remaining errors. |
| P2 | The setup copy said to use a same-origin route although `connect-src 'none'` blocks it. | `index.html` and the README now say the policy must become `connect-src 'self'` for that route, or the data must be server-rendered. The no-adapter build keeps `connect-src 'none'`. | None offline; re-check the wording if an adapter is ever added. |
| P2 | The “Your plan” table marker was usually absent. | `buildPlanningTable(sigma, delta, design)` inserts the exact `delta / sigma` row, dedupes it against the fixed ratios, sorts the table, and marks that row `current`; `app.js` uses `row.current`. | Load `Light & seedlings` (ratio 0.5556) and confirm the fifth row is marked. |
| P3 | “Typical variation” was too vague to be a standard deviation. | The label and hints now say SD, explain that about 4 SDs cover most values, give `range ÷ 4`, and tell paired users to enter the SD of within-pair differences; `updateDesignHints` switches the hint with the design. | Read the field at 360px and 1440px with a screen reader. |
| P3 | The clipboard fallback only mentioned desktop keys. | The fallback copy in `index.html` and `app.js` now says to press Ctrl/Cmd+C or long-press and choose Copy on a phone. | Deny clipboard permission on a phone-sized viewport and confirm the message and selected text. |
| P3 | The footer linked to raw Markdown. | Added `about.html`, a rendered, offline explanation; the footer links there and keeps the README as an explicitly labelled plain-text link. `app.js` no longer scrolls the desktop card out of view; it only scrolls on the single-column layout when the card is entirely below the fold. | Inspect `about.html` at 360px and 1440px and confirm the desktop form no longer jumps after a build. |

**Unmet criteria:** no browser was available in this repair session, so the four `node:test` suites were not executed and none of the Chromium checks above were run. The confidence-interval help is a formula plus worked example, not an in-app calculator, by choice: an input for observed means would contradict the “never receives observations” claim. The P3 visual questions (orange-as-error, “Result preview” wording, the 3px rule, table versus chart) still require a render or user test.

## Design references and decisions

The supplied design library was not readable in this workspace, so these are **catalog-entry references, not rendered inspections**. No reference assets were copied. The implementation is original.

| Source | Observed / supplied cue | Decision in this build | Inspection status |
| --- | --- | --- | --- |
| <https://developer.dynatrace.com/design/data-visualizations/> | Data visualization guidance organized by task and chart category. | Kept the directly labeled compact table instead of a chart. The table now inserts the user’s exact ratio as its own row and marks it “Your plan,” so the highlight never relies on color alone and the marker is never missing. A handful of ratios does not justify chart precision, and a table is easier to read at 360px. | Catalog entry only. |
| <https://beautifului.dev> | Structured approval cards, task rows, explicit assumptions. | Protocol card with sections, status chips, a decision block, and a stated-assumptions line. Replaced the empty card’s three skeleton-like rules with a labeled preview of the three outputs, and gave the result panel a 3px ink top rule so it reads as the artifact, not a second form. No AI features claimed. | Catalog entry only. |
| <https://good-css.com> | Labeled CSS specimens; modern layout techniques. | `clamp()` display scale and a calmer vertical rhythm; grid for the two-column layout and form pairs; CSS-drawn chevron for `details`; no framework. | Catalog entry only. |
| <https://tabler.io/icons> | Consistent stroke icons with size/color controls. | No icon dependency. The setup check and disclosure chevron are CSS shapes; icons would add bytes without adding meaning. | Catalog entry only. |
| <https://fonts.google.com/specimen/Valley+Sans> | Type-scale and contrast reference. | No webfont request. System serif for headings, system sans for body, tabular monospace for numbers; label floor raised to 10–11px and placeholder color darkened to clear 4.5:1 on paper. | Catalog entry only, not opened. |
| <https://ui.shadcn.com> | Form-field anatomy: label, hint, error adjacency, disabled/selected semantics. | Native HTML fields with explicit labels, hints, `aria-describedby`, `aria-invalid`, and an error summary. Example chips now expose an `aria-pressed` state; disclosure stays native `details`/`summary` for keyboard semantics. No React or Tailwind. | Catalog entry only. |
| <https://21st.dev> | Searchable component registry / copy-paste framing. | Rejected as a dependency source; the runtime is dependency-free and the app is one screen. | Catalog entry only. |
| <https://reactbits.dev> | Animated components in a dark gallery. | Rejected: motion is limited to 140ms state transitions and is disabled under reduced motion. | Catalog entry only. |

### Polish pass: observed in supplied renders, then changed

Two Chromium renders supplied with the build (desktop about 1366×850 and mobile about 390×840) were inspected. They are **pre-change renders**. Direct observations:

- No disclosure marker appeared on “Optional weather or GitHub data?” or the other `summary` rows. The CSS set `display: flex` on `summary`, which suppresses the native marker in Chromium.
- The three-line H1 at the 5rem ceiling plus the setup strip filled the first desktop viewport; the planner began below the fold at 850px.
- The result panel was numbered `04 · Result` beside `01 · Define`, before steps 02–03 were complete.
- The empty result card used three short rules that read as a loading skeleton.
- The mobile offline pill sat at the right edge, and the stylesheet hid it entirely at 360px.
- The setup tick circle became an orphan above the heading in the one-column mobile layout.

Exact changes made in this pass:

1. **Hero hierarchy.** H1 maximum reduced from 5rem to 4.25rem, line-height 0.98 → 1.0, and the display scale is now one clamp, `clamp(2.4rem, calc(4.6vw + 0.6rem), 4.25rem)`, so width 640→641 no longer jumps between a mobile override and the desktop rule. Max measure 15ch → 17ch, hero padding 64/40 → 48/32 and 32/24 on mobile, eyebrow margin 18 → 14. The promise stays dominant but the panel head enters the first desktop viewport. (good-css `clamp()`; Valley Sans type-scale reference.)
2. **Disclosure affordance.** Added `details > summary::before` chevron with a 140ms rotate on `details[open]`, `list-style: none`, and the WebKit marker removed. This restores a visible state cue without adding an icon library. (good-css technique; Tabler rejected as a dependency.)
3. **Result hierarchy.** The empty card now says `Result preview`, not `04 · Result`; the filled card keeps step 04. Replaced the three skeleton rules with a three-row definition preview (observations, decision rule, validity checks) and added a 3px ink top rule to the result panel. (Beautiful UI structured-artifact anatomy.)
4. **Selection state.** Example chips start `aria-pressed="false"`, the loaded chip becomes `true` with a solid border and check, and the state clears on any edit or reset. This is the missing “which example is in the form?” state. (shadcn/ui control-state anatomy.)
5. **Table labeling.** The current planning-table row now carries a visible `Your plan` marker instead of an `sr-only` suffix; the marker is hidden in print. The row still uses the orange tint as a secondary cue. (Dynatrace: label the data directly.)
6. **Signal discipline.** Validity-check counters changed from orange to neutral ink, so orange is reserved for the primary action, the decision rule, and required markers rather than reading as an error state on every checklist row.
7. **Type floor and contrast.** Labels 9–10.5px → 10–11px, hints 12.5 → 13px, chips 9.5 → 10px, number labels 9 → 10px, table headers 9 → 10px. Placeholder color `#6f766f` → `#636b63`; the old value is about 4.36:1 on `#faf7f0`, below AA for normal text.
8. **Narrow screens.** The masthead keeps an “Offline” label at ≤420px instead of hiding the status at 360px; the dot is now a hollow ring, not a glowing online-style indicator. The setup mark sits beside the heading at ≤640px instead of above it. Share and fallback text fields become 16px on mobile to avoid focus zoom. Table cell padding tightens at ≤640px.
9. **Result reachability.** After a build, the result card scrolls into view whenever its top is outside the top 70% of the viewport, on desktop as well as mobile; reduced motion switches the scroll to `auto`. Previously this only ran under 900px.
10. **Print.** The new table marker is hidden in print; the empty preview is removed with the empty card. Label-size changes are screen-only.

Post-change visual verification was **not** run in this session: there was no shell or browser, so I cannot claim the new chevron, preview, mobile header, or spacing renders correctly. The screenshots above are of the previous state. Run the browser checks below before calling the polish verified.

Visual direction: field notebook, not SaaS dashboard. Warm paper, near-black ink, one safety-orange signal for the primary action and decision rule, a serif display face, monospace labels and numerals, ruled/dashed dividers, and generous whitespace. No glassmorphism, gradient hero, animated counters, or remote assets.

Accessibility decisions: skip link, landmark structure, one `h1`, labeled fields, `aria-required`, `aria-describedby`, inline errors plus an error summary, `aria-live` status for build results, 44px minimum controls, visible `:focus-visible` outlines, native disclosure semantics with a visible chevron, `aria-pressed` example state, reduced-motion handling, and print styles.

Unresolved design questions:

- Does the single safety-orange signal still read as an error state in the validity checklist? The counters are now neutral, which reduces the risk; the focus ring and required markers remain orange. Test with students before changing.
- Is the reading level right for ages 13–18, or should the copy assume university students? The current copy avoids jargon but keeps statistical terms.
- Does the compact planning table, with the inserted current row, communicate more honestly than a chart, or does it feel too plain for a 20% presentation score? The table is the deliberate choice until a user test says otherwise.
- Does the result card’s 3px top rule read as an artifact tab or as unnecessary emphasis? This needs a render.
- Is “Result preview” clearer than “04 · Result” in the empty column, or does it weaken the step sequence? This needs a user test.

## AI / tool disclosure

This project was built with AI assistance (DeepSeek V4.1 Flash). The event permits AI-assisted development with disclosure. The build uses no other external code, no copied assets, and no runtime AI. If the project is submitted, disclose this assistance in the submission's Acknowledgments field, along with the design references above and the official API docs consulted.

## License

MIT. See [LICENSE](./LICENSE).
