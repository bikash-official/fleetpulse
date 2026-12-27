# Tooltip Widget Configurator & Choose Columns

FleetPulse lets every operator customize both the **map hover tooltip** and the **Object Tree row columns** without modifying code or creating extra tables (`users.preferences` JSON).

## Accessing the Configurator

- Inside `/tracking`: click the **Config** gear in the right-rail Quick Actions strip, the **Settings** gear in the rail header, or the **Choose Columns** icon in the Objects panel header.
- Inside `/settings/profile`: click **Tooltip Widget** (`/tracking?config=tooltip`) or **Choose Columns** (`/tracking?config=columns`).

## Tooltip Widget Fields (26 Available, Max 12 Active)

`status`, `driverInfo`, `workHour`, `odometer`, `liveNavigation`, `networkParam`, `securityState`, `locationAddress`, `geofence`, `objectInfo`, `alert`, `fuel`, `gpsDeviceInfo`, `todayActivity`, `gpsDeviceParams`, `fuelConsumption`, `speed`, `temperature`, `nearby`, `documents`, `driver`, `streetView`, `odometerLevel`, `passengerDetails`, `reminder`, `cng`.

- **Space Limit Guard:** Attempting to select more than `12` widgets returns an inline UI warning (`"If no space, remove widgets to add new"`) and HTTP `400 Bad Request` on `PATCH /api/tracking/preferences`.
- **Defaults:** `status`, `speed`, `driverInfo`, `locationAddress`, `geofence`, `fuel`.

## Choose Columns (8 Tree Row Toggles)

`showCheckbox`, `showStatusDot` (live pulse dot), `showTimestamp`, `showSpeed`, `showIconStrip` (`Ignition` / `GPS` / `Door` / `Immobilizer` / `Voltage V` / `Engine`), `showAddress`, `showDriver`, `showActions` (calendar playback & inspect).
