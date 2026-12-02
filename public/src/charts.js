import { el } from "./ui.js";
import { spendingTrend } from "./modules/finance/model.js";

export function reportTrend(transactions, month, range) {
  const months = spendingTrend(transactions, month).slice(-range);
  const peak = months.reduce((max, item) => item.spent > max ? item.spent : max, 0n);
  return months.map(item => ({
    ...item,
    height: item.spent === 0n ? 0 : Math.max(2, Number(item.spent * 100n / peak)),
  }));
}

export function spendingChart(trend, locale, format, label, yearLabels = false) {
  const short = new Intl.DateTimeFormat(locale, { month: "short", year: yearLabels ? "2-digit" : undefined, timeZone: "UTC" });
  const full = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" });
  const peak = trend.reduce((max, item) => item.spent > max ? item.spent : max, 0n);
  const bars = trend.map(({ month, spent, height }) => {
    const date = new Date(`${month}-01T00:00:00Z`);
    return { name: full.format(date), caption: short.format(date), amount: format(spent), height, key: month };
  });
  return barChart(bars, label, [peak, peak * 2n / 3n, peak / 3n, 0n].map(format));
}

export function barChart(bars, label, ticks = []) {
  const plot = el("div", { class: "home-chart", role: "group", "aria-label": label },
    bars.map(({ name, caption, amount, height, key }) => {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 40 100");
      svg.setAttribute("preserveAspectRatio", "none");
      svg.setAttribute("aria-hidden", "true");
      const bar = document.createElementNS(svg.namespaceURI, "rect");
      bar.setAttribute("x", "4");
      bar.setAttribute("y", String(100 - height));
      bar.setAttribute("width", "32");
      bar.setAttribute("height", String(height));
      bar.setAttribute("rx", "4");
      svg.append(bar);
      const point = el("button", { type: "button", class: "chart-point",
        "aria-label": `${name} · ${amount}`, "data-focus": `chart-${key}` },
        svg, el("span", { class: "chart-month", "aria-hidden": "true" }, caption),
        el("span", { class: "chart-tooltip", "aria-hidden": "true" },
          el("span", {}, name), el("strong", {}, amount)));
      point.addEventListener("click", () => {
        const selected = point.hasAttribute("data-selected");
        point.parentElement.querySelector("[data-selected]")?.removeAttribute("data-selected");
        if (!selected) point.setAttribute("data-selected", "");
      });
      point.addEventListener("keydown", event => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        point.removeAttribute("data-selected");
        point.setAttribute("data-dismissed", "");
      });
      point.addEventListener("blur", () => {
        point.removeAttribute("data-selected");
        point.removeAttribute("data-dismissed");
      });
      point.addEventListener("pointerleave", () => point.removeAttribute("data-dismissed"));
      point.addEventListener("pointerenter", () => point.removeAttribute("data-dismissed"));
      point.addEventListener("pointerdown", () => point.removeAttribute("data-dismissed"));
      return point;
    }));
  if (!ticks.length) return plot;
  return el("div", { class: "chart-with-axis" },
    el("div", { class: "chart-axis", "aria-hidden": "true" }, ticks.map(tick => el("span", {}, tick))),
    plot);
}

const namespace = "http://www.w3.org/2000/svg";
function graphic(tag, attributes) {
  const node = document.createElementNS(namespace, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

export function progressRing(value, maximum) {
  const ratio = maximum > 0 ? Math.min(1, Math.max(0, value / maximum)) : 0;
  const svg = graphic("svg", { viewBox: "0 0 64 64", class: "progress-ring", "aria-hidden": "true" });
  const circle = { cx: 32, cy: 32, r: 26, pathLength: 100 };
  svg.append(
    graphic("circle", { ...circle, class: "ring-track" }),
    graphic("circle", { ...circle, class: "ring-value", "stroke-dasharray": `${100 * ratio} 100`, visibility: ratio ? "visible" : "hidden", transform: "rotate(-90 32 32)" }),
  );
  return svg;
}

export function sparkline(points) {
  const svg = graphic("svg", { viewBox: "0 0 100 32", class: "trend-sparkline", "aria-hidden": "true" });
  const coords = points.map(({ height }, index) =>
    `${4 + 92 * index / (points.length - 1)},${28 - height * .24}`);
  svg.append(graphic("polyline", { points: coords.join(" ") }));
  return svg;
}
