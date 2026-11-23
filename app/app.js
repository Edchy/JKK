// Järna Kung Fu – tiny hash-routed PWA. Content lives in content/*.json.
//
// Routes:
//   #/                       home: an overview, with shortcuts into the tabs
//   #/pass                   the chosen style's passes, its intro and "Innan du börjar"
//   #/kungfu, #/taichi       choose that style and show #/pass (Hem's cards, old links)
//   #/info                   "Innan du börjar", under Pass
//   #/ovningar               the chosen style's library, filtered by tag
//   #/ovningar/<exercise>    exercise, prev/next within the filtered library
//   #/pass/<pass>            a ready-made session
//   #/pass/<pass>/<exercise> exercise, prev/next within that pass
//   #/kor/<pass>/<n>         guided session with voice (see voice.js)

import { createSpeaker } from "./voice.js";
import { createMusic } from "./music.js";
import { exerciseLines, cueLines, finished, passExercises } from "./speech.js";
import { createLiveCoach, TEXT_ONLY } from "./live-coach.js";
import { exerciseContext, openingNote, resumeNote, pauseNote, unpauseNote, repeatNote, finishNote, asToolResult } from "./coach-context.js";

const view = document.getElementById("view");

let site;
let glossary = [];
const exercises = new Map();
const passes = new Map();
const styles = new Map();   // Kung Fu, Tai Chi: every pass and exercise belongs to one
const inPass = new Set();   // exercises in at least one pass (warm-ups count); the rest get a badge
const tagNames = new Map();
// The animals (Apa, Tiger, Björn): "Innan du börjar" explains them (Kung Fu) and
// each Kung Fu pass shows its one (emblem); exercises keep theirs in the data,
// but the app doesn't filter by them.
// The chosen style. Pass and Övningar share it, so the two tabs never disagree
// about where you are; it follows whatever pass or exercise you open.
let currentStyle = "";
const STYLE_KEY = "jkk-style";   // ...remembered on the phone
const libFilter = { tag: "" };   // the Övningar page's type filter

// ---------- data ----------
async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}
async function loadSite() {
  const [index, lib, ordbok] = await Promise.all([
    getJSON("content/index.json"),
    getJSON("content/exercises.json"),
    getJSON("content/ordbok.json"),
  ]);
  glossary = ordbok.terms.slice().sort((a, b) => a.term.localeCompare(b.term, "sv"));
  const words = glossary.flatMap((t) => t.match || []).sort((a, b) => b.length - a.length);
  if (words.length) glossRe = new RegExp(`(?<!\\p{L})(${words.join("|")})(?!\\p{L})`, "giu");
  site = index;
  lib.exercises.forEach((e) => exercises.set(e.id, e));
  site.passes.forEach((p) => passes.set(p.id, p));
  site.styles.forEach((s) => styles.set(s.id, s));
  site.passes.forEach((p) => passList(p).forEach((ex) => inPass.add(ex.id)));
  site.tags.forEach((t) => tagNames.set(t.id, t.name));
  let saved = null;
  try { saved = localStorage.getItem(STYLE_KEY); } catch {}
  currentStyle = styles.has(saved) ? saved : site.styles[0].id;
  markNewsRead();
}
const imgSrc = (ex, n) => `img/${ex.id}-${n}.webp`;
// warm-up first, each exercise carrying the amount this pass sets (speech.js)
const passList = (p) => passExercises(p, site.styles, (id) => exercises.get(id));
const stylePasses = (s) => site.passes.filter((p) => p.style === s.id);
const styleExercises = (s) => [...exercises.values()].filter((e) => e.style === s.id);
// "Tai Chi · Pass 1": both styles have a Pass 1
const passLabel = (p) => [styles.get(p.style)?.name, p.title].filter(Boolean).join(" · ");

// ---------- helpers ----------
const esc = (s = "") =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const paras = (arr = [], f = esc) => arr.map((t) => `<p>${f(t)}</p>`).join("");

// Glossary words in exercise text become tappable. Only the first
// occurrence of each term per page is marked, to keep the text calm.
let glossRe = null;
function glossifier() {
  const seen = new Set();
  return (text) => {
    const html = esc(text);
    if (!glossRe) return html;
    return html.replace(glossRe, (m) => {
      const t = glossary.find((g) => g.match?.includes(m.toLowerCase()));
      if (!t || seen.has(t.term)) return m;
      seen.add(t.term);
      return `<button class="gloss" data-term="${esc(t.term)}" aria-haspopup="dialog">${m}</button>`;
    });
  };
}
const ic = (name) => `<span class="i i-${name}" aria-hidden="true"></span>`;
const arrow = `<span class="arrow">${ic("arrow-right")}</span>`;
// the "Utforska" rows on Hem and on each style's page: [href, icon, name, sub]
const navRows = (rows) => `<ul class="list">${rows
  .map(
    ([href, icon, name, sub]) => `<li><a class="row" href="${href}">
      <span class="row-icon">${ic(icon)}</span>
      <div><div class="name">${esc(name)}</div><div class="sub">${esc(sub)}</div></div>
      ${arrow}</a></li>`
  )
  .join("")}</ul>`;
// "Innan du börjar" is the same for both styles; it's on both style pages, where a
// student goes before starting a pass
const infoRow = ["#/info", "nav-info", "Innan du börjar", "Läs det här först"];

function meta(ex) {
  const parts = [
    ex.dose && `${ic("clock")}${esc(ex.dose)}`,
    ...ex.tags.map((t) => esc(tagNames.get(t) || t)),
  ].filter(Boolean);
  return parts.length ? `<p class="meta">${parts.map((p) => `<span>${p}</span>`).join("")}</p>` : "";
}

const NO_PASS = `<span class="badge">Inte i något pass</span>`;

function thumb(ex) {
  if (ex.images) return `<span class="thumb-frame"><img class="thumb art" src="${imgSrc(ex, 1)}" alt="" loading="lazy"></span>`;
  return `<span class="thumb-video">${ex.video ? ic("play") : ""}</span>`;
}

// from: where the numbering starts; dose: false when the amount is said once above the list
// start: on a pass page, a row starts the pass's session at that exercise (the real
// pass, which counts in Din vecka), instead of opening a page to read
function exerciseRows(list, base, numbered, { from = 0, dose = true, start = "" } = {}) {
  return `<ul class="list">${list
    .map(
      (ex, i) => `<li${inPass.has(ex.id) ? "" : ` class="no-pass"`}><a class="row" ${
        start ? `href="#/kor/${start}/${from + i}" data-start="${start}" data-at="${from + i}"` : `href="${base}/${ex.id}"`
      }>
        ${numbered ? `<span class="num">${from + i + 1}</span>` : ""}
        ${thumb(ex)}
        <div><div class="name">${esc(ex.name)}</div>
          <div class="sub">${esc([ex.subtitle, dose && ex.dose, !ex.images && ex.video ? "Video" : ""].filter(Boolean).join(" · "))}</div>
          ${inPass.has(ex.id) ? "" : NO_PASS}</div>
        ${start ? `<span class="arrow">${ic("play")}</span>` : arrow}</a></li>`
    )
    .join("")}</ul>`;
}

function setPage({ title }) {
  document.title = title ? `${title} · Järna Kung Fu` : "Järna Kung Fu";
}

// ---------- views ----------
// "Nytt i appen" (index.json → news): the newest entry, on Hem until it's closed
// or its "until" date has passed. Closing it is remembered on the phone.
const NEWS_KEY = "jkk-news";
// A phone opening the app for the first time has nothing to catch up on, so it starts
// with the current news already read. No service worker in charge yet = the app has
// never been opened in this browser (an app saved to the iPhone home screen counts as new).
const FIRST_VISIT = "serviceWorker" in navigator && !navigator.serviceWorker.controller;
function markNewsRead() {
  if (FIRST_VISIT && site.news?.[0]) try { localStorage.setItem(NEWS_KEY, site.news[0].id); } catch {}
}
function newsCard() {
  const n = site.news?.[0];
  if (!n || (n.until && new Date().toISOString().slice(0, 10) > n.until)) return "";
  try { if (localStorage.getItem(NEWS_KEY) === n.id) return ""; } catch {}
  return `<section class="news-card" aria-label="Nytt i appen">
      <h2 class="news-title">${esc(n.title)}</h2>
      <p>${esc(n.text)}</p>
      <button class="banner-close" data-news-close="${esc(n.id)}" aria-label="Stäng">${ic("x")}</button>
    </section>`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-news-close]");
  if (!b) return;
  try { localStorage.setItem(NEWS_KEY, b.dataset.newsClose); } catch {}
  b.closest(".news-card").remove();
});

