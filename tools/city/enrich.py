#!/usr/bin/env python3
"""
Дополнить карту города cities/<id>/ тем, чего нет в Overture: адреса и организации, назначение и этажность
зданий, настоящие деревья, остановки, светофоры и переходы. Запускать после fetch_overture.py.

    pip install pyarrow shapely numpy scipy rasterio scikit-learn pillow
    python3 tools/city/enrich.py bishkek --release 2026-12-16.0
    node tools/city/overview.mjs bishkek

Всё берётся из открытых хранилищ без ключа, скачанное лежит в --cache:
- метки OpenStreetMap (Daylight Map Distribution): адреса, названия, магазины, уличные предметы;
- Overture Places: организации;
- снимки Sentinel-2 конца ноября: солнце низко, и длина тени говорит об этажности. Модель учится на домах,
  этажность которых известна, и в журнал пишет, насколько ошибается в кварталах, которых не видела;
- карта высоты крон CHMv2 (Meta, WRI), 1 м: по ней — отдельные деревья.
Поля файлов квадратов — js/model/city.js, лицензии — cities/README.md. Оценки (e, z) отделены от фактов (f, k).
"""
import argparse, base64, glob, json, math, os, time, warnings
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.fs as pafs
import pyarrow.parquet as pq
import rasterio
import shapely
from PIL import Image
from rasterio.features import rasterize
from rasterio.warp import transform as warp
from rasterio.windows import from_bounds
from scipy.ndimage import gaussian_filter, map_coordinates, maximum_filter, median_filter, zoom
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, Polygon
from sklearn.ensemble import HistGradientBoostingClassifier, HistGradientBoostingRegressor
from sklearn.model_selection import GroupKFold, cross_val_predict

from fetch_overture import CA, ROOT, load, s3

DAYLIGHT = 'daylight-openstreetmap/parquet/osm_features/release=v1.58'
CROWNS = 'dataforgood-fb-data/forests/v2/global/dinov3_global_chm_v2_ml3/chm'
SENTINEL = 'sentinel-cogs/sentinel-s2-l2a-cogs'
# снимки: папка, азимут и высота солнца; ноябрь, без облаков и почти без снега
SCENES = {
    'bishkek': [
        ('43/T/DH/2021/11/S2A_43TDH_20211124_1_L2A', 169.2, 25.8), ('43/T/DH/2024/11/S2A_43TDH_20241125_0_L2A', 166.6, 25.2),
        ('43/T/DH/2025/11/S2A_43TDH_20251125_1_L2A', 169.2, 25.6), ('43/T/DH/2025/11/S2B_43TDH_20251125_0_L2A', 166.5, 25.2),
        ('43/T/DH/2025/11/S2C_43TDH_20251130_0_L2A', 166.4, 24.3), ('43/T/DH/2023/11/S2B_43TDH_20231126_0_L2A', 166.5, 25.1),
    ],
    'karakol': [
        ('43/T/GH/2023/12/S2B_43TGH_20231203_0_L2A', 167.3, 24.1), ('43/T/GH/2023/11/S2A_43TGH_20231121_0_L2A', 170.5, 26.8),
        ('43/T/GH/2024/11/S2A_43TGH_20241125_0_L2A', 170.3, 25.8), ('43/T/GH/2019/11/S2B_43TGH_20191117_1_L2A', 170.6, 27.7),
    ],
}
SUN = 25.2  # °: к такой высоте солнца приводится длина тени на всех снимках
ALONG = np.arange(-12, 101, 6)  # м от стены: внутри крыши и дальше по тени
OWN = ('d', 's', 'e', 'z')  # поля здания, которые пишет этот скрипт

