/** Where each neighborhood or stretch of road begins, in km, for the course preview. Climbs and sprints are added from the course itself. */
export const PLACES: Record<string, [name: string, km: number][]> = {
  prologue: [["Waterfront parks", 1], ["Coffee Pot Boulevard", 3.4]],
  "north-loop": [["Bayshore Drive", 0], ["Snell Isle", 3.5], ["Shore Acres", 7], ["Mangrove Bay", 10.5], ["Riviera Bay", 14], ["Weedon Island", 16.9], ["Gandy Boulevard", 22.8], ["Brighton Bay", 23.8], ["4th Street", 28.5], ["Old Northeast", 34.8], ["Downtown", 37.7]],
  brooksville: [["Spring Lake Highway", 4], ["Batten Road", 16], ["Powell Road", 20.6]],
};
