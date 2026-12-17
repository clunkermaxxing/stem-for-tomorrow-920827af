import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';

import { createServer, parsePort } from './server.mjs';

let server;
let base;

before(async () => {
  server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      base = `http://127.0.0.1:${address.port}`;
      resolve();
    });
  });
});

after(async () => {
  if (!server) return;
  if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

test('serves the planner with a deny-by-default CSP', async () => {
  const response = await fetch(`${base}/`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');

  const csp = response.headers.get('content-security-policy');
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /script-src 'self'/);
  assert.match(csp, /style-src 'self'/);
  assert.match(csp, /connect-src 'none'/);
  assert.match(csp, /form-action 'none'/);

  const html = await response.text();
  assert.match(html, /Plan a fair test before you collect data/);
  assert.match(html, /No credentials required|no accounts, keys, or live-data calls/);
  assert.match(html, /No external requests/);
});

test('serves the rendered about page without a network dependency', async () => {
  const response = await fetch(`${base}/about.html`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  const html = await response.text();
  assert.match(html, /How Testable works/);
  assert.match(html, /connect-src/);
  assert.doesNotMatch(html, /<script\b/i);
});

test('serves the pure logic module as JavaScript', async () => {
  const response = await fetch(`${base}/logic.mjs`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/javascript/);
  const source = await response.text();
  assert.match(source, /export function sampleSizePerCondition/);
});

test('health endpoint reports a stateless, network-disabled service', async () => {
  const response = await fetch(`${base}/healthz`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /application\/json/);
  const body = await response.json();
  assert.equal(body.status, 'ok');
  assert.equal(body.service, 'testable');
  assert.equal(body.network, 'disabled');
  assert.equal(body.serverState, 'none');
  assert.deepEqual(body.adapters, []);
});

test('HEAD returns headers and no body', async () => {
  const response = await fetch(`${base}/`, { method: 'HEAD' });
  assert.equal(response.status, 200);
  assert.ok(Number(response.headers.get('content-length')) > 0);
  assert.equal(await response.text(), '');
});

test('rejects write methods with an Allow header', async () => {
  const response = await fetch(`${base}/`, { method: 'POST' });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET, HEAD');
  assert.match(await response.text(), /Method Not Allowed/);
});

test('returns a plain 404 for unknown files', async () => {
  const response = await fetch(`${base}/does-not-exist`);
  assert.equal(response.status, 404);
  assert.match(await response.text(), /Not found/);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
});

test('does not serve dotfiles, node_modules, or traversal paths', async () => {
  const paths = ['/.git/config', '/.env', '/node_modules/anything', '/%2e%2e/%2e%2e/etc/passwd'];

  for (const path of paths) {
    const response = await fetch(`${base}${path}`);
    assert.equal(response.status, 404, `expected 404 for ${path}`);
  }
});

test('parsePort keeps valid ports and falls back safely', () => {
  assert.equal(parsePort('8080'), 8080);
  assert.equal(parsePort('0'), 0);
  assert.equal(parsePort(undefined), 4173);
  assert.equal(parsePort(''), 4173);
  assert.equal(parsePort('nope'), 4173);
  assert.equal(parsePort('70000'), 4173);
  assert.equal(parsePort('-1'), 4173);
});
