/**
 * Квартал города по описанию: Claude получает границу места и улицы вокруг и возвращает план —
 * здания, проезды, площадки и зоны, которые программа застраивает сама (cityFill.js).
 * Что вышло за границу или наехало друг на друга, уходит обратно Claude с замечаниями. Без DOM.
 *
 * Координаты для Claude — метры от левого верхнего угла места: x — на восток, y — на юг.
 */
import { bboxOf, distToPolygonEdges, isSimplePolygon, pointInPolygon, polygonArea, polygonsOverlap, rectCorners } from '../core/geometry.js';
import { CITY_KINDS, CITY_LOOKS, MAX_FLOORS } from '../model/city.js';
import { fillQuarter } from '../model/cityFill.js';
import { FORM_BODIES, FORM_PLANS, FORM_TOPS, cleanForm, cleanGlass } from '../geometry/cityForms.js';
import { PART_KINDS, SIDES, cleanParts } from '../geometry/cityPartKinds.js';
import { CITY_STYLES, facingSide, styleEdit } from '../model/cityStyles.js';
import { AREA_KINDS, BIG, MIN_QUARTER, QUARTER_STYLES, QUARTER_TALL, ROAD_KINDS } from '../model/cityPlan.js';
import { requester } from './agent.js';
import { replayBlocks } from './assistant.js';

/** Сколько раз просим исправить замечания. */
const TRIES = 3;
/** Больше за один квартал не принимаем: мелкую застройку делают зоны. */
const MAX = { buildings: 400, roads: 120, areas: 200, zones: 12 };
const TOUCH = 0.6; // м: настолько здания могут соприкасаться и выступать за границу
const STEP = 8; // м: шаг, которым ищем улицу у места
const LAND = Object.keys(AREA_KINDS).filter((k) => k !== 'quarter');

const list = (o) => Object.entries(o).map(([k, v]) => `${k} — ${(v.name || v).toLowerCase()}`).join(', ');
const names = (o) => Object.entries(o).map(([k, v]) => `${k} — ${v.toLowerCase()}`).join(', ');
const FACING = { east: 0, south: 90, west: 180, north: 270 };
/** Поля элементов — одной строкой: вид (поля…). Чего не указали, программа возьмёт обычное. */
const PARTS = Object.entries(PART_KINDS).map(([k, p]) => `${k} — ${p.name.toLowerCase()} (${[...Object.keys(p.fields), ...Object.keys(p.flags), ...(p.text ? ['text'] : [])].join(', ')})`).join('; ');
const POINTS = { type: 'array', description: 'Точки [x, y] по порядку', items: { type: 'array', items: { type: 'number' } } };

