"""Расставить парковки по всем плазам карты, где есть проезды parking_aisle: _parkall.py карта"""
import json, subprocess, sys
m = sys.argv[1]
d = json.load(open(f"citymaps/{m}.citymap.json", encoding="utf-8"))
ids = [t["id"] for t in d["terrain"] if t.get("kind") == "plaza"]
n = 0
for t in ids:
    r = subprocess.run([sys.executable, "tools/parking.py", "fill", m, "--in", t, "--cars", "0.7", "--no-build"], capture_output=True, text=True, encoding="utf-8")
    if "нет дорог" not in r.stdout + r.stderr and r.returncode == 0:
        n += 1
print("парковок:", n, "из", len(ids))
