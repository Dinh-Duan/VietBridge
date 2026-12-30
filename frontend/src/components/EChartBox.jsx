import React, { useEffect, useRef } from 'react';
import { init, use } from 'echarts/core';
import { TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

use([TooltipComponent, CanvasRenderer]);

export default function EChartBox({ option, height = 340, onChartClick, className = '' }) {
  const containerRef = useRef(null);
  const instanceRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const chart = init(containerRef.current);
    instanceRef.current = chart;

    const resizeObserver = new ResizeObserver(([entry]) => {
      const { clientWidth, clientHeight } = entry.target;
      if (clientWidth !== chart.getWidth() || clientHeight !== chart.getHeight()) chart.resize();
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
    if (!chart || !onChartClick) return;
    chart.on('click', onChartClick);
    return () => {
      if (!chart.isDisposed()) chart.off('click', onChartClick);
    };
  }, [onChartClick]);

  return <div ref={containerRef} style={{ height }} className={`w-full ${className}`} />;
}
