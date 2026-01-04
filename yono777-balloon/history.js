const STORE_KEY = "balloon_pop_premium_v1";

const els = {
  winners: document.getElementById("winners"),
  pops: document.getElementById("pops"),
  log: document.getElementById("log"),
  btnExportWinners: document.getElementById("btnExportWinners"),
  btnExportLog: document.getElementById("btnExportLog"),
  btnClearAll: document.getElementById("btnClearAll"),
};

function loadState(){
  try{
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  }catch{
    return null;
  }
}

function escapeHtml(s){
  return String(s)
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;")
    .replaceAll('"',"&quot;")
    .replaceAll("'","&#039;");
}

function downloadText(filename, text, mime="text/plain"){
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function render(){
  const state = loadState();

  if (!state){
    els.winners.innerHTML = `<div class="muted small">No data yet.</div>`;
    els.pops.innerHTML = `<div class="muted small">No data yet.</div>`;
    els.log.innerHTML = `<div class="muted small">No data yet.</div>`;
    return;
  }

  // Winners
  if (!state.winners?.length){
    els.winners.innerHTML = `<div class="muted small">No winners yet.</div>`;
  } else {
    els.winners.innerHTML = state.winners.map(w => {
      const dt = new Date(w.ts).toLocaleString();
      return `
        <div class="item">
          <div class="uid">${escapeHtml(w.uid)}</div>
          <div class="meta">R${w.round} • ${dt}</div>
        </div>
      `;
    }).join("");
  }

  // Pops
  if (!state.popped?.length){
    els.pops.innerHTML = `<div class="muted small">No pops yet.</div>`;
  } else {
    // show newest first
    const pops = [...state.popped].reverse();
    els.pops.innerHTML = pops.map(p => {
      const dt = new Date(p.ts).toLocaleString();
      return `
        <div class="item">
          <div class="uid">${escapeHtml(p.uid)}</div>
          <div class="meta">R${p.round} • ${dt}</div>
        </div>
      `;
    }).join("");
  }

  // Log
  if (!state.log?.length){
    els.log.innerHTML = `<div class="muted small">No log entries.</div>`;
  } else {
    els.log.innerHTML = state.log.slice(0, 250).map(l => {
      const dt = new Date(l.ts).toLocaleString();
      return `
        <div class="item" style="align-items:flex-start;">
          <div style="min-width:120px;">
            <div class="meta">${dt}</div>
            <div class="meta">R${l.round}</div>
          </div>
          <div style="flex:1;">
            <div class="uid">${escapeHtml(l.type)}</div>
            <div class="meta" style="margin-top:4px;">${escapeHtml(l.message)}</div>
          </div>
        </div>
      `;
    }).join("");
  }
}

function exportWinnersCSV(){
  const state = loadState();
  const winners = state?.winners || [];
  const rows = [["uid","round","timestamp"]];
  for (const w of winners) rows.push([w.uid, String(w.round), w.ts]);
  const csv = rows.map(r => r.map(cell => `"${String(cell).replaceAll('"','""')}"`).join(",")).join("\n");
  downloadText("winners.csv", csv, "text/csv");
}

function exportLogJSON(){
  const state = loadState();
  const log = state?.log || [];
  downloadText("event_log.json", JSON.stringify(log, null, 2), "application/json");
}

els.btnExportWinners.addEventListener("click", exportWinnersCSV);
els.btnExportLog.addEventListener("click", exportLogJSON);

els.btnClearAll.addEventListener("click", () => {
  if (!confirm("Clear ALL local data? (UID list, winners, pops, logs)")) return;
  localStorage.removeItem(STORE_KEY);
  render();
});

render();
