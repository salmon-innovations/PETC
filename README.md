# PETC Emission Testing Center System

Desktop-first emission testing system for Private Emission Testing Centers (PETCs) in the Philippines.

The accredited center-side app is a Windows desktop application. It captures analyzer readings, stores photos and test records locally, uploads required photos to object storage, and submits completed tests to LTMS/IRDS through the Digiflash cloud. The cloud backend is the official government-submission path: it validates center authorization, owns the whitelisted outbound IP, proxies registry lookups, queues LTMS/IRDS submissions, and returns accepted CEC metadata to the desktop.

## Architecture

```text
Emission analyzer + cameras
        |
        v
Desktop App at the center
  Electron + React renderer
  Electron main process
  Python FastAPI sidecar
  SQLite local database
        |
        v
Cloud backend, official submission path
  Spring Boot + Postgres
  S3-compatible photo storage
  Cloud React operator portal
```

The desktop SQLite database is the source of truth at the center, but production CEC generation and printing are blocked until the cloud submission is accepted and required photos are uploaded. Local/mock submission is available only under the `dev` and `accreditation-demo` profiles and is labeled non-official.

## Production LTMS and IRDS upload

The cloud submits a CEC to LTMS, then queues the accepted record for a direct MySQL insert into IRDS. The private IRDS image is one JPEG containing four verification views; the emission admin and client see only the normal photo. IRDS uploads run from the cloud through the production NAT. The MySQL credential is read from AWS Secrets Manager, never from the desktop or this repository.

For the Marilao pilot, the CEC format is year, five-digit PETC code, separator `0`, then the manually entered center OR number. For example, PETC `3388` with OR `198567` produces `2026033880198567`. The IRDS mapping uses `itkey=906`, `authentication_no=906`, LTMS acceptance time for `date_time_validated`, `hc=0` and `co=0` for diesel, and `opacity=0` for gasoline. For the Cartesykj MQY-200, the six-run average K is carried in `opacity_pct` and sent as IRDS opacity. The physical Windows system-drive serial supplies `hddserial`; a missing serial or evidence image prevents live filing. Nullable fields without a verified source remain NULL.

IRDS has a separate outbox state. A missing or invalid record requires action; an uncertain MySQL write requires manual reconciliation before any replay. Live LTMS and IRDS gates default off. Current production infrastructure values must be checked against the running ECS service before enabling them; see [infra/README.md](infra/README.md).

Marilao production onboarding uses center name `MARILAO EMISSION TESTING CENTER`, LTMS username `PETC_3388_API_USER`, business ID `PE-25-0438442`, PETC code `3388`, and contact `digiflash.partners@gmail.com`. The password is kept only in `petc-prod/ltms-centers/marilao-3388`; its value must not be added to documentation. The older Stradcom registry lookup is unavailable in live mode, so a missing lookup returns a manual-entry path instead of mock data.

## Project Layout

```text
desktop/
  electron/              Electron main/preload process
  renderer/              Desktop React UI
  sidecar/petc/          Python FastAPI sidecar, hardware adapters, SQLite models
  tests/                 Sidecar tests
  installer/             PyInstaller and electron-builder config

cloud/src/               Spring Boot cloud API and LTMS/IRDS submission queue
cloud/frontend/          Cloud operator portal
cloud/backend/           Deprecated older Spring Boot spike, not production
shared/contracts/        Shared sync contract schemas
```

## Prerequisites

- Node.js 20+
- npm
- Python 3.11+
- Java 21, for the cloud backend
- Docker, for cloud support services

## Desktop Setup

Install renderer dependencies:

```bash
cd desktop/renderer
npm install
```

Install Electron desktop dependencies:

```bash
cd desktop
npm install
```

Create and install the Python sidecar virtual environment:

```bash
# From the repository root
python3 -m venv desktop/.venv
desktop/.venv/bin/python -m pip install -e "desktop[dev]"
```

