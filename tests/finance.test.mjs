import assert from "node:assert/strict";
import { test } from "node:test";
import {
  advanceDueDate, amountInput, currencyFormatter, emptyFinance, parseAmount,
  renewalStatus, spendingTrend, summarizeFinance, validDate,
} from "../public/src/modules/finance/model.js";

test("decimal input converts directly to integer minor units", () => {
  assert.equal(parseAmount(" 123.45 "), 12345);
  assert.equal(parseAmount("0,1"), 10);
  assert.equal(parseAmount("0", true), 0);
  assert.equal(parseAmount("90071992547409.91"), Number.MAX_SAFE_INTEGER);
  for (const input of ["0", "-1", "+1", "1.005", "1,000.00", "1e2", "Infinity", "90071992547409.92"]) {
    assert.throws(() => parseAmount(input), { code: "invalidAmount" });
  }
});

test("TRY and other supported currencies format exact fractions even for large totals", () => {
  assert.equal(amountInput(1001, "tr"), "10,01");
  assert.equal(currencyFormatter("en-US", "USD")(-1n), "-$0.01");
  assert.equal(currencyFormatter("en-US", "USD")(900719925474099301n), "$9,007,199,254,740,993.01");
  assert.match(currencyFormatter("tr-TR", "TRY")(1501n), /15,01/);
});

test("civil dates reject overflow and account for leap-century years", () => {
  assert.ok(validDate("2000-02-29"));
  for (const date of ["0000-01-01", "1900-02-29", "2026-02-29", "2026-04-31", "2026-01-00", "2026-2-01"]) {
    assert.equal(validDate(date), false);
  }
  assert.throws(() => advanceDueDate("9999-12-31", "9999-12-31", "monthly"), { code: "invalidDate" });
});

test("monthly and quarterly schedules return to their original day after a short month", () => {
  const anchor = "2024-01-31";
  const february = advanceDueDate(anchor, anchor, "monthly");
  assert.equal(february, "2024-02-29");
  assert.equal(advanceDueDate(february, anchor, "monthly"), "2024-03-31");
  const april = advanceDueDate(anchor, anchor, "quarterly");
  assert.equal(april, "2024-04-30");
  assert.equal(advanceDueDate(april, anchor, "quarterly"), "2024-07-31");
});

test("yearly February 29 schedules return to leap day", () => {
  const anchor = "2024-02-29";
  assert.equal(advanceDueDate(anchor, anchor, "yearly"), "2025-02-28");
  assert.equal(advanceDueDate("2027-02-28", anchor, "yearly"), "2028-02-29");
});

test("a free trial becomes due and then overdue without producing a payment", () => {
  const subscription = { active: true, trialEndDate: "2026-12-06", nextDueDate: "2026-12-06" };
  assert.equal(renewalStatus(subscription, "2026-12-05"), "trial");
  assert.equal(renewalStatus(subscription, "2026-12-06"), "dueToday");
  assert.equal(renewalStatus(subscription, "2026-12-07"), "overdue");
  assert.equal(renewalStatus({ ...subscription, active: false }, "2026-12-07"), "archived");
});

test("month totals, category spending, and trends use recorded amounts only", () => {
  const finance = {
    ...emptyFinance(),
    transactions: [
      { kind: "income", date: "2026-12-01", amountMinor: 2000, category: "salary" },
      { kind: "expense", date: "2026-12-01", amountMinor: 100, category: "food" },
      { kind: "expense", date: "2026-12-31", amountMinor: 200, category: "food" },
      { kind: "expense", date: "2026-11-01", amountMinor: 55, category: "transport" },
    ],
    subscriptions: [
      { active: true, nextDueDate: "2026-11-30" }, { active: false, nextDueDate: "2026-11-29" },
      { active: true, nextDueDate: "2026-12-25" },
    ],
  };
  const summary = summarizeFinance(finance, "2026-12", "2026-12-01");
  assert.deepEqual([summary.income, summary.spent, summary.net], [2000n, 300n, 1700n]);
  assert.deepEqual([...summary.byCategory], [["food", 300n]]);
  assert.equal(summary.overdue.length, 1);
  assert.equal(summary.upcoming.length, 1);
  const trend = spendingTrend(finance.transactions, "2026-12");
  assert.equal(trend.length, 6);
  assert.deepEqual(trend.slice(-2), [{ month: "2026-11", spent: 55n }, { month: "2026-12", spent: 300n }]);
});
