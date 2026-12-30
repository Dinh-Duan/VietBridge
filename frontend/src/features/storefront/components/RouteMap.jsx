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
      backgroundColor: '#0f172a',
      tooltip: {
        trigger: 'item',
        backgroundColor: '#1e293b',
        borderColor: '#334155',
        textStyle: { color: '#f8fafc', fontSize: 12 }
      },
      geo: {
        map: 'world',
        roam: true,
        zoom: 1.35,
        center: [(VN_HUB_COORDS[0] + destinationCoords[0]) / 2, Math.max(10, (VN_HUB_COORDS[1] + destinationCoords[1]) / 2)],
        itemStyle: {
          areaColor: '#1e293b',
          borderColor: '#334155'
        },
        emphasis: {
          itemStyle: { areaColor: '#125f47' },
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
            period: 4,
            trailLength: 0.2,
            symbol: 'arrow',
            symbolSize: 8,
            color: '#34d399'
          },
          lineStyle: {
            color: '#34d399',
            width: 2.2,
            opacity: 0.85,
            curveness: 0.25
          },
          data: [
            {
              fromName: 'VietBridge Export Hub (HCMC, VN)',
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
          rippleEffect: { brushType: 'stroke', scale: 4 },
          label: {
            show: true,
            position: 'right',
            formatter: '{b}',
            color: '#e2e8f0',
            fontSize: 11,
            fontWeight: 'bold'
          },
          symbolSize: 9,
          itemStyle: { color: '#fbbf24' },
          data: [
            { name: 'HCMC Export Hub (VN)', value: [...VN_HUB_COORDS, 10] },
            { name: `${destinationName} (${carrier})`, value: [...destinationCoords, 10] }
          ]
        }
      ]
    };
  }, [destinationName, destinationCoords, hubName, carrier]);

  return (
    <div className="rounded-xl overflow-hidden border border-slate-700">
      <EChartBox option={option} height={height} />
    </div>
  );
}
