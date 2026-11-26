/* ==========================================================================
   Configuration : les trois seuls réglages du site
   ========================================================================== */

// 1. Statut de disponibilité, lu depuis un Gist (modifiable sans commit).
//    Contenu de status.json : { "status": "busy", "company": "Orion Système" }
//    status : "open" | "listening" | "busy"
//    Gist : https://gist.github.com/Helldwin/ed97f23d834e028ed73da30411ae4927 (cache GitHub : 5 min)
const STATUS_URL = "https://gist.githubusercontent.com/Helldwin/ed97f23d834e028ed73da30411ae4927/raw/status.json";

// 2. Statistiques de visite Umami (sans cookies), instance umami.matiboux.com.
//    Vider UMAMI_WEBSITE_ID désactive les statistiques.
const UMAMI_SCRIPT = "https://umami.matiboux.com/tw.js";
const UMAMI_WEBSITE_ID = "757a98aa-a278-4e2c-a7b6-75a68bd017a2";

// 3. Compte GitHub et organisations dont l'activité récente est affichée.
const GITHUB_USER = "Helldwin";
const GITHUB_ORGS = ["2gether-asso"];

/* ========================================================================== */

const LANG = document.documentElement.lang.startsWith("en") ? "en" : "fr";

const T = {
  fr: {
    open: () => "Disponible · à l'écoute d'opportunités",
    listening: (c) => `En poste${c ? ` chez ${c}` : ""} · ouvert aux opportunités`,
    busy: (c) => `En poste${c ? ` chez ${c}` : ""}`,
    copied: "Adresse copiée",
    pushes: (n) => `${n} push${n > 1 ? "s" : ""} récent${n > 1 ? "s" : ""}`,
    noDesc: "Pas de description.",
    activityError: "Activité indisponible pour le moment.",
  },
  en: {
    open: () => "Available · open to opportunities",
    listening: (c) => `Employed${c ? ` at ${c}` : ""} · open to opportunities`,
    busy: (c) => `Currently employed${c ? ` at ${c}` : ""}`,
    copied: "Address copied",
    pushes: (n) => `${n} recent push${n > 1 ? "es" : ""}`,
    noDesc: "No description.",
    activityError: "Activity unavailable right now.",
  },
}[LANG];

/* ---------- Statut de disponibilité ---------- */

function applyStatus(status, company) {
  if (!T[status]) return;
  document.documentElement.dataset.status = status;
  if (company) document.querySelectorAll("[data-company]").forEach((el) => (el.textContent = company));
  const c = company || document.querySelector("[data-company]")?.textContent;
  document.querySelectorAll("[data-status-label]").forEach((el) => (el.textContent = T[status](c)));
}

applyStatus(document.documentElement.dataset.status);

