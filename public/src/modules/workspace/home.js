import { reportTrend, spendingChart } from "../../charts.js";
import { el, icon, page, status } from "../../ui.js";
import { currencyFormatter, summarizeFinance } from "../finance/model.js";
import { homeIntegration } from "./view.js";

function shortcut(route, text, focus = null) {
  return el("a", { href: `#/${route}`, class: "home-link", "data-focus": focus },
    text, icon("arrow-up-right"));
}

function financeCard({ snapshot, today, locale, text }, range) {
  const finance = snapshot.finance;
  const month = today.slice(0, 7);
  const summary = summarizeFinance(finance, month, today);
  const format = currencyFormatter(locale, finance.financePreferences[0].currency);
  const count = new Intl.NumberFormat(locale);
  const trend = reportTrend(finance.transactions, month, range);
  const words = text.dashboard;
  const options = el("div", { class: "chart-switch", role: "group", "aria-label": words.chartRange },
    [3, 6].map(value => el("button", { type: "button", "aria-pressed": String(value === range),
      "data-action": `range-${value}`, "data-focus": `range-${value}`,
    }, words.ranges[value])));
  return el("section", { class: "panel home-finance-card", "aria-labelledby": "home-finance-title" },
    el("div", { class: "home-card-head" },
      el("div", { class: "home-card-label" }, el("span", { class: "module-icon finance" }, icon("finance")),
        el("h2", { id: "home-finance-title" }, text.money.homeTitle)),
      shortcut("finance", text.money.financeOpen)),
    el("dl", { class: "home-ledger" },
      [[text.money.spending, format(summary.spent)], [text.money.income, format(summary.income)],
        [text.money.net, format(summary.net)], [text.money.overdueNow, count.format(summary.overdue.length)]]
        .map(([label, value]) => el("div", {}, el("dt", {}, label), el("dd", {}, value)))),
    el("div", { class: "chart-heading" }, el("h3", {}, words.spendingTrend), options),
    trend.some(item => item.spent > 0n) ? spendingChart(trend, locale, format, words.spendingTrend)
      : el("div", { class: "chart-empty" }, icon("trend"), el("p", {}, words.noSpending)));
}

export function homePage(context, storage, offline, range) {
  const { text, locale, snapshot, loading } = context;
  const { summary, reminders } = homeIntegration(context);
  const date = new Intl.DateTimeFormat(locale, { weekday: "long", month: "long", day: "numeric" }).format(new Date());
  return page(el("div", { class: "home-overview" },
    el("header", { class: "home-header" },
      el("div", {}, el("div", { class: "home-date" }, icon("calendar"), date),
        el("h1", { id: "page-title", tabindex: "-1" }, text.dashboard.title),
        el("p", { class: "intro" }, text.homeIntro)),
      el("a", { href: "#/search", class: "button home-search", "data-focus": "home-search", "data-action": "quick-search", "aria-haspopup": "dialog", "aria-keyshortcuts": "Control+K Meta+K" }, icon("search"), text.search, el("kbd", { class: "shortcut-hint", "aria-hidden": "true" }, text.experience.shortcut))),
    snapshot ? el("div", { class: "home-bento" }, financeCard(context, range), reminders) :
      el("p", { class: "panel muted" }, loading ? text.integration.loading : text.integration.unavailable),
    summary,
    el("section", { class: "home-privacy panel" },
      el("span", { class: "module-icon shield" }, icon("shield")),
      el("div", { class: "home-privacy-copy" }, el("h2", {}, text.localTitle), el("p", { class: "muted" }, text.localIntro)),
      el("dl", { class: "home-status" },
        el("div", {}, el("dt", {}, text.storageLabel), el("dd", {}, status(text.storage[storage], storage === "persistent"))),
        el("div", {}, el("dt", {}, text.offlineLabel), el("dd", {}, status(text.offline[offline], offline === "ready")))),
      el("div", { class: "home-privacy-links" }, shortcut("settings", text.dataSettings), shortcut("settings/pwa", text.installGuide)))));
}
