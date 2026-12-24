# Plan

## Can this be done?

Yes, with one limit. The whole game, including 40-rider racing with team tactics, can run in a browser on a laptop. The limit is the graphics: they are built from real maps, elevation and aerial photos and drawn in Full HD at about 60 frames a second, but they are a detailed game world, not a photograph. Every building stands in its real place with its real outline; its windows and colours are generated.

## Stages

| Stage | Course | State |
|---|---|---|
| Prologue | St. Pete waterfront, 6.8 km time trial | Rideable |
| 1 | North Loop circuit, 40.6 km, 1-2 laps by category | Rideable |
| 2 | Downtown Tampa criterium, 30-60 minutes by category | Rideable |
| 3 | Pinellas Park criterium, 3.3 km laps, 30-60 minutes by category | Rideable |
| 4 | Brooksville road race, 26.8 km laps with about 270 m of climbing, the queen stage | Rideable |

Pinellas Park and Brooksville follow recorded rides, snapped to the mapped roads. In Brooksville hardly any houses are on the map, so generated farmhouses stand at the end of the real driveways.

The North Loop follows the Ride with GPS route with one change: about 370 m is cut near Brighton Bay and Gandy Boulevard, where the planned line doubles back on itself through two hairpins. Roads used in both directions are ridden as twin carriageways with a barrier between.

## Jerseys, points and time bonuses

Yellow for the overall, green for points, polka dot for the mountains, plus a team classification. No youth jersey.

- **Prologue:** sprint and climb markers in free rides only. In a time trial there is one time check, at the end of the climb.
- **North Loop:** two intermediate sprints and one climb, on the San Martin bridge.
- **Criteriums:** several sprints with points *and* time bonuses, starting at 3, 2 and 1 seconds, so attacking pays.
- **Brooksville:** most of the mountains points, on Ice Cream Hill, Batten Hill and Powell Hill, placed from elevation data, plus one sprint with time bonuses on Hayman Road.
- **Road stage finishes:** 10, 6 and 4 seconds, as in the grand tours.
- **Time trials in a stage race:** points for the first eight and no time bonus.
- **Two jerseys:** a rider wears the higher one, and the next in line wears the other.
- **Ties overall:** split by fractions of a second in the time trials, then by the sum of stage places.

## Rider ability by category

Starting averages in watts per kilo for men, taken from the middle of each band in Andrew Coggan's power profile (TrainingPeaks). The table names ability bands, not licence categories: **matching them to categories is our assumption**.

| Category | Band used | 5 s | 1 min | 5 min | Threshold |
|---|---|---|---|---|---|
| Cat 5 | Fair | 13.1 | 6.8 | 3.4 | 2.8 |
| Cat 4 | Moderate | 14.9 | 7.5 | 4.0 | 3.4 |
| Cat 3 | Good | 16.7 | 8.2 | 4.6 | 3.9 |
| Cat 2 | Very good | 18.5 | 8.9 | 5.3 | 4.5 |
| Cat 1 | Excellent | 20.3 | 9.6 | 5.9 | 5.1 |
| Pro | Exceptional | 22.2 | 10.3 | 6.5 | 5.7 |

Each rider varies around these on a normal distribution, then is shaped by a specialty: a sprinter gains at 5 s and loses at threshold, a climber the reverse. Nobody is at the band average for everything.

## How races work

Built: see [RACING.md](RACING.md).

## Next, in order

1. Pair and ride with a real KICKR, including how it feels when it eases off in corners.
2. Try the Strava upload with the real Strava. It needs your own Strava app; see the README.
