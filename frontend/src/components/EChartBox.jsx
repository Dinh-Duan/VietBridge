import React, { useEffect, useRef } from 'react';
import echarts from '../utils/echarts.js';

export default function EChartBox({ option, height = 340, onChartClick, className = '' }) {
  const containerRef = useRef(null);
  const instanceRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const chart = echarts.init(containerRef.current);
    instanceRef.current = chart;

    const resizeObserver = new ResizeObserver(() => {
      chart.resize();
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      chart.dispose();
      instanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = instanceRef.current;
    if (!chart || !option) return;
    chart.setOption(option, { notMerge: true });
  }, [option]);

  useEffect(() => {
    const chart = instanceRef.current;
    if (!chart) return;
    chart.off('click');
    if (onChartClick) {
      chart.on('click', (params) => onChartClick(params));
    }
  }, [onChartClick]);

  return <div ref={containerRef} style={{ height }} className={`w-full ${className}`} />;
}
