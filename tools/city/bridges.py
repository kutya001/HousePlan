#!/usr/bin/env python3
"""
Мосты, эстакады и путепроводы для режима «Город»: метки Overture Maps → поле v в готовых квадратах cities/<id>/.

    python3 tools/city/bridges.py bishkek --release 2026-12-16.0

Запускают после fetch_overture.py; повторный запуск заменяет только поле v — здания, дороги и дополнения enrich.py
остаются как были. Карта знает, где мост и что он выше, но не знает высоты. Её считаем здесь один раз на весь город:
над чужой дорогой или рельсами — просвет, от него вниз по улицам — спуски (и по примыкающим: где улица поднята, поднят
и перекрёсток), плавно и без уступов. Каждая запись целиком лежит во всех квадратах, которые задевает, поэтому высота
на границе квадратов сходится. Без пересечения под мостом (река, канал) — невысокая плита или одни перила.
Формат записей — js/model/city.js, рисует js/geometry/cityBridges.js.
"""
import argparse, heapq, json, math, os
from collections import defaultdict

import numpy as np
import shapely
from shapely.ops import substring
from shapely.strtree import STRtree

from fetch_overture import ROAD, ROOT, load, s3

FOOT = {'footway', 'path', 'cycleway', 'steps', 'pedestrian', 'track'}
BIG = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary'}
LOCAL = {'residential', 'unclassified', 'living_street'}
STEP = 2.0  # м: шаг, с которым считаем высоту
SLAB = {'road': 1.0, 'rail': 1.2, 'foot': 0.35}  # м: от верха моста до низа балок — как в cityBridges.js
ROOM = {'road': 5.2, 'rail': 6.5, 'foot': 3.0}  # м: просвет над дорогой, рельсами, тропинкой
SLOPE = {'big': 0.06, 'small': 0.08, 'rail': 0.03, 'foot': 0.5}  # уклон спуска; у пешеходов — лестница
STEEP = {'road': 0.13, 'rail': 0.07}  # круче не делаем, даже если внизу тесно
RAMP = 0.12  # пологая тропинка вместо лестницы, если подъём невысок
LOW = 1.3  # м: на столько приподнят длинный мост через реку
OPEN = 2.4  # м: ниже — насыпь, под мостом не пройти; как в cityBridges.js
LONG = 12  # м: мостик короче — вровень с дорогой, только с перилами
T = 1000


def kind(c):
    return 'rail' if c == 'rail' else 'foot' if c in FOOT else 'road'


def walk(c):
    """Тротуар с бордюром: как в cityRoadNet.js."""
    return 2.6 if c in BIG else 1.9 if c in LOCAL else 0


def ups(row):
    """Участки моста: [(от, до — доли длины, уровень, помечен ли мостом)]."""
    out = {}
    for f in (row['road_flags'] or []) + (row['rail_flags'] or []):
        if 'is_bridge' in (f['values'] or []):
            a, b = f['between'] or (0, 1)
            out[round(a, 5), round(b, 5)] = [1, True]
    for l in row['level_rules'] or []:
        if (l['value'] or 0) > 0:
            a, b = l['between'] or (0, 1)
            k = round(a, 5), round(b, 5)
            out[k] = [l['value'], out.get(k, [0, False])[1]]
    return [(a, b, lv, br) for (a, b), (lv, br) in sorted(out.items())]


def downs(row):
    """Участки ниже земли: [(от, до — доли длины, уровень)]; тоннель без уровня — уровень −1."""
    out = {}
    for f in (row['road_flags'] or []) + (row['rail_flags'] or []):
        if 'is_tunnel' in (f['values'] or []):
            a, b = f['between'] or (0, 1)
            out[round(a, 5), round(b, 5)] = -1
    for l in row['level_rules'] or []:
        if (l['value'] or 0) < 0:
            a, b = l['between'] or (0, 1)
            out[round(a, 5), round(b, 5)] = l['value']
    return [(a, b, lv) for (a, b), lv in sorted(out.items())]


