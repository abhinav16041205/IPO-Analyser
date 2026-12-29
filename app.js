{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (x, d = 0) => x === null || x === undefined || !Number.isFinite(x) ? '–' : x.toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d });
const rs = x => x === null || x === undefined ? '–' : '₹' + nf(x, x < 100 && x % 1 ? 2 : 0);
const cr = x => x === null || x === undefined ? '–' : '₹' + nf(x) + ' cr';
const times = x => x === null || x === undefined ? '–' : nf(x, 1) + '×';
const LISTS = ['strengths', 'weaknesses', 'opportunities', 'risks'];
const BASIS = { PE: ['P/E', 'net profit'], EVEBITDA: ['EV/EBITDA', 'EBITDA'], PS: ['P/S', 'revenue'], PB: ['P/B', 'net worth'] };
const FIELDS = [['The offer'], ['priceLow', 'Lowest price, ₹'], ['priceHigh', 'Highest price, ₹'], ['cmp', 'Market price now, ₹ (if listed)', 1], ['freshAmt', 'New money raised, ₹ cr'], ['freshSh', 'New shares, crore (blank: work it out)', 1], ['preSh', 'Shares before the issue, crore'],
  ['Last full year, ₹ crore'], ['rev', 'Revenue'], ['ebitda', 'EBITDA after lease payments'], ['pat', 'Net profit, normal tax'], ['nw', 'Net worth'], ['debt', 'Borrowings'], ['cash', 'Cash'],
  ['Fair multiple'], ['basis', 'Method'], ['mLo', 'Low'], ['mHi', 'High']];

let R = SAMPLE, site = { ready: false, room: false }, pdf = null, job = null, shown = 1;

// ---------- Saved reports ----------
const KEY = 'ipo-analyser-reports';
let saved = []; try { const a = JSON.parse(localStorage.getItem(KEY)); if (Array.isArray(a)) saved = a; } catch {}
// Finished reports come from their own files (oyo.js, sagar.js and so on), so a new version of a file shows up at once. Only numbers the reader changed are kept.
const BUILT_IN = window.REPORTS || [], hideKey = id => id === 'oyo-2026' ? 'ipo-analyser-oyo-hidden' : 'ipo-analyser-hidden-' + id;
for (const b of BUILT_IN) {
  let hidden = false; try { hidden = localStorage.getItem(hideKey(b.id)) === '1'; } catch {}
  const mine = saved.find(x => x.id === b.id), changed = mine && JSON.stringify(mine.inputs) !== JSON.stringify(mine.orig);
  const fresh = { ...b, inputs: { ...(changed ? mine.inputs : b.inputs) } };
  if (mine) saved = saved.map(x => x === mine ? fresh : x); else if (!hidden) saved.push(fresh);
}
function save() {
  if (R.sample) return;
  saved = [R, ...saved.filter(x => x.id !== R.id)].slice(0, 12);
  try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch {}
  fillPast();
}
function fillPast() {
  $('pastBox').hidden = !saved.length;
  $('past').innerHTML = [...saved, SAMPLE].map(x => `<option value="${esc(x.id)}">${esc(x.d.company || x.file)}${x.sample ? ' (made-up example)' : ''}</option>`).join('');
  $('past').value = R.id;
}

// ---------- Drawing the report ----------
const cite = (x, k) => `<button type="button" class="cite${x.ok ? '' : ' bad'}" data-c="${k}">${x.page ? 'Page ' + esc(x.page) : 'No page'}${x.ok ? '' : ', quote not matched'}</button>`;
let cites = [];
const reg = x => cites.push(x) - 1;

function draw() { cites = []; drawBrief(); drawInputs(); drawSwot(); drawFacts(); drawCalc(); $('del').hidden = !!R.sample; fillPast(); }

function drawInputs() {
  $('inputs').innerHTML = FIELDS.map(([k, label, opt]) => label === undefined ? `<h3>${esc(k)}</h3>`
    : k === 'basis' ? `<label for="in-basis">${label}<select id="in-basis">${Object.entries(BASIS).map(([b, n]) => `<option value="${b}">${n[0]}</option>`).join('')}</select></label>`
    : `<label for="in-${k}">${label}<input id="in-${k}" inputmode="decimal" autocomplete="off" ${opt ? 'data-opt="1"' : ''}></label>`).join('');
  for (const [k, label] of FIELDS) if (label !== undefined) $('in-' + k).value = R.inputs[k] ?? '';
  markEmpty();
}
function markEmpty() { document.querySelectorAll('#inputs input').forEach(i => i.classList.toggle('empty', !i.dataset.opt && Core.num(i.value) === null && !(i.id === 'in-priceLow' && $('in-priceHigh').value))); }

