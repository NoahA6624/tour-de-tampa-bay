# Riding between courses

In a free ride the courses are open roads that lead to each other. You can turn around, and ride through a tunnel or over a bridge to the next course. St. Pete Waterfront and the North Loop share streets, so you ride from one onto the other at an ordinary junction. Races, time trials and course previews keep the closed course with its barriers.

```
St. Pete Waterfront ══ North Loop ── Gandy Bridge ── downtown Tampa
        │                                                  │
      tunnel                                             tunnel
        │                                                  │
   Pinellas Park ───────────── tunnel ─────────────── San Antonio
```

The tunnels and the bridge are shortcuts, not real distances.

Only the courses and the roads between them can be ridden. Every other street is scenery: it looks like a street, but there is no sign, no prompt and no line on the map for it. The one exception is a short street in Tampa that joins a tunnel to the course.

## How it works

- A *place* is what is loaded at one time: one course, or `st-pete`, which holds two. `src/courses.ts` says which courses share a place.
- `tools/courses/world.json` lists the roads that leave each place: where they go, the name on the sign, a few points on the map, and which course to follow for riders who come in that way.
- `tools/build_network.py` joins those roads to the courses and writes `network.json`. Course data is not changed.
- `src/sim/network.ts` holds the streets and junctions, and which courses run along each street. `src/sim/roam.ts` lays the road ahead of the rider, one choice at a time, and looks like any other course to the rest of the game. It counts the laps, sprints and finish line of the course being followed. `Route` in `network.ts` finds the way, by street and direction.
- `src/world/links.ts` draws the corners, signs, tunnels and bridges.
- `src/journey.ts` starts loading the next place when the rider enters a tunnel or bridge. The change happens 150 m past the end of the map. Until the next place is ready the tunnel or bridge just carries on, so there is never a loading screen.
- Lamps and joints repeat every 12 m in tunnels and 40 m on bridges, and the change keeps in step with them, so it does not show. Only one place stays in memory.

*Ride to* takes the shortest way. When that is behind you, everybody turns around first. Nobody turns sharply back at a junction: where that would be needed, the road goes through the junction and turns around just behind it. A course is joined in the direction it is ridden.

Picking the turn of another course by hand also means riding to it. That course starts to count when you are on it and the old one has gone another way, so you can change your mind before the turn.

No wind blows in a tunnel. Riding partners turn where you turn and ease up when they are well ahead of you.

The distance, time and climbing carry on through a crossing. The map position in the ride file jumps from one place to the other.

## Two courses in one place

`tools/join_courses.py` writes `public/courses/st-pete/` from the finished files of the two courses. It does not change them, so their races stay as they are.

- The North Loop lends its frame, its photos and its map of plants. They are used from its own folder.
- Near the waterfront course the buildings, trees, signs, boats and ground come from that course. In between, the ground changes over gradually and everything standing on it moves up or down with it.
- `fine.bin` is the waterfront's 6 m ground, laid into the North Loop's 9 m ground. It wears the waterfront's own, sharper photos.
- `joined.json` holds the waterfront course in the shared frame. On shared streets it takes the North Loop's line, so there is only one road there. The three stretches it has to itself end at real junctions.

## Adding a course

1. Build the course as usual.
2. Add its roads to `world.json`, and a road back from every place they lead to. A test checks that each has a partner.
3. After building or dressing St. Pete Waterfront or the North Loop again, run `python tools/join_courses.py`.
4. Run `python tools/build_network.py <place>` for each place you changed.
5. Run `npx vitest run --dir tests roam`. It rides every link in both directions.
