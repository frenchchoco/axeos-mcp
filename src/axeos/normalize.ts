import type { AsicEnvelope, FirmwareFamily, MinerSettings, MinerStatus, MinerTarget } from "../types.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pick(obj: Record<string, unknown>, ...keys: string[]): unknown {
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null) return obj[key];
  }
  return undefined;
}

export function asNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

export function asString(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim() !== "") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

export function asBoolean(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (value === 1 || value === "1" || value === "true") return true;
  if (value === 0 || value === "0" || value === "false") return false;
  return undefined;
}

/**
 * Official AxeOS documents "Input voltage" without a unit; devices typically
 * report millivolts (e.g. 5200). NerdQAxe v2 dashboard uses volts (e.g. 5.1).
 * Values >= 100 are treated as millivolts.
 */
export function normalizeMillivolts(value: unknown): number | undefined {
  const n = asNumber(value);
  if (n === undefined) return undefined;
  if (Math.abs(n) >= 100) return n;
  return n * 1000;
}

export function efficiencyJth(powerW?: number, hashrateGhs?: number): number | null {
  if (powerW === undefined || hashrateGhs === undefined) return null;
  if (!(hashrateGhs > 0) || !Number.isFinite(powerW)) return null;
  return round(powerW / (hashrateGhs / 1000), 2);
}

