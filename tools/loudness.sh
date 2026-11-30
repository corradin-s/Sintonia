#!/usr/bin/env bash
# Sintonìa: how loud each station is (integrated loudness of 20 seconds, in LUFS) and whether its stream lets a web
# page read the audio (CORS), which the app would need to raise the quiet ones. Run by the "Loudness check" action.
set -u
python3 - <<'PY' > /tmp/stations.tsv
import re
seen = {}
for f in ("index.html", "prova/index.html"):
    for li in re.findall(r'<li class="tile"[^>]*>', open(f, encoding="utf-8").read()):
        d = dict(re.findall(r'data-([a-z]+)="([^"]*)"', li))
        if d.get("src"): seen.setdefault(d["id"], d["src"])
for k, v in seen.items(): print(f"{k}\t{v}")
PY
one() {
  id="$1"; src="$2"
  cors=$(curl -s -m 6 -o /dev/null -D - -H "Origin: https://sintonia.now" -r 0-2000 "$src" | tr -d '\r' | grep -i '^access-control-allow-origin:' | head -1 | cut -d' ' -f2-)
  lufs=$(timeout 45 ffmpeg -nostdin -hide_banner -t 20 -i "$src" -af ebur128=framelog=quiet -f null - 2>&1 | grep -A2 "Integrated loudness" | grep " I:" | awk '{print $2}')
  printf "%s\t%s\t%s\n" "$id" "${lufs:-fail}" "${cors:-none}"
}
export -f one
cut -f1,2 /tmp/stations.tsv | xargs -P 8 -L 1 bash -c 'one "$0" "$1"' | sort -t$'\t' -k2 -g | while IFS=$'\t' read -r id l c; do echo "LOUD $id | $l LUFS | cors: $c"; done
