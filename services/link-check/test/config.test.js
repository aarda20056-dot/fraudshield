import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from '../src/config.js';

test('defaults: port 3001, mock mode', () => {
  const config = loadConfig({});
  assert.equal(config.port, 3001);
  assert.equal(config.safeBrowsingMode, 'mock');
  assert.ok(Object.isFrozen(config));
});

test('empty values fall back to the defaults', () => {
  assert.equal(loadConfig({ PORT: '', SAFE_BROWSING_MODE: '' }).safeBrowsingMode, 'mock');
});

test('only live and mock are accepted as SAFE_BROWSING_MODE', () => {
  assert.equal(loadConfig({ SAFE_BROWSING_MODE: 'live' }).safeBrowsingMode, 'live');
  assert.throws(() => loadConfig({ SAFE_BROWSING_MODE: 'off' }), /SAFE_BROWSING_MODE/);
});

test('an invalid port is rejected', () => {
  assert.throws(() => loadConfig({ PORT: '70000' }), /PORT/);
});