export const QUARTER_TOOL = {
  name: 'build_quarter',
  description: 'Построить квартал целиком: прежний план квартала заменяется этим.',
  input_schema: {
    type: 'object',
    properties: {
      summary: { type: 'string', description: 'Что построено — 1–2 коротких предложения для пользователя на его языке' },
      buildings: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            x: { type: 'number', description: 'Середина здания' },
            y: { type: 'number' },
            w: { type: 'number', description: 'Длина, м' },
            d: { type: 'number', description: 'Глубина, м' },
            angle: { type: 'number', description: 'Поворот длинной стороны, градусы: 0 — с запада на восток, 90 — с севера на юг' },
            floors: { type: 'integer' },
            kind: { type: 'string', enum: Object.keys(CITY_KINDS) },
            look: { type: 'string', enum: Object.keys(CITY_LOOKS) },
            color: { type: 'string', description: 'Цвет стен #rrggbb, если он важен' },
            name: { type: 'string', description: 'Название, если оно есть' },
            style: { type: 'string', enum: Object.keys(CITY_STYLES), description: 'Готовый стиль: сам задаёт облик, форму и элементы; form и parts поверх него заменяют его значения' },
            front: { type: 'string', enum: Object.keys(FACING), description: 'Куда смотрит главный фасад со входом' },
            form: {
              type: 'object',
              description: 'Необычная форма',
              properties: {
                plan: { type: 'string', enum: Object.keys(FORM_PLANS) },
                body: { type: 'string', enum: Object.keys(FORM_BODIES) },
                top: { type: 'string', enum: Object.keys(FORM_TOPS) },
                podium: { type: 'integer', description: 'Этажей стилобата' },
                inset: { type: 'number', description: 'Отступ корпуса от края стилобата, м' },
                steps: { type: 'array', description: 'Для steps: [после какого этажа, отступ в метрах]', items: { type: 'array', items: { type: 'number' } } },
                taper: { type: 'number', description: 'Для taper: на какую долю уже к верху, 0.05–0.95' },
                twist: { type: 'number', description: 'Для twist: градусов на этаж, −8…8' },
                gap: { type: 'number', description: 'Для twins: метров между башнями' },
                bridge: { type: 'integer', description: 'Для twins: этаж перехода' },
                topH: { type: 'number', description: 'Высота завершения, м' },
                spire: { type: 'number', description: 'Шпиль, м' },
              },
            },
            glass: { type: 'string', description: 'Цвет стекла #rrggbb: весь фасад — навесной витраж' },
            parts: { type: 'array', description: 'Архитектурные элементы, виды и поля — в правилах', items: { type: 'object', properties: { kind: { type: 'string', enum: Object.keys(PART_KINDS) }, side: { type: 'string', enum: Object.keys(SIDES) } }, required: ['kind'] } },
          },
          required: ['x', 'y', 'w', 'd', 'floors', 'kind'],
        },
      },
      roads: {
        type: 'array',
        items: { type: 'object', properties: { cls: { type: 'string', enum: Object.keys(ROAD_KINDS) }, name: { type: 'string' }, points: POINTS }, required: ['cls', 'points'] },
      },
      areas: {
        type: 'array',
        items: { type: 'object', properties: { kind: { type: 'string', enum: LAND }, points: POINTS }, required: ['kind', 'points'] },
      },
      zones: {
        type: 'array',
        description: 'Части места, которые программа застроит типовыми домами сама',
        items: {
          type: 'object',
          properties: { style: { type: 'string', enum: Object.keys(QUARTER_STYLES) }, tall: { type: 'integer', enum: [0, 1, 2], description: QUARTER_TALL.map((n, i) => `${i} — ${n.toLowerCase()}`).join(', ') }, points: POINTS },
          required: ['style', 'points'],
        },
      },
    },
    required: ['summary'],
  },
};

const SYSTEM = `Ты — градостроитель внутри HousePlan: человек обвёл место на карте города и описал словами, какой квартал хочет. Построй его инструментом build_quarter. Отвечай на языке пользователя, коротко, без таблиц.

ПРАВИЛА
- Координаты — метры от левого верхнего угла места: x растёт на восток (вправо), y — на юг (вниз). «Север» и «сверху» — меньший y.
- Всё стоит внутри границы. Здания — не ближе 4 м к границе и 6 м друг к другу (одинаковые секции одного дома могут стоять вплотную), не на дорогах, не в пруду, не на площадках, парковках и в парке.
- Между длинными сторонами многоэтажек — не меньше высоты дома (этаж ≈ 3 м), чтобы в окна попадало солнце.
- Просьбу выполняй буквально: сколько домов и каких этажей просят, столько и ставь. Чего не сказали — додумай разумно: проезды от соседних улиц к домам, парковки, дворы с площадками, зелень.
- Виды зданий: ${list(CITY_KINDS)}. Облик: ${list(CITY_LOOKS)}. Этажей — до ${MAX_FLOORS}.
- Обычные размеры, м: частный дом 12×10; панельная девятиэтажка 72×13; кирпичная пятиэтажка 64×12; башня 28×22; школа 70×18; детский сад 40×16; офис 36×20; торговый центр 90×55.
- Особенному зданию (бизнес-центр, театр, дворец, мечеть, башня) дай style: ${list(CITY_STYLES)}. Рядовым домам он не нужен.
- Своя форма — form: план (${names(FORM_PLANS)}), корпус (${names(FORM_BODIES)}), завершение (${names(FORM_TOPS)}).
- Элементы — parts: ${PARTS}. Сторона side — ${names(SIDES)}. w, s, out, h, r — метры, from и to — этажи с 1 (to: 0 — до верха), n — сколько штук, every — через сколько окон или этажей, color — #rrggbb. Хватает 2–6 элементов.
- Дороги: ${list(ROAD_KINDS)}. Начинай их от соседних улиц: конец дороги — на границе места. Дорожки — между домами и площадками.
- Участки: ${LAND.map((k) => `${k} — ${AREA_KINDS[k].name.toLowerCase()}`).join(', ')}.
- zones — для обычной сплошной застройки: частный сектор на десятки домов, большой микрорайон. Программа сама расставит там дома, улицы и дворы, обходя твои здания, дороги и участки. Зона — не меньше ${MIN_QUARTER} м². Маленький или особенный квартал ставь зданиями сам.
- Не больше ${MAX.buildings} своих зданий, ${MAX.roads} дорог и ${MAX.areas} участков.
- Квартал уже есть, а просят изменить — верни весь план с изменениями, остальное оставь на прежних местах.
- Программа проверит план и пришлёт замечания: исправь их и верни весь план снова. Замечаний нет — ответь одной строкой итога без инструмента.
- Если просят не про застройку этого места — ответь текстом, без инструмента.`;

