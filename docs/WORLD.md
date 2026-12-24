# Riding between courses

In a free ride the roads are open. You can turn off the course, turn around, and ride through a tunnel or over a bridge to the next course. Races, time trials and course previews keep the closed course with its barriers.

```
downtown St. Pete ── tunnel ── North Loop ── Gandy Bridge ── downtown Tampa
        │                                                          │
      tunnel                                                     tunnel
        │                                                          │
   Pinellas Park ─────────────── tunnel ─────────────────── San Antonio
```

The links are shortcuts, not real distances.

## How it works

- `tools/courses/world.json` lists the roads that leave each course: where they go, the name on the sign, and a few points on the map.
- `tools/build_network.py` joins those roads to the streets around the course and writes `network.json`. Course data is not changed.
- `src/sim/network.ts` holds the streets and junctions. `src/sim/roam.ts` lays the road ahead of the rider, one choice at a time, and looks like any other course to the rest of the game.
- `src/world/links.ts` draws the streets, corners, signs, tunnels and bridges.
- `src/journey.ts` starts loading the next course when the rider enters a tunnel or bridge. The change happens 150 m past the end of the map. Until the next course is ready the tunnel or bridge just carries on.
- Lamps and joints repeat every 12 m in tunnels and 40 m on bridges, and the change keeps in step with them, so it does not show. Only one course stays in memory.

No wind blows in a tunnel. Riding partners turn where you turn and ease up when they are well ahead of you.

The distance, time and climbing carry on through a crossing. The map position in the ride file jumps from one course to the other.

## Adding a course

1. Build the course as usual.
2. Add its roads to `world.json`, and a road back from every course they lead to. A test checks that each has a partner.
3. Run `python tools/build_network.py <course>` for each course you changed.
4. Run `npx vitest run --dir tests roam`. It rides every link in both directions.
