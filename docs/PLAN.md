# Plan

## Can this be done?

Yes, with one limit. The whole game, including 40-rider racing with team tactics, can run in a browser on a laptop. The limit is the graphics: they are built from real maps, elevation and aerial photos and drawn in Full HD at about 60 frames a second, but they are a detailed game world, not a photograph. Every building stands in its real place with its real outline; its windows and colours are generated.

## Stages

| Stage | Course | State |
|---|---|---|
| Prologue | St. Pete waterfront, 6.8 km time trial | Rideable |
| 1 | North Loop circuit, 40.6 km, 1-2 laps by category | Rideable |
| 2 | Downtown Tampa criterium, 30-60 minutes by category | To do |
| 3 | Pinellas Park criterium | To do |
| 4 | Brooksville road race, the queen stage | To do |

The order after the North Loop is a suggestion.

The North Loop follows the Ride with GPS route with one change: about 370 m is cut near Brighton Bay and Gandy Boulevard, where the planned line doubles back on itself through two hairpins. Roads used in both directions are ridden as twin carriageways with a barrier between.

## Jerseys, points and time bonuses

Yellow for the overall, green for points, polka dot for the mountains, plus a team classification. No youth jersey.

- **Prologue:** sprint and climb markers in free rides only, off in race mode.
- **North Loop:** two intermediate sprints and one climb, on the San Martin bridge.
- **Criteriums:** several sprints with points *and* time bonuses, starting at 3, 2 and 1 seconds, so attacking pays.
- **Brooksville:** most of the mountains points, on Ice Cream Hill, Batten Hill, Powell Hill and others, placed from elevation data.
- **Road stage finishes:** 10, 6 and 4 seconds, as in the grand tours. All bonuses will be settings.

## Rider ability by category

Starting averages in watts per kilo for men, taken from the middle of each band in Andrew Coggan's power profile (TrainingPeaks). The table names ability bands, not licence categories: **matching them to categories is our assumption**, to be tuned once races can be ridden.

| Category | Band used | 5 s | 1 min | 5 min | Threshold |
|---|---|---|---|---|---|
| Cat 5 | Fair | 13.1 | 6.8 | 3.4 | 2.8 |
| Cat 4 | Moderate | 14.9 | 7.5 | 4.0 | 3.4 |
| Cat 3 | Good | 16.7 | 8.2 | 4.6 | 3.9 |
| Cat 2 | Very good | 18.5 | 8.9 | 5.3 | 4.5 |
| Cat 1 | Excellent | 20.3 | 9.6 | 5.9 | 5.1 |
| Pro | Exceptional | 22.2 | 10.3 | 6.5 | 5.7 |

Each rider varies around these on a normal distribution, then is shaped by a specialty: a sprinter gains at 5 s and loses at threshold, a climber the reverse. Nobody is at the band average for everything.

## How races will work

1. **Fatigue.** Each rider has a critical power and a limited reserve above it (W′) that drains in attacks and refills when sheltered. This decides who can follow a move.
2. **Riders** hold position, move up, take turns, close gaps, attack and sprint, using the same physics as you.
3. **Teams** look at their own riders and at the others, estimate their chance in a bunch sprint, a small break, a late attack or a climb, and choose a plan. A team with the best 5-second power wants it together: its strong, steady riders pull breaks back and its fast ones save themselves. A team without a sprinter sends riders up the road. Plans change as the race does, for example when a team already has somebody in the break.
4. **You** see the plan suggested for your team, can change it or any teammate's job, and can give orders during the race.
5. **Checks.** Hundreds of simulated races without graphics, to confirm breaks succeed about as often as they should, sprinters win flat finishes, and average speeds match the category.

## Next, in order

1. Pair and ride with a real KICKR.
2. Riders with fatigue, then a 40-rider bunch, then team tactics.
3. Race setup, results and stage-race standings.
4. The Tampa, Pinellas Park and Brooksville courses.
5. Direct Strava upload, which needs your own free Strava API application.
