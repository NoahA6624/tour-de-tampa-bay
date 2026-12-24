import type { Level } from "./sim/levels";

export interface CourseInfo { id: string; title: string; name: string; km: number; /** Metres climbed per kilometre. */ up: number; /** Sprints and climbs that carry points, per lap. */ sprints?: number; climbs?: number; /** Raced against the clock on short laps. */ crit?: boolean; /** Usual number of laps in a stage race. */ laps?: Record<Level, number> }
const same = (n: number): Record<Level, number> => ({ cat5: n, cat4: n, cat3: n, cat2: n, cat1: n, pro: n });
/** In the order of the Tour of Tampa Bay. */
export const COURSES: CourseInfo[] = [
  { id: "prologue", title: "St. Pete Waterfront", name: "Prologue: St. Pete Waterfront (4.2 mi)", km: 6.8, up: 1.3, laps: same(1) },
  { id: "north-loop", title: "North Loop Circuit", name: "Stage 1: North Loop Circuit (25.2 mi)", km: 40.59, up: 1.4, sprints: 2, climbs: 1, laps: { cat5: 1, cat4: 1, cat3: 1, cat2: 2, cat1: 2, pro: 2 } },
  { id: "tampa-crit", title: "Downtown Tampa Crit", name: "Stage 2: Downtown Tampa Crit (0.9 mi laps)", km: 1.51, up: 2.8, crit: true },
  { id: "pinellas-park", title: "Pinellas Park Crit", name: "Stage 3: Pinellas Park Crit (2.1 mi laps)", km: 3.29, up: 0.7, crit: true },
  { id: "brooksville", title: "Brooksville Road Race", name: "Stage 4: Brooksville Road Race (16.6 mi laps)", km: 26.79, up: 10.1, sprints: 1, climbs: 3, laps: { cat5: 1, cat4: 2, cat3: 2, cat2: 3, cat1: 3, pro: 3 } },
];
/** Courses that share streets are one place in a free ride. The first lends the place its frame and most of its files. */
const PLACES: Record<string, string[]> = { "st-pete": ["north-loop", "prologue"] };
export const placeOf = (course: string) => Object.keys(PLACES).find((p) => PLACES[p].includes(course)) ?? course;
export const coursesIn = (place: string) => PLACES[place] ?? [place];
export const courseInfo = (id: string) => COURSES.find((c) => c.id === id);