// ---------- Din vecka: the passes done this week, kept only on this phone ----------
// A pass counts when the student reaches its end (finish()) having had every exercise on
// screen: fewer reps is fine, skipping exercises isn't. The goal is the student's own
// (Inställningar → Pass per vecka, 1–7), else the instructor's "börja med att göra 3 pass
// i veckan" (index.json → week.goal).
const LOG_KEY = "jkk-log";
const GOAL_KEY = "jkk-goal";
function weekGoal() {
  let n = 0;
  try { n = Number(localStorage.getItem(GOAL_KEY)); } catch {}
  return n >= 1 && n <= 7 ? n : site.week?.goal || 3;
}
function readLog() {
  try { return JSON.parse(localStorage.getItem(LOG_KEY) || "[]"); } catch { return []; }
}
function logPass(p) {
  const log = readLog();
  const last = log.at(-1);
  // going back from "Bra jobbat!" and finishing again isn't a second pass
  if (last?.pass === p.id && Date.now() - new Date(last.at) < 15 * 60e3) return;
  log.push({ pass: p.id, at: new Date().toISOString() });
  try { localStorage.setItem(LOG_KEY, JSON.stringify(log.slice(-100))); } catch {} // months of training
}
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
// a Swedish week starts on Monday
const weekStart = () => { const d = midnight(new Date()); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; };
const DAY_NAMES = ["söndags", "måndags", "tisdags", "onsdags", "torsdags", "fredags", "lördags"];
// "i dag", "i går", "i tisdags", then a date
function whenText(at) {
  const d = new Date(at);
  const ago = Math.round((midnight(new Date()) - midnight(d)) / 864e5); // round: DST days are 23 or 25 h
  if (ago === 0) return "i dag";
  if (ago === 1) return "i går";
  if (ago < 7) return `i ${DAY_NAMES[d.getDay()]}`;
  return `den ${d.toLocaleDateString("sv-SE", { day: "numeric", month: "long" })}`;
}
function weekCard() {
  const goal = weekGoal();
  const log = readLog().filter((e) => passes.has(e.pass)); // a removed pass doesn't count
  const done = log.filter((e) => new Date(e.at) >= weekStart()).length;
  const last = log.at(-1);
  const p = last && passes.get(last.pass);
  const dots = Array.from({ length: Math.max(goal, done) }, (_, k) => `<span class="week-dot${k < done ? " done" : ""}"></span>`).join("");
  return `<h2 class="section-title">Din vecka</h2>
    <section class="week-card" aria-label="Din vecka">
      <p class="week-count"><span class="week-dots" aria-hidden="true">${dots}</span>
        ${done < goal ? `${done} av ${goal} pass` : `${done} pass`} den här veckan</p>
      ${
        p
          ? `<div class="week-last"><p>Senast: ${esc(passLabel(p))}, ${whenText(last.at)}</p>
              <button class="btn" data-start="${p.id}">${ic("play")}Kör igen</button></div>`
          : `<p class="week-note">Börja med att göra ${goal} pass i veckan och utvärdera efter.</p>`
      }
    </section>`;
}

// Dagens tanke: one line a day from index.json → tips, in turn: the instructor's own
// sentences from "Innan du börjar", and quotes ("by" names who said it)
function tipCard() {
  const tips = site.tips?.lines || [];
  if (!tips.length) return "";
  const n = LIVE ? (testTip ??= nextTestTip()) : Math.round(midnight(new Date()) / 864e5);
  const t = tips[n % tips.length];
  // a quote, not a card: the instructor's lines lead to the rest of the advice
  return `<h2 class="section-title">Dagens tanke</h2>
    <figure class="tip">
      <blockquote><p>${esc(t.text)}</p></blockquote>
      <figcaption>— ${t.by ? esc(t.by) : `<a href="#/info">Innan du börjar</a>`}</figcaption>
    </figure>`;
}
// Test phones and localhost: the next line every time the app starts (a refresh), so
// all of them can be seen one after another; it stays put while you move around
let testTip;
function nextTestTip() {
  let n = 0;
  try {
    const last = localStorage.getItem("jkk-tip-test");
    n = last === null ? 0 : Number(last) + 1 || 0;
    localStorage.setItem("jkk-tip-test", n);
  } catch {}
  return n;
}

// The front page: how your week is going, the two styles (shortcuts into the Pass
// tab), and one piece of advice. Everything else has its own tab.
function homeView() {
  setPage({});
  view.innerHTML = `
    <div class="home-top">
      <h1 class="home-brand"><img class="home-logo" src="img/jarna-round-logo.svg" width="800" height="800" alt="${esc(site.program)}" fetchpriority="high"></h1>
    </div>
    ${installBanner()}
    ${newsCard()}
    ${weekCard()}

    <h2 class="section-title">Träna</h2>
    <div class="style-cards">
      ${site.styles
        .map(
          // a shortcut: chooses the style and opens the Pass tab (route())
          (s) => `<a class="style-card" href="#/${s.id}">
            <span class="name">${esc(s.name)}</span>
            <span class="sub">${stylePasses(s).length} pass</span></a>`
        )
        .join("")}
    </div>

    ${tipCard()}
    <p class="home-note">${esc(site.members.text)} <a href="${esc(site.members.link.url)}" target="_blank" rel="noopener">${esc(site.members.link.text)}</a></p>`;
  wireInstallBanner();
}

// ---------- Kung Fu | Tai Chi: the choice the Pass and Övningar tabs share ----------
function setStyle(id) {
  if (id !== currentStyle) libFilter.tag = ""; // the other style has other types
  currentStyle = id;
  try { localStorage.setItem(STYLE_KEY, id); } catch {}
}
const styleSwitch = () => `<div class="segmented style-switch" role="radiogroup" aria-label="Stil">
    ${site.styles.map((s) => `<button role="radio" data-style="${s.id}" aria-checked="${s.id === currentStyle}">${esc(s.name)}</button>`).join("")}
  </div>`;
// render: redraws the page for the new style; focus stays on the switch
function wireStyleSwitch(render) {
  view.querySelectorAll("[data-style]").forEach((b) =>
    b.addEventListener("click", () => {
      setStyle(b.dataset.style);
      render();
      view.querySelector(`[data-style="${b.dataset.style}"]`)?.focus();
    })
  );
}

// ---------- Pass: the chosen style's passes ----------
// Its intro (Kung Fu: how to choose an animal), its passes and "Innan du börjar".
// a pass's line under its name: what it trains (Apa 1: "Smidighet, …"), or its size
const passSub = (p) => p.subtitle || `${passList(p).length} övningar`;
// Decorative artwork: the adjacent workout name supplies the accessible label.
// Alpha masks let the approved ink drawings follow every theme, including Wudang.
const PASS_EMBLEMS = ["apa", "tiger", "bjorn", "trana", "koi", "skoldpadda"];
const passEmblem = (p) => PASS_EMBLEMS.includes(p.emblem)
  ? `<span class="pass-emblem pass-emblem-${p.emblem}" aria-hidden="true"></span>`
  : "";
// A pass's card: the whole card opens the pass (its page has the one Starta button).
// The animal drawing sits quietly behind, on the right, bleeding off the edge.
const passItems = (list) => `<ul class="list pass-list">${list
  .map(
    (p) => `<li><a class="pass-card" href="#/pass/${p.id}">
      <span class="pass-text"><span class="name">${esc(p.title)}</span><span class="sub">${esc(passSub(p))}</span></span>
      ${PASS_EMBLEMS.includes(p.emblem) ? `<span class="pass-art pass-emblem-${p.emblem}" aria-hidden="true"></span>` : ""}</a></li>`
  )
  .join("")}</ul>`;

function passesView() {
  setPage({ title: "Pass" });
  const s = styles.get(currentStyle);
  const list = stylePasses(s);
  view.innerHTML = `
    <div class="page-head">
      <h1 class="page-title">Pass</h1>
      ${styleSwitch()}
      ${(s.intro || [`${list.length} färdiga pass. Gör övningarna i ordning.`]).map((t) => `<p class="lead">${esc(t)}</p>`).join("")}
    </div>
    ${passItems(list)}
    ${navRows([infoRow])}`;
  wireStyleSwitch(passesView);
}

// ---------- Övningar: one style's library, filtered by type ----------
const libList = () =>
  [...exercises.values()].filter((e) => e.style === currentStyle && (!libFilter.tag || e.tags.includes(libFilter.tag)));

function libraryView() {
  setPage({ title: "Övningar" });
  view.innerHTML = `
    <div class="page-head">
      <h1 class="page-title">Övningar</h1>
      ${styleSwitch()}
      <p class="lead" id="lib-lead"></p>
    </div>
    <div class="chips" role="group" aria-label="Typ" id="lib-chips"></div>
    <div id="ex-list"></div>`;
  const render = () => {
    const all = styleExercises(styles.get(currentStyle));
    const list = libList();
    // only the types this style's exercises use
    const used = site.tags.filter((t) => all.some((e) => e.tags.includes(t.id)));
    view.querySelector("#lib-chips").innerHTML = used
      .map((t) => `<button class="chip" data-tag="${t.id}" aria-pressed="${t.id === libFilter.tag}">${esc(t.name)}</button>`)
      .join("");
    view.querySelector("#lib-lead").textContent = libFilter.tag
      ? `${list.length} av ${all.length} övningar.`
      : `${all.length} övningar. Filtrera på typ.`;
    view.querySelector("#ex-list").innerHTML = exerciseRows(list, "#/ovningar", false);
    view.querySelectorAll("[data-style]").forEach((b) => b.setAttribute("aria-checked", b.dataset.style === currentStyle));
  };
  // a type chip toggles: tap the active one again to show all types
  view.querySelector("#lib-chips").addEventListener("click", (e) => {
    const c = e.target.closest("[data-tag]");
    if (!c) return;
    libFilter.tag = libFilter.tag === c.dataset.tag ? "" : c.dataset.tag;
    render();
  });
  wireStyleSwitch(render);
  render();
}

