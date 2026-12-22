"""Download the raw map data for one course into data/raw/<id>/ (git-ignored).

    python tools/fetch_data.py prologue [--privacy-code CODE]

Sources: Ride with GPS (route), OpenStreetMap via Overpass (roads, buildings, trees),
USGS NAIP (public-domain aerial, red/green/blue/near-infrared) and USGS 3DEP (elevation).
Files that already exist are kept, so it is safe to run again after a timeout.
"""
import argparse, io, json, pathlib, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
NAIP = "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage"
DEM = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage"
TILE_W = 1024  # heights are derived: the service widens the area unless pixels are square in degrees


def get(url, data=None, timeout=45):
    req = urllib.request.Request(url, data=data, headers={"User-Agent": "course-builder/0.1"})
    return urllib.request.urlopen(req, timeout=timeout).read()


def naip(b, w, h, depth=0):
    """Fetch one aerial tile; when the service times out, split it into quarters."""
    q = urllib.parse.urlencode(dict(bbox=",".join(f"{v:.7f}" for v in b), bboxSR=4326, imageSR=4326,
                                    size=f"{w},{h}", format="tiff", bandIds="0,1,2,3", f="image"))
    try:
        d = get(f"{NAIP}?{q}", timeout=75)  # about 20 s each, whatever the size
        if d[:2] == b"II":
            return np.array(Image.open(io.BytesIO(d)))
    except Exception:
        pass
    if depth == 2:
        raise RuntimeError(f"aerial tile {b} is unavailable, try again later")
    x0, y0, x1, y1 = b
    xm, ym, hw, hh = (x0 + x1) / 2, (y0 + y1) / 2, w // 2, h // 2
    parts = [(x0, ym, xm, y1), (xm, ym, x1, y1), (x0, y0, xm, ym), (xm, y0, x1, ym)]
    with ThreadPoolExecutor(2) as ex:
        a, b_, c, d = ex.map(lambda p: naip(p, hw, hh, depth + 1), parts)
    return np.vstack([np.hstack([a, b_]), np.hstack([c, d])])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("course")
    ap.add_argument("--privacy-code", default="")
    a = ap.parse_args()
    cfg = json.loads((ROOT / f"tools/courses/{a.course}.json").read_text(encoding="utf8"))
    out = ROOT / "data/raw" / cfg["id"]
    out.mkdir(parents=True, exist_ok=True)
    x0, y0, x1, y1 = cfg["bbox"]
    jobs = []

    def job(name, fn):
        if not (out / name).exists():
            jobs.append((name, fn))

    job("route.json", lambda: get(f"https://ridewithgps.com/routes/{cfg['rwgpsId']}.json"
                                  + (f"?privacy_code={a.privacy_code}" if a.privacy_code else "")))
    query = (f"[out:json][timeout:120][bbox:{y0},{x0},{y1},{x1}];(way[building];relation[building];way[highway];"
             "way[natural];relation[natural];way[leisure];relation[leisure];way[landuse];way[man_made];"
             "way[amenity=parking];node[natural=tree];);out body geom;")
    job("osm.json", lambda: get("https://overpass-api.de/api/interpreter",
                                urllib.parse.urlencode({"data": query}).encode(), 150))
    dem = urllib.parse.urlencode(dict(bbox=f"{x0},{y0},{x1},{y1}", bboxSR=4326, imageSR=4326, size=f"1024,{round(1024 * (y1 - y0) / (x1 - x0))}",
                                      format="tiff", pixelType="F32", interpolation="RSP_BilinearInterpolation", f="image"))
    job("dem.tif", lambda: get(f"{DEM}?{dem}", timeout=60))
    nx, ny = cfg["aerialGrid"]
    dx, dy = (x1 - x0) / nx, (y1 - y0) / ny
    for j in range(ny):
        for i in range(nx):
            b = (x0 + i * dx, y0 + j * dy, x0 + (i + 1) * dx, y0 + (j + 1) * dy)

            def tile(b=b):
                buf = io.BytesIO()
                Image.fromarray(naip(b, TILE_W, round(TILE_W * dy / dx))).save(buf, "TIFF")
                return buf.getvalue()
            job(f"naip_{i}_{j}.tif", tile)

    def run(j):
        name, fn = j
        try:
            (out / name).write_bytes(fn())
            return f"ok      {name}"
        except Exception as e:
            return f"FAILED  {name}: {e}"
    with ThreadPoolExecutor(3) as ex:
        for line in ex.map(run, jobs):
            print(line, flush=True)
    print("raw data complete" if not jobs else "done")


main()
