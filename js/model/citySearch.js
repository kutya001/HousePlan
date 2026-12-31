/**
 * Поиск по городу: районы, узнаваемые места, адреса и организации. Без DOM.
 * Адреса и организации — cities/<id>/search.json: { streets: { улица: [номер, x, y, …] }, orgs: [название, x, y, …] }.
 */
const plain = (s) => s.toLowerCase().replaceAll('ё', 'е').replaceAll('\\', '/');
const tight = (s) => plain(s).replace(/[\s,]/g, ''); // «77 б» и «77б» — один дом
// «ул. Токтогула» и «улица Токтогула» — одно и то же
const FILLER = new Set(['ул', 'улица', 'проспект', 'пр', 'просп', 'пр-т', 'пер', 'б-р', 'дом', 'д', 'г', 'город', 'бишкек', 'каракол', 'мкр', 'микрорайон']);
const words = (s) => plain(s).split(/[^a-zа-яңүө0-9/-]+/).filter(Boolean);

/**
 * @param from { x, y } — откуда ищут: организации ближе — выше
 * @returns [{ n, x, y, k, far? }] — k: town, area, mark, street, home или org; far — сколько до организации, м
 */
export function findPlaces(text, { places = [], marks = [], index = null, from = null }, limit = 60) {
  const q = plain(text.trim());
  const out = [...places, ...marks.map((m) => ({ n: m.name, x: m.x, y: m.y, k: 'mark' }))].filter((p) => plain(p.n).includes(q));
  if (q.length < 2) return out.slice(0, limit);
  const all = words(q);
  // «Токтогула 123 а»: номер — от слова с цифры до конца; но «7 апреля» — улица, поэтому пробуем каждое такое слово
  const cuts = all.flatMap((w, i) => (i && /^\d/.test(w) ? [i] : []));
  const has = (name, parts) => name.length && name.every((w) => parts.some((s) => s.startsWith(w)));
  const meaning = (list) => list.filter((w) => !FILLER.has(w));
  // у узнаваемого места свой адрес — новее, чем в указателе: проспект Чуй в 2026 году пронумеровали заново
  for (const m of marks) {
    const [street, no] = (m.patch?.address || '').split(', ');
    if (no && cuts.some((i) => tight(all.slice(i).join('')) === tight(no) && has(meaning(all.slice(0, i)), words(street)))) out.push({ n: m.name, x: m.x, y: m.y, k: 'mark', exact: true });
  }
  if (!index) return out.slice(0, limit);
  for (const [street, list] of Object.entries(index.streets || {})) {
    const parts = words(street);
    const whole = { n: street, x: list[1], y: list[2], k: 'street', count: list.length / 3 };
    const cut = cuts.find((i) => has(meaning(all.slice(0, i)), parts));
    if (cut) {
      const no = all.slice(cut).join('');
      const homes = (test) => {
        const got = [];
        for (let i = 0; i < list.length; i += 3) if (test(tight(list[i]))) got.push({ n: `${street}, ${list[i]}`, x: list[i + 1], y: list[i + 2], k: 'home', exact: tight(list[i]) === no });
        return got.sort((a, b) => b.exact - a.exact || a.n.length - b.n.length).slice(0, 12);
      };
      const same = homes((v) => v.startsWith(no));
      // такого номера нет: показываем дома с тем же числом, а нет и их — улицу
      const like = same.length ? same : homes((v) => parseInt(v, 10) === parseInt(no, 10));
      out.push(...(like.length ? like : [whole]));
    } else if (has(meaning(all), parts)) out.push(whole);
    if (out.length >= limit * 3) break;
  }
  out.sort((a, b) => (b.exact || 0) - (a.exact || 0));
  const orgs = [];
  for (let i = 0; i < (index.orgs || []).length; i += 3) {
    const [n, x, y] = index.orgs.slice(i, i + 3);
    if (plain(n).includes(q)) orgs.push({ n, x, y, k: 'org', far: from ? Math.hypot(x - from.x, y - from.y) : 0 });
  }
  return [...out, ...orgs.sort((a, b) => a.far - b.far)].slice(0, limit);
}