export function round(value: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

export function detectFamily(info: Record<string, unknown>, probed?: FirmwareFamily): FirmwareFamily {
  if (probed && probed !== "unknown") return probed;
  const model = asString(pick(info, "deviceModel", "DeviceModel"));
  const version = asString(pick(info, "version", "axeOSVersion"));
  if (model && /nerd/i.test(model)) return "nerdqaxe";
  if (asString(pick(info, "axeOSVersion")) || asString(pick(info, "ASICModel"))) return "axeos";
  if (version && /axeos/i.test(version)) return "axeos";
  return "unknown";
}

export function normalizeStatus(target: MinerTarget, raw: unknown, probed?: FirmwareFamily): MinerStatus {
  if (!isRecord(raw)) {
    return {
      name: target.name,
      host: target.host,
      family: probed ?? "unknown",
      online: false,
      error: "Miner returned a non-object payload",
    };
  }

  const hashrateGhs = asNumber(pick(raw, "hashRate", "hashrate"));
  const powerW = asNumber(pick(raw, "power"));

  return {
    name: target.name,
    host: target.host,
    family: detectFamily(raw, probed),
    online: true,
    deviceModel: asString(pick(raw, "deviceModel", "DeviceModel")),
    asicModel: asString(pick(raw, "ASICModel", "asicModel")),
    firmwareVersion: asString(pick(raw, "version")),
    axeOSVersion: asString(pick(raw, "axeOSVersion")),
    hashrateGhs: hashrateGhs !== undefined ? round(hashrateGhs, 3) : undefined,
    hashrate1mGhs: asNumber(pick(raw, "hashRate_1m", "hashRate1m")),
    hashrate10mGhs: asNumber(pick(raw, "hashRate_10m", "hashRate10m")),
    hashrate1hGhs: asNumber(pick(raw, "hashRate_1h", "hashRate1h")),
    expectedHashrateGhs: asNumber(pick(raw, "expectedHashrate")),
    powerW: powerW !== undefined ? round(powerW, 2) : undefined,
    efficiencyJth: efficiencyJth(powerW, hashrateGhs),
    tempC: asNumber(pick(raw, "temp")),
    temp2C: asNumber(pick(raw, "temp2")),
    vrTempC: asNumber(pick(raw, "vrTemp")),
    voltageMv: normalizeMillivolts(pick(raw, "voltage")),
    currentMa: asNumber(pick(raw, "current")),
    frequencyMhz: asNumber(pick(raw, "frequency")),
    actualFrequencyMhz: asNumber(pick(raw, "actualFrequency")),
    coreVoltageMv: asNumber(pick(raw, "coreVoltage")),
    coreVoltageActualMv: normalizeMillivolts(pick(raw, "coreVoltageActual")),
    fanspeedPercent: asNumber(pick(raw, "fanspeed", "fanSpeed")),
    fanRpm: asNumber(pick(raw, "fanrpm", "fanRpm")),
    fan2Rpm: asNumber(pick(raw, "fan2rpm", "fan2Rpm")),
    autofanspeed: asBoolean(pick(raw, "autofanspeed")),
    bestDiff: (pick(raw, "bestDiff") as number | string | undefined) ?? undefined,
    bestSessionDiff: (pick(raw, "bestSessionDiff") as number | string | undefined) ?? undefined,
    sharesAccepted: asNumber(pick(raw, "sharesAccepted")),
    sharesRejected: asNumber(pick(raw, "sharesRejected")),
    uptimeSeconds: asNumber(pick(raw, "uptimeSeconds")),
    totalUptimeSeconds: asNumber(pick(raw, "totalUptimeSeconds")),
    wifiRssi: asNumber(pick(raw, "wifiRSSI", "wifiRssi")),
    stratumUrl: asString(pick(raw, "stratumURL", "stratumUrl")),
    stratumUser: asString(pick(raw, "stratumUser")),
    poolDifficulty: asNumber(pick(raw, "poolDifficulty", "asicDifficulty")),
    miningPaused: asBoolean(pick(raw, "miningPaused")),
  };
}

export function normalizeSettings(target: MinerTarget, raw: unknown, probed?: FirmwareFamily): MinerSettings {
  if (!isRecord(raw)) {
    return {
      name: target.name,
      host: target.host,
      family: probed ?? "unknown",
      online: false,
      source: "/api/system/info",
      error: "Miner returned a non-object payload",
    };
  }

  return {
    name: target.name,
    host: target.host,
    family: detectFamily(raw, probed),
    online: true,
    source: "/api/system/info",
    deviceModel: asString(pick(raw, "deviceModel", "DeviceModel")),
    asicModel: asString(pick(raw, "ASICModel", "asicModel")),
    firmwareVersion: asString(pick(raw, "version")),
    axeOSVersion: asString(pick(raw, "axeOSVersion")),
    frequencyMhz: asNumber(pick(raw, "frequency")),
    actualFrequencyMhz: asNumber(pick(raw, "actualFrequency")),
    coreVoltageMv: asNumber(pick(raw, "coreVoltage")),
    coreVoltageActualMv: normalizeMillivolts(pick(raw, "coreVoltageActual")),
    nominalVoltageMv: normalizeMillivolts(pick(raw, "nominalVoltage")),
    fanspeedPercent: asNumber(pick(raw, "fanspeed", "fanSpeed")),
    manualFanSpeedPercent: asNumber(pick(raw, "manualFanSpeed")),
    autofanspeed: asBoolean(pick(raw, "autofanspeed")),
    minFanSpeedPercent: asNumber(pick(raw, "minFanSpeed")),
    temptargetC: asNumber(pick(raw, "temptarget", "tempTarget")),
    overheatMode: asNumber(pick(raw, "overheat_mode", "overheatMode")),
    overclockEnabled: asBoolean(pick(raw, "overclockEnabled")),
    invertScreen: asBoolean(pick(raw, "invertscreen", "invertScreen")),
    flipScreen: asBoolean(pick(raw, "flipscreen", "flipScreen")),
    rotation: asNumber(pick(raw, "rotation")),
    display: asString(pick(raw, "display")),
    displayTimeoutMinutes: asNumber(pick(raw, "displayTimeout")),
    statsFrequencySeconds: asNumber(pick(raw, "statsFrequency")),
    maxPowerW: asNumber(pick(raw, "maxPower")),
    hostname: asString(pick(raw, "hostname")),
    ssid: asString(pick(raw, "ssid")),
    apEnabled: asBoolean(pick(raw, "apEnabled")),
    useNtp: asBoolean(pick(raw, "useNTP", "useNtp")),
    stratumUrl: asString(pick(raw, "stratumURL", "stratumUrl")),
    stratumUser: asString(pick(raw, "stratumUser")),
    stratumPort: asNumber(pick(raw, "stratumPort")),
    stratumProtocol: asString(pick(raw, "stratumProtocol")),
    useFallbackStratum: asBoolean(pick(raw, "useFallbackStratum")),
    fallbackStratumUrl: asString(pick(raw, "fallbackStratumURL", "fallbackStratumUrl")),
    fallbackStratumUser: asString(pick(raw, "fallbackStratumUser")),
    fallbackStratumPort: asNumber(pick(raw, "fallbackStratumPort")),
    useCustomWww: asBoolean(pick(raw, "useCustomWWW", "useCustomWww")),
    otaButtonRequired: asBoolean(pick(raw, "otaButtonRequired")),
  };
}

export function normalizeAsic(raw: unknown, source: AsicEnvelope["source"]): AsicEnvelope {
  if (!isRecord(raw)) {
    return { source: "none" };
  }
  return {
    asicModel: asString(pick(raw, "ASICModel", "asicModel")),
    deviceModel: asString(pick(raw, "deviceModel")),
    asicCount: asNumber(pick(raw, "asicCount")),
    defaultFrequency: asNumber(pick(raw, "defaultFrequency")),
    frequencyOptions: Array.isArray(raw.frequencyOptions)
      ? raw.frequencyOptions.map(asNumber).filter((n): n is number => n !== undefined)
      : undefined,
    defaultVoltage: asNumber(pick(raw, "defaultVoltage", "defaultCoreVoltage")),
    voltageOptions: Array.isArray(raw.voltageOptions)
      ? raw.voltageOptions.map(asNumber).filter((n): n is number => n !== undefined)
      : undefined,
    source,
  };
}

export function summarizeFleet(statuses: MinerStatus[]) {
  const online = statuses.filter((s) => s.online);
  const totalHashrateGhs = round(
    online.reduce((sum, s) => sum + (s.hashrateGhs ?? 0), 0),
    3,
  );
  const totalPowerW = round(
    online.reduce((sum, s) => sum + (s.powerW ?? 0), 0),
    2,
  );
  const efficiencies = online
    .map((s) => s.efficiencyJth)
    .filter((n): n is number => n !== null && n !== undefined);
  const temps = online
    .map((s) => ({ name: s.name, temp: s.tempC }))
    .filter((t): t is { name: string; temp: number } => t.temp !== undefined);

  let hottest: { name: string; temp: number } | null = null;
  for (const t of temps) {
    if (!hottest || t.temp > hottest.temp) hottest = t;
  }

  return {
    miners: statuses.length,
    online: online.length,
    offline: statuses.length - online.length,
    totalHashrateGhs,
    totalPowerW,
    averageEfficiencyJth:
      efficiencies.length > 0
        ? round(efficiencies.reduce((a, b) => a + b, 0) / efficiencies.length, 2)
        : null,
    hottestTempC: hottest?.temp ?? null,
    hottestMiner: hottest?.name ?? null,
    statuses,
  };
}

export { isRecord };
