# Live PETC upload testing and troubleshooting

Use this runbook at the live emission center to test a manually encoded application upload and hand off failures while the lead developer is away. The procedure starts in PETC Desktop and follows the same record through Digiflash Cloud, LTMS and IRDS.

## Start here

- Use one real, authorized **plated renewal** from the commissioned lane, captured and submitted on the same Manila calendar day. Run one fuel at a time. After the first record is accounted for in both systems, repeat with a real inspection of the other fuel type.
- Click **Transmit to LTMS** once. If the screen stalls, record the local test ID and Manila time, then look up the existing submission in **Test History** and the cloud portal. A timeout, duplicate, or `RECONCILING` state requires a status check before another upload.
- Record **LTMS outcome**, **IRDS outcome**, and **CEC preview/print** separately. `PASSED` can appear before IRDS finishes. A queued response or a “Submission Sent” toast only confirms progress.

This guide uses the behavior of production task `petc-prod-api:12`, running the December 11, 2026 release. At verification, LTMS upload and IRDS were enabled and the active CEC sequence width was four digits, producing a 14-digit number. The Terraform defaults in the repository differ from the running task. Check the active task definition after a deployment. [Production release][release] · [Production ECS service][ecs]

## Before the operator starts

| Check | What to verify |
| --- | --- |
| People and access | Record the center supervisor, developer on call, cloud operator who can view the production portal and logs, and the person who can check an LTMS or IRDS record with the registry. Use individually assigned accounts. |
| Production lane | Open **Settings → Center Commissioning**. Check `production`, the issued center and active lane, the production cloud URL, today's Manila business date, and available quota. Check balance if billing is prepaid. A test stays with the lane that captured it. |
| LTMS center account | Ask the production super-admin to confirm that the pilot tenant has an **enabled** production LTMS configuration with the issued username, business ID, five-digit PETC code, and a resolvable secret reference. Saving onboarding credentials creates a disabled configuration. Confirm that the account has CEC upload privilege and the approved production egress is allowlisted. |
| Workstation | Record the installed desktop build, analyzer model and COM port, and the selected camera. Check the Windows clock, LAN/internet, camera preview, and analyzer connection. Confirm the app can read one physical serial for the Windows system drive. |
| Existing work | Check **Test History** on the lane and **Submissions** in the cloud portal for earlier pending or uncertain attempts. Resolve the previous attempt for the same inspection before starting another. |
| IRDS connection | Have cloud operations confirm the running writer configuration, database access and the approved protected network route. The current JDBC configuration has TLS disabled. Check the route or TLS before sending real owner data or images through it. |

[Commissioning UI][commissioning] · [Center configuration endpoint][onboarding] · [IRDS connection][irds-connection]

## Run the manual upload

1. In **Run Test**, choose the vehicle’s actual fuel and inspection purpose. For the pilot, use **Renewal**. Capture the readings from the correct analyzer. Write down the local test ID and capture time. Use a fresh same-day test for each authorized vehicle.
2. Open the completed test under **LTMS Upload**. If lookup comes back empty, enter the data from the actual registration and verify prefilled values if lookup does return a match. A lookup miss is expected in the deployed manual-entry path. The app’s **Manual Encoding Mode** label is reserved for initial registration. A plated renewal can still be encoded manually. The deployed IRDS preflight requires a real plate, so a plate-less initial registration can get through the wizard and fail before LTMS. Keep that case out of the live pilot until its supported handling is agreed.
3. Complete the wizard using the checklist below. Let the details and camera queries finish before transmitting. Use the photo button in the upload wizard so it creates the IRDS evidence alongside the visible photo.
4. Click **Transmit to LTMS** once. Note the result and any error. The desktop waits in the foreground for up to about 60 seconds. If it moves to **Awaiting LTMS Registry**, track the same record in **Test History** and the portal.
5. In the cloud portal’s **Submissions** page, match the center, lane, local test ID and time. Record the cloud submission ID, assigned CEC number, LTMS inbox ID, evaluation, and expiry when present. Inspect the full payload only in the authorized production session.
6. Confirm the same CEC and explicit passing evaluation in the approved LTMS view or with the center's LTMS contact. The deployed gateway can default an omitted evaluation to `PASSED`, so an app pass alone is insufficient for pilot sign-off. Confirm the matching IRDS outbox record reaches `COMPLETED` and, where registry access is available, verify the corresponding IRDS record. Check the CEC preview and the expected billing and quota change for the single acceptance. Verify physical print separately if it is part of the pilot.

[Deployed wizard][wizard] · [LTMS response handling][gateway] · [IRDS worker][irds-worker]

### Wizard checklist

