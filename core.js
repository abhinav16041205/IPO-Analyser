// Pure logic: finding sections, choosing pages, checking quotes, valuation. No page access here.
const Core = (() => {
  const bytes = s => new TextEncoder().encode(s).length;
  const norm = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

  // ---------- 1. Find the standard SEBI sections ----------
  const HEADS = [
    ['summary', /^(summary of (the )?(offer|issue) document|(offer|issue) document summary)$/],
    ['risk', /^risk factors$/],
    ['offer', /^the (offer|issue)$/],
    ['finsum', /^summary (of )?(restated )?(consolidated )?(standalone )?financial (information|statements)$/],
    ['general', /^general information$/],
    ['capital', /^capital structure$/],
    ['objects', /^objects of the (offer|issue)$/],
    ['price', /^basis (for|of) (the )?(offer|issue) price$/],
    ['tax', /^statement of (possible )?(special )?tax benefits$/],
    ['industry', /^(industry overview|our industry|about the industry|overview of the industry)$/],
    ['business', /^(our business|business overview)$/],
    ['regs', /^key (industrial |industry )?regulations( and policies)?( in india)?$/],
    ['history', /^(our )?history and (certain )?(other )?corporate (matters|structure)$/],
    ['mgmt', /^our management$/],
    ['promoters', /^our promoters?( and promoter group)?$/],
    ['group', /^our group compan(y|ies)$/],
    ['dividend', /^dividend policy$/],
    ['fin', /^((restated|consolidated|standalone|financial) )*(financial )?(information|statements)( as restated)?$/],
    ['otherfin', /^other financial information$/],
    ['capstmt', /^(statement of )?capitali[sz]ation( statement)?$/],
    ['mda', /^management.?s discussion and analysis.*$/],
    ['debt', /^financial indebtedness$/],
    ['litigation', /^outstanding litigations? and (other )?material developments$/],
    ['approvals', /^government and other (statutory )?approvals$/],
    ['disclosures', /^other regulatory and statutory disclosures$/],
    ['terms', /^terms of the (offer|issue)$/],
  ];
  const cleanLine = l => l.toLowerCase().replace(/[’‘]/g, "'").replace(/^sections?\s+[ivxl\d]+\s*[-:–—.]*\s*/, '').replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ').trim();
  const isContents = t => (t.match(/\.{5,}|(\. ){5,}|…{2,}/g) || []).length >= 6;

  function sections(pages) {
    const hits = [];
    pages.forEach((t, i) => {
      if (isContents(t)) return;
      const top = t.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 6);
      const seen = new Set();
      for (let k = 0; k < top.length; k++) {
        for (const line of [top[k], top[k] + ' ' + (top[k + 1] || '')]) {
          const letters = line.replace(/[^A-Za-z]/g, '');
          if (letters.length < 6 || line.length > 130) continue;
          if (letters.replace(/[^A-Z]/g, '').length / letters.length < .8) continue; // headings are in capitals
          const c = cleanLine(line);
          for (const [id, re] of HEADS) if (!seen.has(id) && re.test(c)) { seen.add(id); hits.push({ id, page: i }); }
        }
      }
    });
    // First sighting of each heading starts it; a running header repeated on later pages is ignored.
    const starts = [];
    for (const h of hits) if (!starts.some(s => s.id === h.id)) starts.push(h);
    starts.sort((a, b) => a.page - b.page);
    const out = {};
    starts.forEach((s, k) => {
      const next = starts.slice(k + 1).find(n => n.page > s.page);
      out[s.id] = [s.page, next ? next.page : Math.min(pages.length, s.page + 60)]; // end is exclusive
    });
    return out;
  }

  // ---------- 2. Choose the pages Claude reads in each step ----------
  const count = (t, words) => words.reduce((n, w) => n + Math.min(4, t.split(w).length - 1), 0);
  const tagged = (pages, list) => list.map(i => `[[p.${i + 1}]]\n${pages[i]}`).join('\n\n');

  // want: [{sec, max}] in priority order; words: used to rank pages when a section is too long or missing.
  function pick(pages, secs, want, words, budget) {
    const chosen = new Set(); let used = 0;
    const lower = pages.map(p => p.toLowerCase());
    const add = i => {
      if (chosen.has(i) || i < 0 || i >= pages.length || isContents(pages[i])) return;
      const b = bytes(pages[i]) + 14; if (used + b > budget) return;
      chosen.add(i); used += b;
    };
    for (const w of want) {
      if (w.pages) { w.pages.forEach(add); continue; }
      const r = secs[w.sec]; if (!r) continue;
      let list = Array.from({ length: r[1] - r[0] }, (_, k) => r[0] + k);
      if (w.max && list.length > w.max) {
        const head = list.slice(0, Math.ceil(w.max / 3));
        const rest = list.slice(head.length).sort((a, b) => count(lower[b], words) - count(lower[a], words)).slice(0, w.max - head.length);
        list = [...head, ...rest];
      }
      list.forEach(add);
    }
    // Top up with the best-matching pages anywhere, which also covers headings we failed to find.
    const missing = want.some(w => w.sec && !secs[w.sec]);
    pages.map((_, i) => [i, count(lower[i], words)]).filter(x => x[1] > 2)
      .sort((a, b) => b[1] - a[1]).slice(0, missing ? 45 : 10).forEach(x => add(x[0]));
    return [...chosen].sort((a, b) => a - b);
  }

  function plan(pages, secs) {
    const B = 185000;
    const first = n => ({ pages: Array.from({ length: n }, (_, i) => i) });
    const steps = [];
    steps.push({ id: 'numbers', label: 'Offer, financials and peers', list: pick(pages, secs,
      [first(3), { sec: 'price' }, { sec: 'finsum', max: 9 }, { sec: 'otherfin', max: 5 }, { sec: 'capstmt', max: 2 }, { sec: 'offer', max: 4 }, { sec: 'capital', max: 6 }, { sec: 'objects', max: 5 }, { sec: 'summary', max: 10 }],
      ['price band', 'p/e', 'peer', 'ebitda', 'revenue from operations', 'net worth', 'borrowings', 'equity shares outstanding', 'fresh issue', 'return on net worth'], B) });
    steps.push({ id: 'business', label: 'Business, industry and growth', list: pick(pages, secs,
      [{ sec: 'business', max: 26 }, { sec: 'industry', max: 14 }, { sec: 'mda', max: 10 }],
      ['our strengths', 'competitive strengths', 'our strategies', 'market share', 'cagr', 'capacity utili', 'customers', 'competition', 'order book', 'revenue from operations'], B) });
    if (secs.risk) {
      const all = Array.from({ length: secs.risk[1] - secs.risk[0] }, (_, k) => secs.risk[0] + k);
      const parts = [[]]; let used = 0;
      for (const i of all) {
        const b = bytes(pages[i]) + 14;
        if (used + b > B) { if (parts.length === 3) break; parts.push([]); used = 0; }
        parts.at(-1).push(i); used += b;
      }
      parts.forEach((list, k) => steps.push({ id: 'risk' + (k + 1), label: parts.length > 1 ? `Risk factors, part ${k + 1}` : 'Risk factors', list }));
    } else steps.push({ id: 'risk1', label: 'Risk factors', list: pick(pages, secs, [], ['risk', 'adversely affect', 'dependence', 'customers', 'litigation', 'negative cash', 'default', 'may not be able'], B) });
    steps.push({ id: 'governance', label: 'Promoters, litigation and use of proceeds', list: pick(pages, secs,
      [{ sec: 'objects', max: 12 }, { sec: 'litigation', max: 9 }, { sec: 'promoters', max: 6 }, { sec: 'mgmt', max: 5 }, { sec: 'debt', max: 3 }, { sec: 'capital', max: 5 }],
      ['related party transactions', 'contingent liabilities', 'emphasis of matter', 'qualification', 'pledge', 'criminal proceedings', 'disciplinary action', 'wilful defaulter', 'average cost of acquisition', 'auditor'], 150000) });
    return steps;
  }

  // ---------- 3. Check that quotes really are in the document ----------
  function checker(pages) {
    const n = pages.map(norm);
    return item => {
      const q = norm(item.quote), p = Math.round(Number(item.page)) - 1;
      if (q.length < 18) return { ...item, page: p >= 0 && p < pages.length ? p + 1 : null, ok: false };
      const near = [p, p + 1, p - 1].find(i => (n[i] + (n[i + 1] || '')).includes(q) && n[i] !== undefined);
      let at = near !== undefined ? near : n.findIndex(t => t.includes(q));
      if (at >= 0 && !n[at].includes(q) && n[at + 1]?.includes(q)) at++;
      return { ...item, page: at >= 0 ? at + 1 : (p >= 0 && p < pages.length ? p + 1 : null), ok: at >= 0 };
    };
  }
  const hasNumber = pages => {
    const all = pages.join('\n').replace(/,/g, '');
    return v => { if (v == null) return true; const s = String(Math.abs(v)); return new RegExp('(^|[^\\d.])' + s.replace('.', '\\.') + '(0*)($|[^\\d])').test(all); };
  };

  // ---------- 4. Valuation. All money in Rs crore, all share counts in crore ----------
  const UNIT = { crore: 1, crores: 1, million: .1, millions: .1, lakh: .01, lakhs: .01, billion: 100, thousand: 1e-4, thousands: 1e-4, rupees: 1e-7, rupee: 1e-7 };
  const num = v => { if (v === null || v === undefined || v === '') return null; const x = Number(String(v).replace(/[,₹\s]/g, '')); return Number.isFinite(x) ? x : null; };

  // Two corrections that headline figures hide: a tax credit or one-off inside profit, and rent that Ind AS 116 keeps out of EBITDA.
  function adjusted(y) {
    const n = k => num(y[k]), notes = [], pbt = n('pbt'), tax = n('tax'), one = n('oneOffs') ?? 0, jv = n('jvShare') ?? 0, rent = n('leasePaid');
    let pat = n('pat'), ebitda = n('ebitda');
    if (pat > 0 && pbt !== null && tax !== null && tax < .1 * Math.max(pbt, 0)) {
      const was = pat; pat = pbt > 0 ? +((pbt - jv - one) * .75 + jv).toFixed(2) : pbt;
      notes.push([was, pat, pbt > 0 ? 'credit' : 'loss']);
    } else if (pat !== null && pbt > 0 && Math.abs(one) > .1 * pbt) { const was = pat; pat = +(pat - one * .75).toFixed(2); notes.push([was, pat, 'oneoff']); }
    if (ebitda > 0 && rent > .1 * ebitda) { const was = ebitda; ebitda = +(ebitda - rent).toFixed(2); notes.push([was, ebitda, 'rent']); }
    return { pat, ebitda, notes };
  }

  function inputsFrom(d) {
    const u = UNIT[String(d.unit || '').toLowerCase().trim()] ?? null;
    const m = v => { const x = num(v); return x === null || u === null ? null : +(x * u).toFixed(2); };
    const s = v => { const x = num(v); return x === null ? null : +(x / 1e7).toFixed(4); };
    const full = (d.years || []).filter(y => (num(y.months) ?? 12) === 12);
    const y = full[0] || {}, a = adjusted(y);
    return { priceLow: num(d.priceLow), priceHigh: num(d.priceHigh), cmp: null, preSh: s(d.preShares), freshAmt: m(d.freshAmount), freshSh: s(d.freshShares),
      rev: m(y.revenue), ebitda: m(a.ebitda), pat: m(a.pat), nw: m(y.netWorth), debt: m(y.borrowings), cash: m(y.cash), basis: 'PE', mLo: null, mHi: null };
  }

  function value(i) {
    const I = i.priceHigh ?? i.priceLow ?? i.cmp, P = i.cmp > 0 ? i.cmp : I, pre = i.preSh, r = { price: P };
    // I is the price the new shares were sold at; P is what a buyer pays today.
    const fixedSh = i.freshSh, amt = i.freshAmt;
    const netDebt = i.debt === null ? null : i.debt - (i.cash ?? 0);
    if (P > 0 && pre > 0) {
      r.newSh = fixedSh ?? (amt !== null ? amt / I : 0);
      r.raise = amt ?? r.newSh * I;
      r.post = pre + r.newSh;
      r.mcap = r.post * P;
      r.pe = i.pat > 0 ? r.mcap / i.pat : null;
      r.ps = i.rev > 0 ? r.mcap / i.rev : null;
      r.pb = i.nw !== null && i.nw + r.raise > 0 ? r.mcap / (i.nw + r.raise) : null;
      r.ev = netDebt === null ? null : r.mcap + netDebt - r.raise;
      r.evebitda = i.ebitda > 0 && r.ev !== null ? r.ev / i.ebitda : null;
    }
    // Fair value per share for one multiple
    const fair = m => {
      if (!(m > 0) || !(pre > 0)) return null;
      let E, addsCash = false;
      if (i.basis === 'PE') { if (!(i.pat > 0)) return null; E = m * i.pat; }
      else if (i.basis === 'PS') { if (!(i.rev > 0)) return null; E = m * i.rev; }
      else if (i.basis === 'EVEBITDA') { if (!(i.ebitda > 0) || netDebt === null) return null; E = m * i.ebitda - netDebt; addsCash = true; }
      else { if (i.nw === null) return null; E = m * i.nw; addsCash = m; }
      if (r.post) { if (addsCash) E += r.raise * (addsCash === true ? 1 : addsCash); return E > 0 ? E / r.post : null; }
      // No price yet: assume the new shares are sold at fair value itself.
      const k = addsCash === true ? 1 : addsCash || 0;
      const v = fixedSh !== null ? E / (pre + fixedSh * (1 - k)) : (E + (amt ?? 0) * (k - 1)) / pre;
      return v > 0 ? v : null;
    };
    r.lo = fair(i.mLo); r.hi = fair(i.mHi);
    if (r.lo !== null && r.hi !== null && r.lo > r.hi) [r.lo, r.hi] = [r.hi, r.lo];
    r.mid = r.lo !== null && r.hi !== null ? (r.lo + r.hi) / 2 : null;
    r.upside = r.mid !== null && P > 0 ? r.mid / P - 1 : null;
    return r;
  }

  // The rule printed on the page. Same inputs always give the same call.
  function call(v, scores, dealbreaker, listed) {
    const s = (scores || []).map(x => num(x.score)).filter(x => x !== null);
    const q = s.length >= 3 ? s.reduce((a, b) => a + b, 0) / s.length : null;
    if (dealbreaker) return { id: 'avoid', label: 'Avoid', q, why: 'The document shows a problem serious enough to rule the issue out at any price.' };
    if (q === null) return { id: 'none', label: 'No call yet', q, why: 'The quality scores are incomplete.' };
    if (q < 2.5) return { id: 'avoid', label: 'Avoid', q, why: 'Company quality scores below 2.5 out of 5, so a low price would not rescue it.' };
    if (!(v.price > 0)) return { id: 'none', label: 'No call yet', q, why: v.mid !== null ? 'This document gives no price. Enter the price band to get a recommendation.' : 'This document gives no price, and fair value cannot be worked out yet.' };
    if (v.upside === null) return { id: 'none', label: 'No call yet', q, why: 'Fair value cannot be worked out from the figures below. Fill the blank ones.' };
    if (v.price > 1.2 * v.mid) return { id: 'avoid', label: 'Avoid', q, why: `The price is ${Math.round((v.price / v.mid - 1) * 100)}% above the middle of the fair value range.` };
    if (v.upside >= .1 && q >= 3) return { id: 'subscribe', label: listed ? 'Buy' : 'Subscribe', q, why: 'Quality is at least 3 out of 5 and fair value is at least 10% above the price.' };
    return { id: 'neutral', label: 'Neutral', q, why: v.upside < 0 ? `The price is ${Math.max(1, Math.round(-v.upside * 100 / (1 + v.upside)))}% above the middle of the fair value range.` : v.upside < .1 ? 'The price leaves less than 10% to the middle of the fair value range.' : 'The price looks reasonable, but quality scores below 3 out of 5.' };
  }
  // Highest price that still leaves 10%. The price changes how many new shares are sold, so solve for it.
  const maxPrice = i => {
    let a = .01, z = 1e6;
    const ok = p => { const v = value(i.cmp > 0 ? { ...i, cmp: p } : { ...i, priceLow: null, priceHigh: p }); return v.mid !== null && v.upside >= .1; };
    if (!ok(a)) return null;
    for (let k = 0; k < 60; k++) { const m = Math.sqrt(a * z); ok(m) ? a = m : z = m; }
    return a;
  };

  return { bytes, norm, sections, plan, tagged, checker, hasNumber, adjusted, inputsFrom, value, call, maxPrice, num, UNIT };
})();
if (typeof module !== 'undefined') module.exports = Core;
