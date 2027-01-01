import React, { useEffect, useRef } from 'react';
import { init, use } from 'echarts/core';
import { TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

use([TooltipComponent, CanvasRenderer]);

const CHART_FONT_FAMILY = '"Be Vietnam Pro", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const TOOLTIP_EXTRA_CSS = 'max-width: min(320px, calc(100vw - 24px)); white-space: normal; word-break: break-word; line-height: 1.5; z-index: 60;';

const CHART_THEME = {
  textStyle: { fontFamily: CHART_FONT_FAMILY },
  tooltip: {
    confine: true,
    appendToBody: true,
    textStyle: { fontFamily: CHART_FONT_FAMILY, fontSize: 12.5 },
    extraCssText: TOOLTIP_EXTRA_CSS
  }
};

function mergeTooltipItem(item) {
  const extraCssText = item?.extraCssText
    ? `${TOOLTIP_EXTRA_CSS} ${item.extraCssText}`
    : TOOLTIP_EXTRA_CSS;
  return {
    confine: true,
    appendToBody: true,
    ...item,
    textStyle: { fontFamily: CHART_FONT_FAMILY, fontSize: 12.5, ...(item?.textStyle || {}) },
    extraCssText
  };
}

function withTooltipFont(tooltip) {
  if (!tooltip) return tooltip;
  if (Array.isArray(tooltip)) {
    return tooltip.map(mergeTooltipItem);
  }
  return mergeTooltipItem(tooltip);
}

function withChartFont(option) {
  if (!option || typeof option !== 'object') return option;
  return {
    ...option,
    textStyle: { fontFamily: CHART_FONT_FAMILY, ...(option.textStyle || {}) },
    ...(option.tooltip ? { tooltip: withTooltipFont(option.tooltip) } : {})
  };
}

export default function EChartBox({ option, height = 340, onChartClick, className = '' }) {
  const containerRef = useRef(null);
  const instanceRef = useRef(null);
  const latestOptionRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    const chart = init(container, CHART_THEME);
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

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (cancelled || chart.isDisposed() || !latestOptionRef.current) return;
        chart.setOption(latestOptionRef.current, { notMerge: true });
      });
    }

    return () => {
      cancelled = true;
      window.removeEventListener('resize', resize);
      resizeObserver.disconnect();
      chart.dispose();
      instanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = instanceRef.current;
    if (!chart || !option) return;
    const styledOption = withChartFont(option);
    latestOptionRef.current = styledOption;
    chart.setOption(styledOption, { notMerge: true });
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
