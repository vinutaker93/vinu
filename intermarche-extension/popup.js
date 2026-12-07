const F = ["email", "password", "firstname", "lastname", "birth", "webhook"];
const $ = (id) => document.getElementById(id);

chrome.storage.local.get(["data", "status", "card", "logs"], (s) => {
  F.forEach((k) => ($(k).value = (s.data && s.data[k]) || ""));
  render(s);
});
chrome.storage.onChanged.addListener(() =>
  chrome.storage.local.get(["status", "card", "logs"], render));

function render(s) {
  $("status").textContent = s.status || "";
  $("logs").value = (s.logs || []).join("\n");
  $("card").textContent = s.card ? "Carte : " + s.card : "";
}

$("go").onclick = () => {
  const data = {};
  F.forEach((k) => (data[k] = $(k).value.trim()));
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(data.birth)) return ($("status").textContent = "Date invalide (JJ/MM/AAAA)");
  if (data.webhook && !/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(data.webhook)) return ($("status").textContent = "Webhook Discord invalide");
  if (!data.email || !data.password || !data.firstname || !data.lastname) return ($("status").textContent = "Tous les champs sont requis");
  chrome.storage.local.set({ data, running: true, phase: "create", phaseStart: Date.now(), loginSubmitted: false, card: "", status: "Démarrage…", done: {} }, async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab.url || !tab.url.includes("intermarche.com"))
      chrome.tabs.create({ url: "https://www.intermarche.com/accueil?overlayConnection=social-login" });
  });
};
$("stop").onclick = () => chrome.storage.local.set({ running: false, status: "Arrêté" });
$("diag").onclick = () => chrome.storage.local.set({ dumpReq: Date.now() });
$("copy").onclick = () => { $("logs").select(); navigator.clipboard.writeText($("logs").value); $("status").textContent = "Logs copiés"; };
$("clear").onclick = () => chrome.storage.local.set({ logs: [] });
document.getElementById("ver").textContent = "v" + chrome.runtime.getManifest().version;
