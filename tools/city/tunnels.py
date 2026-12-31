#!/usr/bin/env python3
"""
Тоннели, проезды под дорогами и подземные переходы для режима «Город»: метки Overture Maps → поле d в готовых
квадратах cities/<id>/.

    python3 tools/city/tunnels.py bishkek --release 2026-12-16.0

Запускают после bridges.py; повторный запуск заменяет только поле d. Карта знает, где дорога ниже земли, но не знает,
на сколько. Глубину считаем здесь один раз на весь город: под чужой дорогой или рельсами — просвет и толщина перекрытия,
в обе стороны — подъём до земли (улица — пологий, пешеходный переход — лестница). Если верхняя дорога сама поднята
мостом, нижняя уходит вниз только на недостающее. Каждая запись целиком лежит во всех квадратах, которые задевает.

Опускаем только то, что действительно проходит под улицей или рельсами. Проезд сквозь дом (арка), подземный гараж,
дорога на дне карьера остаются на земле. Заодно возвращаем на карту дороги, которые fetch_overture.py пропустил целиком
из-за одного такого участка: семь километров улицы ради сорока метров под объездной.
Формат записей — js/model/city.js, рисует js/geometry/cityTunnels.js.
"""
import argparse, heapq, json, math, os
from collections import defaultdict

import numpy as np
import shapely
from shapely.ops import substring
from shapely.strtree import STRtree

from bridges import BIG, FOOT, LOCAL, OPEN, STEP, T, City, Net, chains, grade, record, solve, walk
from fetch_overture import ROOT, load, s3

ROOF = {'road': 0.9, 'foot': 0.6}  # м: перекрытие от земли до потолка — как в cityTunnels.js
ROOM = {'road': 4.8, 'foot': 2.6}  # м: от дороги до потолка
SLAB = {'road': 1.0, 'rail': 1.2, 'foot': 0.35}  # м: толщина моста над головой
TIGHT = 3.6  # м: просвет улочки, которой негде спуститься
STAIR = 0.5  # лестница перехода
RAMP = {'track': 0.2, 'cycleway': 0.2, 'path': 0.2}  # здесь ступеней нет
STEEP = 0.13  # круче улицу не опускаем
WIDE = 3.0  # м: коридор перехода не уже
ARCH = 30  # м: «тоннель» короче на проезде — арка дома


def dijkstra(net, heap, cost, best):
    """Разнести значения от точек heap [(значение, узел)] по дорогам: cost(сегмент) — сколько прибавить на метр, None — не идти."""
    out = {}
    heapq.heapify(heap)
    while heap:
        q, v = heapq.heappop(heap)
        if v in out or q > best:
            continue
        out[v] = q
        for w, l, i in net.adj[v]:
            c = cost(i)
            if c is not None and w not in out:
                heapq.heappush(heap, (q + c * l, w))
    return out


