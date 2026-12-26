/* Rekenmodel schenken en erven in rechte lijn. Alle bedragen in euro.
   Schijven: [bovengrens, tarief]. Bronnen staan onderaan index.html. */
const Model = (() => {
  const INF = Infinity;
  const VL = [[50e3, .03], [250e3, .09], [INF, .27]];
  const BR = [[50e3, .03], [100e3, .08], [175e3, .09], [250e3, .18], [500e3, .24], [INF, .30]];
  const BR_HOME = [[50e3, .02], [100e3, .053], [175e3, .06], [250e3, .12], [500e3, .24], [INF, .30]];
  const WA = [[12500, .03], [25e3, .04], [50e3, .05], [100e3, .07], [150e3, .10], [200e3, .14], [250e3, .18], [500e3, .24], [INF, .30]];
  const WA_HOME = [[25e3, .01], [50e3, .02], [175e3, .05], [250e3, .12], [500e3, .24], [INF, .30]];
  const WA28 = [[12500, .03], [25e3, .04], [150e3, .05], [200e3, .07], [250e3, .09], [500e3, .12], [INF, .15]];
  const WA28_HOME = [[25e3, .01], [50e3, .02], [175e3, .05], [250e3, .07], [500e3, .12], [INF, .15]];

  // Broers en zussen, voor een kind dat voor de ouders overlijdt
  const SIB = {
    vl: [[35e3, .25], [75e3, .30], [INF, .55]],
    bru: [[12500, .20], [25e3, .25], [50e3, .30], [100e3, .40], [175e3, .55], [250e3, .60], [INF, .65]],
    wal: [[12500, .20], [25e3, .25], [75e3, .35], [175e3, .50], [INF, .65]],
    decreet: [[12500, .10], [25e3, .13], [75e3, .18], [175e3, .25], [INF, .33]],
    aangekondigd: [[12500, .20], [25e3, .25], [75e3, .35], [INF, .50]]
  };
  const sibTax = (region, year, law, x) => {
    const reg = region === 'wal' ? walRegime(year, law) : region;
    return tax(SIB[reg === 'nu' ? 'wal' : reg], x);
  };

  const GIFT_BAND = 150e3;      // 3%-schijf voor vastgoed, per schenker en per kind
  const GIFT_GAP = 3;           // jaren waarbinnen vastgoedschenkingen worden samengeteld
  const RISK = 5;               // risicotermijn niet-geregistreerde roerende schenking
  const movableGiftRate = r => r === 'wal' ? .033 : .03;

  const tax = (scale, x) => {
    let t = 0, from = 0;
    for (const [to, rate] of scale) {
      if (x <= from) break;
      t += (Math.min(x, to) - from) * rate;
      from = to;
    }
    return t;
  };

  // Waarde van vruchtgebruik als deel van de volle eigendom: 4% x coefficient
  const usufruct = age => {
    const t = [[20, 18], [30, 17], [40, 16], [50, 14], [55, 13], [60, 11], [65, 9.5], [70, 8], [75, 6], [80, 4]];
    const hit = t.find(([max]) => age <= max);
    return .04 * (hit ? hit[1] : 2);
  };

  // Waals regime dat geldt in een bepaald jaar
  const walRegime = (year, law) => year < 2028 || law === 'nu' ? 'nu' : law;
  const walExempt = (regime, share) =>
    regime === 'aangekondigd' ? 75e3 : regime === 'decreet' ? 25e3 : share <= 125e3 ? 25e3 : 12500;

  // Erfbelasting van een kind. home = aandeel gezinswoning, prior = recent geschonken vastgoed.
  function childTax(region, year, law, { home = 0, other = 0, mov = 0, bare = false, prior = 0 }) {
    if (region === 'vl') return tax(VL, mov) + tax(VL, prior + home + other) - tax(VL, prior);
    const reg = walRegime(year, law);
    const scale = region === 'bru' ? BR : reg === 'decreet' ? WA28 : WA;
    const homeScale = region === 'bru' ? BR_HOME : reg === 'decreet' ? WA28_HOME : WA_HOME;
    const total = home + other + mov;
    const free = region === 'bru' ? 15e3 : walExempt(reg, total);
    const p = region === 'wal' ? prior : 0;   // Brussel schafte het voorbehoud bij overlijden af in 2016
    // Het verlaagde woningtarief vraagt minstens een deel in volle eigendom
    const h = bare ? 0 : home;
    const onHome = tax(homeScale, h) - tax(homeScale, Math.min(h, free));
    const from = p + h, to = p + total;
    const rest = tax(scale, to) - tax(scale, from);
    const restFree = Math.min(Math.max(0, free - h), to - from);
    // zonder woning wordt de vrijstelling vanaf de onderste schijf gerekend
    return onHome + rest - (tax(scale, h + restFree) - tax(scale, h));
  }

  // Erfbelasting van de langstlevende. De gezinswoning is in de drie gewesten vrijgesteld.
  function partnerTax(region, year, law, { other = 0, mov = 0 }) {
    if (region === 'vl') return tax(VL, mov) - tax(VL, Math.min(mov, 75e3)) + tax(VL, other);
    const x = other + mov, reg = walRegime(year, law);
    const scale = region === 'bru' ? BR : reg === 'decreet' ? WA28 : WA;
    return tax(scale, x) - tax(scale, Math.min(x, region === 'bru' ? 15e3 : walExempt(reg, x)));
  }

  // Hoeveel een kind van een ouder kan erven voor de belasting boven het schenkingstarief van 3% uitkomt
  const band = (region, year, law) =>
    region !== 'wal' ? 50e3 : walRegime(year, law) === 'aangekondigd' ? 75e3 : 25e3;

  /* s: { region, law, status, inherit, kids, year0, reserve:[ouder 1, ouder 2], costs, deedMov, deedImm,
          survivorSaving, saving, grow, inflation, rCash, rInv, rImm,
          parents:[{age, death}], money:[{cash, inv}] (samen, ouder 1, ouder 2),
          props:[{value, owner:0|1|2, home, gift}],
          grand:{ per:[kleinkinderen per kind], imm, will } (optie: vastgoed ook aan hen schenken, in het testament),
          register (optie: handgiften uit de risicotermijn worden voor het overlijden alsnog geregistreerd),
          child:{ on, year, clause } (optie: een kind zonder partner of kinderen overlijdt, met of zonder beding van terugkeer),
          ins:[{value, who:0|1, to:'kind'|'partner', kind:'spaar'|'risico', gift}] (de ouder is verzekeringnemer en verzekerde) }
     plan: 'niet' | 'hand' | 'notaris' | 'mix' (de eerste grote som via de notaris, daarna handgiften) | 'vast' (elk jaar s.fixed per kind als handgift en niets anders)
     imm: hoe vastgoed geschonken wordt. keep = deel van de laagste erfschijf dat de ouders houden (null = niets
     schenken), follow = na drie jaar opnieuw schenken als dat meer opbrengt dan de akte kost */
  function simulate(s, plan, imm = { keep: 1, follow: true }) {
    const couple = s.status !== 'alleen';
    let n = s.kids;
    // Kleinkinderen per kind, en aan hoeveel kleinkinderen per kind vastgoed kan zonder dat een gezin meer krijgt dan een ander
    let per = Array.from({ length: n }, (_, i) => s.grand && s.grand.per[i] || 0);
    const will = !!s.grand && s.grand.will, gkImm = () => s.grand && s.grand.imm ? n * Math.min(...per) : 0;
    const lost = s.child && s.child.on && s.kids > 1 && per.includes(0) ? s.child : null;
    const g = s.grow ? { inf: s.inflation, cash: s.rCash, inv: s.rInv, imm: s.rImm, ins: s.rIns } : { inf: 0, cash: 0, inv: 0, imm: 0, ins: 0 };
    const parts = owner => !couple ? [1, 0] : owner === 0 ? [.5, .5] : owner === 1 ? [1, 0] : [0, 1];
    const P = [0, 1].slice(0, couple ? 2 : 1).map(i => ({
      i, death: s.parents[i].death, age: s.parents[i].age, alive: true, mov: 0,
      homeG: 0, homeK: 0, otherG: 0, otherK: 0, hand: [], imm: [],
      potMov: 0, potHome: 0, potOther: 0   // wat de kinderen samen kregen, met de groei sindsdien
    }));
    let cash = 0, inv = 0;
    s.money.forEach((m, o) => {
      if (!couple && o > 0) return;
      cash += m.cash; inv += m.inv;
      P.forEach(p => p.mov += (m.cash + m.inv) * parts(o)[p.i]);
    });
    const r = cash + inv > 0 ? (cash * g.cash + inv * g.inv) / (cash + inv) : g.cash;
    s.props.forEach(x => P.forEach(p => {
      p[(x.home ? 'home' : 'other') + (x.gift ? 'G' : 'K')] += x.value * parts(couple ? x.owner : 0)[p.i];
    }));

    // Levensverzekeringen. In een schenkingsplan kan een spaarverzekering opgevraagd en als geld geschonken worden.
    const policies = [];
    s.ins.forEach(x => {
      if (x.who >= P.length || !(x.value > 0)) return;
      if (['hand', 'notaris', 'mix'].includes(plan) && x.gift && x.kind === 'spaar') P.forEach(p => p.mov += x.value * (s.status === 'gehuwd' ? .5 : p.i === x.who ? 1 : 0));
      else policies.push({ ...x });
    });
    const forKids = p => policies.filter(x => x.who === p.i && (x.to === 'kind' || !P.some(q => q !== p && q.alive))).reduce((a, x) => a + x.value, 0);

    const rows = [], deaths = [], pay = { gift: 0, inherit: 0, deed: 0 };
    const last = Math.max(...P.map(p => p.death));
    for (let y = s.year0; y <= last; y++) {
      const k = y - s.year0, real = (1 + g.inf) ** k;
      const living = P.filter(p => p.alive);
      if (k > 0) {
        policies.forEach(x => { if (x.kind === 'spaar') x.value *= 1 + g.ins; });
        const save = s.saving * real * (couple && living.length === 1 ? s.survivorSaving : 1) / living.length;
        living.forEach(p => {
          p.mov = p.mov * (1 + r) + save;
          for (const a of ['homeG', 'homeK', 'otherG', 'otherK']) p[a] *= 1 + g.imm;
        });
        P.forEach(p => { p.potMov *= 1 + r; p.potHome *= 1 + g.imm; p.potOther *= 1 + g.imm; });
      }
      const row = { year: y, mov: 0, imm: 0, movTax: 0, immTax: 0, deed: 0, left: 0, immGk: 0, events: [] };

      // Een kind overlijdt voor de schenkingen van dat jaar. Alleen de geschonken goederen tellen, niet het eigen vermogen van het kind.
      if (lost && y === lost.year && living.length) {
        let taxed = 0, back = 0, own = 0;
        const toParent = living.map(() => 0);
        P.forEach(p => {
          const mov = p.potMov / n, h = p.potHome / n, o = p.potOther / n, j = living.indexOf(p);
          if (j < 0) taxed += mov + h + o;   // terugkeer naar een overleden schenker kan niet meer
          else {
            // Vastgoed bestaat nog en keert ook zonder beding terug. Buiten Vlaanderen is dat belast.
            p.homeG += h; p.otherG += o; back += h + o;
            if (lost.clause) { p.mov += mov; back += mov; } else { taxed += mov; if (s.region !== 'vl') toParent[j] += h + o; }
          }
          p.potMov -= mov; p.potHome -= h; p.potOther -= o;
          const keep = (n - 1) / n;
          p.hand = p.hand.map(([t, v]) => [t, v * keep]); p.imm = p.imm.map(([t, v]) => [t, v * keep]);
        });
        // Elke ouder erft een vierde, de broers en zussen de rest
        living.forEach((p, j) => { p.mov += taxed / 4; own += childTax(s.region, y, s.law, { mov: taxed / 4, other: toParent[j] }); });
        const rest = taxed * (1 - living.length / 4);
        const sibs = (n - 1) * sibTax(s.region, y, s.law, rest / (n - 1));
        n -= 1; per.splice(per.indexOf(0), 1);
        const d = { child: true, year: y, back, taxed, parents: own, sibs, total: own + sibs };
        row.events.push(d); row.child = d; pay.inherit += d.total / real;
      }

      if (plan === 'vast') {
        // Nooit onder de veiligheid van een ouder; wie meer over heeft, schenkt meer
        const free = living.map(p => Math.max(0, p.mov - s.reserve[p.i] * real)), sum = free.reduce((a, b) => a + b, 0);
        const total = Math.min(sum, s.fixed * n);
        if (total > 0) living.forEach((p, j) => { const x = total * free[j] / sum; p.mov -= x; p.potMov += x; p.hand.push([y, x]); });
        row.mov = total;
      } else if (plan !== 'niet') {
        // Gaat alles naar de langstlevende, dan moet wat beiden bezitten samen in een schijf passen
        const f = s.inherit === 'alles' && living.length === 2 ? .5 : 1;
        const room = n * band(s.region, y, s.law) * f;
        const want = living.map(p => {
          // Een verzekering voor de kinderen vult dezelfde schijf
          const taxRoom = Math.max(0, room - forKids(p) - (s.region === 'vl' ? 0 : p.homeK + p.otherK));
          return Math.max(0, p.mov - Math.max(taxRoom, s.reserve[p.i] * real));
        });
        const deed = plan === 'notaris' || plan === 'mix' && k === 0;
        // Een akte moet meer opbrengen dan ze kost: minstens 6% verschil (9% erven, 3% schenken)
        const least = deed ? Math.max(1000, s.deedMov * real / .06) : 1000;
        if (want.reduce((a, b) => a + b, 0) >= least) {
          living.forEach((p, j) => {
            p.mov -= want[j]; p.potMov += want[j]; row.mov += want[j];
            if (!deed) p.hand.push([y, want[j]]);
            else row.movTax += want[j] * movableGiftRate(s.region);
          });
          if (deed) row.deed += s.deedMov * real;
        }
        if (k % GIFT_GAP === 0 && imm.keep !== null && (k === 0 || imm.follow)) {
          let any = 0;
          const amounts = living.map(p => {
            const kept = p.homeK + p.otherK, have = p.homeG + p.otherG;
            const target = imm.keep * Math.max(0, room - kept - (s.region === 'vl' ? 0 : Math.min(p.mov + forKids(p), room)));
            // De kinderen behouden recht op de helft: kleinkinderen krijgen samen nooit meer dan de helft van wat er is
            const half = (p.mov + kept + have + p.potMov + p.potHome + p.potOther) / 2;
            return Math.min(n * GIFT_BAND + Math.min(gkImm() * GIFT_BAND, half), Math.max(0, have - target));
          });
          const worth = amounts.reduce((a, b) => a + b, 0) >= Math.max(1000, k ? s.deedImm * real / .06 : 0);
          if (worth) living.forEach((p, j) => {
            const amount = amounts[j];
            if (!amount) return;
            const fromOther = Math.min(p.otherG, amount);
            p.otherG -= fromOther; p.homeG -= amount - fromOther;
            // Eerst de schijven van de kinderen, dan die van de kleinkinderen
            const kids = Math.min(amount, n * GIFT_BAND), share = kids / amount;
            p.potOther += fromOther * share; p.potHome += (amount - fromOther) * share;
            p.imm.push([y, kids]); any += amount; row.immGk += amount - kids;
          });
          if (any) { row.imm = any; row.immTax = any * .03; row.deed += s.deedImm * real; }
        }
      }

      for (const p of living.filter(p => p.death === y)) {
        p.alive = false;
        const surv = P.find(q => q.alive);
        const mov = Math.max(0, p.mov - s.costs * real);
        const home = p.homeG + p.homeK, other = p.otherG + p.otherK;
        let late = p.hand.filter(([t]) => y - t <= RISK).reduce((a, [, v]) => a + v, 0);
        // Op tijd geregistreerd (s.register): schenkbelasting in plaats van erfbelasting op de recente handgiften
        if (s.register) { pay.gift += late * movableGiftRate(s.region) / real; late = 0; }
        const prior = p.imm.filter(([t]) => y - t <= GIFT_GAP).reduce((a, [, v]) => a + v, 0) / n;
        const insKids = forKids(p), insPartner = policies.filter(x => x.who === p.i).reduce((a, x) => a + x.value, 0) - insKids;
        // Naar de partner is bij een gemeenschap maar de helft belastbaar
        const insBase = insPartner * (s.status === 'gehuwd' ? .5 : 1);
        const u = surv ? usufruct(surv.age + k) : 0;
        const mode = !surv ? 'kinderen' : s.status === 'feitelijk' ? 'kinderen'
          : s.inherit === 'alles' ? 'alles' : s.status === 'wettelijk' ? 'woning' : 'vruchtgebruik';
        let toPartner = 0, perKid, gkTax = 0, families = null;
        if (mode === 'alles') {
          toPartner = partnerTax(s.region, y, s.law, { other, mov: mov + insBase });
          perKid = { mov: (late + insKids) / n, prior };
          surv.mov += mov; for (const a of ['homeG', 'homeK', 'otherG', 'otherK']) surv[a] += p[a];
        } else {
          const uh = mode === 'kinderen' ? 0 : u, ur = mode === 'vruchtgebruik' ? u : 0;
          toPartner = partnerTax(s.region, y, s.law, { other: other * ur, mov: mov * ur + insBase });
          const H = home * (1 - uh) / n, O = other * (1 - ur) / n, M = mov * (1 - ur) / n, own = (late + insKids) / n;
          perKid = { home: H, other: O, mov: M + own, bare: uh > 0, prior };
          if (will && per.some(g => g)) {
            // Testament: elk kind krijgt met zijn gezin evenveel. Elk kleinkind krijgt daaruit hoogstens de laagste schijf,
            // nooit meer dan zijn ouder, en samen hoogstens de helft (de rest is het voorbehouden deel van het kind)
            const b = band(s.region, y, s.law), I = H + O, vl = s.region === 'vl';
            families = per.reduce((sum, g) => {
              const cap = g ? Math.min(1 / (g + 1), .5 / g) : 0;
              const fI = I ? Math.min(cap, b / (vl ? I : I + M)) : 0, fM = M ? Math.min(cap, b / (vl ? M : I + M)) : 0;
              gkTax += g * childTax(s.region, y, s.law, { home: H * fI, other: O * fI, mov: M * fM, bare: uh > 0 });
              return sum + childTax(s.region, y, s.law, { home: H * (1 - g * fI), other: O * (1 - g * fI), mov: M * (1 - g * fM) + own, bare: uh > 0, prior });
            }, 0);
          }
        }
        if (surv) surv.mov += insPartner;
        const kids = families ?? n * childTax(s.region, y, s.law, perKid);
        const d = { year: y, parent: p.i + 1, age: p.age + k, mode, mov, imm: home + other, late, insKids, insPartner, partner: toPartner, kids, n, gkTax, total: toPartner + kids + gkTax };
        deaths.push(d); row.events.push(d); pay.inherit += d.total / real;
        p.mov = p.homeG = p.homeK = p.otherG = p.otherK = 0;
      }
      pay.gift += (row.movTax + row.immTax) / real;
      pay.deed += row.deed / real;
      row.left = P.filter(p => p.alive).reduce((a, p) => a + p.mov, 0);
      row.leftImm = P.filter(p => p.alive).reduce((a, p) => a + p.homeG + p.homeK + p.otherG + p.otherK, 0);
      row.n = n;
      rows.push(row);
    }
    return { plan, imm, rows, deaths, ...pay, total: pay.gift + pay.inherit + pay.deed };
  }

  // Zoekt de voordeligste vastgoedschenking. Bij een verschil onder 500 euro houden de ouders liever meer zelf.
  function optimise(s, plan) {
    const giftable = s.props.some(p => p.gift && p.value > 0);
    const options = !giftable ? [{ keep: null }]
      : [{ keep: null }, ...[1, .75, .5, .25, 0].flatMap(keep => [{ keep, follow: false }, { keep, follow: true }])];
    const sims = options.map(o => simulate(s, plan, o)), least = Math.min(...sims.map(r => r.total));
    return sims.find(r => r.total <= least + 500);
  }

  // Zelfde plan, maar ouder 1 overlijdt in een ander jaar en ouder 2 telkens `later` jaren daarna
  // lines: { naam: { props, plan, imm, grand? } }
  function byDeathYear(s, lines, span, later = 0) {
    return Array.from({ length: span + 1 }, (_, k) => {
      const year = s.year0 + k, second = Math.max(s.year0, year + later);
      const t = { parents: s.parents.map((p, i) => ({ ...p, death: i ? second : year })) };
      return { year, second, ...Object.fromEntries(Object.entries(lines).map(([name, l]) => [name, simulate({ ...s, ...t, props: l.props, grand: l.grand === undefined ? s.grand : l.grand }, l.plan, l.imm).total])) };
    });
  }
  return { tax, childTax, partnerTax, usufruct, band, simulate, optimise, byDeathYear, movableGiftRate };
})();
if (typeof module !== 'undefined') module.exports = Model;