class City:
    def __init__(self, table, meta, low=False):
        """low — оставить и то, что ниже земли: им занимается tunnels.py."""
        lat, lon = meta['lat'], meta['lon']
        cy = 111132.95 - 559.82 * math.cos(2 * math.radians(lat))
        cx = 111412.84 * math.cos(math.radians(lat)) - 93.5 * math.cos(3 * math.radians(lat))
        geo = shapely.transform(shapely.from_wkb(table['geometry'].to_numpy(zero_copy_only=False)), lambda c: np.c_[(c[:, 0] - lon) * cx, (lat - c[:, 1]) * cy])
        self.segs = []
        self.low = []  # переходы под землёй: (ось, половина ширины)
        for g, row in zip(geo, table.drop_columns(['geometry']).to_pylist()):
            if row['subtype'] not in ('road', 'rail') or g.geom_type != 'LineString':
                continue
            if not low and any((l['value'] or 0) < 0 for l in row['level_rules'] or []):
                # Рельсы и проезды сквозь дома, гаражи и карьеры мостам не мешают. Переход под землёй — тоже, но под высоким
                # мостом у него должен быть просвет. Улицу мост проходит поверху, как обычную: сколько ей не хватит, докопает tunnels.py
                if row['subtype'] == 'road' and kind(row['class']) == 'foot':
                    self.low.append((g, ROAD[row['class']] / 2))
                if row['subtype'] == 'rail' or row['class'] not in BIG | LOCAL:
                    continue
            c = 'rail' if row['subtype'] == 'rail' else row['class'] if row['class'] in ROAD else 'unknown'
            n = row['names'] or {}
            self.segs.append({
                'id': row['id'], 'g': g, 'L': g.length, 'c': c, 'k': kind(c), 'w': ROAD[c], 'n': dict(n.get('common') or []).get('ru') or n.get('primary') or '',
                'at': sorted({(min(1.0, max(0.0, k['at'])) * g.length, k['connector_id']) for k in row['connectors'] or []}), 'up': ups(row),
                **({'down': downs(row), 'lost': any((l['value'] or 0) < 0 for l in row['level_rules'] or [])} if low else {}),
            })
        self.tree = STRtree([s['g'] for s in self.segs])
        self.roads_at = defaultdict(int)  # узел → сколько лучей улиц (без тропинок)
        for s in self.segs:
            for d, c in s['at']:
                self.roads_at[c, s['k']] += (d > 0.5) + (d < s['L'] - 0.5)

    def level(self, s, d):
        return max([lv for a, b, lv, _ in s['up'] if a * s['L'] - 1 <= d <= b * s['L'] + 1] or [0])

    def crossings(self, i, a=0.0, b=None):
        """Что пересекает дорогу i на [a, b] и не соединено с ней там: [(s, номер, s на той дороге)]."""
        s = self.segs[i]
        part = substring(s['g'], a, s['L'] if b is None else b)
        if part.geom_type != 'LineString':
            return
        own = {c: d for d, c in s['at']}
        for j in self.tree.query(part, predicate='intersects'):
            q = self.segs[j]
            if j == i:
                continue
            x = part.intersection(q['g'])
            for p in getattr(x, 'geoms', [x]):
                p = p.interpolate(0.5, normalized=True) if p.geom_type == 'LineString' else p
                d, e = s['g'].project(p), q['g'].project(p)
                # тот же узел — перекрёсток на одном уровне; рельсы с дорогой — всегда пересечение
                if (s['k'] == 'rail') == (q['k'] == 'rail') and any(c in own and abs(own[c] - d) < 1 and abs(k - e) < 1 for k, c in q['at']):
                    continue
                yield d, int(j), e

    def under(self, i, d, j, e, margin):
        """Какой кусок оси i стоит над дорогой j у пересечения: [s0, s1], запас margin от её края."""
        s, q = self.segs[i], self.segs[j]
        low = substring(q['g'], max(0, e - 40), min(q['L'], e + 40)).buffer(q['w'] / 2 + margin, cap_style='flat')
        deck = substring(s['g'], max(0, d - 60), min(s['L'], d + 60)).buffer(s['w'] / 2 + walk(s['c']) + 0.2, cap_style='flat')
        x = low.intersection(deck)
        x = min(getattr(x, 'geoms', [x]), key=lambda p: p.distance(s['g'].interpolate(d)))
        if x.is_empty or x.geom_type != 'Polygon':
            return d - 5, d + 5
        at = [s['g'].project(shapely.Point(c)) for c in x.exterior.coords]
        return min(at), max(at)


def grade(c):
    return SLOPE['rail'] if c == 'rail' else SLOPE['foot'] if c in FOOT else SLOPE['big'] if c in BIG else SLOPE['small']


