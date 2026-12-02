import { el, icon, page, pageHeader } from "../../ui.js";
import { reportTrend, spendingChart, sparkline } from "../../charts.js";
import {
  amountInput, cadences, currencies, currencyFormatter, expenseCategories, incomeCategories,
  localDate, renewalStatus, summarizeFinance,
} from "./model.js";

export const financeViews = ["overview", "transactions", "subscriptions", "budgets"];

function button(label, action, { kind = "secondary", id, store, value, disabled, className = "" } = {}) {
  return el("button", {
    type: "button", class: `button ${kind} ${className}`, "data-finance": action, "data-record": id,
    "data-store": store, "data-value": value, "data-focus": `finance-${value ?? action}${id ? `-${id}` : ""}`, disabled,
  }, label);
}

function section(title, content, action, className = "") {
  return el("section", { class: `panel finance-panel ${className}` },
    el("header", { class: "finance-section-heading" }, el("h2", {}, title), action), content);
}

function empty(message) {
  return el("p", { class: "finance-empty muted" }, message);
}

function dates(locale) {
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const month = new Intl.DateTimeFormat(locale, { month: "short", year: "numeric", timeZone: "UTC" });
  return {
    day: value => day.format(new Date(`${value}T00:00:00Z`)),
    month: value => month.format(new Date(`${value}-01T00:00:00Z`)),
  };
}

function metricCards(words, summary, format, locale, trend, deltaLabel) {
  const count = new Intl.NumberFormat(locale).format(summary.overdue.length);
  const previous = trend.at(-2);
  const change = previous ? summary.spent - previous.spent : null;
  const metrics = [
    [words.net, format(summary.net), "metric-net", icon("finance")],
    [words.spending, format(summary.spent), "metric-spending",
      trend.length > 1 && trend.some(entry => entry.spent > 0n) ? sparkline(trend) : null],
    [words.income, format(summary.income), "metric-income", null],
    [words.overdueNow, count, "metric-overdue", null],
  ];
  return el("dl", { class: "finance-metrics insight-ledger" }, metrics.map(([label, value, style, graphic]) =>
    el("div", { class: `panel metric ${style}` }, el("dt", {}, label), el("dd", {
      class: (style === "metric-net" && summary.net < 0n) || (style === "metric-overdue" && summary.overdue.length)
        ? "negative-value" : null,
    }, value),
      style === "metric-spending" && graphic && change !== null
        ? el("dd", { class: "metric-comparison" }, `${change > 0n ? "+" : ""}${format(change)} ${deltaLabel}`) : null,
      graphic)));
}

function row(title, description, amount, actions = [], notes, mark, source) {
  return el("li", { class: "finance-row", "data-source": source },
    el("div", { class: "finance-row-copy" },
      el("strong", {}, title),
      description ? el("p", { class: "muted small" }, description) : null,
      mark, notes ? el("p", { class: "finance-notes small" }, notes) : null,
    ),
    el("div", { class: "finance-row-aside" },
      amount, actions.length ? el("div", { class: "finance-row-actions" }, actions) : null,
    ),
  );
}

function recordList(rows, message) {
  return rows.length ? el("ul", { class: "finance-list" }, rows) : empty(message);
}

function badge(words, status) {
  return el("span", { class: `finance-badge ${status}` }, words[status]);
}

function dueList(words, records, format, date, today, message) {
  return recordList(records.map(record =>
    row(record.name, date.day(record.nextDueDate), el("span", { class: "finance-amount" }, format(record.amountMinor)),
      [button(words.pay, "pay", { id: record.id, store: "subscriptions", disabled: renewalStatus(record, today) === "trial" })],
      null, badge(words, renewalStatus(record, today))),
  ), message);
}

function progress(value, maximum, label) {
  const scale = maximum > 0n ? Number(value * 1000n / maximum) : 0;
  return el("meter", { min: 0, max: 1000, value: Math.min(1000, scale), "aria-label": label, "aria-hidden": "true" });
}

function barList(items, format) {
  const maximum = items.reduce((max, item) => item.value > max ? item.value : max, 0n);
  return el("ul", { class: "finance-bars" }, items.map(item =>
    el("li", {},
      el("div", {}, el("span", {}, item.label), el("strong", {}, format(item.value))),
      progress(item.value, maximum, item.label)),
  ));
}

