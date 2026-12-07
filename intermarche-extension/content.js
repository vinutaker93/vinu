// Automatise le parcours "Créer mon compte" d'intermarche.com (étapes d'après les captures).
(() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const norm = (s) => (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
  function deepAll(sel, root = document) {
    const out = [...root.querySelectorAll(sel)];
    for (const el of root.querySelectorAll("*")) if (el.shadowRoot) out.push(...deepAll(sel, el.shadowRoot));
    return out;
  }
  const FRAME = window === window.top ? "top" : "iframe";
  async function log(msg) {
    const { logs = [] } = await chrome.storage.local.get("logs");
    logs.push(new Date().toISOString().slice(11, 23) + " [" + FRAME + " " + location.host + "] " + msg);
    await chrome.storage.local.set({ logs: logs.slice(-400) });
  }
  function snapshot(tag) {
    const inputs = deepAll("input").map((i) => ({ type: i.type, ph: i.placeholder, name: i.name, id: i.id, vis: vis(i), checked: i.checked }));
    const btns = deepAll("button,[role=button],[role=switch],a").filter(vis).map((b) => norm(b.textContent).slice(0, 40) + (b.disabled ? " (disabled)" : "")).slice(0, 30);
    const sc = scope(); const shadows = [...document.querySelectorAll("*")].filter((e) => e.shadowRoot).length;
    return log(tag + " url=" + location.href.slice(0, 120) + "\n  scope=" + (sc === document ? "document (aucune modale trouvée)" : sc.tagName + "." + (sc.className + "").slice(0, 60)) + " shadowRoots=" + shadows + " iframes=" + document.querySelectorAll("iframe").length +
      "\n  inputs=" + JSON.stringify(inputs) + "\n  boutons=" + JSON.stringify(btns) + "\n  texte=" + JSON.stringify(pageText().slice(0, 400)));
  }
  const setStatus = (status) => { chrome.storage.local.set({ status }); log("STATUS " + status); };

  // Zone de travail : la modale "Créer mon compte" (jamais le reste de la page / newsletter)
  function scope() {
    const d = deepAll("[role=dialog],[aria-modal=true],dialog").filter(vis);
    return d.length ? d[d.length - 1] : document;
  }
  function isNewsletter(el) {
    let e = el;
    for (let i = 0; i < 5 && e; i++, e = e.parentElement)
      if (/newsletter|lettre d'information|abonn/.test(norm(e.textContent)) && e.textContent.length < 600) return true;
    return false;
  }
  function labelOf(i) {
    let txt = norm([i.placeholder, i.getAttribute("aria-label"), i.name, i.id, i.autocomplete].join(" "));
    if (i.labels) for (const l of i.labels) txt += " " + norm(l.textContent);
    let e = i.parentElement;
    for (let k = 0; k < 4 && e; k++, e = e.parentElement) {
      if (e.querySelectorAll("input").length > 1 || e.textContent.length > 150) break;
      txt += " " + norm(e.textContent);
    }
    return txt;
  }
  function input(test) {
    return deepAll("input", scope()).find((i) => vis(i) && i.type !== "checkbox" && !isNewsletter(i) && test(i));
  }
  const ph = (re) => (i) => re.test(labelOf(i));

  // Saisie caractère par caractère (compatible React / champs masqués)
  async function typeInto(el, text) {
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

  // Plus petit élément visible dont le texte correspond
  function byText(re, sel = "button,a,[role=button],[role=link],[role=option],label,div,span,p") {
    const c = deepAll(sel, scope()).filter((e) => vis(e) && re.test(norm(e.textContent)));
    c.sort((a, b) => a.textContent.length - b.textContent.length);
    return c[0];
  }
  function clickEl(el) {
    const t = el.closest("button,a,[role=button],[role=link]") || el;
    t.click();
  }
  const clickable = (re) => {
    const e = byText(re);
    if (!e) { log("bouton introuvable: " + re); return false; }
    const t = e.closest("button,a,[role=button],[role=link]") || e;
    if (t.disabled || t.getAttribute("aria-disabled") === "true") return false;
    t.click();
    log("clic sur: " + norm(t.textContent).slice(0, 40));
    return true;
  };
  const pageText = () => norm((document.body ? document.body.innerText : "") + " " + deepAll("*").filter((e) => e.shadowRoot).map((e) => e.shadowRoot.textContent).join(" "));

  function findCard() {
    const re = /\b\d{13,19}\b/;
    const txt = (document.body.innerText || "").replace(/(\d)\s(?=\d)/g, "$1");
    let m = txt.match(re);
    if (m) return m[0];
    for (const el of document.querySelectorAll("*")) {
      for (const a of ["aria-label", "alt", "title", "value", "data-value", "data-number"]) {
        const v = (el.getAttribute && el.getAttribute(a) || "").replace(/\s/g, "");
        m = v.match(re);
        if (m) return m[0];
      }
    }
    return null;
  }

  async function toggleAll() {
    const sw = deepAll("input[type=checkbox],[role=switch],[role=checkbox]", scope());
    for (const s of sw) {
      const on = s.checked === true || s.getAttribute("aria-checked") === "true";
      if (!on) { s.click(); await sleep(300); }
    }
    return sw.length;
  }

  async function step() {
    const { running, data, done = {} } = await chrome.storage.local.get(["running", "data", "done"]);
    if (!running || !data) return;
    const mark = (k) => { done[k] = Date.now(); return chrome.storage.local.set({ done }); };
    const recent = (k, ms = 4000) => done[k] && Date.now() - done[k] < ms;
    const t = pageText();

    // Étape 6 : fin
    if (t.includes("votre compte a ete cree")) {
      const card = findCard();
      await chrome.storage.local.set({ running: false, status: "Compte créé ✔" + (card ? "" : " (numéro de carte non trouvé, voir Mon compte > Carte)") , ...(card ? { card } : {}) });
      return;
    }
    // Étape 5 : offres -> Valider
    if (t.includes("recevez les offres") && !recent("s5")) {
      setStatus("Offres : validation");
      if (clickable(/^valider$/)) await mark("s5");
      return;
    }
    // Étape 4 : créer la carte
    if (t.includes("creer une carte de fidelite") && !recent("s4", 3000)) {
      setStatus("Carte : acceptation des conditions");
      const card = findCard();
      if (card) await chrome.storage.local.set({ card });
      const n = await toggleAll();
      await sleep(300);
      const c2 = findCard();
      if (c2) await chrome.storage.local.set({ card: c2 });
      if (n && clickable(/^suivant$/)) await mark("s4");
      return;
    }
    // Étape 3 : choix carte
    if (t.includes("envie de profiter") && !recent("s3")) {
      setStatus("Carte : « Je crée une carte »");
      if (clickable(/je cree une carte/)) await mark("s3");
      return;
    }
    // Étape 2 : identité
    const fn = input(ph(/sandrine|prenom|first|given/));
    if (fn && !recent("s2", 6000)) {
      setStatus("Identité");
      await typeInto(fn, data.firstname);
      const ln = input(ph(/dupuis|\bnom\b|last|family/));
      if (ln) await typeInto(ln, data.lastname);
      const bd = input(ph(/jj|aaaa|naissance|birth/));
      if (bd) await typeInto(bd, data.birth.replace(/\D/g, ""));
      await sleep(500);
      if (clickable(/^suivant$/)) await mark("s2");
      return;
    }
    // Étape 1 : e-mail + mot de passe
    const pw = input((i) => i.type === "password");
    const em = input((i) => i.type === "email" || ph(/mail/)(i));
    if (em && pw && !recent("s1", 6000)) {
      setStatus("E-mail et mot de passe");
      await typeInto(em, data.email);
      await typeInto(pw, data.password);
      await sleep(500);
      if (clickable(/^(suivant|continuer|creer mon compte|creer un compte|valider|s.inscrire|inscription|creer)$/)) await mark("s1");
      else setStatus("E-mail/mot de passe saisis : cliquez sur le bouton de validation");
      return;
    }
    // Page d'accueil : ouvrir la création de compte
    if (!em && !pw && !recent("s0", 5000) && t.includes("pas encore de compte")) {
      setStatus("Accueil : « Créer mon compte »");
      if (clickable(/^creer mon compte$/)) await mark("s0"); // jamais "compte entreprise"
    }
  }

  window.addEventListener("error", (e) => log("window.error " + e.message));
  chrome.storage.onChanged.addListener((c) => { if (c.dumpReq) snapshot("DIAGNOSTIC"); });
  let lastSnap = 0;
  let busy = false;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await step();
      const st = await chrome.storage.local.get("running");
      if (st.running && Date.now() - lastSnap > 5000) { lastSnap = Date.now(); await snapshot("tick"); }
    } catch (e) { setStatus("Erreur : " + e.message); }
    busy = false;
  }, 1200);
})();