If your terminal is already inside `desktop/`, use:

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -e ".[dev]"
```

On Windows, use:

```powershell
# From the repository root
python -m venv desktop\.venv
desktop\.venv\Scripts\python -m pip install -e "desktop[dev]"
```

If your PowerShell terminal is already inside `desktop\`, use:

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -e ".[dev]"
```

## Mock LTMS Workflow

The mock workflow is the most important development path right now. It lets you test the full desktop capture and LTMS upload wizard without real hardware or registry credentials.

Vehicle registry lookup is disabled by default. Enter vehicle and owner details manually in the LTMS upload wizard. To test lookup with mock registry data, set `VITE_VEHICLE_REGISTRY_LOOKUP_ENABLED=true` when starting or building the renderer.

Start the mock sidecar:

```bash
# From the repository root
PETC_DATA_DIR=/tmp/petc-mock-data \
PETC_PORT=8765 \
PETC_GOV_MOCK=true \
desktop/.venv/bin/python -m petc.service
```

If your terminal is already inside `desktop/`, use:

```bash
PETC_DATA_DIR=/tmp/petc-mock-data \
PETC_PORT=8765 \
PETC_GOV_MOCK=true \
.venv/bin/python -m petc.service
```

Start the renderer:

```bash
cd desktop/renderer
npm run dev -- --host 127.0.0.1
```

Run Electron from another terminal:

```bash
cd desktop
npm run build:electron
npm run electron
```

For local development only, sign in with the seeded mock operator:

```text
Email:    operator@petc.local
Password: password
```

Do not use these credentials in a commissioned DIGIFLASH installation. A
commissioned workstation signs in only with an active operator, manager, or
cashier account created for that same center in the cloud portal. Center-user
passwords must contain at least 12 characters and the account must be assigned
to an active lane.

### Mock Plate Numbers

Use these values to test specific paths:

| Plate | Behavior |
|---|---|
| `ABC1234` | Gas vehicle, individual owner, accepted submit |
| `DSL1234` | Diesel truck, organization owner, accepted submit |
| `MC1234` | Motorcycle, individual owner |
| `NOTFOUND` | Registry lookup miss, manual-entry path |
| `FAIL1234` | Mock registry data, rejected submit |

### UI Test Flow

1. Log in.
2. Open **Run Test**.
3. Enter a mock plate, for example `ABC1234` or `DSL1234`.
4. Choose the fuel type and click **Start Test**.
5. Wait for mock analyzer readings.
6. Capture at least one photo.
7. Open **LTMS Upload**.
8. Open the pending test.
9. Complete the 6-step LTMS wizard:
   - Vehicle details
   - Owner
   - Engine flags + readings
   - Technician / certification
   - Photos
   - Review & submit
10. Capture required front and rear photos in Step 5.
11. Submit in Step 6.

Accepted mock submissions return a `CERT-...` certificate number and trigger the mock receipt printer. Rejected mock submissions display the rejection reason inline.

## Useful API Checks

Health:

```bash
curl -s http://127.0.0.1:8765/health
```

Login:

```bash
curl -s -X POST http://127.0.0.1:8765/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"operator@petc.local","password":"password"}'
```

Vehicle lookup:

```bash
curl -s -X POST http://127.0.0.1:8765/api/v1/vehicle/lookup \
  -H "Content-Type: application/json" \
  -d '{"plate":"DSL1234"}'
```

## Serial Analyzer Hardware

The sidecar supports two serial adapter types selected by the `PETC_ANALYZER` environment variable.

| `PETC_ANALYZER` | Protocol | Direction | Adapter class |
|---|---|---|---|
| `mock` (default) | — | — | `MockAnalyzer` |
| `serial_gas` | ASCII delimited, CRLF terminated | push (passive) | `AsciiGasAnalyzer` |
| `serial_diesel` | Binary framed, CRC-16/MODBUS | poll (trigger byte `0x05`) | `BinaryDieselAnalyzer` |

### Environment variables

