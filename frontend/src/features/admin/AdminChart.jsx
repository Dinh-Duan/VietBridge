import { use } from 'echarts/core';
import { FunnelChart, HeatmapChart, LineChart, MapChart, PieChart } from 'echarts/charts';
import { LegendComponent, VisualMapContinuousComponent } from 'echarts/components';
import '../../utils/worldMap.js';

use([FunnelChart, HeatmapChart, LineChart, MapChart, PieChart, LegendComponent, VisualMapContinuousComponent]);

export { default } from '../../components/BarChartBox.jsx';
