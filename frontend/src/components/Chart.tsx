import { useEffect, useRef } from 'react';
import { Chart as ChartJS, type ChartConfiguration } from 'chart.js/auto';

ChartJS.defaults.font.family = "'Inter Variable', Inter, system-ui, sans-serif";
ChartJS.defaults.font.size = 12;
ChartJS.defaults.color = '#6b7280';

export const PALETA = ['#2563eb', '#dc2626', '#16a34a', '#f59e0b', '#7c3aed', '#0891b2', '#db2777', '#4b5563'];

/** Envoltorio mínimo de Chart.js: recrea la gráfica cuando cambia la configuración. */
export default function Chart({ config, height = 320 }: { config: ChartConfiguration; height?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const chart = new ChartJS(ref.current, { ...config, options: { responsive: true, maintainAspectRatio: false, ...config.options } });
    return () => chart.destroy();
  }, [config]);
  return <div style={{ position: 'relative', height }}><canvas ref={ref} /></div>;
}
