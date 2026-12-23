"""Download the raw map data for one course into data/raw/<id>/ (git-ignored).

    python tools/fetch_data.py prologue

A private Ride with GPS route needs its privacy code: put RWGPS_PRIVACY_CODE=... in .env (never committed).

Sources: Ride with GPS (route), OpenStreetMap via Overpass (roads, buildings, trees),
USGS NAIP (public-domain aerial, red/green/blue/near-infrared) and USGS 3DEP (elevation).
Files that already exist are kept, so it is safe to run again after a timeout.
"""
import argparse, io, json, os, pathlib, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
NAIP = "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage"
DEM = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage"
CACHE = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile"
TILE_W = 1024  # heights are derived: the service widens the area unless pixels are square in degrees


def setting(name):
    """A private value from the environment or from .env in the project folder."""
    env = ROOT / ".env"
    lines = env.read_text(encoding="utf8").splitlines() if env.exists() else []
    saved = dict(line.split("=", 1) for line in lines if "=" in line and not line.lstrip().startswith("#"))
    return os.environ.get(name) or saved.get(name, "").strip()


def get(url, data=None, timeout=45):
    req = urllib.request.Request(url, data=data, headers={"User-Agent": "course-builder/0.1"})
    return urllib.request.urlopen(req, timeout=timeout).read()


def naip(b, w, h, depth=0):
    """Fetch one aerial tile; when the service times out, split it into quarters."""
    q = urllib.parse.urlencode(dict(bbox=",".join(f"{v:.7f}" for v in b), bboxSR=4326, imageSR=4326,
                                    size=f"{w},{h}", format="tiff", bandIds="0,1,2,3", f="image"))
    try:
        d = get(f"{NAIP}?{q}", timeout=75 if depth == 0 else 45)  # about 20 s each, whatever the size
        if d[:2] == b"II":
            return np.array(Image.open(io.BytesIO(d)))
    except Exception:
        pass
    if depth == 2:
        # This patch keeps timing out: take its color from the pre-rendered tiles and estimate the near-infrared band.
        rgb = np.array(Image.open(io.BytesIO(cached_aerial(b, w)))).astype(np.float32)
        rgb = np.vstack([rgb, rgb[-1:].repeat(max(0, h - len(rgb)), 0)])[:h]
        r, g, bl = rgb[..., 0], rgb[..., 1], rgb[..., 2]
        ndvi = np.clip(.12 + ((2 * g - r - bl) / (r + g + bl + 3) - .045) * 3, -.5, .6)
        return np.dstack([rgb, np.clip(r * (1 + ndvi) / (1 - ndvi), 0, 255)]).astype(np.uint8)
    x0, y0, x1, y1 = b
    xm, ym, hw, hh = (x0 + x1) / 2, (y0 + y1) / 2, w // 2, h // 2
    parts = [(x0, ym, xm, y1), (xm, ym, x1, y1), (x0, y0, xm, ym), (xm, y0, x1, ym)]
    with ThreadPoolExecutor(2) as ex:
        a, b_, c, d = ex.map(lambda p: naip(p, hw, hh, depth + 1), parts)
    return np.vstack([np.hstack([a, b_]), np.hstack([c, d])])