class Net:
    """Дороги вокруг мостов, нарезанные по 2 м: узлы общие, поэтому высота сходится на любом перекрёстке."""

    def __init__(self, city, sources):
        self.city = city
        picked = set()
        for i, a, b, *_ in sources:
            g = substring(city.segs[i]['g'], a, b).buffer(450 if city.segs[i]['k'] == 'rail' else 260)
            picked.update(int(j) for j in city.tree.query(g, predicate='intersects') if (city.segs[int(j)]['k'] == 'rail') == (city.segs[i]['k'] == 'rail'))
        self.nodes = []  # (сегмент, s)
        self.adj = []
        self.line = {}  # сегмент → [(s, узел)]
        joint = {}
        for i in sorted(picked):
            s = city.segs[i]
            stops = sorted({0.0, s['L'], *(d for d, _ in s['at'])})
            at = {d: c for d, c in s['at']}
            line = []
            for k, d in enumerate(stops):
                if k and d - stops[k - 1] < 0.01:
                    continue
                if k:
                    n = max(1, round((d - stops[k - 1]) / STEP))
                    for m in range(1, n):
                        line.append((stops[k - 1] + (d - stops[k - 1]) * m / n, self._node()))
                key = (at.get(d) or f'{i}:{d}', s['k'] == 'rail')
                if key not in joint:
                    joint[key] = self._node()
                line.append((d, joint[key]))
            for (d0, u), (d1, v) in zip(line, line[1:]):
                if u != v:
                    self.adj[u].append((v, d1 - d0, i))
                    self.adj[v].append((u, d1 - d0, i))
            self.line[i] = line
        # от оси до края улицы спуск ещё не начинается: лестница — от тротуара, боковая улица — от кромки
        self.flat = set()
        reach = defaultdict(float)
        arms = defaultdict(int)
        for i, line in self.line.items():
            s = city.segs[i]
            for d, c in s['at']:
                if s['k'] == 'road':
                    v = joint[c, False]
                    reach[v] = max(reach[v], s['w'] / 2 + walk(s['c']) + 0.4)
                    arms[v] += (d > 0.5) + (d < s['L'] - 0.5)
        for i, line in self.line.items():
            s = city.segs[i]
            for d, v in line:
                if v in reach and (s['k'] == 'foot' or arms[v] > 2):
                    for (d0, a), (d1, b) in zip(line, line[1:]):
                        if max(abs(d0 - d), abs(d1 - d)) <= reach[v] + STEP * 0.6:
                            self.flat |= {(a, b, i), (b, a, i)}

    def _node(self):
        self.adj.append([])
        return len(self.adj) - 1

    def spread(self, sources, boost, foot=True, base=None):
        """Высота от мостов вниз по дорогам: в каждом узле — самый высокий из спусков; [высота], [от какого моста]."""
        h = [0.0] * len(self.adj)
        src = [None] * len(self.adj)
        heap = []

        def put(v, z, k):
            if z > h[v] + 1e-6:
                h[v], src[v] = z, k
                heapq.heappush(heap, (-z, v))

        for k, (i, a, b, z, *_) in enumerate(sources):
            for d, v in self.line[i]:
                if a - STEP <= d <= b + STEP and (foot or self.city.segs[i]['k'] != 'foot'):
                    put(v, z, k)
        for v, z in enumerate(base or []):
            put(v, z, None)
        while heap:
            z, v = heapq.heappop(heap)
            if -z < h[v] - 1e-6:
                continue
            for w, l, i in self.adj[v]:
                c = self.city.segs[i]['c']
                if c in FOOT and not foot:
                    continue
                if base and c not in FOOT:
                    continue
                g = grade(c) * (1 if c in FOOT else boost.get(src[v], 1))
                if c in FOOT and -z < 1.7:
                    g = RAMP
                if (v, w, i) in self.flat:
                    g = 0
                put(w, h[v] - g * l, src[v])
        return h, src

    def smooth(self, h, hold):
        """Скруглить переломы: среднее с соседями по дорогам; hold — где высота не меньше нужной."""
        near = [[w for w, _, i in a if self.city.segs[i]['c'] not in FOOT] for a in self.adj]
        live = set(v for v, z in enumerate(h) if z > 0)
        for _ in range(20):
            live |= {w for v in live for w in near[v]}
        z = list(h)
        for _ in range(36):
            n = {v: (z[v] * 2 + sum(z[w] for w in near[v]) * 2 / len(near[v])) / 4 for v in live if near[v]}
            for v, q in n.items():
                z[v] = max(q, hold.get(v, 0))
        return [q - 0.03 if q > 0.03 else 0.0 for q in z]

    def landed(self, z, foot):
        """Тропинки приходят к дорогам на их высоте: лестница начинается у самой дороги. В тупике — земля."""
        def slope(i):
            c = self.city.segs[i]['c']
            return 0.6 if c in FOOT else STEEP['rail' if c == 'rail' else 'road']

        ends = [v for v, a in enumerate(self.adj) if len(a) == 1]
        low = [1e9] * len(z)
        self._lower(low, [(0.0, v) for v in ends], slope, lambda c: True)
        z = [min(p, c) for p, c in zip(z, low)]
        foot = [min(p, c) for p, c in zip(foot, low)]
        cap = [1e9] * len(z)
        heap = []
        for v, a in enumerate(self.adj):
            if any(self.city.segs[i]['c'] not in FOOT for _, _, i in a):
                heap.append((z[v], v))
        self._lower(cap, heap, slope, lambda c: c in FOOT)
        return [max(p, min(q, c)) for p, q, c in zip(z, foot, cap)]

    def _lower(self, cap, heap, slope, test):
        """Не выше, чем можно подняться по дорогам от данных точек [(высота, узел)]."""
        for q, v in heap:
            cap[v] = q
        heapq.heapify(heap)
        while heap:
            q, v = heapq.heappop(heap)
            if q > cap[v] + 1e-6:
                continue
            for w, l, i in self.adj[v]:
                up = 0 if (v, w, i) in self.flat else slope(i) * l
                if test(self.city.segs[i]['c']) and q + up < cap[w] - 1e-6:
                    cap[w] = q + up
                    heapq.heappush(heap, (cap[w], w))

    def at(self, z, i, d):
        """Высота дороги i в точке s = d."""
        line = self.line.get(i)
        if not line:
            return 0.0
        for (d0, u), (d1, v) in zip(line, line[1:]):
            if d <= d1 + 1e-6:
                return z[u] + (z[v] - z[u]) * min(1, max(0, (d - d0) / (d1 - d0)))
        return z[line[-1][1]]


