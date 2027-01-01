import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isNewer } from '../src/update';

const page = (script: string): string => `<!DOCTYPE html><head><script type="module" crossorigin src="${script}"></script></head>`;

test('a page with another script is a newer version, and the same script is not', () => {
  assert.equal(isNewer(page('/assets/index-B.js'), '/assets/index-A.js'), true);
  assert.equal(isNewer(page('/assets/index-A.js'), '/assets/index-A.js'), false);
});

test('an unexpected answer never claims there is an update', () => {
  assert.equal(isNewer('Sign in to this wifi', '/assets/index-A.js'), false);
  assert.equal(isNewer(page('/assets/index-B.js'), null), false);
});
