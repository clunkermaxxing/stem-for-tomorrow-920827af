# Testable

**Plan a fair test before you collect data.**

Testable is a zero-API, offline-first fair-test planner for student experiments. You enter a question, two conditions, a measurable outcome, the typical variation, and the smallest difference worth detecting. It returns:

- observations per condition and the total sample size, using a stated two-sample formula;
- an operational hypothesis and a decision rule written before data collection;
- six validity checks;
- an optional biggest-threat field that travels with the plan;
- a share link that encodes the plan in the URL fragment;
- a one-page printable protocol card.

It does **not** collect results, compute p-values, give advice, or call any API. It is a planning instrument, not an analysis tool.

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
node --test server.test.mjs
node --test page.test.mjs
```

The suite has no provider keys, makes no external requests, and does not touch GitHub, Discord, Devpost, or Open-Meteo.

## What is implemented

| Area | Implementation |
| --- | --- |
| Sample size | Two-sample comparison of means, two-sided 95% confidence, 80% power: `n = 2 * (z0.975 + z0.80)^2 * (sigma / delta)^2`, clamped to 3–200 per condition with the raw value preserved. Known checks: 16 per condition when `delta = sigma`, 63 when `delta = 0.5 sigma`, 4 when `delta = 2 sigma`. |
| Validation | Required text, minimum question length, distinct conditions, positive finite numbers, decimal strings only, upper bounds, no `NaN`/`Infinity`. Errors are inline, linked from an error summary, and announced. |
| Decision rule | Generated from the validated plan. Claims support only when the observed difference reaches the target and the 95% interval excludes zero; otherwise the result is `inconclusive`, never “no effect”. |
| Threat field | Optional “biggest threat to validity”, normalized and limited to 200 characters. It appears on the card, in the plain-text export, in print, and in the share link. An empty value is shown as a prompt, not invented for the student. |
| Warnings | Cap at 200, floor at 3, target difference above 4× variation, target below 0.1× variation. |
| Share link | Versioned, allowlisted base64url JSON in `#p=`. Version 2 carries the optional threat; version 1 links still open with an empty threat. Malformed, oversized, wrong-version, missing-field, and prototype-shaped payloads are rejected. The app remains usable after a bad link. |
| Persistence | URL fragment plus `localStorage` (`testable.plan.v1`). A blocked or full store falls back to memory with a visible warning. Reset clears the saved plan and the hash. |
| Export | Native print (one A4 protocol card), copy share link, copy plain text. Clipboard denial reveals a selectable textarea and does not claim success. |
| Offline home screen | “Setup check: Ready · no credentials.” No accounts or keys are required. Optional adapters are explicitly absent, not stubbed. |
| Server | Read-only static server, `GET`/`HEAD` only, `0.0.0.0`, path traversal and dotfile rejection, `nosniff`, no-referrer, permissions policy, and `default-src 'none'` / `connect-src 'none'` CSP. |

### Deliberate limits

- Planning only. The app never receives observations.
- Equal-variation normal approximation. The card says so; small samples are flagged.
- No accounts, class rosters, peer replication, cloud sync, PDF library, or AI tutor.
- No server-side plan store. Plans live in the browser and the share link.
- The validity section is a fixed six-item checklist plus the student-written optional threat. The threat is free text and is not checked for quality; the checklist still forces randomization, constraining, blinding, one change, a measurement pilot, and a pre-data change-of-mind note.

## Offline and credential behavior

The page makes **zero** cross-origin requests. It has no `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, remote fonts, remote images, analytics, or cookies. The included server sends:

```text
Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self';
  img-src 'self' data:; connect-src 'none'; ...; form-action 'none'
