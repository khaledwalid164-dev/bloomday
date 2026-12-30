import test from 'node:test';
import assert from 'node:assert/strict';
import * as maps from '../public/js/travel-planner.js';
import {pickSpotlightTripCard} from '../public/js/ui-space-travel.js';

test('public routes keep city, country, mode and chunk boundaries', async () => {
  const hubs = {'IN-DEL':{en:'Delhi'}};
  const stops = Array.from({length:23}, (_,i)=>({en:'Museum '+i,hub:'IN-DEL'}));
  const params = url => new URL(url).searchParams;
  assert.equal(params(maps.buildMapsSearchUrl(stops[0],hubs)).get('query'),'Museum 0, Delhi, India');
  const parts = maps.buildDayDirectionsUrls(stops,hubs).map(params);
  assert.ok(parts.length > 1);
  const path = [];
  for (const part of parts) {
    assert.equal(part.get('travelmode'),'driving');
    if (path.length) assert.equal(path.pop(),part.get('origin'));
    const via = part.get('waypoints')?.split('|') ?? [];
    assert.ok(via.length <= 9);
    path.push(part.get('origin'), ...via, part.get('destination'));
  }
  assert.deepEqual(path,stops.map(p=>p.en+', Delhi, India'));
  const leg = params(maps.buildLegDirectionsUrl({...stops[0],transitMode:'walk'},stops[1],hubs));
  assert.equal(leg.get('travelmode'),'walking');
  assert.equal(leg.get('destination'),'Museum 1, Delhi, India');
  for (const bad of [{private:true},{isHome:true},{mapsQuery:'12.34, 56.7'},{en:'Home'}]) {
    const p = {...stops[0],...bad};
    assert.equal(maps.buildMapsSearchUrl(p,hubs),null);
    assert.equal(maps.buildDayDirectionsUrl([p,stops[1]],hubs),null);
    assert.equal(maps.buildLegDirectionsUrl(stops[1],p,hubs),null);
  }
  assert.equal(await pickSpotlightTripCard('en','US'),null);
  assert.equal(await pickSpotlightTripCard('ar'),null);
});
