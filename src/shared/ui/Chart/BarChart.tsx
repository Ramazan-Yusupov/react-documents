import { lazy, Suspense } from 'react';

export interface BarChartDatum {
  label: string;
  value: number;
}

export interface BarChartProps {
  data: BarChartDatum[];
  height?: number;
  color?: string;
  valueLabel?: string;
  className?: string;
}

const BarChartPlot = lazy(() => import('./BarChartPlot'));

export function BarChart(props: BarChartProps) {
  return (
    <Suspense
      fallback={<div className={props.className} style={{ height: props.height ?? 160 }} />}
    >
      <BarChartPlot {...props} />
    </Suspense>
  );
}
