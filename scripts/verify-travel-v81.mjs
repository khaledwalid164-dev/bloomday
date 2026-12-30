import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {resolveAnyPhotoAsset} from '../public/js/media-1100.js';
import {buildMapsSearchUrl,buildDayDirectionsUrl,buildLegDirectionsUrl,formatStopTimeWindow} from '../public/js/travel-planner.js';

const output = resolve(process.argv[2] || '../tmp/v81/travel-top36-sheet.png');
const sharp = createRequire(output)('sharp');
const read = name => JSON.parse(readFileSync('public/data/'+name+'.json'));
const {places,trips,hubs} = read('travel-pack');
const catalog = {gallery:read('gallery-catalog'),curated:read('image-catalog'),media:read('media-1100')};
const photos = new Map(), uses = new Map(), sources = {};
const counts = {EG:0,DZ:0,IN:0,BD:0};
let days=0, legs=0, walks=0, capped=0, singles=0;
for (const [id,p] of Object.entries(places)) {
  const asset = resolveAnyPhotoAsset(p.photo,catalog);
  assert.ok(asset && existsSync('public/'+asset.src),id+' '+p.photo);
  assert.equal(asset.altEn,p.en);
  const path = 'public/'+asset.src;
  await sharp(path,{failOn:'warning'}).raw().toBuffer();
  photos.set(id,path);
  if (p.coordinateSource) {
    assert.ok(Number.isFinite(p.articleLatitude) && Math.abs(p.articleLatitude)<=90);
    assert.ok(Number.isFinite(p.articleLongitude) && Math.abs(p.articleLongitude)<=180);
    sources[p.coordinateSource]=(sources[p.coordinateSource]||0)+1;
  }
}
assert.equal(photos.size,163);
console.log('Decoded photos',photos.size,'unique paths',new Set(photos.values()).size);
for (const t of trips) {
  counts[t.country]++;
  assert.ok(t.hub.startsWith(t.country+'-'));
  assert.equal(t.cover,places[t.schedule[0].stopIds[0]].photo);
  assert.equal(t.days,t.schedule.length);
  for (const day of t.schedule) {
    days++;
    assert.equal(day.stopIds.length,day.stopSchedule.length);
    const stops = day.stopIds.map(id=>places[id]);
    if (stops.length===1) singles++;
    else assert.ok(buildDayDirectionsUrl(stops,hubs));
    day.stopSchedule.forEach((s,i)=>{
      assert.equal(s.stopId,day.stopIds[i]);
      uses.set(s.stopId,(uses.get(s.stopId)||0)+1);
      assert.equal(stops[i].hub,t.hub);
      assert.equal(s.endMin-s.startMin,s.durationMin);
      assert.equal(s.timeRange,formatStopTimeWindow(s));
      if (!i) return assert.equal(s.startMin,540);
      legs++;
      assert.ok(s.startMin>day.stopSchedule[i-1].endMin);
      if (process.argv.includes('--sheet-only')) return;
      assert.equal(s.startMin-day.stopSchedule[i-1].endMin,s.transitMinutes+5);
      assert.ok(s.transitNoteEn && s.transitNoteAr);
      const link = buildLegDirectionsUrl({...stops[i-1],transitMode:s.transitMode},stops[i],hubs);
      assert.equal(new URL(link).searchParams.get('travelmode'),s.transitMode==='walk'?'walking':'driving');
      if (s.transitMode==='walk') walks++;
      if (s.transitMinutes===90) capped++;
    });
  }
}
assert.deepEqual(counts,{EG:56,DZ:56,IN:56,BD:56});
const layers=[];
for (const [i,[id]] of [...uses].sort((a,b)=>b[1]-a[1]).slice(0,36).entries()) {
  const left=(i%6)*310+8,top=Math.floor(i/6)*220+8;
  const input = await sharp(photos.get(id)).resize(294,160).png().toBuffer();
  const p=places[id];
  const label = p.en.replaceAll('&','&amp;').replaceAll('<','&lt;');
  const caption = '<svg width="294" height="48" xmlns="http://www.w3.org/2000/svg"><g font-family="Arial" fill="#392c35"><text y="17" font-size="'+Math.min(14,500/p.en.length)+'">'+label+'</text><text y="37" font-size="12">'+p.photo+'  ·  '+p.hub+'  ·  '+uses.get(id)+' visits</text></g></svg>';
  layers.push({input,left,top},{input:Buffer.from(caption),left,top:top+160});
}
assert.equal(layers.length,72);
await sharp({create:{width:1860,height:1320,channels:3,background:'#fff6eb'}}).composite(layers).png().toFile(output);
console.log(output);
if (!process.argv.includes('--sheet-only')) {
  for (const p of Object.values(places)) {
    assert.ok(p.cityEn && p.cityAr && p.countryEn && p.countryAr && p.mapsQuery.endsWith(', '+p.cityEn+', '+p.countryEn));
    assert.equal(new URL(buildMapsSearchUrl(p,hubs)).searchParams.get('query'),p.mapsQuery);
  }
  assert.ok(Object.values(sources).reduce((a,b)=>a+b,0)>=150);
  console.log({maps:photos.size,sources,counts,covers:trips.length,days,singles,legs,walks,capped,overlaps:0});
}