function overview(summary, words, format, date, today, trend, locale) {
  const categories = [...summary.byCategory]
    .sort((first, second) => first[1] > second[1] ? -1 : first[1] < second[1] ? 1 : 0)
    .map(([category, value]) => ({ label: words.categories[category], value }));
  return el("div", { class: "finance-grid finance-insights" },
    section(words.trend, trend.some(entry => entry.spent > 0n)
      ? spendingChart(trend, locale, format, words.trend, true) : empty(words.noTrend), null, "finance-trend"),
    section(words.spendingBreakdown, categories.length ? barList(categories, format) : empty(words.noSpending), null, "finance-breakdown"),
    section(words.overdueTitle, dueList(words, summary.overdue, format, date, today, words.noOverdue)),
    section(words.upcomingTitle, dueList(words, summary.upcoming, format, date, today, words.noUpcoming)),
  );
}

function entryActions(words, record, store) {
  return [
    button(words.edit, "edit", { id: record.id, store }),
    button(words.delete, "delete", { id: record.id, store, className: "quiet-danger" }),
  ];
}

function transactionsView(finance, words, format, date, month) {
  const rows = finance.transactions.filter(record => record.date.startsWith(month))
    .sort((first, second) => second.date.localeCompare(first.date) || second.createdAt.localeCompare(first.createdAt))
    .map(record => row(
      record.title, `${date.day(record.date)} · ${words.categories[record.category]}`,
      el("strong", { class: `finance-amount ${record.kind === "income" ? "positive-value" : ""}` },
        format(record.kind === "income" ? record.amountMinor : -record.amountMinor)),
      record.subscriptionId ? [] : entryActions(words, record, "transactions"),
      record.notes, record.subscriptionId ? el("span", { class: "finance-badge" }, words.paidEntry)
        : el("span", { class: "finance-badge" }, words[record.kind]),
      `transactions:${record.id}`,
    ));
  return section(words.transactions, recordList(rows, words.noTransactions));
}

function subscriptionsView(finance, words, format, date, today) {
  const last = new Map();
  for (const payment of finance.transactions) {
    if (payment.subscriptionId && payment.scheduledDueDate > (last.get(payment.subscriptionId)?.scheduledDueDate ?? "")) {
      last.set(payment.subscriptionId, payment);
    }
  }
  const rows = [...finance.subscriptions].sort((first, second) => Number(second.active) - Number(first.active)
    || first.nextDueDate.localeCompare(second.nextDueDate)).map(record => {
    const status = renewalStatus(record, today);
    const payment = last.get(record.id);
    const actions = entryActions(words, record, "subscriptions");
    actions.unshift(button(record.active ? words.archive : words.unarchive, "toggle", { id: record.id, store: "subscriptions" }));
    if (record.active && status !== "trial") actions.unshift(button(words.pay, "pay", { id: record.id, store: "subscriptions" }));
    return row(record.name,
      `${words.cadences[record.cadence]} · ${words.categories[record.category]} · ${date.day(record.nextDueDate)}`,
      el("strong", { class: "finance-amount" }, format(record.amountMinor)), actions, record.notes,
      el("div", { class: "payment-status" },
        badge(words, status),
        payment ? el("span", { class: "muted small" }, `${words.paid} · ${date.day(payment.date)}`) : null),
      `subscriptions:${record.id}`);
  });
  return section(words.subscriptions, recordList(rows, words.noSubscriptions),
    button(words.addSubscription, "new", { kind: "primary", store: "subscriptions", value: "new-subscriptions" }));
}

function budgetsView(finance, summary, words, format, month, locale, feedback) {
  const budgets = finance.budgets.filter(record => record.month === month)
    .sort((first, second) => first.category.localeCompare(second.category));
  return section(words.budgets, recordList(budgets.map(record => {
    const spent = record.category === "all" ? summary.spent : summary.byCategory.get(record.category) ?? 0n;
    const limit = BigInt(record.limitMinor);
    const delta = limit - spent;
    const severity = delta < 0n ? "over" : limit > 0n && spent * 5n >= limit * 4n ? "near" : null;
    const percent = limit ? new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 })
      .format(Number(spent) / Number(limit)) : feedback.zeroLimit;
    const name = record.category === "all" ? words.overall : words.categories[record.category];
    return row(name, `${words.budgetSpent} ${format(spent)} · ${words.limit} ${format(record.limitMinor)}`,
      el("strong", { class: `finance-amount ${delta < 0n ? "negative-value" : ""}` },
        `${delta < 0n ? words.overLimit : words.remaining} ${format(delta < 0n ? -delta : delta)}`),
      entryActions(words, record, "budgets"), null,
      el("div", { class: `budget-utilization ${severity ?? ""}` },
        el("p", {}, el("strong", {}, percent), severity ? feedback[severity] : null),
        progress(spent, limit || spent, name)), `budgets:${record.id}`);
  }), words.noBudgets), button(words.addBudget, "new", { kind: "primary", store: "budgets", value: "new-budgets" }));
}

