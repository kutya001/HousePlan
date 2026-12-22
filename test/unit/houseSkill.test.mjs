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

test('навык «Создать дом»: дома в examples/ открываются без ошибок и предупреждений', () => {
  const dir = new URL('../../examples/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.houseplan-ai.json'));
  assert.ok(files.length > 0);
  for (const f of files) {
    const r = checkHouse(readFileSync(new URL(f, dir), 'utf8'));
    assert.equal(r.errors + r.warnings, 0, `${f}\n${r.report}`);
  }
});

test('навык «Создать дом»: ошибки находятся', () => {
  const bad = structuredClone(EXAMPLE);
  bad.levels[0].furniture.push({ type: 'sofa', x: 4, y: 0 }); // диван в наружной стене
  const r = checkHouse(bad);
  assert.ok(r.errors + r.warnings > 0, r.report);
});
