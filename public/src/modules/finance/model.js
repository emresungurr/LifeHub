import { exactKeys, monthLength, uuidPattern, validDate, validInstant } from "../../core/validation.js";

export { exactKeys, validDate, validInstant } from "../../core/validation.js";

export const currencies = ["TRY", "USD", "EUR", "GBP"];
export const expenseCategories = [
  "housing", "utilities", "food", "transport", "health", "education", "entertainment", "subscriptions", "shopping", "other",
];
export const incomeCategories = ["salary", "freelance", "gift", "other"];
export const cadences = { monthly: 1, quarterly: 3, yearly: 12 };
export const financeStores = ["financePreferences", "subscriptions", "transactions", "budgets"];
export const defaultLedger = { id: "finance", currency: "TRY" };

export class FinanceError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export function emptyFinance() {
  return { financePreferences: [{ ...defaultLedger }], subscriptions: [], transactions: [], budgets: [] };
}

function dateString(year, month, day) {
  return [String(year).padStart(4, "0"), String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("-");
}

export function localDate(date = new Date()) {
  return dateString(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

function shiftedMonth(value, offset) {
  const [year, month] = value.split("-").map(Number);
  const index = year * 12 + month - 1 + offset;
  return [Math.floor(index / 12), ((index % 12) + 12) % 12 + 1];
}

export function advanceDueDate(dueDate, anchorDate, cadence) {
  if (!validDate(dueDate) || !validDate(anchorDate) || !Object.hasOwn(cadences, cadence)) {
    throw new FinanceError("invalidDate");
  }
  const [year, month] = shiftedMonth(dueDate, cadences[cadence]);
  const day = Math.min(Number(anchorDate.slice(8)), monthLength(year, month));
  if (year > 9999) throw new FinanceError("invalidDate");
  return dateString(year, month, day);
}

export function renewalStatus(subscription, today) {
  if (!subscription.active) return "archived";
  if (subscription.trialEndDate === subscription.nextDueDate && today < subscription.nextDueDate) return "trial";
  if (subscription.nextDueDate < today) return "overdue";
  return subscription.nextDueDate === today ? "dueToday" : "upcoming";
}

export function parseAmount(value, allowZero = false) {
  const match = typeof value === "string" && /^(\d{1,16})(?:[.,](\d{1,2}))?$/.exec(value.trim());
  if (!match) throw new FinanceError("invalidAmount");
  const minor = BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
  if ((!allowZero && minor === 0n) || minor > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new FinanceError("invalidAmount");
  }
  return Number(minor);
}

export function amountInput(minor, locale) {
  const amount = BigInt(minor);
  const separator = locale === "tr" ? "," : ".";
  return `${amount / 100n}${separator}${String(amount % 100n).padStart(2, "0")}`;
}

export function currencyFormatter(locale, currency) {
  const formatter = new Intl.NumberFormat(locale, {
    style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
  return minor => {
    const amount = BigInt(minor);
    const absolute = amount < 0n ? -amount : amount;
    const whole = amount < 0n && absolute < 100n ? -0 : amount / 100n;
    const fraction = String(absolute % 100n).padStart(2, "0");
    return formatter.formatToParts(whole).map(part => part.type === "fraction" ? fraction : part.value).join("");
  };
}

function requiredText(value, maximum) {
  return typeof value === "string" && value === value.trim() && value.length > 0 && value.length <= maximum;
}

function validNotes(value) {
  return typeof value === "string" && value === value.trim() && value.length <= 1000;
}

function validMinor(value, min = 1) {
  return Number.isSafeInteger(value) && value >= min;
}

export function validateFields(store, fields) {
  if (store === "subscriptions") {
    if (!requiredText(fields.name, 100)) throw new FinanceError("invalidTitle");
    if (!expenseCategories.includes(fields.category) || !Object.hasOwn(cadences, fields.cadence)) {
      throw new FinanceError("invalidCategory");
    }
    if (!validMinor(fields.amountMinor)) throw new FinanceError("invalidAmount");
    if (!validDate(fields.anchorDate) || !validDate(fields.nextDueDate) || fields.nextDueDate < fields.anchorDate
      || (fields.trialEndDate !== null && (!validDate(fields.trialEndDate) || fields.trialEndDate > fields.nextDueDate))) {
      throw new FinanceError("invalidDate");
    }
    const [year, month, day] = fields.nextDueDate.split("-").map(Number);
    const [anchorYear, anchorMonth, anchorDay] = fields.anchorDate.split("-").map(Number);
    if (((year - anchorYear) * 12 + month - anchorMonth) % cadences[fields.cadence] !== 0
      || day !== Math.min(anchorDay, monthLength(year, month))) throw new FinanceError("invalidDate");
  } else if (store === "transactions") {
    if (!requiredText(fields.title, 100)) throw new FinanceError("invalidTitle");
    if (!["income", "expense"].includes(fields.kind)
      || !(fields.kind === "income" ? incomeCategories : expenseCategories).includes(fields.category)) {
      throw new FinanceError("invalidCategory");
    }
    if (!validMinor(fields.amountMinor)) throw new FinanceError("invalidAmount");
    if (!validDate(fields.date)) throw new FinanceError("invalidDate");
  } else {
    if (!validDate(`${fields.month}-01`)) throw new FinanceError("invalidDate");
    if (fields.category !== "all" && !expenseCategories.includes(fields.category)) {
      throw new FinanceError("invalidCategory");
    }
    if (!validMinor(fields.limitMinor, 0)) throw new FinanceError("invalidAmount");
  }
  if (store !== "budgets" && !validNotes(fields.notes)) throw new FinanceError("invalidNotes");
}

const recordKeys = ["id", "createdAt", "updatedAt", "revision"];
const fieldsByStore = {
  subscriptions: ["name", "category", "amountMinor", "cadence", "anchorDate", "nextDueDate", "trialEndDate", "active", "notes"],
  transactions: ["kind", "title", "category", "amountMinor", "date", "notes"],
  budgets: ["month", "category", "limitMinor"],
};

function validateRecord(store, record) {
  const keys = [...recordKeys, ...fieldsByStore[store]];
  const linked = store === "transactions" && record !== null && typeof record === "object" && Object.hasOwn(record, "subscriptionId");
  if (linked) keys.push("subscriptionId", "scheduledDueDate");
  if (!exactKeys(record, keys) || typeof record.id !== "string" || !uuidPattern.test(record.id)
    || !validInstant(record.createdAt) || !validInstant(record.updatedAt) || !validMinor(record.revision)) {
    throw new FinanceError("invalidBackup");
  }
  if (store === "subscriptions" && typeof record.active !== "boolean") throw new FinanceError("invalidBackup");
  if (linked && (record.kind !== "expense" || typeof record.subscriptionId !== "string"
    || !uuidPattern.test(record.subscriptionId) || !validDate(record.scheduledDueDate))) {
    throw new FinanceError("invalidBackup");
  }
  validateFields(store, record);
  return Object.fromEntries(keys.map(key => [key, record[key]]));
}

export function validateFinance(stores) {
  const { financePreferences } = stores;
  if (!Array.isArray(financePreferences) || financePreferences.length !== 1
    || !exactKeys(financePreferences[0], ["id", "currency"]) || financePreferences[0].id !== "finance"
    || !currencies.includes(financePreferences[0].currency)) throw new FinanceError("invalidBackup");
  const result = { financePreferences: [{ ...financePreferences[0] }] };
  for (const store of Object.keys(fieldsByStore)) {
    if (!Array.isArray(stores[store])) throw new FinanceError("invalidBackup");
    result[store] = stores[store].map(record => validateRecord(store, record));
    if (new Set(result[store].map(record => record.id)).size !== result[store].length) throw new FinanceError("invalidBackup");
  }

  const budgetKeys = new Set(result.budgets.map(record => `${record.month}/${record.category}`));
  if (budgetKeys.size !== result.budgets.length) throw new FinanceError("invalidBackup");
  const paymentKeys = new Set();
  const latest = new Map();
  for (const record of result.transactions) {
    if (!record.subscriptionId) continue;
    const key = `${record.subscriptionId}/${record.scheduledDueDate}`;
    if (paymentKeys.has(key)) throw new FinanceError("invalidBackup");
    paymentKeys.add(key);
    if (record.scheduledDueDate > (latest.get(record.subscriptionId) ?? "")) {
      latest.set(record.subscriptionId, record.scheduledDueDate);
    }
  }
  if (result.subscriptions.some(record => record.nextDueDate <= (latest.get(record.id) ?? ""))) {
    throw new FinanceError("invalidBackup");
  }
  return result;
}

export function summarizeFinance(finance, month, today) {
  const monthly = finance.transactions.filter(record => record.date.startsWith(month));
  let income = 0n;
  let spent = 0n;
  const byCategory = new Map();
  for (const record of monthly) {
    const amount = BigInt(record.amountMinor);
    if (record.kind === "income") income += amount;
    else {
      spent += amount;
      byCategory.set(record.category, (byCategory.get(record.category) ?? 0n) + amount);
    }
  }
  const due = finance.subscriptions.filter(record => record.active)
    .sort((first, second) => first.nextDueDate.localeCompare(second.nextDueDate));
  return {
    income, spent, net: income - spent, byCategory,
    overdue: due.filter(record => record.nextDueDate < today),
    upcoming: due.filter(record => record.nextDueDate >= today),
  };
}

export function spendingTrend(transactions, month) {
  const totals = Array.from({ length: 6 }, (_, index) => {
    const [year, number] = shiftedMonth(month, index - 5);
    return { month: dateString(year, number, 1).slice(0, 7), spent: 0n };
  }).filter(entry => !entry.month.startsWith("0000"));
  const byMonth = new Map(totals.map(entry => [entry.month, entry]));
  for (const record of transactions) {
    const entry = byMonth.get(record.date.slice(0, 7));
    if (entry && record.kind === "expense") entry.spent += BigInt(record.amountMinor);
  }
  return totals;
}
