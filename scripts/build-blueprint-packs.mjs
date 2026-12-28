import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.BLOOMDAY_LAB_ROOT || 'E:/AI-Workspace/BloomDay-Lab/run-20261227';
const content = path.join(root, 'blueprint/BloomDay/Content');
const output = fileURLToPath(new URL('../public/data/', import.meta.url));
const read = name => JSON.parse(fs.readFileSync(path.join(content, name + '.json'), 'utf8'));
const countries = ['EG', 'DZ', 'IN', 'BD'];
const hubs = read('hubs');
const places = read('places');
assert.equal(Object.keys(hubs).length, 16);
assert.equal(Object.keys(places).length, 163);
for (const country of countries) {
  assert.equal(Object.keys(hubs).filter(id => id.startsWith(country + '-')).length, 4);
}
for (const place of Object.values(places)) {
  assert.ok(Object.hasOwn(hubs, place.hub));
  assert.equal(place.entranceStatus, 'pending');
  place.unverifiedEntrance = true;
}

// Keep every itinerary and ordered stop. Omit repeated daily boilerplate.
const trips = read('trips').map(({ id, country, hub, days, title_ar, title_en, cover, status, schedule }) => {
  assert.equal(status, 'editorial_draft');
  assert.ok(Object.hasOwn(hubs, hub) && hub.startsWith(country + '-'));
  assert.equal(schedule.length, days);
  return { id, country, hub, days, title_ar, title_en, cover, status,
    schedule: schedule.map(({ ordinal, stopIds, activityMinutesOnly }) => {
      for (const stop of stopIds) assert.equal(places[stop]?.hub, hub);
      return { ordinal, stopIds, activityMinutesOnly };
    }) };
});
assert.equal(new Set(trips.map(t => t.id)).size, 224);
const palettes = read('palettes');
const play = read('play');
const menus = read('menu-drafts');
const ingredients = read('ingredients-per-100g');
for (const [items, prefix, count] of [[palettes, 'S', 24], [play, 'P', 40]]) {
  assert.deepEqual(items.map(item => item.id).sort(),
    Array.from({ length: count }, (_, i) => prefix + String(i + 1).padStart(2, '0')));
}
assert.ok(palettes.every(p => p.colors.every(c => /^#[\da-f]{6}$/i.test(c))));
assert.ok(play.every(p => p.requiresNetwork === false && p.requiresUpload === false));
assert.equal(menus.length, 3);
assert.equal(Object.keys(ingredients).length, 37);
for (const [id, item] of Object.entries(ingredients)) assert.equal(item.fdcId, id);

fs.mkdirSync(output, { recursive: true });
let total = 0;
function write(name, data, counts = 'items=' + Object.keys(data).length) {
  const json = JSON.stringify(data);
  fs.writeFileSync(path.join(output, name + '.json'), json);
  const bytes = Buffer.byteLength(json);
  total += bytes;
  console.log(name + '.json', counts, 'bytes=' + bytes);
}
write('travel-pack', { schema: 1, countries, hubs, places, trips },
  `countries=${countries.length} hubs=${Object.keys(hubs).length} places=${Object.keys(places).length} trips=${trips.length}`);
write('palettes', palettes);
write('play-pack', play);
write('menu-drafts', menus);
write('ingredients-per-100g', ingredients);
console.log('Blueprint total bytes=' + total);