const option = (key, label, selected) => el("option", { value: key, selected: selected === key }, label);

export function financeNotice(words, notice) {
  return notice ? el("p", { class: `feedback ${notice.error ? "error" : ""}`, role: notice.error ? "alert" : null },
    notice.error ? words.errors[notice.key] ?? words.errors.storageError : words[notice.key]) : null;
}

function reportingMonth(words, locale, month) {
  const [year, selected] = month.split("-");
  const formatter = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" });
  const months = Array.from({ length: 12 }, (_, index) => {
    const code = String(index + 1).padStart(2, "0");
    return option(code, formatter.format(new Date(`2000-${code}-01T00:00:00Z`)), selected);
  });
  return el("fieldset", { class: "finance-month" },
    el("legend", {}, words.month),
    el("div", { class: "finance-month-controls" },
      el("select", { "aria-label": words.monthName, "data-finance": "report-month", "data-focus": "finance-month" }, months),
      el("input", {
        type: "number", value: Number(year), min: 1, max: 9999, step: 1,
        "aria-label": words.year, "data-finance": "report-year", "data-focus": "finance-year",
      })),
  );
}

export function financePage({ finance, text, locale, view, month, today, canWrite, loading, notice }) {
  const words = text.money;
  if (!finance || !canWrite) {
    return page(pageHeader(text.finance, text.financeSummary),
      section(words.overview, empty(loading ? words.loading : words.unavailable)));
  }
  const currency = finance.financePreferences[0].currency;
  const format = currencyFormatter(locale, currency);
  const date = dates(locale);
  const summary = summarizeFinance(finance, month, today);
  const locked = finance.subscriptions.length + finance.transactions.length + finance.budgets.length > 0;
  const trend = view === "overview" ? reportTrend(finance.transactions, month, 6) : null;
  let content;
  if (trend) content = overview(summary, words, format, date, today, trend, locale);
  else if (view === "transactions") content = transactionsView(finance, words, format, date, month);
  else if (view === "subscriptions") content = subscriptionsView(finance, words, format, date, today);
  else content = budgetsView(finance, summary, words, format, month, locale, text.refinement);
  return page(
    pageHeader(text.finance, text.financeSummary, button(words.addTransaction, "new", {
      kind: "primary", store: "transactions", value: "new-transactions",
    })),
    el("div", { class: "finance-controls" },
      el("div", { class: "finance-switch", role: "group", "aria-label": text.finance },
        financeViews.map(name => el("button", {
          type: "button", "data-finance": "view", "data-value": name,
          "data-focus": `finance-${name}`, "aria-pressed": String(name === view),
        }, words[name]))),
      view !== "subscriptions" ? reportingMonth(words, locale, month) : null,
    ),
    financeNotice(words, notice),
    view === "overview" ? metricCards(words, summary, format, locale, trend, text.experience.vsPrevious) : null,
    content,
    el("div", { class: "finance-ledger" },
      icon("shield"),
      locked ? el("span", {}, `${words.ledger} · ${currency}`)
        : el("label", {}, words.ledger, el("select", { "data-finance": "currency", "data-focus": "finance-currency" },
          currencies.map(code => option(code, code, currency)))),
      locked ? null : el("span", { class: "muted small" }, words.currencyHint),
    ),
  );
}

export function categoryOptions(words, kind, selected, includeAll = false) {
  const codes = kind === "income" ? incomeCategories : expenseCategories;
  const options = codes.map(code => option(code, words.categories[code], selected));
  if (includeAll) options.unshift(option("all", words.overall, selected));
  return options;
}

function field(label, control, hint) {
  return el("label", { class: "finance-field" }, label, control, hint);
}

