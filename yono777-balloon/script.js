// Premium Carnival Balloon Pop UID Picker (no admin)
// - Load UIDs -> balloons float with UID visible
// - POP -> randomly selects from remaining -> pop animation -> winner modal
// - Next Pop continues until empty
// - Prevent duplicates (removes from remaining)
// - Rounds + timestamps + log
// - Export winners CSV
// - Persist via localStorage

const STORE_KEY = "balloon_pop_premium_v1";

const els = {
  uidInput: document.getElementById("uidInput"),
  btnLoad: document.getElementById("btnLoad"),
  btnPop: document.getElementById("btnPop"),
  btnReset: document.getElementById("btnReset"),
  btnExport: document.getElementById("btnExport"),

  balloonField: document.getElementById("balloonField"),
  counters: document.getElementById("counters"),
  statusLine: document.getElementById("statusLine"),
  toast: document.getElementById("toast"),

  winnerList: document.getElementById("winnerList"),

  modal: document.getElementById("modal"),
  modalUid: document.getElementById("modalUid"),
  btnCloseModal: document.getElementById("btnCloseModal"),
  btnOk: document.getElementById("btnOk"),
  btnNextPop: document.getElementById("btnNextPop"),
  confetti: document.getElementById("confetti"),
};

function nowISO(){ return new Date().toISOString(); }

function toast(msg){
  els.toast.textContent = msg;
  els.toast.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => els.toast.classList.remove("show"), 1400);
}

// secure random int
function secureRandomInt(maxExclusive){
  if (maxExclusive <= 0) throw new Error("maxExclusive must be > 0");
  const maxUint = 0xFFFFFFFF;
  const limit = maxUint - (maxUint % maxExclusive);
  const buf = new Uint32Array(1);
  while(true){
    crypto.getRandomValues(buf);
    const x = buf[0];
    if (x < limit) return x % maxExclusive;
  }
}

