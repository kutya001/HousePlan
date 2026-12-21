#!/usr/bin/env node
/**
 * Хук после правки файла: проверяет синтаксис изменённого .js / .mjs (node --check).
 * Ошибка — код 2: Claude видит её и сразу исправляет.
 */
import { spawnSync } from 'node:child_process';

let raw = '';
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('end', () => {
  let file = '';
  try {
    file = JSON.parse(raw).tool_input?.file_path || '';
  } catch {
    process.exit(0);
  }
  if (!/\.(m?js)$/.test(file) || /[\\/](vendor|node_modules)[\\/]/.test(file)) process.exit(0);
  const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (r.status !== 0) {
    process.stderr.write(`Синтаксическая ошибка в ${file}:\n${r.stderr}`);
    process.exit(2);
  }
  process.exit(0);
});