| Step | What to fill or check |
| --- | --- |
| Vehicle | Plate, MV file number, engine and chassis numbers, make, series, vehicle type, year, color, transmission, classification, DOTr group and fuel. Complete OR type, CR date and number, and district office from source records when available. Keep the same fuel and purpose as the captured test. |
| Owner | Select individual or organization. Enter first and last name for an individual, or registered organization name. Check address and city. Use the middle name when present. |
| Results | GAS requires captured CO, HC, CO₂, O₂, lambda and positive RPM locally. DIESEL needs opacity and K value for the submission bundle and the correct turbo flag. Check aspiration and condition against the vehicle. The deployed diesel path can zero-fill missing readings, including RPM, so check the actual analyzer output and raise any missing measurement before filing. An LTMS rejection for a zero or missing reading calls for checking the adapter, source and field mapping. |
| Technician | Confirm the actual technician’s name, TESDA certificate number and center certificate number. |
| Photos | Use the wizard’s **Take photo** or **Retake photo** control with a clear view of the rear and plate. It saves a visible image and a private four-view JPEG composite. The visible image uses the internal `FRONT` tag. A thumbnail does not verify that the composite exists or uploaded. |
| Review | Check the vehicle identifiers, the test's Manila date, purpose, fuel, technician and result against the source. Record the local test ID before clicking **Transmit to LTMS**. |

[Deployed form and photo capture][wizard] · [Desktop reading validation][reading-validation] · [IRDS required fields][irds-mapper]

## Diagnose and recover

| What you see | First check and recovery |
| --- | --- |
| **Next** is disabled or the sidecar returns HTTP `422` | Read the inline error or response detail. Correct data against the registration and technician record. For a reading error, check the analyzer model, selected fuel, COM settings, parser output and RPM input. If the local validator rejected the record before it was queued, correct the input in the wizard and submit that test. |
| `PETC_NOT_READY`, `LANE_IDENTITY_CHANGE_BLOCKED`, `LATE_TEST_SUBMISSION_NOT_ALLOWED`, HTTP `401`, `403`, `409`, `429` | Check the request stage and exact error. Verify the issued center/lane, active credential, authorization, Manila capture date, quota and prepaid funding where applicable. Use the original lane if it still owns the test. A late record needs the center's incident or retest procedure. Keep its original timestamps. |
| Lookup says **not found** | Continue manual encoding for an eligible plated vehicle. The deployed registry adapter returns an empty result for vehicle lookup. A timeout or service error is different from an empty lookup, so record the status separately. |
| Photo looks saved but the cloud record is absent or the desktop says upload is queued | Check the local status and sidecar logs for presign versus S3 PUT versus cloud enqueue. Verify the wizard photo and composite exist for this test ID and the workstation can reach the approved cloud and S3 endpoints. Check `image/jpeg`, checksum and a freshly issued presign if the transfer expired. The existing local row retries transient transport failures. |
| `ACTION_REQUIRED` with **IRDS data or evidence is not ready for upload** | This preflight runs before LTMS. Check plate/MV file/engine/chassis, owner and address, make/year/color/classification, TESDA, numeric readings, offset-bearing capture timestamp, system-drive serial and the private evidence reference. A regular photo upload can leave `irdsEvidence` missing. Check the wizard photo path and file before requesting a corrected filing. |
| `PENDING`, `WAITING_FOR_LTMS`, `IN_FLIGHT`, or no response to the click | Compare local and cloud state by the same test ID. A local pending row without a cloud row points to evidence transfer or enqueue. A cloud row with zero attempts points to the worker, upload gates, scheduled attempt or a missing IRDS writer. An in-flight row needs status observation. Leave the original record in place. |
| `BLOCKED`, quota exhausted, LTMS `905` or `955` | Distinguish a prepaid funding hold, local lane capacity, LTMS daily limit and LTMS retest restriction. The existing held record can dispatch after funding. Follow the registry’s next eligible time and the app’s Manila date cutoff when deciding whether another inspection is needed. |
| `AUTH_BLOCKED`, LTMS `301` or `321`, or repeated authentication errors | Have cloud operations verify center enablement, center-to-account mapping, secret access and LTMS upload privilege. For `311`, the application can refresh once. For `312`, the intended recovery uses the shared token cache. Stop repeated login attempts for account-lock or missing-privilege codes. |
| LTMS `908`, `973`, `961` or `962` | Check the original capture time, Windows clock, time zone, reading units, mapped field and presence of required nonzero values. Preserve the real values. If the app encoded them incorrectly, file a code issue against the mapper or analyzer adapter with redacted evidence and reproduce offline. |
| `FAILED_EVALUATION` or LTMS `917` | Record LTMS's reasons and next eligible inspection time. Treat it as a registry outcome and withhold a passing CEC. Follow the authorized retest process. |
| LTMS `926`, `943`, `976`, timeout after dispatch, or `RECONCILING` | Capture submission ID, assigned CEC, inbox ID if available, attempt number and timestamp. Have the designated LTMS operator search by CEC and inspect the existing attempt. Keep the record on hold until the outcome is known. If accepted, recover that CEC. If the registry confirms absence, use the approved recovery for the same inspection. |
| LTMS passed but IRDS is still pending, `ACTION_REQUIRED`, or `RECONCILING` | Trace the IRDS row for the same cloud submission ID and CEC. `ACTION_REQUIRED` points to data or evidence. For `RECONCILING`, the IRDS operator checks the existing row for the same CEC, plate and image filename before any replay. Fix IRDS independently of LTMS. |
| LTMS passed but CEC PDF or print fails | Check that the desktop polled and saved the accepted result, then check sidecar PDF errors, the preview and the Windows print queue. Recover printing using the existing CEC. A print fault does not require a new filing. |