function drawCalc() {
  const i = R.inputs, v = Core.value(i), c = Core.call(v, R.scores, R.deal, i.cmp > 0), b = BASIS[i.basis] || BASIS.PE, d = R.d, max = Core.maxPrice(i);
  // The ruler: fair range as a block, offer price as a pin
  let ruler;
  if (v.mid !== null) {
    const vals = [v.lo, v.hi, ...(v.price > 0 ? [v.price] : [])], a = Math.min(...vals), z = Math.max(...vals), pad = (z - a) * .18 || a * .2;
    const x = n => ((n - a + pad) / (z - a + 2 * pad) * 100).toFixed(2);
    const px = v.price > 0 ? +x(v.price) : 0;
    ruler = `<div class="ruler"><div class="track"><div class="fair" style="left:${x(v.lo)}%;width:${(x(v.hi) - x(v.lo)).toFixed(2)}%"></div>${v.price > 0 ? `<div class="pin ${px < 25 ? 'l' : px > 75 ? 'r' : ''}" style="left:${px}%"><span>${i.cmp > 0 ? 'Market' : 'Offer'} price ${rs(v.price)}</span></div>` : ''}</div>
      <div class="ends"><div><b>${rs(v.lo)} to ${rs(v.hi)}</b><span>fair value per share, at ${times(i.mLo)} to ${times(i.mHi)} ${b[1]}</span></div><div><b>${rs(max)}</b><span>highest price that still leaves 10%</span></div></div></div>`;
  } else ruler = `<p class="why">Fair value needs the shares before the issue, last year's ${b[1]} and a multiple range. Fill the outlined fields below.</p>`;
  $('hero').innerHTML = `<div><p class="co">${esc(d.company || R.file)}${R.sample ? ' (made-up example)' : ''} · ${esc(d.docType || 'Offer document')}${R.date ? ' · analysed ' + esc(R.date) : ''}</p><p class="call">${c.label}</p><p class="why">${esc(c.why)}</p><p class="sum">${esc(R.view.summary)}</p></div>${ruler}`;

  const peers = (d.peers || []).map(p => ({ name: p.name, x: Core.num({ PE: p.pe, PB: p.pb, EVEBITDA: p.evEbitda }[i.basis]) })).filter(p => p.x > 0);
  const mine = { PE: v.pe, PB: v.pb, EVEBITDA: v.evebitda, PS: v.ps }[i.basis];
  const rows = [...peers, ...(mine ? [{ name: d.company || 'This IPO', x: mine, me: 1 }] : [])].sort((p, q) => q.x - p.x), top = Math.max(...rows.map(r => r.x), 1);
  $('cmpNote').hidden = !(i.cmp > 0);
  $('cmpNote').textContent = `The recommendation compares fair value with the market price of ${rs(i.cmp)}. To test another price, change “Market price now”, or clear it to use the offer price.`;
  $('valout').innerHTML = `<div class="kpis">${[[cr(v.mcap), 'Market value'], [times(v.pe), 'P/E'], [times(v.evebitda), 'EV/EBITDA'], [times(v.pb), 'P/B after issue'], [v.upside === undefined || v.upside === null ? '–' : (v.upside > 0 ? '+' : '') + nf(v.upside * 100) + '%', 'Fair value against price']].map(k => `<div><b>${k[0]}</b><span>${k[1]}</span></div>`).join('')}</div>
    <h3>${b[0]} against listed peers</h3>${rows.length && peers.length ? `<div class="bars">${rows.map(r => `<div class="row${r.me ? ' me' : ''}"><span>${esc(r.name)}</span><i style="width:${(r.x / top * 100).toFixed(1)}%"></i><b>${times(r.x)}</b></div>`).join('')}</div>` : `<p class="note" style="margin:10px 0 18px">The document gives no ${b[0]} for listed peers.</p>`}
    ${d.peerDate ? `<p class="note" style="margin-bottom:12px">Peer prices are as of ${esc(d.peerDate)}. Check them again before you apply.</p>` : ''}
    <p><strong>Why this range.</strong> ${esc(R.view.multipleReason)}</p>
    <p class="note" style="margin-top:14px"><strong>How the call is made.</strong> Subscribe (or Buy, once listed): fair value at least 10% above the price, and quality 3 out of 5 or better. Avoid: price more than 20% above fair value, quality below 2.5, or a dealbreaker. Neutral: anything between. Quality here is ${c.q === null ? 'not scored' : nf(c.q, 1)}.</p>`;
}

