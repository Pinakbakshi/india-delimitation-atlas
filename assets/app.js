const SEATS_URL = './data/seats.json';
const STATES_URL = 'https://static.geodataviewer.com/datasets/india-states.geojson';
const PC_URL = 'https://raw.githubusercontent.com/datameet/maps/master/website/docs/data/geojson/pc_14.geojson';
const AC_URL = 'https://raw.githubusercontent.com/datameet/maps/master/website/docs/data/geojson/ac.geojson';
const $ = (id) => document.getElementById(id);
let data, stateGeo, pcGeo, acGeo, map, selected = null, scenario = 'current', pcLayerReady = false; const simulationCache = {};
const colors = {current:'#73e9ff',proposal:'#ff6bc8',population:'#a78bfa'};
const normalize = s => (s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/&/g,'and').replace(/[^a-z0-9]/g,'');
const findUnit = name => data.units.find(u => normalize(u.name)===normalize(name) || normalize(u.name).includes(normalize(name)) || normalize(name).includes(normalize(u.name)));
const num = n => Number(n).toLocaleString('en-IN');
const compact = n => n==null?'—':(n>=1000000?(n/1000000).toFixed(1)+'M':n>=1000?(n/1000).toFixed(0)+'K':String(n));
function stateName(f){const p=f.properties||{};return p.shapeName||p.ST_NM||p.NAME_1||p.NAME||p.name||p.state||p.State||''}
function pcName(f){const p=f.properties||{};return p.PC_NAME||p.PC_NAME_E||p.pc_name||p.NAME||p.name||p.PC||'Parliamentary constituency'}
function setStatus(t){$('data-status').textContent=t}
function stateColorExpression(){
  if(scenario==='proposal') return ['step',['coalesce',['get','__deltaCurrent'],0],'#17233b',1,'#6d315b',10,'#b84487',25,'#ff8acb'];
  if(scenario==='population') return ['interpolate',['linear'],['coalesce',['get','__deltaModel'],0],-16,'#ff70c8',-8,'#b94b91',-1,'#71365f',0,'#17233b',1,'#59428c',8,'#8769d5',17,'#b9a0ff'];
  return ['interpolate',['linear'],['coalesce',['get','__seats'],0],0,'#12243c',10,'#183b57',30,'#23647a',60,'#4ab5c5',140,'#8beeff'];
}
function updateStatePaint(){
  if(!map||!map.getLayer('states-fill'))return;
  const densityOn=$('density-toggle').checked;
  map.setPaintProperty('states-fill','fill-extrusion-color',densityOn
    ? ['interpolate',['linear'],['coalesce',['get','__density'],0],0,'#142642',100,'#214d69',300,'#8b397f',700,'#f15da9',1200,'#ff8cce']
    : stateColorExpression());
  map.setPaintProperty('states-fill','fill-extrusion-opacity',densityOn?0.58:0.94);
  map.setPaintProperty('scenario-choropleth','fill-color',densityOn
    ? ['interpolate',['linear'],['coalesce',['get','__density'],0],0,'#142642',100,'#214d69',300,'#8b397f',700,'#f15da9',1200,'#ff8cce']
    : stateColorExpression());
  map.setPaintProperty('scenario-choropleth','fill-opacity',densityOn?0.35:(scenario==='current'?0.42:0.78));
  map.setPaintProperty('states-fill','fill-extrusion-height',['interpolate',['linear'],['coalesce',['get','__seats'],0],0,180,20,650,60,1500,100,2600,150,4200]);
}
function syncLayerControls(){
  if(!map)return;
  const visible=(id,on)=>{if(map.getLayer(id))map.setLayoutProperty(id,'visibility',on?'visible':'none')};
  const pcOn=$('pc-toggle').checked;
  const statesOn=$('state-toggle').checked;
  const acOn=$('district-toggle').checked;
  visible('pc-line',pcOn);
  ['states-fill','scenario-choropleth','states-line','states-label'].forEach(id=>visible(id,statesOn));
  visible('ac-line',acOn);
  updateStatePaint();
}
function mapStyle(){return 'https://tiles.openfreemap.org/styles/dark'}
function initMap(){map=new maplibregl.Map({container:'map',style:mapStyle(),center:[82.5,22.8],zoom:3.55,pitch:48,bearing:-8,antialias:true,projection:'globe',maxPitch:75});map.addControl(new maplibregl.NavigationControl({showCompass:true,showZoom:false}),'bottom-right');map.on('load',async()=>{try{stateGeo=await (await fetch(STATES_URL)).json();addStateLayer();setStatus('STATE GEOMETRY READY');}catch(e){setStatus('STATE GEOMETRY UNAVAILABLE');console.error(e)}try{pcGeo=await (await fetch(PC_URL)).json();addPcLayer();pcLayerReady=true;setStatus('STATE + CONSTITUENCY DATA READY');}catch(e){console.warn('PC boundary data unavailable',e);setStatus('STATE DATA READY · PC LAYER UNAVAILABLE')}try{acGeo=await (await fetch(AC_URL)).json();addDistrictLikeLayer();}catch(e){console.warn('Assembly layer unavailable',e)}addSimulationLayer();applyScenario();syncLayerControls();});map.on('mousemove',e=>{$('map-coords').textContent=`${e.lngLat.lat.toFixed(3)}° N / ${e.lngLat.lng.toFixed(3)}° E`});}
function addStateLayer(){map.addSource('states',{type:'geojson',data:stateGeo});map.addLayer({id:'states-fill',type:'fill-extrusion',source:'states',paint:{'fill-extrusion-color':['interpolate',['linear'],['coalesce',['get','__seats'],10],0,'#12243c',150,'#55306d'],'fill-extrusion-height':['interpolate',['linear'],['coalesce',['get','__seats'],10],0,350,150,4200],'fill-extrusion-base':0,'fill-extrusion-opacity':0.76}});map.addLayer({id:'scenario-choropleth',type:'fill',source:'states',paint:{'fill-color':'#183b57','fill-opacity':0.62}});map.addLayer({id:'states-line',type:'line',source:'states',paint:{'line-color':colors.current,'line-width':1.1,'line-opacity':0.75,'line-blur':0.3}});map.addLayer({id:'states-label',type:'symbol',source:'states',layout:{'text-field':['coalesce',['get','__mapLabel'],['get','shapeName'],['get','ST_NM'],['get','NAME_1']], 'text-font':['Open Sans Semibold','Arial Unicode MS Bold'],'text-size':['interpolate',['linear'],['zoom'],3,9,6,12],'text-allow-overlap':false},paint:{'text-color':'#e4f5ff','text-halo-color':'#07101f','text-halo-width':1.5}});map.on('click','states-fill',e=>{const f=e.features?.[0];if(f)selectRegion(stateName(f),'STATE')});map.on('mouseenter','states-fill',()=>map.getCanvas().style.cursor='pointer');map.on('mouseleave','states-fill',()=>map.getCanvas().style.cursor='')}
function addPcLayer(){map.addSource('pc',{type:'geojson',data:pcGeo});map.addLayer({id:'pc-line',type:'line',source:'pc',paint:{'line-color':colors.current,'line-width':['interpolate',['linear'],['zoom'],3,0.55,6,1.2,9,1.8],'line-opacity':0.82,'line-blur':0.15}});map.on('click','pc-line',e=>{const f=e.features?.[0];if(f){const name=pcName(f);$('region-name').textContent=name;$('region-type').textContent='CONSTITUENCY';$('region-desc').textContent='Historical parliamentary boundary layer from the DataMeet community dataset. The source notes known boundary/name caveats in some states.';}});}
function addDistrictLikeLayer(){map.addSource('ac',{type:'geojson',data:acGeo});map.addLayer({id:'ac-line',type:'line',source:'ac',layout:{visibility:'none'},paint:{'line-color':'#9ba8c8','line-width':0.45,'line-opacity':0.4,'line-dasharray':[2,2]}})}
function addSimulationLayer(){map.addSource('simulated',{type:'geojson',data:{type:'FeatureCollection',features:[]}});map.addLayer({id:'sim-fill',type:'fill',source:'simulated',layout:{visibility:'none'},paint:{'fill-color':scenario==='proposal'?colors.proposal:colors.population,'fill-opacity':0.055}});map.addLayer({id:'sim-line',type:'line',source:'simulated',layout:{visibility:'none'},paint:{'line-color':colors.proposal,'line-width':['interpolate',['linear'],['zoom'],3,0.55,7,1.1,10,1.6],'line-opacity':0.95,'line-blur':0.35}});map.on('click','sim-fill',e=>{const f=e.features?.[0];if(f){selectRegion(f.properties.parent_state,'STATE');$('region-name').textContent=f.properties.sim_name;$('region-type').textContent='SIMULATED CELL';$('region-desc').textContent=`Schematic Voronoi cell inside ${f.properties.parent_state}. It is a visual subdivision only, not an official or population-balanced constituency.`}})}
function seeded(seed){let t=seed>>>0;return()=>{t+=0x6D2B79F5;let x=t;x=Math.imul(x^x>>>15,x|1);x^=x+Math.imul(x^x>>>7,x|61);return ((x^x>>>14)>>>0)/4294967296}}
function makeSimulatedCells(key){if(simulationCache[key])return simulationCache[key];const out=[];let serial=0;for(const sf of stateGeo.features){const state=stateName(sf);const u=findUnit(state);if(!u)continue;const count=u[key];const bbox=turf.bbox(sf);const rand=seeded(normalize(state).split('').reduce((a,c)=>a+c.charCodeAt(0),0)+(key==='proposal'?824:821));const pts=[];let tries=0;while(pts.length<count&&tries<count*1800){tries++;const pt=turf.point([bbox[0]+rand()*(bbox[2]-bbox[0]),bbox[1]+rand()*(bbox[3]-bbox[1])]);if(turf.booleanPointInPolygon(pt,sf))pts.push(pt)}if(pts.length<Math.max(2,Math.floor(count*.85)))continue;try{const vor=turf.voronoi(turf.featureCollection(pts),{bbox});for(const cell of (vor.features||[])){if(!cell)continue;try{const clipped=turf.intersect(turf.featureCollection([cell,sf]));if(clipped){serial++;clipped.properties={sim_name:`${u.name} · Sim ${String(serial).padStart(3,'0')}`,parent_state:u.name,scenario:key,official:false};out.push(clipped)}}catch(_){}}}catch(e){console.warn('Voronoi partition skipped',state,e)}}simulationCache[key]={type:'FeatureCollection',features:out};return simulationCache[key]}
function stateForFeature(f){const p=f.properties||{};return p.ST_NAME||p.ST_NM||p.state||p.State||p.NAME_1||p.shapeName||''}
function applyScenario(){
  if(!map||!map.getLayer('states-line'))return;
  const color=colors[scenario];
  map.setPaintProperty('states-line','line-color',color);
  map.setPaintProperty('states-line','line-width',scenario==='current'?1.15:1.8);
  map.setPaintProperty('states-line','line-opacity',0.95);
  if(map.getLayer('pc-line')){
    map.setPaintProperty('pc-line','line-color',colors.current);
    map.setPaintProperty('pc-line','line-opacity',scenario==='current'?0.86:0.18);
    map.setPaintProperty('pc-line','line-dasharray',scenario==='current'?[1,0]:[2,2]);
  }
  // Alternative models are state-allocation scenarios, not official constituency maps.
  if(map.getLayer('sim-fill'))map.setLayoutProperty('sim-fill','visibility','none');
  if(map.getLayer('sim-line'))map.setLayoutProperty('sim-line','visibility','none');
  const label={current:'CURRENT · SEATS BY STATE',proposal:'50% EXPANSION · ADDITIONAL SEATS',population:'2027 POPULATION · CHANGE VS PROPOSAL'};
  $('map-mode-label').textContent=label[scenario];
  $('map-legend').innerHTML=scenario==='current'
    ? '<span class="legend-swatch cyan"></span> More current seats'
    : scenario==='proposal'
      ? '<span class="legend-swatch pink"></span> More seats added vs current'
      : '<span class="legend-swatch pink"></span> Fewer than proposal <span class="legend-swatch violet"></span> More than proposal';
  document.querySelectorAll('.scenario').forEach(b=>b.classList.toggle('active',b.dataset.scenario===scenario));
  if(stateGeo){
    const units=stateGeo.features.map(f=>{
      const u=findUnit(stateName(f));
      const seats=u?u[scenario]:0;
      f.properties.__seats=seats;
      f.properties.__deltaCurrent=u?u[scenario]-u.current:0;
      f.properties.__deltaModel=u?u.population-u.proposal:0;
      f.properties.__population2027m=u?u.population2027m:0;
      f.properties.__density=u?u.population2027m*1000000/(turf.area(f)/1000000):0;
      f.properties.__representationPct=u?u.representationPct:0;
      f.properties.__mapLabel=u?u.name+' · '+seats+' seats':stateName(f);
      return f;
    });
    map.getSource('states').setData({...stateGeo,features:units});
  }
  updateStatePaint();
  renderTable();
  renderSelection();
}
function renderAnalysisGraph(){
  const target=$('analysis-graph');
  if(!target||!data)return;
  const ranked=[...data.units]
    .map(u=>({...u,delta:u.population-u.proposal}))
    .sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta))
    .slice(0,12);
  const max=Math.max(1,...ranked.map(u=>Math.abs(u.delta)));
  target.innerHTML=ranked.map(u=>{
    const width=Math.abs(u.delta)/max*46;
    const left=u.delta>=0?50:50-width;
    const cls=u.delta>=0?'gain':'loss';
    const delta=(u.delta>0?'+':'')+u.delta;
    return '<div class="analysis-row"><span class="analysis-name">'+u.name+'</span><div class="analysis-track"><span class="analysis-zero"></span><span class="analysis-bar '+cls+'" style="left:'+left+'%;width:'+width+'%"></span></div><b class="analysis-value '+cls+'">'+delta+'</b></div>';
  }).join('');
  $('analysis-summary').textContent='Largest differences between the population-scaled model and the 50% proposal · seats';
}

