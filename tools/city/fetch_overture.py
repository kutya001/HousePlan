#!/usr/bin/env python3
"""
Настоящий город для режима «Город»: открытая карта Overture Maps → файлы cities/<id>/.

    pip install pyarrow shapely numpy pillow
    python3 tools/city/fetch_overture.py --id bishkek --name "Бишкек" --lat 42.8759 --lon 74.6037 --box=-30,-12,30,20
    node tools/city/overview.mjs bishkek

box — границы в километрах от центра: запад, север, восток, юг (y — на юг). Берёт здания, дороги,
зелень, воду, деревья и населённые пункты (S3-хранилище Overture, без ключа) и рельеф (Terrain Tiles, 30 м).
Скачанное складывает в --cache: повторная сборка сеть не трогает. Второй скрипт дополняет папку
крупными зданиями для вида издалека. Правки пользователя сюда не попадают — они живут в браузере.
Источники и лицензии — cities/README.md. Формат файлов — js/model/city.js.
"""
import argparse, glob, gzip, json, math, os, ssl, urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.fs as pafs
import pyarrow.parquet as pq
import shapely
from PIL import Image, ImageDraw

BUCKET = 'overturemaps-us-west-2'
ROOT = os.path.join(os.path.dirname(__file__), '..', '..', 'cities')
CA = os.environ.get('SSL_CERT_FILE') or os.environ.get('AWS_CA_BUNDLE')

# вид здания: класс Overture → наш (js/model/city.js, CITY_KINDS)
KIND = {
    'apartments': 'apartments', 'residential': 'apartments', 'dormitory': 'apartments', 'house': 'house', 'detached': 'house', 'semidetached_house': 'house',
    'terrace': 'house', 'school': 'school', 'university': 'school', 'college': 'school', 'kindergarten': 'kindergarten', 'retail': 'retail', 'commercial': 'retail',
    'supermarket': 'retail', 'kiosk': 'shed', 'office': 'office', 'hotel': 'office', 'government': 'public', 'public': 'public', 'civic': 'public', 'hospital': 'public',
    'mosque': 'public', 'church': 'public', 'sports_centre': 'public', 'pavilion': 'retail', 'industrial': 'industrial', 'warehouse': 'industrial', 'manufacture': 'industrial',
    'garage': 'garage', 'garages': 'garage', 'shed': 'shed', 'service': 'shed', 'hut': 'shed', 'roof': 'roof', 'shelter': 'roof', 'carport': 'roof',
}
# ширина дороги, м — в карте её нет
ROAD = {
    'motorway': 14, 'trunk': 13, 'primary': 11, 'secondary': 9, 'tertiary': 8, 'residential': 6, 'unclassified': 6, 'living_street': 5, 'service': 4, 'pedestrian': 4,
    'footway': 2, 'path': 1.5, 'cycleway': 2, 'steps': 2, 'track': 3, 'unknown': 4, 'rail': 3,
}
AREA = {
    'grass': 'grass', 'park': 'park', 'garden': 'park', 'flowerbed': 'grass', 'village_green': 'grass', 'recreation_ground': 'park', 'meadow': 'grass', 'cemetery': 'grass',
    'pitch': 'pitch', 'track': 'pitch', 'playground': 'playground', 'school': 'yard', 'kindergarten': 'yard', 'construction': 'construction', 'theme_park': 'park',
    'farmland': 'field', 'orchard': 'park', 'golf_course': 'park', 'industrial': 'yard', 'nature_reserve': None, 'quarry': 'construction', 'landfill': 'construction',
}
ORDER = ['field', 'yard', 'construction', 'park', 'grass', 'water', 'parking', 'pitch', 'playground']
STREAM = {'river': 14, 'canal': 9, 'stream': 2.5, 'ditch': 2, 'drain': 2}
PLACE = {'locality', 'neighborhood', 'macrohood', 'microhood', 'borough', 'localadmin'}

# цвета общего вида — те же, что у земли вблизи (js/editor/render/cityGround.js)
PAINT = {
    'ground': '#9aa582', 'field': '#a9a87c', 'yard': '#c9c6ba', 'construction': '#c4b79f', 'park': '#7d9a62', 'grass': '#8aa56c', 'water': '#7fa9c4', 'parking': '#8d9194',
    'pitch': '#7f9f7c', 'playground': '#cbb691', 'road': '#7a7975', 'roof': '#b9b0a4', 'house': '#a88a78',
}