const r1 = (v) => Math.round(v * 10) / 10;

/** Почему готовый квартал не поправить словами; пусто — можно. */
export function quarterTooBig(current) {
  const over = current && ['buildings', 'roads', 'areas'].find((k) => current[k].length > MAX[k]);
  return over ? `Этот квартал слишком большой, чтобы менять его словами: Claude возвращает план целиком, а здесь больше ${MAX[over]} ${{ buildings: 'зданий', roads: 'дорог', areas: 'участков' }[over]}. Разделите его на части или поправьте вручную.` : '';
}

/** Большие улицы и проезды карты рядом с местом: к ним Claude подводит свои дороги. */
export function roadsAround(roads, points, reach = 40) {
  const out = [];
  for (const r of roads) {
    if (['footway', 'path', 'steps', 'cycleway'].includes(r.cls)) continue;
    const stays = BIG.has(r.cls) || !!r.own; // мелкие улицы карты внутри места уступают кварталу
    const near = (p) => (pointInPolygon(p, points) ? stays : distToPolygonEdges(p, points) < reach);
    // узлы длинной улицы могут стоять далеко друг от друга — идём по ней шагами
    const steps = r.points.flatMap((p, i) => {
      const q = r.points[i + 1];
      const n = q ? Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / STEP)) : 1;
      return Array.from({ length: n }, (_, k) => ({ x: p.x + (q ? ((q.x - p.x) * k) / n : 0), y: p.y + (q ? ((q.y - p.y) * k) / n : 0), node: !k }));
    });
    let run = [];
    for (const p of [...steps, null]) {
      if (p && near(p)) run.push(p);
      else {
        if (run.length > 1) out.push({ cls: r.cls, name: r.name || '', width: r.width, stays, points: run.filter((s, i) => s.node || !i || i === run.length - 1).map(({ x, y }) => ({ x, y })) });
        run = [];
      }
    }
  }
  // важные — первыми: список для Claude не бесконечный
  return out.sort((a, b) => b.stays - a.stays || b.width - a.width).slice(0, 60);
}