# метки OpenStreetMap → вид здания (js/model/city.js, CITY_KINDS)
AMENITY = {
    **dict.fromkeys(('school', 'university', 'college', 'language_school'), 'school'), 'kindergarten': 'kindergarten',
    **dict.fromkeys(('place_of_worship', 'police', 'community_centre', 'clinic', 'public_bath', 'public_building', 'hospital', 'library', 'theatre', 'cinema', 'townhall', 'fire_station', 'courthouse'), 'public'),
    **dict.fromkeys(('cafe', 'restaurant', 'fast_food', 'bar', 'marketplace', 'pharmacy', 'fuel', 'car_wash'), 'retail'), 'bank': 'office',
}
ZONE = {
    'school': 'school', 'university': 'school', 'college': 'school', 'kindergarten': 'kindergarten', 'hospital': 'public', 'clinic': 'public', 'religious': 'public', 'stadium': 'public',
    'industrial': 'industrial', 'garages': 'garage', 'retail': 'retail', 'commercial': 'office',
}
OBJECTS = {('highway', 'bus_stop'): 'stop', ('highway', 'traffic_signals'): 'light', ('highway', 'crossing'): 'cross', ('highway', 'street_lamp'): 'lamp', ('amenity', 'bench'): 'bench', ('amenity', 'fountain'): 'fountain'}
# организация без названия — хотя бы чем занята
TRADE = {
    'pharmacy': 'Аптека', 'cafe': 'Кафе', 'restaurant': 'Ресторан', 'fast_food': 'Быстрое питание', 'bank': 'Банк', 'bar': 'Бар', 'dentist': 'Стоматология', 'clinic': 'Клиника', 'post_office': 'Почта',
    'convenience': 'Продукты', 'supermarket': 'Супермаркет', 'hairdresser': 'Парикмахерская', 'beauty': 'Салон красоты', 'clothes': 'Одежда', 'florist': 'Цветы', 'bakery': 'Пекарня', 'butcher': 'Мясо',
    'car_repair': 'Автосервис', 'hardware': 'Хозтовары', 'mobile_phone': 'Телефоны', 'electronics': 'Электроника', 'furniture': 'Мебель', 'bookmaker': 'Букмекер', 'laundry': 'Химчистка',
}


def fs_of(region):
    proxy = os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy')
    return pafs.S3FileSystem(anonymous=True, region=region, **({'proxy_options': proxy} if proxy else {}), **({'tls_ca_file_path': CA} if CA else {}))


def fetch(fs, path, keep):
    """Файл целиком в кэш; False — такого нет."""
    if not os.path.exists(keep):
        try:
            data = fs.open_input_file(path).read()
        except FileNotFoundError:
            return False
        open(keep + '.part', 'wb').write(data)
        os.replace(keep + '.part', keep)
    return True


class City:
    """Файлы города и пересчёт координат плана в градусы."""

    def __init__(self, id):
        self.id = id
        self.dir = os.path.join(ROOT, id)
        self.meta = json.load(open(os.path.join(self.dir, 'city.json'), encoding='utf-8'))
        self.lat, self.lon, self.T, self.box = (self.meta[k] for k in ('lat', 'lon', 'tile', 'box'))
        r = math.radians(self.lat)
        self.cy = 111132.95 - 559.82 * math.cos(2 * r)
        self.cx = 111412.84 * math.cos(r) - 93.5 * math.cos(3 * r)
        self.raw = {k: json.load(open(os.path.join(self.dir, f'{k}.json'), encoding='utf-8')) for k in self.meta['tiles']}
        self.b, self.shape, self.key = [], [], []
        for k, t in self.raw.items():
            for f in ('g', 'o'):
                t.pop(f, None)
            for b in t.get('b', []):
                for f in OWN:
                    b.pop(f, None)
                p = self.points(b['p'], k)
                if len(p) > 2:
                    self.b.append(b)
                    self.key.append(k)
                    self.shape.append(shapely.make_valid(Polygon(p)))

    def points(self, p, key):
        i, j = map(int, key.split('_'))
        return np.cumsum(np.array(p).reshape(-1, 2), 0) / 10 + [i * self.T, j * self.T]

    def lonlat(self, x, y):
        return self.lon + np.asarray(x) / self.cx, self.lat - np.asarray(y) / self.cy

    def plan(self, lon, lat):
        return (np.asarray(lon) - self.lon) * self.cx, (self.lat - np.asarray(lat)) * self.cy

    @property
    def bb(self):
        (lo0, lo1), (la0, la1) = self.lonlat([self.box[0], self.box[2]], [self.box[3], self.box[1]])
        return lo0, la0, lo1, la1

    def save(self):
        dump = lambda f, d: open(os.path.join(self.dir, f), 'w', encoding='utf-8').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')) + '\n')
        for k, t in self.raw.items():
            dump(f'{k}.json', t)
        dump('city.json', self.meta)
        dump('search.json', self.search)