def s3():
    proxy = os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy')
    kw = {'proxy_options': proxy} if proxy else {}
    if CA:
        kw['tls_ca_file_path'] = CA
    return pafs.S3FileSystem(anonymous=True, region='us-west-2', **kw)


def load(fs, cache, release, path, bb, cols):
    """Строки слоя, которые задевают прямоугольник bb = (lon0, lat0, lon1, lat1). Скачанное лежит в cache."""
    keep = os.path.join(cache, path.split('=')[-1] + '.parquet')
    if not os.path.exists(keep):
        files = [f.path for f in fs.get_file_info(pafs.FileSelector(f'{BUCKET}/release/{release}/{path}')) if f.path.endswith('.parquet')]

        def scan(p):
            f = pq.ParquetFile(fs.open_input_file(p))
            at = {f.metadata.schema.column(i).path: i for i in range(len(f.metadata.schema))}
            hit = []
            for g in range(f.metadata.num_row_groups):
                st = {k: f.metadata.row_group(g).column(at['bbox.' + k]).statistics for k in ('xmin', 'xmax', 'ymin', 'ymax')}
                if st['xmin'].min <= bb[2] and st['xmax'].max >= bb[0] and st['ymin'].min <= bb[3] and st['ymax'].max >= bb[1]:
                    hit.append(g)
            if not hit:
                return None
            t = f.read_row_groups(hit, columns=[*cols, 'id', 'geometry', 'bbox'])
            b = t['bbox'].combine_chunks()
            get = lambda k: pc.struct_field(b, k)
            m = pc.and_(pc.and_(pc.less_equal(get('xmin'), bb[2]), pc.greater_equal(get('xmax'), bb[0])), pc.and_(pc.less_equal(get('ymin'), bb[3]), pc.greater_equal(get('ymax'), bb[1])))
            return t.filter(m).drop_columns(['bbox'])

        with ThreadPoolExecutor(16) as ex:
            got = [t for t in ex.map(scan, files) if t is not None and len(t)]
        pq.write_table(pa.concat_tables(got, promote_options='permissive'), keep)
    t = pq.read_table(keep).sort_by('id')
    print(path, len(t), flush=True)
    return t


