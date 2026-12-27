#!/usr/bin/env python3
"""
Район настоящего города для режима «Город»: открытая карта Overture Maps → файлы cities/<id>/.

    pip install pyarrow shapely numpy
    python3 tools/city/fetch_overture.py --id bishkek-asanbaj --name "Бишкек, Асанбай" \
        --lat 42.8204 --lon 74.6184 --size 1000

Берёт здания, дороги, зелень и деревья (S3-хранилище Overture, без ключа) и рельеф
(Terrain Tiles, 30 м). Правки пользователя сюда не попадают — они живут в браузере.
Источники и лицензии — cities/README.md. Формат файлов — js/model/city.js.
"""
import argparse, gzip, json, math, os, ssl, urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.fs as pafs
import pyarrow.parquet as pq
import shapely
from shapely.geometry import box

BUCKET = 'overturemaps-us-west-2'
ROOT = os.path.join(os.path.dirname(__file__), '..', '..', 'cities')
CA = os.environ.get('SSL_CERT_FILE') or os.environ.get('AWS_CA_BUNDLE')

# вид здания: класс Overture → наш (js/model/city.js, KINDS)
KIND = {
    'apartments': 'apartments', 'residential': 'apartments', 'dormitory': 'apartments', 'house': 'house', 'detached': 'house', 'semidetached_house': 'house',
    'terrace': 'house', 'school': 'school', 'university': 'school', 'college': 'school', 'kindergarten': 'kindergarten', 'retail': 'retail', 'commercial': 'retail',
    'supermarket': 'retail', 'kiosk': 'shed', 'office': 'office', 'hotel': 'office', 'government': 'public', 'public': 'public', 'civic': 'public', 'hospital': 'public',
    'mosque': 'public', 'church': 'public', 'sports_centre': 'public', 'pavilion': 'retail', 'industrial': 'industrial', 'warehouse': 'industrial', 'manufacture': 'industrial',
    'garage': 'garage', 'garages': 'garage', 'shed': 'shed', 'service': 'shed', 'hut': 'shed', 'roof': 'roof', 'shelter': 'roof', 'carport': 'roof',
}
# ширина дороги, м — когда в карте её нет
ROAD = {
    'motorway': 14, 'trunk': 13, 'primary': 11, 'secondary': 9, 'tertiary': 8, 'residential': 6, 'unclassified': 6, 'living_street': 5, 'service': 4, 'pedestrian': 4,
    'footway': 2, 'path': 1.5, 'cycleway': 2, 'steps': 2, 'track': 3, 'unknown': 4,
}
AREA = {
    'grass': 'grass', 'park': 'park', 'garden': 'park', 'flowerbed': 'grass', 'village_green': 'grass', 'recreation_ground': 'park', 'meadow': 'grass', 'cemetery': 'grass',
    'pitch': 'pitch', 'track': 'pitch', 'playground': 'playground', 'school': 'yard', 'kindergarten': 'yard', 'construction': 'construction', 'theme_park': 'park',
}
ORDER = ['yard', 'construction', 'park', 'grass', 'water', 'parking', 'pitch', 'playground']


def s3():
    proxy = os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy')
    kw = {'proxy_options': proxy} if proxy else {}
    if CA:
        kw['tls_ca_file_path'] = CA
    return pafs.S3FileSystem(anonymous=True, region='us-west-2', **kw)


def load(fs, release, path, bb):
    """Строки слоя, которые задевают прямоугольник bb = (lon0, lat0, lon1, lat1)."""
    files = [f.path for f in fs.get_file_info(pafs.FileSelector(f'{BUCKET}/release/{release}/{path}')) if f.path.endswith('.parquet')]

    def scan(p):
        f = pq.ParquetFile(fs.open_input_file(p))
        cols = {f.metadata.schema.column(i).path: i for i in range(len(f.metadata.schema))}
        hit = []
        for g in range(f.metadata.num_row_groups):
            st = {k: f.metadata.row_group(g).column(cols['bbox.' + k]).statistics for k in ('xmin', 'xmax', 'ymin', 'ymax')}
            if st['xmin'].min <= bb[2] and st['xmax'].max >= bb[0] and st['ymin'].min <= bb[3] and st['ymax'].max >= bb[1]:
                hit.append(g)
        if not hit:
            return []
        t = f.read_row_groups(hit)
        b = t['bbox'].combine_chunks()
        get = lambda k: pc.struct_field(b, k)
        m = pc.and_(pc.and_(pc.less_equal(get('xmin'), bb[2]), pc.greater_equal(get('xmax'), bb[0])), pc.and_(pc.less_equal(get('ymin'), bb[3]), pc.greater_equal(get('ymax'), bb[1])))
        return t.filter(m).to_pylist()

    with ThreadPoolExecutor(16) as ex:
        return [r for rows in ex.map(scan, files) for r in rows]


