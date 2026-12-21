/* SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp> */
/* SPDX-License-Identifier: Apache-2.0 */
(function () {
  const STORE = "ospo-static-demo";
  const THEME = "ospo-demo-theme";
  const LANG = "ospo-demo-lang";
  const people = [
    { id: "tanaka", name: "Misaki Tanaka", role: "developer" },
    { id: "suzuki", name: "Sho Suzuki", role: "manager" },
    { id: "sato", name: "Ren Sato", role: "ospo" },
    { id: "takahashi", name: "Aoi Takahashi", role: "legal" },
    { id: "yamada", name: "Ichiro Yamada", role: "admin" },
  ];
  const copy = {
    ja: {
      badge: "Static Demo（ブラウザー内動作）",
      back: "文書の入口へ戻る",
      menu: "メニュー",
      role: "ロール",
      reset: "デモデータをリセット",
      theme: "表示",
      home: "ホーム",
      projects: "プロジェクト",
      qualifications: "資格",
      training: "研修",
      events: "イベント",
      inquiries: "問い合わせ",
      notes: "貢献連絡",
      amounts: "金額",
      settings: "設定",
      licenses: "ライセンス",
      roles: { developer: "一般申請者", manager: "上長", ospo: "OSPO", legal: "法務", admin: "管理者" },
      launcher: "申請する",
      inbox: "承認インボックス",
      empty: "表示する項目はありません。",
      newProject: "新規登録申請",
      applyQual: "資格を申請",
      completeTraining: "受講を完了する",
      trained: "受講済み",
      untrained: "未受講",
      register: "参加登録",
      registered: "登録済み",
      requestEvent: "登録を申請",
      newInquiry: "問い合わせを送る",
      newNote: "届け出る",
      approve: "承認",
      remand: "差戻し",
      save: "保存",
      deniedAmounts: "金額を見る権限がありません。",
      deniedSettings: "設定を見る権限がありません。",
      title: "件名",
      body: "内容",
      saved: "保存しました。",
      licenseLede: "この静的デモが示す本体のライセンスです。",
      licenseLine: "コードは Apache License 2.0 です。ドキュメント（docs/）は CC BY 4.0 です。",
      statuses: { manager_review: "上長審査", ospo_review: "OSPO審査", legal_review: "法務審査", approved: "承認済み", returned: "差戻し", draft: "下書き" },
    },
    en: {
      badge: "Static Demo (runs in the browser)",
      back: "Back to the documentation",
      menu: "Menu",
      role: "Role",
      reset: "Reset Demo Data",
      theme: "Appearance",
      home: "Home",
      projects: "Projects",
      qualifications: "Qualifications",
      training: "Training",
      events: "Events",
      inquiries: "Inquiries",
      notes: "Contribution notes",
      amounts: "Amounts",
      settings: "Settings",
      licenses: "Licenses",
      roles: { developer: "Applicant", manager: "Manager", ospo: "OSPO", legal: "Legal", admin: "Admin" },
      launcher: "Start a request",
      inbox: "Review inbox",
      empty: "Nothing to show.",
      newProject: "Request registration",
      applyQual: "Apply for qualification",
      completeTraining: "Mark training complete",
      trained: "Completed",
      untrained: "Not completed",
      register: "Register",
      registered: "Registered",
      requestEvent: "Request registration",
      newInquiry: "Send inquiry",
      newNote: "Submit notice",
      approve: "Approve",
      remand: "Return",
      save: "Save",
      deniedAmounts: "You cannot view amounts.",
      deniedSettings: "You cannot view settings.",
      title: "Title",
      body: "Details",
      saved: "Saved.",
      licenseLede: "Licenses for the product this static demo represents.",
      licenseLine: "The code is Apache License 2.0. The documentation in docs/ is CC BY 4.0.",
      statuses: { manager_review: "Manager review", ospo_review: "OSPO review", legal_review: "Legal review", approved: "Approved", returned: "Returned", draft: "Draft" },
    },
  };

  function seed() {
    return {
      person: "tanaka",
      applications: [
        { id: "a1", title: "社内CLIの公開", titleEn: "Publish the internal CLI", owner: "tanaka", status: "manager_review" },
        { id: "a2", title: "開発者会議への参加", titleEn: "Attend the developer meetup", owner: "tanaka", status: "ospo_review" },
      ],
      projects: [
        { id: "p1", name: "metrics-lib", status: "approved" },
        { id: "p2", name: "docs-portal", status: "manager_review" },
      ],
      qualifications: [{ id: "q1", owner: "tanaka", name: "Contributor", status: "approved" }],
      training: { tanaka: false, suzuki: true, sato: true, takahashi: true, yamada: true },
      events: [
        { id: "e1", title: "開発者会議", titleEn: "Developer meetup", registered: [] },
      ],
      tickets: [{ id: "t1", title: "公開手順の確認", titleEn: "Check the publication steps", owner: "tanaka" }],
      notes: [],
      amounts: [{ id: "m1", label: "展示会ブース", labelEn: "Booth fee", value: "120000" }],
      settings: { retentionYears: "5" },
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORE);
      if (!raw) return seed();
      const parsed = JSON.parse(raw);
      return parsed && parsed.applications ? parsed : seed();
    } catch (e) {
      return seed();
    }
  }

  let state = load();
  // ?lang=ja / ?lang=en wins, then the stored choice, otherwise English.
  function initialLang() {
    const requested = new URLSearchParams(location.search).get("lang");
    if (requested === "ja" || requested === "en") return requested;
    const stored = localStorage.getItem(LANG);
    return stored === "ja" || stored === "en" ? stored : "en";
  }

  let lang = initialLang();

  function save() {
    localStorage.setItem(STORE, JSON.stringify(state));
  }

  function t() { return copy[lang]; }
  function person() { return people.find((item) => item.id === state.person) || people[0]; }
  function canAmounts() { return person().role === "ospo" || person().role === "admin"; }
  function canSettings() { return person().role === "admin"; }
  function label(item, key, keyEn) { return lang === "en" ? (item[keyEn] || item[key]) : item[key]; }

  function navItems() {
    const m = t();
    const items = [
      ["#/", m.home],
      ["#/projects", m.projects],
      ["#/qualifications", m.qualifications],
      ["#/training", m.training],
      ["#/events", m.events],
      ["#/inquiries", m.inquiries],
      ["#/notes", m.notes],
    ];
    if (canAmounts()) items.push(["#/amounts", m.amounts]);
    if (canSettings()) items.push(["#/settings", m.settings]);
    items.push(["#/licenses", m.licenses]);
    return items;
  }

  function currentRoute() {
    const hash = location.hash.replace(/^#/, "") || "/";
    return hash.startsWith("/") ? hash : "/" + hash;
  }

  function applyTheme(pref) {
    const dark = pref === "dark" || (pref === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.documentElement.dataset.themePref = pref;
  }

  function renderNav() {
    const route = currentRoute();
    const html = navItems().map(([href, text]) => {
      const path = href.slice(1);
      const current = route === path || (path !== "/" && route.startsWith(path));
      return `<a href="${href}"${current ? ' aria-current="page"' : ""}>${text}</a>`;
    }).join("");
    document.getElementById("side-nav").innerHTML = html;
    const mobile = navItems().slice(0, 4);
    document.getElementById("mobile-nav").innerHTML = mobile.map(([href, text]) => {
      const path = href.slice(1);
      const current = route === path || (path !== "/" && route.startsWith(path));
      return `<a href="${href}"${current ? ' aria-current="page"' : ""}>${text}</a>`;
    }).join("");
  }

  function card(title, body) {
    return `<section class="card"><div class="row"><strong>${title}</strong></div>${body}</section>`;
  }

  function home() {
    const m = t();
    const me = person();
    const mine = state.applications.filter((item) => item.owner === me.id || me.role !== "developer");
    const inbox = state.applications.filter((item) => {
      if (me.role === "manager") return item.status === "manager_review";
      if (me.role === "ospo") return item.status === "ospo_review";
      if (me.role === "legal") return item.status === "legal_review";
      if (me.role === "admin") return item.status.endsWith("_review");
      return false;
    });
    const launch = me.role === "developer"
      ? `<div class="actions"><a class="primary" href="#/projects">${m.newProject}</a> <a href="#/qualifications">${m.applyQual}</a> <a href="#/events">${m.register}</a> <a href="#/notes">${m.newNote}</a></div>`
      : `<p class="muted">${m.inbox}</p>`;
    const list = (me.role === "developer" ? mine : inbox).map((item) => {
      const actions = me.role !== "developer" && item.status.endsWith("_review")
        ? `<div class="actions"><button type="button" data-approve="${item.id}">${m.approve}</button><button type="button" data-remand="${item.id}">${m.remand}</button></div>`
        : "";
      return card(label(item, "title", "titleEn"), `<p class="muted">${m.statuses[item.status] || item.status}</p>${actions}`);
    }).join("") || `<p class="muted">${m.empty}</p>`;
    return `<h1>${m.home}</h1><p class="lede">${me.name} · ${m.roles[me.role]}</p><section class="card"><h2>${me.role === "developer" ? m.launcher : m.inbox}</h2>${launch}</section><div class="grid" style="margin-top:12px">${list}</div>`;
  }

  function projects() {
    const m = t();
    const rows = state.projects.map((item) => card(item.name, `<p class="muted">${m.statuses[item.status] || item.status}</p>`)).join("");
    return `<h1>${m.projects}</h1><form class="card" id="project-form"><label class="field">${m.title}<input name="name" required></label><button class="primary" type="submit">${m.newProject}</button></form><div class="grid" style="margin-top:12px">${rows}</div>`;
  }

  function qualifications() {
    const m = t();
    const me = person();
    const rows = state.qualifications.filter((item) => item.owner === me.id || me.role !== "developer").map((item) => card(item.name, `<p class="muted">${m.statuses[item.status] || item.status}</p>`)).join("") || `<p class="muted">${m.empty}</p>`;
    return `<h1>${m.qualifications}</h1><form class="card" id="qual-form"><button class="primary" type="submit">${m.applyQual}</button></form><div class="grid" style="margin-top:12px">${rows}</div>`;
  }

  function training() {
    const m = t();
    const done = state.training[person().id] === true;
    return `<h1>${m.training}</h1><section class="card"><p>${done ? m.trained : m.untrained}</p>${done ? "" : `<button class="primary" type="button" id="train-btn">${m.completeTraining}</button>`}</section>`;
  }

  function events() {
    const m = t();
    const rows = state.events.map((item) => {
      const joined = item.registered.includes(person().id);
      return card(label(item, "title", "titleEn"), joined ? `<p>${m.registered}</p>` : `<button type="button" data-register="${item.id}">${m.register}</button>`);
    }).join("");
    return `<h1>${m.events}</h1><form class="card" id="event-form"><label class="field">${m.title}<input name="title" required></label><button class="primary" type="submit">${m.requestEvent}</button></form><div class="grid" style="margin-top:12px">${rows}</div>`;
  }

  function inquiries() {
    const m = t();
    const rows = state.tickets.map((item) => card(label(item, "title", "titleEn"), "")).join("");
    return `<h1>${m.inquiries}</h1><form class="card" id="ticket-form"><label class="field">${m.title}<input name="title" required></label><button class="primary" type="submit">${m.newInquiry}</button></form><div class="grid" style="margin-top:12px">${rows}</div>`;
  }

  function notes() {
    const m = t();
    const rows = state.notes.map((item) => card(item.title, `<p>${item.body}</p>`)).join("") || `<p class="muted">${m.empty}</p>`;
    return `<h1>${m.notes}</h1><form class="card" id="note-form"><label class="field">${m.title}<input name="title" required></label><label class="field">${m.body}<textarea name="body" required></textarea></label><button class="primary" type="submit">${m.newNote}</button></form><div class="grid" style="margin-top:12px">${rows}</div>`;
  }

  function amounts() {
    const m = t();
    if (!canAmounts()) return `<h1>${m.amounts}</h1><p class="denied">${m.deniedAmounts}</p>`;
    return `<h1>${m.amounts}</h1><div class="grid">${state.amounts.map((item) => card(label(item, "label", "labelEn"), `<p>${item.value}</p>`)).join("")}</div>`;
  }

  function settings() {
    const m = t();
    if (!canSettings()) return `<h1>${m.settings}</h1><p class="denied">${m.deniedSettings}</p>`;
    return `<h1>${m.settings}</h1><form class="card" id="settings-form"><label class="field">retentionYears<input name="retentionYears" value="${state.settings.retentionYears}"></label><button class="primary" type="submit">${m.save}</button></form>`;
  }

  function licenses() {
    const m = t();
    return `<h1>${m.licenses}</h1><section class="card"><p>${m.licenseLede}</p><p>Copyright 2026 Kazuyoshi Akiyama &lt;akiyama.kazuyoshi.64w@kyoto-u.jp&gt;</p><p>Apache-2.0 / CC BY 4.0</p></section>`;
  }

  function renderMain() {
    const route = currentRoute();
    const views = { "/": home, "/projects": projects, "/qualifications": qualifications, "/training": training, "/events": events, "/inquiries": inquiries, "/notes": notes, "/amounts": amounts, "/settings": settings, "/licenses": licenses };
    const view = views[route] || home;
    document.getElementById("main").innerHTML = view();
  }

  function renderChrome() {
    const m = t();
    document.documentElement.lang = lang;
    document.getElementById("demo-badge").textContent = m.badge;
    document.querySelector(".back a").textContent = m.back;
    document.querySelector(".back a").setAttribute("href", lang === "ja" ? "../ja/" : "../");
    document.getElementById("menu-btn").textContent = m.menu;
    document.getElementById("role-label").textContent = m.role;
    document.getElementById("lang-toggle").textContent = lang === "ja" ? "EN" : "JA";
    document.getElementById("theme-toggle").textContent = m.theme;
    document.getElementById("reset-btn").textContent = m.reset;
    document.getElementById("license-line").textContent = m.licenseLine;
    document.getElementById("role-select").innerHTML = people.map((item) => `<option value="${item.id}"${item.id === state.person ? " selected" : ""}>${item.name} · ${m.roles[item.role]}</option>`).join("");
  }

  function render() {
    renderChrome();
    renderNav();
    renderMain();
  }

  function nextStatus(status) {
    if (status === "manager_review") return "ospo_review";
    if (status === "ospo_review") return "approved";
    if (status === "legal_review") return "approved";
    return status;
  }

  document.getElementById("role-select").addEventListener("change", (event) => {
    state.person = event.target.value;
    save();
    const route = currentRoute();
    if ((route === "/amounts" && !canAmounts()) || (route === "/settings" && !canSettings())) location.hash = "#/";
    render();
  });
  document.getElementById("lang-toggle").addEventListener("click", () => {
    lang = lang === "ja" ? "en" : "ja";
    localStorage.setItem(LANG, lang);
    try {
      const url = new URL(location.href);
      url.searchParams.set("lang", lang);
      history.replaceState(null, "", url);
    } catch (e) {}
    render();
  });
  document.getElementById("theme-toggle").addEventListener("click", () => {
    const order = ["system", "light", "dark"];
    const current = document.documentElement.dataset.themePref || "system";
    const next = order[(order.indexOf(current) + 1) % order.length];
    localStorage.setItem(THEME, next);
    applyTheme(next);
  });
  document.getElementById("reset-btn").addEventListener("click", () => {
    state = seed();
    save();
    location.hash = "#/";
    render();
  });
  document.getElementById("menu-btn").addEventListener("click", () => {
    const sidebar = document.getElementById("sidebar");
    const open = sidebar.classList.toggle("open");
    document.getElementById("menu-btn").setAttribute("aria-expanded", open ? "true" : "false");
  });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if ((document.documentElement.dataset.themePref || "system") === "system") applyTheme("system");
  });
  window.addEventListener("hashchange", render);
  document.getElementById("main").addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.id === "train-btn") {
      state.training[person().id] = true;
      save();
      render();
    }
    const register = target.getAttribute("data-register");
    if (register) {
      const item = state.events.find((row) => row.id === register);
      if (item && !item.registered.includes(person().id)) item.registered.push(person().id);
      save();
      render();
    }
    const approve = target.getAttribute("data-approve");
    const remand = target.getAttribute("data-remand");
    const id = approve || remand;
    if (id) {
      const item = state.applications.find((row) => row.id === id);
      if (item) item.status = approve ? nextStatus(item.status) : "returned";
      save();
      render();
    }
  });
  document.getElementById("main").addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    event.preventDefault();
    const data = new FormData(form);
    if (form.id === "project-form") state.projects.unshift({ id: "p" + Date.now(), name: String(data.get("name") || ""), status: "manager_review" });
    if (form.id === "qual-form") state.qualifications.unshift({ id: "q" + Date.now(), owner: person().id, name: "Contributor", status: "manager_review" });
    if (form.id === "event-form") state.events.unshift({ id: "e" + Date.now(), title: String(data.get("title") || ""), titleEn: String(data.get("title") || ""), registered: [] });
    if (form.id === "ticket-form") state.tickets.unshift({ id: "t" + Date.now(), title: String(data.get("title") || ""), titleEn: String(data.get("title") || ""), owner: person().id });
    if (form.id === "note-form") state.notes.unshift({ id: "n" + Date.now(), title: String(data.get("title") || ""), body: String(data.get("body") || "") });
    if (form.id === "settings-form") state.settings.retentionYears = String(data.get("retentionYears") || "");
    save();
    render();
  });

  if (!location.hash) location.hash = "#/";
  render();
})();
