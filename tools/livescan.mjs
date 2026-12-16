// Sintonìa: a look at how some stations mark their live shows (research only, prints and changes nothing).
// Run by the "Station schedules" workflow when started by hand with "Print what was read".
const UA = { "user-agent": "Mozilla/5.0 (compatible; Sintonia schedule; +https://sintonia.now)" };
async function get(url, asText) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: UA });
    if (!r.ok) throw new Error(r.status);
    return asText ? await r.text() : await r.json();
  } finally { clearTimeout(timer); }
}
const cut = (v, n = 200) => String(v == null ? "" : v).replace(/\s+/g, " ").slice(0, n);
const say = (...a) => console.log(...a);
const probe = async (name, fn) => { try { await fn(); } catch (e) { say(`${name} failed ${e.message}`); } };

await probe("RELATIVA", async () => {
  const j = await get("https://public.radio.co/stations/sd6131729c/embed/schedule");
  for (const e of (j.data || []).slice(0, 40)) say(`RELATIVA ${e.start} ${e.end} | ${cut(e.playlist && e.playlist.name, 50)} | artist=${cut(e.playlist && e.playlist.artist, 40)} | title=${cut(e.playlist && e.playlist.title, 50)}`);
});
await probe("VERSLIBRE", async () => {
  const h = await get("https://verslib.re/schedule", true);
  const t = h.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, "\n").replace(/&amp;/g, "&").split("\n").map((s) => s.trim()).filter(Boolean);
  const i = t.findIndex((s) => /^(MON|TUE|WED|THU|FRI|SAT|SUN)\b/.test(s));
  say(`VERSLIBRE lines from ${i}: ${JSON.stringify(t.slice(i, i + 80))}`);
  const m = /"schedule[A-Za-z]*":\[\{[\s\S]{0,1500}/.exec(h.replace(/\\"/g, '"'));
  if (m) say(`VERSLIBRE json: ${cut(m[0], 1500)}`);
  const n = [...h.replace(/\\"/g, '"').matchAll(/"startDateUtc":"[^"]+"[^{}]{0,400}/g)].slice(0, 5).map((x) => cut(x[0], 400));
  say(`VERSLIBRE radiocult-like: ${JSON.stringify(n)}`);
});
await probe("LITHIUM", async () => {
  const h = await get("https://lithium.fm/", true);
  const t = h.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, "\n").replace(/&amp;/g, "&").split("\n").map((s) => s.trim()).filter(Boolean);
  const i = t.findIndex((s) => /^Schedule$/i.test(s));
  say(`LITHIUM lines from ${i}: ${JSON.stringify(t.slice(Math.max(0, i - 3), i + 70))}`);
  const tbl = /<table[\s\S]*?<\/table>/i.exec(h);
  if (tbl) say(`LITHIUM table html: ${cut(tbl[0], 2500)}`);
});
await probe("DEEPSPACE", async () => {
  const c = await get("https://deepspaceradio.com/wp-json/tribe/events/v1/categories?per_page=50");
  say(`DEEPSPACE categories: ${JSON.stringify((c.categories || []).map((x) => [x.slug, x.name, x.count]))}`);
  const from = new Date().toISOString().slice(0, 10);
  const e = await get(`https://deepspaceradio.com/wp-json/tribe/events/v1/events?start_date=${from}&per_page=40`);
  for (const x of (e.events || []).slice(0, 30)) say(`DEEPSPACE ${x.utc_start_date} ${x.utc_end_date} | ${cut(x.title, 60)} | ${JSON.stringify((x.categories || []).map((c) => c.slug))} | tz=${x.timezone}`);
});
await probe("NEWTOWN", async () => {
  const h = await get("https://newtownradio.com/", true);
  const items = [...h.replace(/\\\//g, "/").matchAll(/\{"title":"([^"]*)","start":"([^"]+)","end":"([^"]+)","url":"([^"]*)","genres":\[([^\]]*)\]\}/g)].slice(0, 25);
  say(`NEWTOWN items=${items.length}`);
  for (const m of items) say(`NEWTOWN ${m[2]} ${m[3]} | ${m[1]} | ${cut(m[5], 80)}`);
  const ctx = /.{0,300}\{"title":"[^"]*","start":"/.exec(h.replace(/\\\//g, "/"));
  if (ctx) say(`NEWTOWN context: ${cut(ctx[0], 300)}`);
});
await probe("ROTATION", async () => {
  const h = await get("https://rotationradio.fm/schedule", true);
  const t = h.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, "\n").split("\n").map((s) => s.trim()).filter(Boolean);
  say(`ROTATION ${JSON.stringify(t.slice(0, 40))}`);
});
await probe("CASHMERE", async () => {
  const j = await get("https://cashmereradio.airtime.pro/api/week-info?timezone=UTC");
  const L = Object.keys(j).filter((k) => Array.isArray(j[k])).flatMap((k) => j[k]);
  say(`CASHMERE ${JSON.stringify(L.slice(0, 40).map((x) => [x.starts, cut(x.name, 50)]))}`);
});
await probe("KIOSK", async () => {
  const j = await get("https://kioskradiobxl.airtime.pro/api/week-info?timezone=UTC");
  const L = Object.keys(j).filter((k) => Array.isArray(j[k])).flatMap((k) => j[k]);
  say(`KIOSK ${JSON.stringify(L.slice(0, 40).map((x) => [x.starts, cut(x.name, 50)]))}`);
});
await probe("NTSLIVE", async () => {
  const j = await get("https://www.nts.live/api/v2/live");
  for (const ch of j.results || []) say(`NTSLIVE ch${ch.channel_name} now=${cut(JSON.stringify(ch.now), 700)}`);
});