def osm(city, cache):
    """Метки OpenStreetMap внутри границ: { 'w123': метки }, [(x, y, метки)] у точек. Набор не разложен по местам — читаем координаты всех строк, метки — только своих."""
    fs = s3()
    out = os.path.join(cache, 'osm-' + city.id)
    os.makedirs(out, exist_ok=True)
    bb = city.bb

    def scan(f):
        keep = os.path.join(out, '_'.join(f.path.split('/')[-2:]) + '.parquet')
        if os.path.exists(keep):
            return
        q = pq.ParquetFile(fs.open_input_file(f.path), pre_buffer=True)
        got = []
        for g in range(q.metadata.num_row_groups):
            a = q.read_row_group(g, columns=['min_lon', 'min_lat'], use_threads=False)
            x, y = a['min_lon'].to_numpy(), a['min_lat'].to_numpy()
            i = np.nonzero((x >= bb[0]) & (x <= bb[2]) & (y >= bb[1]) & (y <= bb[3]))[0]
            if len(i):
                got.append(q.read_row_group(g, columns=['id', 'tags', 'min_lon', 'min_lat'], use_threads=False).take(pa.array(i)))
        pq.write_table(pa.concat_tables(got) if got else pa.table({'id': pa.array([], pa.int64())}), keep + '.part')
        os.replace(keep + '.part', keep)

    files = [f for f in fs.get_file_info(pafs.FileSelector(DAYLIGHT, recursive=True)) if f.size]
    with ThreadPoolExecutor(6) as ex:
        list(ex.map(scan, files))
    shapes, nodes = {}, []
    for f in sorted(glob.glob(os.path.join(out, '*.parquet'))):
        t = pq.read_table(f)
        if not len(t):
            continue
        kind = os.path.basename(f).split('type=')[1][0]
        x, y = city.plan(t['min_lon'].to_numpy(), t['min_lat'].to_numpy())
        for i, tags, u, v in zip(t['id'].to_pylist(), t['tags'].to_pylist(), x, y):
            tags = dict(tags or [])
            if kind == 'n':
                nodes.append((u, v, tags))
            else:
                shapes[f'{kind}{i}'] = tags
    print('меток: контуров', len(shapes), 'точек', len(nodes), flush=True)
    return shapes, nodes


def address(t):
    street, no = t.get('addr:street:ru') or t.get('addr:street') or t.get('addr:place') or '', t.get('addr:housenumber', '')
    return f'{street}, {no}' if street and no else ''


def title(t):
    return t.get('name:ru') or t.get('name') or ''


def kind_of(t):
    if t.get('amenity') in AMENITY:
        return AMENITY[t['amenity']]
    if t.get('shop'):
        return 'retail'
    if t.get('office') or t.get('tourism') in ('hotel', 'hostel'):
        return 'public' if t.get('office') == 'government' else 'office'
    return 'public' if t.get('tourism') == 'museum' or t.get('leisure') in ('sports_centre', 'ice_rink') else ''


