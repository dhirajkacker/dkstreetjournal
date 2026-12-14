const DATA = (function(){
  const M = (window.DKSJ && window.DKSJ.meta) || null;
  const S = (window.DKSJ && window.DKSJ.sectors) || {};
  if (!M) return null;
  const companies = [];
  M.sectors.forEach(s => { (S[s.slug] || []).forEach(c => companies.push(c)); });
  return { companies: companies, groups: M.groups, families: M.families,
           counts: M.counts, n_changed: M.n_changed, n_memo: M.n_memo,
           net_up: M.net_up, net_down: M.net_down, total: M.total,
           agents: M.agents || [], hurdles: M.hurdles || null,
           hurdle_default: M.hurdle_default, counts_h: M.counts_h || null };
})();
if (!DATA){
  document.getElementById("ledger").innerHTML =
    '<p class="mu" style="padding: 16px 2px">Company data could not be loaded. ' +
    'If you opened this file directly, keep the data folder beside index.html.</p>';
  throw new Error("DKSJ data shards did not load");
}
const CALLS = ["BUY","WATCH FOR BUY","UNSURE","WATCH FOR SELL","SELL NOW"];
const RCLS = {5:"r5",4:"r4",3:"r3",2:"r2",1:"r1"};
const byT = {}; DATA.companies.forEach(c => byT[c.t] = c);
const MULTI = DATA.agents.length > 1;
const AGENT_NAME = {}; DATA.agents.forEach(a => AGENT_NAME[a.id] = a.name);
const state = { calls: new Set(), changed: false, memo: false, sector: "All",
                conv: "All", sort: "ret", q: "", open: {}, more: {}, sel: null,
                agent: "all", hurdle: DATA.hurdle_default };
const GROUP_NOUN = (DATA.families && DATA.families.length) ? "category" : "sector";

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[ch]));
const fmtN = n => n.toLocaleString("en-US");
const cap1 = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : "";

// ---- agent views ------------------------------------------------------
// A row carries `views` (one per covering agent) when published by the
// multi-agent server. With one agent selected the ledger behaves exactly as
// a single-agent ledger built from that agent's view; with "all agents" the
// headline is the row's own fields (the median call) and a call filter
// matches when ANY agent holds that call.
function viewsOf(c){ return c.views || []; }
function viewFor(c, agent){ return viewsOf(c).find(v => v.agent === agent) || null; }
function asAgent(c){
  if (state.agent === "all") return c;
  const v = viewFor(c, state.agent);
  if (!v) return null;
  return Object.assign({}, c, v, {views: c.views});
}
// ---- the hurdle ladder ------------------------------------------------
// When an agent sends its call at each hurdle (10/15/20/25% a year), rows
// and views carry `hz` and the reader's hurdle re-states every call: the
// view takes its rung's call and buy-below, the tape and "Upgraded / Cut"
// are read at that hurdle, and the headline is the median AT that hurdle
// (`c.hz[h].agent` names the view it came from). A view without a ladder
// shows its one call at every hurdle (`single`).
const LADDER = !!(DATA.hurdles && DATA.hurdles.length);
function histAt(hist){
  const out = [];
  (hist || []).forEach(e => {
    const call = e.hz && e.hz[state.hurdle] ? e.hz[state.hurdle] : e.call;
    if (out.length && out[out.length - 1].call === call) return;
    out.push(Object.assign({}, e, {call: call, r: rankOf(call)}));
  });
  return out;
}
function changeOf(hist){
  if (hist.length < 2) return {changed: false, chg: "No change"};
  const p = hist[hist.length - 2].call, n = hist[hist.length - 1].call;
  return {changed: true, chg: (rankOf(n) > rankOf(p) ? "Upgraded from " : "Cut from ") + p};
}
function viewAt(v){
  const rung = v.hz ? v.hz[state.hurdle] : null;
  const hist = histAt(v.hist);
  return Object.assign({}, v, rung || {}, {hist: hist, single: !v.hz}, changeOf(hist));
}
function atHurdle(c){
  if (!LADDER || !c.hz) return c;
  const views = viewsOf(c).map(viewAt);
  const pick = c.hz[state.hurdle] || {};
  const head = views.find(v => v.agent === pick.agent) || views[0];
  const ranks = views.map(v => v.r);
  return Object.assign({}, c, head, {views: views, hz: c.hz,
    cons: {n: views.length, split: Math.max.apply(null, ranks) - Math.min.apply(null, ranks) >= 2}});
}
function companiesNow(){
  const base = LADDER ? DATA.companies.map(atHurdle) : DATA.companies;
  if (state.agent === "all") return base;
  return base.map(asAgent).filter(Boolean);
}
function countsNow(){
  const h = LADDER ? String(state.hurdle) : null;
  if (state.agent === "all") return h && DATA.counts_h && DATA.counts_h[h] ? DATA.counts_h[h] : DATA.counts;
  const a = DATA.agents.find(x => x.id === state.agent);
  if (!a) return DATA.counts;
  return h && a.counts_h && a.counts_h[h] ? a.counts_h[h] : a.counts;
}
function ladderTable(v){
  // One agent's call at every hurdle, the reader's hurdle highlighted.
  if (!LADDER) return "";
  if (!v || !v.hz) return v ? `<p class="mu" style="margin: 0; font-size: 12px">${esc(v.aname || "This agent")} made one call for every hurdle.</p>` : "";
  const rows = DATA.hurdles.map(h => {
    const r = v.hz[h] || {}, on = String(h) === String(state.hurdle);
    return `<tr${on ? ' style="background: #EEF0FB"' : ""}><th scope="row" style="font-size: 12px">${h}% a year${on ? " ◀" : ""}</th><td><div style="display: flex; align-items: center; gap: 6px; font-size: 12px"><span class="pd ${RCLS[r.r]}"></span><span>${esc(r.call)}</span></div></td><td class="num" style="text-align: right; font-size: 12px">${esc(r.bb_s || "—")}</td></tr>`;
  }).join("");
  return `<table class="t"><thead><tr><th scope="col" style="font-size: 12px">Hurdle</th><th scope="col" style="font-size: 12px">Call</th><th scope="col" style="font-size: 12px; text-align: right">Buy below</th></tr></thead><tbody>${rows}</tbody></table>`;
}
function callsOf(c){
  if (state.agent === "all" && viewsOf(c).length) return viewsOf(c).map(v => v.call);
  return [c.call];
}

