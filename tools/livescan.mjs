// Sintonìa: a look at how each station marks its live shows (research only, prints and changes nothing).
// Run by the "Station schedules" workflow when started by hand with "Print what was read".
const UA = { "user-agent": "Sintonia schedule (+https://sintonia.now)" };
async function get(url, asText) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: UA });
    if (!r.ok) throw new Error(r.status);
    return asText ? await r.text() : await r.json();
  } finally { clearTimeout(timer); }
}
const cut = (v, n = 160) => String(v == null ? "" : v).replace(/\s+/g, " ").slice(0, n);
const day = new Date(); day.setUTCHours(0, 0, 0, 0);
const from = new Date(day), to = new Date(+day + 7 * 864e5);
const say = (...a) => console.log(...a);

const RADIOCULT = { wwfm: "worldwide-fm", noods: "noods-radio", bcr: "bcr", hanoi: "ha-noi-community-radio", rotation: "rotation-radio-befbc736", sonic: "sonicradio", rbl: "rblmedia-a4a44e62", rough: "rough-radio-9a2b1da0", verslibre: "vers-libre", parea: "parea-radio-b7474105" };
for (const [id, sid] of Object.entries(RADIOCULT)) {
  try {
    const j = await get(`https://api.radiocult.fm/api/station/${sid}/schedule?startDate=${from.toISOString()}&endDate=${to.toISOString()}`);
    const S = j.schedules || [], types = {};
    S.forEach((e) => { const k = (e.media && e.media.type) || "none"; types[k] = (types[k] || 0) + 1; });
    say(`RC ${id} n=${S.length} types=${JSON.stringify(types)} keys=${S[0] ? Object.keys(S[0]).join(",") : ""}`);
    if (S[0]) say(`RC ${id} media=${cut(JSON.stringify(S[0].media), 300)}`);
    const words = S.filter((e) => /\blive\b/i.test(e.title || "")).slice(0, 5).map((e) => [e.media && e.media.type, cut(e.title, 60)]);
    if (words.length) say(`RC ${id} 'live' in titles: ${JSON.stringify(words)}`);
    const other = S.find((e) => e.media && e.media.type !== "playlist");
    if (other) say(`RC ${id} sample=${cut(JSON.stringify(other), 900)}`);
  } catch (e) { say(`RC ${id} failed ${e.message}`); }
}

const AIRTIME = { kiosk: "kioskradiobxl", raheem: "radioraheem", cashmere: "cashmereradio", stegi: "movementathens", ehfm: "ehfm", pass: "pass", retreat: "retreatradio", batuta: "radioims" };
for (const [id, sub] of Object.entries(AIRTIME)) {
  try {
    const j = await get(`https://${sub}.airtime.pro/api/week-info?timezone=UTC`);
    const L = Object.keys(j).filter((k) => Array.isArray(j[k])).flatMap((k) => j[k]);
    say(`AT ${id} n=${L.length} keys=${L[0] ? Object.keys(L[0]).join(",") : ""}`);
    const liveish = L.filter((x) => /\blive\b/i.test((x.name || "") + " " + (x.description || "") + " " + (x.genre || "")));
    say(`AT ${id} with 'live' in name/description/genre: ${liveish.length}; e.g. ${JSON.stringify(liveish.slice(0, 4).map((x) => [cut(x.name, 50), cut(x.description, 60), x.genre, x.auto_dj]))}`);
    say(`AT ${id} samples=${JSON.stringify(L.slice(0, 3).map((x) => ({ name: cut(x.name, 50), d: cut(x.description, 60), g: x.genre, auto: x.auto_dj, url: cut(x.url, 50) })))}`);
  } catch (e) { say(`AT ${id} failed ${e.message}`); }
}

