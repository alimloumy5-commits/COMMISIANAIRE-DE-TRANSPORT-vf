(() => {

const trackingMilestones = {
  'EXP-2026-0843': ['Agadir → Rotterdam', 'En transit', 'Algésiras'],
  'EXP-2026-0844': ['Casablanca → Dakar', 'En douane', 'Guerguerat'],
  'EXP-2026-0847': ['Rabat → Marrakech', 'En transit', 'Settat'],
  'EXP-2026-0851': ['Casablanca → Nouakchott', 'En transit', 'Agadir'],
  'EXP-2026-0852': ['Casablanca → Bamako', 'En transit', 'Laâyoune']
};

function shipmentMapPosition(shipment, stops, coords, routedPath) {
  const origin = stops[0], destination = stops.at(-1);
  const location = (place, detail = 'Position estimée') => ({ point: coords[place], place, detail });
  if (shipment.status === 'Livrée') return location(destination, 'Position estimée · lieu de livraison');
  if (['Chargement', 'En chargement'].includes(shipment.status)) return location(origin, 'Position estimée · lieu de chargement');

  const [route, status, place] = trackingMilestones[shipment.ref] || [];
  if (route === shipment.route && (status === shipment.status || shipment.status === 'En retard')) {
    return location(place, shipment.status === 'En douane'
      ? 'Position estimée · passage frontière' : 'Position estimée');
  }
  if (shipment.status === 'En douane' || shipment.status === 'En retard') return null;
  if (shipment.status !== 'En transit') return null;
  if (stops.length > 2) return location(stops[Math.floor((stops.length - 1) / 2)]);
  if (!routedPath || routedPath.length < 3) return null;
  return { point: routedPath[Math.floor(routedPath.length / 2)], place: 'Sur l’itinéraire', detail: 'Position estimée' };
}

initShipmentMap = function () {
 let el=document.querySelector('#trackingMap');if(!el)return;
 if(!window.L){el.innerHTML='<div class="map-fallback">La carte nécessite Internet. <a href="https://www.openstreetmap.org/" target="_blank" rel="noreferrer">Ouvrir OpenStreetMap</a></div>';return}
 if(window.logiflowMap){window.logiflowMap.remove();window.logiflowMap=null}
 let rows=JSON.parse(el.dataset.shipments),coords={
  'Guerguerat':[21.414,-16.954],'Algésiras':[36.132,-5.45],'Laâyoune':[27.1536,-13.2033],
  'Barcelona':[41.3874,2.1686],'Anvers':[51.2194,4.4025],'Toulouse':[43.6047,1.4442],'Meknès':[33.8935,-5.5473],
  'Valence (Espagne)':[39.4699,-0.3763],'El Jadida':[33.2316,-8.5007],'Atar':[20.5197,-13.0543],
  'Ouagadougou':[12.3714,-1.5197],'Saint-Louis (Sénégal)':[16.0333,-16.5],'Béni Mellal':[32.3373,-6.3498],
  'Casablanca':[33.5731,-7.5898],'Rabat':[34.0209,-6.8416],'Kenitra':[34.261,-6.58],'Larache':[35.193,-6.16],'Tanger':[35.7595,-5.834],'Tanger Med':[35.8889,-5.5005],
  'Agadir':[30.4278,-9.5981],'Marrakech':[31.6295,-7.9811],'Settat':[33.001,-7.62],'Laâyoune':[27.1536,-13.2033],'Dakhla':[23.6848,-15.957],'Nouadhibou':[20.94,-17.03],'Nouakchott':[18.0735,-15.9582],'Saint-Louis':[16.0333,-16.5],'Dakar':[14.7167,-17.4677],
  'Algésiras':[36.132,-5.45],'Malaga':[36.7213,-4.4214],'Granada':[37.1773,-3.5986],'Almeria':[36.834,-2.4637],'Valencia':[39.4699,-0.3763],'Tarragona':[41.1189,1.2445],'Barcelone':[41.3874,2.1686],
  'Seville':[37.3891,-5.9845],'Madrid':[40.4168,-3.7038],'Bordeaux':[44.8378,-0.5792],'Paris':[48.8566,2.3522],'Lille':[50.6292,3.0573],'Rotterdam':[51.9244,4.4777],'Bamako':[12.6392,-8.0029],'Fès':[34.0331,-5.0003],'Lyon':[45.764,4.8357],'Milan':[45.4642,9.1900],'Rome':[41.9028,12.4964]
 },corridors={
  'Casablanca → Tanger Med':['Casablanca','Rabat','Kenitra','Larache','Tanger Med'],
  'Agadir → Rotterdam':['Agadir','Marrakech','Casablanca','Rabat','Tanger Med','Algésiras','Seville','Madrid','Bordeaux','Paris','Lille','Rotterdam'],
  'Casablanca → Dakar':['Casablanca','Marrakech','Agadir','Laâyoune','Dakhla','Guerguerat','Nouadhibou','Nouakchott','Saint-Louis','Dakar'],
  'Tanger → Barcelone':['Tanger','Tanger Med','Algésiras','Malaga','Granada','Almeria','Valencia','Tarragona','Barcelone'],
  'Casablanca → Nouakchott':['Casablanca','Marrakech','Agadir','Laâyoune','Dakhla','Guerguerat','Nouadhibou','Nouakchott'],
  'Casablanca → Bamako':['Casablanca','Marrakech','Agadir','Laâyoune','Dakhla','Guerguerat','Nouadhibou','Nouakchott','Bamako'],
  'Tanger → Lyon':['Tanger','Tanger Med','Algésiras','Malaga','Valencia','Barcelone','Lyon'],
  'Rabat → Marrakech':['Rabat','Casablanca','Settat','Marrakech']
 },map=L.map(el,{scrollWheelZoom:true}),layers=L.featureGroup().addTo(map);
 map.setView([31,-5],4);
 window.logiflowMap=map;L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,attribution:'&copy; OpenStreetMap contributors'}).addTo(map);
 const iconFor = color => L.divIcon({className:'tracking-map-icon',html:'<span class="tracking-map-truck" style="--vehicle-color:'+color+'">'+trackingTruck+'</span>',iconSize:[38,38],iconAnchor:[19,19],popupAnchor:[0,-18]});
 const statusColors = {'Livrée':'#15916c','En retard':'#e2495b','En douane':'#7851a9','Chargement':'#ac6208','En chargement':'#ac6208'};
 for (const shipment of rows) {
   const color = statusColors[shipment.status] || '#2860ed';
   const stops = corridors[shipment.route] || shipment.route.split(' → ');
   if (!stops.every(stop => coords[stop])) continue;
   const path = stops.map(stop => coords[stop]);
   const markerPopup = '<b>' + esc(shipment.ref) + '</b><br>' + esc(shipment.route)
     + '<br>' + esc(shipment.carrier) + '<br>Statut : ' + esc(shipment.status);
   const line = L.polyline(path, {color, weight:4, opacity:.82, dashArray:'7 6'}).addTo(layers);
   const showPosition = position => {
     L.marker(position.point, {icon:iconFor(color),title:shipment.ref+' · '+position.place,alt:shipment.ref+' · '+position.place})
       .addTo(layers).bindPopup(markerPopup+'<br>Lieu : '+esc(position.place)+'<br>'+esc(position.detail));
   };
   const position = shipmentMapPosition(shipment, stops, coords);
   if (position) showPosition(position);
   line.bindPopup(markerPopup + (position ? '' : '<br>Position indisponible') + '<br>Itinéraire indicatif par étapes');

   // Keep the maritime and border stages of international corridors.
   if (stops.length > 2 && shipment.region !== 'National' && shipment.region !== 'Locale') continue;
   const coordinates = path.map(([lat,lng]) => lng + ',' + lat).join(';');
   fetch('https://router.project-osrm.org/route/v1/driving/'+coordinates+'?overview=full&geometries=geojson',
     {signal:AbortSignal.timeout(12000)})
     .then(response => response.json())
     .then(data => {
       const points = data.routes?.[0]?.geometry?.coordinates;
       if (!el.isConnected || window.logiflowMap !== map || data.code !== 'Ok' || !points?.length) return;
       const road = points.map(([lng,lat]) => [lat,lng]);
       line.setLatLngs(road).setStyle({dashArray:null});
       const estimated = position || shipmentMapPosition(shipment, stops, coords, road);
       if (!position && estimated) showPosition(estimated);
       line.setPopupContent(markerPopup + (estimated ? '' : '<br>Position indisponible'));
     }).catch(() => {});
 }
 if (layers.getBounds().isValid()) map.fitBounds(layers.getBounds(), {padding:[28,28],maxZoom:rows.length===1?9:5});
 L.control.scale({metric:true,imperial:false}).addTo(map);
 setTimeout(()=>{if(el.isConnected&&window.logiflowMap===map)map.invalidateSize()},150)
};
})();
