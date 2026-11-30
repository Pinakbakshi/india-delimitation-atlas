const SEATS_URL = './data/seats.json';
const STATES_URL = './data/india-states.geojson';
const $ = id => document.getElementById(id);
let data, stateGeo, map, selected = null, scenario = 'current', simulatedGeo = null, simulationBusy = false;
const simulationCache = new Map();
const colors = {current:'#73e9ff',proposal:'#ff6bc8',population:'#a78bfa'};
const normalize = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/&/g,'and').replace(/[^a-z0-9]/g,'');
const aliases = new Map([
  ['nctofdelhi','delhi'],['nationalcapitalterritoryofdelhi','delhi'],
  ['andamanandnicobarislands','andamanandnicobarislands'],
  ['dadraandnagarhavelianddamananddiu','dadraandnagarhavelianddamananddiu'],
  ['jammuandkashmir','jammuandkashmir']
]);
const canonical = s => aliases.get(normalize(s)) || normalize(s);
const findUnit = name => {
  const key = canonical(name);
  return data?.units.find(u => canonical(u.name) === key) ||
    data?.units.find(u => canonical(u.name).startsWith(key) || key.startsWith(canonical(u.name)));
};
const num = n => Number(n).toLocaleString('en-IN');
function stateName(f) {
  const p=f?.properties||{};
  return p.shapeName||p.ST_NM||p.NAME_1||p.NAME||p.name||p.state||p.State||p.STATE||'';
}
function pcName(f) {
  const p=f?.properties||{};
  return p.PC_NAME||p.PC_NAME_E||p.pc_name||p.NAME||p.name||p.PC||'Parliamentary constituency';
}
function setStatus(message){const el=$('data-status');if(el)el.textContent=message;}
function requestJSON(url) {
  return fetch(url,{mode:'cors'}).then(response=>{
    if(!response.ok) throw new Error('HTTP '+response.status+' loading '+url);
    return response.json();
  });
}
// Spherical polygon area (km²); avoids making the entire map depend on Turf.js.
function ringArea(ring) {
  if(!Array.isArray(ring)||ring.length<3)return 0;
  const R=6371, rad=Math.PI/180; let sum=0;
  for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length];
    sum+=(b[0]-a[0])*rad*(2+Math.sin(a[1]*rad)+Math.sin(b[1]*rad));
  }
  return Math.abs(sum*R*R/2);
}
function geometryAreaKm2(geometry) {
  if(!geometry)return 0;
  const polygons=geometry.type==='Polygon'?[geometry.coordinates]:
    geometry.type==='MultiPolygon'?geometry.coordinates:[];
  return polygons.reduce((total,poly)=>total+Math.max(0,ringArea(poly[0])-poly.slice(1).reduce((s,r)=>s+ringArea(r),0)),0);
}
function featureBounds(feature) {
  const coords=[];
  const walk=v=>{if(!Array.isArray(v))return;if(typeof v[0]==='number'&&typeof v[1]==='number')coords.push(v);else v.forEach(walk);};
  walk(feature?.geometry?.coordinates);
  if(!coords.length)return null;
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const [x,y] of coords){if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y;}
  return [[minX,minY],[maxX,maxY]];
}
function fitFeature(feature,maxZoom=7) {
  const bounds=featureBounds(feature);
  if(bounds&&map)map.fitBounds(bounds,{padding:65,duration:850,maxZoom});
}
function stateColorExpression(){
  if(scenario==='proposal')return ['step',['coalesce',['get','__deltaCurrent'],0],'#17233b',1,'#6d315b',10,'#b84487',25,'#ff8acb'];
  if(scenario==='population')return ['interpolate',['linear'],['coalesce',['get','__deltaModel'],0],-16,'#ff70c8',-8,'#b94b91',-1,'#71365f',0,'#17233b',1,'#59428c',8,'#8769d5',17,'#b9a0ff'];
  return ['interpolate',['linear'],['coalesce',['get','__seats'],0],0,'#12243c',10,'#183b57',30,'#23647a',60,'#4ab5c5',140,'#8beeff'];
}
function updateStatePaint(){
  if(!map?.getLayer('states-fill'))return;
  const densityOn=$('density-toggle')?.checked;
  const color=densityOn
    ? ['interpolate',['linear'],['coalesce',['get','__density'],0],0,'#142642',100,'#214d69',300,'#8b397f',700,'#f15da9',1200,'#ff8cce']
    : stateColorExpression();
  map.setPaintProperty('states-fill','fill-color',color);
  map.setPaintProperty('states-fill','fill-opacity',densityOn?0.68:0.88);
}
function syncLayerControls(){
  if(!map)return;
  const visible=(id,on)=>{if(map.getLayer(id))map.setLayoutProperty(id,'visibility',on?'visible':'none');};
  visible('sim-line',$('pc-toggle').checked);
  ['states-fill','states-line','states-label'].forEach(id=>visible(id,$('state-toggle').checked));
  visible('sim-label',$('district-toggle').checked);
  updateStatePaint();
}
function addStateLayer(){
  map.addSource('states',{type:'geojson',data:stateGeo});
  map.addLayer({id:'states-fill',type:'fill',source:'states',paint:{'fill-color':'#183b57','fill-opacity':0.88,'fill-outline-color':'#6f91b7'}});
  map.addLayer({id:'states-line',type:'line',source:'states',paint:{'line-color':colors.current,'line-width':1.2,'line-opacity':0.95}});
  map.addLayer({id:'states-label',type:'symbol',source:'states',layout:{
    'text-field':['coalesce',['get','__mapLabel'],['get','shapeName'],['get','ST_NM'],['get','NAME_1'],['get','name']],
    'text-font':['Open Sans Semibold','Arial Unicode MS Bold'],'text-size':['interpolate',['linear'],['zoom'],3,9,6,12],'text-allow-overlap':false
  },paint:{'text-color':'#e4f5ff','text-halo-color':'#07101f','text-halo-width':1.5}});
  map.on('click','states-fill',e=>{const feature=e.features?.[0];if(feature)selectRegion(stateName(feature),'STATE');});
  map.on('mouseenter','states-fill',()=>map.getCanvas().style.cursor='pointer');
  map.on('mouseleave','states-fill',()=>map.getCanvas().style.cursor='');
}

