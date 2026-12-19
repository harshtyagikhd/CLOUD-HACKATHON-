const API_BASE = (window.CLOUDWISE_API_URL || "http://localhost:5000").replace(/\/$/, "");
const templates = {
  "college-erp": [12,10,8,7,6,8,18,35,55,70,85,90,78,72,80,95,88,75,60,48,35,25,18,14],
  "food-delivery": [8,6,5,4,4,7,15,25,35,30,28,35,55,70,62,50,45,55,85,100,95,75,40,18],
  "steady": Array(24).fill(40)
};
let lastEstimate = null;
let savedScenarios = [];
const $ = id => document.getElementById(id);
const money = value => "₹" + Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[char]));

function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove("show"), 3200);
}

async function api(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || `Request failed (${response.status})`);
  return data;
}

function showPage(page) {
  const valid = ["dashboard","advisor","scaling","scenarios","how"].includes(page) ? page : "dashboard";
  document.querySelectorAll(".page").forEach(section => section.classList.toggle("active", section.id === `page-${valid}`));
  document.querySelectorAll(".nav-link").forEach(link => link.classList.toggle("active", link.dataset.page === valid));
  $("pageTitle").textContent = ({ dashboard:"Overview", advisor:"Cloud advisor", scaling:"Scaling simulator", scenarios:"Saved scenarios", how:"How we decide" })[valid];
  if (valid === "scenarios") loadScenarios();
  if (valid === "scaling") renderScaling();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
document.querySelectorAll("[data-page]").forEach(link => link.addEventListener("click", event => {
  event.preventDefault(); showPage(link.dataset.page);
}));
document.querySelectorAll("[data-go]").forEach(button => button.addEventListener("click", () => showPage(button.dataset.go)));
$("newScenarioBtn").addEventListener("click", () => showPage("advisor"));

function renderTraffic(values) {
  $("trafficInputs").innerHTML = values.map((value, index) => `
    <label class="traffic-cell"><span>${String(index).padStart(2,"0")}:00</span>
      <input type="number" min="0" max="1000000" step="1" data-hour="${index}" value="${value}" aria-label="Traffic at hour ${index}">
    </label>`).join("");
}
renderTraffic(templates["college-erp"]);
$("template").addEventListener("change", event => {
  if (templates[event.target.value]) renderTraffic(templates[event.target.value]);
});

function getFormPayload() {
  const trafficCurve = [...document.querySelectorAll("[data-hour]")].map(input => Number(input.value));
  return {
    name: $("scenarioName").value.trim(),
    ownerName: "Harsh Tyagi",
    users: Number($("users").value),
    storageGb: Number($("storageGb").value),
    dataOutGb: Number($("dataOutGb").value),
    needsOsControl: $("needsOsControl").checked,
    dataMustStayOnCampus: $("dataMustStayOnCampus").checked,
    trafficCurve
  };
}

function renderCostTable(costs) {
  const cheapest = Math.min(...costs.map(item => item.total));
  return `<div class="panel"><div class="panel-head"><div><span class="eyebrow">30-DAY COST BREAKDOWN</span><h3>Compare your cloud options</h3></div><span class="rate-label">INR · FICTIONAL RATE CARD</span></div>
    <div class="cost-table-wrap"><table class="cost-table"><thead><tr><th>Option</th><th>Compute</th><th>Storage</th><th>Transfer</th><th>Total / month</th></tr></thead><tbody>
    ${costs.map(item => `<tr class="${item.total === cheapest ? "best" : ""}"><td><strong>${escapeHtml(item.name)}</strong><br><small>${escapeHtml(item.detail)}</small></td><td>${money(item.compute)}</td><td>${money(item.storage)}</td><td>${money(item.transfer)}</td><td>${money(item.total)}</td></tr>`).join("")}
    </tbody></table></div><p class="fine-print">On-premise is calculated as server purchase price amortised over 36 months plus monthly power/upkeep. Storage and transfer are shown separately for cloud options.</p></div>`;
}

function renderMixedPlanCard(mixed) {
  if (!mixed) return "";
  return `<div class="panel bonus-panel"><div class="panel-head"><div><span class="eyebrow">BONUS · MIXED PLAN AUTO-OPTIMISER</span><h3>Optimal Reserved + On-Demand IaaS mix</h3></div><span class="rate-label">AUTO-OPTIMISED</span></div>
    <div class="scaling-grid" style="margin-bottom:0">
      <div class="metric-card"><span>Recommended mix</span><strong>${mixed.reservedInstances} Res + ${mixed.maxOnDemandInstances} OD</strong><small>${escapeHtml(mixed.instanceName)} (${mixed.peakInstances} peak)</small></div>
      <div class="metric-card"><span>Monthly mixed total</span><strong>${money(mixed.total)}</strong><small>Compute ${money(mixed.compute)} + storage/transfer</small></div>
      <div class="metric-card"><span>Saved vs On-demand</span><strong>${money(mixed.savedVsOnDemand)}</strong><small>Saved vs pure Reserved: ${money(mixed.savedVsReserved)}</small></div>
    </div></div>`;
}

function svgBreakEvenChart(be) {
  const rows = be.series || [];
  if (!rows.length) return "";
  const width = 900, height = 280, left = 72, right = 24, top = 20, bottom = 44;
  const maxVal = Math.max(1, ...rows.map(r => Math.max(r.onPrem, r.onDemand, r.reserved, r.paas, r.mixed)));
  const x = m => left + ((m - 1) / (rows.length - 1)) * (width - left - right);
  const y = v => height - bottom - (v / maxVal) * (height - top - bottom);
  const path = key => rows.map((r, i) => `${i === 0 ? "M" : "L"} ${x(r.month).toFixed(1)} ${y(r[key]).toFixed(1)}`).join(" ");
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(f => {
    const val = Math.round(maxVal * f);
    const label = val >= 100000 ? `₹${(val / 100000).toFixed(1)}L` : `₹${Math.round(val / 1000)}k`;
    return `<line x1="${left}" y1="${y(val)}" x2="${width - right}" y2="${y(val)}" stroke="#edf0f5"/><text x="${left - 10}" y="${y(val) + 4}" text-anchor="end" fill="#9aa4b3" font-size="10">${label}</text>`;
  }).join("");
  const xTicks = [1, 6, 12, 18, 24, 30, 36, 42, 48].filter(m => m <= rows.length).map(m =>
    `<text x="${x(m)}" y="${height - 15}" text-anchor="middle" fill="#9aa4b3" font-size="10">M${m}</text>`
  ).join("");
  const markers = [
    ["onDemandIaas", "onDemand", "#ef4444"],
    ["reservedIaas", "reserved", "#f59e0b"],
    ["mixedIaas", "mixed", "#6957e8"],
    ["paas", "paas", "#20a77a"]
  ].map(([bKey, sKey, color]) => {
    const bm = be.breakEvenMonths?.[bKey];
    if (!bm) return "";
    const row = rows[bm - 1];
    return `<circle cx="${x(bm)}" cy="${y(row[sKey])}" r="5" fill="${color}" stroke="#fff" stroke-width="2"/>`;
  }).join("");
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="48-month break-even chart">${yTicks}${xTicks}
    <path d="${path("onPrem")}" fill="none" stroke="#18243a" stroke-width="3" stroke-linecap="round"/>
    <path d="${path("onDemand")}" fill="none" stroke="#ef4444" stroke-width="2.2" stroke-dasharray="6 4"/>
    <path d="${path("reserved")}" fill="none" stroke="#f59e0b" stroke-width="2.2" stroke-dasharray="4 4"/>
    <path d="${path("mixed")}" fill="none" stroke="#6957e8" stroke-width="2.5"/>
    <path d="${path("paas")}" fill="none" stroke="#20a77a" stroke-width="2.5"/>${markers}
  </svg>`;
}

function renderBreakEvenPanel(be) {
  if (!be) return "";
  const m = be.breakEvenMonths || {};
  const fmt = val => val ? `Month ${val}` : `> ${be.horizonMonths} mos`;
  return `<div class="panel bonus-panel"><div class="panel-head"><div><span class="eyebrow">BONUS · 48-MONTH BREAK-EVEN ANALYSIS</span><h3>When does on-premise beat cloud?</h3></div><span class="rate-label">₹2.4L UPFRONT + ₹3k/MO</span></div>
    <div class="breach-list" style="margin-bottom:10px">
      <span class="info-chip">vs On-demand IaaS: <strong>${fmt(m.onDemandIaas)}</strong></span>
      <span class="info-chip">vs Reserved IaaS: <strong>${fmt(m.reservedIaas)}</strong></span>
      <span class="info-chip">vs Mixed IaaS: <strong>${fmt(m.mixedIaas)}</strong></span>
      <span class="info-chip">vs Elastic PaaS: <strong>${fmt(m.paas)}</strong></span>
    </div>
    <div class="chart-legend"><span><i class="legend-dot" style="background:#18243a"></i>On-premise</span><span><i class="legend-dot" style="background:#ef4444"></i>On-demand IaaS</span><span><i class="legend-dot" style="background:#f59e0b"></i>Reserved IaaS</span><span><i class="legend-dot" style="background:#6957e8"></i>Mixed IaaS</span><span><i class="legend-dot" style="background:#20a77a"></i>Elastic PaaS</span></div>
    <div class="chart-wrap">${svgBreakEvenChart(be)}</div>
  </div>`;
}

function exportPdfReport() {
  if (!lastEstimate) return toast("Generate an estimate first.");
  const e = lastEstimate;
  const r = e.recommendation;
  const be = e.breakEven?.breakEvenMonths || {};
  const mixed = e.mixedPlan;
  const s = e.scaling;
  const win = window.open("", "_blank", "width=960,height=780");
  if (!win) return toast("Pop-up blocked. Allow pop-ups to export PDF.");
  win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>CloudWise Report - ${escapeHtml(e.input.name)}</title>
  <style>
    body{font-family:"Segoe UI",Arial,sans-serif;color:#18243a;margin:32px;line-height:1.45}
    .hdr{display:flex;justify-content:space-between;border-bottom:2px solid #6957e8;padding-bottom:14px;margin-bottom:20px}
    .hdr h1{margin:0;color:#29284f;font-size:24px}.muted{color:#64748b;font-size:12px}
    .banner{background:#f0efff;border:1px solid #d9d4ff;border-radius:10px;padding:14px 18px;margin-bottom:18px}
    .banner h2{margin:0 0 6px;font-size:18px;color:#4f3ec9}
    h3{margin:20px 0 8px;font-size:15px;color:#29284f}
    table{width:100%;border-collapse:collapse;font-size:12px}
    th,td{border:1px solid #e2e8f0;padding:8px;text-align:right}
    th:first-child,td:first-child{text-align:left}th{background:#f8fafc}
    tr.best td{background:#f0efff;font-weight:700}
    .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:10px 0}
    .box{border:1px solid #e2e8f0;border-radius:8px;padding:10px}
    .box small{display:block;color:#64748b;font-size:10px}.box strong{font-size:15px}
    @media print{.no-print{display:none}}
  </style></head><body>
    <div class="hdr"><div><h1>CloudWise — Scenario Report</h1><div class="muted">${escapeHtml(e.input.name)} · Generated ${new Date().toLocaleString("en-IN")}</div></div><div class="muted" style="text-align:right">Harsh Tyagi · Roll No: 2500320100534<br>ABES Engineering College · 25VA302</div></div>
    <div class="banner"><h2>${escapeHtml(r.serviceModel)} · ${escapeHtml(r.deploymentModel)}</h2><div class="muted">${escapeHtml(r.serviceReason)} ${escapeHtml(r.deploymentReason)}</div></div>
    <div class="grid">
      <div class="box"><small>Users / Storage / Transfer</small><strong>${e.input.users} / ${e.input.storageGb} GB / ${e.input.dataOutGb} GB</strong></div>
      <div class="box"><small>Peak Traffic / Cheapest Option</small><strong>${e.peakRequestsPerSecond} req/s · ${escapeHtml(e.cheapestOption)}</strong></div>
      <div class="box"><small>Mixed IaaS Auto-Plan</small><strong>${mixed ? `${mixed.reservedInstances} Res + ${mixed.maxOnDemandInstances} OD (${money(mixed.total)}/mo)` : "N/A"}</strong></div>
    </div>
    <h3>Monthly Cost Comparison (ABES Cloud Rate Card, INR)</h3>
    <table><thead><tr><th>Option</th><th>Compute</th><th>Storage</th><th>Transfer</th><th>Total / mo</th></tr></thead><tbody>
    ${e.costs.map(c => `<tr class="${c.name === e.cheapestOption ? "best" : ""}"><td>${escapeHtml(c.name)}</td><td>${money(c.compute)}</td><td>${money(c.storage)}</td><td>${money(c.transfer)}</td><td>${money(c.total)}</td></tr>`).join("")}
    </tbody></table>
    <h3>Elastic Scaling & Break-Even Summary</h3>
    <div class="grid">
      <div class="box"><small>Over-provisioning waste</small><strong>${s.overProvisioningWastePercent}%</strong></div>
      <div class="box"><small>Monthly money saved (scaling)</small><strong>${money(s.monthlyMoneySaved)}</strong></div>
      <div class="box"><small>SLA breach hours</small><strong>${s.slaBreachHours.length ? s.slaBreachHours.map(h => `${String(h).padStart(2,"0")}:00`).join(", ") : "None"}</strong></div>
    </div>
    <div class="muted">Break-even month (on-premise vs cloud): On-demand IaaS: ${be.onDemandIaas ? `Month ${be.onDemandIaas}` : ">48 mos"} · Reserved IaaS: ${be.reservedIaas ? `Month ${be.reservedIaas}` : ">48 mos"} · Mixed IaaS: ${be.mixedIaas ? `Month ${be.mixedIaas}` : ">48 mos"} · Elastic PaaS: ${be.paas ? `Month ${be.paas}` : ">48 mos"}</div>
    <p class="muted" style="margin-top:16px">Academic simulation using fictional ABES Cloud rate card values. Target utilisation: 70%, min instances: 1, scale-up delay: 1 hour.</p>
    <button class="no-print" onclick="window.print()" style="margin-top:12px;padding:10px 18px;background:#6957e8;color:#fff;border:0;border-radius:8px;cursor:pointer">Print / Save as PDF</button>
    <script>window.onload=()=>setTimeout(()=>window.print(),300);</script>
  </body></html>`);
  win.document.close();
}

