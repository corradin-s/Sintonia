// Sintonìa: the next three days of shows for the stations whose schedules a phone can't read by itself
// (their servers don't let a web page read them), read here on GitHub and saved as plan.json next to the app.
// The app uses it for "on now" and "next live" on the cards of those stations. Times in UTC milliseconds.
import fs from "fs";

const html = fs.readFileSync("index.html", "utf8");
const NAME = {};
for (const m of html.matchAll(/<li class="tile" data-id="([^"]+)"[\s\S]*?<span class="name">([^<]+)<\/span>/g)) NAME[m[1]] = m[2].replace(/&amp;/g, "&");

const RADIOCULT = { wwfm: "worldwide-fm", noods: "noods-radio", bcr: "bcr", hanoi: "ha-noi-community-radio", rotation: "rotation-radio-befbc736", sonic: "sonicradio", rbl: "rblmedia-a4a44e62", rough: "rough-radio-9a2b1da0", verslibre: "vers-libre", parea: "parea-radio-b7474105" };
const RADIOCO = { super45: "s421105570", tirkultura: "s216811754", relativa: "sd6131729c" };
const NOT_LIVE = /\((r|rerun|repeat|restream|replay)\)|\b(restream|rerun|repeat|replay|archive|archivi|rotazione|night music|all day|playlist|auto ?dj|best of|staff picks)\b/i;
const GENERIC = /^(\w+day\s*-\s*show\s*\d+|default|music|playlist)$|^blocked\b/i;
// blocks of the day rather than shows (as in weekly-schedule.mjs): "Jueves Mañana", "N o c h e s", "Morning_Mix"
const BLOCKS = /^reemisi[oó]n\b|\bweekly picks\b|^(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|noches?) (ma[ñn]ana|midday|mediod[ií]a|tarde|noche|relativas?)\b|(\b\S ){4,}|_[A-Za-z]/i;
const DIAG = !!process.env.DIAG;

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
  t = clean(t);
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
  if (DIAG) { const c = {}; for (const e of j.episodes || []) { const ch = (e.channel || [])[0] || {}; const k = ch.slug + " " + ch.streamerMountPoint; c[k] = (c[k] || 0) + 1; } console.log("RINSE channels", JSON.stringify(c)); console.log("RINSE sample", JSON.stringify((j.episodes || []).filter((e) => ((e.channel || [])[0] || {}).slug === "uk").slice(0, 6).map((e) => [e.title, e.episodeTime, e.episodeLength, e.isRebroadcast, (e.channel || []).map((x) => x.slug)]))); }
  // Rinse has several channels (Kool FM, Rinse France...): only Rinse UK, the one in the app
  for (const e of j.episodes || []) {
    const ch = (e.channel || [])[0] || {};
    if (!/\/rinse_uk\//.test(ch.streamerMountPoint || "") && ch.slug !== "uk") continue;
    const a = Date.parse(e.episodeTime), b = a + (+e.episodeLength || 0) * 60000;
    const show = (e.parentShow || [])[0], t = (show && show.title) || e.displayTitle || String(e.title || "").replace(/\s*-\s*\d\d\/\d\d\/\d{4}.*$/, "");
    add("rinse", t, a, b, !e.isRebroadcast);
  }
}).catch((e) => failed.push("rinse " + e.message)));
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
