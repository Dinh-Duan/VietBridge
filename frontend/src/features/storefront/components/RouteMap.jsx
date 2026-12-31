import React, { useMemo } from 'react';
import EChartBox from '../../../components/EChartBox.jsx';
import { use } from 'echarts/core';
import { EffectScatterChart, LinesChart } from 'echarts/charts';
import '../../../utils/worldMap.js';

use([LinesChart, EffectScatterChart]);

const VN_HUB_COORDS = [106.66, 10.82]; // Tan Son Nhat / HCMC Export Hub

export default function RouteMap({ destinationName = 'United States', destinationCoords = [-98.5, 39.8], hubName = 'Destination Customs', carrier = 'DHL Express', height = 260 }) {
  const option = useMemo(() => {
    return {
      backgroundColor: '#f3f5ef',
      tooltip: {
        trigger: 'item',
        backgroundColor: '#ffffff',
        borderColor: '#d9e0d5',
        textStyle: { color: '#1d3026', fontSize: 12 }
      },
      geo: {
        map: 'world',
        roam: true,
        zoom: 1.35,
        center: [(VN_HUB_COORDS[0] + destinationCoords[0]) / 2, Math.max(10, (VN_HUB_COORDS[1] + destinationCoords[1]) / 2)],
        itemStyle: {
          areaColor: '#dde4d7',
          borderColor: '#c4cfbc'
        },
        emphasis: {
          itemStyle: { areaColor: '#b9ccb3' },
          label: { show: false }
        }
      },
      series: [
        {
          name: 'Export Air Route',
          type: 'lines',
          coordinateSystem: 'geo',
          zlevel: 2,
          effect: {
            show: true,
            period: 5,
            trailLength: 0.15,
            symbol: 'arrow',
            symbolSize: 7,
            color: '#1d4d3a'
          },
          lineStyle: {
            color: '#1d4d3a',
            width: 2,
            opacity: 0.85,
            curveness: 0.25
          },
          data: [
            {
              fromName: 'TP.HCM (VN)',
              toName: `${destinationName} (${hubName})`,
              coords: [VN_HUB_COORDS, destinationCoords]
            }
          ]
        },
        {
          name: 'Customs Gateways',
          type: 'effectScatter',
          coordinateSystem: 'geo',
          zlevel: 3,
          rippleEffect: { brushType: 'stroke', scale: 3 },
          label: {
            show: true,
            position: 'right',
            formatter: '{b}',
            color: '#1d3026',
            backgroundColor: 'rgba(255,255,255,0.88)',
            borderColor: '#d9e0d5',
            borderWidth: 1,
            borderRadius: 4,
            padding: [2, 6],
            fontSize: 11,
            fontWeight: 600
          },
          symbolSize: 8,
          itemStyle: { color: '#c88a1e' },
          data: [
            { name: 'TP.HCM (VN)', value: [...VN_HUB_COORDS, 10] },
            { name: `${destinationName} (${carrier})`, value: [...destinationCoords, 10] }
          ]
        }
      ]
    };
  }, [destinationName, destinationCoords, hubName, carrier]);

  return (
    <div className="rounded-xl overflow-hidden border border-[#d9e0d5]">
      <EChartBox option={option} height={height} />
    </div>
  );
}