| Variable | Default | Description |
|---|---|---|
| `PETC_ANALYZER` | `mock` | Adapter type: `mock`, `serial_gas`, or `serial_diesel` |
| `PETC_ANALYZER_PORT` | `COM1` | COM port name, e.g. `COM3` or `/dev/ttyUSB0` |
| `PETC_ANALYZER_BAUD` | `9600` | Baud rate |

### ASCII gas frame format

One line per measurement, CR+LF terminated:

```text
CO=0.12,HC=85,CO2=14.2,O2=0.4,LAM=1.001,RPM=2500,TEMP=85.3,SN=A12345,PF=1\r\n
```

Required fields: `CO`, `HC`, `CO2`, `O2`, `LAM`. Optional: `RPM`, `TEMP`, `SN`, `PF` (1=pass, 0=fail).

### Binary diesel frame format

Little-endian, 25 bytes total:

```text
Offset  Len  Type      Field
0       1    uint8     SOH (0x01)
1       1    uint8     Payload length (21)
2       4    float32   Opacity %
6       4    float32   k-value (m⁻¹)
10      2    uint16    RPM (0 = not available)
12      4    float32   Boost pressure kPa (0.0 = not available)
16      1    uint8     Pass/fail (0x01=pass, 0x00=fail, 0xFF=unknown)
17      6    char[6]   Serial number (ASCII, null-padded)
23      2    uint16    CRC-16/MODBUS of bytes 0–22
```

### Start the sidecar with a real analyzer

Gas:

```bash
PETC_ANALYZER=serial_gas \
PETC_ANALYZER_PORT=COM3 \
PETC_ANALYZER_BAUD=9600 \
PETC_DATA_DIR=/tmp/petc-data \
PETC_PORT=8765 \
PETC_GOV_MOCK=true \
desktop/.venv/bin/python -m petc.service
```

Diesel:

```bash
PETC_ANALYZER=serial_diesel \
PETC_ANALYZER_PORT=/dev/ttyUSB0 \
PETC_ANALYZER_BAUD=19200 \
PETC_DATA_DIR=/tmp/petc-data \
PETC_PORT=8765 \
PETC_GOV_MOCK=true \
desktop/.venv/bin/python -m petc.service
```

### Discover available ports

The sidecar exposes available COM ports for the settings screen:

```bash
curl -s http://127.0.0.1:8765/api/v1/ports
```

### Testing without hardware

No physical analyzer is needed. The test suite uses raw byte fixtures fed directly into `parse_frame()`:

```text
desktop/tests/fixtures/gas_pass.txt       ASCII gas frame, all fields present
desktop/tests/fixtures/gas_no_optional.txt  ASCII gas frame, required fields only
desktop/tests/fixtures/diesel_pass.bin    Binary diesel frame with valid CRC
```

Use virtual COM port pairs for end-to-end testing on Linux (`socat`) or Windows (`com0com`):

```bash
# Linux — create a linked pair: /dev/ttyV0 <-> /dev/ttyV1
socat PTY,link=/dev/ttyV0,raw,echo=0 PTY,link=/dev/ttyV1,raw,echo=0 &
PETC_ANALYZER=serial_gas PETC_ANALYZER_PORT=/dev/ttyV0 \
  desktop/.venv/bin/python -m petc.service &
# Feed a test frame to the other end
printf 'CO=0.12,HC=85,CO2=14.2,O2=0.4,LAM=1.001\r\n' > /dev/ttyV1
```

### Adding a new analyzer brand

1. Create `desktop/sidecar/petc/analyzer/<brand>.py`.
2. Subclass `AsciiGasAnalyzer` or `BinaryDieselAnalyzer` (or `SerialAnalyzer` for a new protocol).
3. Override `parse_frame()` to map the brand's field names to `GasReading` / `DieselReading`.
4. Override `poll_command()` if the device needs a trigger byte.
5. Add a branch in `service._build_analyzer()` for the new `PETC_ANALYZER` value.
6. Add frame fixture files and corresponding `parse_frame()` unit tests.

## Testing

Run all sidecar tests:

```bash
desktop/.venv/bin/pytest desktop/tests -q
```

Build the desktop renderer and Electron main process:

```bash
cd desktop
npm run build
```

Build only the renderer:

```bash
cd desktop/renderer
npm run build
```

## Cloud Development

The production cloud app is `cloud/`. Run the full local cloud stack with:

```bash
docker compose up --build
```

For faster backend iteration, run Spring Boot on the host instead:

```bash
cd cloud
./gradlew bootRun
```

Then start MinIO and the portal with the portal pointed at the host:

```bash
API_UPSTREAM=host.docker.internal:8080 docker compose up --build minio cloud-frontend
```

Cloud ports:

- Backend: `http://localhost:8080`
- Cloud frontend: `http://localhost:3000`
- MinIO API: `http://localhost:9000`
- MinIO console: `http://localhost:9001`

The desktop app does not run in Docker.

> The `backend` compose service builds the production cloud application in
> `cloud/`. The similarly named `cloud/backend/` directory is a deprecated spike
> with rival V1–V3 migrations; do not build or run it against the `petc` database.

The operator portal proxies `/api` to `API_UPSTREAM`, which defaults to the
`backend:8080` service in Compose. Override it when the production cloud backend
is running on your host or elsewhere:

```bash
API_UPSTREAM=host.docker.internal:8080 docker compose up cloud-frontend
```

### Fix Flyway Checksum Errors in Local Dev

If the backend fails with a message like:

```text
Validate failed: Migrations have failed validation
Migration checksum mismatch for migration version 1
```

it means the local `petc` Postgres database already applied an older version of a migration file. In development, the simplest fix is to reset the local schema and let Flyway replay all migrations.

This deletes local cloud data in the `petc` database. Run it as the Postgres admin user, because the app user may not own the `public` schema:

```bash
psql postgresql://postgres:postgres@localhost:5432/petc \
  -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public AUTHORIZATION petc; GRANT ALL ON SCHEMA public TO petc; GRANT ALL ON SCHEMA public TO public;"
```

If your local Postgres container uses a different admin password or container name, run the same SQL through that admin connection.

Then restart the backend so Flyway replays all migrations:

```bash
cd cloud
./gradlew bootRun
```

If you need to preserve data, do not drop the schema. Use Flyway repair only after confirming the migration file change is intentional:

```bash
docker run --rm flyway/flyway:latest \
  -url=jdbc:postgresql://host.docker.internal:5432/petc \
  -user=petc \
  -password=petc \
  repair
```

For production, never edit an applied migration file. Add a new migration with the
next version number instead (`V6__...sql` at the time of writing).

## Connecting a Center to the Cloud

A center authenticates to the cloud with a **center API key**, sent as the
`X-Center-Key` header on every ingest request. Keys are issued from the operator
portal, stored only as bcrypt hashes, and shown exactly once at issue time.

### 1. Sign in to the operator portal

Open `http://localhost:3000`. The portal is cross-tenant: it is a super-admin
login, not a center login, so it takes no center/tenant name.

```text
Email:    connect@lisensyago.ph
Password: test12345!
```

That account is seeded by migration `V5__super_admin_auth.sql` for dev and
accreditation-demo use. The password hash is committed to source control —
rotate or remove it before any production deployment.

### 2. Create the center

On **Centers**, add a center with a display name and a slug. Add the billing contact name, email, and phone when available. Postpaid statements are emailed to that billing address when email delivery is enabled.

| Field | Example | Notes |
|---|---|---|
| Center Name | `Makati ETC` | Shown in the portal |
| Slug | `makati-etc` | Lowercase, numbers, hyphens; unique; becomes the center's `centerId` |

Select **Set up LTMS credentials now** to enter the LTMS username, password, business ID, and PETC code during registration. The saved password goes to AWS Secrets Manager. LTMS uploads require separate activation. Existing centers can use **LTMS setup** on the center detail page.

Or via the API:

```bash
curl -s -X POST http://localhost:3000/api/tenants \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"Makati ETC","slug":"makati-etc"}'
```

