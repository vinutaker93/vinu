// Envoi du webhook Discord (depuis le service worker pour éviter les blocages CORS)
chrome.runtime.onMessage.addListener((m, _s, send) => {
  if (m.type !== "discord") return;
  if (!/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(m.url || "")) {
    send({ ok: false, error: "URL de webhook invalide" });
    return;
  }
  fetch(m.url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(m.body) })
    .then((r) => send({ ok: r.ok, status: r.status }))
    .catch((e) => send({ ok: false, error: String(e) }));
  return true;
});
