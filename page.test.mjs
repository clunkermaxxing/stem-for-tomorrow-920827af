import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

/**
 * Contract tests for the page and server wiring.
 *
 * These do not replace the Chromium journey check; they catch the class of
 * breakage that a browserless environment can still prove: missing element
 * IDs, unlabeled controls, remote assets, network calls, a server that binds
 * the wrong interface, and missing responsive/print/reduced-motion rules.
 */

const root = new URL('./', import.meta.url);
const read = (file) => readFile(new URL(file, root), 'utf8');

const [html, about, app, css, server, readme, pkgText] = await Promise.all([
  read('index.html'),
  read('about.html'),
  read('app.js'),
  read('styles.css'),
  read('server.mjs'),
  read('README.md'),
  read('package.json'),
]);

const pkg = JSON.parse(pkgText);
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
const idSet = new Set(ids);
const literalIds = [...app.matchAll(/getElementById\(\s*['"]([^'"]+)['"]\s*\)/g)].map(
  (match) => match[1],
);

const fieldBlock = app.match(/const FIELD_IDS = \[([\s\S]*?)\];/);
const fieldIds = fieldBlock
  ? [...fieldBlock[1].matchAll(/'([^']+)'/g)].map((match) => match[1])
  : [];

test('every element the app looks up exists once in the page', () => {
  assert.ok(fieldIds.length >= 8, 'FIELD_IDS should be parseable from app.js');

  const missing = [...new Set(literalIds)].filter((id) => !idSet.has(id));
  assert.deepEqual(missing, [], `missing ids: ${missing.join(', ')}`);

  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  assert.deepEqual(
    [...new Set(duplicates)],
    [],
    `duplicate ids: ${[...new Set(duplicates)].join(', ')}`,
  );

  for (const id of fieldIds) {
    assert.ok(idSet.has(id), `field #${id} is missing`);
    assert.ok(idSet.has(`${id}-error`), `error slot #${id}-error is missing`);
  }
});

test('every form control is labelled and every aria reference resolves', () => {
  const labels = new Set(
    [...html.matchAll(/<label\b[^>]*\bfor="([^"]+)"/g)].map((match) => match[1]),
  );

  for (const id of [...fieldIds, 'share-url', 'fallback-text']) {
    assert.ok(labels.has(id), `missing label for #${id}`);
  }

  for (const match of html.matchAll(/aria-describedby="([^"]+)"/g)) {
    for (const token of match[1].split(/\s+/)) {
      assert.ok(idSet.has(token), `aria-describedby points at missing #${token}`);
    }
  }

  for (const match of html.matchAll(/aria-labelledby="([^"]+)"/g)) {
    for (const token of match[1].split(/\s+/)) {
      assert.ok(idSet.has(token), `aria-labelledby points at missing #${token}`);
    }
  }

  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /name="viewport"/);
  assert.match(html, /class="skip-link" href="#main"/);
  assert.match(html, /<main id="main"/);
  assert.match(html, /aria-live="polite"/);
  assert.doesNotMatch(html, /<button\b(?![^>]*\btype=)[^>]*>/i);
});

