# Bikes

Every maker has a file of its own in `src/world/bikes/`. It describes that maker's bikes completely: tubes, fork, stays, seatpost, cockpit, paint, lettering, wheels and gears. The shared kit turns the description into shapes in three levels of detail, with the shadow, the paint and the places where the rider holds on. `specialized.ts` is the finished example. Makers that still use `starter()` have a plain bike without features of their own.

To work on one maker you only need that maker's file. To add a bike, also append a line at the **end** of `BIKES` in `src/sim/bikes.ts`. Never rename or remove an id, because saved settings and stage races use them.

## Measures

- Millimetres from the middle of the bottom bracket.
- Side views are `[forward, up]`, so stack and reach from a geometry chart are the point `[reach, stack]`.
- With three numbers in `along()`, the order is `[left, forward, up]`. In `Stop.at`, `rod`, `block`, brakes, pads and grips it is `[left, up, forward]`.
- The bottom bracket has a fixed height, because the rider's legs were modelled for it. Both axles are 65 mm above it on every bike; the bottom bracket drop in the chart is kept for reference only. The wheelbase and the chain stays place the wheels.

## From a photo to a frame

1. Open a side view of the bike in the browser. Do not save it.
2. Find the scale: the distance between the axles is the wheelbase. Tyres are 670 mm across, a second check.
3. Read off both edges of each tube at three to six heights, as `[forward, up]`.
4. Give them to `outline(front, back, sections)`. It works out the depth from the two edges, and `sections` adds the width and the profile at each height.

```ts
{ name: "seat", group: "frame", blend: 15, clear: { wheel: "rear", gap: 9 }, paint: ink("frame", "metallic"),
  stops: outline([[18, 0], [-50, 230], [-104, 452]], [[-34, 0], [-122, 230], [-157, 456]], [{ w: 44 }, { w: 30, nose: 0.36, back: 5, taper: 0.6 }]) }
```

Stays, bars and other tubes beside the middle use `along(points, sections)` with `mirror: true`.

| Field | What it does |
|---|---|
| `w`, `d` | Width across the bike and depth from front to back |
| `nose` | Where the tube is widest, as a share of the depth from the front |
| `front`, `back` | Squareness of each edge: 2 is round, 6 nearly square |
| `taper` | Width of the tail as a share of the full width. With a high `back` it gives the cut-off tail of an aero tube |
| `group`, `blend` | Tubes of a group grow into each other, with a fillet of this radius |
| `clear` | Cuts the back edge along a wheel: the cutout of an aero seat tube or down tube |
| `ends` | `open`, `flat` or `round`. Open ends must be hidden inside another tube |
| `side` | Direction of the width. A tube that runs across the bike needs `[0, 1, 0]`; its front edge then looks forward |
| `detail` | More or fewer points than normal, for example 0.6 for a small part |

Things that need more than one tube:

- **Joints.** Let a tube end well inside the one it joins, not at its surface. The kit removes what is hidden.
- **Openings and split tubes.** Model the parts around the hole: for Trek's IsoFlow the two sides that pass it, for a seat tube with a slot its front and back halves.
- **Forks with several blades, V-stems.** Several mirrored tubes in one group. `stem` in the cockpit takes any list of tubes, and `riser` on a time trial bar too.
- **A bike that is not the same on both sides.** Write the left and right tube separately, without `mirror`.
- **Fork and head tube** are different groups, so there is a clean line between them. A short dark tube inside, called `race` in the example, closes the gap.
- **Anything else** goes in `extra(skin, level)`.

## Paint and lettering

- `ink(color, finish)`. Colors are `"frame"`, `"accent"`, `"ink"` (whatever can be read on the frame color), `"shade"` or a fixed `"#rrggbb"`. The first four change with the team, so use them for the frame and keep fixed colors for parts and wheels.
- Finishes: gloss, satin, matte, metallic, pearl, carbon, raw, rubber, metal, polished, anodized.
- `paint` is one ink, a list of bands along the tube (`to`, `slant` for a slanted edge, `fade` for a soft one), or a function.
- `letters` puts art on a tube: `on`, `at` along it, `high` across it, and `up` for the edge the tops of the letters point to. The size is in millimetres. `text()` letters a word in the game's own fonts; other marks are drawn by hand on the canvas. No logo files, no downloaded fonts.
- Text on a color band has to be readable in every team's colors. Look at it with a few teams in the viewer.

## Wheels

`Wheel` holds maker, model, depth, width, rim profile, spokes, hub, tyre and rim art. `wave` gives a rim whose depth changes, `blades` a wheel of three or more blades, and `disc` a full disc with a picture for each face, 626 mm across. Front and rear are described separately. Write down the source for the wheels a team uses, with its date.

## The rider

The bars and the saddle decide where the hands and hips go. The body was modelled for the points in `MODEL` in `build.ts`: hoods, drops, pads, grips and saddle. A bike may differ by about 25 mm, and arms and hips follow. Use the size of the real bike that comes closest, and spacers or the length of the post for the rest.

## Limits

| | Close, to 7 m | Middle, to 18 m | Far |
|---|---|---|---|
| Bike without wheels and cranks | 46,000 | 16,000 | 5,600 |
| Each wheel | 9,800 | 2,500 | 800 |
| Cranks | 9,000 | 1,600 | 420 |

These are triangles. The kit makes the coarser levels by itself and roughens what does not fit, which looks worse than a leaner description. The viewer says when that happens. A bike takes 6 draws up close and 4 far away, whatever it looks like: everything shares one material and one picture.

## Looking at a bike

Start the development server and open `/tools/bikes.html`. Pick the bike, the view, the level of detail, a rider and a team, drag to turn, and use the wheel to come closer. The address keeps the choice, for example `/tools/bikes.html?id=shiv-tt&view=disc&rider=1&team=tampa`. Add `plain=1` to hide the bar. The page is not part of the finished game.

Compare each view with a photo from the same side. A bike is done when somebody who knows bikes can name it without reading the lettering.

- [ ] `side`: outline, wheel gaps, where the seat stays meet the seat tube
- [ ] `front`, `head`, `crown`: head tube, fork crown, nothing sticking through
- [ ] `quarter`, `back`, `stays`, `seat`, `drive`, `cockpit`: no gaps, smooth joints
- [ ] `wheel`, `disc`, `discleft`: lettering the right way round on both sides
- [ ] levels Middle and Far
- [ ] rider sitting, standing, low and in the drops; `hands` and `eyes`
- [ ] in the colors of its team

Then run the checks. They cover the chart, the limits, room for the tyres and the rider's hands and hips on every bike.

```
npx tsc --noEmit --noUnusedLocals
npx vitest run --dir tests --maxWorkers=3 bikes teams detail timetrial
```

## Rules

- Look at reference pictures in the browser only. Never save or commit photos, logos, 3D models or fonts.
- Brand names are lettering in the game's own fonts.
- Mark every number that is an estimate, and name the source and date of the others.
- New bikes must not change results. The opponents' bikes come from fixed lists in `field.ts` and `timetrial.ts`; leave both alone.
- The repository is public: no personal data, local paths or private notes.
