import {
  BarController, BarElement, CategoryScale, Chart, Legend, LineController, LineElement,
  LinearScale, PointElement, Tooltip, type ChartConfiguration,
} from 'chart.js';
import { Show, createEffect, onCleanup } from 'solid-js';
import { entier, eurosM2, moisFr } from '../format';
import type { BarData, HistoryLevel, LineData } from './series';

Chart.register(BarController, BarElement, CategoryScale, Legend, LineController, LineElement, LinearScale, PointElement, Tooltip);

const GRID = '#e2e8f0';
const TEXT = '#475569';
const BLUE = '#257de0';

function Canvas(props: { config: ChartConfiguration; label: string }) {
  let canvas!: HTMLCanvasElement;
  let chart: Chart | undefined;
  createEffect(() => {
    const config = props.config;
    chart?.destroy();
    chart = new Chart(canvas, config);
  });
  onCleanup(() => chart?.destroy());
  return <div class="relative h-56"><canvas ref={canvas} role="img" aria-label={props.label} /></div>;
}

const Empty = () => <p class="py-6 text-center text-sm text-slate-500">Pas de données</p>;

export function HistoryChart(props: { data: LineData; colors: Record<HistoryLevel, string> }) {
  const config = (): ChartConfiguration => ({
    type: 'line',
    data: {
      labels: props.data.labels.map(moisFr),
      datasets: props.data.datasets.map((d) => ({
        label: d.label,
        data: d.data,
        borderColor: props.colors[d.level],
        backgroundColor: props.colors[d.level],
        borderWidth: 2,
        pointRadius: 0,
        pointHoverRadius: 4,
        spanGaps: true,
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          display: props.data.datasets.length > 1,
          position: 'bottom',
          labels: { color: TEXT, boxWidth: 12, boxHeight: 2, font: { size: 11 } },
        },
        tooltip: { callbacks: { label: (c) => `${c.dataset.label} : ${eurosM2(c.parsed.y)}` } },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: TEXT, maxTicksLimit: 6, maxRotation: 0, font: { size: 11 } } },
        y: { grid: { color: GRID }, border: { display: false },
          ticks: { color: TEXT, font: { size: 11 }, callback: (v) => `${entier(Number(v))} €` } },
      },
    },
  });
  return (
    <Show when={props.data.datasets.length > 0} fallback={<Empty />}>
      <Canvas config={config()} label="Évolution du prix médian au m²" />
    </Show>
  );
}

export function DistributionChart(props: { data: BarData | null }) {
  const config = (d: BarData): ChartConfiguration => ({
    type: 'bar',
    data: {
      labels: d.labels,
      datasets: [{ label: 'Ventes', data: d.values, backgroundColor: BLUE, borderRadius: 4, categoryPercentage: 0.9, barPercentage: 0.9 }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (c) => `${entier(c.parsed.y)} ventes` } },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: TEXT, maxRotation: 60, minRotation: 30, font: { size: 10 } } },
        y: { grid: { color: GRID }, border: { display: false }, ticks: { color: TEXT, font: { size: 11 }, precision: 0 } },
      },
    },
  });
  return (
    <Show when={props.data} fallback={<Empty />}>
      {(d) => <Canvas config={config(d())} label="Distribution des prix au m²" />}
    </Show>
  );
}
