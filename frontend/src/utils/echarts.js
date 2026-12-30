import * as echarts from 'echarts/core';
import {
  MapChart,
  BarChart,
  LineChart,
  PieChart,
  FunnelChart,
  HeatmapChart,
  LinesChart,
  EffectScatterChart
} from 'echarts/charts';
import {
  TooltipComponent,
  LegendComponent,
  LegendScrollComponent,
  GridComponent,
  VisualMapContinuousComponent,
  GeoComponent
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([
  MapChart,
  BarChart,
  LineChart,
  PieChart,
  FunnelChart,
  HeatmapChart,
  LinesChart,
  EffectScatterChart,
  TooltipComponent,
  LegendComponent,
  LegendScrollComponent,
  GridComponent,
  VisualMapContinuousComponent,
  GeoComponent,
  CanvasRenderer
]);

export default echarts;