def solve(city):
    segs = city.segs
    need, flat, water = [], [], []
    for i, s in enumerate(segs):
        for a, b, lv, br in s['up']:
            a, b = a * s['L'], b * s['L']
            hit = [(d, j, e) for d, j, e in city.crossings(i, a, b) if city.level(segs[j], e) < lv and not (s['k'] == 'foot' and segs[j]['k'] == 'foot')]
            for d, j, e in hit:
                need.append((i, d, j, e))
            if not hit and s['k'] != 'rail' and br:
                (water if s['k'] == 'road' and b - a >= LONG else flat).append((i, a, b))

    def tops(net, z):
        """Мосты, которые должны быть не ниже: [(дорога, от, до, высота)]."""
        out = []
        for i, d, j, e in need:
            low = net.at(z, j, e) if net else 0
            u = city.under(i, d, j, e, 1.5)
            k = segs[i]['k']
            for a, b in [u]:
                # спуск может начаться уже за краем этой дороги — на следующей
                out.append((i, max(0, a), min(segs[i]['L'], b), low + ROOM[segs[j]['k']] + SLAB[k]))
        return out

    # мосты через реку: приподняты, если до перекрёстка хватает места на спуск
    for i, a, b in water:
        s = segs[i]
        room = min([(a - d if d < a else d - b if d > b else 0) for d, c in s['at'] if city.roads_at[c, 'road'] > 2] or [1e9])
        for d, c in s['at']:
            if 0 < d < s['L'] or city.roads_at[c, 'road'] > 2:
                continue
            # улица продолжается следующим куском: до его ближайшего перекрёстка
            off = a if d == 0 else s['L'] - b
            for q in segs_with(city, c):
                if q is s or q['k'] != 'road':
                    continue
                e = next(k for k, v in q['at'] if v == c)
                room = min([room, *(off + abs(k - e) for k, v in q['at'] if v != c and city.roads_at[v, 'road'] > 2)])
        z = min(LOW, (room - 8) * SLOPE['big'])
        if z < 0.5:
            flat.append((i, a, b))
        else:
            need.append((i, None, a, b, z))
    low = [(i, a, b, z) for n in need if len(n) == 5 for i, _, a, b, z in [n]]
    need[:] = [n for n in need if len(n) == 4]

    net, z, boost, extra = None, None, {}, []
    first = tops(None, None) + low
    net = Net(city, first)
    z = [0.0] * len(net.adj)
    for turn in range(40):
        sources = tops(net, z) + low + extra
        h, src = net.spread(sources, boost, foot=False)
        hold = {}
        for i, a, b, top, *_ in sources:
            for d, v in net.line[i]:
                if a <= d <= b and segs[i]['k'] != 'foot':
                    hold[v] = max(hold.get(v, 0), top + 0.03)
        z = net.smooth(h, hold)
        zf, _ = net.spread(sources, {}, base=z)
        z = net.landed(z, zf)
        # спуск не должен перегораживать другую дорогу: или пройти над ней, или кончиться раньше
        clash = 0
        for i, line in net.line.items():
            if not any(z[v] > 0.25 for _, v in line):
                continue
            for d, j, e in city.crossings(i):
                p, q = net.at(z, i, d), net.at(z, j, e)
                if p <= 0.25 or p < q or (p == q and i < j) or segs[j]['k'] == 'foot' and segs[i]['k'] == 'foot':
                    continue
                want = q + ROOM[segs[j]['k']] + SLAB[segs[i]['k']]
                if p >= want - 0.4:
                    continue
                clash += 1
                k = min(((abs(d - dd), v) for dd, v in line), default=(0, 0))[1]
                rail = segs[i]['k'] == 'rail'
                known = boost.get(src[k], 1)
                if p < want * 0.62 and segs[i]['k'] != 'foot' and grade(segs[i]['c']) * known < STEEP['rail' if rail else 'road'] and segs[j]['k'] != 'foot':
                    boost[src[k]] = min(known * 1.25, STEEP['rail' if rail else 'road'] / grade(segs[i]['c']) + 1e-6)
                elif segs[j]['k'] != 'foot' or p > want * 0.62:
                    a, b = city.under(i, d, j, e, 1.5)
                    if not any(x[0] == i and abs(x[1] - max(0, a)) < 1 for x in extra):
                        extra.append((i, max(0, a), min(segs[i]['L'], b), want))
                    else:
                        clash -= 1
                else:
                    clash -= 1
        # на спуск не хватило места (тупик, лестница прямо в дорогу) — оставляем на земле
        for n in list(need) if turn == 2 else []:
            i, d, j, e = n
            if net.at(z, i, d) < net.at(z, j, e) + ROOM[segs[j]['k']] + SLAB[segs[i]['k']] - 0.5:
                need.remove(n)
                clash += 1
        if turn > 2 and not clash:
            break
    print('шагов', turn + 1, 'осталось помех', clash)
    return net, z, flat


