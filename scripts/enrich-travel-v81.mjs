import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
import assert from 'node:assert/strict';
const file = 'public/data/travel-pack.json';
const pack = JSON.parse(readFileSync(file));
const places = Object.values(pack.places);
async function query(host, params) {
  const url = new URL('https://' + host + '/w/api.php');
  url.search = new URLSearchParams({action:params.action,...(params.props ? {props:params.props} : {}),format:'json',...params});
  for (let attempt=1; attempt<=3; attempt++) {
    try {
      await wait(5000);
      const data = JSON.parse(execFileSync('curl',['-fsS','--max-time','90','-A','BloomDayTravelCurator/1.0',url.href.replaceAll('%7C','|')],{maxBuffer:64*1024*1024}));
      if (data.error) throw Error(data.error.code);
      return data;
    } catch(e) {
      console.warn(host,e.status ?? e.message);
      if (attempt===3) throw e;
      await wait(60000);
    }
  }
}
function valid(lat,lon) {
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat)<=90 && Math.abs(lon)<=180 && (lat!==0 || lon!==0);
}
async function fetchPoints() {
  const points = {};
  for (let i=0;i<places.length;i+=40) {
    const batch = places.slice(i,i+40);
    const page = cache && cache + "." + i;
    const ids = batch.map(p=>p.wikidata);
    const cached = page && existsSync(page) && JSON.parse(readFileSync(page));
    const {entities} = cached && ids.every(id=>cached.entities[id]) ? cached : await query('www.wikidata.org',{action:'wbgetentities',props:'claims',ids:ids.join('|')}).catch(()=>({entities:{}}));
    if (page && Object.keys(entities).length) writeFileSync(page,JSON.stringify({entities}));
    for (const {wikidata:id} of batch) {
      const claims = entities[id]?.claims?.P625 ?? [];
      for (const rank of ['preferred','normal']) {
        const point = claims.filter(c=>c.rank===rank).map(c=>c.mainsnak.datavalue?.value)
          .find(v=>v?.globe?.endsWith('/Q2') && valid(v.latitude,v.longitude));
        if (point) { points[id]=[point.latitude,point.longitude,'Wikidata P625']; break; }
      }
    }
    console.log('P625',Object.keys(points).length);
  }
  for (const host of ['en.wikipedia.org','fr.wikipedia.org']) {
    const missing = places.filter(p=>!points[p.wikidata] && new URL(p.reference).hostname===host);
    for (let i=0;i<missing.length;i+=40) {
      const batch = missing.slice(i,i+40);
      const pageId = p=>new URL(p.reference).searchParams.get('curid');
      const data = await query(host,{action:'query',prop:'coordinates',colimit:'max',pageids:batch.map(pageId).join('|')});
      for (const p of batch) {
        const c = data.query.pages[pageId(p)]?.coordinates?.[0];
        if (c && valid(c.lat,c.lon)) points[p.wikidata]=[c.lat,c.lon,'Wikipedia coordinates'];
        else console.log('No public point',p.en);
      }
    }
  }
  return points;
}
const cache = process.env.TRAVEL_POINTS;
const points = cache && process.argv.includes('--cached') ? JSON.parse(readFileSync(cache)) : await fetchPoints();
if (cache) writeFileSync(cache,JSON.stringify(points));



const countries = {EG:['Egypt','مصر'],DZ:['Algeria','الجزائر'],IN:['India','الهند'],BD:['Bangladesh','بنغلاديش']};
for (const p of places) {
  const hub = pack.hubs[p.hub];
  [p.countryEn,p.countryAr] = countries[p.hub.slice(0,2)];
  [p.cityEn,p.cityAr] = p.hub !== 'EG-CAI' ? [hub.en,hub.ar] :
    /Giza|Dahshur|Djoser/.test(p.en) ? ['Giza','الجيزة'] : ['Cairo','القاهرة'];
  const name = p.en.replace(/, (Dhaka|Chittagong|Delhi|New Delhi|Jaipur|Kolkata)$/,'');
  p.mapsQuery = [name,p.cityEn,p.countryEn].join(', ');
  [p.articleLatitude,p.articleLongitude,p.coordinateSource] = points[p.wikidata] ?? [null,null,null];
}
const rad = deg => deg*Math.PI/180;
function transfer(a,b) {
  if (!a.coordinateSource || !b.coordinateSource) return {
    transitMode:'unknown',transitMinutes:30,transitDistanceKm:null,
    transitNoteEn:'Allow 30 min and check the route.',transitNoteAr:'خصّصي ٣٠ دقيقة وتحققي من الطريق.'
  };
  const h = Math.sin(rad(b.articleLatitude-a.articleLatitude)/2)**2 +
    Math.cos(rad(a.articleLatitude))*Math.cos(rad(b.articleLatitude))*
    Math.sin(rad(b.articleLongitude-a.articleLongitude)/2)**2;
  const km = Math.round(2*6371*Math.asin(Math.sqrt(Math.min(1,h)))*1.25*10)/10;
  const walk = km<1.2;
  const min = walk ? Math.max(1,Math.round(km/4.5*60)) : Math.max(5,Math.min(90,Math.round(km/22*60+6)));
  const capped = !walk && km/22*60+6>90;
  return {
    transitDistanceKm:km,transitMinutes:min,transitMode:walk?'walk':'drive',
    transitNoteEn:(walk?'Walk':'Drive')+' ~'+km+' km · ~'+min+(capped?'+ min · Check route':' min'),
    transitNoteAr:(walk?'مشي':'بالسيارة')+' ~'+km+' كم · ~'+min+(capped?' د أو أكثر · تحققي من الطريق':' د تقريبًا')
  };
}
const clock = n => [Math.floor(n/60),n%60].map(v=>String(v).padStart(2,'0')).join(':');
for (const trip of pack.trips) {
  trip.cover = pack.places[trip.schedule[0].stopIds[0]].photo;
  for (const day of trip.schedule) {
    let cursor = 540;
    day.stopSchedule = day.stopIds.map((stopId,i,ids)=>{
      const p = pack.places[stopId];
      const leg = i ? transfer(pack.places[ids[i-1]],p) : {transitNoteAr:'',transitNoteEn:''};
      const startMin = i ? cursor + leg.transitMinutes + 5 : cursor;
      const durationMin = p.visitBudgetMin;
      const endMin = cursor = startMin + durationMin;
      assert.ok(endMin<1440 && durationMin>0);
      return {stopId,timeRange:clock(startMin)+'–'+clock(endMin),startMin,endMin,durationMin,...leg};
    });
    day.timeRange = '09:00–'+clock(cursor);
    day.activityMinutesOnly = day.stopSchedule.reduce((sum,s)=>sum+s.durationMin,0);
  }
}
assert.ok(places.filter(p=>valid(p.articleLatitude,p.articleLongitude)).length>=150);
writeFileSync(file,JSON.stringify(pack,null,2)+'\n');
console.log('Coordinates',Object.keys(points).length);
