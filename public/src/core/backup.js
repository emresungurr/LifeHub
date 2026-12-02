import { exactKeys, validInstant } from "./validation.js";
import { financeStores, validateFinance } from "../modules/finance/model.js";
import { studyStores, validateStudy } from "../modules/study/model.js";
import { vaultStores, validateVault } from "../modules/vault/model.js";

import { plannerStores, validatePlanner } from "../modules/planner/model.js";

export const BACKUP_LIMIT = 64 * 1024 * 1024;
export const SCHEMA_VERSION = 5;
const FORMAT_VERSION = 1;
const FORMAT = "lifehub-backup";

export function initialPreferences(languages = []) {
  const locale = languages
    .map(language => language.toLowerCase().split("-")[0])
    .find(language => language === "en" || language === "tr") ?? "en";
  return { id: "preferences", locale, theme: "system" };
}

export class LifeHubError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export function validatedPreferences(value) {
  if (!exactKeys(value, ["id", "locale", "theme"]) || value.id !== "preferences"
    || !["en", "tr"].includes(value.locale) || !["system", "light", "dark"].includes(value.theme)) {
    throw new LifeHubError("invalidBackup");
  }
  return { id: "preferences", locale: value.locale, theme: value.theme };
}

export function validateBackup(value) {
  if (!exactKeys(value, ["format", "formatVersion", "schemaVersion", "exportedAt", "stores"])
    || value.format !== FORMAT || !Number.isSafeInteger(value.formatVersion)
    || !Number.isSafeInteger(value.schemaVersion) || value.formatVersion < 1 || value.schemaVersion < 1) {
    throw new LifeHubError("invalidBackup");
  }
  if (value.formatVersion !== FORMAT_VERSION || value.schemaVersion > SCHEMA_VERSION) {
    throw new LifeHubError("unsupportedBackup");
  }
  const stores = ["settings",
    ...(value.schemaVersion >= 2 ? financeStores : []),
    ...(value.schemaVersion >= 3 ? studyStores : []),
    ...(value.schemaVersion >= 4 ? vaultStores : []),
    ...(value.schemaVersion >= 5 ? plannerStores : []),
  ];
  if (!validInstant(value.exportedAt) || !exactKeys(value.stores, stores)
    || !Array.isArray(value.stores.settings) || value.stores.settings.length !== 1) {
    throw new LifeHubError("invalidBackup");
  }
  try {
    const finance = value.schemaVersion >= 2 ? validateFinance(value.stores) : {};
    const study = value.schemaVersion >= 3 ? validateStudy(value.stores) : {};
    const vault = value.schemaVersion >= 4 ? validateVault(value.stores) : {};
    const planner = value.schemaVersion >= 5 ? validatePlanner(value.stores) : {};
    return {
      format: FORMAT, formatVersion: FORMAT_VERSION, schemaVersion: value.schemaVersion,
      exportedAt: value.exportedAt, stores: { settings: [validatedPreferences(value.stores.settings[0])], ...finance, ...study, ...vault, ...planner },
    };
  } catch {
    throw new LifeHubError("invalidBackup");
  }
}

export async function readBackup(file) {
  if (file.size > BACKUP_LIMIT) throw new LifeHubError("largeBackup");
  let text;
  try {
    text = await file.text();
  } catch {
    throw new LifeHubError("unreadableBackup");
  }
  let value;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new LifeHubError("invalidBackup");
  }
  return validateBackup(value);
}

export function makeBackup(stores, date = new Date()) {
  return validateBackup({
    format: FORMAT, formatVersion: FORMAT_VERSION, schemaVersion: SCHEMA_VERSION,
    exportedAt: date.toISOString(), stores,
  });
}

const encoder = new TextEncoder();

function backupHeader({ stores, ...header }) {
  return JSON.stringify(header, null, 2).slice(0, -2) + ',\n  "stores": {';
}

function backupRecordBytes(record) {
  // Each record contributes its JSON plus indentation, a newline and a separator.
  return encoder.encode(JSON.stringify(record)).byteLength + 8;
}

export function measureBackupCapacity(stores) {
  // ISO timestamps for the current format have a fixed width.
  const header = backupHeader({ format: FORMAT, formatVersion: FORMAT_VERSION, schemaVersion: SCHEMA_VERSION,
    exportedAt: "2000-01-01T00:00:00.000Z", stores });
  const counts = {};
  let bytes = encoder.encode(header + "\n  }\n}\n").byteLength;
  for (const [name, records] of Object.entries(stores)) {
    if (Object.keys(counts).length) bytes++;
    counts[name] = records.length;
    bytes += encoder.encode(`\n    ${JSON.stringify(name)}: []`).byteLength;
    // The closing array line adds five bytes, offset by the missing first comma.
    if (records.length) bytes += 4;
    for (const record of records) bytes += backupRecordBytes(record);
  }
  return { bytes, counts };
}

export function updateBackupCapacity(capacity, name, previous, next) {
  const before = capacity.counts[name];
  const after = before + Number(Boolean(next)) - Number(Boolean(previous));
  capacity.bytes += (next ? backupRecordBytes(next) : 0) - (previous ? backupRecordBytes(previous) : 0)
    + (Number(after > 0) - Number(before > 0)) * 4;
  capacity.counts[name] = after;
}

export function enforceBackupCapacity(before, after) {
  if (after > BACKUP_LIMIT && after > before) throw new LifeHubError("backupCapacityExceeded");
}

export function backupFile(backup) {
  const safeBackup = validateBackup(backup);
  const { stores } = safeBackup;
  const parts = [];
  let size = 0;
  function append(text) {
    const bytes = encoder.encode(text);
    size += bytes.byteLength;
    if (size > BACKUP_LIMIT) throw new LifeHubError("largeBackup");
    parts.push(bytes);
  }
  append(backupHeader(safeBackup));
  let storeSeparator = "";
  for (const [name, records] of Object.entries(stores)) {
    append(`${storeSeparator}\n    ${JSON.stringify(name)}: [`);
    let recordSeparator = "";
    for (const record of records) {
      append(`${recordSeparator}\n      ${JSON.stringify(record)}`);
      recordSeparator = ",";
    }
    append(records.length ? "\n    ]" : "]");
    storeSeparator = ",";
  }
  append("\n  }\n}\n");
  const blob = new Blob(parts, { type: "application/json" });
  return { blob, name: `lifehub-backup-${safeBackup.exportedAt.slice(0, 10)}.json` };
}
