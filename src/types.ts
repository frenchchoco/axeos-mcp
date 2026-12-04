export type FirmwareFamily = "axeos" | "nerdqaxe" | "unknown";

export interface MinerTarget {
  name: string;
  host: string;
  port: number;
  protocol: "http" | "https";
  /** Origin used for HTTP calls, e.g. http://192.168.1.50 */
  baseUrl: string;
}

export interface CkpoolConfig {
  logDir?: string;
  url?: string;
  user?: string;
}

export interface SafetyBounds {
  frequencyMhz: { min: number; max: number };
  coreVoltageMv: { min: number; max: number };
  fanspeedPercent: { min: number; max: number };
  temptargetC: { min: number; max: number };
}

export interface AppConfig {
  miners: MinerTarget[];
  ckpool: CkpoolConfig;
  timeoutMs: number;
  allowWrite: boolean;
  allowOverclock: boolean;
  totp?: string;
  otpSession?: string;
  http: {
    enabled: boolean;
    host: string;
    port: number;
    /** Optional bearer token for Streamable HTTP. Unset keeps /mcp unauthenticated. */
    token?: string;
  };
  bounds: SafetyBounds;
}

export const DEFAULT_BOUNDS: SafetyBounds = {
  frequencyMhz: { min: 200, max: 800 },
  coreVoltageMv: { min: 800, max: 1400 },
  fanspeedPercent: { min: 0, max: 100 },
  temptargetC: { min: 35, max: 85 },
};

export interface AsicEnvelope {
  asicModel?: string;
  deviceModel?: string;
  asicCount?: number;
  defaultFrequency?: number;
  frequencyOptions?: number[];
  defaultVoltage?: number;
  voltageOptions?: number[];
  source: "asic" | "v2-settings" | "none";
}

/**
 * Live user-adjustable configuration from GET /api/system/info.
 * Telemetry (hashrate, temperatures, shares) stays on MinerStatus.
 */
export interface MinerSettings {
  name: string;
  host: string;
  family: FirmwareFamily;
  online: boolean;
  error?: string;
  source: "/api/system/info";
  deviceModel?: string;
  asicModel?: string;
  firmwareVersion?: string;
  axeOSVersion?: string;
  /** Configured ASIC frequency in MHz. */
  frequencyMhz?: number;
  /** Measured ASIC frequency in MHz. */
  actualFrequencyMhz?: number;
  /** Configured ASIC core voltage in millivolts (the target). */
  coreVoltageMv?: number;
  /** Measured ASIC core voltage in millivolts. */
  coreVoltageActualMv?: number;
  /** Nominal board voltage in millivolts. */
  nominalVoltageMv?: number;
  /** Live fan speed percentage (`fanspeed`). */
  fanspeedPercent?: number;
  /** Configured manual fan speed percentage (`manualFanSpeed`). */
  manualFanSpeedPercent?: number;
  /** Automatic fan control. Firmware 0/1 is normalized to boolean. */
  autofanspeed?: boolean;
  minFanSpeedPercent?: number;
  /** PID temperature target in °C (`temptarget`). */
  temptargetC?: number;
  /** Overheat protection mode (`overheat_mode`). 0 is disabled on official AxeOS. */
  overheatMode?: number;
  /** Custom voltage/frequency enabled (`overclockEnabled`). */
  overclockEnabled?: boolean;
  /** Screen color invert (`invertscreen` / `invertScreen`). */
  invertScreen?: boolean;
  /** Screen flip (`flipscreen` / `flipScreen`) on forks that expose it. */
  flipScreen?: boolean;
  /** Screen rotation in degrees (`rotation`). */
  rotation?: number;
  display?: string;
  /** Display timeout in minutes. -1 stays on, 0 stays off. */
  displayTimeoutMinutes?: number;
  /** Statistics logging interval in seconds. 0 disables on-device history. */
  statsFrequencySeconds?: number;
  maxPowerW?: number;
  hostname?: string;
  ssid?: string;
  apEnabled?: boolean;
  useNtp?: boolean;
  stratumUrl?: string;
  stratumUser?: string;
  stratumPort?: number;
  stratumProtocol?: string;
  useFallbackStratum?: boolean;
  fallbackStratumUrl?: string;
  fallbackStratumUser?: string;
  fallbackStratumPort?: number;
  useCustomWww?: boolean;
  otaButtonRequired?: boolean;
}

export interface MinerStatus {
  name: string;
  host: string;
  family: FirmwareFamily;
  online: boolean;
  error?: string;
  deviceModel?: string;
  asicModel?: string;
  firmwareVersion?: string;
  axeOSVersion?: string;
  hashrateGhs?: number;
  hashrate1mGhs?: number;
  hashrate10mGhs?: number;
  hashrate1hGhs?: number;
  expectedHashrateGhs?: number;
  powerW?: number;
  efficiencyJth?: number | null;
  tempC?: number;
  temp2C?: number;
  vrTempC?: number;
  voltageMv?: number;
  currentMa?: number;
  frequencyMhz?: number;
  actualFrequencyMhz?: number;
  coreVoltageMv?: number;
  coreVoltageActualMv?: number;
  fanspeedPercent?: number;
  fanRpm?: number;
  fan2Rpm?: number;
  autofanspeed?: boolean;
  bestDiff?: number | string;
  bestSessionDiff?: number | string;
  sharesAccepted?: number;
  sharesRejected?: number;
  uptimeSeconds?: number;
  totalUptimeSeconds?: number;
  wifiRssi?: number;
  stratumUrl?: string;
  stratumUser?: string;
  poolDifficulty?: number;
  miningPaused?: boolean;
}

export interface FleetSummary {
  miners: number;
  online: number;
  offline: number;
  totalHashrateGhs: number;
  totalPowerW: number;
  averageEfficiencyJth: number | null;
  hottestTempC: number | null;
  hottestMiner: string | null;
  statuses: MinerStatus[];
}