_with = {}


def segs_with(city, c):
    if not _with:
        for s in city.segs:
            for _, k in s['at']:
                _with.setdefault(k, []).append(s)
    return _with.get(c, [])


def chains(city, net, z):
    """Поднятые дороги — цепочками от перекрёстка до перекрёстка: [[(сегмент, от, до)]] одной улицы."""
    segs = city.segs
    parts = []  # (сегмент, узлы с s)
    for i, line in net.line.items():
        run = []
        for k, (d, v) in enumerate(line):
            up = z[v] > 0 or (k and z[line[k - 1][1]] > 0) or (k + 1 < len(line) and z[line[k + 1][1]] > 0)
            if up:
                run.append((d, v))
            if (not up or k == len(line) - 1) and len(run) > 1:
                if max(z[q] for _, q in run) > 0.12:
                    parts.append([i, run])
                run = []
            elif not up:
                run = []
    ends = defaultdict(list)
    for k, (i, run) in enumerate(parts):
        ends[run[0][1]].append((k, 0))
        ends[run[-1][1]].append((k, 1))
    arms = defaultdict(int)
    for i, run in parts:
        for m, (_, v) in enumerate(run):
            arms[v] += (m > 0) + (m < len(run) - 1)
    used = set()
    out = []

    def follow(k, side):
        """Соседний кусок той же улицы за концом side."""
        i, run = parts[k]
        v = run[-1 if side else 0][1]
        if arms[v] != 2:
            return None
        for q, e in ends[v]:
            if q != k and q not in used and (segs[parts[q][0]]['c'], segs[parts[q][0]]['n']) == (segs[i]['c'], segs[i]['n']):
                return q, e
        return None

    for k in range(len(parts)):
        if k in used:
            continue
        used.add(k)
        line = [(k, False)]
        for side in (1, 0):
            cur, s = k, side
            while (nxt := follow(cur, s)):
                q, e = nxt
                used.add(q)
                # e — каким концом он примыкает; дальше идём от другого
                item = (q, e == 1) if side else (q, e == 0)
                line.append(item) if side else line.insert(0, item)
                cur, s = q, 1 - e
        out.append([(parts[q][0], parts[q][1][::-1] if back else parts[q][1]) for q, back in line])
    return out


def thin(pts, tol):
    """Лишние точки ломаной (s, z) убрать."""
    if len(pts) < 3:
        return pts
    keep = [0, len(pts) - 1]
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        best, at = tol, None
        for k in range(a + 1, b):
            t = (pts[k][0] - pts[a][0]) / (pts[b][0] - pts[a][0])
            d = abs(pts[a][1] + (pts[b][1] - pts[a][1]) * t - pts[k][1])
            if d > best:
                best, at = d, k
        if at:
            keep.append(at)
            stack += [(a, at), (at, b)]
    return [pts[k] for k in sorted(keep)]


def record(city, net, z, chain, nodes):
    """Цепочка → запись с общей осью и высотой вдоль неё."""
    s = city.segs[chain[0][0]]
    pts, prof, total = [], [], 0.0
    for i, run in chain:
        g = city.segs[i]['g']
        cut = [d for d, _ in run]
        for (d0, u), (d1, v) in zip(run, run[1:]):
            if not prof:
                prof.append((0.0, z[u]))
            total += abs(d1 - d0)
            prof.append((total, z[v]))
        part = substring(g, cut[0], cut[-1])
        # узлы других дорог остаются вершинами: по ним сходятся перекрёстки
        stops = [0, *sorted(abs(d - cut[0]) for d, v in run[1:-1] if v in nodes), part.length]
        for a, b in zip(stops, stops[1:]):
            q = list(substring(part, a, b).simplify(0.3).coords)
            pts += q if not pts else q[1:]
    axis = shapely.LineString(pts)
    k = axis.length / total
    return {'s': s, 'axis': axis, 'z': [(d * k, h) for d, h in thin(prof, 0.02)], 'segs': {i for i, _ in chain}}


