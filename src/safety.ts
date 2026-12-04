import type { AsicEnvelope, SafetyBounds } from "./types.js";

export class SafetyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SafetyError";
  }
}

export const WRITE_DISABLED_MESSAGE =
  "Write tools are disabled. Set AXEOS_MCP_ALLOW_WRITE=1 in the MCP server environment to enable frequency, voltage, fan, and restart changes.";

export interface SettingChange {
  frequency?: number;
  coreVoltage?: number;
  fanspeed?: number;
  autofanspeed?: boolean;
  temptarget?: number;
}

function assertInRange(label: string, value: number, min: number, max: number, unit: string): void {
  if (!Number.isFinite(value)) {
    throw new SafetyError(`${label} must be a finite number`);
  }
  if (value < min || value > max) {
    throw new SafetyError(`${label} ${value}${unit} is outside the safety bounds ${min}–${max}${unit}`);
  }
}

function inOptionList(value: number, options?: number[]): boolean {
  if (!options || options.length === 0) return true;
  return options.some((opt) => opt === value);
}

export function assertWriteEnabled(allowWrite: boolean): void {
  if (!allowWrite) {
    throw new SafetyError(WRITE_DISABLED_MESSAGE);
  }
}

export function validateSettings(
  change: SettingChange,
  bounds: SafetyBounds,
  envelope: AsicEnvelope,
  allowOverclock: boolean,
): SettingChange {
  const keys = Object.entries(change).filter(([, v]) => v !== undefined);
  if (keys.length === 0) {
    throw new SafetyError("No settings provided. Pass frequency, coreVoltage, fanspeed, autofanspeed, and/or temptarget.");
  }

  const next: SettingChange = {};

  if (change.frequency !== undefined) {
    const frequency = Math.round(change.frequency);
    assertInRange("frequency", frequency, bounds.frequencyMhz.min, bounds.frequencyMhz.max, " MHz");
    if (!allowOverclock && !inOptionList(frequency, envelope.frequencyOptions)) {
      throw new SafetyError(
        `frequency ${frequency} MHz is not in this device's frequencyOptions (${envelope.frequencyOptions?.join(", ")}). Enable AXEOS_MCP_ALLOW_OVERCLOCK=1 to use values outside the official list (still clamped to ${bounds.frequencyMhz.min}–${bounds.frequencyMhz.max} MHz).`,
      );
    }
    next.frequency = frequency;
  }

  if (change.coreVoltage !== undefined) {
    const coreVoltage = Math.round(change.coreVoltage);
    assertInRange("coreVoltage", coreVoltage, bounds.coreVoltageMv.min, bounds.coreVoltageMv.max, " mV");
    if (!allowOverclock && !inOptionList(coreVoltage, envelope.voltageOptions)) {
      throw new SafetyError(
        `coreVoltage ${coreVoltage} mV is not in this device's voltageOptions (${envelope.voltageOptions?.join(", ")}). Enable AXEOS_MCP_ALLOW_OVERCLOCK=1 to use values outside the official list (still clamped to ${bounds.coreVoltageMv.min}–${bounds.coreVoltageMv.max} mV).`,
      );
    }
    next.coreVoltage = coreVoltage;
  }

  if (change.fanspeed !== undefined) {
    const fanspeed = Math.round(change.fanspeed);
    assertInRange("fanspeed", fanspeed, bounds.fanspeedPercent.min, bounds.fanspeedPercent.max, "%");
    next.fanspeed = fanspeed;
  }

  if (change.autofanspeed !== undefined) {
    next.autofanspeed = change.autofanspeed;
  }

  if (change.temptarget !== undefined) {
    const temptarget = Math.round(change.temptarget);
    assertInRange("temptarget", temptarget, bounds.temptargetC.min, bounds.temptargetC.max, " °C");
    next.temptarget = temptarget;
  }

  return next;
}

/**
 * Map a validated change onto the official AxeOS Settings schema
 * (PATCH /api/system). `fanspeed` is also included because some community
 * examples use it; the documented write field is `manualFanSpeed`.
 */
export function toAxeosPatch(change: SettingChange): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (change.frequency !== undefined) body.frequency = change.frequency;
  if (change.coreVoltage !== undefined) body.coreVoltage = change.coreVoltage;
  if (change.autofanspeed !== undefined) body.autofanspeed = change.autofanspeed ? 1 : 0;
  if (change.fanspeed !== undefined) {
    body.manualFanSpeed = change.fanspeed;
    body.fanspeed = change.fanspeed;
    if (change.autofanspeed === undefined) body.autofanspeed = 0;
  }
  if (change.temptarget !== undefined) body.temptarget = change.temptarget;
  return body;
}

/**
 * Map a validated change onto NerdQAxe++ PATCH /api/v2/settings.
 * Fan control uses a `fans[]` array rather than autofanspeed/manualFanSpeed.
 */
export function toNerdQAxeV2Patch(change: SettingChange): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (change.frequency !== undefined) body.frequency = change.frequency;
  if (change.coreVoltage !== undefined) body.coreVoltage = change.coreVoltage;
  if (change.fanspeed !== undefined || change.autofanspeed !== undefined || change.temptarget !== undefined) {
    const fan: Record<string, unknown> = {};
    if (change.autofanspeed !== undefined) fan.mode = change.autofanspeed ? 1 : 0;
    else if (change.fanspeed !== undefined) fan.mode = 0;
    if (change.fanspeed !== undefined) fan.manualSpeed = change.fanspeed;
    if (change.temptarget !== undefined) fan.pid = { targetTemp: change.temptarget };
    body.fans = [fan];
  }
  return body;
}