// ---------- Inställningar (its own tab) ----------
// Utseende: Papper (the default), Siden, Lotus or Wudang (dark). The colours are in style.css
// (:root[data-theme="…"]); index.html applies a saved choice before the first paint
// (add a new theme's id to its list too).
const THEMES = [
  { id: "papper", label: "Papper" },
  { id: "siden", label: "Siden" },
  { id: "lotus", label: "Lotus" },
  { id: "wudang", label: "Wudang" },
];
const THEME_KEY = "jkk-theme";
const theme = () => (THEMES.some((t) => t.id === document.documentElement.dataset.theme) ? document.documentElement.dataset.theme : "papper");
const themeChoice = () =>
  `<div class="theme-picker" role="radiogroup" aria-label="Utseende">${THEMES.map(
    (t) => `<button class="theme-opt" role="radio" data-theme-choice="${t.id}" aria-checked="${t.id === theme()}">
        <span class="theme-preview" aria-hidden="true"><span class="tp-card"></span><span class="tp-btn"></span><span class="tp-bar"><span class="tp-tab"></span></span></span>${esc(t.label)}
      </button>`
  ).join("")}</div>`;
function setTheme(id) {
  const apply = () => {
    if (id === "papper") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = id;
    document.querySelectorAll("[data-theme-choice]").forEach((b) => b.setAttribute("aria-checked", b.dataset.themeChoice === id));
    syncThemeColor();
  };
  try { id === "papper" ? localStorage.removeItem(THEME_KEY) : localStorage.setItem(THEME_KEY, id); } catch {}
  // a short cross-fade where the browser can (View Transitions), instant elsewhere
  if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(apply);
  else apply();
}
// the browser's own bar (and the installed app's status bar) follows the page colour
function syncThemeColor() {
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", getComputedStyle(document.documentElement).getPropertyValue("--bg").trim());
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-theme-choice]");
  if (b && b.dataset.themeChoice !== theme()) setTheme(b.dataset.themeChoice);
});
syncThemeColor();
// Pass per vecka: the weekly goal, 1–7 passes, saved on the phone; the instructor's number until the student picks one
const goalChoice = () => `<div class="segmented goal-choice" role="radiogroup" aria-label="Pass per vecka">${[1, 2, 3, 4, 5, 6, 7]
  .map((n) => `<button role="radio" data-goal="${n}" aria-checked="${n === weekGoal()}">${n}</button>`)
  .join("")}</div>`;
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-goal]");
  if (!b) return;
  try { localStorage.setItem(GOAL_KEY, b.dataset.goal); } catch {}
  document.querySelectorAll("[data-goal]").forEach((x) => x.setAttribute("aria-checked", x === b));
});
// "Fel eller förslag?": opens the student's mail app with the address and a
// short template filled in (index.json → feedback)
function feedbackRow() {
  const f = site.feedback;
  const href = `mailto:${f.email}?subject=${encodeURIComponent(f.subject)}&body=${encodeURIComponent(f.body)}`;
  return `<a class="row" href="${esc(href)}"><div><div class="name">${esc(f.title)}</div>
      <div class="sub">${esc(f.sub.replace("{email}", f.email))}</div></div>${arrow}</a>`;
}
// Not in the tab bar, so these pages get a ✕ where the cog sits on Hem: one level up.
const pageHead = (title, up, label) =>
  `<div class="page-head with-close"><h1 class="page-title">${esc(title)}</h1>
    <a class="icon-btn" href="${up}" aria-label="${esc(label)}">${ic("x")}</a></div>`;
// a tab of its own, so no close button
function settingsView() {
  setPage({ title: "Inställningar" });
  const sound = voiceChoice(site.passes.some(passMusic));
  view.innerHTML = `
    <div class="page-head"><h1 class="page-title">Inställningar</h1></div>
    ${
      sound
        ? `<section class="settings-group">
            <h2 class="section-title">${modes().length > 1 ? "Röst under passet" : "Musik"}</h2>
            ${sound}
          </section>`
        : ""
    }
    <section class="settings-group">
      <h2 class="section-title">Utseende</h2>
      ${themeChoice()}
    </section>
    <section class="settings-group">
      <h2 class="section-title">Pass per vecka</h2>
      ${goalChoice()}
      <p class="mode-hint">Börja med ${site.week?.goal || 3} och utvärdera efter.</p>
    </section>
    <section class="settings-group">
      <h2 class="section-title">Uppdateringar</h2>
      <div class="settings-card">
        <p data-update-status>Appen uppdaterar sig själv när du öppnar den med internet.</p>
        <button class="sheet-link" data-check-update>${ic("repeat")}Sök efter uppdatering</button>
        <p class="app-version" data-version></p>
      </div>
    </section>
    ${
      LIVE && prefs.liveOk
        ? `<section class="settings-group">
            <h2 class="section-title">Live-coachen</h2>
            <div class="settings-card">
              <p>Du har godkänt att prata med live-coachen.</p>
              <button class="sheet-link" data-withdraw>${ic("x")}${esc(site.privacy.withdraw)}</button>
            </div>
          </section>`
        : ""
    }
    <ul class="list settings-links">
      ${INSTALL_OPEN ? `<li><a class="row" href="#/installera"><div><div class="name">${esc(site.install.title)}</div></div>${arrow}</a></li>` : ""}
      <li><a class="row" href="#/installningar/integritet"><div><div class="name">${esc(site.privacy.link)}</div></div>${arrow}</a></li>
      <li>${feedbackRow()}</li>
    </ul>
    ${musicCredits()}
    ${
      TESTER
        ? `<p class="tester-note">Testläge: röst, musik och live-coachen är på för den här telefonen. <a href="?tester=off#/installningar">Stäng av</a></p>`
        : // an app saved to the iPhone home screen has its own storage and no address bar,
          // so ?tester=… can't reach it – the code can be typed here instead
          `<details class="tester-note"><summary>Testkod</summary>
            <form class="tester-form"><input name="code" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Testkod">
              <button class="btn">Spara</button></form></details>`
    }`;
  showVersion();
  view.querySelector(".tester-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const code = e.target.code.value.trim();
    if (!code) return;
    try { localStorage.setItem("jkk-tester", code); } catch {}
    location.reload(); // TESTER is read once at start
  });
}

function passView(p) {
  setPage({ back: "#/pass", title: p.title });
  const list = passList(p);
  const base = `#/pass/${p.id}`;
  // the style's shared warm-up gets its own heading; its amount is on each exercise in the session
  const w = styles.get(p.style)?.warmup;
  const warm = list.filter((ex) => ex.warmup);
  const rows = warm.length
    ? `<h2 class="section-title">${esc(w.title)}</h2>
      ${exerciseRows(warm, base, true, { dose: false, start: p.id })}
      <h2 class="section-title">${esc(p.title)}</h2>
      ${exerciseRows(list.slice(warm.length), base, true, { from: warm.length, start: p.id })}`
    : exerciseRows(list, base, true, { start: p.id });
  view.innerHTML = `
    <div class="page-head">
      <div class="eyebrow">${esc([styles.get(p.style)?.name, "Färdigt pass"].filter(Boolean).join(" · "))}</div>
      <h1 class="page-title pass-title">${passEmblem(p)}${esc(p.title)}</h1>
      <p class="lead">${esc([p.subtitle, `${list.length} övningar. Gör dem i ordning.`].filter(Boolean).join(". "))}</p>
      ${(p.intro || []).map((t) => `<p class="lead">${esc(t)}</p>`).join("")}
      <button class="btn start-btn" data-start="${p.id}">${ic("play")}Starta pass</button>
      ${voiceChoice(passMusic(p))}
    </div>
    ${rows}`;
}

// {days} and {contact} in the privacy texts
const privacyText = (t) =>
  t.replaceAll("{days}", site.privacy.days)
    .replaceAll("{owner}", site.privacy.owner || "appens ägare")
    .replaceAll("{contact}", site.privacy.contact || "appens ägare");

