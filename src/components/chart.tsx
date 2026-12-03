/**
 * ECharts 图表的薄封装。手机上走 @wuba/react-native-echarts 的 SVG 渲染（react-native-svg），
 * 网页上它直接用 ECharts 本体。页面只和这个组件打交道，以后要换渲染方式只改这一个文件。
 *
 * 只注册用到的图表类型和组件，别整包引 echarts。
 */
import SvgChart, { SVGRenderer } from '@wuba/react-native-echarts/svgChart';
import { BarChart, LineChart } from 'echarts/charts';
import { GridComponent, TooltipComponent } from 'echarts/components';
import * as echarts from 'echarts/core';
import type { EChartsCoreOption } from 'echarts/core';
import { useEffect, useRef, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';

echarts.use([SVGRenderer, BarChart, LineChart, GridComponent, TooltipComponent]);

export type ChartOption = EChartsCoreOption;

export function Chart({ option, height }: { option: ChartOption; height: number }) {
  const ref = useRef<any>(null);
  const [width, setWidth] = useState(0);

  // 宽度跟着容器走（卡片宽度随屏幕变）
  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w !== width) setWidth(w);
  };

  useEffect(() => {
    if (!ref.current || width <= 0) return;
    const chart = echarts.init(ref.current, undefined, { renderer: 'svg', width, height });
    chart.setOption(option);
    return () => chart.dispose();
  }, [option, width, height]);

  return (
    <View onLayout={onLayout} style={{ height, alignSelf: 'stretch' }}>
      {width > 0 ? <SvgChart ref={ref} /> : null}
    </View>
  );
}