if (STATUS_URL) {
  fetch(`${STATUS_URL}?t=${Date.now()}`, { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((d) => applyStatus(d.status, d.company))
    .catch(() => {});
}

/* ---------- Statistiques (Umami) ---------- */

function track(name, data) {
  window.umami?.track?.(name, data);
}

if (UMAMI_WEBSITE_ID) {
  const s = document.createElement("script");
  s.defer = true;
  s.src = UMAMI_SCRIPT;
  s.dataset.websiteId = UMAMI_WEBSITE_ID;
  s.dataset.domains = "quentin-helayel.me"; // ne compte pas les visites en local
  document.head.append(s);

  // Clics utiles : CV, liens sortants (LinkedIn, GitHub, projets en ligne)
  document.addEventListener("click", (ev) => {
    const a = ev.target.closest("a[href]");
    if (!a) return;
    const url = new URL(a.href, location.href);
    if (url.pathname.endsWith(".pdf")) track("cv-telechargement", { langue: LANG });
    else if (url.origin !== location.origin)
      track("lien-sortant", { site: url.hostname, url: url.href, texte: a.textContent.trim().slice(0, 60) });
  });
}

/* ---------- Compteurs automatiques ---------- */

const allProjects = document.querySelectorAll(".prow");
document.querySelectorAll('[data-count="projects"]').forEach((el) => (el.textContent = allProjects.length));
document.querySelectorAll('[data-count="live"]').forEach(
  (el) => (el.textContent = document.querySelectorAll(".prow [data-live]").length)
);

/* ---------- Filtre des projets ---------- */

const filters = document.querySelector(".filters");
if (filters) {
  const items = [...allProjects];
  const buttons = [...filters.querySelectorAll("button")];
  const match = (item, f) => f === "*" || item.dataset.cat.split(" ").includes(f);

  for (const btn of buttons) {
    const n = items.filter((i) => match(i, btn.dataset.filter)).length;
    btn.insertAdjacentHTML("beforeend", `<span class="count">${n}</span>`);
  }

  filters.addEventListener("click", (ev) => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
    items.forEach((item) => (item.hidden = !match(item, btn.dataset.filter)));
  });
}

/* ---------- Activité GitHub (API publique, mise en cache 1 h) ---------- */

const activityEl = document.querySelector("[data-github-activity]");

async function getJSON(url) {
  const r = await fetch(url, { headers: { Accept: "application/vnd.github+json" } });
  if (!r.ok) throw new Error(r.status);
  return r.json();
}

async function loadActivity() {
  const KEY = `gh-activity:${GITHUB_USER}`;
  try {
    const cached = JSON.parse(localStorage.getItem(KEY) || "null");
    if (cached && Date.now() - cached.t < 3600e3) return cached.data;
  } catch {}

  const [events, ...repoLists] = await Promise.all([
    getJSON(`https://api.github.com/users/${GITHUB_USER}/events/public?per_page=100`),
    getJSON(`https://api.github.com/users/${GITHUB_USER}/repos?per_page=100`),
    ...GITHUB_ORGS.map((o) => getJSON(`https://api.github.com/orgs/${o}/repos?per_page=100`).catch(() => [])),
  ]);

  const info = new Map(repoLists.flat().map((r) => [r.full_name, r]));
  const byRepo = new Map();
  for (const e of events) {
    if (e.type !== "PushEvent" && e.type !== "CreateEvent") continue;
    const cur = byRepo.get(e.repo.name) || { name: e.repo.name, last: e.created_at, pushes: 0 };
    if (e.type === "PushEvent") cur.pushes++;
    if (e.created_at > cur.last) cur.last = e.created_at;
    byRepo.set(e.repo.name, cur);
  }

  const data = [...byRepo.values()]
    .filter((r) => !info.get(r.name)?.private)
    .sort((a, b) => b.last.localeCompare(a.last))
    .slice(0, 6)
    .map((r) => {
      const i = info.get(r.name) || {};
      return { ...r, description: i.description || "", language: i.language || "", homepage: i.homepage || "" };
    });

  try { localStorage.setItem(KEY, JSON.stringify({ t: Date.now(), data })); } catch {}
  return data;
}

function relTime(iso) {
  const rtf = new Intl.RelativeTimeFormat(LANG, { numeric: "auto" });
  const s = (new Date(iso) - Date.now()) / 1000;
  const steps = [["year", 31536e3], ["month", 2592e3], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60]];
  for (const [unit, sec] of steps) if (Math.abs(s) >= sec) return rtf.format(Math.round(s / sec), unit);
  return rtf.format(0, "minute");
}

const esc = (str) => str.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

if (activityEl) {
  loadActivity()
    .then((repos) => {
      if (!repos.length) throw new Error("empty");
      activityEl.innerHTML = repos.map((r) => {
        const [owner, name] = r.name.split("/");
        return `<li><a href="https://github.com/${esc(r.name)}" target="_blank" rel="noopener">
          <span class="repo"><span>${esc(owner)}/</span>${esc(name)}</span>
          <p>${esc(r.description || T.noDesc)}</p>
          <span class="meta"><b>${esc(relTime(r.last))}</b>${r.language ? `<span>${esc(r.language)}</span>` : ""}${r.pushes ? `<span>${T.pushes(r.pushes)}</span>` : ""}</span>
        </a></li>`;
      }).join("");
    })
    .catch(() => {
      const fallback = activityEl.querySelector(".activity-empty");
      if (fallback) fallback.textContent = T.activityError;
    });
}

/* ---------- Copier l'adresse mail (repli sur mailto) ---------- */

document.querySelectorAll("[data-copy]").forEach((btn) => {
  const label = btn.querySelector("span");
  const original = label.textContent;
  btn.addEventListener("click", async () => {
    track("copie-mail", { langue: LANG });
    try {
      await navigator.clipboard.writeText(btn.dataset.copy);
      label.textContent = T.copied;
      setTimeout(() => (label.textContent = original), 1800);
    } catch {
      window.location.href = `mailto:${btn.dataset.copy}`;
    }
  });
});

/* ---------- Année du footer ---------- */

document.querySelectorAll("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));
