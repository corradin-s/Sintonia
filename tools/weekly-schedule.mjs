// Sintonia: every Sunday, next week's shows on the stations that publish a schedule, in Italian time,
// numbered, as an issue in this repository (so GitHub emails it). Replying with three numbers fills This week
// (see tools/picks-from-comment.mjs). Reruns, archives and automatic playlists are left out.
import fs from "fs";

const ROME = "Europe/Rome";
const html = fs.readFileSync("index.html", "utf8") + (fs.existsSync("prova/index.html") ? fs.readFileSync("prova/index.html", "utf8") : "");
const ST = {};
for (const m of html.matchAll(/<li class="tile" data-id="([^"]+)"[^>]*data-tz="([^"]+)"[\s\S]*?<span class="name">([^<]+)<\/span>/g)) {
  if (!ST[m[1]]) ST[m[1]] = { id: m[1], tz: m[2], name: m[3].replace(/&amp;/g, "&") };
}

const NTS = { nts1: 1, nts2: 2 };
const AIRTIME = { kiosk: "kioskradiobxl", raheem: "radioraheem", cashmere: "cashmereradio", batuta: "radioims", stegi: "movementathens", ehfm: "ehfm", pass: "pass", retreat: "retreatradio" };
// (Refuge and Newtown keep only generic slots on radio.co, "Monday - Show 1" and "Default": their real schedules are elsewhere)
const RADIOCO = { super45: "s421105570", tirkultura: "s216811754", relativa: "sd6131729c" }; // Buena Vida (s69b281ac0) when it joins the app
const RADIOCULT = { wwfm: "worldwide-fm", noods: "noods-radio", bcr: "bcr", hanoi: "ha-noi-community-radio", rotation: "rotation-radio-befbc736", sonic: "sonicradio", rbl: "rblmedia-a4a44e62", rough: "rough-radio-9a2b1da0", verslibre: "vers-libre", parea: "parea-radio-b7474105" };
const DIAG = !!process.env.DIAG, REGEN = !!process.env.REGEN; // DIAG: only say, station by station, what was read and what was left out

// the week, Monday to Sunday in Italian time: on Sunday it's the coming week, on other days what is left of this one
const DOW = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
const romeDay = (t) => Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: ROME, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(t).map((x) => [x.type, x.value]));
const midnight = (t, plus) => { const p = romeDay(t); return zoned(new Date(Date.UTC(+p.year, +p.month - 1, +p.day + plus)).toISOString().slice(0, 10) + " 00:00:00", ROME); };
const now = Date.now(), dow = DOW[romeDay(now).weekday];
const from = dow === 6 ? midnight(now, 1) : now, to = midnight(now, dow === 6 ? 8 : 7 - dow);
const BLOCKS = /^reemisi[oó]n\b|\bweekly picks\b|^(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|noches?) (ma[ñn]ana|midday|mediod[ií]a|tarde|noche|relativas?)\b|(\b\S ){4,}|_[A-Za-z]/i;
const SKIP = /\((r|repeat|restream|replay)\)|\brepeats?\b|re-?run|restream|replay|archiv|rotation|playlist|best of|off ?air|default|overnight|auto ?dj|staff picks|non-?stop|^music$|834\W*music|^\w+day\s*-\s*show\s*\d+$|^(morning|afternoon|evening|back in a bit)$/i; // the last: Buena Vida's automatic playlists
// one-offs worth a look, listed again at the top
const SPECIAL = /special|\bb2b\b|tribute|launch|takeover|in conversation|anniversar|birthday|premiere|showcase|listening party|live (at|from|in)\b/i;
const clean = (t) => String(t || "").replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "’").replace(/&quot;/g, "\"").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const firstSentence = (t) => { const c = clean(t); if (!c) return ""; const m = /^(.{20,160}?[.!?])(\s|$)/.exec(c); return (m ? m[1] : c.slice(0, 140)).trim(); };

async function getJSON(url) {
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 20000);
  try { const r = await fetch(url, { signal: ctl.signal, headers: { "user-agent": "Sintonia weekly schedule (+https://corradin-s.github.io/Sintonia/)" } }); if (!r.ok) throw new Error(r.status); return await r.json(); }
  finally { clearTimeout(timer); }
}
// "2026-10-26 18:00:00" in a station's time zone, as a UTC timestamp
function zoned(local, tz) {
  const [d, t] = local.split(" "); const [y, mo, da] = d.split("-").map(Number); const [h, mi, s] = (t || "0:0:0").split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, da, h, mi, s || 0);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
  const asIf = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return guess - (asIf - guess);
}