const RADIOCO = { super45: "s421105570", tirkultura: "s216811754", relativa: "sd6131729c", refuge: "s3699c5e49", newtown: "s0d090ee43" };
for (const [id, sid] of Object.entries(RADIOCO)) {
  try {
    const j = await get(`https://public.radio.co/stations/${sid}/embed/schedule`);
    const L = j.data || [];
    say(`CO ${id} n=${L.length} keys=${L[0] ? Object.keys(L[0]).join(",") + " / playlist:" + Object.keys(L[0].playlist || {}).join(",") : ""}`);
    say(`CO ${id} samples=${JSON.stringify(L.slice(0, 4).map((e) => [cut(e.playlist && (e.playlist.title || e.playlist.name), 60), e.start]))}`);
    const liveish = L.filter((e) => /\blive\b/i.test(JSON.stringify(e)));
    say(`CO ${id} with 'live': ${liveish.length} ${JSON.stringify(liveish.slice(0, 3).map((e) => cut(JSON.stringify(e), 200)))}`);
  } catch (e) { say(`CO ${id} failed ${e.message}`); }
}

for (const ch of [1, 2]) {
  try {
    const j = await get(`https://www.nts.live/api/v2/radio/schedule/${ch}`);
    const B = (j.results || []).flatMap((d) => d.broadcasts || []);
    const b = B[5] || B[0];
    say(`NTS${ch} n=${B.length} keys=${b ? Object.keys(b).join(",") : ""}`);
    if (b) say(`NTS${ch} sample=${cut(JSON.stringify(b), 1200)}`);
    const flags = {}; B.forEach((x) => { const d = x.embeds && x.embeds.details; const k = d ? JSON.stringify([d.status, d.is_live, d.type, (d.mixcloud ? "mc" : "")]) : "nodetails"; flags[k] = (flags[k] || 0) + 1; });
    say(`NTS${ch} detail flags=${cut(JSON.stringify(flags), 400)}`);
  } catch (e) { say(`NTS${ch} failed ${e.message}`); }
}

// the stations' own schedule pages: every "live" with a little around it
const PAGES = {
  batuta: "https://radiobatuta.com.br/programacao", deepspace: "https://deepspaceradio.com/schedule", lake: "https://thelakeradio.com/schedule",
  lithium: "https://lithium.fm/schedule", mutant: "https://www.mutantradio.net/schedule", newtown: "https://newtownradio.com/schedule",
  nopal: "https://www.radionopal.com/schedule", refuge: "https://refugeworldwide.com/schedule", pinata: "https://www.pinataradio.com/programme",
  satellite: "https://www.satelliteradio.online/schedule", super45: "https://www.super45.fm/schedule", tirkultura: "https://tirkultura.lv/",
  relativa: "https://radiorelativa.eu/programacion", wwfm: "https://www.worldwidefm.net/schedule", noods: "https://www.noodsradio.com/schedule",
  kiosk: "https://www.kioskradio.com/schedule", parea: "https://parearadio.com/", rough: "https://roughradio.live/schedule", rbl: "https://rbl.media/palinsesto",
  bcr: "https://www.bangkokcommunityradio.com/schedule", hanoi: "https://www.hanoicommunityradio.com/schedule", sonic: "https://sonicradio.live/schedule",
  rotation: "https://rotationradio.fm/schedule", verslibre: "https://verslib.re/", cashmere: "https://cashmereradio.com/schedule", ehfm: "https://www.ehfm.live/schedule",
  raheem: "https://www.radioraheem.it/schedule", stegi: "https://stegi.radio/schedule", retreat: "https://www.retreatradio.net/schedule", pass: "https://panafricanspacestation.org.za/",
  rmr: "https://rmrlive.com/scheduling/", alhara: "https://radioalhara.net/", nts: "https://www.nts.live/schedule", rinse: "https://www.rinse.fm/schedule", ida: "https://idaidaida.net/schedule",
};
for (const [id, url] of Object.entries(PAGES)) {
  try {
    const h = await get(url, true), t = h.replace(/\\u003c/g, "<").replace(/\\"/g, '"');
    const hits = [...t.matchAll(/.{0,70}\blive\b.{0,70}/gi)].map((m) => cut(m[0], 140));
    const uniq = [...new Set(hits)];
    say(`PAGE ${id} ${url} bytes=${h.length} live=${hits.length}`);
    uniq.slice(0, 8).forEach((x) => say(`   ${id}: ${x}`));
  } catch (e) { say(`PAGE ${id} ${url} failed ${e.message}`); }
}
