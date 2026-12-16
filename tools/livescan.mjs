// Sintonìa: diagnostics run by hand (the "Station schedules" workflow, "Print what was read"); prints only, changes nothing.
// Now: how fast some streams answer, where they redirect, and which other addresses their own sites use.
const UA = { "user-agent": "Mozilla/5.0 (compatible; Sintonia check; +https://sintonia.now)" };
const say = (...a) => console.log(...a);
async function timeStream(name, url) {
  const t0 = Date.now(), ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 25000);
  try {
    let u = url, hops = [];
    for (let i = 0; i < 5; i++) {
      const r = await fetch(u, { redirect: "manual", signal: ctl.signal, headers: UA });
      if (r.status >= 300 && r.status < 400 && r.headers.get("location")) { hops.push(r.status + " " + (Date.now() - t0) + "ms → " + r.headers.get("location")); u = new URL(r.headers.get("location"), u).href; try { r.body && r.body.cancel(); } catch (e) {} continue; }
      const th = Date.now() - t0, ct = r.headers.get("content-type"), icy = r.headers.get("icy-br") || "";
      const rd = r.body.getReader(); let got = 0, tFirst = null;
      while (got < 64000) { const { value, done } = await rd.read(); if (done) break; if (tFirst === null) tFirst = Date.now() - t0; got += value.length; }
      const t64 = Date.now() - t0; try { rd.cancel(); } catch (e) {}
      say(`STREAM ${name} ${r.status} headers=${th}ms first=${tFirst}ms 64kB=${t64}ms type=${ct} br=${icy} hops=${JSON.stringify(hops)}`);
      return;
    }
  } catch (e) { say(`STREAM ${name} failed after ${Date.now() - t0}ms: ${e.message}`); }
  finally { clearTimeout(timer); }
}
for (let k = 0; k < 2; k++) {
  await timeStream("nts1", "https://stream-relay-geo.ntslive.net/stream");
  await timeStream("nts2", "https://stream-relay-geo.ntslive.net/stream2");
  await timeStream("nts1-client", "https://stream-relay-geo.ntslive.net/stream?client=NTSWebApp");
  await timeStream("ehfm_a", "https://ehfm.out.airtime.pro/ehfm_a");
  await timeStream("ehfm_b", "https://ehfm.out.airtime.pro/ehfm_b");
  await timeStream("raheem_a", "https://radioraheem.out.airtime.pro/radioraheem_a");
  await timeStream("raheem_b", "https://radioraheem.out.airtime.pro/radioraheem_b");
  await timeStream("ida", "https://broadcast.idaidaida.net:8000/stream");
  await timeStream("ida-443", "https://broadcast.idaidaida.net/stream");
  await timeStream("retreat", "https://retreatradio.out.airtime.pro/retreatradio_a");
}
for (const [name, url] of [["ida", "https://idaidaida.net/"], ["ehfm", "https://www.ehfm.live/"], ["raheem", "https://www.radioraheem.it/"], ["nts", "https://www.nts.live/"]]) {
  try {
    const h = await (await fetch(url, { headers: UA })).text();
    const s = [...new Set([...h.replace(/\\\//g, "/").matchAll(/https?:\/\/[a-z0-9.-]+(?::\d+)?\/[^"' <>)]*(stream|listen|\.mp3|\.aac|\.m3u8|out\.airtime|icecast|relay)[^"' <>)]*/gi)].map((m) => m[0].slice(0, 120)))].slice(0, 10);
    say(`SITE ${name}: ${JSON.stringify(s)}`);
  } catch (e) { say(`SITE ${name} failed ${e.message}`); }
}