/** Место, улицы вокруг и то, что в квартале уже стоит, — текстом для Claude. */
export function quarterContext({ points, roads = [], current = null, fixed = [] }) {
  const o = bboxOf(points);
  const pt = (p) => [r1(p.x - o.minX), r1(p.y - o.minY)];
  const lines = [
    `МЕСТО: ${Math.round(o.w)}×${Math.round(o.h)} м, ${Math.round(polygonArea(points))} м². Граница: ${JSON.stringify(points.map(pt))}`,
    `УЛИЦЫ РЯДОМ (уже есть, строить их не нужно; если улица идёт через место, она останется — дома на неё не ставь): ${JSON.stringify(roads.map((r) => ({ cls: r.cls, ...(r.name && { name: r.name }), points: r.points.map(pt) })))}`,
  ];
  const house = (b) => ({ x: r1(b.x - o.minX), y: r1(b.y - o.minY), w: r1(b.w), d: r1(b.d), angle: r1(b.a), floors: b.floors, kind: b.kind, ...(b.look && { look: b.look }), ...(b.color && { color: b.color }), ...(b.name && { name: b.name }), ...(b.front != null && { front: Object.keys(FACING)[facingSide(b.a + b.front * 90, 0)] }), ...(b.form && { form: b.form }), ...(b.glass && { glass: b.glass.tint }), ...(b.parts && { parts: b.parts }) });
  if (fixed.length) lines.push(`ДОМА ЧЕЛОВЕКА (поставил или поправил сам; они останутся как есть — в план их не включай и ничего на них не ставь): ${JSON.stringify(fixed.map(house))}`);
  if (current?.buildings.length || current?.areas.length) {
    lines.push(
      `СЕЙЧАС В КВАРТАЛЕ: ${JSON.stringify({
        buildings: current.buildings.map(house),
        roads: current.roads.map((r) => ({ cls: r.cls, ...(r.name && { name: r.name }), points: r.points.map(pt) })),
        areas: current.areas.map((a) => ({ kind: a.kind, points: a.points.map(pt) })),
      })}`,
    );
  }
  return lines.join('\n');
}

