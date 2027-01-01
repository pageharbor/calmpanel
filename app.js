(function () {
  "use strict";
  const F = window.CalmForm, T = window.CalmTransport;
  const $ = (sel) => document.querySelector(sel);

  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === "class") e.className = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (v !== false && v !== null && v !== undefined) e.setAttribute(k, v === true ? "" : v);
    }
    for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.append(k);
    return e;
  }

  function applyTheme(t) {
    const map = { bg_color: "--bg", secondary_bg_color: "--bg2", section_bg_color: "--card", text_color: "--text",
      hint_color: "--hint", link_color: "--link", button_color: "--btn", button_text_color: "--btn-text",
      destructive_text_color: "--danger", section_header_text_color: "--head", accent_text_color: "--accent" };
    for (const [k, v] of Object.entries(t || {})) if (map[k]) document.documentElement.style.setProperty(map[k], v);
  }

  let cat, index, rules, form, initial;

  function select(options, value, onchange) {
    const s = el("select", { onchange: (e) => onchange(JSON.parse(e.target.value)) },
      options.map(([v, label]) => el("option", { value: JSON.stringify(v), selected: JSON.stringify(v) === JSON.stringify(value) }, label)));
    return s;
  }

  function row(title, control, sub) {
    return el("div", { class: "row" }, el("div", { class: "row-text" }, el("div", {}, title), sub ? el("div", { class: "hint" }, sub) : null), control);
  }

  const pctOptions = (extra) => extra.concat(range(rules.p.min, rules.p.max, rules.p.step).map((p) => [p, "від " + p + " %"]));
  function range(a, b, step) { const out = []; for (let i = a; i <= b; i += step) out.push(i); return out; }
  const hh = (h) => String(h).padStart(2, "0") + ":00";
  const opName = (key) => { const o = cat.operators.find((x) => x.key === key); return o ? (o.name ? o.name + ", " + o.region : o.region) : key; };

  function placesSection() {
    const list = el("div", { class: "list" });
    if (!form.places.length) list.append(el("div", { class: "empty" }, "Місць ще нема — додай нижче."));
    for (const key of form.places) {
      const p = F.placeTitle(index, key);
      list.append(el("div", { class: "item" },
        el("span", { class: "icon" }, p.kind === "city" || (p.kind === "region" && p.sub === "місто") ? "🏙" : "📍"),
        el("div", { class: "row-text" }, el("div", {}, p.title), p.sub ? el("div", { class: "hint" }, p.sub) : null),
        el("button", { class: "remove", "aria-label": "Прибрати", onclick: () => { form.places = form.places.filter((x) => x !== key); render(); } }, "✕")));
    }
    const results = el("div", { class: "results" });
    const input = el("input", { type: "search", placeholder: "🔎 Додати: місто, район чи область", autocomplete: "off",
      oninput: () => {
        results.replaceChildren(...F.searchPlaces(index, input.value, form.places, 10).map((p) =>
          el("button", { class: "result", onclick: () => { form.places.push(p.key); render(); } },
            el("span", {}, p.title), el("span", { class: "hint" }, p.sub))));
      } });
    return el("section", {}, el("h2", {}, "🚨 Тривоги — мої місця"), el("div", { class: "card" }, list, input, results),
      el("p", { class: "note" }, "Уся область замінює свої райони; місто — окреме місце зі своєю тривогою."));
  }

  function forecastSection() {
    const f = form.forecast;
    const body = el("div", { class: "card" },
      row("Прогноз", el("label", { class: "switch" }, el("input", { type: "checkbox", checked: f.on, onchange: (e) => { f.on = e.target.checked; render(); } }), el("span", {})),
        f.on ? "картка прогнозу й звук, коли тривога ймовірна" : "ні картки, ні звуків"));
    if (f.on) {
      body.append(
        row("☀️ Звук удень", select(pctOptions([[null, "без звуку"]]), f.day, (v) => { f.day = v; render(); })),
        row("🌙 Звук уночі", select(pctOptions([["day", "як удень"], [null, "без звуку"]]), f.night, (v) => { f.night = v; render(); })),
        row("Ніч з", select(rules.night_from.map((h) => [h, hh(h)]), f.night_from, (v) => { f.night_from = v; render(); })),
        row("Ніч до", select(rules.night_to.map((h) => [h, hh(h)]), f.night_to, (v) => { f.night_to = v; render(); })));
    }
    return el("section", {}, el("h2", {}, "🔮 Прогноз"), body,
      form.placeOwn ? el("p", { class: "note" }, "Для окремих місць є свої налаштування — вони лишаються; змінити їх — у боті.") : null);
  }

  let adding = null;

  function lightSection() {
    const list = el("div", { class: "list" });
    if (!form.queues.length) list.append(el("div", { class: "empty" }, "Черг ще нема."));
    for (const q of form.queues) {
      list.append(el("div", { class: "item" }, el("span", { class: "icon" }, "💡"),
        el("div", { class: "row-text" }, el("div", {}, (q.label ? q.label + " · " : "") + "черга " + q.group), el("div", { class: "hint" }, opName(q.op))),
        el("button", { class: "remove", "aria-label": "Прибрати", onclick: () => { form.queues = form.queues.filter((x) => x !== q); render(); } }, "✕")));
    }
    const card = el("div", { class: "card" }, list);
    if (form.queues.length < rules.max_queues) card.append(adding ? addQueue() : el("button", { class: "link",
      onclick: () => { adding = { step: "where", uid: null, op: "", group: "", label: "" }; render(); } }, "➕ Додати чергу"));
    const remind = rules.remind.map((m) => [m, m ? "за " + m + " хв" : "не нагадувати"]);
    const settings = el("div", { class: "card" },
      row("Перед вимкненням", select(remind, form.remindOff, (v) => { form.remindOff = v; render(); })),
      row("Перед увімкненням", select(remind, form.remindOn, (v) => { form.remindOn = v; render(); })),
      row("Вечірній підсумок", select([[null, "вимкнено"]].concat(rules.summary_hours.map((h) => [h + ":00", "о " + hh(h)])), form.summary, (v) => { form.summary = v; render(); })));
    return el("section", {}, el("h2", {}, "💡 Світло — мої черги"), card,
      el("p", { class: "note" }, "Не знаєш номер черги? У боті: «💡 Світло» → «➕ Додати чергу» — знайде за адресою чи геоточкою."),
      el("h3", {}, "Нагадування"), settings);
  }

  const regionName = (uid) => { const r = cat.regions.find((x) => x.id === uid); return r ? r.name : uid; };
  const opShort = (key) => { const o = cat.operators.find((x) => x.key === key); return o ? (o.name || o.region) : key; };

  function pickRegion(uid) {
    const ops = cat.light_regions[uid] || [];
    adding.uid = uid;
    adding.op = ops.length === 1 ? ops[0] : "";
    adding.step = ops.length ? (ops.length === 1 ? "queue" : "op") : "none";
    render();
  }

  function addQueue() {
    const cancel = el("button", { class: "small ghost", onclick: () => { adding = null; render(); } }, "Скасувати");
    const box = el("div", { class: "add" });
    if (adding.step === "where") {
      const mine = [...new Set(form.places.map((k) => k.split(":")[0]))].filter((u) => cat.light_regions[u]);
      const results = el("div", { class: "results" });
      const input = el("input", { type: "search", placeholder: "🔎 Де? Місто, район чи область", autocomplete: "off",
        oninput: () => {
          const seen = new Set();
          results.replaceChildren(...F.searchPlaces(index, input.value, [], 12).filter((p) => {
            const u = p.key.split(":")[0];
            if (seen.has(u + p.title)) return false;
            seen.add(u + p.title);
            return true;
          }).slice(0, 8).map((p) => el("button", { class: "result", onclick: () => pickRegion(p.key.split(":")[0]) },
            el("span", {}, p.title), el("span", { class: "hint" }, p.kind === "region" ? p.sub : regionName(p.key.split(":")[0])))));
        } });
      box.append(el("div", { class: "hint" }, "Обленерго підберу за місцем."),
        mine.length ? el("div", { class: "chips" }, mine.map((u) => el("button", { class: "chip", onclick: () => pickRegion(u) }, "📍 " + regionName(u)))) : null,
        input, results, el("div", { class: "buttons" }, cancel));
      return box;
    }
    const where = el("div", { class: "picked" }, el("span", {}, "📍 " + regionName(adding.uid) + (adding.op ? " — " + opShort(adding.op) : "")),
      el("button", { class: "small ghost", onclick: () => { adding.step = "where"; adding.uid = null; adding.op = ""; render(); } }, "Змінити"));
    if (adding.step === "none") {
      box.append(where, el("div", { class: "hint" }, "Тут обленерго графіків відключень не публікує."), el("div", { class: "buttons" }, cancel));
      return box;
    }
    if (adding.step === "op") {
      box.append(where, el("div", { class: "hint" }, "Тут дві мережі — чия твоя адреса?"),
        el("div", { class: "chips" }, cat.light_regions[adding.uid].map((k) =>
          el("button", { class: "chip", onclick: () => { adding.op = k; adding.step = "queue"; render(); } }, opShort(k)))),
        el("div", { class: "buttons" }, cancel));
      return box;
    }
    const verdict = () => {
      const g = new RegExp(rules.group_re).test(adding.group);
      const d = form.queues.some((q) => q.op === adding.op && q.group === adding.group);
      const lo = !adding.label || F.cleanLabel(adding.label, rules.label_max) !== null;
      return { ok: g && lo && !d, why: d ? "Ця черга вже є." : adding.group && !g ? "Номер черги — як 3.1 чи 12." :
        !lo ? "Мітка — до " + rules.label_max + " символів." : "Номер черги — на сайті обленерго чи в боті за адресою." };
    };
    const v = verdict();
    const ok = el("button", { class: "small", disabled: !v.ok, onclick: () => {
      form.queues.push({ op: adding.op, group: adding.group, label: adding.label ? F.cleanLabel(adding.label, rules.label_max) : null });
      adding = null; render(); } }, "Додати");
    const why = el("div", { class: "hint" }, v.why);
    const refresh = () => { const r = verdict(); ok.disabled = !r.ok; why.textContent = r.why; };
    box.append(where,
      el("input", { type: "text", inputmode: "decimal", placeholder: "номер черги, напр. 3.1", value: adding.group,
        oninput: (e) => { adding.group = e.target.value.trim(); refresh(); } }),
      el("input", { type: "text", placeholder: "мітка (необов'язково)", maxlength: rules.label_max, value: adding.label,
        oninput: (e) => { adding.label = e.target.value; refresh(); } }),
      el("div", { class: "chips" }, rules.label_presets.map((p) => el("button", { class: "chip", onclick: () => { adding.label = p; render(); } }, p))),
      why, el("div", { class: "buttons" }, cancel, ok));
    return box;
  }

  function changed() { return F.toRequest(form) !== initial; }

  let tab = "places";
  const TABS = [["places", "🚨 Місця", "p"], ["forecast", "🔮 Прогноз", "f"], ["light", "💡 Світло", "l"]];

  function tabs() {
    const now = JSON.parse(F.toRequest(form)), was = JSON.parse(initial);
    return el("nav", { class: "tabs" }, TABS.map(([id, title, part]) =>
      el("button", { class: "tab" + (tab === id ? " on" : ""), onclick: () => { tab = id; adding = null; render(); window.scrollTo(0, 0); } },
        title, JSON.stringify(now[part]) !== JSON.stringify(was[part]) ? el("span", { class: "dot" }) : null)));
  }

  function render() {
    const scroll = window.scrollY;
    const focus = document.activeElement && document.activeElement.getAttribute("placeholder");
    const section = { places: placesSection, forecast: forecastSection, light: lightSection }[tab]();
    $("#app").replaceChildren(tabs(), section);
    const send = $("#send");
    send.disabled = !changed();
    send.textContent = changed() ? "Надіслати зміни" : "Змін ще нема";
    window.scrollTo(0, scroll);
    if (focus) { const f = document.querySelector('[placeholder="' + focus + '"]'); if (f) { f.focus(); } }
  }

  function banner(text, action) {
    $("#app").replaceChildren(el("div", { class: "banner" }, el("p", {}, text),
      action ? el("button", { class: "primary", onclick: action[1] }, action[0]) : null));
    $("#footer").hidden = true;
  }

  async function start() {
    applyTheme(T.theme());
    T.onTheme(applyTheme);
    T.ready();
    const raw = T.snapshotParam();
    let snap = null;
    try { snap = raw ? F.decodeSnapshot(raw) : null; } catch (e) { snap = null; }
    cat = await (await fetch("catalog.json", { cache: "no-cache" })).json();
    rules = cat.rules;
    if (!T.inTelegram() || !snap) return banner("Ця сторінка працює лише з Telegram: відкрий її кнопкою «📝 Відкрити форму».");
    const state = F.snapshotState(snap, Date.now() / 1000, rules.ttl);
    const refresh = ["🔄 Нова кнопка", () => T.send(JSON.stringify({ r: 1 }))];
    if (state === "version") return banner("Форма оновилась — потрібна нова кнопка.", refresh);
    if (state === "stale") return banner("Кнопка застаріла: вона діє 15 хв і один раз.", refresh);
    index = F.placeIndex(cat);
    form = F.fromSnapshot(snap);
    initial = F.toRequest(form);
    $("#send").addEventListener("click", () => { if (changed()) T.send(F.toRequest(form)); });
    render();
  }

  start().catch(() => banner("Не вдалось відкрити форму. Спробуй ще раз з бота."));
})();
