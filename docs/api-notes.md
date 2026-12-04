# API notes

This server talks only to endpoints that exist in upstream firmware. Field names and units are normalized in `src/axeos/normalize.ts`.

## Official AxeOS (ESP-Miner / Bitaxe)

Source of truth: [`main/http_server/openapi.yaml`](https://github.com/bitaxeorg/ESP-Miner/blob/master/main/http_server/openapi.yaml) and the endpoint list in [`readme.md`](https://github.com/bitaxeorg/ESP-Miner/blob/master/readme.md).

Used by this project:

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/system/info` | Live status and the current user-adjustable settings (`get_miner_status`, `get_miner_settings`) |
| GET | `/api/system/asic` | Model plus `frequencyOptions` / `voltageOptions` |
| GET | `/api/system/statistics?columns=` | On-device history (`statsFrequency` must be > 0) |
| PATCH | `/api/system` | Settings (`frequency`, `coreVoltage`, `autofanspeed`, `manualFanSpeed`, `temptarget`) |
| POST | `/api/system/restart` | Reboot |

Documented but not wrapped (kept out of scope on purpose): Wi-Fi scan, logs, scoreboard, pause/resume, OTA, identify, boot partition, websockets.

The HTTP API is typically restricted to RFC 1918 / local clients (`is_network_allowed` in `http_server.c`).

### Settings field names

The OpenAPI `Settings` schema writes fan speed as `manualFanSpeed` (0–100) and auto mode as `autofanspeed` (0 or 1). The live `SystemInfo` object reports the current percentage as `fanspeed`. Community examples sometimes PATCH `fanspeed` as well. This server sends both `manualFanSpeed` and `fanspeed` when you set a manual speed, and sets `autofanspeed` to 0 unless you also pass auto mode.

`get_miner_settings` reads that same `SystemInfo` document and keeps the configuration fields (it does not PATCH). `fanspeed` is the live percentage; `manualFanSpeed` is the configured manual speed. `coreVoltage` is the configured target in millivolts; `coreVoltageActual` is the measured value (millivolts on official AxeOS, sometimes volts on NerdQAxe++ info). Screen invert is `invertscreen` on official AxeOS. Some forks, including NerdQAxe++, also report `flipScreen` / `flipscreen`. `overheat_mode` is returned as a number (`0` means disabled on official AxeOS). `nominalVoltage` is the nominal board voltage.

## NerdQAxe++ (ESP-Miner-NerdQAxePlus)

Source of truth: [`docs/API.md`](https://github.com/shufps/ESP-Miner-NerdQAxePlus/blob/develop/docs/API.md) on the `develop` branch.

The project is in feature freeze; new work is intended for **nerd-os-rs**. Only security fixes are still expected on the C++ firmware.

Used by this project:

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/v2/identify` | Family detection |
| GET | `/api/system/info` | Legacy live status and current settings (Swarm-compatible). `get_miner_settings` reads this endpoint on both families. |
| GET | `/api/v2/settings` | Frequency / voltage option lists |
| GET | `/api/v2/dashboard?ts&cur&limit` | Telemetry plus history |
| PATCH | `/api/v2/settings` | Settings, including `fans[]` |
| POST | `/api/system/restart` | Reboot (OTP when enabled) |

`/api/system/asic` and `/api/system/statistics` are **not** listed as NerdQAxe++ endpoints. History lives under `/api/v2/dashboard` or `/api/system/info?ts=&cur=`.

Write calls require `X-TOTP` or `X-OTP-Session` when OTP is enabled on the device. Set `AXEOS_MCP_TOTP` or `AXEOS_MCP_OTP_SESSION`.

### Unit differences

- Official AxeOS `voltage` is documented only as "Input voltage". Devices typically report millivolts (for example `5200`).
- NerdQAxe++ `/api/system/info` also typically uses millivolts for `voltage` and `coreVoltage`.
- NerdQAxe++ `/api/v2/dashboard` reports `power.voltage` in **volts** (for example `5.1`) and `coreVoltageActual` in volts. This server does not yet normalize the raw v2 dashboard document; it normalizes `/api/system/info`. Values `>= 100` are treated as millivolts, smaller values as volts.

## ckpool

A self-hosted ckpool writes:

- `<logdir>/pool/pool.status` — three newline-delimited JSON objects (runtime/users, hashrates, difficulty/shares). This is **not** a single JSON document; the server merges the lines.
- `<logdir>/users/<address>` — one JSON object with `hashrate1m`…`hashrate7d`, `shares`, `bestshare`, `bestever`, and a `worker` array.

The same shapes are exposed over HTTP on public solo instances, for example `https://solo.ckpool.org/pool/pool.status` and `https://solo.ckpool.org/users/<address>`.