// Its own page under Info, so "Innan du börjar" stays about training.
function privacyView() {
  const pr = site.privacy;
  setPage({ title: pr.title });
  view.innerHTML = `
    ${pageHead(pr.title, "#/installningar", "Tillbaka till inställningar")}
    <section class="privacy" id="integritet">
      <dl class="glossary">${pr.sections
        .filter((s) => LIVE || !s.liveOnly)
        .map((s) => `<div class="term"><dt>${esc(s.title)}</dt><dd>${esc(privacyText(s.text))}${
          s.link ? `<a class="privacy-link" href="${esc(s.link.url)}" target="_blank" rel="noopener">${esc(s.link.text)}</a>` : ""
        }</dd></div>`)
        .join("")}</dl>
    </section>`;
}

function infoView() {
  setPage({ title: "Innan du börjar" });
  view.innerHTML = `
    ${pageHead("Innan du börjar", "#/pass", "Tillbaka till pass")}
    ${site.principles
      .filter(mine)
      .map(
        (p) => `<section class="principle"><h3>${esc(p.title)}</h3>
          ${p.lead ? `<p class="lead">${esc(p.lead)}</p>` : ""}
          <ul class="points">${p.animals ? animalPoints() : ""}${(p.steps || [])
            .filter(mine)
            .map((st) => `<li><h4>${esc(st.title)}</h4><p>${esc(st.text)}</p></li>`)
            .join("")}</ul></section>`
      )
      .join("")}
`;
}
// a section or point with a style shows only for that style (Kung Fu's animals, its sets and tempo)
const mine = (x) => !x.style || x.style === currentStyle;
// what each animal trains (index.json → animals), not the passes by name, so it
// stays true when Apa 2 and the rest arrive
const animalPoints = () =>
  site.animals
    .map((a) => `<li class="animal-point">${passEmblem({ emblem: a.id })}<div><h4>${esc(a.name)}</h4><p>${esc(a.description)}</p></div></li>`)
    .join("");

// withdraw consent: the next live session asks again
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-withdraw]");
  if (!b) return;
  prefs.liveOk = false;
  savePrefs();
  b.replaceWith(htmlToNode(`<p class="lead">Klart. Coachen frågar igen nästa gång du väljer live.</p>`));
});

// ---------- Glossary word sheet ----------
const SHEETS = {
  mode: {
    title: () => (modes().length < 2 ? "Musik" : passMusic(run?.pass) ? "Röst och musik" : "Röst under passet"),
    body: () => (modes().length > 1 ? modePicker() : "") + (passMusic(run?.pass) ? `<div class="sheet-music">${musicSwitch()}</div>` : ""),
  },
  consent: {
    title: () => site.privacy.live.title,
    body: () => `
      <ul class="consent-points">${site.privacy.live.points.map((t) => `<li>${esc(privacyText(t))}</li>`).join("")}</ul>
      <button class="btn consent-yes" data-consent="yes">${ic("waveform")}${esc(site.privacy.live.accept)}</button>
      <p class="consent-or">${esc(site.privacy.live.or)}</p>
      <div class="consent-actions">${MODES.filter((m) => m.id !== "live")
        .map((m) => `<button class="sheet-link" data-consent="${m.id}">${ic(m.icon)}${esc(m.label)}</button>`)
        .join("")}</div>
      <a class="sheet-link" href="#/installningar/integritet">${ic("info")}Läs mer om integritet</a>`,
  },
  term: {
    title: () => currentTerm.term,
    body: () => `<p>${esc(currentTerm.text)}</p>`,
  },
};

function sheet(id) {
  let d = document.getElementById(id);
  if (d) return d;
  d = document.createElement("dialog");
  d.id = id;
  d.className = "sheet";
  d.setAttribute("aria-labelledby", `${id}-title`);
  d.innerHTML = `<div class="sheet-inner">
      <div class="sheet-grab" aria-hidden="true"></div>
      <div class="sheet-head">
        <h2 id="${id}-title" tabindex="-1" autofocus>${esc(SHEETS[id].title())}</h2>
        <button class="sheet-close" aria-label="Stäng">${ic("x")}</button>
      </div>
      ${SHEETS[id].body()}
    </div>`;
  d.querySelector(".sheet-close").addEventListener("click", () => d.close());
  // tap on the dimmed backdrop closes
  d.addEventListener("click", (e) => e.target === d && d.close());
  // drag the handle/header down to close (phone bottom-sheet behaviour)
  let y0 = null;
  const drag = d.querySelector(".sheet-inner");
  drag.addEventListener("touchstart", (e) => {
    if (d.scrollTop > 0 || !e.target.closest(".sheet-grab, .sheet-head")) return;
    y0 = e.touches[0].clientY;
  }, { passive: true });
  drag.addEventListener("touchmove", (e) => {
    if (y0 === null) return;
    d.style.transform = `translateY(${Math.max(0, e.touches[0].clientY - y0)}px)`;
  }, { passive: true });
  drag.addEventListener("touchend", (e) => {
    if (y0 === null) return;
    const dy = e.changedTouches[0].clientY - y0;
    y0 = null;
    d.style.transform = "";
    if (dy > 90) d.close();
  });
  document.body.append(d);
  return d;
}

let currentTerm = null;
view.addEventListener("click", (e) => {
  const g = e.target.closest("[data-term]");
  if (!g) return;
  currentTerm = glossary.find((t) => t.term === g.dataset.term);
  document.getElementById("term")?.remove(); // content changes per word
  sheet("term").showModal();
});

// ctx: { base, label, list, back, numbered }
function exerciseView(ex, ctx) {
  const i = ctx.list.indexOf(ex);
  const prev = ctx.list[i - 1];
  const next = ctx.list[i + 1];
  setPage({ back: ctx.back, title: ex.name });

  const steps = ex.steps || [];
  const figure = ex.images
    ? `<figure class="figure">${Array.from({ length: ex.images }, (_, k) =>
        `<img class="art" src="${imgSrc(ex, k + 1)}" alt="${esc(ex.name)}${ex.images > 1 ? `, del ${k + 1}` : ""}" decoding="async">`
      ).join("")}</figure>`
    : "";

  // Instructions are always an ordered list. Step-by-step exercises number
  // by the picture numbers printed in the illustration ("3–4"); steps
  // without picture numbers count 1, 2, 3. A step's title is optional.
  const g = glossifier();
  const instructions = steps.length
    ? `<ol class="instructions">${steps
        .map((s) => `<li${s.bild ? ` data-n="${bildNum(s.bild)}"` : ""}><div>${s.title ? `<h3>${esc(s.title)}</h3>` : ""}<p>${g(s.text)}</p></div></li>`)
        .join("")}</ol>`
    : `<ol class="instructions">${(ex.text || []).map((t) => `<li><div><p>${g(t)}</p></div></li>`).join("")}</ol>`;
  const notes = steps.length && ex.text ? `<div class="notes">${paras(ex.text, g)}</div>` : "";

  view.innerHTML = `
    <div class="page-head">
      <div class="eyebrow">${esc(ctx.label)}${ctx.numbered ? ` · ${i + 1} av ${ctx.list.length}` : ""}</div>
      <h1 class="page-title">${esc(ex.name)}</h1>
      ${ex.subtitle ? `<p class="lead">${esc(ex.subtitle)}</p>` : ""}
      ${inPass.has(ex.id) ? "" : NO_PASS}
      ${meta(ex)}
      ${ex.how ? `<div class="dose-how">${paras(ex.how, g)}</div>` : ""}
      ${videoBlock(ex)}
    </div>

    ${figure}

    <section class="section">
      <h2 class="section-title">Så gör du</h2>
      ${ex.focus ? `<p class="focus">${g(ex.focus)}</p>` : ""}
      ${instructions}
      ${notes}
    </section>

    ${adaptBlock(ex, g)}

    <nav class="pager" aria-label="Övningar">
      ${prev ? `<a class="prev" href="${ctx.base}/${prev.id}"><span class="k">${ic("arrow-left")}Föregående</span><span class="n">${esc(prev.name)}</span></a>` : ""}
      ${next ? `<a class="next" href="${ctx.base}/${next.id}"><span class="k">Nästa${ic("arrow-right")}</span><span class="n">${esc(next.name)}</span></a>` : ""}
    </nav>`;

  wireVideos();
}

// "Anpassa": easier or harder ways to do an exercise; text runs through fmt (glossary words or plain)
const adaptBlock = (ex, fmt) =>
  ex.variations?.length
    ? `<section class="section"><h2 class="section-title">Anpassa</h2>${ex.variations
        .map((v) => `<div class="variation"><span class="label">${esc(v.label)}</span><p>${fmt(v.text)}</p></div>`)
        .join("")}</section>`
    : "";

const bildNum = (f) => (f.length > 1 ? `${f[0]}–${f[f.length - 1]}` : `${f[0]}`);

function videoBlock(ex) {
  const vids = [];
  if (ex.video) vids.push({ id: ex.video, title: "Se video" });
  (ex.extraVideos || []).forEach((v) => vids.push(v));
  if (!vids.length) return "";
  return `<div class="videos">${vids
    .map((v) => `<button class="video-link" data-video="${esc(v.id)}">${ic("play")}<span>${esc(v.title)}</span></button>`)
    .join("")}</div><p class="video-note" hidden></p>`;
}