test('the page loads no remote assets and calls no network API', () => {
  assert.doesNotMatch(html, /(?:src|href)="(?:https?:)?\/\//i);
  assert.doesNotMatch(html, /@import/i);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i);
  assert.doesNotMatch(html, /\sstyle="/i);
  assert.doesNotMatch(
    html,
    /\s(?:onclick|onload|onerror|onsubmit|oninput|onchange|onfocus|onblur|onkeydown|onkeyup|onmouseover|onmouseout|onpointerdown|ontouchstart)=/i,
  );
  assert.doesNotMatch(html, /<(?:img|iframe|object|embed)\b/i);

  assert.doesNotMatch(css, /@import/i);
  assert.doesNotMatch(css, /url\(\s*['"]?(?:https?:)?\/\//i);
  assert.doesNotMatch(css, /@font-face/i);

  assert.doesNotMatch(
    app,
    /\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|sendBeacon/i,
  );
  assert.doesNotMatch(app, /(?:src|href)\s*=\s*['"]https?:/i);
  assert.doesNotMatch(
    app,
    /\.innerHTML\b|\.outerHTML\b|document\.write|insertAdjacentHTML|\beval\s*\(|new Function/,
  );
  assert.doesNotMatch(app, /process\.env|sk-[A-Za-z0-9]|ghp_[A-Za-z0-9]/);
  assert.doesNotMatch(html, /process\.env|sk-[A-Za-z0-9]|ghp_[A-Za-z0-9]/);
});

test('the offline home screen explains the empty adapter list without invented data', () => {
  assert.match(html, /Setup check/);
  assert.match(html, /Ready · no credentials/);
  assert.match(html, /no accounts, keys, or live-data calls/i);
  assert.match(html, /no adapters/i);
  assert.match(html, /not provisioned|not enabled/i);
  assert.match(html, /intentionally absent|not stubbed/i);

  assert.match(readme, /provisioned adapter list is \*\*empty\*\*/i);
  assert.match(readme, /\/__observer\/api\/weather/);
  assert.match(readme, /\/__observer\/api\/github/);

  assert.match(server, /adapters:\s*\[\]/);
  assert.match(server, /network:\s*'disabled'/);
});

test('the design selector, SD wording, method, and CSP setup path are explicit', () => {
  assert.match(html, /id="design"/);
  assert.match(html, /value="independent"/);
  assert.match(html, /value="paired"/);
  assert.match(html, /Different people or units in each condition/);
  assert.match(html, /Same people or units in both conditions/);
  assert.match(html, /Standard deviation \(SD\)/);
  assert.match(html, /About 4 SDs cover most values/);
  assert.match(html, /within-pair difference/);
  assert.match(html, /id="out-method"/);
  assert.match(html, /How to check the rule/);
  assert.match(html, /connect-src/);
  assert.match(html, /render the data into the page/);
  assert.match(html, /about\.html/);

  assert.match(app, /buildCiMethod/);
  assert.match(app, /buildInputsLine/);
  assert.match(app, /buildPlanningTable\(plan\.sigma, plan\.delta, plan\.design\)/);
  assert.match(app, /afterEdit\(readForm\(\)/);
  assert.match(app, /syncErrors/);
  assert.doesNotMatch(app, /function clearErrorFor/);

  assert.match(css, /\.method/);
  assert.match(css, /\.doc/);
});

test('the about page is a rendered, offline explanation with no remote assets', () => {
  assert.match(about, /How Testable works/);
  assert.match(about, /Independent groups/);
  assert.match(about, /paired/i);
  assert.match(about, /underpowered/i);
  assert.match(about, /1\.96/);
  assert.match(about, /Verification status/);
  assert.match(about, /54/);
  assert.match(about, /remain manual/i);
  assert.match(about, /href="\.\/"/);
  assert.match(about, /MIT license/);
  assert.doesNotMatch(about, /(?:src|href)="(?:https?:)?\/\//i);
  assert.doesNotMatch(about, /<script\b/i);
  assert.doesNotMatch(about, /\sstyle="/i);
  assert.equal((about.match(/<h1\b/g) || []).length, 1);
});

test('responsive, print, focus, and reduced-motion states are present', () => {
  assert.match(css, /@media print/);
  assert.match(css, /@page/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /@media \(max-width: 360px\)/);
  assert.match(css, /@media \(max-width: 980px\)/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /\.print-only/);
  assert.match(css, /\.threat/);
});

test('polish states: disclosure markers, example selection, and mobile status', () => {
  assert.match(html, /class="status-label status-label--long"/);
  assert.match(html, /class="status-label status-label--short"/);
  assert.match(html, /data-example="0" aria-pressed="false"/);
  assert.match(html, /class="empty__preview"/);
  assert.match(html, /Result preview/);
  assert.doesNotMatch(html, /empty__rule/);

  assert.match(app, /function setActiveExample/);
  assert.match(app, /setActiveExample\(null\)/);
  assert.match(app, /setAttribute\('aria-pressed'/);
  assert.match(app, /table__mark/);
  assert.match(app, /getBoundingClientRect/);

  assert.match(css, /details > summary::before/);
  assert.match(css, /details\[open\] > summary::before/);
  assert.match(css, /\.chip-button\[aria-pressed="true"\]/);
  assert.match(css, /\.status-label--short/);
  assert.match(css, /\.empty__preview/);
  assert.match(css, /\.table__mark/);
  assert.match(css, /border-top: 3px solid var\(--ink\)/);
});

test('the server contract is all-interfaces, read-only, and CSP-locked', () => {
  assert.match(server, /process\.env\.PORT/);
  assert.match(server, /process\.env\.HOST\s*\|\|\s*'0\.0\.0\.0'/);
  assert.match(server, /default-src 'none'/);
  assert.match(server, /connect-src 'none'/);
  assert.match(server, /form-action 'none'/);
  assert.doesNotMatch(
    server,
    /\bwriteFile\b|\bappendFile\b|\bcreateWriteStream\b|\bmkdirSync\b/,
  );

  assert.equal(pkg.scripts.start, 'node server.mjs');
  assert.equal(pkg.scripts.test, 'node --test');
  assert.match(pkg.scripts.check, /page\.test\.mjs/);
  assert.match(pkg.engines.node, />=24/);
});

test('the README documents the run, test, threat, and verification details', () => {
  assert.match(readme, /node server\.mjs/);
  assert.match(readme, /npm run check/);
  assert.match(readme, /npm test/);
  assert.match(readme, /node --test/);
  assert.match(readme, /biggest threat/i);
  assert.match(readme, /page\.test\.mjs/);
  assert.match(readme, /Verification status/i);
  assert.match(readme, /Browser checks still required/i);
  assert.match(readme, /AI assistance|AI-assisted/i);
  assert.match(readme, /paired/i);
  assert.match(readme, /underpowered/i);
  assert.match(readme, /connect-src/i);
  assert.match(readme, /form-state\.test\.mjs/);
  assert.match(readme, /about\.html/);
});

test('the app wires the threat into the form, card, and local state', () => {
  assert.match(html, /id="threat"/);
  assert.match(html, /id="out-threat"/);
  assert.match(html, /maxlength="200"/);
  assert.match(app, /threat:\s*document\.getElementById\('threat'\)\.value/);
  assert.match(app, /out-threat/);
  assert.match(app, /localStorage\.setItem\(STORAGE_KEY, JSON\.stringify\(\{ v: 1, plan \}\)\)/);
  assert.match(app, /validatePlan\(parsed\.plan\)/);
  assert.match(app, /decodePlan/);
  assert.match(app, /buildShareUrl/);
});
