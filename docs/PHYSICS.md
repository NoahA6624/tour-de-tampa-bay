# Physics

Every rider, human or computer, goes through the same equations each frame: power through the drivetrain, minus air drag, rolling resistance and gravity, changes the kinetic energy of rider, bike and spinning wheels.

## Where the numbers come from

| Quantity | Value | Basis |
|---|---|---|
| Rolling resistance | 0.004 | Zwift's published pavement value (Zwift Insider) |
| Casual road drag area | 0.02596 × √(height × weight) | Fitted to Zwift Insider's flat speeds at 300 W for two rider weights |
| Low racing position | 13 % less | **Estimate**, placed between casual and the measured tuck |
| Road bike, aero suit, TT helmet, full tuck | 22 % less | Worked out from one real amateur time trial with a power meter: CdA 0.25, range 0.235-0.257 |
| TT bike, typical amateur | 24 % less | Between that ride and the professionals |
| TT bike, professional | 36 % less | Fitted to Vuelta 2024 stage 1 (McNulty) and Utrecht 2015 (Durbridge) |
| Bike-to-bike differences | up to 0.014 m² | **Estimates** |
| Cornering grip | 0.62 g amateur, 0.75 g professional; TT bikes 0.08 g less | **Estimates** of what riders use, not the limit of the tyre |

Riders of the same size also differ by about ±3 % in drag. Time trialists and overall contenders get a further 1-2 %, because they spend more time on their position.

## Positions

Road riders switch by themselves. Working hard in the wind means low; sheltered, easy or climbing slowly means sitting up. A rider on the front of a race is therefore close to a time-trial tuck, but not quite there. TT bikes and the aero-suit tuck get no draft.

## Corners

Corners do not slow anybody down unless *Slow down for corners* is on, under *Rider and bike*. On a trainer nothing brakes the flywheel, so losing speed in every bend felt wrong. With it on, the following applies to every rider.

The builder finds the smoothest line through each bend inside the kerbs: outside, inside, outside. On that line a slight bend is nearly straight, a right angle costs some speed and a hairpin costs the most, so the angle of a corner sets how much it slows you. Speed is limited by grip on that line. Braking is worked backwards from each corner and shares grip with turning, so riders can trail-brake into a bend but not brake at full force while leaning. Leaving the line tightens the bend and lowers the limit.

## What the trainer is told

- **Slope:** the road's, times the trainer difficulty.
- **Air:** density times drag area, in kg/m. The trainer applies the one half of the drag formula itself. No published text was found that says so outright: it follows from the defaults other apps use (0.4 to 0.6), which would be far too much for one rider otherwise.
- **Wind:** a headwind makes it harder. A tailwind is left out, because it would take the resistance away and leave the rider without a big enough gear. The rider still goes faster on screen.
- **Draft:** the air gets lighter behind a wheel, unless *Feel the draft* is off.

## Checked against real races

| Race | Real | Model |
|---|---|---|
| Vuelta 2024 stage 1, 12 km, McNulty | 57.2 km/h (about 500 W, published estimate) | 57.3 km/h steady |
| St. Pete prologue at the same power | Romandie prologues: 45 km/h (2025), 51 km/h (2026) | 53.3 km/h |
| Tirreno 2026 opening TT, Ganna | 56.8 km/h, no power published | needs about 580 W, so probably a little harsh on big riders |

The Vuelta result was used to tune the professional position, so it shows the model is consistent rather than proving it. The Romandie comparison is independent but loose, because the courses differ. The model is now a little fast there, since the racing line was widened.

## Weather

- **Air:** density comes from the live temperature and humidity.
- **Wind:** forecasts give wind at 10 m. The ride uses half of that, an estimate for a rider about 1.2 m up among houses and trees.
- **Wet roads:** with *Slow down for corners* on, riders on a soaked road use 70% of their dry cornering grip, and proportionally more as it dries. This is a judgement, not a measurement. Rolling resistance is left unchanged.