function wireVideos() {
  view.querySelectorAll("[data-video]").forEach((b) =>
    b.addEventListener("click", () => {
      const note = view.querySelector(".video-note");
      if (!navigator.onLine) {
        note.textContent = "Du är offline – videon kan inte visas just nu.";
        note.hidden = false;
        return;
      }
      note.hidden = true;
      view.querySelector(".video-frame")?.remove();
      view.querySelector(".videos").insertAdjacentHTML(
        "afterend",
        `<div class="video-frame"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(b.dataset.video)}?autoplay=1&rel=0&playsinline=1"
          title="${esc(b.textContent)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>`
      );
    })
  );
}

// ---------- Installera appen ----------
// The Hem banner and the Inställningar row. A saved app stays tied to the address it was
// saved from, so workers.dev is the app's address for good: moving would mean everyone
// removes the app and adds it again. false hides both; the guide still opens at #/installera.
const INSTALL_OPEN = true;
const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
// phones and tablets – where "add to home screen" means something
const isMobile = () => isIOS() || /android/i.test(navigator.userAgent) || matchMedia("(pointer: coarse)").matches;
// Messenger, Instagram, Facebook… open links in their own built-in browser, which can't
// save to the home screen. ("; wv)" is any Android app's built-in browser.)
const inAppBrowser = () => /FBAN|FBAV|FB_IAB|Instagram|Snapchat|TikTok|musical_ly|LinkedInApp|Line\/|; wv\)/i.test(navigator.userAgent);
let installTab = null; // "ios" | "android" – starts as the visitor's own platform

// **bold** and {icon} in the guide's texts (everything else is escaped)
const rich = (t) =>
  esc(t)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\{([a-z-]+)\}/g, (_, name) => `<span class="key-icon">${ic(name)}</span>`);

function installView() {
  const g = site.install;
  setPage({ title: g.title });
  installTab ??= isIOS() ? "ios" : "android";
  const steps = g[installTab];
  const clip = g.video?.[installTab];
  view.innerHTML = `
    <div class="page-head">
      <h1 class="page-title">${esc(g.title)}</h1>
      <p class="lead">${esc(standalone() ? g.installed : g.lead)}</p>
      ${!standalone() && inAppBrowser() ? `<p class="install-inapp">${rich(g.inApp[isIOS() ? "ios" : "android"])}</p>` : ""}
      <div id="install"></div>
    </div>
    <div class="segmented install-tabs" role="tablist" aria-label="Telefon">
      ${[["ios", "iPhone"], ["android", "Android"]]
        .map(([id, label]) => `<button role="tab" data-install-tab="${id}" aria-selected="${id === installTab}" aria-checked="${id === installTab}">${esc(label)}</button>`)
        .join("")}
    </div>
    ${clip
      ? `<button class="install-video" aria-label="${esc(clip.label)}">
          <video src="img/${esc(clip.file)}" poster="img/${esc(clip.poster)}" width="584" height="1264" muted loop playsinline preload="metadata"></video>
          <span class="install-video-play" aria-hidden="true">${ic("play")}</span>
        </button>`
      : ""}
    <ol class="instructions install-steps">${steps
      .map(
        (st) => `<li><div>
          <p>${rich(st.text)}</p>
          ${st.img ? `<img class="install-shot" src="img/${esc(st.img)}" alt="" loading="lazy">` : ""}
        </div></li>`
      )
      .join("")}</ol>`;
  view.querySelectorAll("[data-install-tab]").forEach((b) =>
    b.addEventListener("click", () => { installTab = b.dataset.installTab; installView(); })
  );
  installVideo(view.querySelector(".install-video"));
  renderInstallHint();
}

// The guide's clip loops on its own, silently. Tap to pause or play. It waits with a
// play button when the student asked for less motion, or when the phone won't
// autoplay (an iPhone in Low Power Mode).
function installVideo(box) {
  if (!box) return;
  const video = box.querySelector("video");
  const show = () => box.classList.toggle("paused", video.paused);
  video.addEventListener("play", show);
  video.addEventListener("pause", show);
  box.addEventListener("click", () => (video.paused ? video.play().catch(() => {}) : video.pause()));
  show();
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) video.play().catch(show);
}

// The banner on Hem: shown in a phone's browser until the app is installed (or dismissed).
const BANNER_KEY = "jkk-install-banner";
function installBanner() {
  let hidden = false;
  try { hidden = localStorage.getItem(BANNER_KEY) === "hidden"; } catch {}
  if (!INSTALL_OPEN || standalone() || hidden || !isMobile()) return "";
  const b = site.install.banner;
  return `<section class="install-banner" aria-label="${esc(site.install.title)}">
      <span class="row-icon">${ic("download")}</span>
      <div class="install-banner-body">
        <h2 class="install-banner-title">${esc(site.install.title)}</h2>
        <p>${esc(b.text)}</p>
        <div class="install-banner-actions">
          <button class="btn" data-install-now hidden>${ic("download")}${esc(b.install)}</button>
          <a class="btn" href="#/installera">${esc(b.how)}</a>
        </div>
      </div>
      <button class="banner-close" data-banner-close aria-label="Dölj">${ic("x")}</button>
    </section>`;
}
function wireInstallBanner() {
  const banner = view.querySelector(".install-banner");
  if (!banner) return;
  banner.querySelector("[data-banner-close]").addEventListener("click", () => {
    try { localStorage.setItem(BANNER_KEY, "hidden"); } catch {}
    banner.remove();
  });
  // Android/Chrome: install with one tap; the guide link becomes the secondary option
  const now = banner.querySelector("[data-install-now]");
  const how = banner.querySelector('a[href="#/installera"]');
  now.hidden = !deferredPrompt;
  how.classList.toggle("ghost", !!deferredPrompt);
  now.onclick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    deferredPrompt = null;
    if (outcome === "accepted") banner.remove();
    else wireInstallBanner();
  };
}

let deferredPrompt = null;
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  renderInstallHint();
  wireInstallBanner(); // Chrome's offer often arrives after the page has rendered
});

// Chrome on Android (and desktop) can install directly – then one button is enough.
function renderInstallHint() {
  const slot = document.getElementById("install");
  if (!slot) return;
  if (!deferredPrompt || standalone()) return (slot.innerHTML = "");
  slot.innerHTML = `<button class="btn install-now">${ic("download")}${esc(site.install.now)}</button>`;
  slot.querySelector("button").addEventListener("click", async () => {
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    slot.innerHTML = "";
  });
}

// ---------- Guided session: "Starta pass" ----------
// #/kor/<pass>/<n>  – full-screen, one exercise at a time, in the student's
// chosen voice mode:
//   silent    – images and text only
//   recorded  – recorded coach (speech.js + voice.js), cues while you work
//   live      – a conversation with the ElevenLabs agent (live-coach.js);
//               falls back to "recorded" if it can't connect
// Nästa (or the live coach's next_exercise tool) moves on.

const CUE_FIRST = 20000;   // first encouragement this long after the explanation
const CUE_EVERY = 25000;   // then this often, until the exercise's cues run out
let t0 = 0;
const log = (...a) => console.debug(`[voice] ${((performance.now() - t0) / 1000).toFixed(2)}s`, ...a);

// ---- Test mode: the live coach is only for the owner while it's being tested ----
// (it costs per minute). Open the app once with ?tester=<code> (or type it under
// Inställningar → Testkod) and this phone remembers the code. Without it the
// student chooses between Tyst and Inspelad röst – the recorded voice is free and
// works offline. The real lock for the live coach is on the server: worker.js only
// hands out tickets when the code (sent as X-Tester) matches its TESTER_KEY
// secret. Locally, the live coach is on.
const TESTER = (() => {
  const fromUrl = new URLSearchParams(location.search).get("tester");
  try {
    if (fromUrl === "off") localStorage.removeItem("jkk-tester");
    else if (fromUrl) localStorage.setItem("jkk-tester", fromUrl);
    if (fromUrl) history.replaceState(null, "", location.pathname + location.hash); // keep the code out of the address bar
    return localStorage.getItem("jkk-tester") || "";
  } catch {
    return fromUrl && fromUrl !== "off" ? fromUrl : "";
  }
})();
const LIVE = !!TESTER || ["localhost", "127.0.0.1"].includes(location.hostname);

// ---- First release: no sound for students ----
// The recorded voice and the background music come back one at a time: set these
// to true (and SOUND_CACHE in sw.js, so they work offline). The test phone and
// localhost keep everything, live coach included.
const VOICE_OPEN = false;
const MUSIC_OPEN = false;
const VOICE = VOICE_OPEN || LIVE;
const MUSIC = MUSIC_OPEN || LIVE;