def facts(city, cache, release):
    """Адреса, названия, назначение и организации — то, что люди записали на карте."""
    keep = os.path.join(cache, city.id + '-links')
    os.makedirs(keep, exist_ok=True)
    fs = s3()
    t = load(fs, keep, release, 'theme=buildings/type=building', city.bb, ['sources'])
    link = {i: s[0]['record_id'].split('@')[0] for i, s in zip(t['id'].to_pylist(), t['sources'].to_pylist()) if s and s[0]['dataset'] == 'OpenStreetMap' and s[0].get('record_id')}
    shapes, nodes = osm(city, cache)
    # в файлах карты id короче: первые знаки id Overture
    short = {}
    for i, rec in link.items():
        short[i.replace('-', '')[:12]] = rec
    n = Counter()
    for b in city.b:
        tags = shapes.get(short.get(b['i'].replace('-', '')[:12], ''), {})
        n['с метками'] += bool(tags)
        if address(tags):
            b['d'] = address(tags)
        if title(tags) and not b.get('n'):
            b['n'] = title(tags)
        if kind_of(tags) and not b.get('k'):
            b['k'] = kind_of(tags)
    tree = shapely.STRtree(city.shape)
    orgs = defaultdict(list)

    def place(x, y, name, near=0):
        """Организация — в здании под точкой, а у точки перед входом — в ближайшем."""
        p = Point(x, y)
        i = tree.query(p, 'intersects')
        if not len(i) and near:
            i = tree.query_nearest(p, max_distance=near)
        if len(i):
            orgs[int(i[0])].append(name)

    for x, y, tags in nodes:
        if address(tags):
            for i in tree.query(Point(x, y), 'intersects')[:1]:
                city.b[i].setdefault('d', address(tags))
        trade = tags.get('shop') or tags.get('amenity')
        if tags.get('shop') or trade in TRADE or tags.get('office') or tags.get('tourism') in ('hotel', 'hostel', 'guest_house'):
            name = title(tags) or TRADE.get(trade, '')
            if name:
                place(x, y, name, 6)
    t = load(fs, keep, release, 'theme=places/type=place', city.bb, ['names', 'confidence', 'operating_status'])
    lon, lat = np.array([(g.x, g.y) for g in shapely.from_wkb(t['geometry'].to_numpy(zero_copy_only=False))]).T
    for x, y, nm, c, st in zip(*city.plan(lon, lat), *(t[k].to_pylist() for k in ('names', 'confidence', 'operating_status'))):
        name = dict((nm or {}).get('common') or []).get('ru') or (nm or {}).get('primary') or ''
        if name and c >= 0.7 and st in (None, 'open'):
            place(x, y, name)
    for i, names in orgs.items():
        seen = {city.b[i].get('n', '').casefold()}
        names = [q.strip()[:60] for q in names if not (q.casefold() in seen or seen.add(q.casefold()))]
        if names:
            city.b[i]['s'] = names[:8]
            n['с организациями'] += 1
    for x, y, tags in nodes:
        for (k, v), o in OBJECTS.items():
            if tags.get(k) == v:
                key = f'{math.floor(x / city.T)}_{math.floor(y / city.T)}'
                if key in city.raw:
                    i, j = map(int, key.split('_'))
                    name = title(tags) if o == 'stop' else ''
                    city.raw[key].setdefault('o', []).append([o, round((x - i * city.T) * 10), round((y - j * city.T) * 10), *([name] if name else [])])
                    n[o] += 1
    n['адресов'] = sum('d' in b for b in city.b)
    print(dict(n), flush=True)


def zones(city, cache, release):
    """Назначение по участку: здание во дворе школы — школа."""
    keep = os.path.join(cache, city.id + '-links')
    t = load(s3(), keep, release, 'theme=base/type=land_use', city.bb, ['class'])
    areas = [(ZONE[c], shapely.make_valid(shapely.transform(shapely.from_wkb(g), lambda q: np.c_[city.plan(q[:, 0], q[:, 1])]))) for c, g in zip(t['class'].to_pylist(), t['geometry'].to_pylist()) if c in ZONE]
    areas = [a for a in areas if a[1].area > 0]
    areas.sort(key=lambda a: -a[1].area)  # меньший участок точнее большого
    tree = shapely.STRtree([g.centroid for g in city.shape])
    n = Counter()
    for kind, g in areas:
        for i in tree.query(g, 'contains'):
            b = city.b[i]
            if not b.get('k') and city.shape[i].area > (100 if kind in ('industrial', 'garage') else 200):
                b['z'] = kind
                n[kind] += 1
    print('по участкам', dict(n), flush=True)


