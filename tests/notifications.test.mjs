import assert from "node:assert/strict";
import test from "node:test";
import { sendTestNotification } from "../public/src/modules/workspace/notifications.js";

test("test notifications report permission, service worker acceptance, page acknowledgement and failure", async () => {
  const names = ["isSecureContext", "Notification", "navigator"];
  const original = names.map(name => Object.getOwnPropertyDescriptor(globalThis, name));
  let permission = "default";
  let workerAccepts = true;
  let pageOutcome = "show";
  const requests = [];
  class PageNotification extends EventTarget {
    static get permission() { return permission; }
    static requestPermission() { assert.fail("Test action must not request permission"); }
    constructor(title, options) {
      super();
      requests.push(["page", title, options]);
      queueMicrotask(() => this.dispatchEvent(new Event(pageOutcome)));
    }
  }
  const worker = {
    active: {},
    async showNotification(title, options) {
      requests.push(["worker", title, options]);
      if (!workerAccepts) throw new Error("Rejected by worker");
    },
  };
  const mocks = [true, PageNotification, { serviceWorker: { getRegistration: async () => worker } }];
  names.forEach((name, index) => Object.defineProperty(globalThis, name, { configurable: true, value: mocks[index] }));
  try {
    const text = { testTitle: "Test", testBody: "Test body" };
    assert.equal(await sendTestNotification(text), "testPermission");
    assert.deepEqual(requests, []);
    permission = "granted";
    assert.equal(await sendTestNotification(text), "testWorker");
    workerAccepts = false;
    assert.equal(await sendTestNotification(text), "testPage");
    pageOutcome = "error";
    assert.equal(await sendTestNotification(text), "testFailed");
    assert.deepEqual(requests.map(([method]) => method), ["worker", "worker", "page", "worker", "page"]);
    assert.ok(requests.every(([, , options]) => options.tag === "lifehub-notification-test"));
  } finally {
    names.forEach((name, index) => {
      if (original[index]) Object.defineProperty(globalThis, name, original[index]);
      else delete globalThis[name];
    });
  }
});
