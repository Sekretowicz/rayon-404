"""Скачать фрагмент OpenStreetMap плитками из Overpass: карта (.osm с <bounds>) и POI (.json).

    python tools/samara_fetch.py minlat minlon maxlat maxlon выход.osm poi.json [--tiles 3x2]

Плитки нужны, чтобы Overpass не падал на больших запросах; элементы на стыках склеиваются по id.
В карту идут дороги, здания, вода, леса, парки, площадки, землепользование, русла рек и парковки (amenity=parking),
в POI — магазины, услуги и заведения (узлы и центры контуров). Данные (c) участники OpenStreetMap, ODbL.
Только стандартная библиотека Python.
"""
import json
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

HERE = Path(__file__).parent


def ovp(query, out):
    q = Path(out + ".q")
    q.write_text(query, encoding="utf-8")
    r = subprocess.run([sys.executable, str(HERE / "_ovp.py"), str(q), out], capture_output=True, text=True)
    q.unlink(missing_ok=True)
    if r.returncode:
        sys.exit("Overpass недоступен:\n" + r.stderr[-600:])


def map_query(b):
    bb = f"({b[0]},{b[1]},{b[2]},{b[3]})"
    return f"""[out:xml][timeout:300];
(
 way["highway"]{bb};
 way["building"]{bb};
 way["natural"~"water|wood|scrub|beach"]{bb};
 way["leisure"~"park|garden|pitch|playground|stadium"]{bb};
 way["landuse"]{bb};
 way["waterway"~"river|stream|canal"]{bb};
 way["amenity"="parking"]{bb};
 relation["building"]{bb};
 relation["natural"="water"]{bb};
 relation["landuse"]{bb};
 relation["leisure"]{bb};
);
(._;>;);
out body;"""


def poi_query(b):
    bb = f"({b[0]},{b[1]},{b[2]},{b[3]})"
    return f"""[out:json][timeout:300];
(
 node["shop"]{bb}; way["shop"]{bb};
 node["amenity"~"fuel|car_wash|pharmacy|restaurant|cafe|fast_food|bank|hospital|clinic|police|fire_station|bar|pub|cinema|theatre|school|kindergarten|university|marketplace"]{bb};
 way["amenity"~"fuel|car_wash|pharmacy|restaurant|cafe|hospital|clinic|police|fire_station|cinema|theatre|marketplace"]{bb};
 node["craft"]{bb}; node["tourism"~"hotel|museum"]{bb};
);
out center;"""


def main(a):
    if len(a) < 6:
        sys.exit(__doc__)
    S, W, N, E = map(float, a[:4])
    out, poi = a[4], a[5]
    nx, ny = 3, 2
    if "--tiles" in a:
        nx, ny = map(int, a[a.index("--tiles") + 1].split("x"))
    seen, root = set(), ET.Element("osm", version="0.6")
    ET.SubElement(root, "bounds", minlat=str(S), minlon=str(W), maxlat=str(N), maxlon=str(E))
    pois, pseen = [], set()
    tmp = out + ".tile"
    for j in range(ny):
        for i in range(nx):
            b = (S + (N - S) * j / ny, W + (E - W) * i / nx, S + (N - S) * (j + 1) / ny, W + (E - W) * (i + 1) / nx)
            print(f"плитка {i + 1},{j + 1} из {nx},{ny}…", flush=True)
            ovp(map_query(b), tmp)
            for el in ET.parse(tmp).getroot():
                if el.tag in ("node", "way", "relation") and (el.tag, el.get("id")) not in seen:
                    seen.add((el.tag, el.get("id")))
                    root.append(el)
            ovp(poi_query(b), tmp)
            for e in json.loads(Path(tmp).read_text(encoding="utf-8"))["elements"]:
                if (e["type"], e["id"]) not in pseen:
                    pseen.add((e["type"], e["id"]))
                    pois.append(e)
    Path(tmp).unlink(missing_ok=True)
    ET.ElementTree(root).write(out, encoding="utf-8", xml_declaration=True)
    Path(poi).write_text(json.dumps({"elements": pois}, ensure_ascii=False), encoding="utf-8")
    print(f"{out}: {len(seen)} элементов, {poi}: {len(pois)} POI")


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    main(sys.argv[1:])
