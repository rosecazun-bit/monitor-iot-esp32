const TABLE = "measurements";
let allRows = [];
let temperatureChart = null;
let pressureChart = null;

const $ = (id) => document.getElementById(id);
const configured = () =>
  window.SUPABASE_URL && window.SUPABASE_KEY &&
  !window.SUPABASE_URL.includes("TU-PROYECTO") &&
  !window.SUPABASE_KEY.includes("TU_CLAVE");

function headers() {
  return { apikey: window.SUPABASE_KEY, Authorization: `Bearer ${window.SUPABASE_KEY}` };
}
function notify(message) {
  const el = $("toast"); el.textContent = message; el.style.display = "block";
  setTimeout(() => el.style.display = "none", 4500);
}
function setConnection(ok, message) {
  $("statusDot").className = "dot " + (ok ? "ok" : "bad");
  $("connectionText").textContent = message;
}
function dateText(value) {
  return new Date(value).toLocaleString("es-SV", { dateStyle: "short", timeStyle: "medium" });
}
function selectedRows() {
  const device = $("deviceFilter").value;
  const period = $("rangeFilter").value;
  let rows = allRows;
  if (device !== "all") rows = rows.filter(r => r.device_id === device);
  if (period !== "all") {
    const cutoff = Date.now() - Number(period) * 60 * 60 * 1000;
    rows = rows.filter(r => new Date(r.created_at).getTime() >= cutoff);
  }
  return rows;
}
async function loadData() {
  if (!configured()) {
    setConnection(false, "Falta configurar Supabase");
    notify("Edita web/config.js y agrega la URL y la clave Publishable de Supabase.");
    return;
  }
  $("refreshBtn").disabled = true;
  try {
    const url = `${window.SUPABASE_URL.replace(/\/$/, "")}/rest/v1/${TABLE}?select=id,device_id,temperature_c,pressure_hpa,altitude_m,created_at&order=created_at.desc&limit=1000`;
    const response = await fetch(url, { headers: headers() });
    if (!response.ok) throw new Error(`Supabase respondió HTTP ${response.status}: ${await response.text()}`);
    allRows = await response.json();
    setConnection(true, "Conectado a Supabase");
    updateDeviceOptions();
    render();
  } catch (error) {
    setConnection(false, "No se pudo conectar");
    notify(error.message);
  } finally {
    $("refreshBtn").disabled = false;
  }
}
function updateDeviceOptions() {
  const select = $("deviceFilter"), previous = select.value;
  const ids = [...new Set(allRows.map(r => r.device_id))].sort();
  select.innerHTML = '<option value="all">Todos los dispositivos</option>' +
    ids.map(id => `<option value="${escapeHtml(id)}">${escapeHtml(id)}</option>`).join("");
  if (ids.includes(previous)) select.value = previous;
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function render() {
  const rows = selectedRows();
  const newest = rows[0];
  $("temperatureValue").textContent = newest ? `${Number(newest.temperature_c).toFixed(2)} °C` : "-- °C";
  $("pressureValue").textContent = newest ? `${Number(newest.pressure_hpa).toFixed(2)} hPa` : "-- hPa";
  $("altitudeValue").textContent = newest && newest.altitude_m != null ? `${Number(newest.altitude_m).toFixed(1)} m` : "-- m";
  $("temperatureTime").textContent = newest ? dateText(newest.created_at) : "Sin lecturas";
  $("recordCount").textContent = rows.length;
  $("deviceCount").textContent = `${new Set(rows.map(r => r.device_id)).size} dispositivos`;
  renderCharts(rows);
  renderDevices(rows);
  renderHistory(rows.slice(0, 100));
}
function renderCharts(rows) {
  const ordered = [...rows].reverse();
  const labels = ordered.map(r => new Date(r.created_at).toLocaleString("es-SV", {month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"}));
  const common = { responsive:true, maintainAspectRatio:false, interaction:{intersect:false,mode:"index"}, plugins:{legend:{display:false}}, scales:{x:{ticks:{color:"#9aa9bd",maxTicksLimit:8},grid:{color:"#26354a"}},y:{ticks:{color:"#9aa9bd"},grid:{color:"#26354a"}}}};
  if (temperatureChart) temperatureChart.destroy();
  if (pressureChart) pressureChart.destroy();
  temperatureChart = new Chart($("temperatureChart"), {type:"line",data:{labels,datasets:[{data:ordered.map(r=>r.temperature_c),borderColor:"#67d5b5",backgroundColor:"#67d5b522",fill:true,tension:.25,pointRadius:1.5}]},options:common});
  pressureChart = new Chart($("pressureChart"), {type:"line",data:{labels,datasets:[{data:ordered.map(r=>r.pressure_hpa),borderColor:"#80aaff",backgroundColor:"#80aaff22",fill:true,tension:.25,pointRadius:1.5}]},options:common});
}
function renderDevices(rows) {
  const map = new Map();
  rows.forEach(r => {
    if (!map.has(r.device_id)) map.set(r.device_id, {last:r.created_at,count:0});
    const item = map.get(r.device_id); item.count++;
    if (new Date(r.created_at) > new Date(item.last)) item.last = r.created_at;
  });
  const entries = [...map.entries()].sort((a,b)=>a[0].localeCompare(b[0]));
  $("devicesBody").innerHTML = entries.length ? entries.map(([id,d]) => {
    const online = Date.now() - new Date(d.last).getTime() < 120000;
    return `<tr><td>${escapeHtml(id)}</td><td>${dateText(d.last)}</td><td><span class="status-pill ${online?"":"off"}">${online?"En línea":"Sin reporte reciente"}</span></td><td>${d.count}</td></tr>`;
  }).join("") : '<tr><td colspan="4">Todavía no hay dispositivos registrados.</td></tr>';
}
function renderHistory(rows) {
  $("historyBody").innerHTML = rows.length ? rows.map(r =>
    `<tr><td>${dateText(r.created_at)}</td><td>${escapeHtml(r.device_id)}</td><td>${Number(r.temperature_c).toFixed(2)} °C</td><td>${Number(r.pressure_hpa).toFixed(2)} hPa</td><td>${r.altitude_m == null ? "—" : Number(r.altitude_m).toFixed(1)+" m"}</td></tr>`
  ).join("") : '<tr><td colspan="5">No hay mediciones para este filtro.</td></tr>';
}
function downloadCSV() {
  const rows = selectedRows();
  if (!rows.length) return notify("No hay datos para exportar.");
  const columns = ["created_at","device_id","temperature_c","pressure_hpa","altitude_m"];
  const csv = [columns.join(","), ...rows.map(r => columns.map(c => `"${String(r[c] ?? "").replace(/"/g,'""')}"`).join(","))].join("\n");
  const blob = new Blob(["\uFEFF"+csv], {type:"text/csv;charset=utf-8"});
  const link = document.createElement("a"); link.href = URL.createObjectURL(blob);
  link.download = "historial_iot_bmp280.csv"; link.click(); URL.revokeObjectURL(link.href);
}
$("refreshBtn").addEventListener("click", loadData);
$("deviceFilter").addEventListener("change", render);
$("rangeFilter").addEventListener("change", render);
$("csvBtn").addEventListener("click", downloadCSV);
loadData();
setInterval(loadData, 30000);
