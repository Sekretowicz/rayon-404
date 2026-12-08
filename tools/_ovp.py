"""Запрос к Overpass с повторами по зеркалам: _ovp.py запрос.txt выход [json|xml]"""
import os, sys, time, urllib.parse, urllib.request
q = open(sys.argv[1], encoding="utf-8").read()
for i in range(6):
    for u in ("https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"):
        try:
            req = urllib.request.Request(u, data=urllib.parse.urlencode({"data": q}).encode(), headers={"User-Agent": "rayon404-map-experiment/1.0"})
            data = urllib.request.urlopen(req, timeout=600).read()
            if b'runtime error' in data[:3000] or b'<html' in data[:300]:
                raise RuntimeError('ответ-ошибка')
            open(sys.argv[2], "wb").write(data); print(len(data), u); sys.exit(0)
        except Exception as e:
            print("fail", u, e, file=sys.stderr); time.sleep(4)
sys.exit(1)