class Dem:
    """Высоты съёмки по градусным клеткам."""

    def __init__(self, cache):
        self.cache = cache
        self.tiles = {}

    def tile(self, la, lo):
        if (la, lo) not in self.tiles:
            name = f"{'N' if la >= 0 else 'S'}{abs(la):02d}{'E' if lo >= 0 else 'W'}{abs(lo):03d}.hgt.gz"
            keep = os.path.join(self.cache, name)
            if not os.path.exists(keep):
                ctx = ssl.create_default_context(cafile=CA) if CA else None
                raw = urllib.request.urlopen(f'https://elevation-tiles-prod.s3.amazonaws.com/skadi/{name[:3]}/{name}', context=ctx).read()
                open(keep, 'wb').write(raw)
            raw = gzip.decompress(open(keep, 'rb').read())
            n = int(math.sqrt(len(raw) // 2))
            self.tiles[la, lo] = np.frombuffer(raw, '>i2').reshape(n, n).astype(float)
        return self.tiles[la, lo]

    def grid(self, x0, y0, nx, ny, step, at, blur):
        """Сетка высот, м: север-запад → юго-восток. Сглажена: в съёмке 30 м видны сами дома, а не только земля."""
        fine = 3  # точек съёмки на клетку в каждую сторону
        s = step / fine
        k = max(1, round(blur / s))
        pad = 3 * k + fine
        xs = x0 + (np.arange((nx - 1) * fine + 1 + 2 * pad) - pad) * s
        ys = y0 + (np.arange((ny - 1) * fine + 1 + 2 * pad) - pad) * s
        lon, lat = at(xs, ys)
        g = np.zeros((len(ys), len(xs)))
        for la in range(math.floor(lat.min()), math.floor(lat.max()) + 1):
            for lo in range(math.floor(lon.min()), math.floor(lon.max()) + 1):
                j = np.nonzero(np.floor(lat) == la)[0]
                i = np.nonzero(np.floor(lon) == lo)[0]
                if not len(i) or not len(j):
                    continue
                d = self.tile(la, lo)
                n = len(d) - 1
                g[np.ix_(j, i)] = d[np.ix_(np.round((la + 1 - lat[j]) * n).astype(int), np.round((lon[i] - lo) * n).astype(int))]
        w = np.exp(-0.5 * (np.arange(-3 * k, 3 * k + 1) / k) ** 2)
        w /= w.sum()
        for ax in (0, 1):
            g = np.apply_along_axis(lambda r: np.convolve(r, w, 'valid'), ax, g)
        return g[fine:-fine or None:fine, fine:-fine or None:fine][:ny, :nx]


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('--id', required=True)
    a.add_argument('--name', required=True)
    a.add_argument('--lat', type=float, required=True)
    a.add_argument('--lon', type=float, required=True)
    a.add_argument('--box', required=True, help='запад,север,восток,юг — км от центра, y на юг')
    a.add_argument('--tile', type=int, default=1000, help='сторона квадрата, м')
    a.add_argument('--release', help='выпуск Overture; по умолчанию последний')
    a.add_argument('--lake', type=float, help='высота воды большого озера за краем карты, м над морем')
    a.add_argument('--flats', type=int, help='обычная этажность жилых домов, если карта её не знает; без ключа — 5')
    a.add_argument('--cache', default=os.path.join(os.path.expanduser('~'), '.cache', 'houseplan-city'))
    a.add_argument('--replaces', default='', help='id прежних карт через запятую: их правки подойдут к этой')
    o = a.parse_args()
    X0, Y0, X1, Y1 = [float(v) * 1000 for v in o.box.split(',')]
    T = o.tile
    if any(v % T for v in (X0, Y0, X1, Y1)):
        raise SystemExit('границы должны делиться на сторону квадрата')

    fs = s3()
    release = o.release or sorted(f.base_name for f in fs.get_file_info(pafs.FileSelector(f'{BUCKET}/release')))[-1]
    cache = os.path.join(o.cache, o.id)
    os.makedirs(cache, exist_ok=True)
    cy = 111132.95 - 559.82 * math.cos(2 * math.radians(o.lat))
    cx = 111412.84 * math.cos(math.radians(o.lat)) - 93.5 * math.cos(3 * math.radians(o.lat))
    lonlat = lambda x, y: (o.lon + np.asarray(x) / cx, o.lat - np.asarray(y) / cy)
    pad = 40
    bb = (o.lon + (X0 - pad) / cx, o.lat - (Y1 + pad) / cy, o.lon + (X1 + pad) / cx, o.lat - (Y0 - pad) / cy)
    # координаты плана: x — на восток, y — на юг, как в проекте дома
    plan = lambda t: shapely.transform(shapely.from_wkb(t['geometry'].to_numpy(zero_copy_only=False)), lambda c: np.c_[(c[:, 0] - o.lon) * cx, (o.lat - c[:, 1]) * cy])
    get = lambda path, *cols: load(fs, cache, release, path, bb, cols)
    parts = lambda g, kind: [p for p in getattr(g, 'geoms', [g]) if p.geom_type == kind]

    tiles = defaultdict(lambda: {'b': [], 'r': [], 'a': [], 't': []})
    ok = lambda k: X0 <= k[0] * T < X1 and Y0 <= k[1] * T < Y1

    def ints(coords, k):
        """Дециметры от угла квадрата; первая точка целиком, дальше — приращения."""
        c = np.round((np.asarray(coords)[:, :2] - (k[0] * T, k[1] * T)) * 10).astype(int)
        c = c[np.r_[True, np.any(c[1:] != c[:-1], axis=1)]]
        return np.diff(c, axis=0, prepend=np.zeros((1, 2), int)).ravel().tolist()

    def spread(g, margin):
        """Квадраты, которые задевает объект, и его кусок в каждом: квадрат рисуется сам, без соседей."""
        x0, y0, x1, y1 = g.bounds
        for i in range(math.floor((x0 - margin) / T), math.floor((x1 + margin) / T) + 1):
            for j in range(math.floor((y0 - margin) / T), math.floor((y1 + margin) / T) + 1):
                if not ok((i, j)):
                    continue
                box = (i * T - margin, j * T - margin, (i + 1) * T + margin, (j + 1) * T + margin)
                part = g if x0 >= box[0] and y0 >= box[1] and x1 <= box[2] and y1 <= box[3] else shapely.clip_by_rect(g, *box)
                if not part.is_empty:
                    yield (i, j), part

    def name(n):
        return (dict((n or {}).get('common') or []).get('ru') or (n or {}).get('primary') or '') if n else ''

    # общий вид рисуем вдвое крупнее и уменьшаем: края сглажены
    M = 12.5
    W, H = round((X1 - X0) / M), round((Y1 - Y0) / M)
    img = Image.new('RGB', (W * 2, H * 2), PAINT['ground'])
    draw = ImageDraw.Draw(img)
    px = lambda c: [((x - X0) * 2 / M, (y - Y0) * 2 / M) for x, y in np.asarray(c)[:, :2]]

    # ── земля ──
    areas = []
    for path, pick in [
        ('theme=base/type=land_use', lambda c, s: AREA.get(c)),
        ('theme=base/type=water', lambda c, s: 'water'),
        ('theme=base/type=infrastructure', lambda c, s: 'parking' if c == 'parking' else None),
        ('theme=base/type=land', lambda c, s: 'park' if s == 'forest' else None),
    ]:
        t = get(path, 'class', 'subtype')
        for g, c, s, i in zip(plan(t), t['class'].to_pylist(), t['subtype'].to_pylist(), t['id'].to_pylist()):
            kind = pick(c, s)
            if c == 'tree':
                k = (math.floor(g.x / T), math.floor(g.y / T))
                if ok(k):
                    tiles[k]['t'].append((g.x, g.y))
            if not kind:
                continue
            if kind == 'water' and 'Line' in g.geom_type:
                g = g.buffer(STREAM.get(c, 2) / 2, cap_style='flat', quad_segs=2)
            areas.append((ORDER.index(kind), i, kind, g))
    for _, _, kind, g in sorted(areas, key=lambda x: x[:2]):
        for p in parts(g, 'Polygon'):
            if p.area < 4:
                continue
            draw.polygon(px(p.exterior.coords), fill=PAINT[kind])
            for k, q in spread(p, 2):
                for r in parts(q, 'Polygon'):
                    r = r.simplify(0.4)
                    if r.area > 2:
                        tiles[k]['a'].append({'k': kind, 'p': ints(r.exterior.coords[:-1], k)})

    # ── дороги ──
    t = get('theme=transportation/type=segment', 'subtype', 'class', 'names', 'level_rules')
    roads = []
    for g, sub, c, n, lv in zip(plan(t), *(t[k].to_pylist() for k in ('subtype', 'class', 'names', 'level_rules'))):
        if sub not in ('road', 'rail') or any((l.get('value') or 0) < 0 for l in lv or []):
            continue
        c = 'rail' if sub == 'rail' else c if c in ROAD else 'unknown'
        roads.append((ROAD[c], c, name(n), g))
        for k, part in spread(g, 20):
            for q in parts(part, 'LineString'):
                e = {'c': c, 'w': ROAD[c], 'p': ints(q.simplify(0.3).coords, k)}
                if n and name(n):
                    e['n'] = name(n)
                if len(e['p']) >= 4:
                    tiles[k]['r'].append(e)
    for w, c, _, g in sorted(roads, key=lambda r: r[0]):
        if w >= 5 and g.geom_type == 'LineString':
            draw.line(px(g.coords), fill=PAINT['road'], width=max(1, round(w * 1.5 * 2 / M)))

    # ── здания ──
    t = get('theme=buildings/type=building', 'class', 'names', 'num_floors', 'height', 'is_underground')
    geo = plan(t)
    ids = t['id'].to_pylist()
    count = floors = 0
    for i, (g, c, n, f, h, under) in enumerate(zip(geo, *(t[k].to_pylist() for k in ('class', 'names', 'num_floors', 'height', 'is_underground')))):
        if under:
            continue
        p = max(parts(g, 'Polygon'), key=lambda q: q.area, default=None)
        if p is None or p.area < 10:
            continue
        m = p.centroid
        k = (math.floor(m.x / T), math.floor(m.y / T))
        if not ok(k):
            continue
        p = p.simplify(0.25)
        b = {'i': ids[i].replace('-', '')[:12], 'p': ints(p.exterior.coords[:-1], k)}
        if len(b['p']) < 6:
            continue
        if f:
            b['f'] = int(f)
            floors += 1
        if h:
            b['h'] = round(h, 1)
        if KIND.get(c):
            b['k'] = KIND[c]
        if n and name(n):
            b['n'] = name(n)
        tiles[k]['b'].append(b)
        count += 1
        draw.polygon(px(p.exterior.coords), fill=PAINT['roof' if p.area > 330 else 'house'])

    # ── населённые пункты ──
    t = get('theme=divisions/type=division', 'subtype', 'names', 'population', 'country')
    places = []
    for g, sub, n, pop in zip(plan(t), *(t[k].to_pylist() for k in ('subtype', 'names', 'population'))):
        if sub in PLACE and name(n) and X0 <= g.x < X1 and Y0 <= g.y < Y1:
            places.append({'n': name(n), 'x': round(g.x), 'y': round(g.y), 'k': 'town' if sub in ('locality', 'localadmin') else 'area', **({'p': pop} if pop else {})})
    places.sort(key=lambda p: (-p.get('p', 0), p['k'] != 'town', p['n']))

    # ── рельеф: сам город и горы вокруг ──
    dem = Dem(cache)
    grid = lambda x0, y0, x1, y1, step, blur: dem.grid(x0, y0, round((x1 - x0) / step) + 1, round((y1 - y0) / step) + 1, step, lonlat, blur)
    near = grid(X0, Y0, X1, Y1, 100, 90)
    F = 500
    fx0, fy0, fx1, fy1 = X0 - 40000, Y0 - 40000, X1 + 40000, Y1 + 40000
    far = grid(fx0, fy0, fx1, fy1, F, 160)
    base = float(math.floor(near.min()))
    packed = lambda g, k: {'nx': g.shape[1], 'ny': g.shape[0], 'd': np.diff(np.round((g - base) * k).astype(int), axis=1, prepend=0).ravel().tolist()}

    out = os.path.join(ROOT, o.id)
    os.makedirs(out, exist_ok=True)
    for f in glob.glob(os.path.join(out, '*.json')):
        os.remove(f)
    dump = lambda f, d: open(os.path.join(out, f), 'w', encoding='utf-8').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')) + '\n')
    keys = sorted(k for k, t in tiles.items() if any(t.values()))
    for k in keys:
        t = tiles[k]
        t['t'] = ints(t['t'], k) if t['t'] else []
        dump(f'{k[0]}_{k[1]}.json', {n: v for n, v in t.items() if v})
    dump('heights.json', {
        # построчно: первое число строки целиком, дальше приращения
        'near': {'x0': X0, 'y0': Y0, 'step': 100, 'k': 10, **packed(near, 10)},
        'far': {'x0': fx0, 'y0': fy0, 'step': F, 'k': 1, **packed(far, 1)},
    })
    img.resize((W, H), Image.LANCZOS).save(os.path.join(out, 'overview.webp'), quality=72, method=6)
    dump('city.json', {
        'version': 2, 'id': o.id, 'name': o.name, 'lat': o.lat, 'lon': o.lon, 'tile': T, 'box': [X0, Y0, X1, Y1], 'base': base,
        **({'lake': o.lake} if o.lake is not None else {}), **({'flats': o.flats} if o.flats else {}),
        'tiles': [f'{i}_{j}' for i, j in keys], 'buildings': count, 'known': floors, 'places': places,
        **({'replaces': o.replaces.split(',')} if o.replaces else {}),
        'source': {'release': release, 'text': '© участники OpenStreetMap, Microsoft · Overture Maps'},
    })
    print('квадратов', len(keys), 'зданий', count, 'с этажностью', floors, 'мест', len(places), 'высоты', near.min(), near.max(), far.max())


if __name__ == '__main__':
    main()