// ---- Voice mode: the student's choice, remembered on this phone ----
const MODES = [
  { id: "silent", label: "Tyst", sub: "Bara bilder och text", icon: "sound-off" },
  { id: "recorded", label: "Inspelad röst", sub: "Fungerar utan internet", icon: "sound" },
  { id: "live", label: "Live-coach", sub: "Prata med coachen · kräver internet", icon: "waveform" },
];
const modes = () => MODES.filter((m) => m.id === "silent" || (m.id === "recorded" && VOICE) || (m.id === "live" && LIVE));
const prefs = (() => {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem("jkk-voice") || "{}"); } catch {}
  // new phones start silent; earlier versions only had sound on/off
  const mode = MODES.some((m) => m.id === saved.mode) ? saved.mode : "silent";
  // liveOk: the student has read what the live coach sends where (GDPR consent)
  // music: the pass's background music, on unless the student turned it off
  return { mode, liveOk: saved.liveOk === true, music: saved.music !== false };
})();
const savePrefs = () => { try { localStorage.setItem("jkk-voice", JSON.stringify(prefs)); } catch {} };
// Live mode can be replaced for this session only (the saved choice stays):
// "recorded" when the coach couldn't connect, "silent" when the student closed the consent sheet.
let sessionMode = null;
// A choice that isn't offered any more (no test code, or the voice is switched off) is silent.
const mode = () =>
  !modes().some((m) => m.id === prefs.mode) ? "silent" : prefs.mode === "live" ? sessionMode || "live" : prefs.mode;
const currentMode = () => MODES.find((m) => m.id === mode());
const voiceOn = () => mode() === "recorded";   // the recorded voice (the live coach has its own)

// ---- Background music (passes[].music in index.json) ----
// Its own on/off switch, on by default. Not with the live coach for now: the
// microphone would hear the music.
const music = createMusic();
const passMusic = (p) => MUSIC && !!p?.music;
const musicFor = (p) => (passMusic(p) && prefs.music && mode() !== "live" && p.music) || null;
// anything to choose for this pass: a voice, or its music on/off
const soundChoice = (p) => modes().length > 1 || passMusic(p);
// make the music match the session: start it (after the pass's delay the
// first time), resume it after a pause, or stop it
function syncMusic(delay) {
  const m = run && armed && musicFor(run.pass);
  if (!m) return music.stop();
  if (music.playing) return music.resume();
  music.start(m.file, delay ?? (m.delay ?? 8) * 1000);
}
const musicSwitch = () =>
  `<button class="music-switch" role="switch" data-music aria-checked="${prefs.music}">${ic("music")}Musik<span class="music-state" aria-hidden="true">${prefs.music ? "På" : "Av"}</span></button>`;
// Pixabay asks for a credit line: one per track, in Inställningar
function musicCredits() {
  const tracks = new Map(site.passes.filter((p) => passMusic(p) && p.music.credit).map((p) => [p.music.file, p.music.credit]));
  return [...tracks.values()].map((c) =>
    `<p class="credits">Musik av <a href="${esc(c.byUrl)}" target="_blank" rel="noopener">${esc(c.by)}</a> från <a href="${esc(c.fromUrl)}" target="_blank" rel="noopener">${esc(c.from)}</a>.</p>`
  ).join("");
}

function modePicker() {
  return `<div class="mode-picker" role="radiogroup" aria-label="Röst under passet">${modes().map(
    (m) => `<button class="mode" role="radio" data-mode="${m.id}" aria-checked="${m.id === mode()}">
        ${ic(m.icon)}<span class="mode-label">${esc(m.label)}</span><span class="mode-sub">${esc(m.sub)}</span>
      </button>`
  ).join("")}</div>`;
}
// The pass page's small version: a segmented control under Starta pass,
// with the chosen mode's one-line description below it.
// withMusic: show the music switch next to it (the pass, or in settings any pass, has music).
// Empty when there's nothing to choose (only Tyst, no music).
function voiceChoice(withMusic) {
  const choose = modes().length > 1;
  if (!choose && !withMusic) return "";
  return `<div class="voice-choice">
      <div class="voice-row">
        ${choose ? `<div class="segmented" role="radiogroup" aria-label="Röst under passet">${modes().map(
          (m) => `<button role="radio" data-mode="${m.id}" aria-checked="${m.id === mode()}">${ic(m.icon)}${esc(m.label)}</button>`
        ).join("")}</div>` : ""}
        ${withMusic ? musicSwitch() : ""}
      </div>
      ${choose ? `<p class="mode-hint">${esc(currentMode().sub)}</p>` : ""}
    </div>`;
}
const modeButton = () =>
  `<button class="icon-btn" data-act="mode" aria-haspopup="dialog" aria-label="Röst: ${esc(currentMode().label)}. Byt">${ic(currentMode().icon)}</button>`;

// choose a mode – from the pass page or from the sheet during a session
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-mode]");
  if (!b) return;
  if (b.dataset.mode === mode()) return document.getElementById("mode")?.close();
  prefs.mode = b.dataset.mode;
  sessionMode = null; // a choice made now replaces any stand-in for this session
  savePrefs();
  document.querySelectorAll("[data-mode]").forEach((el) => el.setAttribute("aria-checked", el.dataset.mode === mode()));
  document.querySelectorAll(".mode-hint").forEach((el) => (el.textContent = currentMode().sub));
  document.getElementById("mode")?.close();
  if (run && armed) applyMode();
});

// music on/off – from the pass page, settings or the sheet during a session
document.addEventListener("click", (e) => {
  if (!e.target.closest("[data-music]")) return;
  prefs.music = !prefs.music;
  savePrefs();
  document.querySelectorAll("[data-music]").forEach((el) => {
    el.setAttribute("aria-checked", prefs.music);
    el.querySelector(".music-state").textContent = prefs.music ? "På" : "Av";
  });
  if (run && armed) syncMusic(500);
});

// switching mid-session: stop what's playing and continue in the new mode
function applyMode() {
  view.querySelector('[data-act="mode"]')?.replaceWith(htmlToNode(modeButton()));
  // "listen again" and pause only mean something when a voice is on
  view.querySelectorAll('[data-act="repeat"], [data-act="pause"]').forEach((b) => (b.hidden = mode() === "silent"));
  speaker.stop();
  clearTimeout(run.cueTimer);
  syncMusic(1500);
  if (mode() === "live") return startLive();
  stopLive();
  if (voiceOn()) { speaker.unlock(); speak(Math.max(0, run.line)); }
  else highlight(-1);
}
const htmlToNode = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstChild; };

const speaker = createSpeaker();
let run = null;        // { pass, list, i, paused, lines, line, cues, cue, cueTimer }
let armed = false;     // true once a tap has unlocked audio for this session
let wakeLock = null;

// ---- the live coach (only in "live" mode) ----
let live = null;            // createLiveCoach() instance while connected
let liveAnnounce = false;   // the student tapped Nästa/back → tell the coach once the new exercise shows
let liveLine = "";          // the coach's latest words, shown as a caption

const LIVE_TEXT = {
  connecting: "Ansluter till coachen…",
  listening: "Coachen lyssnar",
  speaking: "Coachen pratar",
  paused: "Pausad",
  fallback: "Live-coachen gick inte att nå – inspelad röst istället",
};
function liveStatus(state) {
  const el = view.querySelector(".run-live");
  if (!el) return;
  el.dataset.state = state;
  el.querySelector(".t").textContent = LIVE_TEXT[state] || "";
  el.hidden = !LIVE_TEXT[state];
}
function liveCaption(text) {
  liveLine = text;
  const el = view.querySelector(".run-say");
  if (el) { el.textContent = text; el.hidden = !text; }
}

// The coach's buttons. Names match the tools in the ElevenLabs dashboard.
// It can only switch exercises: ending the pass or turning the coach off takes
// a tap (✕, Avsluta, the voice button), so a misheard word can't end anything.
const liveTools = {
  next_exercise: () => {
    if (!run) return "Inget pass pågår.";
    if (run.i === run.list.length - 1) return "Det här är redan passets sista övning. Eleven avslutar passet med knappen Avsluta.";
    goTo(run.i + 1);
    return asToolResult(exerciseContext(run.pass, run.list, run.i + 1));
  },
  previous_exercise: () => {
    if (!run) return "Inget pass pågår.";
    if (run.i === 0) return "Det här är redan passets första övning.";
    goTo(run.i - 1);
    return asToolResult(exerciseContext(run.pass, run.list, run.i - 1));
  },
  // Jump by number ("tillbaka till första"). The AI fills in `number`
  // (1 = first); we check it, since a model can ask for exercise 0 or 12.
  go_to_exercise: ({ number } = {}) => {
    if (!run) return "Inget pass pågår.";
    const k = Math.round(Number(number)) - 1;
    const n = run.list.length;
    if (!(k >= 0 && k < n)) return `Det finns ingen övning ${number}. Passet har övning 1 till ${n}.`;
    if (k === run.i) return `Eleven är redan på övning ${k + 1}.`;
    goTo(k);
    return asToolResult(exerciseContext(run.pass, run.list, k));
  },
};