def shades(city, cache, big):
    """Яркость земли вдоль тени каждого большого здания: [снимок, здание, метры от стены], по двум цветам."""
    fs = s3()
    keep = os.path.join(cache, 'sentinel')
    os.makedirs(keep, exist_ok=True)
    jobs = [(s, c, os.path.join(keep, f"{s.split('/')[-1]}_{c}.tif")) for s, _, _ in SCENES[city.id] for c in ('B04', 'B08')]
    with ThreadPoolExecutor(6) as ex:
        list(ex.map(lambda j: fetch(fs, f'{SENTINEL}/{j[0]}/{j[1]}.tif', j[2]), jobs))
    shp = [city.shape[i] for i in big]
    X0, Y0, X1, Y1 = city.box[0] - 500, city.box[1] - 500, city.box[2] + 500, city.box[3] + 500
    R = 5
    own = rasterize(((g, 1) for g in shp), out_shape=(int((Y1 - Y0) / R), int((X1 - X0) / R)), transform=rasterio.Affine(R, 0, X0, 0, R, Y0), dtype='uint8')
    ray, no = [], []
    for n, g in enumerate(shp):
        r = max(getattr(g, 'geoms', [g]), key=lambda q: q.area)
        if r.geom_type != 'Polygon':
            continue
        c = np.array(shapely.geometry.polygon.orient(r).exterior.coords)
        for a, b in zip(c[:-1], c[1:]):
            L = np.hypot(*(b - a))
            if L >= 2:
                k = max(1, int(L / 5))
                out = np.array([(b - a)[1], -(b - a)[0]]) / L
                for q in (np.arange(k) + 0.5) / k:
                    ray.append((*(a + (b - a) * q), *out))
                    no.append(n)
    ray, no = np.array(ray), np.array(no)
    res = []
    for s, az, el in SCENES[city.id]:
        sx, sy = math.sin(math.radians(az + 180)), -math.cos(math.radians(az + 180))
        w = ray[:, 2] * sx + ray[:, 3] * sy
        m = w > 0.35  # стены, от которых тень уходит
        q, nq, w = ray[m], no[m], w[m]
        k = math.tan(math.radians(SUN)) / math.tan(math.radians(el))
        px, py = q[:, :1] + sx * ALONG * k, q[:, 1:2] + sy * ALONG * k
        taken = own[np.clip(((py - Y0) / R).astype(int), 0, own.shape[0] - 1), np.clip(((px - X0) / R).astype(int), 0, own.shape[1] - 1)]
        W = ((taken == 0) | (ALONG[None] < 0)) * w[:, None]
        for c in ('B04', 'B08'):
            with rasterio.open(os.path.join(keep, f"{s.split('/')[-1]}_{c}.tif")) as d:
                ex, ey = warp('EPSG:4326', d.crs, *city.lonlat([X0, X1, X0, X1], [Y0, Y0, Y1, Y1]))
                win = from_bounds(min(ex) - 300, min(ey) - 300, max(ex) + 300, max(ey) + 300, d.transform).round_offsets().round_lengths()
                img = d.read(1, window=win, boundless=True).astype('float32')
                T, crs = d.window_transform(win), d.crs
            small = img[::10, ::10]
            img /= np.maximum(zoom(median_filter(small, 31), (img.shape[0] / small.shape[0], img.shape[1] / small.shape[1]), order=1), 1)
            ux, uy = warp('EPSG:4326', crs, *city.lonlat(px.ravel(), py.ravel()))
            v = map_coordinates(img, [(np.array(uy) - T.f) / T.e - 0.5, (np.array(ux) - T.c) / T.a - 0.5], order=1, mode='nearest').reshape(px.shape)
            out = np.full((len(shp), len(ALONG)), np.nan)
            for j in range(len(ALONG)):
                a, z = np.bincount(nq, W[:, j] * v[:, j], len(shp)), np.bincount(nq, W[:, j], len(shp))
                out[z > 0, j] = a[z > 0] / z[z > 0]
            res.append(out)
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')  # здания без лучей остаются без замера
        return np.c_[np.nanmean(res[::2], 0), np.nanmean(res[1::2], 0)]


def sizes(shp):
    """Размеры здания и его окружения."""
    rows = []
    for g in shp:
        c = np.array(g.minimum_rotated_rectangle.exterior.coords)
        a, b = c[1] - c[0], c[2] - c[1]
        la, lb = np.hypot(*a), np.hypot(*b)
        e = a if la > lb else b
        rows.append((math.log(g.area), math.log(g.length), math.log(g.area / g.length), math.log(max(la, lb)), math.log(min(la, lb) + 0.1), math.degrees(math.atan2(e[1], e[0])) % 180, g.area / (la * lb + 1)))
    return np.array(rows)


def alike(cen, area, floors):
    """Этажность пяти ближайших похожих зданий с известной этажностью, само здание не в счёт."""
    k = np.nonzero(floors > 0)[0]
    out = np.full(len(cen), np.nan)
    if len(k) < 20:
        return out
    dist, near = cKDTree(cen[k]).query(cen, 20, distance_upper_bound=400)
    for i in range(len(cen)):
        f = [floors[k[j]] for d, j in zip(dist[i], near[i]) if np.isfinite(d) and k[j] != i and abs(math.log(area[k[j]] / area[i])) < 0.6][:5]
        if f:
            out[i] = np.median(f)
    return out