const shows = [], missing = [], stat = {}, RAW = [], LIVE = [];
const add = (id, title, start, end, why) => {
  title = clean(title);
  const S = stat[id] || (stat[id] = { raw: 0, week: 0, skip: 0, len: 0, own: 0, kept: 0, eg: [] });
  S.raw++; if (S.eg.length < 6) S.eg.push(title + " [" + Math.round((end - start) / 60000) + "′]");
  if (!ST[id] || !title || !(start >= from && start < to) || !(end > start)) return;
  S.week++;
  const mins = (end - start) / 60000;
  if (SKIP.test(title) || BLOCKS.test(title)) { S.skip++; return; }
  if (mins < 25 || mins > 6 * 60) { S.len++; return; }
  if (title.toLowerCase() === ST[id].name.toLowerCase()) { S.own++; return; }
  S.kept++;
  shows.push({ id, title, start, end, why: firstSentence(why), raw: why });
};

const jobs = [];
for (const [id, ch] of Object.entries(NTS)) jobs.push(getJSON("https://www.nts.live/api/v2/radio/schedule/" + ch).then((j) => {
  for (const d of j.results || []) for (const b of d.broadcasts || []) {
    const det = (b.embeds && b.embeds.details) || {};
    add(id, b.broadcast_title || det.name, Date.parse(b.start_timestamp), Date.parse(b.end_timestamp), det.description);
  }
}).catch((e) => missing.push(ST[id] ? ST[id].name : id)));
for (const [id, sub] of Object.entries(AIRTIME)) jobs.push(getJSON(`https://${sub}.airtime.pro/api/week-info`).then((j) => {
  for (const [k, list] of Object.entries(j)) if (Array.isArray(list)) for (const s of list) {
    if (s.auto_dj) continue;
    add(id, s.name, zoned(s.starts || s.start_timestamp, ST[id].tz), zoned(s.ends || s.end_timestamp, ST[id].tz), s.description || s.instance_description);
  }
}).catch(() => missing.push(ST[id] ? ST[id].name : id)));
for (const [id, sid] of Object.entries(RADIOCO)) jobs.push(getJSON(`https://public.radio.co/stations/${sid}/embed/schedule`).then((j) => {
  for (const e of j.data || []) add(id, (e.playlist && (e.playlist.title || e.playlist.name)) || "", Date.parse(e.start), Date.parse(e.end), e.description);
}).catch(() => missing.push(ST[id] ? ST[id].name : id)));
for (const [id, sid] of Object.entries(RADIOCULT)) jobs.push(getJSON(`https://api.radiocult.fm/api/station/${sid}/schedule?startDate=${new Date(from).toISOString()}&endDate=${new Date(to).toISOString()}`).then((j) => {
  const list = j.schedules || (j.result && (j.result.schedules || j.result)) || j.data || [];
  for (const e of Array.isArray(list) ? list : []) {
    if (e.media && e.media.type === "playlist") continue;
    add(id, e.title, Date.parse(e.startDateUtc || e.start), Date.parse(e.endDateUtc || e.end), e.description);
    if (process.env.DESC && new RegExp(process.env.DESC, "i").test(e.title || "")) RAW.push({ id, sid, e }); // (DESC) the whole entry, and its artists below
    if (process.env.LIVE) LIVE.push({ id, t: e.title, s: e.startDateUtc || e.start, m: (e.media && e.media.type) || "?" }); // (LIVE) what kind of show it is
  }
}).catch(() => missing.push(ST[id] ? ST[id].name : id)));
await Promise.all(jobs);

