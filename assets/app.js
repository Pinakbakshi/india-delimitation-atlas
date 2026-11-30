const SEATS_URL = './data/seats.json';
const STATES_URL = 'https://static.geodataviewer.com/datasets/india-states.geojson';
const PC_URL = 'https://raw.githubusercontent.com/datameet/maps/master/website/docs/data/geojson/pc_14.geojson';
const AC_URL = 'https://raw.githubusercontent.com/datameet/maps/master/website/docs/data/geojson/ac.geojson';
const $ = id => document.getElementById(id);
let data, stateGeo, map, selected = null, scenario = 'current';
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
  visible('pc-line',$('pc-toggle').checked);
  ['states-fill','states-line','states-label'].forEach(id=>visible(id,$('state-toggle').checked));
  visible('ac-line',$('district-toggle').checked);
  updateStatePaint();
}
function addStateLayer(){
  map.addSource('states',{type:'geojson',data:stateGeo});
  map.addLayer({id:'states-fill',type:'fill',source:'states',paint:{'fill-color':'#183b57','fill-opacity':0.88,'fill-outline-color':'#6f91b7'}});
  map.addLayer({id:'states-line',type:'line',source:'states',paint:{'line-color':colors.current,'line-width':1.2,'line-opacity':0.95}});
  map.addLayer({id:'states-label',type:'symbol',source:'states',layout:{
    'text-field':['coalesce',['get','__mapLabel'],['get','shapeName'],['get','ST_NM'],['get','NAME_1']],
    'text-font':['Open Sans Semibold','Arial Unicode MS Bold'],'text-size':['interpolate',['linear'],['zoom'],3,9,6,12],'text-allow-overlap':false
  },paint:{'text-color':'#e4f5ff','text-halo-color':'#07101f','text-halo-width':1.5}});
  map.on('click','states-fill',e=>{const feature=e.features?.[0];if(feature)selectRegion(stateName(feature),'STATE');});
  map.on('mouseenter','states-fill',()=>map.getCanvas().style.cursor='pointer');
  map.on('mouseleave','states-fill',()=>map.getCanvas().style.cursor='');
}
async function loadOptionalBoundaries(){
  try{
    const pc=await requestJSON(PC_URL);
    if(pc?.features?.length){
      map.addSource('pc',{type:'geojson',data:pc});
      map.addLayer({id:'pc-line',type:'line',source:'pc',paint:{'line-color':colors.current,'line-width':['interpolate',['linear'],['zoom'],3,0.55,6,1.2,9,1.8],'line-opacity':0.72}});
      map.on('click','pc-line',e=>{const feature=e.features?.[0];if(!feature)return;$('region-name').textContent=pcName(feature);$('region-type').textContent='HISTORICAL CONSTITUENCY';$('region-desc').textContent='Historical DataMeet parliamentary boundary reference. It is not a proposed 2026 delimitation boundary.';});
    }
  }catch(error){console.warn('Parliamentary boundaries unavailable:',error);}
  try{
    const ac=await requestJSON(AC_URL);
    if(ac?.features?.length){
      map.addSource('ac',{type:'geojson',data:ac});
      map.addLayer({id:'ac-line',type:'line',source:'ac',layout:{visibility:'none'},paint:{'line-color':'#9ba8c8','line-width':0.45,'line-opacity':0.4,'line-dasharray':[2,2]}});
    }
  }catch(error){console.warn('Assembly boundaries unavailable:',error);}
}
function applyScenario(){
  if(!map?.getLayer('states-fill')||!data)return;
  const color=colors[scenario];
  map.setPaintProperty('states-line','line-color',color);
  map.setPaintProperty('states-line','line-width',scenario==='current'?1.15:1.8);
  if(map.getLayer('pc-line'))map.setPaintProperty('pc-line','line-opacity',scenario==='current'?0.72:0.16);
  const labels={current:'CURRENT · SEATS BY STATE',proposal:'50% EXPANSION · ADDITIONAL SEATS',population:'2027 POPULATION · CHANGE VS PROPOSAL'};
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
      await loadOptionalBoundaries();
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
