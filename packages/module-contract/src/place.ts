// Where a scene stands. No Zod here, so that the page on which a player chooses can load it at once.

export const PLACE_TYPES = ['town', 'apartment', 'wild'] as const;
const FLOORS = 30;
/** The buildings with their door numbers: one apartment on each floor, the top floor first. Nobody can have `reserved`, the apartment of the 3D scene itself. */
export const BUILDINGS = {
  first: { name: { zh: '初始公寓大厦', en: 'First Apartment Tower' }, units: Array.from({ length: FLOORS }, (_, at) => (FLOORS - at) * 100 + 1), reserved: 1201 },
};

/** The form is checked by `place` in room.ts. */
export type Apartment = { type: 'apartment'; building: keyof typeof BUILDINGS; unit: number };
export type Place = { type: 'town' } | Apartment | { type: 'wild' };

/** In words, for whoever reviews a room or builds one. */
export const placeText = (place: Place) => place.type === 'apartment' ? `${BUILDINGS[place.building].name.en} ${place.unit}` : { town: 'Town', wild: 'Wilderness' }[place.type];