### When a corrected filing needs a developer

For a confirmed pre-dispatch error, a correction can still be trapped in the original submission. The deployed sidecar reuses the saved bundle for an existing `ACTION_REQUIRED` record even if the operator edits fields in the wizard. The cloud supports re-enqueueing a corrected `ACTION_REQUIRED` bundle on the existing lane/test key, but the desktop can fail to send the new bundle. If the same stale error returns after a correction, escalate for supported same-record recovery. The code fix belongs in the desktop-to-cloud correction path and should test one pre-dispatch validation error plus an uncertain outcome that remains protected from replay.

[Desktop reuse behavior][desktop-submit] · [Cloud re-enqueue behavior][cloud-enqueue] · [Registry error codes][error-codes] · [IRDS outbox states][irds-outbox]

### Where to fix a confirmed defect

| Reproduced defect | Fix and test |
| --- | --- |
| Thumbnail exists but the composite is missing | Trace `captureVerificationSet` through `uploadTestPhoto` and the reconciler's evidence upload. Surface a missing composite before transmission. Test an older photo without evidence and a fresh retake with evidence. |
| Plate-less initial registration fails deep in preflight | Confirm the allowed IRDS handling with the registry. Until the contract supports that case, have the wizard explain the plate requirement before enqueue. Test a plated renewal and a plate-less initial registration offline. |
| LTMS reports a missing or zero diesel reading | Compare the captured serial frame, parsed reading, saved result and outbound field. Fix the adapter or mapper at the first point they diverge. Add a fixture from the affected analyzer model with the correct units. |
| HTTP success has no evaluation, or the returned CEC cannot be sent to IRDS | Check the response contract. Change the LTMS response handler to hold ambiguous results for reconciliation and surface a CEC format mismatch before IRDS replay. Cover missing evaluation and a returned CEC with an unexpected length in fixtures. |

[Photo capture][wizard] · [Desktop reading validation][reading-validation] · [LTMS response handler][gateway] · [IRDS mapper][irds-mapper]

## Read-only checks for junior developers

### On the Windows lane

Use the installed app and the operator's Windows account. These PowerShell checks read the service and print a limited set of fields. Inspect any detailed rejection reason locally and redact it before putting it into a ticket.

```powershell
$local = 'http://127.0.0.1:8765'
Invoke-RestMethod "$local/health" -TimeoutSec 10
Invoke-RestMethod "$local/status" -TimeoutSec 10 |
    Select-Object agent_version, readiness_ready, readiness_reason,
                  analyzer_connected, lane_number, lane_quota_remaining,
                  lane_quota_business_date

$testId = Read-Host 'Local test ID'
if ($testId -match '^[0-9a-fA-F-]{36}$') {
    Invoke-RestMethod "$local/api/v1/upload/status/$testId" -TimeoutSec 10 |
        Select-Object state, submissionId, certificateNo
}

# Check whether Windows exposes the serial without displaying it.
$driveLetter = ($env:SystemDrive).TrimEnd(':')
$disk = Get-Partition -DriveLetter $driveLetter | Get-Disk
$serials = @($disk | ForEach-Object { $_.SerialNumber } |
    Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
"One system-drive serial available: $($serials.Count -eq 1)"
```

The upload status endpoint returns the **local** submission ID. Use the local test ID to find the **cloud** submission ID in the portal. Open the **Storage & Logs** panel in **Settings** for the actual app-data folder. Electron logs sidecar output with `[sidecar]` in the app log. Check `photos/<local-test-id>/irds-evidence.jpg` for presence and size without attaching or transferring the image. Keep the SQLite database and the photo folder intact while diagnosing.

[Desktop status and upload endpoint][desktop-status] · [Windows disk serial code][disk] · [Electron sidecar logs][electron]

### In the cloud

