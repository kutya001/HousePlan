import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { checkHouse, rulesText } from '../../.claude/skills/new-house/house.mjs';
import { EXAMPLE } from '../../js/io/aiPrompt.js';

test('навык «Создать дом»: правила печатаются, пример из промпта проходит проверку', () => {
  assert.match(rulesText(), /СТЕНЫ \(walls\)/);
  const r = checkHouse(EXAMPLE);
  assert.ok(r.ok, r.report);
  assert.match(r.report, /Гостиная: 24 м²/);
});

test('библиотека houses/: список совпадает с файлами, каждый дом без ошибок и предупреждений', () => {
  const dir = new URL('../../houses/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.houseplan-ai.json')).sort();
  const index = JSON.parse(readFileSync(new URL('index.json', dir), 'utf8'));
  assert.equal(index.format, 'houseplan-library');
  const listed = index.houses.map((h) => h.file).sort();
  assert.deepEqual(listed, files, 'index.json и файлы в houses/ расходятся');
  assert.equal(new Set(index.houses.map((h) => h.id)).size, index.houses.length, 'повторяется id');
  assert.ok(files.length >= 10);
  for (const h of index.houses) {
    assert.equal(h.file, `${h.id}.houseplan-ai.json`);
    assert.ok(h.name && h.description, `${h.id}: нет названия или описания`);
    const r = checkHouse(readFileSync(new URL(h.file, dir), 'utf8'));
    assert.equal(r.errors + r.warnings, 0, `${h.file}\n${r.report}`);
  }
});

test('навык «Создать дом»: ошибки находятся', () => {
  const bad = structuredClone(EXAMPLE);
  bad.levels[0].furniture.push({ type: 'sofa', x: 4, y: 0 }); // диван в наружной стене
  const r = checkHouse(bad);
  assert.ok(r.errors + r.warnings > 0, r.report);
});
