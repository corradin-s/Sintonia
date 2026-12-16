// Sintonìa: the next three days of shows for the stations whose schedules a phone can't read by itself
// (their servers don't let a web page read them), read here on GitHub and saved as plan.json next to the app.
// The app uses it for "on now" and "next live" on the cards of those stations. Times in UTC milliseconds.
import fs from "fs";

const html = fs.readFileSync("index.html", "utf8");
const NAME = {};
for (const m of html.matchAll(/<li class="tile" data-id="([^"]+)"[\s\S]*?<span class="name">([^<]+)<\/span>/g)) NAME[m[1]] = m[2].replace(/&amp;/g, "&");

const RADIOCULT = { wwfm: "worldwide-fm", noods: "noods-radio", bcr: "bcr", hanoi: "ha-noi-community-radio", rotation: "rotation-radio-befbc736", sonic: "sonicradio", rbl: "rblmedia-a4a44e62", rough: "rough-radio-9a2b1da0", verslibre: "vers-libre", parea: "parea-radio-b7474105" };
const RADIOCO = { super45: "s421105570", tirkultura: "s216811754", relativa: "sd6131729c", buenavida: "s69b281ac0" };
const NOT_LIVE = /\((r|rerun|repeat|restream|replay)\)|\b(restream|rerun|repeat|replay|archive|archivi|rotazione|night music|all day|playlist|auto ?dj|best of|staff picks)\b/i;
const GENERIC = /^(\w+day\s*-\s*show\s*\d+|default|music|playlist|morning|afternoon|evening|back in a bit|open|tba|tbc)$|^blocked\b/i; // "OPEN": a free slot in Newtown's calendar
// blocks of the day rather than shows (as in weekly-schedule.mjs): "Jueves Mañana", "N o c h e s", "Morning_Mix"
const BLOCKS = /^reemisi[oó]n\b|\bweekly picks\b|^(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|noches?) (ma[ñn]ana|midday|mediod[ií]a|tarde|noche|relativas?)\b|(\b\S ){4,}|_[A-Za-z]/i;
const DIAG = !!process.env.DIAG;

// a London wall-clock time as a moment
function london(y, mo, d, h, mi) {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "Europe/London", hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(guess).map((x) => [x.type, x.value]));
  return guess - (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - guess);
}
// a wall-clock time in any zone, as a moment
function atZone(tz, y, mo, d, h, mi) {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(guess).map((x) => [x.type, x.value]));
  return guess - (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - guess);
}
const ent = (t) => String(t || "").replace(/&#x27;|&#0?39;/g, "’").replace(/&#x([0-9a-f]+);/gi, (x, c) => String.fromCharCode(parseInt(c, 16))).replace(/&#(\d+);/g, (x, c) => String.fromCharCode(+c));
const clean = (t) => String(t || "").replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "’").replace(/&quot;/g, "\"").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
async function getJSON(url) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { "user-agent": "Sintonia schedule (+https://sintonia.now)" } });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } finally { clearTimeout(timer); }
}

// today from midnight UTC, and the next two days: the file changes only when a schedule does, or a day passes
const day = new Date(); day.setUTCHours(0, 0, 0, 0);
const from = day.getTime(), to = from + 3 * 864e5;
const out = {}, failed = [];
// (livemarks.py) each show keeps two answers to "live?": the new reading of the stations' own marks, saved in prova/plan.json
// for the test copy, and the one the app had until now (lo), saved in plan.json, until the new one is approved
const NEW_ONLY = new Set(["lithium", "verslibre", "newtown"]);
function add(id, t, a, b, live, lo) {
  t = clean(t).replace(/\s+_\s+/g, " "); // "eseja _ w/ _ egija"
  if (!t || GENERIC.test(t) || BLOCKS.test(t) || !isFinite(a) || !isFinite(b) || b <= a || b < from || a > to) return;
  if (NAME[id] && t.toLowerCase() === NAME[id].toLowerCase()) return; // the station's own name is not a show
  (out[id] = out[id] || []).push({ t, a, b, live: !!live && !NOT_LIVE.test(t), lo: (lo === undefined ? !!live : !!lo) && !NOT_LIVE.test(t) });
}

