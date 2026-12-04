import { describe, expect, it } from "vitest";
import { efficiencyJth, normalizeMillivolts, normalizeSettings, normalizeStatus } from "../src/axeos/normalize.js";
import { parseMinerLocator } from "../src/config.js";
import { AXEOS_INFO, NERD_INFO } from "./helpers.js";

const gamma = parseMinerLocator("gamma@192.168.1.50");
const nerd = parseMinerLocator("nerdqaxe@192.168.1.51");

describe("efficiency and units", () => {
  it("computes J/TH from watts and GH/s", () => {
    // 18.4 W at 1205.4 GH/s = 18.4 / 1.2054 ≈ 15.26 J/TH
    expect(efficiencyJth(18.4, 1205.4)).toBe(15.26);
    expect(efficiencyJth(18.4, 0)).toBeNull();
    expect(efficiencyJth(undefined, 100)).toBeNull();
  });

  it("treats small voltage values as volts and large values as millivolts", () => {
    expect(normalizeMillivolts(5200)).toBe(5200);
    expect(normalizeMillivolts(5.2)).toBe(5200);
    expect(normalizeMillivolts(1.15)).toBe(1150);
  });
});

describe("normalizeStatus", () => {
  it("maps official AxeOS /api/system/info fields", () => {
    const status = normalizeStatus(gamma, AXEOS_INFO);
    expect(status.online).toBe(true);
    expect(status.family).toBe("axeos");
    expect(status.asicModel).toBe("BM1370");
    expect(status.hashrateGhs).toBe(1205.4);
    expect(status.powerW).toBe(18.4);
    expect(status.efficiencyJth).toBe(15.26);
    expect(status.tempC).toBe(58.5);
    expect(status.vrTempC).toBe(46.1);
    expect(status.voltageMv).toBe(5200);
    expect(status.fanspeedPercent).toBe(72);
    expect(status.fanRpm).toBe(3200);
    expect(status.sharesAccepted).toBe(4200);
    expect(status.uptimeSeconds).toBe(86400);
    expect(status.bestDiff).toBe(1234567.89);
  });

  it("maps NerdQAxe++ info, including coreVoltageActual in volts", () => {
    const status = normalizeStatus(nerd, NERD_INFO);
    expect(status.family).toBe("nerdqaxe");
    expect(status.asicModel).toBe("BM1370");
    expect(status.deviceModel).toBe("NerdQAxe+");
    expect(status.coreVoltageActualMv).toBe(1150);
    expect(status.efficiencyJth).toBe(20);
  });
});

describe("normalizeSettings", () => {
  it("keeps official AxeOS configuration fields and drops telemetry", () => {
    const settings = normalizeSettings(gamma, AXEOS_INFO);
    expect(settings.online).toBe(true);
    expect(settings.source).toBe("/api/system/info");
    expect(settings.family).toBe("axeos");
    expect(settings.asicModel).toBe("BM1370");
    expect(settings.frequencyMhz).toBe(525);
    expect(settings.coreVoltageMv).toBe(1150);
    expect(settings.coreVoltageActualMv).toBe(1148);
    expect(settings.nominalVoltageMv).toBe(5000);
    expect(settings.fanspeedPercent).toBe(72);
    expect(settings.manualFanSpeedPercent).toBe(70);
    expect(settings.autofanspeed).toBe(true);
    expect(settings.temptargetC).toBe(60);
    expect(settings.overheatMode).toBe(0);
    expect(settings.overclockEnabled).toBe(true);
    expect(settings.invertScreen).toBe(false);
    expect(settings.flipScreen).toBeUndefined();
    expect(settings.displayTimeoutMinutes).toBe(10);
    expect(settings.statsFrequencySeconds).toBe(120);
    expect(settings.stratumUrl).toBe("solo.ckpool.org");
    expect(settings).not.toHaveProperty("hashrateGhs");
    expect(settings).not.toHaveProperty("powerW");
  });

  it("maps NerdQAxe++ flipScreen and volt-scale coreVoltageActual", () => {
    const settings = normalizeSettings(nerd, NERD_INFO);
    expect(settings.family).toBe("nerdqaxe");
    expect(settings.flipScreen).toBe(true);
    expect(settings.invertScreen).toBe(false);
    expect(settings.coreVoltageActualMv).toBe(1150);
    expect(settings.nominalVoltageMv).toBe(12000);
    expect(settings.autofanspeed).toBe(true);
    expect(settings.hostname).toBe("nerdqaxe");
  });

  it("treats a small nominalVoltage as volts", () => {
    const settings = normalizeSettings(gamma, { nominalVoltage: 5, axeOSVersion: "2.15.0" });
    expect(settings.nominalVoltageMv).toBe(5000);
  });

  it("reports a non-object payload as offline", () => {
    const settings = normalizeSettings(gamma, []);
    expect(settings.online).toBe(false);
    expect(settings.error).toMatch(/non-object/);
    expect(settings.source).toBe("/api/system/info");
  });
});
