(function (root) {
  "use strict";

  const VERSION = 1;

  function decodeSnapshot(s) {
    const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return JSON.parse(new TextDecoder("utf-8").decode(bytes));
  }

  function snapshotState(snap, now, ttl) {
    if (!snap) return "none";
    if (snap.v !== VERSION) return "version";
    if (now - snap.t > ttl - 30) return "stale";
    return "ok";
  }

  function fromSnapshot(snap) {
    return {
      key: snap.k,
      places: snap.p.slice(),
      forecast: Object.assign({}, snap.f),
      placeOwn: !!snap.fx,
      queues: snap.l.q.map((q) => ({ op: q[0], group: q[1], label: q[2] })),
      remindOff: snap.l.ro,
      remindOn: snap.l.rn,
      summary: snap.l.s,
    };
  }

  function toRequest(form) {
    return JSON.stringify({
      v: VERSION,
      k: form.key,
      p: form.places.slice(),
      f: {
        on: form.forecast.on, day: form.forecast.day, night: form.forecast.night,
        night_from: form.forecast.night_from, night_to: form.forecast.night_to,
      },
      l: {
        q: form.queues.map((q) => [q.op, q.group, q.label || null]),
        ro: form.remindOff, rn: form.remindOn, s: form.summary,
      },
    });
  }

  function cleanLabel(text, max) {
    const t = String(text || "").replace(/\s/g, " ").replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200c\u200e-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff\ufff9-\ufffb]/g, "")
      .split(/\s+/).filter(Boolean).join(" ");
    return t && [...t].length <= max ? t : null;
  }

  function placeIndex(cat) {
    const out = [];
    for (const r of cat.regions) {
      out.push({ key: r.id, title: r.name, sub: r.id === "31" || r.id === "30" ? "місто" : "уся область", kind: "region" });
      for (const d of cat.districts[r.id] || []) out.push({ key: r.id + ":" + d, title: d, sub: r.name, kind: "district" });
    }
    for (const c of cat.cities) out.push({ key: c.key, title: c.name, sub: "місто, " + c.region, kind: "city" });
    for (const [uid, name, raion] of cat.towns || []) out.push({ key: uid + ":" + raion, title: name, sub: "→ " + raion, kind: "town" });
    return out;
  }

  function placeTitle(index, key) {
    const p = index.find((x) => x.key === key && x.kind !== "town");
    if (p) return p;
    const i = key.indexOf(":");
    return { key: key, title: i < 0 ? key : key.slice(i + 1), sub: "", kind: "other" };
  }

  function searchPlaces(index, query, chosen, limit) {
    const q = query.trim().toLowerCase().replace(/[ʼ'’`]/g, "");
    if (q.length < 2) return [];
    const norm = (s) => s.toLowerCase().replace(/[ʼ'’`]/g, "");
    const starts = [], has = [];
    for (const p of index) {
      if (chosen.indexOf(p.key) >= 0) continue;
      const t = norm(p.title), s = norm(p.sub);
      if (t.startsWith(q) || t.split(/[\s-]/).some((w) => w.startsWith(q))) starts.push(p);
      else if (t.indexOf(q) >= 0 || s.startsWith(q)) has.push(p);
    }
    const order = { city: 0, region: 1, town: 2, district: 3, other: 4 };
    starts.sort((a, b) => order[a.kind] - order[b.kind]);
    return starts.concat(has).slice(0, limit || 12);
  }

  const api = { VERSION, decodeSnapshot, snapshotState, fromSnapshot, toRequest, cleanLabel, placeIndex, placeTitle,
    searchPlaces };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CalmForm = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