// daily strips (the same title, give or take a number, three or more times in the week) are left out,
// and a show that comes back later in the week is listed only the first time
const key = (s) => s.id + "|" + s.title.toLowerCase().replace(/\d+/g, "#").replace(/[^\p{L}#]+/gu, " ").trim();
const times = {};
for (const s of shows) times[key(s)] = (times[key(s)] || 0) + 1;
const seen = new Set();
const list = shows.sort((a, b) => a.start - b.start || a.id.localeCompare(b.id)).filter((s) => {
  const k = key(s);
  if (times[k] >= 3 || seen.has(k)) return false;
  seen.add(k); return true;
});
list.forEach((s, i) => { s.n = i + 1; });
const day = (t) => new Intl.DateTimeFormat("it-IT", { timeZone: ROME, weekday: "long", day: "numeric", month: "long" }).format(t);
const hm = (t) => new Intl.DateTimeFormat("it-IT", { timeZone: ROME, hour: "2-digit", minute: "2-digit" }).format(t);
const short = (t) => new Intl.DateTimeFormat("it-IT", { timeZone: ROME, day: "numeric", month: "short" }).format(t);
const dayShort = (t) => new Intl.DateTimeFormat("it-IT", { timeZone: ROME, weekday: "short", day: "numeric" }).format(t);
const specials = list.filter((s) => SPECIAL.test(s.title));
const readable = new Set([...Object.keys(NTS), ...Object.keys(AIRTIME), ...Object.keys(RADIOCO), ...Object.keys(RADIOCULT)]);
const unread = Object.values(ST).filter((s) => !readable.has(s.id)).map((s) => s.name);
if (DIAG) {
  const after = {}; for (const s of list) after[s.id] = (after[s.id] || 0) + 1;
  for (const st of Object.values(ST)) {
    const S = stat[st.id];
    console.log(`${st.name.padEnd(28)} ${readable.has(st.id) ? "" : "(no source) "}` + (S ? `read ${S.raw}, this week ${S.week}, left out: reruns/playlists ${S.skip}, length ${S.len}, station's name ${S.own}; kept ${S.kept}, in the list ${after[st.id] || 0}  e.g. ${S.eg.join(" | ")}` : (missing.includes(st.name) ? "could not be read" : "nothing")));
  }
  // DESC: the whole description of the shows whose title matches, to write about them
  if (process.env.LIVE) for (const x of LIVE.sort((a, b) => Date.parse(a.s) - Date.parse(b.s))) console.log("KIND", x.m, "|", x.id, "|", x.s, "|", x.t);
  for (const { id, sid, e } of RAW) {
    console.log("RAW", id, JSON.stringify(e).slice(0, 2500));
    for (const a of e.artistIds || (e.artists || []).map((x) => x.id || x) || []) {
      try { const j = await getJSON(`https://api.radiocult.fm/api/station/${sid}/artists/${a}`); console.log("ARTIST", id, JSON.stringify(j).slice(0, 2500)); } catch (er) { console.log("ARTIST", id, a, "fail", er.message); }
    }
  }
  if (process.env.DESC) for (const x of list.filter((x) => new RegExp(process.env.DESC, "i").test(x.title))) console.log("DESC", x.id, "|", x.title, "|", new Date(x.start).toISOString(), "|", JSON.stringify(x.raw || "").slice(0, 3000));
  for (const id of ["tirkultura", "relativa", "kiosk", "ehfm", "rough", "parea", "raheem", "super45"]) console.log("LIST", id, list.filter((x) => x.id === id).map((x) => x.title).join(" | "));
  // a few sources not yet used, to see whether they answer
  for (const u of ["https://api.radioking.io/widget/radio/mutant-radio/schedule", "https://api.radioking.io/widget/radio/mutant-radio/planning", "https://www.radioking.com/widgets/api/v1/radio/mutant-radio/schedule", "https://rmrlive.com/wp-json/", "https://rmrlive.com/wp-json/wp/v2/types"]) {
    try { const r = await fetch(u); const t = await r.text(); console.log("PROBE", r.status, u, t.slice(0, 300).replace(/\s+/g, " ")); } catch (e) { console.log("PROBE fail", u, e.message); }
  }
  for (const [id, sub] of Object.entries(AIRTIME)) if (!(stat[id] && stat[id].kept)) {
    try { const j = await getJSON(`https://${sub}.airtime.pro/api/week-info`); console.log("AIRTIME", id, Object.keys(j).join(","), JSON.stringify(Object.values(j).find((v) => Array.isArray(v) && v.length) || []).slice(0, 400)); } catch (e) { console.log("AIRTIME", id, "fail", e.message); }
  }
  for (const [id, sid] of Object.entries(RADIOCO)) if (!(stat[id] && stat[id].kept)) {
    try { const j = await getJSON(`https://public.radio.co/stations/${sid}/embed/schedule`); console.log("RADIOCO", id, JSON.stringify(j).slice(0, 500)); } catch (e) { console.log("RADIOCO", id, "fail", e.message); }
  }
  process.exit(0);
}
function compose(shown) {
  let b = `Ecco i programmi della settimana sulle radio di Sintonia, **in ora italiana**.\n\n` +
    `**Per scegliere This week rispondi qui con tre numeri**, per esempio \`12, 57, 140\`: entro qualche minuto li trovi nell'app.\n\n` +
    `Se in settimana c'è un festival o un evento nelle città delle radio, più tardi arriva qui sotto una proposta per This week: rispondi \`evento ok\` per pubblicarla.\n\n` +
    `Sono esclusi repliche, archivi, playlist automatiche e le trasmissioni fisse di ogni giorno.` +
    (missing.length ? ` Questa volta non è stato possibile leggere: ${[...new Set(missing)].join(", ")}.` : "") +
    (unread.length ? ` Non pubblicano un palinsesto leggibile: ${unread.join(", ")}.` : "") + `\n`;
  const sp = specials.filter((s) => shown.includes(s));
  if (sp.length) b += `\n### Da notare\n` + sp.map((s) => `- **${s.n}** — ${dayShort(s.start)}, ${hm(s.start)}, ${ST[s.id].name}: ${s.title}`).join("\n") + "\n";
  let cur = "";
  for (const s of shown) {
    const d = day(s.start);
    if (d !== cur) { cur = d; b += `\n### ${d.charAt(0).toUpperCase() + d.slice(1)}\n`; }
    b += `- **${s.n}** · ${hm(s.start)}–${hm(s.end)} · ${ST[s.id].name} · ${s.title}\n`;
  }
  if (shown.length < list.length) b += `\n_L'elenco continua oltre il limite di lunghezza di GitHub: mancano ${list.length - shown.length} programmi alla fine della settimana._\n`;
  // the numbers, hidden in the issue, compact: [number, station, start in minutes since 1970, length in minutes]; titles are in the list above
  const data = Buffer.from(JSON.stringify(shown.map((s) => [s.n, s.id, Math.round(s.start / 60000), Math.round((s.end - s.start) / 60000)]))).toString("base64");
  return b + `\n<!-- sintonia-picks:${data} -->\n`;
}
// an issue holds up to 65,536 characters: if the week doesn't fit, its last shows are left out
let shown = list, body = compose(shown);
while (body.length > 64000 && shown.length) { shown = shown.slice(0, Math.floor(shown.length * 0.95)); body = compose(shown); }
const title = `Palinsesti dal ${short(from)} al ${short(to - 864e5)}`;
console.log(`${title}: ${shown.length} of ${list.length} shows (${shows.length} before strips), ${specials.length} to note; not read: ${missing.join(", ") || "none"}; body ${body.length} chars`);

const token = process.env.GITHUB_TOKEN, repo = process.env.REPO;
if (!token || !repo) { fs.writeFileSync("schedule-preview.md", body); process.exit(0); }
const gh = async (path, opts = {}) => {
  const r = await fetch("https://api.github.com/repos/" + repo + path, { ...opts, headers: { authorization: "Bearer " + token, accept: "application/vnd.github+json", "content-type": "application/json" } });
  if (!r.ok) throw new Error(path + " " + r.status + " " + (await r.text()).slice(0, 200));
  return r.status === 204 ? null : r.json();
};
// once a week: if this week's list is already open (a run started by hand, or a late scheduled one), nothing more
const open = await gh("/issues?state=open&per_page=100");
const same = open.find((i) => !i.pull_request && i.title === title);
if (same && REGEN) { await gh("/issues/" + same.number, { method: "PATCH", body: JSON.stringify({ body }) }); console.log("written again: #" + same.number); process.exit(0); }
if (same) { console.log("already there: " + title); process.exit(0); }
// last week's list is closed, so the inbox keeps only the current one
for (const i of open) {
  if (!i.pull_request && /^Palinsesti /.test(i.title)) await gh("/issues/" + i.number, { method: "PATCH", body: JSON.stringify({ state: "closed" }) });
}
await gh("/issues", { method: "POST", body: JSON.stringify({ title, body }) });