def aside(r, others, homes, built):
    """
    Мост задевает дом: отодвинуть его ось плавной дугой ровно настолько, чтобы пройти рядом. Дома не трогаем.
    Низенький домик под высоким мостом остаётся под пролётом (r['over']). Возвращает, скольких домов обойти не удалось.
    """
    axis, L = r['axis'], r['axis'].length
    half = r['w'] / 2 + walk(r['s']['c'])
    height = lambda d: float(np.interp(d, *zip(*r['z'])))
    r['over'] = []

    def hits(line, side):
        deck = line.buffer(side, cap_style='flat')
        out = []
        for j in built.query(deck, predicate='intersects'):
            x = homes[int(j)].intersection(deck)
            at = [axis.project(shapely.Point(c)) for g in getattr(x, 'geoms', [x]) if g.geom_type == 'Polygon' and g.area > 0.3 for c in g.exterior.coords]
            if at and max(height(min(at)), height(max(at))) > 0.6:  # ниже — та же улица, что и была: дом стоит на ней и без моста
                out.append((int(j), min(at), max(at)))
        return out

    left = hits(axis, half)
    for h in list(left):
        if min(height(h[1]), height(h[2])) > 4.4 and homes[h[0]].area < 60:
            r['over'].append([h[1] - 0.6, h[2] + 0.6])
            left.remove(h)
    if not left:
        return 0
    cum = np.linspace(0, L, max(3, round(L / 2)) + 1)
    pts = np.array([axis.interpolate(d).coords[0] for d in cum])
    way = np.gradient(pts, axis=0)
    way /= np.linalg.norm(way, axis=1)[:, None]
    norm = np.c_[-way[:, 1], way[:, 0]]
    best = None
    for sign in (1, -1):
        off = np.zeros(len(cum))
        for j, a, b in left:
            # сколько не хватает от дома до края моста, если уйти в эту сторону
            q = np.array(homes[j].exterior.segmentize(0.5).coords)
            d = np.array([axis.project(shapely.Point(c)) for c in q])
            near = (d >= a - 1) & (d <= b + 1)
            k = np.array([np.argmin(abs(cum - e)) for e in d])
            o = np.einsum('ij,ij->i', q - pts[k], norm[k]) * sign
            need = o[near].max() + half + 0.6
            run = np.clip(np.minimum(a - 1.5, 28), 2.4, None), np.clip(np.minimum(L - b - 1.5, 28), 2.4, None)
            t = np.where(cum < a - 1.5, 1 - (a - 1.5 - cum) / run[0], np.where(cum > b + 1.5, 1 - (cum - b - 1.5) / run[1], 1)).clip(0, 1)
            off = np.maximum(off, need * t * t * (3 - 2 * t))
        # у самой земли мост сходится с улицей; рядом с другим мостом — не залезать на его асфальт
        if off[0] > 0.05 or off[-1] > 0.05 or off.max() > 9:
            continue
        line = shapely.LineString(pts + norm * (off * sign)[:, None])
        if len(hits(line, half + 0.1)) or any(line.distance(q['axis']) < (r['w'] + q['w']) / 2 + 0.3 and line.distance(q['axis']) < axis.distance(q['axis']) - 0.3 and q['axis'].distance(axis) > 0.5 for q in others):
            continue
        if best is None or off.max() < best[0]:
            best = off.max(), line
    if best is None:
        return len(left)
    r['was'] = axis
    r['axis'] = shapely.LineString(best[1].simplify(0.05).coords)
    k = r['axis'].length / L
    r['z'] = [(d * k, h) for d, h in r['z']]
    r['over'] = [[a * k, b * k] for a, b in r['over']]
    print('  обходит дом:', r['s']['c'], r['s']['n'], [round(v) for v in axis.interpolate(0.5, normalized=True).coords[0]], 'на', round(best[0], 1), 'м, ширина', r['w'], 'из', r['s']['w'])
    return 0


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('id')
    a.add_argument('--release', help='выпуск Overture; по умолчанию — тот, из которого собран город')
    a.add_argument('--cache', default=os.path.join(os.path.expanduser('~'), '.cache', 'houseplan-city'))
    o = a.parse_args()
    home = os.path.join(ROOT, o.id)
    meta = json.load(open(os.path.join(home, 'city.json'), encoding='utf-8'))
    X0, Y0, X1, Y1 = meta['box']
    pad = 40
    cy = 111132.95 - 559.82 * math.cos(2 * math.radians(meta['lat']))
    cx = 111412.84 * math.cos(math.radians(meta['lat'])) - 93.5 * math.cos(3 * math.radians(meta['lat']))
    bb = (meta['lon'] + (X0 - pad) / cx, meta['lat'] - (Y1 + pad) / cy, meta['lon'] + (X1 + pad) / cx, meta['lat'] - (Y0 - pad) / cy)
    # своя папка: fetch_overture.py хранит тот же слой, но без меток мостов
    cache = os.path.join(o.cache, o.id, 'bridges')
    os.makedirs(cache, exist_ok=True)
    fs = None if os.path.exists(os.path.join(cache, 'segment.parquet')) else s3()
    table = load(fs, cache, o.release or meta['source']['release'], 'theme=transportation/type=segment', bb, ['subtype', 'class', 'names', 'level_rules', 'road_flags', 'rail_flags', 'connectors'])
    city = City(table, meta)
    net, z, flat = solve(city)

    line = chains(city, net, z)
    count = defaultdict(int)
    for chain in line:
        for v in {v for _, run in chain for _, v in run}:
            count[v] += 1
    ups_ = [record(city, net, z, c, {v for v, n in count.items() if n > 1}) for c in line]
    # слои: пересекаются в плане, но не соединены — кто выше, тот в следующем слое
    tree = STRtree([r['axis'] for r in ups_])
    top = lambda r, p: float(np.interp(r['axis'].project(p), *zip(*r['z'])))
    for r in ups_:
        r['l'] = 1
        r['w'] = r['s']['w']
    for _ in range(4):
        for i, r in enumerate(ups_):
            for j in tree.query(r['axis'], predicate='intersects'):
                q = ups_[int(j)]
                x = r['axis'].intersection(q['axis'])
                p = x if x.geom_type == 'Point' else x.representative_point()
                if q is not r and top(r, p) > top(q, p) + 2 and r['l'] <= q['l']:
                    r['l'] = q['l'] + 1
                    # вся связка поднимается вместе: у перекрёстка слой один
                    for t in ups_:
                        if t is not r and t['axis'].distance(r['axis']) < 0.2 and abs(top(t, r['axis'].interpolate(r['axis'].project(t['axis'].boundary.geoms[0]))) - top(r, t['axis'].boundary.geoms[0])) < 0.3 and t is not q:
                            t['l'] = max(t['l'], r['l'])

    # тропинка по краю моста — это его тротуар: своей плиты у неё нет
    for r in ups_:
        if r['s']['k'] != 'foot':
            continue
        for j in tree.query(r['axis'], predicate='dwithin', distance=9):
            q = ups_[int(j)]
            m = [r['axis'].interpolate(k / 8, normalized=True) for k in range(1, 8)]
            wide = q['s']['w'] / 2 + walk(q['s']['c']) + 0.8
            if q['s']['k'] == 'road' and q['s']['g'] is not r['s']['g'] and sum(p.distance(q['axis']) < wide and abs(top(q, p) - top(r, p)) < 2 for p in m) >= 6:
                r['j'] = True

    tiles = {tuple(map(int, k.split('_'))): [] for k in meta['tiles']}

    def ints(coords, k):
        c = np.round((np.asarray(coords)[:, :2] - (k[0] * T, k[1] * T)) * 10).astype(int)
        return np.diff(c, axis=0, prepend=np.zeros((1, 2), int)).ravel().tolist()

    def put(axis, make):
        x0, y0, x1, y1 = axis.bounds
        for i in range(math.floor((x0 - 40) / T), math.floor((x1 + 40) / T) + 1):
            for j in range(math.floor((y0 - 40) / T), math.floor((y1 + 40) / T) + 1):
                if (i, j) in tiles and axis.distance(shapely.box(i * T, j * T, (i + 1) * T, (j + 1) * T)) < 40:
                    tiles[i, j].append(make((i, j)))

    # дома, сквозь которые прошёл бы мост
    homes = []
    for (i, j) in tiles:
        for b in json.load(open(os.path.join(home, f'{i}_{j}.json'), encoding='utf-8')).get('b', []):
            if b.get('k') != 'roof':
                homes.append(shapely.Polygon(np.cumsum(np.array(b['p']).reshape(-1, 2), axis=0) / 10 + (i * T, j * T)).buffer(0))
    built = STRtree(homes)
    for r in ups_:
        if 'j' in r:
            continue
        near = [ups_[int(j)] for j in tree.query(r['axis'], predicate='dwithin', distance=40) if ups_[int(j)] is not r]
        # не обойти — попробовать мост поуже
        for r['w'] in [round(r['s']['w'] * k, 1) for k in (1, 0.85, 0.7)]:
            left = aside(r, near, homes, built)
            if not left:
                break
        else:
            r['w'] = r['s']['w']
            print('  дом на пути моста:', r['s']['c'], r['s']['n'], [round(v) for v in r['axis'].interpolate(0.5, normalized=True).coords[0]])

    # каналы и реки под поднятыми мостами: там пролёт, а не насыпь
    water = []
    for (i, j) in tiles:
        for q in json.load(open(os.path.join(home, f'{i}_{j}.json'), encoding='utf-8')).get('a', []):
            if q['k'] == 'water':
                poly = shapely.Polygon(np.cumsum(np.array(q['p']).reshape(-1, 2), axis=0) / 10 + (i * T, j * T)).buffer(0)
                water += [w for w in getattr(poly, 'geoms', [poly]) if not w.is_empty]
    pools = STRtree(water)
    stat = defaultdict(int)
    for n, r in enumerate(sorted(ups_, key=lambda r: (r['s']['id'], r['axis'].coords[0]))):
        s = r['s']
        if 'j' in r:
            # только убрать с земли
            put(r['axis'], lambda k: {'c': s['c'], 'w': s['w'], 'j': 1, 'p': ints(r['axis'].coords, k)})
            stat[s['k'], 'по чужому мосту'] += 1
            continue
        half = r['w'] / 2 + walk(s['c'])
        spans = [list(u) for u in r.get('over', [])]
        deck = r['axis'].buffer(half + 0.2, cap_style='flat')
        # что под мостом: туда нельзя ставить опоры
        for j in city.tree.query(deck, predicate='intersects'):
            q = city.segs[int(j)]
            if int(j) in r['segs']:
                continue
            low = q['g'].intersection(deck.buffer(q['w'] / 2 + walk(q['c'])))
            for part in getattr(low, 'geoms', [low]):
                if part.geom_type != 'LineString' or part.length < 0.5:
                    continue
                # улица, которая идёт вдоль спуска, у его верха — под мостом, у низа — уже рядом с насыпью: смотрим и целиком, и по кускам
                n_ = max(1, round(part.length / 12)) if part.length > 40 else 1
                for piece in [part] + [substring(part, i / n_, (i + 1) / n_, normalized=True) for i in range(n_) if n_ > 1]:
                    m = piece.interpolate(0.5, normalized=True)
                    if top(r, m) < net.at(z, int(j), q['g'].project(m)) + OPEN:
                        continue
                    x = piece.buffer(q['w'] / 2 + 0.7, cap_style='flat').intersection(deck)
                    for b in getattr(x, 'geoms', [x]):
                        if b.geom_type == 'Polygon' and b.area > 0.5:
                            at = [r['axis'].project(shapely.Point(c)) for c in b.exterior.coords]
                            spans.append([min(at), max(at)])
        # переход под землёй: высокий мост стоит над ним на опорах
        for g, h in city.low:
            x = g.buffer(h + 0.7, cap_style='flat').intersection(deck) if g.distance(deck) < h else None
            for b in getattr(x, 'geoms', [x]):
                if b is not None and b.geom_type == 'Polygon' and b.area > 0.5 and top(r, b.centroid) >= OPEN:
                    at = [r['axis'].project(shapely.Point(c)) for c in b.exterior.coords]
                    spans.append([min(at), max(at)])
        for j in pools.query(deck, predicate='intersects') if s['k'] != 'foot' and max(h for _, h in r['z']) > LOW + 0.2 else []:
            low = water[int(j)].intersection(r['axis'])
            for part in getattr(low, 'geoms', [low]):
                if part.geom_type == 'LineString' and 1 < part.length < 80:
                    at = [r['axis'].project(shapely.Point(c)) for c in part.coords]
                    if min(top(r, shapely.Point(c)) for c in part.coords) > 1.6:
                        spans.append([min(at) - 0.5, max(at) + 0.5])
        spans = [[max(0, a), min(r['axis'].length, b)] for a, b in spans]
        spans.sort()
        under = []
        for u in spans:
            if under and u[0] <= under[-1][1] + 0.5:
                under[-1][1] = max(under[-1][1], u[1])
            else:
                under.append(u)
        e = {'i': f'v{n}', 'c': s['c'], 'w': r['w'], **({'n': s['n']} if s['n'] else {}), 'l': r['l'],
             'z': [round(v * k) for d, h in r['z'] for v, k in ((d, 10), (h, 100))], **({'u': [round(v * 10) for u in under for v in u]} if under else {})}
        put(r['axis'], lambda k: {**e, 'p': ints(r['axis'].coords, k), **({'q': ints(r['was'].coords, k)} if 'was' in r else {})})
        stat[s['k'], 'над дорогой' if under else 'невысокий'] += 1
    up = shapely.unary_union([r['axis'].buffer(1) for r in ups_ if 'j' not in r])
    for i, a_, b_ in flat:
        s = city.segs[i]
        axis = substring(s['g'], a_, b_).simplify(0.3)
        if axis.geom_type != 'LineString' or axis.length < 2 or axis.distance(up) < 0.5:
            continue
        put(axis, lambda k: {'c': s['c'], 'w': s['w'], 'p': ints(axis.coords, k)})
        stat[s['k'], 'вровень'] += 1

    size = 0
    for (i, j), list_ in tiles.items():
        f = os.path.join(home, f'{i}_{j}.json')
        raw = open(f, encoding='utf-8').read()
        t = json.loads(raw)
        t.pop('v', None)
        if list_:
            t['v'] = list_
        text = json.dumps(t, ensure_ascii=False, separators=(',', ':')) + '\n'
        size += len(text) - len(raw)
        if text != raw:
            open(f, 'w', encoding='utf-8').write(text)
    print(o.id, dict(stat), 'квадратов с мостами', sum(1 for v in tiles.values() if v), 'прибавка', size, 'байт')


if __name__ == '__main__':
    main()