### 3. Issue an API key

Open the center under **Centers**, then choose **Issue key** on the intended lane under **Lanes**. New centers start with Lane 1.

Download the commissioning file immediately (and store it securely). It
contains the one-time raw key, expected center slug and lane number, cloud URL, and update channel. Only
the key's bcrypt hash is stored by the cloud, so a lost key cannot be recovered
— only re-issued.

Each lane holds **at most one active key**. Use **Rotate key** on that lane to replace it. The previous key starts returning `401` immediately.

### 4. Point the center's sidecar at the cloud

For a packaged app, select the downloaded commissioning file on first launch.
For local sidecar development, use the same commissioning file and set its path when starting the sidecar.

```bash
PETC_CONFIG_PATH=/path/to/petc-makati-etc-lane-1.properties \
PETC_DATA_DIR=/tmp/petc-mock-data \
PETC_PORT=8765 \
PETC_GOV_MOCK=true \
desktop/.venv/bin/python -m petc.service
```

Electron spawns its own sidecar and always supplies `PETC_PORT` and
`PETC_DATA_DIR`. In development it can also load `desktop/petc.properties`. A
packaged app requires a center-specific commissioning file on first launch and
stores it as `petc.properties` in Electron's per-user app-data directory. The
file can be replaced later from **Settings → Center Commissioning**.

### 5. Verify the connection

Confirm the key authenticates:

```bash
curl -s -o /dev/null -w '%{http_code}\n' \
  http://localhost:8080/api/registry/vehicle/ABC1234 \
  -H "X-Center-Key: petc_replace_with_the_issued_key"
# 200 = connected; 401 = key invalid, revoked, or superseded by a re-issue
```

Then run a mock test and LTMS upload in the desktop app, and reopen the portal's
**Centers** page. The center's row should now show `1` active license and a
recent **Last Sync**.

You can also confirm the submission landed under the right tenant:

```bash
psql postgresql://petc:petc@localhost:5432/petc \
  -c "SELECT t.slug, s.test_id, s.state FROM submissions s JOIN tenants t ON t.id = s.tenant_id;"
```

### Revoking a key

**Revoke** on the lane row disables its key immediately; the lane's next
request fails with `401`. Revoked rows are retained for audit — revoking is not a
delete.

### Dev shortcut: the built-in mock key

For local work you can skip issuing a key entirely. The backend accepts a
hardcoded key and auto-creates a `dev-center` tenant for it:

```text
X-Center-Key: dev-insecure-key
```

```bash
PETC_CLOUD_URL=http://localhost:8080 \
PETC_CENTER_ID=dev-center \
PETC_CLOUD_KEY=dev-insecure-key \
PETC_DATA_DIR=/tmp/petc-mock-data \
PETC_PORT=8765 \
PETC_GOV_MOCK=true \
desktop/.venv/bin/python -m petc.service
```

Controlled by, and **must be disabled outside dev**:

```text
DEV_CENTER_KEY_ENABLED=true
DEV_CENTER_KEY=dev-insecure-key
DEV_CENTER_SLUG=dev-center
DEV_CENTER_NAME=Mock PETC Center
```

`ProductionGuard` fails startup closed if the `production` profile is active
while this dev key is still enabled.

## AWS Deployment

The Terraform stacks, initial bootstrap sequence, GitHub environment variables,
retention policy, and desktop release flow are documented in
[`infra/README.md`](infra/README.md). UAT deploys from `release`; production
deploys from `main` through the protected GitHub `PROD` environment.

## Current Development Notes

- The analyzer, camera, printer, and gov registry integrations are mocked by default only in the `dev` profile.
- The LTMS upload wizard stores full submission payloads in SQLite and, outside dev/demo, submits through the cloud `/api/submissions` path.
- Existing dev SQLite databases are upgraded with additive startup migrations while the schema is still moving quickly.
- Production uses fail-closed startup checks and blocks CEC print until LTMS/cloud acceptance and required photo upload complete.