function parseUIDs(raw){
  return Array.from(new Set(
    raw.split(/[\n, \t]+/g).map(s => s.trim()).filter(Boolean)
  ));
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

function escapeHtml(s){
  return String(s)
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;")
    .replaceAll('"',"&quot;")
    .replaceAll("'","&#039;");
}

function cssEscape(s){
  return String(s).replaceAll('"','\\"');
}

// ---- State ----
const defaultState = () => ({
  round: 0,
  totalLoaded: 0,
  remaining: [],     // UIDs not yet popped
  popped: [],        // { uid, round, ts }
  winners: [],       // { uid, round, ts }
  log: [],           // { ts, round, type, message, uid? }
});

let state = loadState();

function loadState(){
  try{
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return defaultState();
    const s = JSON.parse(raw);
    s.round ??= 0;
    s.totalLoaded ??= 0;
    s.remaining ??= [];
    s.popped ??= [];
    s.winners ??= [];
    s.log ??= [];
    return s;
  }catch{
    return defaultState();
  }
}

function saveState(){
  localStorage.setItem(STORE_KEY, JSON.stringify(state));
}

function addLog(type, message, uid=null){
  state.log.unshift({ ts: nowISO(), round: state.round, type, message, uid });
  saveState();
}

// ---- Balloons rendering ----
const palette = [
  ["#ff4fd8", "#7c5cff"],
  ["#22d3ee", "#7c5cff"],
  ["#34d399", "#22d3ee"],
  ["#fbbf24", "#fb7185"],
  ["#fb7185", "#ff4fd8"],
  ["#a78bfa", "#22d3ee"],
];

function hash(str){
  let h = 2166136261;
  for (let i=0;i<str.length;i++){
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0);
}

function renderBalloons(){
  els.balloonField.innerHTML = "";
  const rem = state.remaining;

  // For huge UID lists, cap visible balloons (keeps premium smoothness)
  const MAX_BALLOONS_DOM = 200;
  const show = rem.length > MAX_BALLOONS_DOM ? rem.slice(0, MAX_BALLOONS_DOM) : rem;

  for (const uid of show){
    const seed = hash(uid);

    // tighter vertical band = cleaner layout
    const xPct = 10 + (seed % 80);           // 10..90
    const yPct = 34 + ((seed >> 8) % 46);    // 34..80
    const drift = ((seed >> 16) % 46) - 23;  // -23..+22

    const [c1, c2] = palette[seed % palette.length];

    const el = document.createElement("div");
    el.className = "balloon floating";
    el.dataset.uid = uid;

    el.style.setProperty("--x", `${xPct}%`);
    el.style.left = `${xPct}%`;
    el.style.top = `${yPct}%`;

    const floatDur = 3.4 + ((seed % 160) / 90); // ~3.4..5.1
    const driftDur = 6.2 + (((seed >> 4) % 160) / 70); // ~6.2..8.5
    el.style.setProperty("--floatDur", `${floatDur}s`);
    el.style.setProperty("--driftDur", `${driftDur}s`);
    el.style.setProperty("--drift", `${drift}px`);

    // richer “latex” look using gradient + highlight
    el.style.background = `
      radial-gradient(circle at 30% 25%, rgba(255,255,255,.30), transparent 46%),
      linear-gradient(135deg, ${c1}, ${c2})
    `;

    const uidSpan = document.createElement("div");
    uidSpan.className = "uid";
    uidSpan.textContent = uid;

    const knot = document.createElement("div");
    knot.className = "knot";

    const string = document.createElement("div");
    string.className = "string";

    el.appendChild(uidSpan);
    el.appendChild(knot);
    el.appendChild(string);

    els.balloonField.appendChild(el);
  }

  if (rem.length > MAX_BALLOONS_DOM){
    els.statusLine.textContent = `Showing ${MAX_BALLOONS_DOM} balloons visually (smooth mode). Remaining: ${rem.length}.`;
  } else {
    els.statusLine.textContent = rem.length ? "Press POP to pop a random balloon." : "No balloons remaining.";
  }
}

function animatePop(uid){
  const el = els.balloonField.querySelector(`.balloon[data-uid="${cssEscape(uid)}"]`);
  if (!el){
    toast("Balloon popped!");
    return;
  }
  el.classList.add("popping");
  setTimeout(() => el.remove(), 420);
}

// ---- UI updates ----
function renderCounters(){
  const total = state.totalLoaded;
  const remaining = state.remaining.length;
  const popped = state.popped.length;
  const winners = state.winners.length;

  els.counters.innerHTML = `
    <div class="pill">Round: <b>${state.round}</b></div>
    <div class="pill">Total: <b>${total}</b></div>
    <div class="pill">Remaining: <b>${remaining}</b></div>
    <div class="pill">Popped: <b>${popped}</b></div>
    <div class="pill">Winners: <b>${winners}</b></div>
  `;

  els.btnPop.disabled = remaining === 0;
}

function renderWinners(){
  if (!state.winners.length){
    els.winnerList.innerHTML = `<div class="muted small">No winners yet.</div>`;
    return;
  }
  els.winnerList.innerHTML = state.winners.map((w, i) => {
    const dt = new Date(w.ts).toLocaleString();
    return `
      <div class="wItem">
        <div class="wUid">${escapeHtml(w.uid)}</div>
        <div class="wMeta">R${w.round} • ${dt}</div>
      </div>
    `;
  }).join("");
}

function renderAll(){
  renderCounters();
  renderWinners();
  renderBalloons();
  saveState();
}

// ---- Modal + confetti ----
function openModal(uid){
  els.modalUid.textContent = String(uid);
  els.modal.classList.add("show");
  els.modal.setAttribute("aria-hidden","false");
  burstConfetti();
}
function closeModal(){
  els.modal.classList.remove("show");
  els.modal.setAttribute("aria-hidden","true");
  clearConfetti();
}
function clearConfetti(){
  els.confetti.innerHTML = "";
}
function burstConfetti(){
  clearConfetti();
  const colors = ["#7c5cff","#22d3ee","#ff4fd8","#34d399","#fbbf24","#fb7185","#a78bfa"];
  const count = 90;
  const rect = els.confetti.getBoundingClientRect();
  const w = rect.width || 520;

  for (let i=0;i<count;i++){
    const p = document.createElement("div");
    p.className = "confettiPiece";
    p.style.left = `${Math.random()*w}px`;
    p.style.top = `${-20 - Math.random()*60}px`;
    p.style.background = colors[(Math.random()*colors.length)|0];
    p.style.animationDelay = `${Math.random()*160}ms`;
    p.style.animationDuration = `${820 + Math.random()*460}ms`;
    p.style.width = `${6 + Math.random()*6}px`;
    p.style.height = `${10 + Math.random()*10}px`;
    els.confetti.appendChild(p);
  }
}

// ---- Core actions ----
function loadBalloonsFromInput(){
  const raw = els.uidInput.value || "";
  const uids = parseUIDs(raw);

  if (!uids.length){
    toast("Paste at least 1 UID.");
    return;
  }

  state.round = 0;
  state.totalLoaded = uids.length;
  state.remaining = [...uids];
  state.popped = [];
  state.winners = [];
  state.log = [];

  addLog("LOAD", `Loaded ${uids.length} UIDs.`);
  toast(`Loaded ${uids.length} UIDs.`);
  renderAll();
}

function popOne(){
  if (!state.remaining.length){
    toast("No balloons remaining.");
    return;
  }

  state.round += 1;

  // pick random UID from remaining
  const idx = secureRandomInt(state.remaining.length);
  const uid = state.remaining.splice(idx, 1)[0];

  const ts = nowISO();
  state.popped.push({ uid, round: state.round, ts });

  // In your flow, every pop reveals a winner
  state.winners.unshift({ uid, round: state.round, ts });

  addLog("POP", `Round ${state.round}: popped balloon and revealed UID ${uid}.`, uid);

  // animate pop (if visible)
  animatePop(uid);

  renderCounters();
  renderWinners();
  saveState();

  openModal(uid);
}

function exportWinnersCSV(){
  const rows = [["uid","round","timestamp"]];
  for (const w of state.winners) rows.push([w.uid, String(w.round), w.ts]);
  const csv = rows.map(r => r.map(cell => `"${String(cell).replaceAll('"','""')}"`).join(",")).join("\n");
  downloadText("winners.csv", csv, "text/csv");
  addLog("EXPORT", "Exported winners CSV");
  toast("Winners CSV exported.");
}

function resetAll(){
  if (!confirm("Reset everything? This clears loaded UIDs, winners, and logs.")) return;
  state = defaultState();
  saveState();
  els.uidInput.value = "";
  toast("Reset done.");
  renderAll();
}

// ---- Events ----
els.btnLoad.addEventListener("click", loadBalloonsFromInput);
els.btnPop.addEventListener("click", popOne);

els.btnExport.addEventListener("click", exportWinnersCSV);
els.btnReset.addEventListener("click", resetAll);

els.btnCloseModal.addEventListener("click", closeModal);
els.btnOk.addEventListener("click", closeModal);

els.btnNextPop.addEventListener("click", () => {
  closeModal();
  setTimeout(() => popOne(), 180);
});

els.modal.addEventListener("click", (e) => {
  if (e.target === els.modal) closeModal();
});

// Init
renderAll();
