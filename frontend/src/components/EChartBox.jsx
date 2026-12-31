import React, { useEffect, useRef } from 'react';
import { init, use } from 'echarts/core';
import { TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

use([TooltipComponent, CanvasRenderer]);

export default function EChartBox({ option, height = 340, onChartClick, className = '' }) {
  const containerRef = useRef(null);
  const instanceRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const chart = init(container);
    instanceRef.current = chart;

    const resize = () => {
      const { clientWidth: width, clientHeight: height } = container;
      if (width > 0 && height > 0 && (width !== chart.getWidth() || height !== chart.getHeight())) {
        chart.resize({ width, height });
      }
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    window.addEventListener('resize', resize);

    return () => {
      window.removeEventListener('resize', resize);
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
    if (!chart || !onChartClick) return;
    chart.on('click', onChartClick);
    return () => {
      if (!chart.isDisposed()) chart.off('click', onChartClick);
    };
  }, [onChartClick]);

  return <div ref={containerRef} style={{ height }} className={`min-w-0 w-full ${className}`} />;
}