// Reproducible geometric simulation. This intentionally does not consume DataMeet or
// pretend to reproduce official constituency lines. State polygons are the clipping mask.
function seededRandom(seed){
  let value=seed>>>0;
  return ()=>{value=(value*1664525+1013904223)>>>0;return value/4294967296;};
}
function featureArea(feature){return Math.max(1,geometryAreaKm2(feature.geometry));}
function pointInState(lon,lat,feature){
  return turf.booleanPointInPolygon(turf.point([lon,lat]),feature,{ignoreBoundary:true});
}
function sampleSites(stateFeature,count,seed){
  const bounds=featureBounds(stateFeature);if(!bounds)return [];
  const [[minX,minY],[maxX,maxY]]=bounds,rand=seededRandom(seed);
  const sites=[],maxAttempts=Math.max(5000,count*1200);
  for(let attempt=0;attempt<maxAttempts&&sites.length<count;attempt++){
    const x=minX+rand()*(maxX-minX),y=minY+rand()*(maxY-minY);
    if(pointInState(x,y,stateFeature))sites.push([x,y]);
  }
  if(!sites.length)return [];
  // Seed additional points near existing valid sites if a narrow/fragmented outline
  // makes rejection sampling inefficient.
  while(sites.length<count){
    const base=sites[Math.floor(rand()*sites.length)];
    const x=Math.max(minX,Math.min(maxX,base[0]+(rand()-.5)*(maxX-minX)*.24));
    const y=Math.max(minY,Math.min(maxY,base[1]+(rand()-.5)*(maxY-minY)*.24));
    if(pointInState(x,y,stateFeature))sites.push([x,y]);
    else if(sites.length<count&&sites.length<2)break;
  }
  return sites;
}
function hsl(h,s,l){return 'hsl('+h+', '+s+'%, '+l+'%)';}
function buildScenarioGeo(which){
  if(simulationCache.has(which))return simulationCache.get(which);
  if(!window.d3?.Delaunay||!window.turf)throw new Error('Geospatial simulation libraries did not load.');
  const features=[],missing=[];
  for(const unit of data.units){
    const state=stateGeo.features.find(f=>canonical(stateName(f))===canonical(unit.name));
    if(!state){missing.push(unit.name);continue;}
    const seats=unit[which],bounds=featureBounds(state);
    if(!bounds||!seats)continue;
    const seed=(unit.name.split('').reduce((a,c)=>a+c.charCodeAt(0),2166136261) ^ (which==='current'?543:which==='proposal'?824:821))>>>0;
    const sites=sampleSites(state,seats,seed);
    if(!sites.length){missing.push(unit.name);continue;}
    const [[minX,minY],[maxX,maxY]]=bounds;
    const delaunay=d3.Delaunay.from(sites);
    const voronoi=delaunay.voronoi([minX-0.05,minY-0.05,maxX+0.05,maxY+0.05]);
    for(let i=0;i<sites.length;i++){
      const ring=voronoi.cellPolygon(i);
      if(!ring||ring.length<4)continue;
      let clipped;
      try{
        const cell=turf.polygon([ring]);
        clipped=turf.intersect(turf.featureCollection([cell,state]));
      }catch(error){continue;}
      if(!clipped?.geometry)continue;
      const id=String(i+1).padStart(3,'0');
      features.push({
        type:'Feature',geometry:clipped.geometry,
        properties:{
          sim_id:unit.name.toUpperCase().replace(/[^A-Z]/g,'').slice(0,4)+'-'+id,
          state:unit.name,seat_no:i+1,seats,model:which,
          __fill:hsl((seed+i*29)%360,42,27+(i%4)*3),
          __basis:which==='population'?'State-level population allocation; geographic cell proxy':'State seat allocation; geographic cell proxy'
        }
      });
    }
  }
  const collection={type:'FeatureCollection',features};
  collection.missing=missing;
  simulationCache.set(which,collection);
  return collection;
}
function showConstituency(feature){
  const p=feature?.properties||{};
  $('region-name').textContent=p.sim_id||'Simulated constituency';
  $('region-type').textContent='SIMULATED PC';
  $('region-desc').textContent=p.state+' · Constituency '+p.seat_no+' of '+p.seats+' in this scenario. Generated from a geometric Voronoi partition clipped to the bundled state outline; it is not an official boundary or a population-balanced constituency.';
  $('metric-seats').textContent=p.seats;
  $('metric-seat-delta').textContent=p.model==='current'?'Synthetic geometry · current seat count':(p.model==='proposal'?'50% expansion scenario':'Population-scaled allocation scenario');
  $('metric-pop').textContent='—';
  $('metric-ratio').textContent='—';
  $('metric-change').textContent='—';
  $('metric-change').style.color='var(--text)';
}
async function loadOptionalBoundaries(){
  // No third-party constituency-boundary service is used. Generate all three
  // constituency layers from the repository's bundled state/UT outlines.
  await renderConstituencies();
}
async function renderConstituencies(){
  if(!map||!stateGeo||!data||simulationBusy)return;
  simulationBusy=true;
  setStatus('GENERATING '+scenario.toUpperCase()+' CONSTITUENCY GEOMETRY');
  try{
    const collection=buildScenarioGeo(scenario);
    simulatedGeo=collection;
    if(!map.getSource('simulated'))map.addSource('simulated',{type:'geojson',data:collection});
    else map.getSource('simulated').setData(collection);
    if(!map.getLayer('sim-fill')){
      map.addLayer({id:'sim-fill',type:'fill',source:'simulated',paint:{'fill-color':['get','__fill'],'fill-opacity':0.42}});
      map.addLayer({id:'sim-line',type:'line',source:'simulated',paint:{
        'line-color':scenario==='current'?colors.current:scenario==='proposal'?colors.proposal:colors.population,
        'line-width':['interpolate',['linear'],['zoom'],3,0.55,6,1.05,9,1.65],
        'line-opacity':0.95
      }});
      map.addLayer({id:'sim-label',type:'symbol',source:'simulated',layout:{
        'visibility':$('district-toggle').checked?'visible':'none',
        'text-field':['get','sim_id'],'text-font':['Open Sans Semibold','Arial Unicode MS Bold'],
        'text-size':['interpolate',['linear'],['zoom'],4,0,5.5,8,7,10],
        'text-allow-overlap':false,'symbol-placement':'point'
      },paint:{'text-color':'#f3f6ff','text-halo-color':'#080d1b','text-halo-width':1.2}});
      map.on('click','sim-fill',e=>{const feature=e.features?.[0];if(feature)showConstituency(feature);});
      map.on('mouseenter','sim-fill',()=>map.getCanvas().style.cursor='pointer');
      map.on('mouseleave','sim-fill',()=>map.getCanvas().style.cursor='');
    }else{
      map.setPaintProperty('sim-line','line-color',scenario==='current'?colors.current:scenario==='proposal'?colors.proposal:colors.population);
    }
    map.setLayoutProperty('sim-line','visibility',$('pc-toggle').checked?'visible':'none');
    map.setLayoutProperty('sim-label','visibility',$('district-toggle').checked?'visible':'none');
    const count=collection.features.length;
    setStatus('SIMULATION READY · '+num(count)+' CELLS'+(collection.missing.length?' · '+collection.missing.length+' OUTLINES UNMATCHED':''));
    if(collection.missing.length)console.warn('States without simulation geometry:',collection.missing);
  }catch(error){
    console.error('Constituency simulation failed:',error);
    setStatus('SIMULATION ERROR · '+error.message);
  }finally{simulationBusy=false;}
}
function applyScenario(){
  if(!map?.getLayer('states-fill')||!data)return;
  const color=colors[scenario];
  map.setPaintProperty('states-line','line-color',color);
  map.setPaintProperty('states-line','line-width',scenario==='current'?1.15:1.8);
  
  const labels={current:'CURRENT · 543 SIMULATED CONSTITUENCIES',proposal:'50% EXPANSION · 824 SIMULATED CONSTITUENCIES',population:'POPULATION MODEL · 821 SIMULATED CONSTITUENCIES'};
  $('map-mode-label').textContent=labels[scenario];
  $('map-legend').innerHTML=scenario==='current'
    ? '<span class="legend-swatch cyan"></span> Current seat allocation'
    : scenario==='proposal'
      ? '<span class="legend-swatch pink"></span> Additional seats vs current'
      : '<span class="legend-swatch pink"></span> Fewer than proposal <span class="legend-swatch violet"></span> More than proposal';
  document.querySelectorAll('.scenario').forEach(button=>button.classList.toggle('active',button.dataset.scenario===scenario));
  if(stateGeo){
    const matched=new Set();
    const features=stateGeo.features.map(feature=>{
      const unit=findUnit(stateName(feature));
      if(unit)matched.add(unit.name);
      const seats=unit?unit[scenario]:0;
      feature.properties=feature.properties||{};
      Object.assign(feature.properties,{
        __seats:seats,
        __deltaCurrent:unit?unit[scenario]-unit.current:0,
        __deltaModel:unit?unit.population-unit.proposal:0,
        __population2027m:unit?unit.population2027m:0,
        __density:unit?unit.population2027m*1000000/Math.max(1,geometryAreaKm2(feature.geometry)):0,
        __mapLabel:unit?unit.name+' · '+seats+' seats':stateName(feature)
      });
      return feature;
    });
    map.getSource('states').setData({type:'FeatureCollection',features});
    const unmatched=data.units.filter(unit=>!matched.has(unit.name));
    if(unmatched.length)console.warn('Seat rows without matching map geometry:',unmatched.map(unit=>unit.name));
    setStatus('MAP READY · '+matched.size+'/36 STATE/UT MATCHES');
  }
  updateStatePaint();
  renderConstituencies();
  renderTable();
  renderSelection();
}
function renderAnalysisGraph(){
  const target=$('analysis-graph');if(!target||!data)return;
  const ranked=[...data.units].map(unit=>({...unit,delta:unit.population-unit.proposal}))
    .sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)).slice(0,12);
  const max=Math.max(1,...ranked.map(unit=>Math.abs(unit.delta)));
  target.innerHTML=ranked.map(unit=>{
    const width=Math.abs(unit.delta)/max*46,left=unit.delta>=0?50:50-width,cls=unit.delta>=0?'gain':'loss';
    return '<div class="analysis-row"><span class="analysis-name">'+unit.name+'</span><div class="analysis-track"><span class="analysis-zero"></span><span class="analysis-bar '+cls+'" style="left:'+left+'%;width:'+width+'%"></span></div><b class="analysis-value '+cls+'">'+(unit.delta>0?'+':'')+unit.delta+'</b></div>';
  }).join('');
  $('analysis-summary').textContent='Largest differences between the population-scaled model and the 50% proposal · seats';
}
function selectRegion(name,type='STATE'){
  selected=findUnit(name);
  if(!selected){$('region-name').textContent=name;$('region-type').textContent=type;$('region-desc').textContent='This geometry has no matching state-level seat allocation row.';return;}
  renderSelection();
  document.querySelectorAll('#seat-table tr').forEach(row=>row.classList.toggle('selected',row.dataset.name===selected.name));
}
function renderSelection(){
  if(!data)return;
  const unit=selected,seats=unit?unit[scenario]:data.scenarios[scenario].total;
  const label=scenario==='current'?'Current allocation':scenario==='proposal'?'Proposed 50% increase':'Population-scaled comparison';
  $('region-name').textContent=unit?unit.name:'India';$('region-type').textContent=unit?'STATE / UT':'NATIONAL';
  $('region-desc').textContent=unit?label+'. Population is an approximate reverse-derivation from PRS rounded representation percentages; seat allocations are transcribed from its table.':'Select a state or constituency on the map to inspect its representation.';
  $('metric-seats').textContent=num(seats);
  $('metric-seat-delta').textContent=unit?`${seats-unit.current>=0?'+':''}${seats-unit.current} vs current`:label;
  $('metric-pop').textContent=unit?`~${unit.population2027m}M`:'1,436M';
  $('metric-ratio').textContent=unit?(seats/unit.population2027m).toFixed(2):'0.57';
  $('metric-change').textContent=unit?`${seats-unit.current>=0?'+':''}${seats-unit.current}`:'—';
  $('metric-change').style.color=unit&&seats>=unit.current?'var(--cyan)':'var(--pink)';
  const values=unit?[unit.current,unit.proposal,unit.population]:[543,824,821],max=Math.max(...values);
  $('comparison').innerHTML=values.map((value,index)=>'<div class="compare-row"><span>'+['Current','+50% proposal','2027 population'][index]+'</span><div class="bar-track"><div class="bar-fill" style="width:'+(value/max*100)+'%;background:'+[colors.current,colors.proposal,colors.population][index]+'"></div></div><b>'+value+'</b></div>').join('');
}
function renderTable(){
  if(!data)return;
  const q=normalize($('table-filter').value);
  const rows=data.units.filter(unit=>normalize(unit.name).includes(q));
  $('seat-table').innerHTML=rows.map(unit=>'<tr data-name="'+unit.name+'" class="'+(selected?.name===unit.name?'selected':'')+'"><td>'+unit.name+'</td><td>'+unit.current+'</td><td>'+unit.proposal+'</td><td>'+unit.population+'</td></tr>').join('');
  document.querySelectorAll('#seat-table tr').forEach(row=>row.addEventListener('click',()=>{
    selectRegion(row.dataset.name);
    const feature=stateGeo?.features.find(item=>findUnit(stateName(item))?.name===row.dataset.name);
    if(feature)fitFeature(feature,6.7);
  }));
}
async function runSearch(){
  const query=$('search').value.trim();if(!query)return;
  const unit=findUnit(query);
  if(unit){
    selectRegion(unit.name);
    const feature=stateGeo?.features.find(item=>findUnit(stateName(item))?.name===unit.name);
    if(feature)fitFeature(feature,7);
    $('search-results').innerHTML='';return;
  }
  const box=$('search-results');box.innerHTML='<div class="search-result">Searching…</div>';
  try{
    const results=await requestJSON('https://nominatim.openstreetmap.org/search?format=json&country=India&limit=5&q='+encodeURIComponent(query));
    box.innerHTML='';
    if(!results.length){box.textContent='No places found.';return;}
    results.forEach(result=>{
      const button=document.createElement('button');button.className='search-result';button.textContent=result.display_name;
      button.addEventListener('click',()=>{map.flyTo({center:[Number(result.lon),Number(result.lat)],zoom:10,duration:1000});box.innerHTML='';});
      box.appendChild(button);
    });
  }catch(error){box.textContent='Place search is temporarily unavailable.';console.warn(error);}
}
function downloadCSV(){
  if(!data)return;
  const head='State/UT,Current,50% proposal,2027 population-scaled\n';
  const rows=data.units.map(unit=>[unit.name,unit.current,unit.proposal,unit.population].map(value=>'"'+String(value).replaceAll('"','""')+'"').join(',')).join('\n');
  const blob=new Blob([head+rows],{type:'text/csv'}),url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download='india-delimitation-seat-scenarios.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function initMap(){
  if(!window.maplibregl){setStatus('MAP LIBRARY FAILED TO LOAD');$('map').innerHTML='<div class="map-error">The map library could not load. Check your connection and refresh.</div>';return;}
  map=new maplibregl.Map({container:'map',style:'https://tiles.openfreemap.org/styles/dark',center:[82.5,22.8],zoom:3.55,pitch:0,bearing:0,antialias:true,projection:'mercator',maxPitch:60,attributionControl:true});
  map.addControl(new maplibregl.NavigationControl({showCompass:true,showZoom:false}),'bottom-right');
  map.on('error',event=>{console.warn('MapLibre error:',event.error||event);});
  map.on('load',async()=>{
    try{
      stateGeo=await requestJSON(STATES_URL);
      if(!stateGeo?.features?.length)throw new Error('State GeoJSON has no features');
      addStateLayer();
      applyScenario();syncLayerControls();
    }catch(error){
      console.error('Map initialisation failed:',error);setStatus('MAP DATA ERROR');
      $('map').insertAdjacentHTML('beforeend','<div class="map-error">State boundaries could not be loaded. Please refresh or try again later.</div>');
    }
  });
  map.on('mousemove',event=>{$('map-coords').textContent=event.lngLat.lat.toFixed(3)+'° N / '+event.lngLat.lng.toFixed(3)+'° E';});
}
async function boot(){
  try{
    data=await requestJSON(SEATS_URL);
    if(!Array.isArray(data.units)||!data.scenarios)throw new Error('Seat data format is invalid');
    renderTable();renderAnalysisGraph();renderSelection();setStatus('SEAT DATA READY');initMap();
  }catch(error){setStatus('DATA LOAD ERROR');console.error('Atlas startup failed:',error);$('map').innerHTML='<div class="map-error">Atlas data could not load. Refresh the page or check the deployment.</div>';}
}
document.querySelectorAll('.scenario').forEach(button=>button.addEventListener('click',()=>{
  scenario=button.dataset.scenario;if(!data)return;
  if(map?.getLayer('states-fill'))applyScenario();
  else document.querySelectorAll('.scenario').forEach(item=>item.classList.toggle('active',item===button));
}));
['pc-toggle','state-toggle','district-toggle','density-toggle'].forEach(id=>$(id).addEventListener('change',syncLayerControls));
$('search-btn').addEventListener('click',runSearch);
$('search').addEventListener('keydown',event=>{if(event.key==='Enter')runSearch();});
$('table-filter').addEventListener('input',renderTable);
$('download-csv').addEventListener('click',downloadCSV);
$('zoom-in').addEventListener('click',()=>map?.zoomIn());
$('zoom-out').addEventListener('click',()=>map?.zoomOut());
$('reset-view').addEventListener('click',()=>map?.flyTo({center:[82.5,22.8],zoom:3.55,pitch:0,bearing:0,duration:850}));
$('tilt-btn').addEventListener('click',()=>map?.easeTo({pitch:map.getPitch()>10?0:45,duration:650}));
boot();
