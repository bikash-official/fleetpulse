# Sensor Catalog & Calibration

FleetPulse ships a **60-entry hardware sensor catalog** (`sensor_catalog`) seeded idempotently by [seed-vehicle-workspace.mjs](../backend/prisma/seed-vehicle-workspace.mjs) using neutral AVL/protocol references (no third-party brand labels in UI).

## Connection Types & Reading Types

- **`SensorConnectionType`:** `ANALOG`, `DIGITAL`, `CAN`, `IBUTTON`, `RFID`, `BLE`, `WIRELESS`
- **`SensorReadingType`:** `DIRECT`, `DERIVED`, `ACCUMULATED`

## Catalog Categories (60 Sensors)

| Category | Examples | Work-Hour Calculable | Calibration |
|---|---|---|---|
| `ENGINE_CAN` | Ignition, Engine RPM, CAN Speed, CAN Engine Hours, PTO Active, Machine Usage Hours | Yes (Ignition, RPM, PTO, Hours) | No |
| `FUEL_EMISSIONS` | Fuel Level (Analog / CAN / Digital LLS), CAN Fuel Rate, AdBlue Level (L / %) | No | Analog & LLS |
| `TEMPERATURE` | Temperature Probe 1–4 (`BLE`) | No | Offset / range |
| `EV_BMS` | EV Battery SOC, EV Battery SOH, EV Cell Max Temperature | No | No |
| `SAFETY` | Alarm Trigger, Auto Geofence, Harsh Accel/Brake/Corner, Overspeed, Panic, Seatbelt, SOS | No | No |
| `SECURITY` | Door Open/Close, Immobilizer State, Tilt Sensor, Tow Alert | No | Tilt |
| `POWER` | Battery Voltage (Internal), External Power Voltage, Sleep Mode Status | No | No |
| `DIGITAL_IO` | Digital Input 1–8 | DI1 & DI2 | No |
| `ANALOG_IO` | Analog Input 1–3 | No | Yes |
| `DRIVER_ID` | Authorized IButton, Driver ID (IButton), Driver ID (RFID) | No | No |
| `WEIGHT` | Axle Load Sensor | No | Yes |
| `NAVIGATION` | GPS Fix Validity, Odometer / Mileage | No | No |
| `SPECIALTY` | Agricultural Machinery Flags, Area of Harvest, Sand/Gravel Spread | Agri flags | No |

## Calibration Formula (`computeCalibratedValue`)

Implemented in [workspace-sub.controllers.ts](../backend/src/vehicles/workspace-sub.controllers.ts):

- **Fuel voltage-to-liters mapping** (when `minVoltage`, `maxVoltage`, `minLiters`, `maxLiters` are supplied with `maxVoltage > minVoltage`): clamps the normalized ratio to `[0, 1]`, interpolates `minLiters → maxLiters`, and adds optional `offset`.
- **Linear scaling fallback:** `raw * scale + offset` (defaults `scale = 1`, `offset = 0`).

The **Calibration** modal inside `/vehicles/[id]` previews this curve live with a Recharts `LineChart` before saving bindings to PostgreSQL via `PUT /api/vehicles/:id/sensors` or atomic `PATCH /api/vehicles/:id/workspace`.

## API Endpoints

- `GET /api/sensors/catalog?connectionType=&category=&workHourCalculable=&search=`
- `GET /api/vehicles/:id/sensors`
- `PUT /api/vehicles/:id/sensors` (replaces bindings inside a `$transaction` and logs `VEHICLE_SENSORS_UPDATED`)