function drawBrief() {
  const b = R.brief, el = $('brief'); el.hidden = !b;
  el.innerHTML = b ? `<div class="wrap"><h2>The business</h2><p class="lead">${esc(b.overview)}</p><div class="risks grid" style="grid-template-columns:minmax(0,1fr);margin-top:20px"><ul>${b.points.map(x => `<li><strong>${esc(x.title)}</strong><p>${esc(x.detail)}</p>${cite(x, reg(x))}</li>`).join('')}</ul></div></div>` : '';
}

function drawSwot() {
  const item = (x, risk) => `<li><strong>${esc(x.title)}</strong>${risk ? `<span class="sev ${x.severity === 'high' ? 'high' : ''}">${esc({ high: 'High', medium: 'Medium', low: 'Low' }[x.severity] || 'Unrated')} severity</span>` : ''}<p>${esc(x.detail)}${risk && x.impact ? ' ' + esc(x.impact) : ''}</p>${cite(x, reg(x))}</li>`;
  const list = (k, risk) => R.lists[k]?.length ? `<ul>${R.lists[k].map(x => item(x, risk)).join('')}</ul>` : '<p class="note">Nothing found in the pages read.</p>';
  $('swot').innerHTML = `<h2>What the document shows</h2>
    ${R.deal ? `<div class="deal"><h3>Dealbreaker: ${esc(R.deal.title)}</h3><p>${esc(R.deal.detail)}</p>${cite(R.deal, reg(R.deal))}</div>` : ''}
    <div class="grid"><div><h3>Strengths</h3>${list('strengths')}</div><div><h3>Weaknesses</h3>${list('weaknesses')}</div></div>
    <div class="risks grid" style="grid-template-columns:minmax(0,1fr)"><div><h3>Opportunities</h3>${list('opportunities')}</div><div><h3>Key risks</h3>${list('risks', true)}</div></div>`;
}