1. Use the [production API health endpoint][health] to confirm the app is reachable. Inspect the submission in the portal with a production account. Record state, attempts, cloud submission ID, CEC, inbox ID, LTMS code and a redacted error. A healthy API can still have a paused worker or an external connectivity issue.
2. In [ECS][ecs], check that the running deployment matches the pilot release. Inspect only the settings you need, such as the LTMS mode and upload gates, `IRDS_ENABLED`, and whether endpoint values are configured. Check `/ecs/petc-prod-api` in CloudWatch and filter around the attempt by cloud submission ID and time. Typical messages include `accepted by LTMS`, `IRDS upload requires corrected source data` and `IRDS upload outcome is uncertain`. A quiet log by itself cannot confirm delivery.
3. If the portal omits an IRDS status, ask the on-call developer with approved read-only PostgreSQL access to run the following from the team's established production access path. This returns states and identifiers without selecting the test payload or photo data.

```sql
\prompt 'Cloud submission UUID ' submission_id
BEGIN READ ONLY;

SELECT id, test_id, state, attempts, cec_number, ltms_inbox_id,
       ltms_evaluation, ltms_error_code, reconciliation_status, accepted_at
FROM submissions
WHERE id = :'submission_id'::uuid;

SELECT attempt_no, state, ltms_error_code, started_at, finished_at
FROM submission_attempts
WHERE submission_id = :'submission_id'::uuid
ORDER BY attempt_no DESC
LIMIT 10;

SELECT acceptance_seq, cec_number, state, updated_at
FROM irds_outbox
WHERE submission_id = :'submission_id'::uuid
ORDER BY acceptance_seq DESC;

ROLLBACK;
```

Use the team's approved secrets and access tooling. Keep passwords, JWTs, lane keys, presigned URLs, raw payloads and vehicle/owner images out of tickets, chat and copied logs. For a production correction, keep the original IDs and have the authorized cloud or registry operator own any replay, database change, credential rotation or deployment.

## Handoff and sign-off

Copy this into the incident or live test log for each vehicle. Use an internal reference or masked plate rather than the owner record.

```text
Center / lane / desktop build:
Developer on call / center contact:
Manila capture time / attempted upload time:
Fuel / purpose / masked vehicle reference:
Local test ID / local submission ID / cloud submission ID:
Last confirmed stage / HTTP status / application or LTMS code:
LTMS state / CEC / inbox ID / evaluation / expiry:
IRDS state / last checked time:
CEC preview and physical print if in scope:
Quota and billing result:
Actions already taken / registry status checked by:
Next action / named owner / next check time:
```

Mark the pilot complete after one GAS and one DIESEL case have independently verified LTMS outcomes, matching IRDS outcomes and consistent portal/desktop records. Record an early termination, failure or pending registry check against its own test ID. Reproduce rejected inputs, duplicate responses and timeouts with fixtures on the matching release. Keep fault injection and dummy vehicles in offline or UAT testing.

[release]: https://github.com/salmon-innovations/PETC/actions/runs/48737237473
[ecs]: https://ap-southeast-1.console.aws.amazon.com/ecs/v2/clusters/digiflash-prod/services/petc-prod-api-service/health?region=ap-southeast-1
[health]: https://app.petc.siiportal.com/actuator/health/readiness
[commissioning]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/desktop/renderer/src/pages/settings/CommissioningPage.tsx
[onboarding]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/cloud/src/main/java/com/petc/ltms/config/LtmsOnboardingService.java#L43
[wizard]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/desktop/renderer/src/pages/upload/LtmsUploadPage.tsx#L468
[gateway]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/cloud/src/main/java/com/petc/ltms/LtmsSubmissionGateway.java#L69
[irds-connection]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/cloud/src/main/java/com/petc/irds/config/IrdsConnectionConfiguration.java#L48
[irds-worker]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/cloud/src/main/java/com/petc/irds/outbox/IrdsDispatchWorker.java#L36
[irds-mapper]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/cloud/src/main/java/com/petc/irds/IrdsRecordMapper.java#L30
[irds-outbox]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/cloud/src/main/java/com/petc/irds/outbox/IrdsOutboxRepository.java#L82
[reading-validation]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/desktop/sidecar/petc/api/server.py#L2551
[desktop-submit]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/desktop/sidecar/petc/api/server.py#L1559
[desktop-status]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/desktop/sidecar/petc/api/server.py#L1939
[disk]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/desktop/sidecar/petc/submissions/workstation.py#L13
[electron]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/desktop/electron/main.ts#L80
[cloud-enqueue]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/cloud/src/main/java/com/petc/submissions/SubmissionService.java#L95
[error-codes]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/cloud/src/main/java/com/petc/ltms/LtmsErrorCodeCatalog.java#L13
