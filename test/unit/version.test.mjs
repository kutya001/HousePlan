import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { APP_VERSION, CHANGELOG } from '../../js/version.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

test('версия: одна и та же в приложении, package.json и кэше; список изменений — от новых к старым', () => {
  assert.match(APP_VERSION, /^\d+\.\d+\.\d+$/);
  assert.equal(JSON.parse(read('package.json')).version, APP_VERSION);
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(lock.version, APP_VERSION);
  assert.equal(lock.packages[''].version, APP_VERSION);
  assert.ok(read('sw.js').includes(`'houseplan-${APP_VERSION}'`), 'CACHE в sw.js от другой версии — у людей останутся старые файлы');
  const num = (v) => v.split('.').reduce((a, n) => a * 1000 + +n, 0);
  for (let i = 1; i < CHANGELOG.length; i++) {
    assert.ok(num(CHANGELOG[i - 1].version) > num(CHANGELOG[i].version));
    assert.ok(CHANGELOG[i - 1].date >= CHANGELOG[i].date);
  }
});