async function startLive() {
  if (live || !run) return;
  if (!prefs.liveOk) return askConsent();
  const r = run;
  live = createLiveCoach({ tools: liveTools, tester: TESTER, onState: liveStatus, onLine: liveCaption, onEnd: () => liveFallback("ended") });
  try {
    if (!navigator.onLine) throw new Error("offline");
    await live.start(openingNote(r.pass, r.list), exerciseContext(r.pass, r.list, r.i));
  } catch (e) {
    liveFallback(e);
  }
}
function stopLive() {
  live?.end();
  live = null;
  liveLine = "";
}
// First live session on this phone: explain what is sent where, then start.
// Choosing Inspelad röst / Tyst instead saves that as the student's choice;
// just closing the sheet continues silently for this session only.
function askConsent() {
  document.getElementById("consent")?.remove();
  const d = sheet("consent");
  let answered = false;
  d.addEventListener("click", (e) => {
    const b = e.target.closest("[data-consent]");
    if (!b) return;
    answered = true;
    if (b.dataset.consent === "yes") {
      prefs.liveOk = true;
      savePrefs();
      d.close();
      return startLive();
    }
    prefs.mode = b.dataset.consent;
    savePrefs();
    d.close();
    declineLive();
  });
  d.addEventListener("close", () => answered || declineLive("silent"));
  d.showModal();
}
function declineLive(standIn) {
  if (!run || !armed) return;
  if (standIn && mode() === "live") sessionMode = standIn;
  view.querySelector('[data-act="mode"]')?.replaceWith(htmlToNode(modeButton()));
  speaker.unlock();
  speak(0);
}

// Couldn't connect, or the connection dropped: carry on with the recorded voice.
function liveFallback(why) {
  console.warn("[live] falling back to recorded voice:", why);
  stopLive();
  if (!run || !armed || prefs.mode !== "live") return;
  sessionMode = "recorded";
  liveStatus("fallback");
  speaker.unlock();
  speak(0);
}

async function keepAwake(on) {
  try {
    if (on && "wakeLock" in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => (wakeLock = null));
    } else if (!on) {
      await wakeLock?.release();
      wakeLock = null;
    }
  } catch { /* not allowed right now – fine */ }
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && run && armed) keepAwake(true);
});

// called from a tap: browsers only allow sound that starts inside a user gesture
function arm() {
  t0 = performance.now();
  log("tap");
  armed = true;
  if (voiceOn()) speaker.unlock();
  music.unlock();
  keepAwake(true);
}

function sessionView(p, i) {
  const list = passList(p);
  i = Math.min(Math.max(0, i), list.length - 1);
  const first = !run || run.pass !== p;
  if (run) clearTimeout(run.cueTimer);
  const seen = first ? new Set() : run.seen; // the exercises this session has shown
  run = { pass: p, list, i, paused: false, lines: [], line: 0, first: first && i === 0, cues: [], cue: 0, cueTimer: 0, seen };
  setPage({ title: `${p.title} · ${list[i].name}` });
  document.body.classList.add("in-session");

  if (!armed) {
    view.innerHTML = `<div class="run-ready">
        <div class="eyebrow">Guidat pass</div>
        <h1 class="page-title">${esc(p.title)}</h1>
        <p class="lead">${list.length} övningar. ${mode() !== "silent" ? "En röst guidar dig – tryck" : "Tryck"} på Nästa när du vill gå vidare.</p>
        <button class="btn start-btn" data-act="arm">${ic("play")}Starta</button>
        <a class="sheet-link" href="#/pass/${p.id}">Avbryt</a>
      </div>`;
    return;
  }
  renderStep();
}

function renderStep() {
  const { pass: p, list, i } = run;
  const ex = list[i];
  const n = list.length;
  const steps = ex.steps?.length ? ex.steps.map((s) => `${s.title ? `<h3>${esc(s.title)}</h3>` : ""}<p>${esc(s.text)}</p>`) : (ex.text || []).map((t) => `<p>${esc(t)}</p>`);
  const figure = ex.images
    ? Array.from({ length: ex.images }, (_, k) => `<figure class="run-figure"><img class="art" src="${imgSrc(ex, k + 1)}" alt="${esc(ex.name)}"></figure>`).join("")
    : "";

  view.innerHTML = `
    <div class="run">
      <div class="run-top">
        <div class="run-count">${esc(p.title)} · ${i + 1} av ${n}</div>
        ${soundChoice(p) ? modeButton() : ""}
        <button class="icon-btn" data-act="end" aria-label="Avsluta passet">${ic("x")}</button>
      </div>
      <div class="run-progress" aria-hidden="true">${list.map((_, k) => `<span class="${k < i ? "done" : k === i ? "now" : ""}"></span>`).join("")}</div>
      ${figure}
      <h1 class="page-title run-name">${esc(ex.name)}</h1>
      ${ex.dose ? `<p class="run-dose">${ic("clock")}${esc(ex.dose)}</p>` : ""}
      ${ex.how ? `<div class="run-how">${paras(ex.how)}</div>` : ""}
      ${videoBlock(ex)}
      <p class="run-say" aria-live="polite" ${liveLine && mode() === "live" ? "" : "hidden"}>${esc(liveLine)}</p>
      ${TEXT_ONLY && mode() === "live" ? `<form class="run-type"><input placeholder="Skriv till coachen (test)…" autocomplete="off"><button class="btn">Skicka</button></form>` : ""}
      <ol class="instructions run-lines">${steps
        .map((h, k) => `<li data-li="${k}"${ex.steps?.[k]?.bild ? ` data-n="${bildNum(ex.steps[k].bild)}"` : ""}><div>${h}</div></li>`)
        .join("")}</ol>
      ${adaptBlock(ex, esc)}
    </div>
    <div class="run-live" data-state="${live?.state || ""}" ${mode() === "live" && live ? "" : "hidden"}><span class="dot" aria-hidden="true"></span><span class="t">${esc(LIVE_TEXT[live?.state] || "")}</span></div>
    <div class="run-controls" role="toolbar" aria-label="Styr passet">
      <button data-act="prev" aria-label="Föregående övning" ${i === 0 ? "disabled" : ""}>${ic("arrow-left")}</button>
      <button data-act="repeat" aria-label="${mode() === "live" ? "Be coachen förklara igen" : "Lyssna igen"}" ${mode() === "silent" ? "hidden" : ""}>${ic("repeat")}</button>
      <button class="done-btn" data-act="next">${i === n - 1 ? `${ic("check")}Avsluta` : `Nästa${ic("arrow-right")}`}</button>
      <button data-act="pause" aria-label="Pausa rösten" ${mode() === "silent" ? "hidden" : ""}>${ic("pause")}</button>
    </div>`;

  wireVideos();
  run.lines = exerciseLines({ pass: p, coach: site.coach, ex, i, n, first: run.first });
  run.cues = cueLines(ex);
  run.first = false;

  run.seen.add(i); // finish() counts the pass only if every exercise was shown
  syncMusic(); // the first exercise starts the pass's music; later ones resume it after a pause
  if (mode() !== "live") return speak(0);
  if (!live) return startLive();
  if (liveAnnounce) live.say(exerciseContext(p, list, i)); // the student tapped – tell the coach
  liveAnnounce = false;
}

function highlight(li) {
  const ol = view.querySelector(".run-lines");
  if (!ol) return;
  ol.classList.toggle("speaking", li >= 0);
  ol.querySelectorAll("li").forEach((el) => el.classList.toggle("now", +el.dataset.li === li));
  // no scrolling: the illustration at the top should stay in view while the voice talks
}

function setPauseButton() {
  const b = view.querySelector('[data-act="pause"]');
  if (!b) return;
  b.innerHTML = ic(run.paused ? "play" : "pause");
  b.setAttribute("aria-label", run.paused ? "Fortsätt" : "Pausa rösten");
}

async function speak(from) {
  const r = run;
  clearTimeout(r.cueTimer);
  r.paused = false;
  setPauseButton();
  if (!voiceOn() || !speaker.supported) { highlight(-1); return working(r); }
  const lines = r.lines.map((l, k) => ({
    ...l,
    onStart: () => { r.line = k; highlight(l.step); if (k === from) log("speaking:", l.text.slice(0, 40)); },
  }));
  const done = await speaker.say(lines, from);
  if (done && run === r) { highlight(-1); working(r); }
}

// The explanation is over: encourage now and then while the student works.
function working(r) {
  if (run !== r || r.paused) return;
  const next = (delay) => {
    clearTimeout(r.cueTimer);
    if (!voiceOn() || r.cue >= r.cues.length) return;
    r.cueTimer = setTimeout(async () => {
      if (run !== r || r.paused) return;
      const ok = await speaker.say([{ text: r.cues[r.cue++] }]);
      if (ok && run === r) next(CUE_EVERY);
    }, delay);
  };
  next(r.cue === 0 ? CUE_FIRST : CUE_EVERY);
}

