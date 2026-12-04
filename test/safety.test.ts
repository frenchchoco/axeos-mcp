import { describe, expect, it } from "vitest";
import { DEFAULT_BOUNDS } from "../src/types.js";
import {
  WRITE_DISABLED_MESSAGE,
  assertWriteEnabled,
  toAxeosPatch,
  toNerdQAxeV2Patch,
  validateSettings,
} from "../src/safety.js";
import { AXEOS_ASIC } from "./helpers.js";
import { normalizeAsic } from "../src/axeos/normalize.js";

const envelope = normalizeAsic(AXEOS_ASIC, "asic");

describe("write gate", () => {
  it("refuses writes unless the env flag is set", () => {
    expect(() => assertWriteEnabled(false)).toThrow(WRITE_DISABLED_MESSAGE);
    expect(() => assertWriteEnabled(true)).not.toThrow();
  });
});

describe("validateSettings", () => {
  it("accepts values from the device option lists inside hard bounds", () => {
    expect(
      validateSettings({ frequency: 525, coreVoltage: 1150 }, DEFAULT_BOUNDS, envelope, false),
    ).toEqual({ frequency: 525, coreVoltage: 1150 });
  });

  it("rejects values outside the hard bounds", () => {
    expect(() => validateSettings({ frequency: 1200 }, DEFAULT_BOUNDS, envelope, true)).toThrow(/safety bounds/);
    expect(() => validateSettings({ coreVoltage: 2000 }, DEFAULT_BOUNDS, envelope, true)).toThrow(/safety bounds/);
    expect(() => validateSettings({ fanspeed: 150 }, DEFAULT_BOUNDS, envelope, false)).toThrow(/safety bounds/);
  });

  it("rejects option-list misses unless overclock is enabled", () => {
    expect(() => validateSettings({ frequency: 530 }, DEFAULT_BOUNDS, envelope, false)).toThrow(
      /frequencyOptions/,
    );
    expect(validateSettings({ frequency: 530 }, DEFAULT_BOUNDS, envelope, true)).toEqual({ frequency: 530 });
  });

  it("requires at least one setting", () => {
    expect(() => validateSettings({}, DEFAULT_BOUNDS, envelope, false)).toThrow(/No settings/);
  });
});

describe("patch mapping", () => {
  it("maps official AxeOS Settings fields, including manualFanSpeed", () => {
    expect(toAxeosPatch({ frequency: 525, fanspeed: 80 })).toEqual({
      frequency: 525,
      manualFanSpeed: 80,
      fanspeed: 80,
      autofanspeed: 0,
    });
  });

  it("maps NerdQAxe++ v2 fan objects", () => {
    expect(toNerdQAxeV2Patch({ coreVoltage: 1150, fanspeed: 70, temptarget: 55 })).toEqual({
      coreVoltage: 1150,
      fans: [{ mode: 0, manualSpeed: 70, pid: { targetTemp: 55 } }],
    });
  });
});
