#!/usr/bin/env node
/**
 * Крупные здания всего города для вида издалека: node tools/city/overview.mjs <id города>.
 * Вид, этажность и облик — те же, что программа подберёт вблизи. Запускать после fetch_overture.py.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { buildingView, completeBuildings, decodeTile, markBuildings, packFar } from '../../js/model/city.js';

const dir = new URL(`../../cities/${process.argv[2]}/`, import.meta.url);
const read = (f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
const meta = read('city.json');
const list = [];
for (const key of meta.tiles) {
  const { buildings } = decodeTile(read(`${key}.json`), key, meta.tile);
  list.push(...completeBuildings(markBuildings(buildings, meta.id), meta).map((b) => buildingView(b)).filter((b) => b.floors >= 4 || b.area > 320));
}
writeFileSync(new URL('far.bin', dir), packFar(list, meta));
const count = {};
for (const b of list) count[`${b.kind} ${Math.min(b.floors, 10)}`] = (count[`${b.kind} ${Math.min(b.floors, 10)}`] || 0) + 1;
console.log(`крупных зданий: ${list.length}`, count);