class Low:
    def __init__(self, table, meta):
        self.city = City(table, meta, low=True)
        self.stitch()
        above = City(table, meta)
        net, z, _ = solve(above)
        by = {s['id']: i for i, s in enumerate(above.segs)}
        self.lost = set()  # опустить не удалось — на карту не попадут
        self.up = lambda s, d: net.at(z, by[s['id']], d) if s['id'] in by else 0.0  # высота моста на этой дороге

    def below(self, i, a, b):
        """Тропинка идёт по земле под высоким мостом: вниз ей не нужно."""
        hit = [self.up(self.city.segs[j], e) >= OPEN for _, j, e in self.city.crossings(i, a, b) if not self.sunk(self.city.segs[j], e)]
        return bool(hit) and all(hit)

    def stitch(self):
        """Куски ниже земли в данных бывают не связаны с соседними: концы встык, а узлы разные. Связываем."""
        city = self.city
        use = defaultdict(int)
        for s in city.segs:
            for _, c in s['at']:
                use[c] += 1
        for i, s in enumerate(city.segs):
            if not s['down']:
                continue
            for n, (d, c) in enumerate(s['at']):
                if use[c] > 1:
                    continue
                p = s['g'].interpolate(d)
                for j in city.tree.query(p, predicate='dwithin', distance=0.7):
                    q = city.segs[int(j)]
                    if int(j) == i or (q['k'] == 'rail') != (s['k'] == 'rail'):
                        continue
                    e = q['g'].project(p)
                    near = next((k for x, k in q['at'] if abs(x - e) < 0.7), None)
                    if near:
                        s['at'][n] = (d, near)
                        city.roads_at[near, s['k']] += city.roads_at[c, s['k']]
                        break

    def sunk(self, s, d):
        return any(a * s['L'] - 0.5 <= d <= b * s['L'] + 0.5 for a, b, _ in s['down'])

    def near(self, s, d):
        """Сколько от точки дороги до ближайшего перекрёстка на ней же."""
        return min([abs(d - k) for k, c in s['at'] if self.city.roads_at[c, 'road'] > 2] or [1e9])

    def want(self, s, d, q, e):
        """Какая нужна глубина дороги s в точке d, чтобы пройти под дорогой q."""
        k, h = s['k'], self.up(q, e)
        room = ROOM[k]
        if s['c'] in LOCAL and self.near(s, d) < 60:
            room = TIGHT  # перекрёсток рядом: низкий проезд, как бывает под старой насыпью
        # высокий мост: над выемкой своё пролётное строение, перекрытие не нужно
        return room + SLAB[q['k']] - h if h >= OPEN else room + ROOF[k] + (0.3 if q['k'] == 'rail' else 0)

    def need(self):
        """Где нужно пройти снизу: [(дорога, от, до, глубина)]."""
        out = []
        for i, s in enumerate(self.city.segs):
            if not s['down'] or s['k'] == 'rail' or s['c'] == 'service':
                continue
            for a, b, _ in s['down']:
                for d, j, e in self.city.crossings(i, a * s['L'], b * s['L']):
                    q = self.city.segs[j]
                    # общий конец двух кусков улицы — не пересечение
                    if self.sunk(q, e) or (q['k'] == 'road' and not 1 < d < s['L'] - 1) or not (q['k'] == 'rail' or q['c'] in BIG | LOCAL):
                        continue
                    want = self.want(s, d, q, e)
                    if want < 0.4:
                        continue
                    u = self.city.under(i, d, j, e, 2.2 if q['k'] == 'rail' else walk(q['c']) + 0.8)
                    out.append((i, max(0, u[0]), min(s['L'], u[1]), want))
        return out

    # ── Улицы ──
    def roads(self, need):
        """Глубина улиц: тот же расчёт, что у мостов, только вниз."""
        city = self.city
        first = [n for n in need]
        net = Net(city, first)
        net.flat = set()  # площадки у перекрёстков длиннее самих съездов: спуск идёт через них
        # там, где дорога уже поднята на мост, опускать нечего
        self.high = [(0.0, v) for i, line in net.line.items() if city.segs[i]['k'] == 'road' for d, v in line if self.up(city.segs[i], d) > 0.05]
        joints = {v for i, line in net.line.items() for d, v in line for x, c in city.segs[i]['at'] if abs(x - d) < 0.01 and city.roads_at[c, 'road'] > 2}
        boost = {}
        for k, (i, a, b, want) in enumerate(first):
            start = [(0.0, v) for d, v in net.line[i] if a - STEP <= d <= b + STEP]
            far = dijkstra(net, start, lambda j: 1 if city.segs[j]['k'] == 'road' else None, 200)
            room = min([q for v, q in far.items() if v in joints] or [200])
            # до ближайшего перекрёстка успеваем подняться, даже если круче обычного
            boost[k] = min(STEEP, max(0.06, want / max(1, room - 8))) / grade(city.segs[i]['c'])
        extra = []
        for turn in range(30):
            sources = first + extra
            h, src = net.spread(sources, boost, foot=False)
            hold = {}
            for i, a, b, top in sources:
                for d, v in net.line[i]:
                    if a <= d <= b:
                        hold[v] = max(hold.get(v, 0), top + 0.03)
            z = net.smooth(h, hold)
            low = [1e9] * len(z)
            net._lower(low, list(self.high) + [(0.0, v) for v, a in enumerate(net.adj) if len(a) == 1], lambda i: STEEP, lambda c: c not in FOOT)
            z = [min(p, c) for p, c in zip(z, low)]
            # места на спуск не хватило (обрывок дороги, рядом мост) — не копаем
            bad = [n for n in first if net.at(z, n[0], (n[1] + n[2]) / 2) < n[3] - 0.4]
            if bad:
                for n in bad:
                    p = city.segs[n[0]]['g'].interpolate((n[1] + n[2]) / 2)
                    print('  не хватает места:', city.segs[n[0]]['c'], city.segs[n[0]]['n'], round(p.x), round(p.y))
                gone = {n[0] for n in bad}
                self.lost |= gone
                return self.roads([n for n in need if n[0] not in gone])
            clash = 0
            for i, line in net.line.items():
                if city.segs[i]['k'] != 'road' or not any(z[v] > 0.25 for _, v in line):
                    continue
                for d, j, e in city.crossings(i):
                    q = city.segs[j]
                    p = net.at(z, i, d)
                    if p <= 0.25 or not (q['k'] == 'rail' or q['c'] in BIG | LOCAL) or (q['k'] == 'road' and net.at(z, j, e) > 0.25) or self.up(q, e) >= OPEN:
                        continue
                    want = self.want(city.segs[i], d, q, e)
                    if p >= want - 0.4:
                        continue
                    u = city.under(i, d, j, e, walk(q['c']) + 0.8)
                    if not any(x[0] == i and abs(x[1] - max(0, u[0])) < 1 for x in extra):
                        extra.append((i, max(0, u[0]), min(city.segs[i]['L'], u[1]), want))
                        boost[len(sources) + clash] = STEEP / grade(city.segs[i]['c'])
                        clash += 1
            if not clash:
                break
        print('улицы: шагов', turn + 1, 'лишних пересечений', len(extra))
        return net, z

    # ── Переходы ──
    def walks(self, need):
        """Глубина переходов: внизу ровно, лестницы — у выходов; если выход далеко, коридор идёт до него."""
        city = self.city
        net = Net(city, [n for n in need])
        foot = lambda i: city.segs[i]['k'] == 'foot'
        g = lambda i: RAMP.get(city.segs[i]['c'], STAIR) if foot(i) else None
        deep = [0.0] * len(net.adj)
        for i, a, b, want in need:
            for d, v in net.line[i]:
                if a - 0.5 <= d <= b + 0.5:
                    deep[v] = max(deep[v], want)
        most = max(deep)
        z = [0.0] * len(net.adj)
        for want in sorted({w for w in deep if w}):
            for v, q in dijkstra(net, [(0.0, v) for v, w in enumerate(deep) if w == want], g, want).items():
                z[v] = max(z[v], want - q)
        # коридоры, помеченные «ниже земли», идут на полной глубине до своих лестниц
        inner = {}
        for i, line in net.line.items():
            if foot(i):
                for (d0, u), (d1, v) in zip(line, line[1:]):
                    if self.sunk(city.segs[i], (d0 + d1) / 2):
                        inner[u, v, i] = inner[v, u, i] = True
        seen = set()
        for v0 in [v for v, w in enumerate(deep) if w]:
            if v0 in seen:
                continue
            part, stack = {v0}, [v0]
            while stack:
                v = stack.pop()
                for w, _, i in net.adj[v]:
                    if (v, w, i) in inner and w not in part:
                        part.add(w)
                        stack.append(w)
            seen |= part
            want = max(deep[v] for v in part)
            ends = [(0.0, v) for v in part if len(net.adj[v]) == 1 or any((v, w, i) not in inner for w, _, i in net.adj[v])]
            far = dijkstra(net, ends, g, most)
            for v in part:
                z[v] = max(z[v], min(want, far.get(v, want)))
        # у дороги, в тупике и на мосту — уже на земле
        cap = [1e9] * len(z)
        net._lower(cap, [(0.0, v) for v, a in enumerate(net.adj) if len(a) == 1 or any(not foot(i) for _, _, i in a)], lambda i: 0.6 if g(i) == STAIR else 0.25, lambda c: c in FOOT)
        return net, [min(p, c) for p, c in zip(z, cap)]


