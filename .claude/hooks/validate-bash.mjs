#!/usr/bin/env node
/**
 * Хук перед командой терминала: не даёт Claude Code сделать необратимое.
 * Получает JSON события на stdin; выход с кодом 2 — команда блокируется, текст из stderr видит Claude.
 */
let raw = '';
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('end', () => {
  let cmd = '';
  try {
    cmd = JSON.parse(raw).tool_input?.command || '';
  } catch {
    process.exit(0);
  }
  const rules = [
    [/\bgit\s+push\b[^\n;&|]*\s(--force|-f\b|--force-with-lease)/, 'Принудительный пуш запрещён: main — это опубликованный сайт. Влейте ветку fast-forward.'],
    [/\bgit\s+push\b[^\n;&|]*\s(--delete|-d)\s+\S*\bmain\b|\bgit\s+push\b[^\n;&|]*\s:main\b/, 'Удалять ветку main нельзя.'],
    [/\bgit\s+push\b[^\n;&|]*\b(HEAD:main|origin\s+main)\b/, null],
    [/\brm\s+(-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r)[a-zA-Z]*\s+(\/|~|\.|\*|vendor|js|\.git)(\s|\/?$)/, 'Удаление корня, домашней папки, кода или vendor/ запрещено. Удаляйте конкретные файлы.'],
    [/\bgit\s+reset\s+--hard\s+origin\b/, 'git reset --hard origin стирает несохранённую работу — сначала git stash или новая ветка.'],
  ];
  for (const [re, msg] of rules) {
    if (!re.test(cmd)) continue;
    if (msg === null) {
      // пуш в main разрешён, но напоминаем порядок
      process.stderr.write('Напоминание: в main пушить только после зелёных GitHub Actions и «да» владельца (см. CLAUDE.md).\n');
      continue;
    }
    process.stderr.write(`${msg}\n`);
    process.exit(2);
  }
  process.exit(0);
});
