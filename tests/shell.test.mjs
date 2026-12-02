import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";

const publicFiles = new URL("../public/", import.meta.url);
const scope = "https://example.test/lifehub/";
const worker = await readFile(new URL("sw.js", publicFiles), "utf8");

function harness({ addAll, match = async () => undefined, keys = async () => [], remove = async () => true }) {
  const handlers = {};
  const seen = { claim: 0, update: 0 };
  runInNewContext(worker, {
    URL, Request, Response,
    caches: { open: async () => ({ addAll }), match, keys, delete: remove },
    self: {
      navigator: { language: "en" },
      clients: { claim: async () => { seen.claim++; } },
      registration: { scope, update: async () => { seen.update++; } },
      addEventListener(name, listener) { handlers[name] = listener; },
    },
  });
  return { handlers, seen };
}

function lifecycle(listener) {
  let promise;
  listener({ waitUntil: value => { promise = value; } });
  return promise;
}

async function request(handlers, url, mode = "same-origin", method = "GET") {
  let response;
  let lifetime;
  handlers.fetch({
    request: { url, mode, method },
    respondWith: value => { response = value; }, waitUntil: value => { lifetime = value; },
  });
  await lifetime;
  return response;
}

test("the release includes every shipped static asset and pins its exact file contents", async () => {
  const files = (await readdir(publicFiles, { recursive: true, withFileTypes: true }))
    .filter(entry => entry.isFile())
    .map(entry => pathToFileURL(resolve(entry.parentPath, entry.name)).href.slice(publicFiles.href.length))
    .filter(path => path !== "sw.js" && !path.split("/").some(part => part.startsWith(".")))
    .sort();
  let precached;
  const { handlers } = harness({ addAll: async requests => { precached = Array.from(requests); } });
  await lifecycle(handlers.install);
  assert.deepEqual(precached.map(item => item.url.slice(scope.length)).sort(), files);
  for (const item of precached) {
    const data = await readFile(new URL(item.url.slice(scope.length), publicFiles));
    assert.ok(item.url.startsWith(scope));
    assert.equal(item.integrity, "sha256-" + createHash("sha256").update(data).digest("base64"));
    assert.equal(item.redirect, "error");
  }
});

test("scope navigation serves the release shell and leaves external or unlisted requests alone", async () => {
  const body = new Response("cached app shell");
  const sprite = new Response("cached SVG symbol sprite");
  const files = new Map([[scope + "index.html", body], [scope + "assets/icons/ui.svg", sprite]]);
  const { handlers } = harness({
    match: async (url, options) => options.cacheName.startsWith(`lifehub:${scope}`) ? files.get(url) : undefined,
  });
  assert.equal(await request(handlers, scope + "?launch=1", "navigate"), body);
  assert.equal(await request(handlers, scope + "index.html", "navigate"), body);
  assert.equal(await request(handlers, scope + "assets/icons/ui.svg#monitor"), sprite);
  assert.equal(await request(handlers, scope + "assets/icons/ui.svg?other=1#monitor"), undefined);
  assert.equal(await request(handlers, scope + "missing", "navigate"), undefined);
  assert.equal(await request(handlers, scope + "index.html", "navigate", "POST"), undefined);
  assert.equal(await request(handlers, "https://other.test/index.html", "navigate"), undefined);
});

test("missing assets are repaired once per concurrent burst using the full release", async () => {
  let completed = false;
  let repairs = 0;
  const { handlers } = harness({
    match: async () => completed ? new Response("repaired") : undefined,
    addAll: async requests => {
      repairs++;
      assert.ok(requests.length > 20);
      await Promise.resolve();
      completed = true;
    },
  });
  const results = await Promise.all([
    request(handlers, scope, "navigate"), request(handlers, scope + "styles/app.css"),
  ]);
  assert.equal(repairs, 1);
  assert.deepEqual(await Promise.all(results.map(response => response.text())), ["repaired", "repaired"]);
});

test("failed repair does not serve mismatched assets and offers a navigation recovery page", async () => {
  const { handlers, seen } = harness({ addAll: async () => { throw new Error("Mismatch"); } });
  const navigation = await request(handlers, scope, "navigate");
  assert.equal(navigation.status, 503);
  assert.match(await navigation.text(), /LifeHub needs to reconnect/);
  assert.equal(seen.update, 1);
  const asset = await request(handlers, scope + "styles/app.css");
  assert.equal(asset.type, "error");
});

test("activation only removes earlier releases for its own scope", async () => {
  const removed = [];
  const prefix = `lifehub:${scope}:`;
  const keys = [prefix + "m6.4", prefix + "m7.0-old", prefix + "m999.0-new",
    "lifehub:https://example.test/other/:m6.4", "unrelated"];
  const { handlers, seen } = harness({
    keys: async () => keys, remove: async name => { removed.push(name); return true; },
  });
  await lifecycle(handlers.activate);
  assert.equal(seen.claim, 1);
  assert.deepEqual(removed, keys.slice(0, 2));
});

test("manifest start URL, stable identity, and maskable icons resolve inside the app", async () => {
  const manifest = JSON.parse(await readFile(new URL("manifest.webmanifest", publicFiles), "utf8"));
  assert.equal(manifest.id, "./");
  assert.equal(manifest.scope, "./");
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.display, "standalone");
  assert.ok(manifest.icons.some(icon => icon.purpose.split(" ").includes("maskable")));
  for (const icon of manifest.icons) {
    const source = new URL(icon.src, publicFiles);
    assert.ok(source.href.startsWith(publicFiles.href));
    const data = await readFile(source);
    assert.equal(data.subarray(1, 4).toString(), "PNG");
    assert.equal(icon.sizes, `${data.readUInt32BE(16)}x${data.readUInt32BE(20)}`);
  }
});
