const DATA = (function(){
  const M = (window.DKSJ && window.DKSJ.meta) || null;
  const S = (window.DKSJ && window.DKSJ.sectors) || {};
  if (!M) return null;
  const companies = [];
  M.sectors.forEach(s => { (S[s.slug] || []).forEach(c => companies.push(c)); });
  return { companies: companies, groups: M.groups, families: M.families,
           counts: M.counts, n_changed: M.n_changed, n_memo: M.n_memo,
           net_up: M.net_up, net_down: M.net_down, total: M.total };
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
const state = { calls: new Set(), changed: false, memo: false, sector: "All",
                conv: "All", sort: "ret", q: "", open: {}, more: {}, sel: null };
const GROUP_NOUN = (DATA.families && DATA.families.length) ? "category" : "sector";

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[ch]));
const fmtN = n => n.toLocaleString("en-US");
const cap1 = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : "";

function pass(c){
  if (state.calls.size && !state.calls.has(c.call)) return false;
  if (state.changed && !c.changed) return false;
  if (state.memo && !c.memo) return false;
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
function strip(c, big){
  if (!c.ribbon || !c.ribbon.length) return "";
  const w = big ? 9 : 6, h = big ? 14 : 10;
  const cells = c.ribbon.map(b => `<i style="width: ${w}px; height: ${h}px; border-radius: 2px; background: ${BANDC[b] || "#D5DAE3"}; display: block"></i>`).join("");
  const label = "Monthly trend, oldest to newest: " + c.ribbon.map(b => BANDW[b] || b).join(", ");
  return `<span role="img" aria-label="${esc(label)}" title="${esc(label)}" style="display: inline-flex; gap: 1.5px">${cells}</span>`;
}
function rowHTML(c){
  return `<tr class="${state.sel === c.t ? "sel" : ""}">
  <th scope="row"><button class="co" data-t="${esc(c.t)}" style="display: flex; flex-direction: column; justify-content: center; gap: 2px; width: 100%; min-height: 44px; padding: 0; background: none; border: 0; cursor: pointer; text-align: left"><span class="el" style="max-width: 100%"><strong style="font-weight: 600">${esc(c.t)}</strong> ${esc(c.name)}${c.memo ? ' <span class="tag">Memo</span>' : ""}</span><span class="mu el" style="font-size: 12px; max-width: 100%">${esc(c.ind)}</span></button></th>
  <td><div style="display: flex; align-items: center; gap: 8px"><span class="pd ${RCLS[c.r]}"></span><span style="font-weight: 500">${esc(c.call)}</span></div><div class="mu" style="font-size: 12px; padding-left: 18px; white-space: nowrap">${esc(c.chg)}</div>${c.conv ? `<div class="mu" style="font-size: 11px; padding-left: 18px; white-space: nowrap">${esc(cap1(c.conv))} conviction</div>` : ""}<div class="el" title="${esc(c.why)}" style="font-size: 11px; color: #5B6475; padding-left: 18px; max-width: 100%">${esc(c.why)}</div></td>
  <td>${tape(c)}</td>
  <td class="num" style="text-align: right">${esc(c.price_s)}</td>
  <td class="num" style="text-align: right; font-weight: 500">${esc(c.ret_s)}</td>
  <td class="num" style="text-align: right">${esc(c.bb_s)}</td>
  <td class="num" style="text-align: right">${esc(c.metric_s)}</td>
  <td><div>${strip(c)}</div><div style="font-size: 12px">${esc(c.trend)}</div></td></tr>`;
}
function render(){
  // distribution bar + call chips
  $("distbar").innerHTML = CALLS.map(call => {
    const r = rankOf(call);
    return `<span class="${RCLS[r]}" style="flex: ${DATA.counts[call]} 1 0"></span>`;
  }).join("");
  $("callchips").innerHTML = CALLS.map(call => {
    const r = rankOf(call), on = state.calls.has(call);
    return `<button class="chip${on ? " on" : ""}" data-call="${esc(call)}" aria-pressed="${on}"><span class="pd ${RCLS[r]}"></span><span>${esc(call)}</span><span class="num" style="opacity: 0.72">${fmtN(DATA.counts[call])}</span></button>`;
  }).join("");
  $("chipMemo").className = "chip" + (state.memo ? " on" : "");
  $("chipMemo").setAttribute("aria-pressed", state.memo);

  let shown = 0, html = "", lastFam = null;
  const anyFilter = state.calls.size > 0 || state.changed || state.memo ||
    state.conv !== "All" || !!state.q || state.sector !== "All";
  DATA.groups.forEach(g => {
    const sec = g.name;
    if (state.sector !== "All" && state.sector !== sec) return;
    const all = DATA.companies.filter(c => c.sec === sec);
    const list = sorted(all.filter(pass));
    shown += list.length;
    // With any filter/search active, a group with no matching rows is
    // omitted entirely — and since the family heading below is emitted
    // lazily with the first visible group of its family, a family whose
    // groups are all omitted gets no heading either. With no filter
    // active every group renders as before.
    if (anyFilter && !list.length) return;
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
        <th scope="col" style="width: 23%">Company</th><th scope="col" style="width: 15%">Call</th>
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
  $("shownCt").textContent = fmtN(shown) + " of " + fmtN(DATA.total) + " shown";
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
function openPanel(t){
  const c = byT[t]; if (!c) return;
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
  $("panel").innerHTML = `
  <div style="display: flex; flex-direction: column; gap: 4px">
    <div style="display: flex; align-items: flex-start; gap: 10px">
      <p class="mu" style="margin: 0; font-size: 12px; flex: 1">${esc(c.ind)} · ${esc(c.sec)}${c.fam ? " · " + esc(c.fam) : ""}</p>
      <button id="pclose" aria-label="Close" style="background: none; border: 0; cursor: pointer; font-size: 20px; line-height: 1; color: #5B6475; padding: 4px">×</button>
    </div>
    <h2 style="font-size: 22px; line-height: 1.2; font-weight: 600">${esc(c.name)} <span class="mu" style="font-weight: 500">${esc(c.t)}</span></h2>
  </div>
  <div style="display: flex; align-items: center; gap: 10px; padding: 12px 14px; background: #F7F8FA; border-radius: 10px">
    <span class="${RCLS[c.r]}" style="width: 14px; height: 14px; border-radius: 50%; flex: none"></span>
    <span style="font-weight: 600; font-size: 16px">${esc(c.call)}</span>
    <span class="mu" style="font-size: 13px">${esc(c.chg)}${c.conv ? " · " + esc(cap1(c.conv)) + " conviction" : ""}</span>
  </div>
  <div style="border: 1px solid #E3E6EC; border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 6px">
    <h3 style="font-size: 13px; font-weight: 600">Why this call</h3>
    <p style="margin: 0; font-size: 13.5px; line-height: 1.55; color: #1F2937">${esc(c.why)}</p>
    ${whyNums ? `<p class="mu" style="margin: 0; font-size: 12px">${esc(whyNums)}</p>` : ""}
  </div>
  <p style="margin: 0; font-size: 14px; line-height: 1.6; color: #1F2937">${esc(c.para)}</p>
  <p class="mu" style="margin: 0; font-size: 12px">From the Dec 9, 2026 sweep</p>
  ${c.memo ? `<a class="memocard" href="${esc(c.memo.href)}"><span style="font-size: 12px; color: #3340B8; font-weight: 600">Investment memo · ${esc(c.memo.date)}</span><span style="color: #111827; font-weight: 500">${esc(c.memo.title)}</span><span style="font-size: 13px">Read the full memo</span></a>` : ""}
  <div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px 12px; padding: 4px 0">
    <div><div class="mu" style="font-size: 12px">Price</div><div class="num" style="font-weight: 500">${esc(c.price_s)}</div></div>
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
$("hdrTotal").textContent = fmtN(DATA.total);
$("ctMemo").textContent = DATA.n_memo;
render();