function finish() {
  clearTimeout(run.cueTimer);
  speaker.stop();
  music.stop(3000);
  const p = run.pass;
  const skipped = run.list.length - run.seen.size;
  if (!skipped) logPass(p); // Din vecka on Hem
  document.body.classList.add("in-session");
  view.innerHTML = `<div class="run-finish">
      <h1 class="page-title">Bra jobbat!</h1>
      <p class="lead">${
        skipped
          ? `Du hoppade över ${skipped === 1 ? "en övning" : `${skipped} övningar`}, så passet räknas inte i Din vecka.`
          : `${esc(p.title)} är klart.`
      }</p>
      <div class="actions">
        <a class="btn" href="#/">${ic("house")}Hem</a>
        <a class="btn ghost" href="#/pass/${p.id}">Till passet</a>
      </div>
    </div>`;
  if (voiceOn()) speaker.say(finished(p, site.coach).map((text) => ({ text, gap: 600 })));
  if (mode() === "live" && live) {
    const coach = live;
    coach.say(finishNote(p));
    setTimeout(() => { if (live === coach) stopLive(); }, 15000); // time to say goodbye
  }
  keepAwake(false);
  armed = false;
}

// show exercise k (replace: Back in the browser shouldn't step through every exercise)
const goTo = (k) => location.replace(`${location.pathname}${location.search}#/kor/${run.pass.id}/${k}`);

// The session's buttons. In live mode they also keep the coach in the loop.
function command(cmd) {
  if (!run || !armed) return;
  const { pass: p, list, i } = run;
  const isLive = mode() === "live" && live;
  switch (cmd) {
    case "next":
      if (i === list.length - 1) return finish();
      liveAnnounce = !!isLive;
      return goTo(i + 1);
    case "prev":
      if (i === 0) return;
      liveAnnounce = !!isLive;
      return goTo(i - 1);
    case "repeat": return isLive ? live.say(repeatNote()) : speak(0);
    case "pause":
      music.pause();
      run.paused = true;
      setPauseButton();
      if (isLive) return live.pause(pauseNote());
      speaker.stop();
      return clearTimeout(run.cueTimer);
    case "resume":
      music.resume();
      if (isLive) {
        run.paused = false;
        setPauseButton();
        return live.resume(unpauseNote(), resumeNote(p, list, i)).catch(liveFallback);
      }
      return speak(Math.max(0, run.line));
    case "end": return (location.hash = `#/pass/${p.id}`);
  }
}

view.addEventListener("submit", (e) => {
  if (!e.target.matches(".run-type")) return;
  e.preventDefault();
  const input = e.target.querySelector("input");
  if (input.value.trim()) live?.say(input.value.trim());
  input.value = "";
});

view.addEventListener("click", (e) => {
  const start = e.target.closest("[data-start]");
  if (start) {
    e.preventDefault(); // a row is also a link (long-press, new tab), but the tap starts here
    arm();
    const at = Number(start.dataset.at) || 0;
    location.hash = `#/kor/${start.dataset.start}${at ? `/${at}` : ""}`;
    return;
  }
  const b = e.target.closest("[data-act]");
  if (!b || !document.body.classList.contains("in-session")) return;
  switch (b.dataset.act) {
    case "arm": arm(); return renderStep();
    case "mode":
      document.getElementById("mode")?.remove(); // rebuilt so it shows the current choice
      return sheet("mode").showModal();
    case "pause": return command(run.paused ? "resume" : "pause");
    default: return command(b.dataset.act);
  }
});

function leaveSession() {
  if (!document.body.classList.contains("in-session")) return;
  if (run) clearTimeout(run.cueTimer);
  document.body.classList.remove("in-session");
  speaker.stop();
  music.stop();
  stopLive();
  sessionMode = null;
  keepAwake(false);
  armed = false;
  run = null;
}

// ---------- router ----------
function route() {
  document.querySelectorAll("dialog.sheet[open]").forEach((d) => d.close());
  let parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);

  // Hem's style cards (and old links to the style pages): choose the style, then
  // show it under Pass. Replaced, so Back from Pass goes to Hem, not round again.
  if (styles.has(parts[0])) {
    setStyle(parts[0]);
    history.replaceState(null, "", "#/pass");
    parts = ["pass"];
  }
  // the style follows what you open, so Pass and Övningar show the same one afterwards
  const opened = parts[0] === "ovningar" ? exercises.get(parts[1]) : ["pass", "kor"].includes(parts[0]) ? passes.get(parts[1]) : null;
  if (opened) setStyle(opened.style);

  // every page belongs to one tab, whichever way you came
  const tab = { pass: "pass", info: "pass", ovningar: "ovningar", installningar: "installningar" }[parts[0]] || "hem";
  document.querySelectorAll(".tab").forEach((t) =>
    t.dataset.tab === tab ? t.setAttribute("aria-current", "page") : t.removeAttribute("aria-current")
  );

  if (parts[0] === "kor" && passes.has(parts[1])) {
    sessionView(passes.get(parts[1]), +parts[2] || 0);
    scrollTo(0, 0);
    return;
  }
  leaveSession();

  if (parts[0] === "pass" && !parts[1]) passesView();
  else if (parts[0] === "info") infoView();
  else if (parts[0] === "installningar" && parts[1] === "integritet") privacyView();
  else if (parts[0] === "installningar") settingsView();
  else if (parts[0] === "installera") installView();
  else if (parts[0] === "ovningar") {
    const ex = exercises.get(parts[1]);
    if (ex) {
      const list = libList();
      exerciseView(ex, { base: "#/ovningar", back: "#/ovningar", label: "Övningar", list: list.includes(ex) ? list : styleExercises(styles.get(ex.style)) });
    } else libraryView();
  }
  else if (parts[0] === "pass" && passes.has(parts[1])) {
    const p = passes.get(parts[1]);
    const list = passList(p);
    // the pass's own copy of the exercise: it carries the amount this pass sets
    const ex = list.find((e) => e.id === parts[2]);
    if (ex) {
      exerciseView(ex, { base: `#/pass/${p.id}`, back: `#/pass/${p.id}`, label: passLabel(p), list, numbered: true });
    } else passView(p);
  }
  else homeView();

  scrollTo(0, 0);
  view.focus({ preventScroll: true });
}

addEventListener("hashchange", route);

// The QR code leads to the guide, so many save the app from there – and an iPhone may
// then start the saved app on the guide. An installed app starts on Hem.
if (standalone() && location.hash.startsWith("#/installera")) history.replaceState(null, "", "#/");


loadSite()
  .then(route)
  .catch((err) => {
    console.error(err);
    view.innerHTML = `<div class="page-head"><h1 class="page-title">Kunde inte ladda</h1>
      <p class="lead">Kontrollera internetanslutningen och försök igen.</p></div>`;
  });

// ---------- Updates ----------
// Students never update by hand. A deploy changes sw.js (VERSION); the browser
// notices, the new service worker caches the new version and takes over
// (skipWaiting + clients.claim in sw.js), and the page reloads into it at a
// safe moment: in the background or on Hem, never during a pass.
let swReg = null;
let updateReady = false;
let updateNow = false; // "Sök efter uppdatering" was tapped: reload as soon as it's here
const onHem = () => !location.hash.replace(/^#\/?/, "");
function applyUpdate() {
  if (!updateReady || location.hash.startsWith("#/kor")) return;
  if (updateNow || document.hidden || onHem()) location.reload();
}

if ("serviceWorker" in navigator) {
  // the very first visit also gets a new controller – that's an install, not an update
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) return;
    updateReady = true;
    applyUpdate();
  });
  addEventListener("load", () => navigator.serviceWorker.register("sw.js").then((r) => (swReg = r)).catch(() => {}));
  // An app on the iPhone home screen is paused and resumed rather than restarted,
  // so on its own it would rarely look for a new version. Look every time it
  // comes to the front instead (one small request for sw.js).
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") swReg?.update().catch(() => {});
    applyUpdate();
  });
  addEventListener("hashchange", applyUpdate);
}

// Inställningar → Uppdateringar: the version (from the cache's name, "jkk-v84")
// and a manual check, mostly for support ("vilken version står det?")
async function showVersion() {
  let n = 0;
  try { for (const k of await caches.keys()) n = Math.max(n, +(k.match(/^jkk-v(\d+)$/)?.[1] || 0)); } catch {}
  const el = view.querySelector("[data-version]");
  if (el && n) el.textContent = `Version ${n}`;
}
async function checkForUpdate() {
  const say = (t) => { const el = view.querySelector("[data-update-status]"); if (el) el.textContent = t; };
  if (updateReady) return location.reload();
  if (!swReg) return say("Den här webbläsaren kan inte uppdatera appen.");
  say("Söker…");
  try { await swReg.update(); } catch { return say("Kunde inte nå servern. Kontrollera internet och försök igen."); }
  if (swReg.installing || swReg.waiting) {
    updateNow = true;
    say("Hämtar den nya versionen…");
  } else say("Du har den senaste versionen.");
}
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-check-update]")) checkForUpdate();
});
