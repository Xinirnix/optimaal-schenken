/* Deellink: zet de ingevulde cijfers om in een kort anker (#nl-1-...) en terug.
   Alleen letters, cijfers en koppeltekens, want andere tekens komen niet door de Artifact-link.
   Getallen staan in basis 36, in vaste volgorde. Wijzigt die volgorde, verhoog dan VERSION en blijf oude links lezen. */
const Share = (() => {
  const VERSION = '1', LISTS = {
    region: ['vl', 'bru', 'wal'], law: ['aangekondigd', 'decreet', 'nu'], status: ['gehuwd', 'scheiding', 'wettelijk', 'feitelijk', 'alleen'],
    inherit: ['wettelijk', 'alles'], view: ['auto', 'hand', 'mix', 'notaris'], to: ['kind', 'partner'], kind: ['spaar', 'risico'] };
  const EUR = ['saving', 'fixed', 'costs', 'deedMov', 'deedImm'], PCT = ['inflation', 'rCash', 'rInv', 'rImm', 'rIns', 'survivorSaving'], MAX = 1e11;

  const encode = (s, view, gap, lang, year) => {
    const o = [], put = (...v) => v.forEach(x => o.push(Math.max(0, Math.round(+x || 0)).toString(36)));
    for (const k of ['region', 'law', 'status', 'inherit']) put(LISTS[k].indexOf(s[k]));
    put(LISTS.view.indexOf(view), gap + 50, s.kids);
    s.parents.forEach(p => put(year - p.age, p.death));   // geboortejaar, zodat een oude link juist blijft
    s.money.forEach(m => put(m.cash, m.inv)); put(...s.reserve);
    EUR.forEach(k => put(s[k])); PCT.forEach(k => put(s[k] * 1e4));
    put(s.grow, s.grand.imm, s.grand.will, s.child.on, s.child.clause, s.child.year);
    for (let i = 0; i < s.kids; i++) put(s.grand.per[i]);
    put(s.props.length); s.props.forEach(p => put(p.value, p.owner, (p.home ? 1 : 0) + (p.gift ? 2 : 0)));
    put(s.ins.length); s.ins.forEach(x => put(x.value, x.who, LISTS.to.indexOf(x.to), LISTS.kind.indexOf(x.kind), x.gift));
    return [lang, VERSION, ...o].join('-');
  };

  // Een link kan van iedereen komen: elk getal krijgt een grens, en klopt er iets niet, dan telt de hele link niet
  const decode = (hash, year) => {
    const [, v, ...o] = hash.replace(/^#/, '').split('-'); if (v !== VERSION) return null;
    let i = 0;
    const get = (max = MAX, min = 0) => { const x = /^[0-9a-z]{1,9}$/.test(o[i] || '') ? parseInt(o[i], 36) : NaN; i++; if (!(x >= min && x <= max)) throw 0; return x; };
    const pick = k => LISTS[k][get(LISTS[k].length - 1)], flag = () => get(1) === 1, times = (n, f) => Array.from({ length: n }, f);
    try {
      const s = {}; for (const k of ['region', 'law', 'status', 'inherit']) s[k] = pick(k);
      const view = pick('view'), gap = get(75, 30) - 50; s.kids = get(8, 1);
      s.parents = times(2, () => { const age = Math.max(0, Math.min(104, year - get(year, 1900))), death = get(year + 105, 1900); return { age, death: Math.max(year, Math.min(death, Math.max(year + 1, year + 105 - age))) }; });
      s.money = times(3, () => ({ cash: get(), inv: get() })); s.reserve = times(2, () => get());
      EUR.forEach(k => s[k] = get()); PCT.forEach(k => s[k] = get(1e4) / 1e4);
      s.grow = flag(); s.grand = { imm: flag(), will: flag() }; s.child = { on: flag(), clause: flag(), year: get(year + 105, 1900) };
      s.grand.per = times(s.kids, () => get(10));
      s.props = times(get(20), () => { const value = get(), owner = get(2), f = get(3); return { value, owner, home: !!(f & 1), gift: !!(f & 2) }; });
      s.ins = times(get(20), () => ({ value: get(), who: get(1), to: pick('to'), kind: pick('kind'), gift: flag() }));
      return i === o.length ? { s, view, gap } : null;
    } catch { return null; }
  };
  return { encode, decode };
})();
if (typeof module !== 'undefined') module.exports = Share;