def heights(lat, lon, size, step, cx, cy):
    """Сетка высот, м: север-запад → юго-восток. Сильно сглажена: в съёмке 30 м видны сами дома, а не только земля."""
    from collections import defaultdict
    tiles = {}

    def dem(la, lo):
        key = (math.floor(la), math.floor(lo))
        if key not in tiles:
            ns, ew = ('N' if key[0] >= 0 else 'S'), ('E' if key[1] >= 0 else 'W')
            url = f'https://elevation-tiles-prod.s3.amazonaws.com/skadi/{ns}{abs(key[0]):02d}/{ns}{abs(key[0]):02d}{ew}{abs(key[1]):03d}.hgt.gz'
            ctx = ssl.create_default_context(cafile=CA) if CA else None
            raw = gzip.decompress(urllib.request.urlopen(url, context=ctx).read())
            n = int(math.sqrt(len(raw) // 2))
            tiles[key] = np.frombuffer(raw, '>i2').reshape(n, n).astype(float)
        d = tiles[key]
        n = len(d) - 1
        return d[int(round((key[0] + 1 - la) * n)), int(round((lo - key[1]) * n))]

    pad = 12  # клеток про запас: сглаживание у края берёт соседей
    n = int(size / step) + 1
    g = np.array([[dem(lat - (-size / 2 + (j - pad) * step) / cy, lon + (-size / 2 + (i - pad) * step) / cx) for i in range(n + 2 * pad)] for j in range(n + 2 * pad)])
    k = np.exp(-0.5 * (np.arange(-pad, pad + 1) / 3.0) ** 2)
    k /= k.sum()
    g = np.apply_along_axis(lambda r: np.convolve(r, k, 'valid'), 0, g)
    g = np.apply_along_axis(lambda r: np.convolve(r, k, 'valid'), 1, g)
    return g


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('--id', required=True)
    a.add_argument('--name', required=True)
    a.add_argument('--lat', type=float, required=True)
    a.add_argument('--lon', type=float, required=True)
    a.add_argument('--size', type=int, default=1000, help='сторона района, м')
    a.add_argument('--tile', type=int, default=500, help='сторона квадрата, м')
    a.add_argument('--release', help='выпуск Overture; по умолчанию последний')
    o = a.parse_args()
    if o.size % (2 * o.tile):
        raise SystemExit('сторона района должна делиться на две стороны квадрата')

    fs = s3()
    release = o.release or sorted(f.base_name for f in fs.get_file_info(pafs.FileSelector(f'{BUCKET}/release')))[-1]
    cy = 111132.95 - 559.82 * math.cos(2 * math.radians(o.lat))
    cx = 111412.84 * math.cos(math.radians(o.lat)) - 93.5 * math.cos(3 * math.radians(o.lat))
    half = o.size / 2
    pad = 40
    bb = (o.lon - (half + pad) / cx, o.lat - (half + pad) / cy, o.lon + (half + pad) / cx, o.lat + (half + pad) / cy)
    # координаты плана: x — на восток, y — на юг, как в проекте дома
    to_plan = lambda g: shapely.transform(g, lambda c: np.c_[(c[:, 0] - o.lon) * cx, (o.lat - c[:, 1]) * cy])
    geo = lambda r: to_plan(shapely.from_wkb(r['geometry']))
    polys = lambda g: [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area > 1]
    lines = lambda g: [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'LineString' and p.length > 0.5]

    region = box(-half, -half, half, half)
    n = o.size // o.tile
    tiles = {(i - n // 2, j - n // 2): {'b': [], 'r': [], 'a': [], 't': []} for i in range(n) for j in range(n)}
    key = lambda x, y: (math.floor(x / o.tile), math.floor(y / o.tile))

    def ints(coords, k):
        """Дециметры от угла квадрата; первая точка целиком, дальше — приращения."""
        out, px, py = [], 0, 0
        for x, y in coords:
            ix, iy = round((x - k[0] * o.tile) * 10), round((y - k[1] * o.tile) * 10)
            if out and (ix, iy) == (px, py):
                continue
            out += [ix - px, iy - py]
            px, py = ix, iy
        return out

    def name(r):
        n = r.get('names') or {}
        common = dict(n.get('common') or [])
        return common.get('ru') or n.get('primary') or ''

    for r in sorted(load(fs, release, 'theme=buildings/type=building', bb), key=lambda r: r['id']):
        if r.get('is_underground'):
            continue
        for p in polys(geo(r))[:1]:
            c = p.centroid
            k = key(c.x, c.y)
            p = p.simplify(0.15)
            if k not in tiles or p.area < 8:
                continue
            b = {'i': r['id'].replace('-', '')[:12], 'p': ints(p.exterior.coords[:-1], k)}
            if r.get('num_floors'):
                b['f'] = int(r['num_floors'])
            if r.get('height'):
                b['h'] = round(r['height'], 1)
            if KIND.get(r.get('class')):
                b['k'] = KIND[r['class']]
            if name(r):
                b['n'] = name(r)
            tiles[k]['b'].append(b)

    # дорога и зелень лежат в каждом квадрате, который задевают: квадрат рисуется сам, без соседей
    def cut(g, k, margin):
        return g.intersection(box(k[0] * o.tile - margin, k[1] * o.tile - margin, (k[0] + 1) * o.tile + margin, (k[1] + 1) * o.tile + margin))

    for r in sorted(load(fs, release, 'theme=transportation/type=segment', bb), key=lambda r: r['id']):
        if r['subtype'] != 'road' or any((l.get('value') or 0) < 0 for l in r.get('level_rules') or []):
            continue
        cls = r['class'] or 'unknown'
        g = geo(r)
        for k in tiles:
            for part in lines(cut(g, k, 20)):
                e = {'c': cls, 'w': ROAD.get(cls, 4), 'p': ints(part.simplify(0.2).coords, k)}
                if name(r):
                    e['n'] = name(r)
                if len(e['p']) >= 4:
                    tiles[k]['r'].append(e)

    areas = [(AREA.get(r['class']), r) for r in load(fs, release, 'theme=base/type=land_use', bb)]
    areas += [('water', r) for r in load(fs, release, 'theme=base/type=water', bb)]
    areas += [('parking', r) for r in load(fs, release, 'theme=base/type=infrastructure', bb) if r['class'] == 'parking']
    areas += [('park', r) for r in load(fs, release, 'theme=base/type=land', bb) if r['subtype'] == 'forest']
    for kind, r in sorted((x for x in areas if x[0]), key=lambda x: (ORDER.index(x[0]), x[1]['id'])):
        g = geo(r)
        for k in tiles:
            for part in polys(cut(g, k, 2)) if g.geom_type in ('Polygon', 'MultiPolygon') else []:
                tiles[k]['a'].append({'k': kind, 'p': ints(part.simplify(0.3).exterior.coords[:-1], k)})

    for r in load(fs, release, 'theme=base/type=land', bb):
        if r['class'] == 'tree':
            c = geo(r)
            k = key(c.x, c.y)
            if k in tiles and region.contains(c):
                tiles[k]['t'] += ints([(c.x, c.y)], k)

    step = 50
    h = heights(o.lat, o.lon, o.size, step, cx, cy)
    base = float(np.floor(h.min()))
    out = os.path.join(ROOT, o.id)
    os.makedirs(out, exist_ok=True)
    dump = lambda f, d: open(os.path.join(out, f), 'w', encoding='utf-8').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')) + '\n')
    for (i, j), t in tiles.items():
        dump(f'{i}_{j}.json', t)
    dump('city.json', {
        'version': 1, 'id': o.id, 'name': o.name, 'lat': o.lat, 'lon': o.lon, 'tile': o.tile, 'tiles': [f'{i}_{j}' for i, j in tiles],
        'heights': {'x0': -half, 'y0': -half, 'step': step, 'nx': h.shape[1], 'ny': h.shape[0], 'base': base, 'dm': [int(round((v - base) * 10)) for v in h.ravel()]},
        'source': {'release': release, 'text': '© участники OpenStreetMap, Microsoft · Overture Maps'},
    })
    for k, t in tiles.items():
        print(k, {n: len(v) for n, v in t.items()}, 'с этажностью', sum('f' in b for b in t['b']))
    print('перепад высот, м:', round(float(h.max() - h.min()), 1))


if __name__ == '__main__':
    main()
