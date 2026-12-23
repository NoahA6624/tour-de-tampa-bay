# Detailing a stretch of road

The map gives footprints, streets and trees seen from the air. What you only see from the street goes into a section file, `tools/sections/<course>/<name>.json`, one per stretch of about a mile. `python tools/dress_course.py <course>` applies every section file and prints a line starting with `!` for anything it could not place.

## How to survey

1. `python tools/survey.py <course> <from km> <to km>` lists what is there now, with centres to copy.
2. Look along the road with `tools/street.html` on the dev server: `/tools/street.html?c=<course>&from=17.3&step=0.1&look=0` shows twelve views ahead. `look=-90,90` looks at both sides. It is for looking only: never save its pictures.
3. Write the file, run `dress_course.py`, open the game at `/?auto=230&quality=high&course=<course>&mode=free` and compare.

Where two courses use the same streets, describe them once: `"borrow": ["north-loop"]` in a course's file carries the other course's sections over to the shared stretches.

Do not record house numbers, names on mailboxes, people, cars or number plates. Homes that are blurred in Street View stay generic.

## Coordinates

`x` is metres east and `z` metres **south** of the course origin. `face` is a compass bearing in degrees: the way the thing looks (0 north, 90 east). Colours are hex; without `#` for buildings and lines, with `#` for signs. Everything must stand at least 4 m from the edge of the course; trees may be 2.5 m away, or on a planted median between the two directions of the course, where they snap to its middle, street-name and traffic signs 1.5 m.

## Keys

`about` (one line) and `km` ([from, to]) describe the section. All others are optional lists.

| Key | Each item |
|---|---|
| `homes` | `at` [x,z] of the footprint's centre; `wall`, `roof`; `garage` door widths in metres (`[4.9]` double, `[2.6]` single, `[4.9,2.6]`, `[]` none); `side` of the garage seen from the street, `"l"` or `"r"`; `garageColor`, `trim`, `door`; `porch` `"arch"` or `"flat"`; `floors` 1 or 2; true/false: `gable`, `archWindow`, `mailbox`, `pavers`; `driveColor`; `roofShape` `"gable"` (default is a hip); `face` if it does not look at the nearest street; `yard`, for example `["oak","queen3","hedge","flowers"]` |
| `rows` | a terrace: `row` [[x,z],[x,z]] through the middle of its first and last unit; `wall`, `roof`, `garageColor`, `trim`, `door`, `plants` |
| `flats` | `at`, `wall`, `base` (ground-floor colour), `rail` (balconies), `floors`, `roof`, `roofShape` `"hip"`, `"gable"`, `"flat"` |
| `build` | a building the map does not have: `at`, `size` [length, width], `axis` (compass direction of the long side), `wall`, `roof`, `floors`, `roofShape` (default `"flat"`), `style` `"mid"` or `"shop"`. Read its outline off the aerial photo (`data/raw/<course>/aerial.png`). `flats` can then dress it |
| `paint` | `[km, side, {"c": wall, "k": roof, "r": "g"/"h"/"f"}]`: recolours the building beside the course there (also `s` style `"shop"`, `"mid"`, `"house"` `"blank"` (no windows) or `"drop"` (leave the building out), `h` height, `a` awning colour); `side` is -1 for left, 1 for right |
| `places` | `[name, kind, km, metres to the right (negative: left)]`: a shop seen on the street but missing from the map |
| `surfaces` | `[from km, to km, "brick"/"trail"]`: brick streets and worn pale roads on the course itself, six of each at most |
| `lights` | `[from km, to km, kind]`: street lights on that stretch, `"globe"`, `"mast"`, `"wood"` (power poles) or `"wild"` (none) |
| `plants` | `[from km, to km, {"kind number": weight}, …]`: which trees the ones found from the air are, as in the course files |
| `fences` | `[from km, to km, side, kind]`: a fence along the road, `"wire"`, `"board"` or `"white"`; side 1 is right, -1 left, 0 both |
| `hedges` | `[from km, to km, side, {"kind number": weight}, nearest, farthest, gap]`: brush and hedgerow, in metres from the road edge |
| `rename` | `[old, new, km?]`: a business the map still calls by an old name; `""` as the new name removes it, `km` limits it to the one near there |
| `signs` | `text`, `under` (second line), `at`, `face`, `w`, `h`, `board`, `letters`, `masonry`, `cap`; `kind`: `"entrance"` (a masonry wall), `"street"` (blade on a post), `"traffic"`, `"wall"`, `"pole"`, `"low"`; `up` metres |
| `lines` | `kind` `"iron"`, `"vinyl"`, `"board"` (dark planks), `"white"` (painted planks), `"wire"`, `"wall"` (precast), `"hedge"`, `"screen"` (tall planting), `"guard"` (steel road rail); a fence here replaces the course file's own fence beside it; `p` [x,z,x,z,…]; `h` height, `color` |
| `grounds` | `kind` `"plain"` with `color`, or `"tennis"`, `"basketball"`, `"pool"`…, `"pond"` for still fresh water, or `"lot"` with `color` for paving that follows the ground; `p` outline; `up` |
| `props` | `kind`, `at`, `face`, `size`, `color`. Kinds: parasol, lounger, shade, flag, bench, pavilion, planter, flowers, signal, shelter, rock, column, gate, fountain, tank, kayaks (a rack) |
| `trees` | `[kind, x, z, radius?]`. Kinds: oak, mossy (oak with Spanish moss), leafy, pine, queen, sabal, washingtonia, royal, date, coco, crape, mangrove, palmetto, thicket, norfolk, dead |
| `cut` | `[x, z, r]`: removes trees found from the air in that circle |

Write only what you saw. If something had to be guessed, say so in the pull request, not in the file.

## Woods and tree belts

`dress_course.py` places the trees it can tell apart from above, which in a real wood is only a few of them. `tools/tree_cover.py` fills in the rest:

1. `python tools/tree_cover.py fetch <course>` downloads public USGS infrared photos of the strip along the road, once, for the courses that do not have them yet. The service is slow and sometimes gives up; run it again and it carries on where it stopped.
2. `python tools/tree_cover.py plant <course>` compares real canopy with the game's trees for every 200 m and side of the road, lists the largest gaps, and writes the missing trees to `cover.bin` (and the measured shares to `cover.json`). `report` in place of `plant` prints the same without writing.

Run `plant` again after every `dress_course.py`. It never moves or removes a tree from a section file. New trees take after the ones nearby, so to change what a wood is made of, change `plants` for that stretch. Stretches listed under `mangroves` get mangroves and low coastal bush instead of oaks. Parks and gardens on the map get no undergrowth, unless they are solid forest.