/** Дорога — прямоугольниками по отрезкам. */
const strips = (r) =>
  r.points.slice(1).map((q, i) => {
    const p = r.points[i];
    return rectCorners((p.x + q.x) / 2, (p.y + q.y) / 2, Math.max(0.1, Math.hypot(q.x - p.x, q.y - p.y)), r.width, (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI);
  });

/** Облик, стиль, форма и элементы из ответа Claude — в запись здания; негодное молча отбрасывается. */
function dress(rec, b) {
  if (Object.hasOwn(CITY_STYLES, b.style)) {
    const look = styleEdit(b.style, { rect: { w: Math.max(rec.w, rec.d), d: Math.min(rec.w, rec.d) }, floors: Number.isFinite(rec.floors) ? rec.floors : 1 });
    // просили этажи — столько и будет: стиль подстраивается под них, а не наоборот
    for (const [k, v] of Object.entries(look)) if (v && k !== 'kind' && k !== 'floors') rec[k] = v;
  }
  for (const k of ['look', 'color', 'name']) if (b[k]) rec[k] = b[k];
  const form = cleanForm(b.form);
  const parts = cleanParts(b.parts);
  if (form) rec.form = form;
  if (parts) rec.parts = parts;
  if (typeof b.glass === 'string') Object.assign(rec, { look: 'glass', glass: cleanGlass({ ...rec.glass, tint: b.glass }) });
  if (Object.hasOwn(FACING, b.front)) rec.front = facingSide(FACING[b.front], rec.a);
}

/**
 * Ответ Claude → записи плана города. Лишнее и негодное не ставится, о нём — в problems.
 * @param around { roads, fixed } — улицы из roadsAround и дома, которые человек поставил сам
 * @returns {{ summary, made: { buildings, roads, areas }, problems: string[] }}
 */
export function quarterFromTool(input, points, { roads = [], fixed = [] } = {}) {
  const o = bboxOf(points);
  const problems = [];
  const made = { buildings: [], roads: [], areas: [] };
  const rows = (key) => {
    const v = Array.isArray(input?.[key]) ? input[key] : [];
    if (v.length > MAX[key]) problems.push(`${key}: ${v.length} — больше ${MAX[key]}, лишние не поставлены`);
    return v.slice(0, MAX[key]).map((r) => r || {});
  };
  const line = (raw) => {
    if (!Array.isArray(raw) || !raw.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))) return [];
    return raw.map(([x, y]) => ({ x: x + o.minX, y: y + o.minY }));
  };
  const inside = (p, slack) => pointInPolygon(p, points) || distToPolygonEdges(p, points) <= slack;
  const contour = (r, what, min) => {
    const pts = line(r.points);
    if (pts.length < 3 || !isSimplePolygon(pts) || polygonArea(pts) < min) problems.push(`${what}: контур негодный (нужно от 3 точек без самопересечений, не меньше ${min} м²)`);
    else if (!pts.every((p) => inside(p, 2))) problems.push(`${what}: выходит за границу места`);
    else return pts;
    return null;
  };

  rows('roads').forEach((r, i) => {
    const pts = line(r.points);
    const what = `roads[${i}]`;
    if (!Object.hasOwn(ROAD_KINDS, r.cls) || pts.length < 2) problems.push(`${what}: нужны cls и от двух точек`);
    else if (!pts.every((p) => inside(p, 6))) problems.push(`${what}: выходит за границу места`);
    else made.roads.push({ cls: r.cls, width: ROAD_KINDS[r.cls].width, name: typeof r.name === 'string' ? r.name : '', points: pts });
  });
  rows('areas').forEach((r, i) => {
    const pts = LAND.includes(r.kind) ? contour(r, `areas[${i}] (${r.kind})`, 10) : void problems.push(`areas[${i}]: неизвестный вид ${r.kind}`);
    if (pts) made.areas.push({ kind: r.kind, points: pts });
  });

  const streets = roads.filter((r) => r.stays).flatMap((r) => strips({ ...r, width: r.width + 0.6 }));
  const ways = made.roads.flatMap(strips);
  // на газоне и во дворе дом стоять может, на остальных участках — нет
  const open = made.areas.filter((a) => a.kind !== 'grass' && a.kind !== 'yard').map((a) => a.points);
  const taken = fixed.map((b) => ({ what: 'дом, который человек поставил сам', box: rectCorners(b.x, b.y, b.w, b.d, b.a) }));
  rows('buildings').forEach((b, i) => {
    const what = `buildings[${i}]${b.name ? ` «${b.name}»` : ''}`;
    if (![b.x, b.y, b.w, b.d].every(Number.isFinite) || b.w < 2 || b.d < 2 || b.w > 400 || b.d > 400 || !Object.hasOwn(CITY_KINDS, b.kind)) {
      problems.push(`${what}: нужны x, y, w и d от 2 до 400 м и вид из списка`);
      return;
    }
    const rec = { x: b.x + o.minX, y: b.y + o.minY, w: b.w, d: b.d, a: Number.isFinite(b.angle) ? b.angle : 0, floors: b.floors, kind: b.kind };
    dress(rec, b);
    const box = rectCorners(rec.x, rec.y, rec.w, rec.d, rec.a);
    const slim = rectCorners(rec.x, rec.y, rec.w - TOUCH, rec.d - TOUCH, rec.a);
    if (!box.every((p) => inside(p, TOUCH)) || points.some((p) => pointInPolygon(p, slim))) problems.push(`${what}: выходит за границу места`);
    else if (streets.some((s) => polygonsOverlap(s, box))) problems.push(`${what}: стоит на улице, которая уже есть`);
    else if (ways.some((s) => polygonsOverlap(s, slim))) problems.push(`${what}: стоит на дороге`);
    else if (open.some((a) => polygonsOverlap(a, slim))) problems.push(`${what}: стоит на участке (парк, парковка, площадка или пруд)`);
    else {
      const hit = taken.find((t) => polygonsOverlap(t.box, slim));
      if (hit) problems.push(`${what}: наезжает на ${hit.what}`);
      else {
        taken.push({ what, box });
        made.buildings.push(rec);
      }
    }
  });

  // зоны застраивает программа — вокруг того, что Claude поставил сам
  const busy = [...open, ...streets, ...taken.map((t) => t.box)];
  const own = [...busy, ...ways];
  const clear = (shape, among = own) => !among.some((s) => polygonsOverlap(s, shape));
  rows('zones').forEach((z, i) => {
    const pts = Object.hasOwn(QUARTER_STYLES, z.style) ? contour(z, `zones[${i}]`, MIN_QUARTER) : void problems.push(`zones[${i}]: неизвестная застройка ${z.style}`);
    if (!pts) return;
    const fill = fillQuarter(pts, { style: z.style, tall: [0, 1, 2].includes(z.tall) ? z.tall : 1, seed: i + 1 });
    const fits = fill.buildings.filter((b) => clear(rectCorners(b.x, b.y, b.w + 4, b.d + 4, b.a)));
    if (!fits.length) problems.push(`zones[${i}]: места для домов не осталось`);
    made.buildings.push(...fits);
    made.roads.push(...fill.roads.filter((r) => strips(r).every((s) => clear(s, busy))));
    made.areas.push(...fill.areas.filter((a) => clear(a.points)));
    own.push(...fits.map((b) => rectCorners(b.x, b.y, b.w, b.d, b.a)));
    busy.push(...fits.map((b) => rectCorners(b.x, b.y, b.w, b.d, b.a)));
  });
  if (!made.buildings.length && !made.roads.length && !made.areas.length) problems.push('план пустой: ничего не построено');
  return { summary: String(input?.summary || '').trim().slice(0, 400), made, problems };
}