def measure(city, cache):
    """Этажность и назначение больших зданий по теням. Учимся на том, что известно."""
    big = [i for i, g in enumerate(city.shape) if g.area > 200]
    shp = [city.shape[i] for i in big]
    cen = np.array([(g.centroid.x, g.centroid.y) for g in shp])
    area = np.array([g.area for g in shp])
    floors = np.array([city.b[i].get('f', 0) for i in big])
    kinds = np.array([city.b[i].get('k', '') for i in big])
    crowd = lambda sel: np.array([len(x) for x in cKDTree(cen[sel]).query_ball_point(cen, 150)])
    X = np.c_[shades(city, cache, big), sizes(shp), crowd(area > 330), crowd(area <= 330)]
    near = alike(cen, area, floors)
    group = np.floor(cen[:, 0] / 1500) * 1000 + np.floor(cen[:, 1] / 1500)
    np.savez_compressed(os.path.join(cache, f'{city.id}-shades.npz'), X=X, near=near, floors=floors, kinds=kinds, group=group)
    X1, y1, g1, k1, X2, f2, g2 = X, floors, group, kinds, np.c_[X, near], floors, group
    if city.id != 'bishkek':  # известного мало: учимся на Бишкеке, проверяем на своих
        d = np.load(os.path.join(cache, 'bishkek-shades.npz'))
        X1, y1, g1, k1, X2, f2 = d['X'], d['floors'], d['group'], d['kinds'], np.c_[d['X'], d['near']], d['floors']
        g2 = g1
    reg = HistGradientBoostingRegressor(max_iter=300, learning_rate=0.04, max_leaf_nodes=15, l2_regularization=5, loss='absolute_error', random_state=1)
    cls = HistGradientBoostingClassifier(max_iter=200, learning_rate=0.05, max_leaf_nodes=15, l2_regularization=5, random_state=1)
    ok = f2 > 0
    y = np.log(np.minimum(f2[ok], 20))
    # девятиэтажек много, а восьми- и десятиэтажек почти нет
    whole = lambda p: np.where((p > 7.6) & (p < 10.2), 9, np.maximum(1, np.round(p))).astype(int)
    mine = np.c_[X, near]
    tell = lambda who, p, f: print(f'{who}: зданий {len(f)}, ошибка {np.abs(p - f).mean():.2f} этажа, точно {(p == f).mean():.0%}, до 1 этажа {(np.abs(p - f) <= 1).mean():.0%}', flush=True)
    if city.id == 'bishkek':
        tell('этажность, чужие кварталы', whole(np.exp(cross_val_predict(reg, X2[ok], y, groups=g2[ok], cv=GroupKFold(8)))), f2[ok])
        q = (k1 != '')
        P = cross_val_predict(cls, X1[q], k1[q], groups=g1[q], cv=GroupKFold(6), method='predict_proba')
        sure = P.max(1) > 0.7
        print(f'вид, чужие кварталы: уверены в {sure.mean():.0%}, из них верно {(np.unique(k1[q])[P.argmax(1)] == k1[q])[sure].mean():.0%}', flush=True)
    reg.fit(X2[ok], y)
    guess = whole(np.exp(reg.predict(mine)))
    if city.id != 'bishkek' and (floors > 0).any():
        tell('этажность, другой город', guess[floors > 0], floors[floors > 0])
    cls.fit(X1[k1 != ''], k1[k1 != ''])
    P = cls.predict_proba(X)
    n = Counter()
    for j, i in enumerate(big):
        b = city.b[i]
        if not b.get('k') and not b.get('z') and P[j].max() > 0.7:
            b['z'] = str(cls.classes_[P[j].argmax()])
            n[b['z']] += 1
        if not b.get('f') and not b.get('h'):
            top = {'school': 5, 'kindergarten': 3, 'house': 3, 'garage': 2, 'industrial': 5, 'roof': 1, 'shed': 1}.get(b.get('k') or b.get('z'), 25)
            b['e'] = int(min(guess[j], top))
            n['этажность'] += 1
    print('оценено', dict(n), flush=True)


