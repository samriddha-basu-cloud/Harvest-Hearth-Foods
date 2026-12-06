import {
  Chart, LineController, BarController, DoughnutController, LineElement, BarElement, PointElement, ArcElement,
  CategoryScale, LinearScale, Tooltip, Legend, Filler,
} from 'chart.js';

Chart.register(LineController, BarController, DoughnutController, LineElement, BarElement, PointElement, ArcElement, CategoryScale, LinearScale, Tooltip, Legend, Filler);

export const PAL = {
  navy: '#000080', teal: '#008080', maroon: '#800000', olive: '#808000', purple: '#800080',
  green: '#008000', red: '#c00000', grey: '#808080', silver: '#c0c0c0', magenta: '#ff00ff', cyan: '#00a8a8', yellow: '#e0c000', black: '#000000',
};
export const SC_COLOR = { Cons: PAL.maroon, Base: PAL.navy, Opt: PAL.teal };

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
        ctx.font = "15px 'VT323', monospace";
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
    ctx.font = "15px 'VT323', monospace";
    ctx.fillStyle = '#000';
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

export const gridOpts = (extra = {}) => ({
  grid: { color: '#d0d0d0' },
  border: { color: '#000' },
  ...extra,
});
