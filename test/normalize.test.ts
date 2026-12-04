import { describe, expect, it } from "vitest";
import { efficiencyJth, normalizeMillivolts, normalizeStatus } from "../src/axeos/normalize.js";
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
