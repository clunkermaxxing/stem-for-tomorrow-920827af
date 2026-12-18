# Testable

**Plan a fair test before you collect data.**

Testable is a dependency-free, offline fair-test planner for student experiments. Enter a question, two conditions, a measurable outcome, the standard deviation (SD), the smallest difference worth detecting, and whether the test uses independent groups or a paired design. The app returns:

- observations per condition and the total sample size, using the formula for the chosen design;
- an operational hypothesis and a decision rule written before data collection;
- the standard-error arithmetic and a worked interval at the planned sample size;
- six design-specific validity checks;
- an optional biggest-threat field that travels with the plan;
- a share link that encodes the plan in the URL fragment;
- an A4 print stylesheet that lays out the card without the form or export controls.

It is a planning instrument, not an analysis tool. It never receives observations, computes p-values from student data, gives advice, or calls an external API.

## Run it

Requires Node.js 24 or newer. There are no dependencies and no install step.

```bash
node server.mjs
# Testable listening on http://0.0.0.0:4173
```

Open `http://localhost:4173`. The server binds all interfaces by default so a container host can reach it.

Environment names:

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `PORT` | No | `4173` | HTTP port. Invalid values fall back to 4173. |
| `HOST` | No | `0.0.0.0` | Bind address. Keep `0.0.0.0` for hosted deployment. |
| `DATA_DIR` | No | unused | The server is stateless and writes no plans. If server state is ever added, it must live under `DATA_DIR` (with a `/tmp` fallback for tests), never in the read-only project tree. |

No credentials, API keys, database, or account are required. The app also works when `index.html`, `styles.css`, `app.js`, `logic.mjs`, and `form-state.mjs` are served as static assets by any read-only host; the included server adds the security headers and `/healthz`. Opening `index.html` directly from the filesystem is not supported because browsers block module imports on `file://`.

```bash
PORT=4173 HOST=0.0.0.0 node server.mjs
```

Check the server contract without a browser:

```bash
curl -s http://localhost:4173/healthz
# {
#   "status": "ok",
#   "service": "testable",
#   "network": "disabled",
#   "serverState": "none",
#   "adapters": []
# }
```

The app needs no data directory, database, or key. If a future version stores server-side state, it must live under `DATA_DIR`, fall back to a temporary directory in tests, and never write into the read-only project tree.

## Tests

```bash
npm run check   # node --check over the server, logic, app, and tests
npm test        # node --test
```

Run one suite while iterating:

```bash
node --test logic.test.mjs
node --test form-state.test.mjs
node --test server.test.mjs
node --test page.test.mjs
```

The tests are dependency-free, require no provider keys, and make no requests to GitHub, Discord, Devpost, or Open-Meteo. `server.test.mjs` uses only a temporary loopback server.

## What is implemented

| Area | Behaviour |
| --- | --- |
| Design | Explicit independent-groups or paired/repeated-measures choice. The formula, hypothesis, decision rule, assumption note, and first validity check change with the design. The three built-in examples are labelled `groups`, `groups`, and `paired`. |
| Sample size | Independent groups: `n = 2 × (z0.975 + z0.80)² × (SD ÷ delta)²`. Paired: `n = (z0.975 + z0.80)² × (SD of differences ÷ delta)²`. Two-sided 95% confidence and 80% power. Known independent values: 16, 63, 4. Known paired values: 8 pairs, 32 pairs, a floored 3. |
| Clamping | Plans are capped at 200 and floored at 3 per condition, with the raw formula value preserved. A capped plan is described as `underpowered` for the target; a floored plan is described as meeting or exceeding 80% power. |
| Validation | Required text, minimum question length, distinct conditions, a valid design, positive finite decimal numbers, upper bounds, and no `NaN`/`Infinity`. Errors appear inline, in an error summary, and are announced. After the first build attempt, edits revalidate the whole form; a field loses its error only when it becomes valid. |
| Decision rule | Claims support only when the observed difference reaches the target and the 95% interval excludes zero; otherwise the result is `inconclusive`, never "no effect". The card gives `SE = sqrt(sA²/nA + sB²/nB)` for independent groups or `SE = s_diff/sqrt(n)` for paired data, plus `difference ± 1.96 × SE` and a worked illustration at the planned n. |
| Threat field | Optional "biggest threat to validity", limited to 200 characters. It appears on the card, in print, in the plain-text export, and in the share link. An empty value is shown as a prompt, not invented. |
| Share and storage | Versioned, allowlisted base64url JSON in `#p=` (schema v3; v1/v2 links open with safe defaults). Malformed, oversized, wrong-version, missing-field, and prototype-shaped payloads are rejected. The last plan is optionally saved in `localStorage`; a blocked or full store falls back to memory with a visible warning. Reset clears both. |
| Export | A4 print stylesheet (form, exports, and navigation removed), copy share link, and copy plain text. If the clipboard is denied, a selectable textarea appears and the app does not claim a copy it did not make. Whether a long plan fits on one page is a manual print check, not an automated claim. |
| Accessibility | Skip link, landmarks, one `h1`, labelled fields, `aria-required`, `aria-describedby`, inline errors plus a summary, `aria-live` result announcements, 44px minimum controls, visible `:focus-visible` outlines, native disclosure elements, reduced-motion handling, and print styles. |
| Server | Read-only static server, `GET`/`HEAD` only, all interfaces, traversal and dotfile rejection, `nosniff`, no-referrer, a restrictive permissions policy, and a deny-by-default CSP. |

