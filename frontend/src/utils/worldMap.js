import { registerMap, use } from 'echarts/core';
import { GeoComponent } from 'echarts/components';
import { feature } from 'topojson-client';
import worldAtlas from 'world-atlas/countries-110m.json';

use([GeoComponent]);

function hasAntimeridianJump(ring) {
  for (let i = 1; i < ring.length; i++) {
    if (Math.abs(ring[i][0] - ring[i - 1][0]) > 180) {
      return true;
    }
  }
  return false;
}

function sanitizeGeometry(geometry) {
  if (!geometry) return geometry;
  if (geometry.type === 'Polygon') {
    const cleanRings = geometry.coordinates.filter((ring) => !hasAntimeridianJump(ring));
    return cleanRings.length ? { ...geometry, coordinates: cleanRings } : null;
  }
  if (geometry.type === 'MultiPolygon') {
    const cleanPolys = geometry.coordinates
      .map((poly) => poly.filter((ring) => !hasAntimeridianJump(ring)))
      .filter((poly) => poly.length > 0);
    return cleanPolys.length ? { ...geometry, coordinates: cleanPolys } : null;
  }
  return geometry;
}

function registerWorldMap() {
  const geoJson = feature(worldAtlas, worldAtlas.objects.countries);
  const cleanFeatures = geoJson.features
    .map((f) => {
      const properties = { ...(f.properties || {}) };
      if (!properties.name && f.id) properties.name = String(f.id);
      const geometry = sanitizeGeometry(f.geometry);
      if (!geometry) return null;
      return { ...f, properties, geometry };
    })
    .filter(Boolean);

  registerMap('world', { ...geoJson, features: cleanFeatures });
}

registerWorldMap();