def quadkey(x, y, z):
    return ''.join(str(((x >> i) & 1) + 2 * ((y >> i) & 1)) for i in range(z - 1, -1, -1))


def mercator(lon, lat):
    R = 6378137
    return np.radians(lon) * R, np.log(np.tan(np.pi / 4 + np.radians(lat) / 2)) * R


def crowns(job):
    """Деревья квадрата — вершины крон: g — по 3 байта на дерево: 10 бит x, 10 бит y (м) и 4 бита высоты (по 2 м)."""
    key, raw, T, lon0, lat0, cx, cy, tiles = job
    i, j = map(int, key.split('_'))
    pad = 10
    S = T + 2 * pad
    gx, gy = np.meshgrid(np.arange(S) + 0.5 + i * T - pad, np.arange(S) + 0.5 + j * T - pad)
    mx, my = mercator(lon0 + gx / cx, lat0 - gy / cy)
    H = np.zeros((S, S), 'float32')
    for f, (l, b, r, t) in tiles:
        if r < mx.min() or l > mx.max() or t < my.min() or b > my.max():
            continue
        with rasterio.open(f) as d:
            w = from_bounds(max(l, mx.min() - 3), max(b, my.min() - 3), min(r, mx.max() + 3), min(t, my.max() + 3), d.transform).round_offsets().round_lengths()
            if w.width < 1 or w.height < 1:
                continue
            a = d.read(1, window=w).astype('float32')
            a[a == (d.nodata if d.nodata is not None else 255)] = 0
            A = d.window_transform(w)
        c, q = ((mx - A.c) / A.a).astype(int), ((my - A.f) / A.e).astype(int)
        m = (c >= 0) & (q >= 0) & (c < a.shape[1]) & (q < a.shape[0])
        H[m] = np.maximum(H[m], a[q[m], c[m]])
    points = lambda p: np.cumsum(np.array(p).reshape(-1, 2), 0) / 10 + [i * T, j * T]
    # крыша и асфальт — не крона, даже если модель ошиблась
    solid = [shapely.make_valid(Polygon(points(b['p']))).buffer(0.7) for b in raw.get('b', []) if len(b['p']) > 5]
    solid += [LineString(points(r['p'])).buffer(r['w'] / 2 + 0.6) for r in raw.get('r', []) if r['w'] >= 4 and len(r['p']) > 3]
    if solid:
        H[rasterize(solid, out_shape=(S, S), transform=rasterio.Affine(1, 0, i * T - pad, 0, 1, j * T - pad)).astype(bool)] = 0
    G = gaussian_filter(H, 1.1)
    top = np.zeros((S, S), bool)
    for lo, hi, win in ((2.6, 6, 5), (6, 11, 7), (11, 99, 9)):  # чем выше дерево, тем шире крона
        top |= (G >= lo) & (G < hi) & (G == maximum_filter(G, win))
    y, x = np.nonzero(top[pad:-pad, pad:-pad])
    h = np.maximum(H, G)[pad:-pad, pad:-pad][y, x]
    v = (x.astype(int) << 14) | (y.astype(int) << 4) | np.clip(np.round(h / 2), 1, 15).astype(int)
    return key, base64.b64encode(np.c_[v >> 16, (v >> 8) & 255, v & 255].astype('uint8').tobytes()).decode()