/**
 * Построить квартал по описанию.
 * @param opts { key, workspace, model, effort, points, roads, current, text, images, fixed, signal, onProgress, fetchImpl, retryDelays }
 *        onProgress — события потока и { type: 'fix', n } — Claude исправляет n замечаний
 * @returns {{ text, plan: { summary, made, problems } | null, usage }} plan = null — Claude ответил словами
 */
export async function runQuarter({ points, roads, current, fixed, text, images = [], onProgress, ...opts }) {
  const big = quarterTooBig(current);
  if (big) throw new Error(big);
  const ask = requester({ ...opts, onProgress });
  const messages = [
    {
      role: 'user',
      content: [
        ...images.map((im) => ({ type: 'image', source: { type: 'base64', media_type: im.mediaType, data: im.data } })),
        { type: 'text', text: `${quarterContext({ points, roads, current, fixed })}\n\nЧТО ПОСТРОИТЬ:\n${text}`, cache_control: { type: 'ephemeral' } },
      ],
    },
  ];
  const usage = { input: 0, output: 0 };
  let best = null;
  for (let n = 1; ; n++) {
    let msg;
    try {
      msg = await ask({ system: SYSTEM, tools: [QUARTER_TOOL], messages });
    } catch (err) {
      // план уже есть, а исправить замечания не вышло — берём его; остановил человек — значит, не нужен
      if (best && err.name !== 'AbortError') return { text: '', plan: best, usage };
      throw err;
    }
    usage.input += (msg.usage?.input_tokens || 0) + (msg.usage?.cache_read_input_tokens || 0) + (msg.usage?.cache_creation_input_tokens || 0);
    usage.output += msg.usage?.output_tokens || 0;
    const said = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
    const calls = msg.content.filter((b) => b.type === 'tool_use');
    if (msg.stop_reason === 'refusal' && !best) throw new Error('Claude отказался выполнять этот запрос — опишите квартал иначе.');
    if (!calls.length) return { text: said, plan: best, usage };
    let result;
    const cut = calls[0].inputError;
    if (cut) result = msg.stop_reason === 'max_tokens' ? 'Ответ не поместился по длине: поставь меньше своих зданий, обычную застройку отдай в zones.' : cut;
    else {
      const plan = quarterFromTool(calls[0].input, points, { roads, fixed });
      // пустое не лучше прежнего; из двух планов — тот, где меньше замечаний
      if (plan.made.buildings.length + plan.made.roads.length + plan.made.areas.length && (!best || plan.problems.length <= best.problems.length)) best = plan;
      if (!plan.problems.length) return { text: said, plan, usage };
      result = `Замечания (это не построено):\n- ${plan.problems.slice(0, 40).join('\n- ')}\nИсправь и верни весь план целиком.`;
    }
    if (n >= TRIES) {
      if (best) return { text: said, plan: best, usage };
      throw new Error('План не сложился: опишите квартал проще или обведите место побольше.');
    }
    onProgress?.({ type: 'fix', n });
    messages.push(
      { role: 'assistant', content: replayBlocks(msg.content) },
      { role: 'user', content: calls.map((c, i) => ({ type: 'tool_result', tool_use_id: c.id, is_error: true, content: i ? 'Пропущено: вызывай один инструмент за ответ.' : result })) },
    );
  }
}
