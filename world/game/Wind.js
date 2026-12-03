/* Wind.js — one uniform for how hard the wind blows (0 calm to 1 a gale), set by Weather.js from the synced city's
   wind_speed_10m or the chosen weather. Grass.js bends its blades further and leans them downwind with it; Foliage.js
   turns the leaf cut-outs further and sways the crowns. */
import { uniform } from 'three/tsl'

export const WIND = uniform(0)