```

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
2. Put the call behind a same-origin server route; the browser's CSP deliberately blocks `connect-src`.
3. Keep the key in server environment variables. Never put it in HTML, JS, a share link, or a prompt.
4. Cap calls and cache within the 30-per-event-per-adapter-per-hour budget.
5. Show source, fetch time, units, and a clear “live” label only when the response is live. On failure, show an honest unavailable state; never substitute invented values.
6. Keep live context outside the protocol card. A weather forecast is not an experimental observation.
7. If server state is ever added, store it under `process.env.DATA_DIR` with `/tmp` fallback for tests. The current server is stateless and writes nothing.

## State and privacy

- No account, email, name, school, or location is requested.
- The plan is encoded in the URL fragment and optionally in `localStorage`.
- Plans saved before the threat field existed still restore; a missing threat becomes an empty string, and the card shows the prompt.
- The server does not persist plans. `DATA_DIR` is intentionally unused; the process can run from a read-only project tree.
- Reset removes the local copy and the fragment.
- The plain-text export and print card are generated locally.
- The share link contains only the plan fields. Treat it as shareable by design; do not put private information in the question, condition, or threat fields.
- No credentials, tokens, or private data are present in this repository.

## Verification status

### Automated tests (authored)

`logic.test.mjs` covers:

- known sample-size values and monotonicity;
- caps, floors, and invalid numbers;
- required fields, distinct conditions, length limits, decimal parsing;
- warning codes for large/tiny targets;
- decision-rule, hypothesis, assumption, and checklist text;
- planning-table values, including the 252 → 200 cap;
- share-link round-trip with Unicode;
- optional threat trimming, bounds, v1 compatibility, and protocol output;
- malformed, oversized, wrong-version, missing-field, and prototype-shaped links;
- strict decimal parsing and deterministic number formatting.

`server.test.mjs` covers:

- the planner page, security headers, and CSP;
- JavaScript content type for `logic.mjs`;
- `/healthz` reporting `network: disabled`, `serverState: none`, `adapters: []`;
- `HEAD`, `405` with `Allow`, and plain `404`;
- dotfile, `node_modules`, and traversal rejection;
- port parsing and fallback.

`page.test.mjs` covers the static wiring without a browser:

- every `getElementById` target exists and IDs are unique;
- every form control has a label and all `aria-describedby` / `aria-labelledby` targets resolve;
- no remote scripts, styles, fonts, images, inline handlers, or network APIs;
- the offline setup screen names the empty adapter list;
- `0.0.0.0`, `PORT`, CSP, and no filesystem writes in `server.mjs`;
- print, narrow-viewport, focus-visible, and reduced-motion CSS;
- package scripts and the documented commands.

**Not executed in this build session:** the session had no shell or browser. All three suites above were authored but not run here, and the Chromium checks below were not run. Run `npm test` and the browser checks before claiming a green build.

### Browser checks still required

- Chromium desktop 1440×900 and mobile 360×800: full journey, no horizontal scroll.
- Keyboard-only: skip link, tab order, visible focus, error focus, copy and print buttons.
- 200% zoom and 320px width.
- `prefers-reduced-motion: reduce`.
- Print preview: one A4 page, no navigation, form, or export chrome.
- Clipboard denied: selectable fallback, no false “copied” message.
- `localStorage` denied or full: visible memory-only warning.
- Screen-reader pass over the error summary, result, warnings, and live status.
- Reopen a share link and confirm the plan restores, including the optional threat; damage the fragment and confirm recovery.
- Threat field: empty, filled, and 200-character values; confirm the card, print preview, and plain-text export agree.

## Math notes

For a two-sample comparison of means with equal variance:

```text
n per condition = 2 * (z_(1-alpha/2) + z_power)^2 * (sigma / delta)^2
```

- `alpha = 0.05` two-sided → `z = 1.959963984540054`
- power `0.80` → `z = 0.8416212335729143`
- `sigma` is the typical variation in the outcome, in the outcome's unit.
- `delta` is the smallest difference worth detecting, in the same unit.
- The formula is a planning target, not a guarantee. It assumes independent observations, similar variation in both conditions, and an approximately normal outcome (or enough observations for the normal approximation). The card states this.
- The planner caps at 200 per condition and floors at 3. The raw formula value is still shown in warnings and the cap note.
- The build deliberately targets the science/mathematics and social-impact framing. It does not claim an AI or live-data feature.

## Design references and decisions

The supplied design library was not available in this workspace, so these are **catalog-entry references, not rendered inspections**. No reference assets were copied. The implementation is original.

| Source | Observed / supplied cue | Decision in this build | Inspection status |
| --- | --- | --- | --- |
| <https://developer.dynatrace.com/design/data-visualizations/> | Data visualization guidance organized by task and chart category. | Used a directly labeled, four-row table instead of a chart. Four ratios do not justify chart precision, and a table is easier to read at 360px. | Catalog entry only. |
| <https://beautifului.dev> | Structured approval cards, task rows, explicit assumptions. | Protocol card with sections, status chips, a decision block, and a stated-assumptions line. No AI features claimed. | Catalog entry only. |
| <https://good-css.com> | Labeled CSS specimens; modern layout techniques. | `clamp()` for the display type scale; grid for the two-column layout and form pairs; no framework. | Catalog entry only. |
| <https://tabler.io/icons> | Consistent stroke icons with size/color controls. | No icon dependency. The only mark is a CSS check in the setup strip; icons would add bytes without adding meaning. | Catalog entry only. |
| <https://fonts.google.com/specimen/Valley+Sans> | Type-scale and contrast reference. | No webfont request. System serif for headings, system sans for body, tabular monospace for numbers; documented substitution. | Catalog entry only. |
| <https://ui.shadcn.com> | Form-field anatomy: label, hint, error adjacency, disabled semantics. | Native HTML fields with explicit labels, hints, `aria-describedby`, `aria-invalid`, and an error summary. No React or Tailwind. | Catalog entry only. |
| <https://21st.dev> | Searchable component registry / copy-paste framing. | Rejected as a dependency source; the runtime is dependency-free and the app is one screen. | Catalog entry only. |
| <https://reactbits.dev> | Animated components in a dark gallery. | Rejected: animation is limited to 140ms state transitions and is disabled under reduced motion. | Catalog entry only. |

Visual direction: field notebook, not SaaS dashboard. Warm paper, near-black ink, one safety-orange signal for the primary action and decision rule, a serif display face, monospace labels and numerals, ruled/dashed dividers, and generous whitespace. No glassmorphism, gradient hero, animated counters, or remote assets.

Accessibility decisions: skip link, landmark structure, one `h1`, labeled fields, `aria-required`, `aria-describedby`, inline errors plus an error summary, `aria-live` status for build results, 44px minimum controls, visible `:focus-visible` outlines, reduced-motion handling, and print styles.

Unresolved design questions:

- Does the single safety-orange signal read as an error state in the validity checklist? The counters use orange, not red; test with students before changing it.
- Is the reading level right for ages 13–18, or should the copy assume university students? The current copy avoids jargon but keeps statistical terms.
- Does the four-row planning table communicate more honestly than a chart, or does it feel too plain for a 20% presentation score? The table is the deliberate choice until a user test says otherwise.

## AI / tool disclosure

This project was built with AI assistance (DeepSeek V4.1 Flash). The event permits AI-assisted development with disclosure. The build uses no other external code, no copied assets, and no runtime AI. If the project is submitted, disclose this assistance in the submission's Acknowledgments field, along with the design references above and the official API docs consulted.

## License

MIT. See [LICENSE](./LICENSE).
