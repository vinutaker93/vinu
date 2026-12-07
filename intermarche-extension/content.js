// Automatise "Créer mon compte" sur intermarche.com.
// Le wizard garde toutes les étapes dans le DOM : on ne considère que ce qui est RÉELLEMENT affiché à l'écran.
(() => {
  if (window !== window.top) return;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

  function deepAll(sel, root = document) {
    const out = [...root.querySelectorAll(sel)];
    for (const el of root.querySelectorAll("*")) if (el.shadowRoot) out.push(...deepAll(sel, el.shadowRoot));
    return out;
  }
  async function log(msg) {
    const { logs = [] } = await chrome.storage.local.get("logs");
    logs.push(new Date().toISOString().slice(11, 23) + " " + msg);
    await chrome.storage.local.set({ logs: logs.slice(-300) });
  }
  const setStatus = (status) => { chrome.storage.local.set({ status }); log("STATUS " + status); };

  // Élément réellement visible à l'écran (dans la fenêtre, non masqué, non recouvert)
  function inView(el, loose) {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (cx < 0 || cy < 0 || cx > innerWidth || cy > innerHeight) return false;
    if (el.checkVisibility && !el.checkVisibility(loose ? { visibilityProperty: true } : { checkOpacity: true, visibilityProperty: true })) return false;
    if (el.closest("[aria-hidden=true],[inert]")) return false;
    if (loose) return true;
    const hit = document.elementFromPoint(cx, cy);
    return !!hit && (el.contains(hit) || hit.contains(el) || (el.getRootNode() !== document));
  }
  const pick = (re, sel) => {
    const c = deepAll(sel).filter((e) => inView(e) && re.test(norm(e.textContent)));
    c.sort((a, b) => a.textContent.length - b.textContent.length);
    return c[0];
  };
  const HEAD = "h1,h2,h3,h4,p,span,div,legend";
  const BTN = "button,[role=button],a";
  const has = (re) => !!pick(re, HEAD);
  const field = (name) => deepAll("input").find((i) => i.name === name && inView(i));

  async function typeInto(el, text) {
    if (el.value === text) return;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    el.focus();
    setter.call(el, "");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    for (const ch of text) {
      setter.call(el, el.value + ch);
      el.dispatchEvent(new InputEvent("input", { bubbles: true, data: ch, inputType: "insertText" }));
      await sleep(25);
    }
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
  }
  async function click(re, sel = BTN, anyY = false) {
    let e = pick(re, sel);
    if (!e && anyY) { // bouton sous la ligne de flottaison : on le cherche hors écran (x seulement) puis on scrolle
      e = deepAll(sel).filter((x) => {
        const r = x.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.left + r.width / 2 >= 0 && r.left + r.width / 2 <= innerWidth &&
          (!x.checkVisibility || x.checkVisibility({ visibilityProperty: true })) && re.test(norm(x.textContent));
      })[0];
      if (e) { e.scrollIntoView({ block: "center" }); await sleep(300); }
    }
    if (!e) { await log("introuvable (à l'écran): " + re); return false; }
    const t = e.closest("button,a,[role=button]") || e;
    if (t.disabled || t.getAttribute("aria-disabled") === "true") { await log("désactivé: " + norm(t.textContent).slice(0, 30)); return false; }
    t.click();
    await log("clic: " + norm(t.textContent).slice(0, 40));
    return true;
  }
  function findCard() {
    const txt = (document.body.innerText || "").replace(/(\d)\s(?=\d)/g, "$1");
    const m = txt.match(/\b\d{12,19}\b/);
    if (m) return m[0];
    for (const el of deepAll("[aria-label],[alt],[title],[data-value],[data-number]")) {
      for (const a of ["aria-label", "alt", "title", "data-value", "data-number"]) {
        const v = (el.getAttribute(a) || "").replace(/\s/g, "");
        const mm = v.match(/\d{12,19}/);
        if (mm) return mm[0];
      }
    }
    return null;
  }

  // Texte du libellé d'un interrupteur (plus grand ancêtre ne contenant que lui)
  function labelText(sw) {
    let e = sw, t = "";
    for (let k = 0; k < 5 && e; k++, e = e.parentElement) {
      if (e.querySelectorAll("input[type=checkbox],[role=switch],[role=checkbox]").length > 1) break;
      t = norm(e.textContent);
    }
    return t;
  }
  const isOn = (s) => s.checked === true || s.getAttribute("aria-checked") === "true";
  const switches = () => deepAll("input[type=checkbox],[role=switch],[role=checkbox]");
  function snapshot(tag) {
    const inputs = deepAll("input").filter((i) => inView(i, true)).map((i) => ({ type: i.type, name: i.name, ph: i.placeholder, val: i.type === "password" ? "***" : i.value, checked: i.checked }));
    const btns = deepAll(BTN).filter((b) => inView(b)).map((b) => norm(b.textContent).slice(0, 35) + (b.disabled ? "(disabled)" : "")).filter(Boolean).slice(0, 15);
    const txt = deepAll("h1,h2,h3,p,label").filter((e) => inView(e)).map((e) => norm(e.textContent).slice(0, 60)).slice(0, 10);
    return log(tag + "\n  champs=" + JSON.stringify(inputs) + "\n  boutons=" + JSON.stringify(btns) + "\n  textes=" + JSON.stringify(txt));
  }
  chrome.storage.onChanged.addListener((c) => { if (c.dumpReq) snapshot("DIAGNOSTIC"); });

  let lastStep = "", lastAct = 0, lastSnap = 0;
  async function step() {
    const { running, data } = await chrome.storage.local.get(["running", "data"]);
    if (!running || !data) return;
    if (Date.now() - lastAct < 1800) return;
    const act = () => (lastAct = Date.now());
    const go = (name) => { if (name !== lastStep) { lastStep = name; setStatus(name); } };

    if (has(/^felicitations/)) {
      const card = findCard();
      await chrome.storage.local.set({ running: false, status: "Compte créé ✔" + (card ? "" : " (numéro de carte non trouvé)"), ...(card ? { card } : {}) });
      await log("FIN. carte=" + card);
      return;
    }
    if (has(/^recevez les offres/)) {
      go("Offres : tout décocher puis Valider");
      // SMS/Email/Courrier doivent rester désactivés (le SMS rend le téléphone obligatoire)
      for (const sw of switches()) {
        if (isOn(sw) && /email|sms|courrier|telephone mobile|pixels/.test(labelText(sw))) {
          sw.click(); await log("désactivé: " + labelText(sw).slice(0, 30)); await sleep(350);
        }
      }
      if (switches().some((sw) => isOn(sw) && /email|sms|courrier|telephone mobile|pixels/.test(labelText(sw)))) { act(); return; }
      if (await click(/^valider$/)) act();
      return;
    }

    if (has(/^creer une carte de fidelite/)) {
      go("Carte : conditions");
      const c = findCard(); if (c) await chrome.storage.local.set({ card: c });
      // uniquement les 2 interrupteurs : tickets de caisse + conditions générales
      const sw = switches().filter((x) => /tickets de caisse|adhere au programme|conditions generales/.test(labelText(x)));
      for (const x of sw) {
        if (!isOn(x)) { (x.closest("label") || x).click(); await log("activé: " + labelText(x).slice(0, 30)); await sleep(350); }
      }
      if (sw.length < 2 || !sw.every(isOn)) { await log("interrupteurs carte: " + sw.length + " trouvés, pas tous activés"); act(); return; }
      if (await click(/^suivant$/)) act();
      return;
    }
    if (has(/^envie de profiter/)) { go("Carte : « Je crée une carte »"); if (await click(/^je cree une carte/, BTN + ",div,li")) act(); return; }

    const fn = field("firstName");
    if (fn) {
      go("Identité");
      await typeInto(fn, data.firstname);
      const ln = field("lastName"); if (ln) await typeInto(ln, data.lastname);
      const bd = field("birthdayDate"); if (bd) { await typeInto(bd, data.birth.replace(/\D/g, "")); await log("date saisie=" + bd.value); }
      await sleep(500);
      if (await click(/^suivant$/)) act();
      return;
    }
    const pw = field("password"), em = field("email");
    if (pw && em) {
      go("E-mail et mot de passe");
      await typeInto(em, data.email);
      await typeInto(pw, data.password);
      await sleep(500);
      if (await click(/^continuer$/, BTN, true)) act();
      return;
    }
    if (has(/pas encore de compte/)) { go("Accueil : Créer mon compte"); if (await click(/^creer mon compte$/)) act(); return; }
  }

  let busy = false;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await step();
      const { running } = await chrome.storage.local.get("running");
      if (running && Date.now() - lastSnap > 7000) { lastSnap = Date.now(); await snapshot("tick"); }
    } catch (e) { log("Erreur: " + e.message); }
    busy = false;
  }, 1000);
})();
