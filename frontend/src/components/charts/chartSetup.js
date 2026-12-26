import {
  Chart as ChartJS,
  Title,
  Tooltip,
  Legend,
  BarElement,
  CategoryScale,
  LinearScale,
} from 'chart.js'

ChartJS.register(Title, Tooltip, Legend, BarElement, CategoryScale, LinearScale)

export const DARK_CHART_PALETTE = [
  '#c2eae0',
  '#ff6a52',
  '#e8cb2c',
  '#2ce890',
  '#6ea8fe',
  '#c084fc',
  '#f472b6',
]

export const LIGHT_CHART_PALETTE = [
  '#0e6b5a',
  '#b42318',
  '#8a5a00',
  '#0c7a4b',
  '#1d4ed8',
  '#7e22ce',
  '#be185d',
]

export const COLORBLIND_PALETTE = DARK_CHART_PALETTE

export function getChartTheme(isLight = false) {
  return {
    fontFamily: "'Geist', system-ui, 'Segoe UI', sans-serif",
    monoFamily: "'Geist Mono', ui-monospace, Consolas, monospace",
    textColor: isLight ? '#3a3934' : '#cfcfcb',
    mutedColor: isLight ? '#62615b' : '#9a9a96',
    gridColor: isLight ? 'rgba(9, 8, 2, 0.11)' : 'rgba(245, 245, 245, 0.1)',
    tooltipBg: isLight ? '#ffffff' : '#15140f',
    tooltipText: isLight ? '#12110c' : '#f5f5f5',
    tooltipBorder: isLight ? 'rgba(9, 8, 2, 0.22)' : 'rgba(245, 245, 245, 0.2)',
    palette: isLight ? LIGHT_CHART_PALETTE : DARK_CHART_PALETTE,
  }
}

export function buildBarChartOptions(theme, { xTitle, yTitle, indexAxis = 'x', stacked = false }) {
  return {
    indexAxis,
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'bottom',
        labels: { color: theme.textColor, font: { family: theme.fontFamily, size: 12 } },
      },
      tooltip: {
        enabled: true,
        backgroundColor: theme.tooltipBg,
        titleColor: theme.tooltipText,
        bodyColor: theme.tooltipText,
        borderColor: theme.tooltipBorder,
        borderWidth: 1,
        titleFont: { family: theme.monoFamily },
        bodyFont: { family: theme.fontFamily },
      },
    },
    scales: {
      x: {
        ...(stacked ? { stacked: true } : {}),
        ...(indexAxis === 'y' ? { beginAtZero: true } : {}),
        grid: { color: theme.gridColor },
        ticks: { color: theme.mutedColor, font: { family: theme.monoFamily, size: 11 } },
        title: {
          display: true,
          text: xTitle,
          color: theme.textColor,
          font: { family: theme.fontFamily },
        },
      },
      y: {
        ...(stacked ? { stacked: true } : {}),
        ...(indexAxis === 'x' ? { beginAtZero: true } : {}),
        grid: { color: theme.gridColor },
        ticks: { color: theme.mutedColor, font: { family: theme.monoFamily, size: 11 } },
        title: {
          display: true,
          text: yTitle,
          color: theme.textColor,
          font: { family: theme.fontFamily },
        },
      },
    },
  }
}