function pass(c){
  if (state.calls.size && !callsOf(c).some(call => state.calls.has(call))) return false;
  if (state.changed && !c.changed) return false;
  if (state.memo && !(c.memo || c.memos || viewsOf(c).some(v => v.memo))) return false;
  if (state.conv !== "All" && c.conv !== state.conv) return false;
  if (state.q){
    const q = state.q.toLowerCase();
    if (c.t.toLowerCase().indexOf(q) < 0 && c.name.toLowerCase().indexOf(q) < 0) return false;
  }
  return true;
}
function sorted(list){
  const l = list.slice();
  if (state.sort === "ret") l.sort((a,b) => (b.ret == null ? -1e9 : b.ret) - (a.ret == null ? -1e9 : a.ret));
  else if (state.sort === "name") l.sort((a,b) => a.name < b.name ? -1 : 1);
  else if (state.sort === "price") l.sort((a,b) => (b.price || 0) - (a.price || 0));
  return l;
}
function tape(c){
  const dots = c.hist.map((h,i) =>
    `<span class="d ${RCLS[h.r || rankOf(h.call)]}${i === c.hist.length-1 ? " now" : ""}" title="${esc(h.date)} · ${esc(h.call)}"></span>`).join("");
  const label = "Call history: " + c.hist.map(h => h.call + " (" + h.date + ")").join(", then ");
  return `<div class="tape" role="img" aria-label="${esc(label)}">${dots}</div>`;
}
function rankOf(call){ return 5 - CALLS.indexOf(call); }
const BANDC = {strong_bull:"#0B6E4F", mild_bull:"#5DBB9B", neutral:"#D5DAE3", mild_bear:"#F2A873", strong_bear:"#BF3A2B"};
const BANDW = {strong_bull:"Strong bull", mild_bull:"Mild bull", neutral:"Neutral", mild_bear:"Mild bear", strong_bear:"Strong bear"};
const POLC = {good:"#0B6E4F", neutral:"#9A6A12", bad:"#BF3A2B", na:"#5B6475"};
function strip(c, big){
  if (!c.ribbon || !c.ribbon.length) return "";
  const w = big ? 9 : 6, h = big ? 14 : 10;
  const cells = c.ribbon.map(b => `<i style="width: ${w}px; height: ${h}px; border-radius: 2px; background: ${BANDC[b] || "#D5DAE3"}; display: block"></i>`).join("");
  const label = "Monthly trend, oldest to newest: " + c.ribbon.map(b => BANDW[b] || b).join(", ");
  return `<span role="img" aria-label="${esc(label)}" title="${esc(label)}" style="display: inline-flex; gap: 1.5px">${cells}</span>`;
}
function agentStrip(c){
  // All-agents view only: one dot per covering agent, in call colour.
  if (!MULTI || state.agent !== "all") return "";
  const vs = viewsOf(c);
  if (!vs.length) return "";
  const dots = vs.map(v => `<span class="pd ${RCLS[v.r]}" title="${esc(v.aname)} · ${esc(v.call)}"></span>`).join("");
  const label = vs.map(v => v.aname + ": " + v.call).join("; ");
  const badge = vs.length > 1
    ? `<span class="tag" style="margin-left: 6px">${vs.length} agents${c.cons && c.cons.split ? " · split" : ""}</span>`
    : `<span class="mu" style="font-size: 11px; margin-left: 6px">${esc(vs[0].aname)}</span>`;
  return `<div role="img" aria-label="${esc(label)}" style="display: flex; align-items: center; gap: 3px; padding-left: 18px; margin-top: 2px">${dots}${badge}</div>`;
}
// The row's price is the server's latest close (row.val), so it can be read
// against the buy-below beside it; the market cap sits under it, and the
// price the call was made at when that differs (owner, 2026-12-13).
function priceCell(c){
  const v = c.val;
  if (!v || !v.price_s) return esc(c.price_s);
  const lines = [`<div style="font-weight: 500">${esc(v.price_s)}</div>`];
  if (v.cap_s) lines.push(`<div class="mu" style="font-size: 11px; white-space: nowrap">Mkt cap ${esc(v.cap_s)}</div>`);
  if (c.price_s && c.price_s !== v.price_s) lines.push(`<div class="mu" style="font-size: 11px; white-space: nowrap">${esc(c.price_s)} at the call</div>`);
  return lines.join("");
}
function rowHTML(c){
  return `<tr class="${state.sel === c.t ? "sel" : ""}">
  <th scope="row"><button class="co" data-t="${esc(c.t)}" style="display: flex; flex-direction: column; justify-content: center; gap: 2px; width: 100%; min-height: 44px; padding: 0; background: none; border: 0; cursor: pointer; text-align: left"><span class="el" style="max-width: 100%"><strong style="font-weight: 600">${esc(c.t)}</strong> ${esc(c.name)}${c.memos ? ` <span class="tag">${c.memos.length} memos</span>` : ((c.memo || viewsOf(c).some(v => v.memo)) ? ' <span class="tag">Memo</span>' : "")}</span><span class="mu el" style="font-size: 12px; max-width: 100%">${esc(c.ind)}</span></button></th>
  <td><div style="display: flex; align-items: center; gap: 8px"><span class="pd ${RCLS[c.r]}"></span><span style="font-weight: 500">${esc(c.call)}</span></div>${LADDER && c.single ? '<div class="mu" style="font-size: 11px; padding-left: 18px">one call, every hurdle</div>' : ""}${agentStrip(c)}<div class="mu" style="font-size: 12px; padding-left: 18px; white-space: nowrap">${esc(c.chg)}</div>${c.conv ? `<div class="mu" style="font-size: 11px; padding-left: 18px; white-space: nowrap">${esc(cap1(c.conv))} conviction</div>` : ""}<div class="el" title="${esc(c.why)}" style="font-size: 11px; color: #5B6475; padding-left: 18px; max-width: 100%">${esc(c.why)}</div></td>
  <td>${tape(c)}</td>
  <td class="num" style="text-align: right">${priceCell(c)}</td>
  <td class="num" style="text-align: right; font-weight: 500">${esc(c.ret_s)}</td>
  <td class="num" style="text-align: right">${esc(c.bb_s)}</td>
  <td class="num" style="text-align: right">${esc(c.metric_s)}</td>
  <td><div>${strip(c)}</div><div style="font-size: 12px">${esc(c.trend)}</div></td></tr>`;
}
function render(){
  const counts = countsNow();
  const comps = companiesNow();
  // distribution bar + call chips
  $("distbar").innerHTML = CALLS.map(call => {
    const r = rankOf(call);
    return `<span class="${RCLS[r]}" style="flex: ${counts[call]} 1 0"></span>`;
  }).join("");
  $("callchips").innerHTML = CALLS.map(call => {
    const r = rankOf(call), on = state.calls.has(call);
    return `<button class="chip${on ? " on" : ""}" data-call="${esc(call)}" aria-pressed="${on}"><span class="pd ${RCLS[r]}"></span><span>${esc(call)}</span><span class="num" style="opacity: 0.72">${fmtN(counts[call])}</span></button>`;
  }).join("");
  $("chipMemo").className = "chip" + (state.memo ? " on" : "");
  $("chipMemo").setAttribute("aria-pressed", state.memo);

  let shown = 0, html = "", lastFam = null;
  const anyFilter = state.calls.size > 0 || state.changed || state.memo ||
    state.conv !== "All" || !!state.q || state.sector !== "All";
  DATA.groups.forEach(g => {
    const sec = g.name;
    if (state.sector !== "All" && state.sector !== sec) return;
    const all = comps.filter(c => c.sec === sec);
    const list = sorted(all.filter(pass));
    shown += list.length;
    // With any filter/search active, a group with no matching rows is
    // omitted entirely — and since the family heading below is emitted
    // lazily with the first visible group of its family, a family whose
    // groups are all omitted gets no heading either. With no filter
    // active every group renders as before.
    if (anyFilter && !list.length) return;
    if (state.agent !== "all" && !all.length) return;
    const open = state.open[sec] !== undefined ? state.open[sec] :
      (anyFilter && list.length > 0);
    if (g.fam && g.fam !== lastFam){
      lastFam = g.fam;
      const fu = DATA.families.find(f => f.name === g.fam);
      const ncat = DATA.groups.filter(x => x.fam === g.fam).length;
      html += `<h2 class="famhead">${esc(g.fam)} <span class="mu" style="font-size: 13px; font-weight: 500">${fmtN(fu ? fu.count : 0)} companies · ${ncat} categories</span></h2>`;
    }
    const stage = state.more[sec] || 0;
    const limit = stage === 0 ? 10 : stage === 1 ? 60 : list.length;
    const dist = CALLS.map(call => {
      const n = list.filter(c => c.call === call).length;
      return n ? `<span class="${RCLS[rankOf(call)]}" style="flex: ${n} 1 0"></span>` : "";
    }).join("");
    const up = list.filter(c => rankOf(c.call) > rankOf(c.hist[0].call) && c.changed).length;
    const down = list.filter(c => rankOf(c.call) < rankOf(c.hist[0].call) && c.changed).length;
    html += `<section class="sectcard">
    <button aria-expanded="${open}" data-sec="${esc(sec)}" class="sechead" style="display: flex; align-items: center; gap: 14px; width: 100%; min-height: 54px; padding: 0 16px; background: none; border: 0; cursor: pointer; text-align: left">
    <svg class="chev${open ? " open" : ""}" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#5B6475" stroke-width="2" aria-hidden="true"><path d="M6 3l5 5-5 5"></path></svg>
    <span style="font-family: Space Grotesk, Inter, sans-serif; font-weight: 600; font-size: 16px; flex: 0 1 300px">${esc(sec)}</span>
    <span class="mu num" style="flex: 0 0 48px; font-size: 13px">${fmtN(list.length)}</span>
    <span aria-hidden="true" style="flex: 1 1 120px; display: flex; gap: 2px; height: 8px; border-radius: 4px; overflow: hidden">${dist}</span>
    <span class="mu num" style="flex: 0 0 190px; font-size: 13px; text-align: right; white-space: nowrap">▲ ${up} upgraded · ▼ ${down} cut</span>
    </button>`;
    if (open){
      if (!list.length){
        html += `<p class="mu" style="margin: 0; padding: 16px; border-top: 1px solid #E8EBF0">Nothing in this ${GROUP_NOUN} matches the filters.</p>`;
      } else {
        html += `<div style="overflow-x: auto; border-top: 1px solid #E8EBF0"><table class="t" style="min-width: 860px"><thead><tr>
        <th scope="col" style="width: 23%">Company</th><th scope="col" style="width: 15%">${LADDER ? "Call at " + state.hurdle + "%" : "Call"}</th>
        <th scope="col" style="width: 11%">History</th><th scope="col" style="width: 9%; text-align: right">Price</th>
        <th scope="col" style="width: 10%; text-align: right">Expected return</th><th scope="col" style="width: 9%; text-align: right">Buy below</th>
        <th scope="col" style="width: 12%; text-align: right">Key metric</th><th scope="col" style="width: 11%">Trend</th></tr></thead><tbody>`
        + list.slice(0, limit).map(rowHTML).join("") + `</tbody></table></div>`;
        if (list.length > limit){
          const next = stage === 0 ? 60 : list.length;
          html += `<button class="morebtn" data-more="${esc(sec)}">Show more of ${esc(sec)} (${fmtN(Math.min(next, list.length))} of ${fmtN(list.length)})</button>`;
        }
      }
    }
    html += `</section>`;
  });
  $("ledger").innerHTML = html;
  const total = state.agent === "all" ? DATA.total : comps.length;
  $("shownCt").textContent = fmtN(shown) + " of " + fmtN(total) + " shown";
  if ($("hdrTotal")) $("hdrTotal").textContent = fmtN(total);
  bindLedger();
}
function bindLedger(){
  document.querySelectorAll("#callchips .chip").forEach(b => b.onclick = () => {
    const call = b.getAttribute("data-call");
    state.calls.has(call) ? state.calls.delete(call) : state.calls.add(call);
    render();
  });
  document.querySelectorAll(".sechead").forEach(b => b.onclick = () => {
    const sec = b.getAttribute("data-sec");
    state.open[sec] = b.getAttribute("aria-expanded") !== "true";
    render();
  });
  document.querySelectorAll(".morebtn").forEach(b => b.onclick = () => {
    const sec = b.getAttribute("data-more");
    state.more[sec] = (state.more[sec] || 0) + 1;
    render();
  });
  document.querySelectorAll(".co").forEach(b => b.onclick = () => openPanel(b.getAttribute("data-t")));
}
function whoSaysWhat(c){
  const vs = viewsOf(c);
  if (!vs.length) return "";
  const lines = vs.map(v => {
    const nums = [v.ret != null ? "Expected return " + v.ret_s : (v.ret_reason ? "Return not computed: " + v.ret_reason : ""),
                  v.bb != null ? "Buy below " + v.bb_s : "",
                  v.metric_s && v.metric_s !== "—" ? v.metric_s : ""].filter(Boolean).join(" · ");
    const assess = v.assess && v.assess.length
      ? `<details style="margin-top: 6px"><summary style="cursor: pointer; font-size: 12px; color: #3340B8">How ${esc(v.aname)} assessed it (${v.assess.length})</summary>
         <table class="t" style="margin-top: 6px"><tbody>${v.assess.map(a =>
           `<tr><th scope="row" style="font-size: 12px; width: 34%">${esc(a.label)}</th><td style="font-size: 12px; width: 18%; font-weight: 600; color: ${POLC[a.pol] || "#111827"}">${esc(a.verdict)}</td><td style="font-size: 12px; color: #374151">${esc(a.evidence)}</td></tr>`).join("")}</tbody></table></details>`
      : "";
    const memo = v.memo && !c.memos ? `<a class="memocard" style="margin-top: 6px" href="${esc(v.memo.href)}"><span style="font-size: 12px; color: #3340B8; font-weight: 600">Investment memo · ${esc(v.memo.date)}</span><span style="color: #111827; font-weight: 500">${esc(v.memo.title)}</span></a>` : "";
    return `<div style="border: 1px solid #E3E6EC; border-radius: 10px; padding: 10px 12px">
      <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap"><span class="pd ${RCLS[v.r]}"></span><strong style="font-size: 13px">${esc(v.aname)}</strong><span style="font-weight: 600; font-size: 13px">${esc(v.call)}</span>${v.conv ? `<span class="mu" style="font-size: 12px">${esc(cap1(v.conv))} conviction</span>` : ""}<span class="mu" style="font-size: 12px; margin-left: auto">as of ${esc(v.asof)}</span></div>
      <p style="margin: 6px 0 0; font-size: 13px; line-height: 1.5">${esc(v.why)}</p>
      ${nums ? `<p class="mu" style="margin: 4px 0 0; font-size: 12px">${esc(nums)}</p>` : ""}
      ${v.hist && v.hist.length > 1 ? `<div style="margin-top: 6px">${tape(v)}</div>` : ""}
      ${LADDER ? `<div style="margin-top: 6px">${ladderTable(v)}</div>` : ""}
      ${assess}${memo}</div>`;
  }).join("");
  return `<div style="display: flex; flex-direction: column; gap: 8px"><h3 style="font-size: 13px; font-weight: 600">Who says what</h3>${lines}</div>`;
}
// Every memo on the company, from every agent, newest first. Rows carry
// `memos` only when there is more than one; a single memo keeps the card.
function memoList(c){
  if (!c.memos) return "";
  const items = c.memos.map(m => `<a class="memocard" href="${esc(m.href)}"><span style="font-size: 12px; color: #3340B8; font-weight: 600">${esc(m.aname)} · ${esc(m.date)}${m.earlier ? ' <span class="mu" style="font-weight: 400">(earlier)</span>' : ""}${m.n > 1 ? ` <span class="mu" style="font-weight: 400">· covers ${m.n} companies</span>` : ""}</span><span style="color: #111827; font-weight: 500">${esc(m.title)}</span></a>`).join("");
  return `<div style="display: flex; flex-direction: column; gap: 8px"><h3 style="font-size: 13px; font-weight: 600">Investment memos (${c.memos.length})</h3>${items}<a href="memos/index.html" style="font-size: 12px; color: #3340B8">All memos →</a></div>`;
}
// The server's own close, market cap and multiples (row.val), the same
// for every agent; absent rows render nothing.
function valStrip(v){
  if (!v) return "";
  const items = (v.items || []).map(([k, x]) => `<div><div class="mu" style="font-size: 11px">${esc(k)}</div><div class="num" style="font-weight: 500; font-size: 13px">${esc(x)}</div></div>`).join("");
  return `<div style="display: flex; flex-direction: column; gap: 8px; margin-top: 4px">
    <p style="margin: 0; font-size: 14px"><span class="num" style="font-weight: 600">${esc(v.price_s)}</span> <span class="mu" style="font-size: 12px">close ${esc(v.asof)}</span>${v.cap_s ? ` <span class="mu" style="font-size: 12px">·</span> <span style="font-size: 13px">Market cap <span class="num" style="font-weight: 600">${esc(v.cap_s)}</span></span>` : ""}</p>
    ${items ? `<div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 8px 12px">${items}</div>` : ""}
  </div>`;
}
function openPanel(t){
  const base = byT[t] ? atHurdle(byT[t]) : null; if (!base) return;
  const c = asAgent(base) || base;
  state.sel = t;
  const histRows = c.hist.slice().reverse().map((h, i) => {
    const isCurrent = i === 0;
    return `<tr><th scope="row" style="font-size: 13px">${esc(h.date)}${isCurrent ? ' <span class="mu">(current)</span>' : ""}</th>
    <td><div style="display: flex; align-items: center; gap: 8px; font-size: 13px"><span class="pd ${RCLS[rankOf(h.call)]}"></span><span>${esc(h.call)}</span></div></td>
    <td class="num" style="text-align: right; font-size: 13px">${isCurrent ? esc(c.price_s) : "—"}</td>
    <td style="font-size: 12px; color: #5B6475">${esc(h.evidence)}</td></tr>`;
  }).join("");
  const whyNums = [c.ret != null ? "Expected return " + c.ret_s : "",
                   c.bb != null ? "Buy below " + c.bb_s : "",
                   c.metric_s !== "—" ? c.metric_s : ""].filter(Boolean).join(" · ");
  const multiView = MULTI && state.agent === "all" && viewsOf(base).length;
  const headLabel = multiView ? (viewsOf(base).length > 1 ? `Median of ${viewsOf(base).length} agents` : esc(viewsOf(base)[0].aname))
                              : (c.name && viewsOf(base).length && state.agent !== "all" ? esc(AGENT_NAME[state.agent] || "") : "");
  $("panel").innerHTML = `
  <div style="display: flex; flex-direction: column; gap: 4px">
    <div style="display: flex; align-items: flex-start; gap: 10px">
      <p class="mu" style="margin: 0; font-size: 12px; flex: 1">${esc(c.ind)} · ${esc(c.sec)}${c.fam ? " · " + esc(c.fam) : ""}</p>
      <button id="pclose" aria-label="Close" style="background: none; border: 0; cursor: pointer; font-size: 20px; line-height: 1; color: #5B6475; padding: 4px">×</button>
    </div>
    <h2 style="font-size: 22px; line-height: 1.2; font-weight: 600">${esc(c.name)} <span class="mu" style="font-weight: 500">${esc(c.t)}</span></h2>
    ${valStrip(base.val)}
  </div>
  <div style="display: flex; align-items: center; gap: 10px; padding: 12px 14px; background: #F7F8FA; border-radius: 10px">
    <span class="${RCLS[c.r]}" style="width: 14px; height: 14px; border-radius: 50%; flex: none"></span>
    <span style="font-weight: 600; font-size: 16px">${esc(c.call)}</span>
    <span class="mu" style="font-size: 13px">${esc(c.chg)}${c.conv ? " · " + esc(cap1(c.conv)) + " conviction" : ""}${headLabel ? " · " + headLabel : ""}</span>
  </div>
  ${LADDER ? `<p class="mu" style="margin: 0; font-size: 12px">Calls at the ${esc(state.hurdle)}% hurdle — the yearly return required over three years. Change it with the Hurdle filter.</p>` : ""}
  ${multiView ? whoSaysWhat(base) : ""}
  ${LADDER && !multiView ? ladderTable(state.agent !== "all" ? viewFor(base, state.agent) : viewsOf(base)[0]) : ""}
  ${memoList(base)}
  <div style="border: 1px solid #E3E6EC; border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 6px">
    <h3 style="font-size: 13px; font-weight: 600">Why this call</h3>
    <p style="margin: 0; font-size: 13.5px; line-height: 1.55; color: #1F2937">${esc(c.why)}</p>
    ${whyNums ? `<p class="mu" style="margin: 0; font-size: 12px">${esc(whyNums)}</p>` : ""}
    ${c.ret_reason ? `<p class="mu" style="margin: 0; font-size: 12px">Expected return not computed: ${esc(c.ret_reason)}</p>` : ""}
  </div>
  <p style="margin: 0; font-size: 14px; line-height: 1.6; color: #1F2937">${esc(c.para)}</p>
  ${c.asof ? `<p class="mu" style="margin: 0; font-size: 12px">As of the ${esc(c.asof)} close</p>` : `<p class="mu" style="margin: 0; font-size: 12px">From the Dec 9, 2026 sweep</p>`}
  ${!multiView && c.memo && !base.memos ? `<a class="memocard" href="${esc(c.memo.href)}"><span style="font-size: 12px; color: #3340B8; font-weight: 600">Investment memo · ${esc(c.memo.date)}</span><span style="color: #111827; font-weight: 500">${esc(c.memo.title)}</span><span style="font-size: 13px">Read the full memo</span></a>` : ""}
  ${!multiView && c.assess && c.assess.length ? `<details><summary style="cursor: pointer; font-size: 13px; font-weight: 600">How the call was reached (${c.assess.length})</summary><table class="t" style="margin-top: 6px"><tbody>${c.assess.map(a =>
      `<tr><th scope="row" style="font-size: 12px; width: 34%">${esc(a.label)}</th><td style="font-size: 12px; width: 18%; font-weight: 600; color: ${POLC[a.pol] || "#111827"}">${esc(a.verdict)}</td><td style="font-size: 12px; color: #374151">${esc(a.evidence)}</td></tr>`).join("")}</tbody></table></details>` : ""}
  <div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px 12px; padding: 4px 0">
    <div><div class="mu" style="font-size: 12px">Price at the call</div><div class="num" style="font-weight: 500">${esc(c.price_s)}</div></div>
    <div><div class="mu" style="font-size: 12px">Buy below</div><div class="num" style="font-weight: 500">${esc(c.bb_s)}</div></div>
    <div><div class="mu" style="font-size: 12px">Expected return</div><div class="num" style="font-weight: 500">${esc(c.ret_s)}</div></div>
    <div><div class="mu" style="font-size: 12px">Key metric</div><div class="num" style="font-weight: 500">${esc(c.metric_s)}</div></div>
    <div><div class="mu" style="font-size: 12px">Expected growth</div><div class="num" style="font-weight: 500">${esc(c.growth_s)}</div></div>
    <div><div class="mu" style="font-size: 12px">6m / 12m change</div><div class="num" style="font-weight: 500">${esc(c.c6_s)} / ${esc(c.c1_s)}</div></div>
  </div>
  ${c.ribbon && c.ribbon.length ? `<div><div class="mu" style="font-size: 12px; margin-bottom: 5px">Trend — last 13 months</div>${strip(c, true)}<div style="font-size: 13px; margin-top: 5px">${esc(c.trend)} <span class="mu">(current month)</span></div></div>` : `<div><div class="mu" style="font-size: 12px">Trend</div><div style="font-size: 13px; font-weight: 500">${esc(c.trend)}</div></div>`}
  <h3 style="font-size: 15px; font-weight: 600">Call history</h3>
  <table class="t"><thead><tr><th scope="col" style="width: 22%">Date</th><th scope="col" style="width: 26%">Call</th><th scope="col" style="width: 14%; text-align: right">Price</th><th scope="col">Evidence</th></tr></thead>
  <tbody>${histRows}</tbody></table>
  <p class="mu" style="margin: 0; font-size: 12px; line-height: 1.5">Dots and rows appear only when a call changes — a sweep that holds a call leaves no mark. Prices are recorded at each sweep and do not update in between.</p>`;
  $("panel").classList.add("on");
  $("backdrop").classList.add("on");
  $("pclose").onclick = closePanel;
  render();
}
function closePanel(){
  state.sel = null;
  $("panel").classList.remove("on");
  $("backdrop").classList.remove("on");
  render();
}
function readHash(){
  const m = /(?:^|[#&])agent=([a-z0-9]+)/.exec(location.hash || "");
  const want = m ? m[1] : "all";
  state.agent = (want === "all" || DATA.agents.some(a => a.id === want)) ? want : "all";
  if ($("agentSel")) $("agentSel").value = state.agent;
  if (LADDER){
    const h = /(?:^|[#&])hurdle=(\d+)/.exec(location.hash || "");
    const hv = h ? parseInt(h[1], 10) : DATA.hurdle_default;
    state.hurdle = DATA.hurdles.indexOf(hv) >= 0 ? hv : DATA.hurdle_default;
    if ($("hurdleSel")) $("hurdleSel").value = String(state.hurdle);
  }
}
function writeHash(){
  const parts = [];
  if (state.agent !== "all") parts.push("agent=" + state.agent);
  if (LADDER && state.hurdle !== DATA.hurdle_default) parts.push("hurdle=" + state.hurdle);
  history.replaceState(null, "", parts.length ? "#" + parts.join("&") : location.pathname);
}
$("backdrop").onclick = closePanel;
document.addEventListener("keydown", e => { if (e.key === "Escape") closePanel(); });
$("q").addEventListener("input", e => { state.q = e.target.value.trim(); render(); });
$("chipMemo").onclick = () => { state.memo = !state.memo; render(); };
$("navMemos").addEventListener("click", () => { state.memo = true; render(); });
if (DATA.families && DATA.families.length){
  $("groupLbl").textContent = "Category";
  $("sectorSel").innerHTML = `<option value="All">All categories</option>` +
    DATA.families.map(f => `<optgroup label="${esc(f.name)}">` +
      DATA.groups.filter(g => g.fam === f.name).map(g =>
        `<option value="${esc(g.name)}">${esc(g.name)}</option>`).join("") +
      `</optgroup>`).join("");
} else {
  $("sectorSel").innerHTML = `<option value="All">All sectors</option>` +
    DATA.groups.map(g => `<option value="${esc(g.name)}">${esc(g.name)}</option>`).join("");
}
$("sectorSel").addEventListener("change", e => { state.sector = e.target.value; render(); });
$("convSel").addEventListener("change", e => { state.conv = e.target.value; render(); });
$("sortSel").addEventListener("change", e => { state.sort = e.target.value; render(); });
if ($("agentSel")){
  $("agentSel").innerHTML = `<option value="all">All agents</option>` +
    DATA.agents.map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("");
  $("agentSel").addEventListener("change", e => {
    state.agent = e.target.value;
    writeHash();
    state.open = {}; state.more = {};
    render();
  });
}
if ($("hurdleSel")){
  $("hurdleSel").addEventListener("change", e => {
    state.hurdle = parseInt(e.target.value, 10);
    writeHash();
    if (state.sel) openPanel(state.sel); else render();
  });
}
if ($("agentSel") || $("hurdleSel")){
  window.addEventListener("hashchange", () => { readHash(); render(); });
  readHash();
}
$("hdrTotal").textContent = fmtN(DATA.total);
$("ctMemo").textContent = DATA.n_memo;
render();
