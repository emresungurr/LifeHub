import { exactKeys, uuidPattern, validInstant } from "../../core/validation.js";

export const vaultStores = ["collections", "bookmarks", "notes"];
export const itemStores = ["bookmarks", "notes"];

export class VaultError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export function emptyVault() {
  return { collections: [], bookmarks: [], notes: [] };
}

const fields = {
  collections: ["name", "description"],
  bookmarks: ["url", "title", "collectionId", "description", "tags"],
  notes: ["title", "body", "collectionId", "tags"],
};

function isId(value) {
  return typeof value === "string" && uuidPattern.test(value);
}

function validText(value, max, min = 0) {
  return typeof value === "string" && value === value.trim() && value.length >= min && value.length <= max;
}

export function bookmarkUrl(value) {
  if (!validText(value, 2048, 1) || !/^https?:\/\//i.test(value) || /[\s\\\x00-\x1F\x7F]/u.test(value)) {
    throw new VaultError("invalidUrl");
  }
  // Require a nonempty authority before URL parsing can normalize extra slashes.
  const authority = value.split(/[/?#]/, 3)[2];
  if (!authority || authority.includes("@")) throw new VaultError("invalidUrl");
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new VaultError("invalidUrl");
  }
  if (!["http:", "https:"].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password
    || parsed.href.length > 2048) throw new VaultError("invalidUrl");
  return parsed.href;
}

function validTags(tags) {
  return Array.isArray(tags) && tags.length <= 20
    && tags.every(tag => validText(tag, 48, 1) && tag === tag.normalize("NFC") && !/[,\r\n]/u.test(tag))
    && new Set(tags).size === tags.length;
}

export function vaultFieldsFromForm(store, input) {
  if (store === "collections") return { name: input.name.trim(), description: input.description.trim() };
  const tags = [...new Set(input.tags.split(",").map(tag => tag.trim().normalize("NFC")).filter(Boolean))];
  const common = { title: input.title.trim(), collectionId: input.collectionId || null, tags };
  if (store === "bookmarks") {
    return { ...common, description: input.description.trim(), url: bookmarkUrl(input.url.trim()) };
  }
  return { ...common, body: input.body };
}

export function validateVaultFields(store, record) {
  if (store === "collections") {
    if (!validText(record.name, 100, 1)) throw new VaultError("invalidTitle");
    if (!validText(record.description, 1000)) throw new VaultError("invalidText");
    return;
  }
  if (!validText(record.title, 120, 1)) throw new VaultError("invalidTitle");
  if (record.collectionId !== null && !isId(record.collectionId)) throw new VaultError("invalidCollection");
  if (!validTags(record.tags)) throw new VaultError("invalidTags");
  if (store === "bookmarks") {
    bookmarkUrl(record.url);
    if (!validText(record.description, 1000)) throw new VaultError("invalidText");
  } else if (typeof record.body !== "string" || record.body.length > 50000) {
    throw new VaultError("invalidText");
  }
}

export function validateVault(stores) {
  const result = emptyVault();
  const collections = new Set();
  for (const store of vaultStores) {
    if (!Array.isArray(stores[store])) throw new VaultError("invalidBackup");
    const keys = ["id", "revision", "createdAt", "updatedAt", ...fields[store]];
    const ids = new Set();
    result[store] = stores[store].map(record => {
      if (!exactKeys(record, keys) || !isId(record.id) || ids.has(record.id)
        || !Number.isSafeInteger(record.revision) || record.revision < 1
        || !validInstant(record.createdAt) || !validInstant(record.updatedAt)) throw new VaultError("invalidBackup");
      validateVaultFields(store, record);
      if (store === "collections") collections.add(record.id);
      else if (record.collectionId !== null && !collections.has(record.collectionId)) throw new VaultError("invalidBackup");
      ids.add(record.id);
      const clean = Object.fromEntries(keys.map(key => [key, record[key]]));
      if (store === "bookmarks") clean.url = bookmarkUrl(record.url);
      if (store !== "collections") clean.tags = [...record.tags];
      return clean;
    });
  }
  return result;
}

function folded(value, locale) {
  return value.normalize("NFC").toLocaleLowerCase(locale).normalize("NFC");
}

export function matchingItems(vault, { query, kind, collection }, locale) {
  const terms = folded(query, locale).trim().split(/\s+/u).filter(Boolean);
  const items = [];
  for (const store of itemStores) {
    if (kind !== "all" && kind !== store) continue;
    for (const record of vault[store]) {
      if (collection !== "all" && record.collectionId !== (collection || null)) continue;
      const text = terms.length ? [record.title, record.body, record.description, record.url, ...record.tags]
        .filter(Boolean).map(value => folded(value, locale)) : [];
      if (terms.every(term => text.some(value => value.includes(term)))) items.push({ store, record });
    }
  }
  return items.sort((first, second) => second.record.updatedAt.localeCompare(first.record.updatedAt)
    || first.record.title.localeCompare(second.record.title, locale)
    || first.record.id.localeCompare(second.record.id));
}
