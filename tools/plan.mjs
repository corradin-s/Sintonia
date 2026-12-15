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
const GENERIC = /^(\w+day\s*-\s*show\s*\d+|default|music|playlist|morning|afternoon|evening|back in a bit)$|^blocked\b/i;
// blocks of the day rather than shows (as in weekly-schedule.mjs): "Jueves Mañana", "N o c h e s", "Morning_Mix"
const BLOCKS = /^reemisi[oó]n\b|\bweekly picks\b|^(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|noches?) (ma[ñn]ana|midday|mediod[ií]a|tarde|noche|relativas?)\b|(\b\S ){4,}|_[A-Za-z]/i;
const DIAG = !!process.env.DIAG;

// a London wall-clock time as a moment
function london(y, mo, d, h, mi) {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "Europe/London", hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(guess).map((x) => [x.type, x.value]));
  return guess - (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - guess);
}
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
function add(id, t, a, b, live) {
  t = clean(t).replace(/\s+_\s+/g, " "); // "eseja _ w/ _ egija"
  if (!t || GENERIC.test(t) || BLOCKS.test(t) || !isFinite(a) || !isFinite(b) || b <= a || b < from || a > to) return;
  if (NAME[id] && t.toLowerCase() === NAME[id].toLowerCase()) return; // the station's own name is not a show
  (out[id] = out[id] || []).push({ t, a, b, live: !!live && !NOT_LIVE.test(t) });
}

const jobs = [];
for (const [id, sid] of Object.entries(RADIOCULT)) jobs.push(getJSON(`https://api.radiocult.fm/api/station/${sid}/schedule?startDate=${new Date(from).toISOString()}&endDate=${new Date(to).toISOString()}`).then((j) => {
  for (const e of j.schedules || []) {
    const kind = e.media && e.media.type;
    if (kind === "playlist") continue; // the automatic playlist between shows
    add(id, e.title, Date.parse(e.startDateUtc || e.start), Date.parse(e.endDateUtc || e.end), kind === "live");
  }
}).catch((e) => failed.push(id + " " + e.message)));
for (const [id, sid] of Object.entries(RADIOCO)) jobs.push(getJSON(`https://public.radio.co/stations/${sid}/embed/schedule`).then((j) => {
  for (const e of j.data || []) add(id, (e.playlist && (e.playlist.title || e.playlist.name)) || "", Date.parse(e.start), Date.parse(e.end), true);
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
await Promise.all(jobs);

for (const id of Object.keys(out)) out[id].sort((p, q) => p.a - q.a);
console.log(Object.keys(out).sort().map((id) => id + " " + out[id].length).join(", ") || "nothing read");
if (failed.length) console.log("not read: " + failed.join("; "));
if (DIAG) for (const id of Object.keys(out)) console.log("PLAN", id, JSON.stringify(out[id].slice(0, 4).map((x) => [x.t, new Date(x.a).toISOString(), new Date(x.b).toISOString(), x.live])));

// a station that couldn't be read this time keeps what it had, until its shows are over
let old = {};
try { old = JSON.parse(fs.readFileSync("plan.json", "utf8")).s || {}; } catch (e) {}
for (const id of Object.keys(old)) if (!out[id]) { const keep = old[id].filter((x) => x.b > Date.now()); if (keep.length) out[id] = keep; }

const sorted = Object.fromEntries(Object.keys(out).sort().map((id) => [id, out[id]]));
if (JSON.stringify(sorted) === JSON.stringify(old)) { console.log("no change"); process.exit(0); }
fs.writeFileSync("plan.json", JSON.stringify({ note: "Shows of the next days for stations a phone can't read directly; made on GitHub every two hours by tools/plan.mjs. Times in UTC milliseconds.", at: new Date().toISOString(), s: sorted }) + "\n");
fs.writeFileSync("changed.txt", "plan.json\n");
console.log("plan.json written");