function renderEstimate(estimate) {
  lastEstimate = estimate;
  const r = estimate.recommendation;
  $("estimateResults").classList.remove("hidden");
  $("estimateResults").innerHTML = `
    <div class="recommendation-banner"><span class="eyebrow">YOUR CLOUDWISE RECOMMENDATION</span>
      <h3>${escapeHtml(r.serviceModel)} · ${escapeHtml(r.deploymentModel)}</h3>
      <div class="recommendation-tags"><span>Service model: ${escapeHtml(r.serviceModel)}</span><span>Deployment: ${escapeHtml(r.deploymentModel)}</span><span>Peak traffic: ${estimate.peakRequestsPerSecond} req/s</span></div>
      <p><strong>Why this service model?</strong> ${escapeHtml(r.serviceReason)}<br><strong>Why this deployment model?</strong> ${escapeHtml(r.deploymentReason)}</p>
    </div>
    ${renderCostTable(estimate.costs)}
    ${renderMixedPlanCard(estimate.mixedPlan)}
    ${renderBreakEvenPanel(estimate.breakEven)}
    <div class="save-row"><span class="muted">Cheapest calculated option: <strong>${escapeHtml(estimate.cheapestOption)}</strong></span><div class="save-actions"><button class="outline-btn" id="exportPdfBtn">⇩ Export PDF report</button><button class="primary-btn" id="saveScenarioBtn">Save this scenario ↗</button></div></div>`;
  $("saveScenarioBtn").addEventListener("click", saveScenario);
  $("exportPdfBtn").addEventListener("click", exportPdfReport);
  renderScaling();
}

