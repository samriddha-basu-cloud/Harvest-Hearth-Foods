import {
  Chart, LineController, BarController, DoughnutController, LineElement, BarElement, PointElement, ArcElement,
  CategoryScale, LinearScale, Tooltip, Legend, Filler,
} from 'chart.js';

Chart.register(LineController, BarController, DoughnutController, LineElement, BarElement, PointElement, ArcElement, CategoryScale, LinearScale, Tooltip, Legend, Filler);

const THEMES = {
  retro: {
    pal: { navy: '#000080', teal: '#008080', maroon: '#800000', olive: '#808000', purple: '#800080', green: '#008000', red: '#c00000', grey: '#808080', silver: '#c0c0c0', magenta: '#ff00ff', cyan: '#00a8a8', yellow: '#e0c000', black: '#000000' },
    sc: { Cons: '#800000', Base: '#000080', Opt: '#008080' },
    font: "'VT323', 'Courier New', monospace", size: 16, text: '#000', grid: '#d0d0d0', axis: '#000',
    tipBg: '#ffffe1', tipText: '#000', tipBorder: '#000', radius: 0, barBorder: 1, barBorderColor: '#000', guideFont: "15px 'VT323', monospace",
  },
  glass: {
    pal: { navy: '#0a84ff', teal: '#32ade6', maroon: '#ff6b5b', olive: '#ac8e68', purple: '#bf5af2', green: '#34c759', red: '#ff3b30', grey: '#8e8e93', silver: 'rgba(142,142,147,.35)', magenta: '#ff2d55', cyan: '#64d2ff', yellow: '#ffcc00', black: '#1c1c1e' },
    sc: { Cons: '#ff453a', Base: '#0a84ff', Opt: '#30d158' },
    font: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif", size: 12, text: '#1d1d1f', grid: 'rgba(60,60,67,.12)', axis: 'rgba(60,60,67,.3)',
    tipBg: 'rgba(255,255,255,.92)', tipText: '#1d1d1f', tipBorder: 'rgba(0,0,0,.08)', radius: 6, barBorder: 0, barBorderColor: 'transparent', guideFont: "600 11px -apple-system, 'Segoe UI', sans-serif",
  },
};
THEMES['glass-dark'] = { ...THEMES.glass, text: '#f5f5f7', grid: 'rgba(235,235,245,.12)', axis: 'rgba(235,235,245,.3)', tipBg: 'rgba(44,44,46,.92)', tipText: '#f5f5f7', tipBorder: 'rgba(255,255,255,.1)', pal: { ...THEMES.glass.pal, silver: 'rgba(235,235,245,.25)', black: '#f5f5f7' } };

THEMES['glass-siom'] = { ...THEMES.glass, text: '#262626', grid: 'rgba(38,38,38,.10)', axis: 'rgba(38,38,38,.3)', radius: 4,
  pal: { navy: '#C4161C', teal: '#8E0F13', maroon: '#E8A0A3', olive: '#B7791F', purple: '#5A5A5A', green: '#2E7D32', red: '#C4161C', grey: '#8C8C8C', silver: 'rgba(38,38,38,.18)', magenta: '#8E0F13', cyan: '#E8A0A3', yellow: '#B7791F', black: '#262626' },
  sc: { Cons: '#B7791F', Base: '#C4161C', Opt: '#2E7D32' } };

export const PAL = { ...THEMES.retro.pal };
export const SC_COLOR = { ...THEMES.retro.sc };
let T = THEMES.retro;
export function applyChartTheme(name) {
  T = THEMES[name] || THEMES.glass;
  Object.assign(PAL, T.pal);
  Object.assign(SC_COLOR, T.sc);
  Chart.defaults.font.family = T.font;
  Chart.defaults.font.size = T.size;
  Chart.defaults.color = T.text;
  Chart.defaults.plugins.tooltip.backgroundColor = T.tipBg;
  Chart.defaults.plugins.tooltip.titleColor = T.tipText;
  Chart.defaults.plugins.tooltip.bodyColor = T.tipText;
  Chart.defaults.plugins.tooltip.borderColor = T.tipBorder;
  Chart.defaults.plugins.tooltip.cornerRadius = T.radius ? 10 : 0;
  Chart.defaults.plugins.tooltip.padding = T.radius ? 10 : 6;
  Chart.defaults.elements.bar.borderWidth = T.barBorder;
  Chart.defaults.elements.bar.borderColor = T.barBorderColor;
  Chart.defaults.elements.bar.borderRadius = T.radius;
  Chart.defaults.plugins.legend.labels.usePointStyle = !!T.radius;
  Chart.defaults.plugins.legend.labels.boxWidth = T.radius ? 8 : 14;
  Chart.defaults.plugins.legend.labels.boxHeight = T.radius ? 8 : 12;
}