def cached_aerial(bbox, width=2560, zoom=16):
    """Aerial photo from the pre-rendered USGS tiles: colour only, about 2 m per pixel, but quick and dependable."""
    x0, y0, x1, y1 = bbox
    n = 2 ** zoom
    merc = lambda lat: (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * n
    tx0, tx1 = (x0 + 180) / 360 * n, (x1 + 180) / 360 * n
    ty0, ty1 = merc(y1), merc(y0)
    xs, ys = range(int(tx0), int(tx1) + 1), range(int(ty0), int(ty1) + 1)

    def one(p):
        for attempt in range(3):
            try:
                return np.array(Image.open(io.BytesIO(get(f"{CACHE}/{zoom}/{p[1]}/{p[0]}", timeout=20))).convert("RGB"))
            except Exception:
                if attempt == 2:
                    raise
    with ThreadPoolExecutor(6) as ex:
        tiles = list(ex.map(one, [(x, y) for y in ys for x in xs]))
    k = len(xs)
    big = np.vstack([np.hstack(tiles[i:i + k]) for i in range(0, len(tiles), k)])
    height = round(width * (y1 - y0) / (x1 - x0))
    # Rows of a web map are not evenly spaced in latitude: look each output row up.
    row = (merc(y1 - (np.arange(height) + .5) / height * (y1 - y0)) - ys[0]) * 256 - .5
    col = ((tx0 + (np.arange(width) + .5) / width * (tx1 - tx0)) - xs[0]) * 256 - .5
    r0, c0 = np.clip(row.astype(int), 0, big.shape[0] - 2), np.clip(col.astype(int), 0, big.shape[1] - 2)
    fr, fc = (row - r0)[:, None, None], (col - c0)[None, :, None]
    g = lambda a, b: big[r0 + a][:, c0 + b].astype(np.float32)
    out = (g(0, 0) * (1 - fr) + g(1, 0) * fr) * (1 - fc) + (g(0, 1) * (1 - fr) + g(1, 1) * fr) * fc
    buf = io.BytesIO()
    Image.fromarray(out.clip(0, 255).astype(np.uint8)).save(buf, "PNG")
    return buf.getvalue()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("course")
    a = ap.parse_args()
    cfg = json.loads((ROOT / f"tools/courses/{a.course}.json").read_text(encoding="utf8"))
    out = ROOT / "data/raw" / cfg["id"]
    out.mkdir(parents=True, exist_ok=True)
    x0, y0, x1, y1 = cfg["bbox"]
    jobs = []

    def job(name, fn):
        if not (out / name).exists():
            jobs.append((name, fn))

    code = setting("RWGPS_PRIVACY_CODE")
    if "fromRide" not in cfg:                              # those come from a recorded ride: see route_from_ride.py
        job("route.json", lambda: get(f"https://ridewithgps.com/routes/{cfg['rwgpsId']}.json"
                                      + (f"?privacy_code={code}" if code else "")))
    query = (f"[out:json][timeout:120][bbox:{y0},{x0},{y1},{x1}];(way[building];relation[building];way[highway];"
             "way[natural];relation[natural];way[leisure];relation[leisure];way[landuse];way[man_made];"
             "way[amenity=parking];node[natural=tree];);out body geom;")
    job("osm.json", lambda: get("https://overpass-api.de/api/interpreter",
                                urllib.parse.urlencode({"data": query}).encode(), 150))
    # Shops, restaurants, parks and sights: their names go on signs along the course.
    places = (f'[out:json][timeout:120][bbox:{y0},{x0},{y1},{x1}];(nwr[name][shop];nwr[name][amenity];nwr[name][tourism];'
              'nwr[name][leisure];nwr[name][office];nwr[name][healthcare];nwr[name][historic];nwr[name][craft];);out tags center;')
    job("places.json", lambda: get("https://overpass-api.de/api/interpreter", urllib.parse.urlencode({"data": places}).encode(), 150))
    dem = urllib.parse.urlencode(dict(bbox=f"{x0},{y0},{x1},{y1}", bboxSR=4326, imageSR=4326, size=f"1024,{round(1024 * (y1 - y0) / (x1 - x0))}",
                                      format="tiff", pixelType="F32", interpolation="RSP_BilinearInterpolation", f="image"))
    job("dem.tif", lambda: get(f"{DEM}?{dem}", timeout=60))
    if cfg.get("aerialSource") == "cache":
        job("aerial.png", lambda: cached_aerial(cfg["bbox"]))
    nx, ny = cfg.get("aerialGrid", (0, 0)) if cfg.get("aerialSource") != "cache" else (1, 0)
    dx, dy = (x1 - x0) / nx, (y1 - y0) / max(ny, 1)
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


if __name__ == "__main__":
    main()