function input(name, value, attributes = {}) {
  return el("input", { name, value, required: true, ...attributes });
}

function notes(words, value) {
  return field(words.notes, el("textarea", { name: "notes", maxlength: "1000", rows: 3 }, value ?? ""));
}

function amount(words, label, value, currency) {
  return field(`${label} (${currency})`,
    input("amount", value, { inputmode: "decimal", maxlength: "19", "aria-describedby": "finance-amount-hint" }),
    el("span", { class: "muted small", id: "finance-amount-hint" }, words.amountHint));
}

function editableFields(words, details, locale, today, month) {
  const { store, record, currency, hadPayment } = details;
  if (store === "budgets") return [
    field(words.month, input("month", record?.month ?? month, { type: "month", min: "0001-01", max: "9999-12" })),
    field(words.category, el("select", { name: "category" }, categoryOptions(words, "expense", record?.category, true))),
    amount(words, words.limit, record ? amountInput(record.limitMinor, locale) : "", currency),
  ];
  const subscription = store === "subscriptions";
  const kind = record?.kind ?? "expense";
  return [
    field(subscription ? words.name : words.title, input("title", record?.name ?? record?.title ?? "", { maxlength: 100, autofocus: true })),
    subscription ? null : field(words.kind, el("select", { name: "kind" }, [
      option("expense", words.expense, kind), option("income", words.income, kind),
    ])),
    field(words.category, el("select", { name: "category" }, categoryOptions(words, kind, record?.category ?? (subscription ? "subscriptions" : undefined)))),
    amount(words, words.amount, record ? amountInput(record.amountMinor, locale) : "", currency),
    subscription ? field(words.cadence, el("select", { name: "cadence" },
      Object.keys(cadences).map(code => option(code, words.cadences[code], record?.cadence)))) : null,
    field(subscription ? words.nextDueDate : words.date, input(subscription ? "nextDueDate" : "date",
      record?.nextDueDate ?? record?.date ?? (subscription || today.startsWith(month) ? today : `${month}-01`), { type: "date", min: "0001-01-01", max: "9999-12-31" })),
    subscription && !hadPayment ? el("label", { class: "finance-check" },
      el("input", { type: "checkbox", name: "trial", checked: Boolean(record?.trialEndDate) }),
      el("span", {}, words.trialOption, el("small", { class: "muted" }, words.trialHint))) : null,
    subscription && hadPayment && record?.trialEndDate ? el("p", { class: "muted small" },
      `${words.paidTrialHint} · ${dates(locale).day(record.trialEndDate)}`) : null,
    notes(words, record?.notes),
  ];
}

export function financeForm(text, locale, details, today, month) {
  const words = text.money;
  const { action, store, record, currency } = details;
  const labels = {
    subscriptions: record ? words.editSubscription : words.newSubscription,
    transactions: record ? words.editTransaction : words.newTransaction,
    budgets: record ? words.editBudget : words.newBudget,
  };
  const title = action === "pay" ? words.pay : action === "delete" ? words.deleteTitle : labels[store];
  const date = dates(locale);
  let fields;
  if (action === "delete") {
    fields = [el("p", { class: "muted" }, store === "subscriptions" ? words.deleteSubscription : words.deleteEntry)];
  } else if (action === "pay") {
    fields = [
      el("p", { class: "muted" },
        `${record.name} · ${currencyFormatter(locale, currency)(record.amountMinor)} · ${date.day(record.nextDueDate)}`),
      el("p", { class: "muted" }, words.paymentHint),
      field(words.paymentDate, input("date", today, {
        type: "date", min: record.trialEndDate === record.nextDueDate ? record.trialEndDate : "0001-01-01",
        max: today, autofocus: true,
      })),
      notes(words),
    ];
  } else fields = editableFields(words, details, locale, today, month);
  return [
    el("h2", { id: "finance-dialog-title" }, title),
    el("form", { class: "finance-form" }, fields,
      el("p", { class: "feedback error", role: "alert", "data-finance-error": true, hidden: true, tabindex: "-1" }),
      el("div", { class: "button-group" },
        el("button", { type: "button", class: "button secondary", "data-finance": "cancel", autofocus: action === "delete" }, text.cancel),
        el("button", { type: "submit", class: `button ${action === "delete" ? "danger" : "primary"}` },
          action === "pay" ? words.pay : action === "delete" ? words.delete : words.save))),
  ];
}