The result card is a planning estimate. The only table is calculated from the student's inputs; there are no simulated findings or fake charts.

## Adapters and offline behaviour

The deployment's provisioned adapter list is **empty**. Therefore this build integrates no adapters:

- no `/__observer/api/weather` call;
- no `/__observer/api/github` call;
- no direct Open-Meteo or GitHub request;
- no placeholder "live" values.

This is deliberate. The hosted judging environment has no outbound network, and live context could be mistaken for experimental evidence. The setup screen states that no adapter was provisioned and that the planner never needs one.

The server sends `connect-src 'none'`, which blocks every browser `fetch`, including a same-origin route. To add an adapter later:

1. Provision it in the host and confirm egress in the target environment.
2. Either change `connect-src 'none'` to `connect-src 'self'` for that route, or render the data into the page on the server.
3. Keep the key in server environment variables. Never put it in HTML, JavaScript, a share link, or a prompt.
4. Stay within 30 calls per event per adapter per hour.
5. Show the source, units, and fetch time, and label a value "live" only when it is. Show an unavailable state on failure; never invent values.
6. Keep live context outside the protocol card. A forecast is not an observation.

Documentation consulted for a future adapter (not called by this code):

- Open-Meteo: <https://open-meteo.com/en/docs> — current `temperature_2m` and `precipitation`; the free tier is noncommercial and requires attribution to Open-Meteo.
- GitHub REST: <https://docs.github.com/en/rest/repos/repos#get-a-repository> — public repository metadata including name, description, stars, language, and open issues.

## Verification status

### Automated coverage

`logic.test.mjs` covers known sample-size values for both designs, monotonicity, caps and floors, validation, warning codes, design-specific wording, conditional power text, the interval method, the planning table (including the inserted current row), v1/v2/v3 share-link compatibility, malformed links, and prototype-shaped payloads.

`form-state.test.mjs` covers edit-time revalidation: a still-invalid field keeps its error, a field that becomes valid loses only its own error, and a valid form reports the ready message.

`server.test.mjs` covers the planner page, the rendered about page, security headers and CSP, JavaScript content types, `/healthz`, `HEAD`, `405`, `404`, traversal and dotfile rejection, and port parsing.

`page.test.mjs` covers static wiring without a browser: element IDs, labels, ARIA references, remote-asset absence, network APIs, the empty adapter disclosure, the design selector, the interval block, the CSP setup path, the about page, the server contract, and the documented commands.

The four suites contain 54 `node:test` cases. The most recent recorded run passed all 54 with no failures and no skips. That record describes one run of the repository, not a live one; re-run `npm run check` and `npm test` to confirm on your machine.

### Browser checks still required

- Chromium at 1440×900 and 360×800: complete journey, no horizontal scroll.
- Keyboard-only: skip link, tab order, visible focus, error focus, copy and print controls.
- 200% zoom and 320px width.
- `prefers-reduced-motion: reduce`.
- Print preview: no navigation, form, or export chrome; confirm the card fits one A4 page with a short threat, a long threat, and a paired plan, and adjust the print rules if it spills.
- Clipboard denied: selectable fallback and no false "copied" message.
- `localStorage` denied or full: visible memory-only warning.
- Screen-reader pass over the error summary, result, warnings, and live status.
- Reopen a share link, including a paired plan and the optional threat; damage the fragment and confirm recovery. Open a v2 link and confirm it defaults to independent groups.
- Build one independent and one paired plan; confirm the sample size, hypothesis, decision rule, first validity check, table unit, and interval method change.
- Confirm capped plans say `underpowered`, not "80% power", and floored plans say the minimum meets or exceeds the target.
- Check `about.html` at 360px and 1440px.

The visual direction is a field notebook: warm paper, dark ink, one safety-orange signal for the primary action and decision rule, serif headings, and monospaced numerals. No webfonts, remote images, frameworks, or third-party runtime code are used.

## Limitations

- Planning only. The app never receives observations, so it cannot calculate a real p-value or confidence interval from collected data.
- The formulas use a normal approximation, assume similar variation, independent observations (or independent pairs), and an approximately normal outcome or difference. Small samples are flagged as rough.
- The 200 cap can make a requested plan underpowered. The card says so; it does not silently claim 80% power.
- The threat field is free text and is not checked for quality. The six-item checklist is fixed, not adaptive.
- No accounts, class rosters, peer replication, cloud sync, PDF library, or AI tutor.
- Browser storage can be cleared. The share link is the durable copy. The link contains the plan fields, so do not enter private information.
- No live weather, GitHub, analytics, advertising, or runtime AI features.

## Attribution and AI use

Built with AI assistance (DeepSeek V4.1 Flash). The event permits AI-assisted development with disclosure, and that assistance is disclosed here and on the verification page. The runtime uses no external code, copied assets, or AI.

The design direction was informed by public references for data visualisation, structured artifact cards, CSS layout, form semantics, and type scale. No reference assets were copied. Open-Meteo and GitHub API documentation were consulted only to evaluate a possible future adapter; neither service is called by this build.

## License

MIT. See [LICENSE](./LICENSE). The rendered explanation of the maths, designs, offline behaviour, and verification status is [about.html](./about.html).