$("workloadForm").addEventListener("submit", async event => {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true; button.textContent = "Calculating…";
  try {
    const result = await api("/api/estimate", { method:"POST", body:JSON.stringify(getFormPayload()) });
    renderEstimate(result.estimate);
    toast("Your CloudWise estimate is ready.");
    $("estimateResults").scrollIntoView({ behavior:"smooth", block:"start" });
  } catch (error) {
    toast(error.message);
  } finally {
    button.disabled = false; button.innerHTML = 'Generate cloud estimate <span>→</span>';
  }
});

function svgLineChart(rows) {
  const width=900,height=280,left=48,right=20,top=18,bottom=42;
  const max=Math.max(1,...rows.map(r=>Math.max(r.instancesNeeded,r.activeInstances,r.fixedPeakInstances)));
  const x=i=>left+i*(width-left-right)/23;
  const y=v=>height-bottom-v*(height-top-bottom)/max;
  const path=key=>rows.map((r,i)=>`${i===0?"M":"L"} ${x(i).toFixed(1)} ${y(r[key]).toFixed(1)}`).join(" ");
  const grid=Array.from({length:max+1},(_,i)=>`<line x1="${left}" y1="${y(i)}" x2="${width-right}" y2="${y(i)}" stroke="#edf0f5"/><text x="${left-13}" y="${y(i)+4}" text-anchor="end" fill="#9aa4b3" font-size="10">${i}</text>`).join("");
  const labels=[0,4,8,12,16,20,23].map(i=>`<text x="${x(i)}" y="${height-14}" text-anchor="middle" fill="#9aa4b3" font-size="10">${String(i).padStart(2,"0")}:00</text>`).join("");
  const breaches=rows.filter(r=>r.slaBreach).map(r=>`<circle cx="${x(r.hour)}" cy="${y(r.activeInstances)}" r="5" fill="#e56b65" stroke="#fff" stroke-width="2"/>`).join("");
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Hourly instance count chart">${grid}${labels}
    <path d="${path("fixedPeakInstances")}" fill="none" stroke="#b7b2d8" stroke-width="2" stroke-dasharray="5 5"/>
    <path d="${path("instancesNeeded")}" fill="none" stroke="#6c5ce7" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
    <path d="${path("activeInstances")}" fill="none" stroke="#28a77d" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>${breaches}
  </svg>`;
}

function renderScaling() {
  const target = $("scalingResults");
  if (!lastEstimate) {
    $("scalingEmpty").classList.remove("hidden"); target.classList.add("hidden"); return;
  }
  $("scalingEmpty").classList.add("hidden"); target.classList.remove("hidden");
  const s=lastEstimate.scaling;
  target.innerHTML=`
    <div class="scaling-grid">
      <div class="metric-card"><span>Over-provisioning waste</span><strong>${s.overProvisioningWastePercent}%</strong><small>Unused fixed peak capacity, by capacity-hours</small></div>
      <div class="metric-card"><span>Monthly money saved</span><strong>${money(s.monthlyMoneySaved)}</strong><small>Fixed PaaS peak vs simulated scaling</small></div>
      <div class="metric-card"><span>SLA breach hours</span><strong>${s.slaBreachHours.length}</strong><small>Demand exceeded active capacity due to delay</small></div>
    </div>
    <div class="panel chart-panel"><div class="panel-head"><div><span class="eyebrow">INSTANCE CAPACITY · 24 HOURS</span><h3>Elastic scaling against fixed provisioning</h3></div><span class="rate-label">70% TARGET UTILISATION</span></div>
      <div class="chart-legend"><span><i class="legend-dot" style="background:#6c5ce7"></i>Instances needed</span><span><i class="legend-dot" style="background:#28a77d"></i>Active instances (with delay)</span><span><i class="legend-dot" style="background:#b7b2d8"></i>Fixed peak instances</span></div>
      <div class="chart-wrap">${svgLineChart(s.rows)}</div>
    </div>
    <div class="panel"><div class="panel-head"><div><h3>Scale-up delay and SLA breaches</h3><p class="muted">A new instance is added at most one per hour and serves traffic from the next hour.</p></div></div>
      ${s.slaBreachHours.length ? `<div class="breach-list">${s.slaBreachHours.map(h=>`<span class="breach-chip">${String(h).padStart(2,"0")}:00 · capacity shortfall</span>`).join("")}</div>` : `<p class="muted">No SLA breach hours for this traffic curve.</p>`}
      <div class="cost-table-wrap" style="margin-top:14px"><table class="cost-table"><thead><tr><th>Hour</th><th>Traffic req/s</th><th>Needed</th><th>Active</th><th>Fixed peak</th><th>Status</th></tr></thead><tbody>
      ${s.rows.map(row=>`<tr><td>${String(row.hour).padStart(2,"0")}:00</td><td>${row.requestsPerSecond}</td><td>${row.instancesNeeded}</td><td>${row.activeInstances}</td><td>${row.fixedPeakInstances}</td><td>${row.slaBreach?'<span style="color:#d45b51">Breach</span>':'<span style="color:#219b73">OK</span>'}</td></tr>`).join("")}
      </tbody></table></div>
    </div>`;
}

async function saveScenario() {
  if (!lastEstimate) return;
  try {
    const result=await api("/api/scenarios",{method:"POST",body:JSON.stringify(getFormPayload())});
    const shareUrl=`${location.origin}/scenario/${result.scenario.id}`;
    await navigator.clipboard?.writeText(shareUrl).catch(()=>{});
    toast("Scenario saved. Share URL copied if clipboard access is available.");
    loadScenarios();
  } catch(error) {
    toast(error.message);
  }
}

async function loadScenarios() {
  const list=$("scenarioList");
  try {
    const result=await api("/api/scenarios");
    savedScenarios=result.scenarios;
    if (!savedScenarios.length) list.innerHTML='<div class="empty-inline">No saved scenarios yet. Generate and save an estimate first.</div>';
    else list.innerHTML=savedScenarios.map(s=>`<div class="scenario-item"><div><strong>${escapeHtml(s.name)}</strong><small>${new Date(s.createdAt).toLocaleString()}</small></div><div class="scenario-actions"><button class="outline-btn" data-open="${s._id}">Open</button><button class="outline-btn" data-copy="${s._id}">Copy link</button></div></div>`).join("");
    const options=savedScenarios.map(s=>`<option value="${s._id}">${escapeHtml(s.name)}</option>`).join("");
    $("compareOne").innerHTML='<option value="">First scenario</option>'+options;
    $("compareTwo").innerHTML='<option value="">Second scenario</option>'+options;
  } catch(error) {
    list.innerHTML=`<div class="empty-inline">${escapeHtml(error.message)}. Check that MongoDB Atlas is connected.</div>`;
  }
}

$("scenarioList").addEventListener("click", async event=>{
  const open=event.target.dataset.open, copy=event.target.dataset.copy;
  if(open) {
    try {
      const result=await api(`/api/scenarios/${open}`);
      lastEstimate=result.scenario.estimate;
      renderEstimate(lastEstimate);
      showPage("advisor");
      toast("Saved scenario opened.");
    } catch(error){toast(error.message);}
  }
  if(copy) {
    const url=`${location.origin}/scenario/${copy}`;
    try { await navigator.clipboard.writeText(url); toast("Share link copied."); }
    catch { toast(url); }
  }
});
$("refreshScenarios").addEventListener("click",loadScenarios);
$("compareBtn").addEventListener("click",async()=>{
  const ids=[$("compareOne").value,$("compareTwo").value];
  if(!ids[0]||!ids[1]||ids[0]===ids[1]) return toast("Choose two different saved scenarios.");
  try{
    const result=await api("/api/compare",{method:"POST",body:JSON.stringify({ids})});
    $("compareResult").innerHTML=`<div class="compare-result-grid">${result.comparison.map(s=>`<div class="compare-box"><h4>${escapeHtml(s.name)}</h4><p>${s.users} users · Peak ${s.peakRequestsPerSecond} req/s</p><p>Recommended: <strong>${escapeHtml(s.serviceModel)} / ${escapeHtml(s.deploymentModel)}</strong>${s.cheapestOption ? ` · Cheapest: <strong>${escapeHtml(s.cheapestOption)}</strong>` : ""}</p>${s.costs.map(c=>`<p>${escapeHtml(c.name)}: <strong>${money(c.total)}</strong> <small style="color:#9aa3b1">(C ${money(c.compute)} + S ${money(c.storage)} + T ${money(c.transfer)})</small></p>`).join("")}</div>`).join("")}</div>`;
  }catch(error){toast(error.message);}
});

async function openSharedScenario() {
  const match=location.pathname.match(/^\/scenario\/([a-f\d]{24})\/?$/i);
  if(!match) return;
  try{
    const result=await api(`/api/scenarios/${match[1]}`);
    lastEstimate=result.scenario.estimate;
    renderEstimate(lastEstimate);
    showPage("advisor");
    toast(`Opened shared scenario: ${result.scenario.name}`);
  }catch(error){toast(error.message);}
}
openSharedScenario();

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  // No service worker is required; this block intentionally does not register one.
}