function drawFacts() {
  const d = R.d, u = Core.UNIT[String(d.unit || '').toLowerCase().trim()] ?? null, m = x => { const n = Core.num(x); return n === null || u === null ? null : n * u; };
  const ys = d.years || [], bl = a => `<ul class="plain">${(a || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  const line = (name, f, show = x => nf(x)) => `<tr><td>${name}</td>${ys.map(y => `<td>${show(f(y))}</td>`).join('')}</tr>`;
  const pct = x => x === null ? '–' : nf(x, 1) + '%', ratio = (a, b) => a === null || !(b > 0) ? null : a / b * 100;
  const use = (d.proceeds || []).filter(p => m(p.amount) > 0), most = Math.max(...use.map(p => m(p.amount)), 1);
  $('facts').innerHTML = `<div class="grid" style="margin-top:0">
    <div><h3>The case for</h3>${bl(R.view.caseFor)}</div><div><h3>The case against</h3>${bl(R.view.caseAgainst)}</div>
    <div><h3>Quality scores</h3><div style="margin-top:12px">${(R.scores || []).map(s => { const n = Core.num(s.score) ?? 0; return `<div class="score"><strong>${esc(s.name)}</strong><span class="dots" role="img" aria-label="${n} out of 5">${[1, 2, 3, 4, 5].map(k => `<i class="${k <= n ? 'on' : ''}"></i>`).join('')}</span><small>${esc(s.reason)}</small></div>`; }).join('')}</div></div>
    <div><h3>What would change this view</h3>${bl(R.view.watch)}
      ${use.length ? `<h3 style="margin-top:28px">Where the new money goes</h3><div class="bars">${use.map(p => `<div class="row"><span>${esc(p.use)}</span><i style="width:${(m(p.amount) / most * 100).toFixed(1)}%"></i><b>${nf(m(p.amount))}</b></div>`).join('')}</div><p class="note">₹ crore.${m(d.ofsAmount) ? ` Existing holders also sell ${cr(m(d.ofsAmount))}, which the company does not receive.` : Core.num(d.ofsShares) ? ` Existing holders also sell ${nf(Core.num(d.ofsShares) / 1e7, 2)} crore shares; the company does not receive that money.` : ''}</p>` : ''}</div></div>
    ${ys.length ? `<h3 style="margin-top:40px">Financials, ₹ crore</h3><div class="scroll"><table><thead><tr><th></th>${ys.map(y => `<th>${esc(y.label)}</th>`).join('')}</tr></thead><tbody>
    ${line('Revenue', y => m(y.revenue))}${line('EBITDA', y => m(y.ebitda))}${line('EBITDA margin', y => ratio(m(y.ebitda), m(y.revenue)), pct)}${line('Net profit', y => m(y.pat))}${line('Operating cash flow', y => m(y.cfo))}${line('Net worth', y => m(y.netWorth))}${line('Borrowings', y => m(y.borrowings))}</tbody></table></div>` : ''}
    ${R.notes?.length ? `<div class="warns"><h3>Check these</h3><ul class="plain">${R.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul></div>` : ''}`;
}

function asText() {
  const i = R.inputs, v = Core.value(i), c = Core.call(v, R.scores, R.deal, i.cmp > 0), L = [];
  L.push(`${R.d.company} (${R.d.docType})${R.sample ? ', made-up example' : ''}`, `Recommendation: ${c.label}. ${c.why}`, R.view.summary, '',
    `${i.cmp > 0 ? 'Market' : 'Offer'} price ${rs(v.price ?? null)}; fair value ${rs(v.lo)} to ${rs(v.hi)} per share at ${times(R.inputs.mLo)} to ${times(R.inputs.mHi)} ${BASIS[R.inputs.basis][0]}`,
    `Market value ${cr(v.mcap)}; P/E ${times(v.pe)}; EV/EBITDA ${times(v.evebitda)}; P/B ${times(v.pb)}`, R.view.multipleReason);
  if (R.brief) L.push('', 'The business', R.brief.overview, ...R.brief.points.map(x => `- ${x.title}: ${x.detail} (p. ${x.page ?? '?'}${x.ok ? '' : ', quote not matched'})`));
  if (R.deal) L.push('', `Dealbreaker: ${R.deal.title}. ${R.deal.detail} (p. ${R.deal.page ?? '?'})`);
  for (const k of LISTS) L.push('', k === 'risks' ? 'Key risks' : k[0].toUpperCase() + k.slice(1), ...(R.lists[k] || []).map(x => `- ${x.title}. ${x.detail}${x.impact ? ' ' + x.impact : ''} (p. ${x.page ?? '?'}${x.ok ? '' : ', quote not matched'})`));
  L.push('', 'Case for', ...(R.view.caseFor || []).map(x => '- ' + x), '', 'Case against', ...(R.view.caseAgainst || []).map(x => '- ' + x), '', 'What would change this view', ...(R.view.watch || []).map(x => '- ' + x));
  if (R.notes?.length) L.push('', 'Check these', ...R.notes.map(x => '- ' + x));
  return L.join('\n');
}

// ---------- Reading the PDF on this device ----------
const loadLib = () => window.pdfjsLib ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'pdf.min.js'; s.onload = ok; s.onerror = () => no({ say: 'The PDF reader did not load. Reload the page and try again.' }); document.head.append(s); });
async function openPdf(file) {
  await loadLib();
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.js', location.href).href;
  let doc;
  try { doc = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise; }
  catch (e) { throw { say: e?.name === 'PasswordException' ? 'This PDF is locked with a password. Save an unlocked copy and upload that.' : 'This file could not be opened as a PDF.' }; }
  return doc;
}
async function readPdf(file, j) {
  const doc = await openPdf(file), pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    if (j.ctl.signal.aborted) throw { code: 'cancelled' };
    const p = await doc.getPage(n), c = await p.getTextContent();
    let t = '', y = null;
    for (const it of c.items) {
      const ny = it.transform?.[5];
      if (y !== null && t && !t.endsWith('\n') && Math.abs(ny - y) > 3) t += '\n';
      t += it.str; if (it.hasEOL) t += '\n'; y = ny;
    }
    pages.push(t.replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim());
    p.cleanup();
    if (n % 5 === 0 || n === doc.numPages) { $('prog').value = n / doc.numPages * .15; $('workTitle').textContent = `Reading page ${n} of ${doc.numPages}`; }
  }
  if (pages.join('').length / pages.length < 200) throw { say: 'This PDF is a scan with no readable text. Download the original from the SEBI, NSE or BSE site and upload that.' };
  return { doc, pages };
}

// ---------- The analysis ----------
const SAY = { not_ready: Backend.ownKey ? 'Add your Anthropic API key above. The analysis starts as soon as the key is saved.' : 'Analysis is not switched on for this site yet.', bad_key: 'Anthropic did not accept this API key. Enter it again above and the analysis continues.', account: 'Anthropic turned this request down. Check that your account has credit and has not reached a spending limit, then try again.', site_limit: 'This site has used its analysis budget for today. It resets at 5:30 am India time. The saved reports still work.', visitor_limit: 'You have reached today’s limit for one internet connection. It resets at 5:30 am India time.', job_limit: 'This analysis used more than its share of the budget and was stopped.', busy: 'Claude is busy right now. Wait a minute, then try again; finished steps are kept.', owner_action: 'The site’s Claude account needs attention from its owner, so the analysis cannot run now.', offline: 'The connection dropped. Check your internet, then try again; finished steps are kept.', invalid_json: 'Claude’s answer came back incomplete.', refused: 'Claude declined to read these pages.', prompt_too_large: 'These pages are too long for one step.' };
const post = (path, body, signal) => Backend.post(path, body, signal);
function drawSteps() {
  const all = [...job.steps, { id: 'verdict', label: 'Weigh it up and value the company' }];
  $('steps').innerHTML = all.map(s => `<li class="${job.done[s.id] ? 'ok' : job.now.has(s.id) ? 'now' : 'wait'}">${esc(s.label)}${s.list ? ` (${s.list.length} pages)` : ''}</li>`).join('');
  const n = Object.keys(job.done).length;
  $('prog').value = .15 + .85 * n / all.length;
  $('workTitle').textContent = `Claude is analysing ${job.file.name}. ${n} of ${all.length} steps done`;
}
async function ask(id, text) {
  const j = job; if (j.done[id]) return j.done[id];
  j.now.add(id); drawSteps();
  try { const out = (await post('step', { job: j.ticket, step: id, text }, j.ctl.signal)).result;
    j.done[id] = out; return out;
  } finally { j.now.delete(id); if (job === j) drawSteps(); }
}
async function run() {
  const j = job; $('work').hidden = false; $('err').hidden = $('retry').hidden = true; $('stop').hidden = false; $('drop').hidden = true;
  try {
    if (!site.ready) await checkSite();
    if (!site.ready) throw { code: 'not_ready' };
    if (!j.pages) {
      $('steps').innerHTML = ''; $('prog').value = 0;
      const r = await readPdf(j.file, j); j.doc = r.doc; j.pages = r.pages;
      j.secs = Core.sections(j.pages); j.steps = Core.plan(j.pages, j.secs); j.done = {}; j.now = new Set();
    }
    drawSteps();
    if (!j.ticket) j.ticket = (await post('start', { kind: 'analysis' }, j.ctl.signal)).job;
    // Two steps at a time
    const queue = j.steps.filter(s => !j.done[s.id]); let failed = null;
    const lane = async () => { while (queue.length && !failed) { const s = queue.shift(); try { await ask(s.id, Core.tagged(j.pages, s.list)); } catch (e) { failed = failed || e; } } };
    await Promise.all([lane(), lane()]);
    if (failed) throw failed;

    const D = j.done, check = Core.checker(j.pages), arr = x => Array.isArray(x) ? x.filter(y => y && typeof y === 'object') : [];
    const d = { ...D.numbers, years: arr(D.numbers.years), peers: arr(D.numbers.peers), proceeds: arr(D.numbers.proceeds) };
    const inputs = Core.inputsFrom(d), parts = j.steps.filter(s => s.id !== 'numbers').map(s => D[s.id]), all = {}, byId = {};
    for (const k of LISTS) all[k] = parts.flatMap(p => arr(p[k])).map((x, n) => { const y = { id: k[0].toUpperCase() + (n + 1), ...check(x) }; byId[y.id] = y; return y; });
    const deal = D.governance?.dealbreaker && typeof D.governance.dealbreaker === 'object' ? check(D.governance.dealbreaker) : null;
    const about = D.business.brief, brief = about?.overview ? { overview: String(about.overview), points: arr(about.points).slice(0, 6).map(check) } : null;
    const v = Core.value(inputs);
    const facts = JSON.stringify({ company: d.company, industry: d.industry, amountsIn: 'Rs crore, shares in crore', inputs: { ...inputs, basis: undefined, mLo: undefined, mHi: undefined }, atOfferPrice: { price: v.price, marketCap: v.mcap, pe: v.pe, evEbitda: v.evebitda, ps: v.ps, pb: v.pb }, years: d.years, yearsUnit: d.unit, peers: d.peers, peerDate: d.peerDate, adjustments: Core.adjusted(d.years.find(y => (Core.num(y.months) ?? 12) === 12) || {}).notes.map(n => `${n[2]}: ${n[0]} corrected to ${n[1]}`), proceeds: d.proceeds, ofsAmount: d.ofsAmount, ofsShares: d.ofsShares, findings: Object.fromEntries(LISTS.map(k => [k, all[k].map(({ quote, ok, ...x }) => x)])), dealbreaker: deal });
    const w = await ask('verdict', facts);

    if (BASIS[w.basis]) inputs.basis = w.basis;
    inputs.mLo = Core.num(w.multipleLow); inputs.mHi = Core.num(w.multipleHigh);
    const lists = {};
    for (const k of LISTS) { const ids = [...new Set(Array.isArray(w[k]) ? w[k].map(String) : [])].map(i => byId[i]).filter(x => x && all[k].includes(x)); lists[k] = ids.length ? ids : all[k].slice(0, 5); }
    // Checks done by arithmetic, not by Claude
    const notes = [], has = Core.hasNumber(j.pages);
    for (const [k, n] of [['risk', 'Risk Factors'], ['price', 'Basis for Offer Price'], ['business', 'Our Business'], ['objects', 'Objects of the Offer']]) if (!j.secs[k]) notes.push(`The ${n} heading was not found, so pages on it were picked by keyword and some may be missed.`);
    const last = j.steps.filter(s => /^risk/.test(s.id)).at(-1).list.at(-1);
    if (j.secs.risk && last < j.secs.risk[1] - 1) notes.push(`Risk Factors is very long; pages ${last + 2} to ${j.secs.risk[1]} of it were not read.`);
    if (Core.UNIT[String(d.unit || '').toLowerCase().trim()] === undefined) notes.push('The unit of the figures was unclear, so the money fields are blank. Fill them in ₹ crore.');
    for (const y of d.years) for (const [k, n] of [['revenue', 'revenue'], ['ebitda', 'EBITDA'], ['pat', 'net profit']]) { const x = Core.num(y[k]); if (x !== null && !has(x)) notes.push(`${y.label} ${n} of ${x} ${d.unit} does not appear in the document in that form. Check it on page ${y.page ?? '?'}.`); }
    const FY = d.years.find(y => (Core.num(y.months) ?? 12) === 12);
    for (const [was, now, why] of FY ? Core.adjusted(FY).notes : []) notes.push({ credit: `Reported profit of ${was} ${d.unit} was lifted by a tax credit. The valuation uses ${now}, which is pre-tax profit without one-offs, taxed at 25%.`, loss: `Reported profit of ${was} ${d.unit} exists only because of a tax credit; before tax the company lost money.`, oneoff: `Reported profit of ${was} ${d.unit} includes one-off items. The valuation uses ${now}.`, rent: `EBITDA of ${was} ${d.unit} leaves out lease payments. The valuation uses ${now}, after paying them.` }[why]);
    if (d.issueClosed) notes.push(`This issue closed on ${d.issueClosed}. If the shares have listed, enter the market price; the call then answers whether to buy now.`);
    const y0 = d.years.find(y => (Core.num(y.months) ?? 12) === 12), eps = Core.num(y0?.eps);
    if (eps > 0 && inputs.pat > 0 && inputs.preSh > 0) { const implied = inputs.pat / eps, f = implied / inputs.preSh; if (f > 2 || f < .5) notes.push(`Profit and earnings per share imply about ${nf(implied, 2)} crore shares, but ${nf(inputs.preSh, 2)} crore were read. A bonus or split can explain it; a wrong unit can too.`); }
    if (!d.years.length) notes.push('No full-year financials were found.');
    const bad = [...(brief?.points || []), ...LISTS.flatMap(k => lists[k])].filter(x => !x.ok).length;
    if (!brief) notes.push('Claude did not return a description of the business. Upload the PDF again to get one.');
    if (bad) notes.push(`${bad} finding${bad > 1 ? 's have quotes' : ' has a quote'} that could not be matched word for word. They are marked; open the page before relying on them.`);
    const str = a => Array.isArray(a) ? a.map(String) : [];
    R = { id: 'r' + Date.now(), file: j.file.name, date: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }), pages: j.pages.length, d, brief, inputs, orig: { ...inputs }, lists, deal, scores: arr(w.scores).slice(0, 5), notes,
      view: { summary: String(w.summary ?? ''), multipleReason: String(w.multipleReason ?? ''), caseFor: str(w.caseFor), caseAgainst: str(w.caseAgainst), watch: str(w.watch) } };
    pdf = { id: R.id, doc: j.doc }; job = null;
    save(); draw(); showFind(); $('work').hidden = true; $('drop').hidden = false; $('dropText').textContent = 'or drop another PDF here'; $('findNote').hidden = true;
  } catch (e) {
    if (job !== j) return;
    if (e?.code === 'cancelled') { job = null; $('work').hidden = true; $('drop').hidden = false; return; }
    if (e?.code === 'expired') { j.ticket = null; if (!j.renewed) { j.renewed = true; return run(); } }
    if (!e?.say && !e?.code) console.error(e);
    $('err').textContent = e?.say || SAY[e?.code] || 'Something went wrong while Claude was reading.'; $('err').hidden = false; $('stop').hidden = true;
    if (e?.code === 'bad_key') dropKey();
    $('retry').hidden = !j.pages || !site.ready; $('drop').hidden = false;
  }
}
function start(file) {
  if (!file || (job && $('err').hidden)) return;
  job = { file, ctl: new AbortController(), pages: null, steps: [], done: {}, now: new Set() }; run();
}

// ---------- Showing the cited page ----------
async function showPage(n) {
  const doc = pdf?.id === R.id ? pdf.doc : null; shown = n;
  $('pageTitle').textContent = n ? `PDF page ${n}` : 'Page not given'; $('prev').hidden = $('next').hidden = $('canvas').hidden = !doc || !n;
  $('pageMsg').textContent = doc ? '' : R.sample ? 'This is a made-up example, so there is no document behind it.' : 'The app does not keep the PDF after a reload. Open the same file again to see this page; nothing is analysed again.';
  $('reopenBox').hidden = !!doc || !!R.sample;
  if (!$('page').open) $('page').showModal();
  if (!doc || !n) return;
  $('prev').disabled = n <= 1; $('next').disabled = n >= doc.numPages;
  const p = await doc.getPage(n); if (shown !== n) return;
  const vp = p.getViewport({ scale: 1.7 }), off = document.createElement('canvas'); off.width = vp.width; off.height = vp.height;
  await p.render({ canvasContext: off.getContext('2d'), viewport: vp }).promise; if (shown !== n) return;
  const c = $('canvas'); c.width = off.width; c.height = off.height; c.getContext('2d').drawImage(off, 0, 0);
}
for (const id of ['brief', 'swot']) $(id).addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; const x = cites[b.dataset.c]; $('pageQuote').textContent = x.quote ? `“${x.quote}”` : ''; showPage(x.page); });
$('prev').onclick = () => { $('pageQuote').textContent = ''; showPage(shown - 1); };
$('next').onclick = () => { $('pageQuote').textContent = ''; showPage(shown + 1); };
$('reopen').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const r = R; $('pageMsg').textContent = 'Opening the PDF…';
  try { const doc = await openPdf(f); if (R !== r) return;
    if (r.pages && doc.numPages !== r.pages) { $('pageMsg').textContent = `That PDF has ${doc.numPages} pages; this report came from one with ${r.pages}.`; return; }
    pdf = { id: r.id, doc }; showPage(shown);
  } catch (x) { $('pageMsg').textContent = x?.say || 'That file could not be opened.'; }
};
$('close').onclick = () => $('page').close();

// ---------- Controls ----------
$('inputs').addEventListener('submit', e => e.preventDefault());
$('inputs').addEventListener('input', e => { const k = e.target.id.slice(3); if (R.sample) R = { ...R, inputs: { ...R.inputs } }; R.inputs[k] = k === 'basis' ? e.target.value : Core.num(e.target.value); markEmpty(); drawCalc(); save(); });
$('reset').onclick = () => { if (R.sample) R = SAMPLE; else R.inputs = { ...R.orig }; draw(); save(); };
$('file').onchange = e => { start(e.target.files[0]); e.target.value = ''; };
for (const t of ['dragover', 'drop', 'dragleave']) addEventListener(t, e => { e.preventDefault(); $('drop').classList.toggle('over', t === 'dragover'); if (t === 'drop') start(e.dataTransfer.files[0]); });
const release = () => { if (job?.ticket) Backend.cancel(job.ticket); };
addEventListener('pagehide', release);
$('stop').onclick = () => { release(); job?.ctl.abort(); if (job && !job.pages) $('workTitle').textContent = 'Stopping'; };
$('retry').onclick = () => { job.ctl = new AbortController(); run(); };
$('past').onchange = e => { R = saved.find(x => x.id === e.target.value) || SAMPLE; $('findNote').hidden = true; draw(); showFind(); };
$('copy').onclick = async () => { try { await navigator.clipboard.writeText(asText()); $('copy').textContent = 'Copied'; } catch { $('copy').textContent = 'Copy was blocked'; } setTimeout(() => $('copy').textContent = 'Copy report as text', 2000); };
$('del').onclick = () => { if ($('del').dataset.sure !== R.id) { $('del').dataset.sure = R.id; $('del').textContent = 'Press again to delete'; return; }
  if (BUILT_IN.some(b => b.id === R.id)) try { localStorage.setItem(hideKey(R.id), '1'); } catch {}
  saved = saved.filter(x => x.id !== R.id); try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch {} $('del').textContent = 'Delete this report'; R = saved[0] || SAMPLE; draw(); showFind(); };
const showFind = () => { $('find').hidden = !site.ready || !!R.sample; };
$('find').onclick = async () => {
  const r = R, note = $('findNote'); $('find').disabled = true; note.hidden = false; note.textContent = 'Searching for the announced price band…';
  try {
    const o = (await post('step', { job: (await post('start', { kind: 'search' })).job, step: 'online', company: r.d.company, docType: r.d.docType })).result; if (R !== r) return;
    const lo = Core.num(o.priceLow), hi = Core.num(o.priceHigh), am = Core.num(o.freshAmountCrore), mp = Core.num(o.marketPrice);
    note.textContent = `${o.status || ''} ${hi ? 'The price fields now hold this band. Check it against the link before relying on it.' : 'No official price band was found, so nothing was changed.'} `;
    for (const s of (Array.isArray(o.sources) ? o.sources : []).slice(0, 4)) if (/^https:\/\//.test(s?.url)) { const a = document.createElement('a'); a.href = s.url; a.textContent = s.title || s.url; a.style.marginRight = '14px'; note.append(a); }
    if (mp > 0) { r.inputs.cmp = mp; note.append(` Market price ${rs(mp)}${o.marketPriceDate ? ', ' + o.marketPriceDate : ''}.`); save(); drawInputs(); drawCalc(); }
    if (hi > 0) { r.inputs.priceLow = lo; r.inputs.priceHigh = hi; if (am > 0 && r.inputs.freshAmt === null) r.inputs.freshAmt = am; save(); drawInputs(); drawCalc(); }
  } catch (e) { if (e?.code === 'bad_key') dropKey(); note.textContent = SAY[e?.code] || 'The search did not finish. You can type the price band in yourself.'; }
  finally { $('find').disabled = false; }
};
if (saved.length) R = saved[0];
draw();
async function checkSite() { try { site = await Backend.status(); } catch {} showFind(); if (site.ready && !site.room) $('dropText').textContent = SAY.site_limit; }
// With no server set in config.js, each visitor adds their own API key.
const showKey = () => {
  if (!Backend.ownKey) return;
  $('keyBox').hidden = false;
  $('keyState').textContent = site.ready ? 'Your API key is saved in this tab only and is forgotten when you close it.' : 'Analysing a PDF needs your own Anthropic API key. It stays in this tab and is sent only to Anthropic. The reports already here need no key.';
  $('key').hidden = $('keySave').hidden = site.ready; $('keyDrop').hidden = !site.ready;
};
const dropKey = () => { Backend.setKey(''); site = { ...site, ready: false }; showKey(); showFind(); };
if (Backend.ownKey) $('route').textContent = 'the pages needed for the analysis go from your browser straight to Claude, made by Anthropic, using your API key. Anthropic may keep them for up to 30 days.';
$('keyDrop').onclick = dropKey;
$('keyBox').onsubmit = async e => {
  e.preventDefault(); const k = $('key').value.trim(); if (!k) return;
  Backend.setKey(k); $('key').value = ''; await checkSite(); showKey();
  if (job && !$('err').hidden) { job.ctl = new AbortController(); run(); }
};
checkSite().then(showKey);
}