def trees(city, cache):
    fs = fs_of('us-east-1')
    keep = os.path.join(cache, 'crowns')
    os.makedirs(keep, exist_ok=True)
    lo0, la0, lo1, la1 = city.bb
    at = lambda lo, la: (int((lo + 180) / 360 * 1024), int((1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * 1024))
    (x0, y0), (x1, y1) = at(lo0, la1), at(lo1, la0)
    names = [quadkey(x, y, 10) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]
    with ThreadPoolExecutor(6) as ex:
        got = list(ex.map(lambda n: fetch(fs, f'{CROWNS}/{n}.tif', os.path.join(keep, n + '.tif')), names))
    tiles = [(f, tuple(rasterio.open(f).bounds)) for f in (os.path.join(keep, n + '.tif') for n, g in zip(names, got) if g)]
    n = 0
    with ProcessPoolExecutor(4) as ex:
        for key, g in ex.map(crowns, ((k, t, city.T, city.lon, city.lat, city.cx, city.cy, tiles) for k, t in city.raw.items()), chunksize=8):
            city.raw[key]['g'] = g  # пустая строка тоже ответ: деревьев здесь нет
            n += len(g) // 4
    city.meta['trees'] = n
    print('деревьев', n, flush=True)


def labels(city):
    """Один район на карте записан по нескольку раз: «10 микрорайон» и «10-й микрорайон» рядом — оставляем один."""
    plain = lambda s: ''.join(c for c in s.casefold().replace('-й', '').replace('жилмассив', '').replace('микрорайон', '') if c.isalnum())
    out = []
    for p in city.meta['places']:
        if not any(plain(p['n']) == plain(q['n']) and math.hypot(p['x'] - q['x'], p['y'] - q['y']) < 700 for q in out):
            out.append(p)
    print('названий мест', len(city.meta['places']), '→', len(out))
    city.meta['places'] = out


def search(city):
    """Указатель для поиска: адреса по улицам и организации с координатами."""
    streets, orgs = defaultdict(list), []
    for b, g in zip(city.b, city.shape):
        x, y = round(g.centroid.x), round(g.centroid.y)
        if 'd' in b:
            street, no = b['d'].rsplit(', ', 1)
            streets[street].append((no, x, y))
        for name in [b.get('n'), *b.get('s', [])]:
            if name:
                orgs.append((name, x, y))
    number = lambda q: (int(''.join(c for c in q[0].split('/')[0] if c.isdigit()) or 0), q[0])
    city.search = {'streets': {s: [v for q in sorted(l, key=number) for v in q] for s, l in sorted(streets.items())}, 'orgs': [v for q in sorted(orgs) for v in q]}
    print('в поиске: улиц', len(streets), 'адресов', sum(map(len, streets.values())), 'названий', len(orgs), flush=True)


def greenery(city, trees_before):
    """Зелень на общем виде сверху: кроны темнят землю. Второй раз по той же картинке не красим."""
    if trees_before:
        return
    f = os.path.join(city.dir, 'overview.webp')
    img = np.asarray(Image.open(f).convert('RGB')).astype('float32')
    h, w = img.shape[:2]
    m = (city.box[2] - city.box[0]) / w
    cover = np.zeros((h, w), 'float32')
    for key, t in city.raw.items():
        i, j = map(int, key.split('_'))
        v = np.frombuffer(base64.b64decode(t['g']), 'uint8').reshape(-1, 3).astype(int)
        v = (v[:, 0] << 16) | (v[:, 1] << 8) | v[:, 2]
        x = ((i * city.T + (v >> 14) - city.box[0]) / m).astype(int)
        y = ((j * city.T + ((v >> 4) & 1023) - city.box[1]) / m).astype(int)
        np.add.at(cover, (np.clip(y, 0, h - 1), np.clip(x, 0, w - 1)), np.pi * np.minimum(4.8, 0.8 + (v & 15) * 0.34) ** 2 / m ** 2)
    k = np.clip(gaussian_filter(cover, 0.6), 0, 1)[..., None] * 0.55
    Image.fromarray((img * (1 - k) + np.array([92, 124, 72]) * k).round().astype('uint8')).save(f, quality=72, method=6)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('id', help='папка города; bishkek — раньше остальных: на нём учится оценка этажности')
    a.add_argument('--release', required=True, help='выпуск Overture — тот же, что у карты')
    a.add_argument('--cache', default=os.path.join(os.path.expanduser('~'), '.cache', 'houseplan-enrich'))
    o = a.parse_args()
    os.makedirs(o.cache, exist_ok=True)
    t0 = time.time()
    city = City(o.id)
    painted = 'trees' in city.meta
    for step in (lambda: facts(city, o.cache, o.release), lambda: zones(city, o.cache, o.release), lambda: measure(city, o.cache), lambda: trees(city, o.cache), lambda: labels(city), lambda: search(city), lambda: greenery(city, painted)):
        step()
        print(f'  {time.time() - t0:.0f} с', flush=True)
    city.meta['source']['text'] = '© участники OpenStreetMap, Microsoft · Overture Maps · Copernicus Sentinel · Meta, WRI'
    city.save()


if __name__ == '__main__':
    main()
