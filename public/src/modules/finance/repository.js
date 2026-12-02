import { workspaceWrite } from "../../core/storage.js";
import {
  advanceDueDate, currencies, FinanceError, localDate, parseAmount, validateFields, validDate,
} from "./model.js";

const writable = ["subscriptions", "transactions", "budgets"];

function editFields(store, input, current, hasPayments) {
  if (store === "budgets") {
    return { month: input.month, category: input.category, limitMinor: parseAmount(input.amount, true) };
  }
  const common = { category: input.category, amountMinor: parseAmount(input.amount), notes: String(input.notes ?? "").trim() };
  if (store === "transactions") {
    return { ...common, title: String(input.title ?? "").trim(), kind: input.kind, date: input.date };
  }
  const sameSchedule = current && input.nextDueDate === current.nextDueDate && input.cadence === current.cadence;
  return {
    ...common,
    name: String(input.title ?? "").trim(), cadence: input.cadence,
    anchorDate: sameSchedule ? current.anchorDate : input.nextDueDate,
    nextDueDate: input.nextDueDate,
    trialEndDate: hasPayments ? current.trialEndDate : input.trial === "on" ? input.nextDueDate : null,
    active: current?.active ?? true,
  };
}

function stamped(fields, previous) {
  const now = new Date().toISOString();
  return {
    ...fields, id: previous?.id ?? crypto.randomUUID(), createdAt: previous?.createdAt ?? now, updatedAt: now,
    revision: (previous?.revision ?? 0) + 1,
  };
}

function withLastPayment(tx, id, guard, callback) {
  const range = IDBKeyRange.bound([id, ""], [id, "\uffff"]);
  const request = tx.objectStore("transactions").index("payment").openKeyCursor(range, "prev");
  request.onsuccess = guard(() => callback(request.result?.key[1] ?? ""));
}

function saveEntry(tx, store, input, record, lastDue, done, write) {
  const fields = editFields(store.name, input, record, Boolean(lastDue));
  validateFields(store.name, fields);
  if (store.name === "subscriptions" && fields.nextDueDate <= lastDue) throw new FinanceError("alreadyPaidDate");
  const saved = stamped(fields, record);
  write(store, record, saved);
  done();
}

function recordPayment(tx, subscriptions, record, input, lastDue, done, write) {
  if (!record.active || record.nextDueDate <= lastDue) throw new FinanceError("financeConflict");
  if (!validDate(input.date) || input.date > localDate()) throw new FinanceError("invalidPaymentDate");
  if (record.trialEndDate === record.nextDueDate && input.date < record.trialEndDate) {
    throw new FinanceError("trialBeforeCharge");
  }
  const expense = {
    kind: "expense", title: record.name, category: record.category, amountMinor: record.amountMinor,
    date: input.date, notes: String(input.notes ?? "").trim(), subscriptionId: record.id, scheduledDueDate: record.nextDueDate,
  };
  validateFields("transactions", expense);
  const nextDueDate = advanceDueDate(record.nextDueDate, record.anchorDate, record.cadence);
  write(tx.objectStore("transactions"), undefined, stamped(expense), { insert: true });
  write(subscriptions, record, stamped({ ...record, nextDueDate }, record));
  done();
}

function handleEntry(tx, command, guard, done, write) {
  const { store: name, action, entry, input } = command;
  const store = tx.objectStore(name);
  if (!entry) {
    if (action !== "save") throw new FinanceError("financeConflict");
    saveEntry(tx, store, input, undefined, "", done, write);
    return;
  }
  const request = store.get(entry.id);
  request.onsuccess = guard(() => {
    const record = request.result;
    if (!record || record.revision !== entry.revision || (name === "transactions" && record.subscriptionId)) {
      throw new FinanceError("financeConflict");
    }
    if (action === "delete") {
      write(store, record);
      done();
    } else if (action === "toggle" && name === "subscriptions") {
      write(store, record, stamped({ ...record, active: !record.active }, record));
      done();
    } else if (action === "save" && name !== "subscriptions") {
      saveEntry(tx, store, input, record, "", done, write);
    } else if (name === "subscriptions" && ["save", "pay"].includes(action)) {
      withLastPayment(tx, record.id, guard, lastDue => {
        if (action === "pay") recordPayment(tx, store, record, input, lastDue, done, write);
        else saveEntry(tx, store, input, record, lastDue, done, write);
      });
    } else throw new FinanceError("financeConflict");
  });
}

export async function changeFinance(database, command, expectedGeneration, expectedCurrency) {
  if (command.action !== "currency" && !writable.includes(command.store)) throw new FinanceError("financeConflict");
  try {
    await workspaceWrite(database, (tx, complete, guard, write) => {
      const meta = tx.objectStore("meta");
      const request = meta.get("state");
      const ledger = tx.objectStore("financePreferences").get("finance");
      ledger.onsuccess = guard(() => {
        const state = request.result;
        if (!state || state.restoreGeneration !== expectedGeneration || ledger.result?.currency !== expectedCurrency) {
          throw new FinanceError("financeConflict");
        }
        const done = () => {
          meta.put({ ...state, dataRevision: state.dataRevision + 1 });
          complete();
        };
        if (command.action !== "currency") {
          handleEntry(tx, command, guard, done, write);
          return;
        }
        if (!currencies.includes(command.currency)) throw new FinanceError("invalidCurrency");
        const counts = writable.map(store => tx.objectStore(store).count());
        counts.at(-1).onsuccess = guard(() => {
          if (counts.some(count => count.result > 0)) throw new FinanceError("currencyLocked");
          write(tx.objectStore("financePreferences"), ledger.result, { id: "finance", currency: command.currency });
          done();
        });
      });
    });
  } catch (error) {
    if (error.name === "ConstraintError") {
      throw new FinanceError(command.store === "budgets" ? "duplicateBudget" : "financeConflict");
    }
    throw error;
  }
}