def aside(r, half, homes, built, ids):
    """Угол дома чуть заходит в открытую выемку: ось плавно обходит его, дом остаётся на месте."""
    axis = r['axis']
    zone = lambda g: g.buffer(half + 0.3, cap_style='flat')
    hits = lambda g: {int(j): homes[j].intersection(zone(g)).area for j in built.query(zone(g), predicate='intersects') if ids[j][1] != 'roof'}
    for j, area in sorted(hits(axis).items()):
        body = homes[j].intersection(zone(r['axis']))
        L = r['axis'].length
        push = half + 0.5 - r['axis'].distance(body)
        if area < 0.3 or body.is_empty or r['axis'].distance(body) < 1 or push > 2.5:
            continue  # едва касается — или дом стоит прямо на дороге, обойти его нельзя
        at = [r['axis'].project(shapely.Point(c)) for part in getattr(body, 'geoms', [body]) if part.geom_type == 'Polygon' for c in part.exterior.coords]
        a, b = min(at), max(at)
        ease = min(18, a - 1, L - 1 - b)
        # под домом хватит глубины на перекрытие, или до конца выемки не успеть вернуться
        if ease < push * 5 or min(np.interp([a, b], *zip(*r['z']))) >= TIGHT + ROOF['road'] - 0.5:
            continue
        m = body.representative_point()
        p, q = (np.array(r['axis'].interpolate(r['axis'].project(m) + d).coords[0]) for d in (-0.5, 0.5))
        left = np.sign((q - p)[0] * (m.y - p[1]) - (q - p)[1] * (m.x - p[0]))  # с какой стороны дом
        marks = sorted({0.0, L, *(r['axis'].project(shapely.Point(c)) for c in r['axis'].coords), *np.arange(a - ease, b + ease, 2), b + ease})
        line = []
        for d in marks:
            x = np.array(r['axis'].interpolate(d).coords[0])
            k = min(1, max(0, 1 - max(a - d, d - b, 0) / ease))
            if k:
                u, v = (np.array(r['axis'].interpolate(min(L, max(0, d + e))).coords[0]) for e in (-0.5, 0.5))
                t = (v - u) / np.linalg.norm(v - u)
                x = x + np.array([t[1], -t[0]]) * left * push * k * k * (3 - 2 * k)
            line.append(x)
        new = shapely.LineString(line)
        if sum(hits(new).values()) < sum(hits(r['axis']).values()) - 0.3:
            r['axis'], r['z'] = new, [(d * new.length / L, h) for d, h in r['z']]


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('id')
    a.add_argument('--release', help='выпуск Overture; по умолчанию — тот, из которого собран город')
    a.add_argument('--cache', default=os.path.join(os.path.expanduser('~'), '.cache', 'houseplan-city'))
    a.add_argument('--list', action='store_true', help='напечатать каждый тоннель')
    o = a.parse_args()
    home = os.path.join(ROOT, o.id)
    meta = json.load(open(os.path.join(home, 'city.json'), encoding='utf-8'))
    X0, Y0, X1, Y1 = meta['box']
    pad = 40
    cy = 111132.95 - 559.82 * math.cos(2 * math.radians(meta['lat']))
    cx = 111412.84 * math.cos(math.radians(meta['lat'])) - 93.5 * math.cos(3 * math.radians(meta['lat']))
    bb = (meta['lon'] + (X0 - pad) / cx, meta['lat'] - (Y1 + pad) / cy, meta['lon'] + (X1 + pad) / cx, meta['lat'] - (Y0 - pad) / cy)
    cache = os.path.join(o.cache, o.id, 'bridges')  # тот же слой, что у bridges.py
    os.makedirs(cache, exist_ok=True)
    fs = None if os.path.exists(os.path.join(cache, 'segment.parquet')) else s3()
    table = load(fs, cache, o.release or meta['source']['release'], 'theme=transportation/type=segment', bb, ['subtype', 'class', 'names', 'level_rules', 'road_flags', 'rail_flags', 'connectors'])
    low = Low(table, meta)
    city = low.city
    tiles = {tuple(map(int, k.split('_'))): [] for k in meta['tiles']}
    raw = {k: open(os.path.join(home, f'{k[0]}_{k[1]}.json'), encoding='utf-8').read() for k in tiles}
    data = {k: json.loads(v) for k, v in raw.items()}
    ids = [(b['i'], b.get('k')) for t in data.values() for b in t.get('b', [])]
    homes = [shapely.Polygon(np.cumsum(np.array(b['p']).reshape(-1, 2), axis=0) / 10 + (i * T, j * T)).buffer(0) for (i, j), t in data.items() for b in t.get('b', [])]
    built = STRtree(homes)

    ups = []
    need = low.need()
    for k in ('road', 'foot'):
        mine = [n for n in need if city.segs[n[0]]['k'] == k]
        if not mine:
            continue
        net, z = (low.roads if k == 'road' else low.walks)(mine)
        line = [c for c in chains(city, net, z) if (city.segs[c[0][0]]['k'] == 'foot') == (k == 'foot')]
        count = defaultdict(int)
        for chain in line:
            for v in {v for _, run in chain for _, v in run}:
                count[v] += 1
        for c in line:
            r = record(city, net, z, c, {v for v, n in count.items() if n > 1})
            r['net'], r['depth'] = net, z
            r['runs'] = [(i, min(run[0][0], run[-1][0]), max(run[0][0], run[-1][0])) for i, run in c]
            ups.append(r)

    # дороги, которых на карте не было из-за участка ниже земли: возвращаем всё, что на земле
    dug = defaultdict(list)
    for r in ups:
        for i, a_, b_ in r['runs']:
            dug[i].append((a_, b_))
    back = []
    for i, s in enumerate(city.segs):
        if not s['lost']:
            continue
        skip = list(dug[i])
        for a_, b_, _ in s['down']:
            a_, b_ = a_ * s['L'], b_ * s['L']
            if i in low.lost or (s['c'] == 'service' and b_ - a_ > ARCH) or (s['k'] == 'foot' and not low.below(i, a_, b_)):
                skip.append((a_, b_))
        d = 0.0
        for a_, b_ in sorted(skip) + [(s['L'], s['L'])]:
            if a_ - d > 3:
                back.append((s, substring(s['g'], d, a_)))
            d = max(d, b_)

    top = lambda r, p: float(np.interp(r['axis'].project(p), *zip(*r['z'])))
    roofs = set()
    for r in ups:
        s = r['s']
        k = s['k']
        r['w'] = max(WIDE, s['w']) if k == 'foot' else s['w']
        half = r['w'] / 2 + walk(s['c'])
        if k == 'road':
            aside(r, half, homes, built, ids)
        deck = r['axis'].buffer(half + 0.2, cap_style='flat')
        spans = []
        # что над выемкой: там перекрытие, если под него хватает глубины
        for j in city.tree.query(deck, predicate='intersects'):
            q = city.segs[int(j)]
            if int(j) in r['segs']:
                continue
            big = q['k'] == 'rail' or q['c'] in BIG | LOCAL
            over = q['g'].intersection(deck.buffer(q['w'] / 2 + walk(q['c'])))
            for part in getattr(over, 'geoms', [over]):
                if part.geom_type != 'LineString' or part.length < 0.5:
                    continue
                m = part.interpolate(0.5, normalized=True)
                e = q['g'].project(m)
                if low.sunk(q, e) or r['net'].at(r['depth'], int(j), e) > 0.1 or low.up(q, e) >= OPEN or top(r, m) < (TIGHT if s['c'] in LOCAL else ROOM[k]) + ROOF[k] - (0.5 if big else 0.8):
                    continue
                # дорожка вдоль улицы — не пересечение
                if part.length > half * 5 and not big:
                    continue
                x = part.buffer(q['w'] / 2 + (2.2 if q['k'] == 'rail' else walk(q['c']) + 0.8), cap_style='flat').intersection(deck)
                for b in getattr(x, 'geoms', [x]):
                    if b.geom_type == 'Polygon' and b.area > 0.5:
                        at = [r['axis'].project(shapely.Point(c)) for c in b.exterior.coords]
                        spans.append([min(at), max(at)])
        # дом на пути выемки: под ним тоже перекрытие, если глубины хватает
        for j in built.query(deck, predicate='intersects') if k == 'road' else []:
            x = homes[int(j)].intersection(deck)
            for b in getattr(x, 'geoms', [x]):
                if b.geom_type == 'Polygon' and b.area > 0.3:
                    at = [r['axis'].project(shapely.Point(c)) for c in b.exterior.coords]
                    if min(np.interp([min(at), max(at)], *zip(*r['z']))) >= TIGHT + ROOF[k] - 0.5:
                        spans.append([min(at) - 0.5, max(at) + 0.5])
        full = ROOM[k] + ROOF[k] - 0.4
        ok = [d for d in np.arange(0, r['axis'].length, 0.5) if np.interp(d, *zip(*r['z'])) >= full]
        under = []
        for u in sorted([max(0, a), min(r['axis'].length, b)] for a, b in spans):
            if under and u[0] <= under[-1][1] + (10 if k == 'road' else 8):
                under[-1][1] = max(under[-1][1], u[1])
            else:
                under.append(u)
        # переход закрыт весь, кроме лестниц
        if k == 'foot' and ok:
            under = []
            for d in ok:
                if under and d - under[-1][1] < 0.6:
                    under[-1][1] = d
                else:
                    under.append([d, d])
            under = [u for u in under if u[1] - u[0] > 1]
        r['u'] = under
        cover = shapely.unary_union([substring(r['axis'], *u).buffer(half + 0.4, cap_style='flat') for u in under]) if under else shapely.Polygon()
        r['open'] = r['axis'].buffer(half + 0.3, cap_style='flat').difference(cover)
        # выезд, целиком накрытый «домом» (со снимка обвели сам съезд): дом остаётся навесом
        hit = [int(j) for j in built.query(r['open'], predicate='intersects') if homes[j].intersection(r['open']).area > 0.3 and ids[j][1] != 'roof']
        for j in hit:
            if k == 'road' and homes[j].intersection(r['open']).area > homes[j].area * 0.25:
                roofs.add(j)
        r['hit'] = [homes[j] for j in hit if j not in roofs]
        if o.list and r['hit']:
            print([(round(b.centroid.x), round(b.centroid.y), round(b.area), round(b.intersection(r['open']).area, 1)) for b in r['hit']])
        if o.list:
            m = r['axis'].interpolate(0.5, normalized=True)
            steep = max([abs(b[1] - a[1]) / (b[0] - a[0]) for a, b in zip(r['z'], r['z'][1:])])
            print(f"  {s['c']:12} {s['n'][:26]:26} ({m.x:.0f},{m.y:.0f}) длина {r['axis'].length:.0f} глубина {max(h for _, h in r['z']):.1f} уклон {steep:.2f} закрыто {[[round(v) for v in u] for u in under]} дома {len(r['hit'])} {round(sum(b.intersection(r['open']).area for b in r['hit']))} м²")

    def ints(coords, k):
        c = np.round((np.asarray(coords)[:, :2] - (k[0] * T, k[1] * T)) * 10).astype(int)
        return np.diff(c, axis=0, prepend=np.zeros((1, 2), int)).ravel().tolist()

    def around(g, pad):
        x0, y0, x1, y1 = g.bounds
        for i in range(math.floor((x0 - pad) / T), math.floor((x1 + pad) / T) + 1):
            for j in range(math.floor((y0 - pad) / T), math.floor((y1 + pad) / T) + 1):
                if (i, j) in tiles and g.distance(shapely.box(i * T, j * T, (i + 1) * T, (j + 1) * T)) < pad:
                    yield i, j

    stat = defaultdict(int)
    for n, r in enumerate(sorted(ups, key=lambda r: (r['s']['id'], r['axis'].coords[0]))):
        s = r['s']
        e = {'i': f't{n}', 'c': s['c'], 'w': r['w'], **({'n': s['n']} if s['n'] else {}),
             'z': [round(v * q) for d, h in r['z'] for v, q in ((d, 10), (h, 100))], **({'u': [round(v * 10) for u in r['u'] for v in u]} if r['u'] else {})}
        for k in around(r['axis'], 40):
            tiles[k].append({**e, 'p': ints(r['axis'].coords, k)})
        stat[s['k'], 'с перекрытием' if r['u'] else 'спуск'] += 1
    for j in sorted(roofs):
        k = (math.floor(homes[j].centroid.x / T), math.floor(homes[j].centroid.y / T))
        tiles[k].append({'b': ids[j][0]})
        stat['навес'] += 1
    for s, g in back:
        for k in around(g, 20):
            q = g.intersection(shapely.box(k[0] * T - 20, k[1] * T - 20, (k[0] + 1) * T + 20, (k[1] + 1) * T + 20))
            for q in getattr(q, 'geoms', [q]):
                p = ints(q.simplify(0.3).coords, k) if q.geom_type == 'LineString' and q.length > 1 else []
                if len(p) >= 4:
                    tiles[k].append({'c': s['c'], 'w': s['w'], **({'n': s['n']} if s['n'] else {}), 'p': p})
        stat['вернулись на карту'] += 1

    size = 0
    for (i, j), list_ in tiles.items():
        t = data[i, j]
        t.pop('d', None)
        if list_:
            t['d'] = list_
        text = json.dumps(t, ensure_ascii=False, separators=(',', ':')) + '\n'
        size += len(text) - len(raw[i, j])
        if text != raw[i, j]:
            open(os.path.join(home, f'{i}_{j}.json'), 'w', encoding='utf-8').write(text)
    print(o.id, dict(stat), 'дорог вернулось, км', round(sum(g.length for _, g in back) / 1000, 1), 'квадратов', sum(1 for v in tiles.values() if v), 'прибавка', size, 'байт')


if __name__ == '__main__':
    main()