function selectRegion(name,type='STATE'){selected=findUnit(name);if(!selected){$('region-name').textContent=name;$('region-type').textContent=type;$('region-desc').textContent='No matching state-level allocation row was found. The selected geometry may be a constituency or a district.';return}renderSelection();document.querySelectorAll('#seat-table tr').forEach(tr=>tr.classList.toggle('selected',tr.dataset.name===selected.name));}
function renderSelection(){const u=selected;const seats=u?u[scenario]:data.scenarios[scenario].total;const label= scenario==='current'?'Current allocation':scenario==='proposal'?'Proposed 50% increase':'Population-scaled comparison';$('region-name').textContent=u?u.name:'India';$('region-type').textContent=u?'STATE / UT':'NATIONAL';$('region-desc').textContent=u?`${label}. Population is an approximate reverse-derivation from PRS's rounded representation index; seat allocations are transcribed from its table.`:'Select a state or constituency on the map to inspect its representation.';$('metric-seats').textContent=num(seats);$('metric-seat-delta').textContent=u?`${seats-u.current>=0?'+':''}${seats-u.current} vs current`:label;$('metric-pop').textContent=u?`~${u.population2027m}M`:'1,436M';$('metric-ratio').textContent=u?(seats/u.population2027m).toFixed(2):'0.57';$('metric-change').textContent=u?`${seats-u.current>=0?'+':''}${seats-u.current}`:'—';$('metric-change').style.color=u&&seats>=u.current?'var(--cyan)':'var(--pink)';const vals=u?[u.current,u.proposal,u.population]:[543,824,821];const max=Math.max(...vals);$('comparison').innerHTML=vals.map((v,i)=>`<div class="compare-row"><span>${['Current','+50% proposal','2027 population'][i]}</span><div class="bar-track"><div class="bar-fill" style="width:${v/max*100}%;background:${[colors.current,colors.proposal,colors.population][i]};color:${[colors.current,colors.proposal,colors.population][i]}"></div></div><b>${v}</b></div>`).join('')}
function renderTable(){const q=normalize($('table-filter').value);const rows=data.units.filter(u=>normalize(u.name).includes(q));$('seat-table').innerHTML=rows.map(u=>`<tr data-name="${u.name}" class="${selected?.name===u.name?'selected':''}"><td>${u.name}</td><td>${u.current}</td><td>${u.proposal}</td><td>${u.population}</td></tr>`).join('');document.querySelectorAll('#seat-table tr').forEach(tr=>tr.addEventListener('click',()=>{selectRegion(tr.dataset.name);const f=stateGeo?.features.find(f=>normalize(stateName(f))===normalize(tr.dataset.name));if(f){const b=turf.bbox(f);map.fitBounds([[b[0],b[1]],[b[2],b[3]]],{padding:70,duration:1100,maxZoom:6.7})}}))}
function runSearch(){const q=$('search').value.trim();if(!q)return;const u=findUnit(q);if(u){selectRegion(u.name);const f=stateGeo?.features.find(f=>normalize(stateName(f))===normalize(u.name));if(f){const b=turf.bbox(f);map.fitBounds([[b[0],b[1]],[b[2],b[3]]],{padding:80,duration:1100,maxZoom:7})}return}fetch(`https://nominatim.openstreetmap.org/search?format=json&country=India&limit=5&q=${encodeURIComponent(q)}`).then(r=>r.json()).then(results=>{const box=$('search-results');box.innerHTML='';results.forEach(r=>{const b=document.createElement('button');b.className='search-result';b.textContent=r.display_name;b.onclick=()=>{map.flyTo({center:[+r.lon,+r.lat],zoom:10,pitch:55,duration:1300});box.innerHTML=''};box.appendChild(b)})}).catch(()=>{});}
function downloadCSV(){const head='State/UT,Current,50% proposal,2027 population-scaled\n';const rows=data.units.map(u=>[u.name,u.current,u.proposal,u.population].map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([head+rows],{type:'text/csv'}));a.download='india-delimitation-seat-scenarios.csv';a.click();URL.revokeObjectURL(a.href)}
async function boot(){try{data=await(await fetch(SEATS_URL)).json();renderTable();renderAnalysisGraph();initMap();}catch(e){setStatus('DATA LOAD ERROR');console.error(e)}}
document.querySelectorAll('.scenario').forEach(b=>b.addEventListener('click',()=>{scenario=b.dataset.scenario;applyScenario()}));['pc-toggle','state-toggle','district-toggle','density-toggle'].forEach(id=>$(id).addEventListener('change',syncLayerControls));$('search-btn').addEventListener('click',runSearch);$('search').addEventListener('keydown',e=>{if(e.key==='Enter')runSearch()});$('table-filter').addEventListener('input',renderTable);$('download-csv').addEventListener('click',downloadCSV);$('zoom-in').addEventListener('click',()=>map?.zoomIn());$('zoom-out').addEventListener('click',()=>map?.zoomOut());$('reset-view').addEventListener('click',()=>map?.flyTo({center:[82.5,22.8],zoom:3.55,pitch:48,bearing:-8,duration:1000}));$('tilt-btn').addEventListener('click',()=>map?.easeTo({pitch:map.getPitch()>10?0:55,duration:700}));boot();