const jobs = [];
for (const [id, sid] of Object.entries(RADIOCULT)) jobs.push(getJSON(`https://api.radiocult.fm/api/station/${sid}/schedule?startDate=${new Date(from).toISOString()}&endDate=${new Date(to).toISOString()}`).then((j) => {
  for (const e of j.schedules || []) {
    const kind = e.media && e.media.type;
    if (kind === "playlist") continue; // the automatic playlist between shows
    // live: the station's own "live" type, or "live" in the show's title (Rough Radio types its L863 live streams as mixes)
    add(id, e.title, Date.parse(e.startDateUtc || e.start), Date.parse(e.endDateUtc || e.end), kind === "live" || /\blive\b/i.test(e.title || ""), kind === "live");
  }
}).catch((e) => failed.push(id + " " + e.message)));
for (const [id, sid] of Object.entries(RADIOCO)) jobs.push(getJSON(`https://public.radio.co/stations/${sid}/embed/schedule`).then((j) => {
  // radio.co says nothing about live, except Radio Relativa, whose live shows carry the artist "Live Now"
  for (const e of j.data || []) add(id, (e.playlist && (e.playlist.title || e.playlist.name)) || "", Date.parse(e.start), Date.parse(e.end), id === "relativa" && /^live now$/i.test((e.playlist && e.playlist.artist) || ""), true);
}).catch((e) => failed.push(id + " " + e.message)));
jobs.push(getJSON("https://www.rinse.fm/api/query/v1/schedule").then((j) => {
  // Rinse has several channels (Kool FM, Rinse France...): only Rinse UK, the one in the app
  for (const e of j.episodes || []) {
    const ch = (e.channel || [])[0] || {};
    if (!/\/rinse_uk\//.test(ch.streamerMountPoint || "") && ch.slug !== "uk") continue;
    // the day is in episodeDate (or the title, "Name - 04/12/2026 - 23:00"), the time of day in episodeTime, both London time
    const tm = /(\d\d)\/(\d\d)\/(\d{4})\s*-\s*(\d\d):(\d\d)/.exec(e.title || ""), d = String(e.episodeDate || "").slice(0, 10).split("-"), h = /T(\d\d):(\d\d)/.exec(e.episodeTime || "");
    const a = tm ? london(+tm[3], +tm[2], +tm[1], +tm[4], +tm[5]) : d.length === 3 && h ? london(+d[0], +d[1], +d[2], +h[1], +h[2]) : NaN;
    const b = a + (+e.episodeLength || 0) * 60000;
    const show = (e.parentShow || [])[0], t = (show && show.title) || e.displayTitle || String(e.title || "").replace(/\s*-\s*\d\d\/\d\d\/\d{4}.*$/, "");
    add("rinse", t, a, b, !e.isRebroadcast);
  }
}).catch((e) => failed.push("rinse " + e.message)));
// IDA (Tallinn): the schedule is inside its own page, as data; the end of a show is the start of the next
jobs.push(fetch("https://idaidaida.net/schedule", { headers: { "user-agent": "Sintonia schedule (+https://sintonia.now)" } }).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); }).then((h) => {
  const t = h.replace(/\\"/g, '"'), L = [], seen = new Set();
  for (const part of t.split('{"start":"').slice(1)) {
    const a = Date.parse(part.slice(0, 24)), m = /"title":"([^"]*)"/.exec(part), rep = /"isRepeat":(true|false)/.exec(part), ch = /"channel":\{[^}]*"slug":"([a-z]+)"/.exec(part);
    if (!isFinite(a) || !m || !ch || ch[1] !== "tallinn" || seen.has(a)) continue;
    seen.add(a); L.push({ t: m[1].replace(/\\u([0-9a-f]{4})/gi, (x, c) => String.fromCharCode(parseInt(c, 16))), a, rep: !!rep && rep[1] === "true" });
  }
  L.sort((p, q) => p.a - q.a);
  L.forEach((x, k) => { const nx = L[k + 1], b = nx && nx.a - x.a <= 4 * 3600000 ? nx.a : x.a + 3600000; add("ida", x.t.replace(/\s*\[repeat\]\s*/i, " ").trim(), x.a, b, !x.rep); });
  if (DIAG) console.log("IDA", L.length);
}).catch((e) => failed.push("ida " + e.message)));
// estakada99 (Vilnius): LibreTime's public week, in UTC; "(LIVE)" in a title marks the live shows, "(REPLAYS)" the reruns
jobs.push(getJSON("https://bo.e99.live/api/week-info?timezone=UTC").then((j) => {
  for (const k of Object.keys(j || {})) if (Array.isArray(j[k])) for (const e of j[k]) {
    const t = String(e.name || ""), live = /\(live\)/i.test(t);
    add("estakada", t.replace(/\s*\(live\)\s*$/i, ""), Date.parse(String(e.starts).replace(" ", "T") + "Z"), Date.parse(String(e.ends).replace(" ", "T") + "Z"), live);
  }
  if (DIAG) console.log("ESTAKADA", JSON.stringify((j && j.tuesday || []).slice(0, 2)).slice(0, 600));
}).catch((e) => failed.push("estakada " + e.message)));
// Satellite (Lisbon): AzuraCast's public schedule
jobs.push(getJSON("https://a9.asurahosting.com/api/station/satellite_radio/schedule?rows=60").then((j) => {
  for (const e of Array.isArray(j) ? j : []) add("satellite", e.title || e.name, (e.start_timestamp || 0) * 1000, (e.end_timestamp || 0) * 1000, e.type !== "playlist");
  if (DIAG) console.log("SATELLITE", JSON.stringify((Array.isArray(j) ? j : []).slice(0, 3)).slice(0, 800));
}).catch((e) => failed.push("satellite " + e.message)));
// Lithium (Paris): the site's table is "this week's live programme" (the rest of the time, the archives); a start hour each, Paris time
const getText = (url) => fetch(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; Sintonia schedule; +https://sintonia.now)" } }).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); });
const parisToday = () => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Paris", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date()).map((x) => [x.type, x.value])); return [+p.year, +p.month, +p.day]; };
jobs.push(getText("https://lithium.fm/").then((h) => {
  const [Y, M, D] = parisToday(), rows = [];
  for (const m of h.matchAll(/<tr[^>]*>\s*<td[^>]*>([^<]*)<\/td>\s*<td[^>]*>(\d{1,2})h(\d\d)?<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<\/tr>/g)) {
    const day = m[1].trim(); let y = Y, mo = M, d = D;
    if (/^tomorrow$/i.test(day)) { const t = new Date(Date.UTC(Y, M - 1, D + 1)); y = t.getUTCFullYear(); mo = t.getUTCMonth() + 1; d = t.getUTCDate(); }
    else if (!/^today$/i.test(day)) { const k = /(\d{1,2})\.(\d{1,2})/.exec(day); if (!k) continue; d = +k[1]; mo = +k[2]; y = mo < M - 6 ? Y + 1 : Y; }
    rows.push({ t: ent(clean(m[4])), a: atZone("Europe/Paris", y, mo, d, +m[2], +(m[3] || 0)) });
  }
  rows.sort((p, q) => p.a - q.a);
  rows.forEach((x, k) => { const nx = rows[k + 1], b = nx && nx.a - x.a <= 2 * 3600000 ? nx.a : x.a + 3600000; add("lithium", x.t.replace(/[‘’]/g, "'"), x.a, b, true); });
  if (DIAG) console.log("LITHIUM", rows.length);
}).catch((e) => failed.push("lithium " + e.message)));
// Vers Libre (Bergen): its own page of "this week's live shows"; "(r)" marks a rerun. Oslo time
jobs.push(getText("https://verslib.re/schedule").then((h) => {
  const L = h.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, "\n").split("\n").map((x) => ent(x).trim()).filter(Boolean);
  const [Y, M] = parisToday(); let date = null, n = 0;
  for (let i = 0; i < L.length; i++) {
    const dm = /^(\d\d)\s*\.\s*(\d\d)$/.exec(L[i]);
    if (dm && /^(MON|TUE|WED|THU|FRI|SAT|SUN)$/.test(L[i - 1] || "")) { const mo = +dm[2]; date = [mo < M - 6 ? Y + 1 : Y, mo, +dm[1]]; continue; }
    const t1 = /^(\d\d):(\d\d)$/.exec(L[i]), t2 = /^(\d\d):(\d\d)$/.exec(L[i + 2] || "");
    if (!date || !t1 || L[i + 1] !== "–" || !t2 || !L[i + 3]) continue;
    const title = clean(L[i + 3]), a = atZone("Europe/Oslo", date[0], date[1], date[2], +t1[1], +t1[2]);
    let b = atZone("Europe/Oslo", date[0], date[1], date[2], +t2[1], +t2[2]); if (b <= a) b += 864e5;
    add("verslibre", title.replace(/\s*\(r\)\s*$/i, ""), a, b, !/\(r\)\s*$/i.test(title)); n++; i += 3;
  }
  if (DIAG) console.log("VERSLIBRE", n);
}).catch((e) => failed.push("verslibre " + e.message)));
// Newtown (Brooklyn): the shows of its site's calendar, mostly live two-hour shows from Bushwick
jobs.push(getText("https://newtownradio.com/").then((h) => {
  let n = 0;
  for (const m of h.replace(/\\\//g, "/").matchAll(/\{"title":"([^"]*)","start":"([^"]+)","end":"([^"]+)"/g)) { add("newtown", ent(m[1].replace(/\\u0026/g, "&")), Date.parse(m[2]), Date.parse(m[3]), true); n++; }
  if (DIAG) console.log("NEWTOWN", n);
}).catch((e) => failed.push("newtown " + e.message)));
await Promise.all(jobs);

for (const id of Object.keys(out)) out[id].sort((p, q) => p.a - q.a);
console.log(Object.keys(out).sort().map((id) => id + " " + out[id].length).join(", ") || "nothing read");
if (failed.length) console.log("not read: " + failed.join("; "));
if (DIAG) for (const id of Object.keys(out)) console.log("PLAN", id, JSON.stringify(out[id].slice(0, 4).map((x) => [x.t, new Date(x.a).toISOString(), new Date(x.b).toISOString(), x.live])));

// a station that couldn't be read this time keeps what it had, until its shows are over
function save(file, pick, skip) {
  let old = {};
  try { old = JSON.parse(fs.readFileSync(file, "utf8")).s || {}; } catch (e) {}
  const now = {};
  for (const id of Object.keys(out)) if (!skip.has(id)) now[id] = out[id].map((x) => ({ t: x.t, a: x.a, b: x.b, live: pick(x) }));
  for (const id of Object.keys(old)) if (!now[id] && !skip.has(id)) { const keep = old[id].filter((x) => x.b > Date.now()); if (keep.length) now[id] = keep; }
  const sorted = Object.fromEntries(Object.keys(now).sort().map((id) => [id, now[id]]));
  if (JSON.stringify(sorted) === JSON.stringify(old)) { console.log(file + ": no change"); return false; }
  fs.writeFileSync(file, JSON.stringify({ note: "Shows of the next days for stations a phone can't read directly; made on GitHub every two hours by tools/plan.mjs. Times in UTC milliseconds.", at: new Date().toISOString(), s: sorted }) + "\n");
  console.log(file + " written");
  return true;
}
const c1 = save("plan.json", (x) => x.lo, NEW_ONLY), c2 = save("prova/plan.json", (x) => x.live, new Set());
if (c1 || c2) fs.writeFileSync("changed.txt", "plan.json\n");
if (DIAG) for (const id of Object.keys(out)) { const a = out[id].filter((x) => x.live).length, b = out[id].filter((x) => x.lo).length; console.log("LIVECOUNT", id, "new", a, "old", b, "of", out[id].length); }
