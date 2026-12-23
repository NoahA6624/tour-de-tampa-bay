"""Cut logo pictures out of their backgrounds for the jerseys and boards.

    python -I tools/prep_logos.py <folder of downloaded pictures> public/logos

Each picture's file name is the kit id or sponsor name it belongs to. The plain area around the logo becomes
transparent, white inside it stays, and a thin white outline keeps dark logos readable on dark jerseys.
"""
import json, pathlib, sys
import numpy as np
from PIL import Image
from scipy import ndimage

SIZE = 512
# trim: pixels cut off each side. holes: also clear background color shut inside the logo.
# tol: how far a color may be from the background. top: False when the logo itself runs off the top.
SPECIAL = {
    "canterbury": {"holes": True, "tol": 90},
    "northside": {"trim": 5},
    "northeast": {"top": False},
    "spcatholic": {"tol": 60},
}


def cut(im: Image.Image, trim=0, holes=False, tol=40, top=True) -> Image.Image:
    im = im.convert("RGBA")
    if trim:
        im = im.crop((trim, trim, im.width - trim, im.height - trim))
    a = np.asarray(im).astype(np.int16)
    corner = np.median(np.concatenate([a[-6:, :6, :3].reshape(-1, 3), a[-6:, -6:, :3].reshape(-1, 3)]), axis=0)
    plain = (np.abs(a[..., :3] - corner).max(axis=2) < tol) | (a[..., 3] < 20)
    if not holes:
        label, _ = ndimage.label(plain)
        edge = [label[-1], label[label.shape[0] // 3:, 0], label[label.shape[0] // 3:, -1]]
        if top:
            edge += [label[0], label[:, 0], label[:, -1]]
        plain = np.isin(label, np.setdiff1d(np.unique(np.concatenate(edge)), [0]))
    solid = ndimage.binary_opening(~plain, iterations=1)
    label, n = ndimage.label(solid)
    if n:                                                         # specks left by picture compression
        area = ndimage.sum(solid, label, range(1, n + 1))
        solid = np.isin(label, 1 + np.flatnonzero(area > solid.size * 0.0002))
    ys, xs = np.nonzero(solid)
    box = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
    pad = round(SIZE * 0.022)
    k = (SIZE - 2 * pad) / max(box[2] - box[0], box[3] - box[1])
    size = (round((box[2] - box[0]) * k), round((box[3] - box[1]) * k))
    art = Image.fromarray(a[..., :3].astype(np.uint8)).crop(box).resize(size, Image.LANCZOS)
    mask = Image.fromarray((solid * 255).astype(np.uint8)).crop(box).resize(size, Image.LANCZOS)
    m = np.pad(np.asarray(mask) / 255.0, pad)
    rim = np.clip(pad - ndimage.distance_transform_edt(m < 0.5), 0, 1)
    rgb = np.pad(np.asarray(art).astype(float), ((pad, pad), (pad, pad), (0, 0)))
    out = np.dstack([rgb * m[..., None] + 255 * (1 - m[..., None]), 255 * np.maximum(m, rim)])
    return Image.fromarray(out.round().astype(np.uint8))


def main(src: str, dst: str):
    out = pathlib.Path(dst)
    out.mkdir(parents=True, exist_ok=True)
    listed = out / "index.json"
    index = json.loads(listed.read_text("utf8")) if listed.exists() else {}
    for f in sorted(pathlib.Path(src).iterdir()):
        if f.suffix.lower() not in (".gif", ".png", ".jpg", ".jpeg", ".webp"):
            continue
        cut(Image.open(f), **SPECIAL.get(f.stem, {})).save(out / f"{f.stem}.png", optimize=True)
        index[f.stem] = f"{f.stem}.png"
    listed.write_text(json.dumps(index, indent=1), "utf8")
    print(len(index), "logos ready")


if __name__ == "__main__":
    main(*sys.argv[1:3])
