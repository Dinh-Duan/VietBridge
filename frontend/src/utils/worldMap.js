import * as echarts from 'echarts';
import * as topojson from 'topojson-client';
import worldAtlas from 'world-atlas/countries-110m.json';

let registered = false;

export function ensureWorldMapRegistered() {
  if (registered) return;
  const geoJson = topojson.feature(worldAtlas, worldAtlas.objects.countries);
  // Normalize names for clean matching with CountryConfig.mapName
  geoJson.features.forEach((f) => {
    if (!f.properties) f.properties = {};
    if (!f.properties.name && f.id) f.properties.name = String(f.id);
  });
  echarts.registerMap('world', geoJson);
  registered = true;
}
