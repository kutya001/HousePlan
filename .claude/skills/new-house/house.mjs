#!/usr/bin/env node
/**
 * Помощник навыка «Создать дом»: правила формата и проверка готового файла.
 *
 *   node .claude/skills/new-house/house.mjs rules            — формат houseplan-ai, каталог, пример
 *   node .claude/skills/new-house/house.mjs check FILE.json  — импорт как в приложении + проверка
 *
 * Код возврата check: 0 — ошибок нет (предупреждения допустимы), 1 — есть ошибки или файл не читается.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { formatRules, EXAMPLE } from '../../../js/io/aiPrompt.js';
import { importProject, summarize } from '../../../js/io/exchange.js';
import { checkProject } from '../../../js/model/validate.js';
import { polygonArea } from '../../../js/core/geometry.js';
import { SITE_LEVEL } from '../../../js/model/project.js';

/** Текст правил для того, кто проектирует дом. */
export function rulesText() {
  return `${formatRules()}\n\nПРИМЕР (одноэтажный дом 8×6):\n${JSON.stringify(EXAMPLE, null, 1)}`;
}

/**
 * Импорт и проверка дома.
 * @param input текст файла (JSON или ответ с блоком ```json) или объект
 * @returns {{ ok, project, report: string, errors: number, warnings: number }}
 */
export function checkHouse(input) {
  const { project, warnings: importWarnings } = importProject(input);
  const issues = checkProject(project);
  const errors = issues.filter((i) => i.level === 'error');
  const warns = issues.filter((i) => i.level !== 'error');
  const s = summarize(project);
  const r2 = (v) => (Math.round(v * 100) / 100).toString().replace('.', ',');
  const lines = [`Дом: ${project.name}`];
  let total = 0;
  project.levels.forEach((l, i) => {
    const info = s.levels[i];
    const rooms = project.rooms.filter((r) => r.levelId === l.id);
    const area = rooms.reduce((a, r) => a + polygonArea(r.points), 0);
    total += area;
    lines.push(`\n${l.name} (${info.kind}, высота ${l.height} м): стен ${info.walls}, окон ${info.windows}, дверей ${info.doors}, лестниц ${info.stairs}, предметов ${info.items}, крыш ${info.roofs}; площадь комнат ${r2(area)} м²`);
    for (const r of rooms) lines.push(`  - ${r.name || 'Комната'}: ${r2(polygonArea(r.points))} м², пол ${r.floor || '—'}`);
  });
  lines.push(`\nВсего по комнатам: ${r2(total)} м². Объектов участка: ${project.items.filter((i) => i.levelId === SITE_LEVEL).length}, зон: ${project.zones.length}.`);
  if (importWarnings.length) lines.push(`\nИмпорт поправил (${importWarnings.length}):`, ...importWarnings.map((w) => `  ~ ${w}`));
  if (errors.length) lines.push(`\nОШИБКИ (${errors.length}):`, ...errors.map((i) => `  ✗ ${i.title}${i.text ? ` — ${i.text}` : ''}`));
  if (warns.length) lines.push(`\nПредупреждения (${warns.length}):`, ...warns.map((i) => `  ! ${i.title}${i.text ? ` — ${i.text}` : ''}`));
  if (!errors.length && !warns.length) lines.push('\nПроверка: замечаний нет.');
  return { ok: errors.length === 0, project, report: lines.join('\n'), errors: errors.length, warnings: warns.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, file] = process.argv.slice(2);
  if (cmd === 'rules') {
    console.log(rulesText());
  } else if (cmd === 'check' && file) {
    try {
      const res = checkHouse(readFileSync(file, 'utf8'));
      console.log(res.report);
      process.exit(res.ok ? 0 : 1);
    } catch (err) {
      console.error(`Файл не читается: ${err.message}`);
      process.exit(1);
    }
  } else {
    console.log('Использование: house.mjs rules | house.mjs check FILE.json');
    process.exit(2);
  }
}