Chart.defaults.font.family = "'VT323', 'Courier New', monospace";
Chart.defaults.font.size = 16;
Chart.defaults.color = '#000';
Chart.defaults.animation.duration = 250;
Chart.defaults.plugins.legend.labels.boxWidth = 14;
Chart.defaults.plugins.tooltip.backgroundColor = '#ffffe1';
Chart.defaults.plugins.tooltip.titleColor = '#000';
Chart.defaults.plugins.tooltip.bodyColor = '#000';
Chart.defaults.plugins.tooltip.borderColor = '#000';
Chart.defaults.plugins.tooltip.borderWidth = 1;
Chart.defaults.plugins.tooltip.cornerRadius = 0;
Chart.defaults.elements.bar.borderWidth = 1;
Chart.defaults.elements.bar.borderColor = '#000';
Chart.defaults.maintainAspectRatio = false;

// Vertical / horizontal guide lines, e.g. the 30-month payback guardrail or a zero line
const guides = {
  id: 'guides',
  afterDraw(chart, _a, opts) {
    const { ctx, chartArea: a, scales } = chart;
    (opts.lines || []).forEach((g) => {
      const sc = scales[g.axis];
      if (!sc) return;
      const p = sc.getPixelForValue(g.value);
      ctx.save();
      ctx.strokeStyle = g.color || '#c00000';
      ctx.setLineDash(g.dash || [6, 4]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (g.axis === 'x') { ctx.moveTo(p, a.top); ctx.lineTo(p, a.bottom); } else { ctx.moveTo(a.left, p); ctx.lineTo(a.right, p); }
      ctx.stroke();
      if (g.label) {
        ctx.setLineDash([]);
        ctx.fillStyle = g.color || '#c00000';
        ctx.font = T.guideFont;
        if (g.axis === 'x') ctx.fillText(g.label, p + 4, g.pos === 'bottom' ? a.bottom - 6 : a.top + 14);
        else { ctx.textAlign = 'right'; ctx.fillText(g.label, a.right - 4, p - 4); }
      }
      ctx.restore();
    });
  },
};
// Value labels on bars
const barLabels = {
  id: 'barLabels',
  afterDatasetsDraw(chart, _a, opts) {
    if (!opts.show) return;
    const { ctx } = chart;
    ctx.save();
    ctx.font = T.guideFont;
    ctx.fillStyle = T.text;
    chart.data.datasets.forEach((ds, di) => {
      if (ds.noLabel) return;
      const meta = chart.getDatasetMeta(di);
      if (meta.hidden) return;
      meta.data.forEach((el, i) => {
        const v = ds.data[i];
        const val = Array.isArray(v) ? (ds.labelValues ? ds.labelValues[i] : v[1] - v[0]) : v;
        if (val === null || val === undefined) return;
        const txt = opts.fmt ? opts.fmt(val, i, ds) : val;
        const horiz = chart.options.indexAxis === 'y';
        ctx.textAlign = horiz ? 'left' : 'center';
        if (horiz) ctx.fillText(txt, Math.max(el.x, el.base) + 4, el.y + 5);
        else ctx.fillText(txt, el.x, Math.min(el.y, el.base) - 4);
      });
    });
    ctx.restore();
  },
};
Chart.register(guides, barLabels);

const registry = new Map();

export function chart(canvasId, config) {
  const el = document.getElementById(canvasId);
  if (!el) return null;
  let c = registry.get(canvasId);
  if (c && c.canvas === el) {
    c.data = config.data;
    c.options = config.options;
    c.update();
    return c;
  }
  if (c) c.destroy();
  c = new Chart(el, config);
  registry.set(canvasId, c);
  return c;
}

export function destroyAll() {
  registry.forEach((c) => c.destroy());
  registry.clear();
}

export const arcBorder = () => (T.barBorderColor === '#000' ? '#000' : 'rgba(255,255,255,.75)');

export const gridOpts = (extra = {}) => ({
  grid: { color: T.grid },
  border: { color: T.axis },
  ...extra,
});
