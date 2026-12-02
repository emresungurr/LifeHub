import assert from "node:assert/strict";
import { test } from "node:test";
import { watchInstallation } from "../public/src/core/install.js";

function setup(t, standalone) {
  const browserWindow = new EventTarget();
  const display = new EventTarget();
  display.matches = false;
  for (const [key, value] of Object.entries({
    window: browserWindow, navigator: { standalone }, matchMedia: () => display,
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }
  const states = [];
  const install = watchInstallation(state => states.push(state));
  return { browserWindow, display, install, states };
}

test("the browser prompt is offered only when available and consumed once", async t => {
  const { browserWindow, install, states } = setup(t, false);
  assert.deepEqual(states, ["guide"]);
  assert.equal(await install(), false);
  const request = new Event("beforeinstallprompt", { cancelable: true });
  let prompts = 0;
  request.prompt = async () => { prompts++; };
  browserWindow.dispatchEvent(request);
  assert.equal(request.defaultPrevented, true);
  assert.equal(states.at(-1), "offer");
  assert.equal(await install(), true);
  assert.equal(await install(), false);
  assert.equal(prompts, 1);
  browserWindow.dispatchEvent(new Event("appinstalled"));
  assert.equal(states.at(-1), "installed");
});

test("standalone detection supports the Safari flag and display-mode changes", t => {
  const { display, states } = setup(t, true);
  assert.deepEqual(states, ["standalone"]);
  display.matches = true;
  display.dispatchEvent(new Event("change"));
  assert.equal(states.at(-1), "standalone");
});
