# Tour of Tampa Bay

An indoor cycling race game on the real roads of the Tampa Bay area: St. Petersburg, downtown Tampa, Pinellas Park and the hills of Brooksville. It runs in the browser on your own computer, reads your trainer and sensors over Bluetooth, and makes a KICKR follow the road.

## Ride

Double-click `Tour of Tampa Bay.cmd`, or:

```
npm install
npm start
```

Use **Chrome or Edge**: other browsers cannot reach Bluetooth sensors. Without a trainer, set the power with the up and down arrow keys.

| Key | Does |
|---|---|
| ↑ ↓ (Shift for bigger steps) | Power, when no trainer is paired |
| Space | Sprint, when no trainer is paired |
| ← → | Steer, if you want to. The bike follows wheels and goes round slower riders by itself; *Automatic steering* under *Rider and bike* turns that off |
| C, P, H, G | Camera, pause, hide the panels, show or hide the power graph |
| 1-5 | Team orders in a road race |
| S, R | Screenshot; start or stop a screen recording (the browser asks which tab to share) |

**If it is very slow** (a few frames a second), the browser is not using your graphics card. Open `chrome://settings/system`, turn on *Use graphics acceleration when available* and relaunch Chrome.

**Riding between courses:** in a free ride, tap the left and right arrows to pick a turn where roads meet, press U to turn around and M to change the map. *Ride to* leads you to another course: straight from St. Pete Waterfront onto the North Loop and back, or through a tunnel or over the Gandy Bridge to the others. See [docs/WORLD.md](docs/WORLD.md).

**Ride or race:** the home screen has *Ride*, for a free ride on any route, and *Race*, for a road race, a criterium, a time trial or a stage race. Sensors are paired along the bottom. For a race you choose the number of teams and riders, how strong the others are (*Ability*) and how well the teams work together (*Strategy*). Before the start your director holds a meeting on the team bus, with the course, the plan, everybody's job and the standings. You can change your job there, from domestique to having the team ride for you. The groups list uses E for groups in front, P for the bunch and A for groups behind.

**Stage race:** choose *Race*, then *Stage race*, and put any courses in any order, as road races, time trials or criteriums. The same riders race you every day. Overall time, points, mountains and team standings carry over, and the leaders wear yellow, green and polka dots. It is saved after every stage, in the browser you ride in, so you can spread it over as many days as you like. Every team decides before the start what it is there for: the overall, stage wins, a jersey, or two of those. A stage counts once you cross the line; if you stop early, you ride it again.

**Weather:** by default the ride has St. Pete's weather right now: sun, clouds, rain, wind and temperature. Wind and air change your speed, and wet roads mean slower corners. You can also pick clear, cloudy, rain or storm. After dark the light stays at dusk or dawn, so you can still see the road.

**After the ride** you get a report with the race results, averages, a timeline, time in each zone and your best power from 5 seconds to an hour. Set your maximum heart rate under *Rider and bike* for proper heart rate zones. Choose *Save ride file* and upload the `.fit` file at strava.com/upload/select or in Garmin Connect under Import Data. If the browser closes mid-ride, the home screen offers *Save unfinished ride* next time.

**See a course without riding it:** pick it under *Ride* or *Race*, then choose *Preview course*. It flies the route at up to 240 mph, from the road or from above. Jump to a named place or drag the slider to go anywhere, and drag the picture to look around.

**Your own details:** change them under *Rider and bike*, or put defaults in `public/rider.local.json` (never committed): `{"weightKg": 75, "heightM": 1.78, "ftp": 240, "imperial": true}`

## What works, and what is not tested

- Tested automatically: physics, corner speeds, drafting, whole races at every level, Bluetooth message formats, and ride files (read back with Garmin's own decoder).
- **Not yet tested on real hardware:** pairing and controlling a KICKR. The standard trainer protocol (FTMS) follows the published specification. The fallback for older KICKR firmware uses a community-documented Wahoo protocol.

## Adding a course

1. Describe it in `tools/courses/<id>.json`.
2. `python tools/fetch_data.py <id>` downloads the route, map, aerial photos and elevation. To follow a recorded ride instead of a planned route, save its track as `data/raw/<id>/ride.json` and run `python tools/route_from_ride.py <id>`. For a private Ride with GPS route, copy `.env.example` to `.env` and add its privacy code.
3. `python tools/build_course.py <id>` turns them into the files in `public/courses/<id>/`, plus a `preview.png` to check by eye.
4. `python tools/tree_cover.py fetch <id>`, then `python tools/tree_cover.py plant <id>`, fills in the woods from infrared photos. Without it a course only has fewer trees. See `docs/SECTIONS.md`.

Set `"aerialSource": "cache"` for a big course: the photos are coarser but download in seconds. Every course in `public/courses` is checked by `npm test` for objects in the road, sane heights and a full rideable lap.

Needs Python 3.12 with numpy, scipy and Pillow.

`python tools/racing_line.py <id>` works out only the racing line again. `python tools/build_rider.py` rebuilds the rider model from the MakeHuman files in `data/raw/makehuman`.

Details you only see from the street, such as house colours, signs and gardens, go into section files: see [docs/SECTIONS.md](docs/SECTIONS.md). `python -I tools/pack_textures.py` rebuilds the surface textures from the photos in `data/raw/polyhaven`.

See [docs/PLAN.md](docs/PLAN.md) for the roadmap, [docs/RACING.md](docs/RACING.md) for teams and tactics, and [docs/PHYSICS.md](docs/PHYSICS.md) for the physics and its sources.

## Credits

Map data © OpenStreetMap contributors (ODbL). Aerial photos: USGS / USDA NAIP. Elevation: USGS 3DEP. Riders are based on the [MakeHuman](http://www.makehumancommunity.org) body model (CC0). Surface photos: [Poly Haven](https://polyhaven.com) (CC0). Weather data by [Open-Meteo.com](https://open-meteo.com) (CC BY 4.0).

This is a personal, unofficial project. The company, bicycle and helmet names on the boards, banners, jerseys, team buses, bikes and helmets are there for local colour, in plain type. None of those companies sponsor or endorse it.

## Emblems and logos

Team emblems are drawn for this project and live in `public/emblems/`. The Lakewood jersey uses the school's real logo, and sponsor boards, jerseys and team buses can use real ones too. Those belong to their owners, so they stay in `public/logos/`, which git ignores; without a file, the name shows instead. To add some, put the pictures in a folder, name each `lakewood` or after the sponsor, and run:

    python -I tools/prep_logos.py <folder> public/logos            (jerseys)
    python -I tools/prep_logos.py <folder> public/logos --boards   (sponsor boards)
