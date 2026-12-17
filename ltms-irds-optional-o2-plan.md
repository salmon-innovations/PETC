# Optional O₂ for GAS uploads

Allow a GAS inspection to proceed without O₂ only when the analyzer is known to lack that measurement. Preserve actual readings, including zero, in the test record. Stop an invalid reading before it reaches LTMS. Keep DIESEL handling, all other gas checks and the local emissions verdict unchanged.

## Proposed behavior

| GAS capture | Desktop behavior | LTMS and IRDS |
| --- | --- | --- |
| Valid positive reading, such as `0.42` | Save and display the measured value. | Send `inspection.o2 = 0.42` and write `o2 = 0.42`. Keep existing precision checks. |
| Confirmed analyzer without an O₂ channel | Save `o2_pct = null` and show “Not measured”. | Send `inspection.o2 = null` and write SQL `NULL`. |
| Analyzer reports zero | Preserve the zero and raw frame. Block upload and explain that LTMS rejects zero. | No outbound upload. |
| Expected reading missing, sensor fault, incomplete frame, negative, nonnumeric or nonfinite value | Flag the capture for inspection or retest. Keep diagnostic evidence. | No outbound upload. |
| Unknown device or older record with no evidence of O₂ capability | Keep missing O₂ blocked. Preserve any recorded zero. | No automatic conversion or replay. |

The exception applies to equipment without an O₂ measurement. A missing token alone cannot establish that. If the analyzer reports a value, retain it even when the device profile says O₂ is unavailable. Do not suppress out-of-range readings or introduce a new emissions threshold.

## Why this change is needed

The desktop currently rejects missing O₂ at both capture and upload, yet accepts zero. The [desktop validator](https://github.com/salmon-innovations/PETC/blob/fcece6337e75ece0336d8178b58c9152b12b451d/desktop/sidecar/petc/api/server.py#L3072-L3095) reproduced both behaviors in offline checks. The [production LTMS mapper](https://github.com/salmon-innovations/PETC/blob/fcece6337e75ece0336d8178b58c9152b12b451d/cloud/src/main/java/com/petc/ltms/LtmsCecPayloadMapper.java#L140-L187) already sends null for absent O₂ and forwards numeric zero unchanged.

In `Downloads/Latest PETC API`, the `inspection_upload` schema in `interface_PETC_v2_2.yml` (API 2.1.2) omits O₂ from the required list. In `PETV_V2_ERROR_CODES.xlsx`, rows 74–75 permit null or omission when the device cannot measure O₂. Row 92 rejects zero and negatives. Row 82 excludes gas readings for DIESEL. Row 87 gives a general missing-parameter warning, so verify the specific exception with an authorized LTMS test before broad rollout.

The [IRDS mapper](https://github.com/salmon-innovations/PETC/blob/fcece6337e75ece0336d8178b58c9152b12b451d/cloud/src/main/java/com/petc/irds/IrdsRecordMapper.java#L59-L65) accepts missing O₂. The [production schema check](https://ap-southeast-1.console.aws.amazon.com/cloudwatch/home?region=ap-southeast-1#logsV2:log-groups/log-group/$252Fecs$252Fpetc-prod-api/log-events/irds-schema-check$252Firds-schema$252Fcdb664dbc44046e6ab0b7aeecb6a886d) confirmed that `lto_petcdb.digiflash.o2` is nullable `DECIMAL(10,2)` with a null default. No IRDS migration is needed.

## Implementation sequence

1. **Confirm the device behavior.** Start from the current `release` branch. Identify the pilot model and protocol from its configuration, manufacturer documentation and representative raw frames. Cover a measured value, a true zero and an unsupported channel or fault where applicable. Enable the exception only for a verified model or configuration. Leave unknown profiles strict. Do not add an operator override.

2. **Keep the distinction at capture.** In `desktop/sidecar/petc/analyzer/`, make `GasReading.o2_pct` nullable. Replace the missing-value fallback in `fofen_ascii.py` and handle the mandatory token in `ascii_gas.py` according to the confirmed profile. The unfinished binary decoder in `fofen_gas.py` uses placeholder zeros and cannot establish a valid test. Keep malformed frames blocked. Preserve measured values from KOENG and CARTESYKJ. Avoid inferring a device limitation from one missing frame.

3. **Carry the capture decision through retries.** The desktop SQLite O₂ column and shared readings contract already accept null. Save the reason for unavailable O₂ with the test, derived from the analyzer at capture time. Use a small nullable local metadata field if the existing record cannot retain it. Leave older records unclassified. Use the saved reading and reason for upload, offline queue recovery and reconciliation, even after a device change. Keep the reason outside the numeric readings map and registry payloads.

4. **Separate capture and submission checks.** In `desktop/sidecar/petc/api/server.py`, allow a genuine measured zero to be recorded but reject it before enqueue. Accept null only for the confirmed unsupported case. Apply the same rule on retry. Update the renderer’s `GasReadings` type and `GasLivePanel` so a missing channel, a pending sample and a measured zero are distinguishable. Show enough precision that `0.01` does not appear as zero. Provide an actionable message for invalid captures.

5. **Guard the cloud upload.** In `LtmsSubmissionGateway`, check supplied GAS O₂ before CEC allocation. Return `ACTION_REQUIRED` for an invalid value, including zero from older clients. Apply the same rule to any replacement request. Keep the nullable LTMS and IRDS mappings and preserve valid numeric readings. If the local branch’s `requiredNonNegativeReading(readings, "o2_pct")` check is merged, replace it with an optional positive-value check. Leave accepted LTMS records and pending IRDS deliveries untouched.

## Verification and release

- **Desktop tests** — Extend `test_serial_analyzers.py`, `test_api.py` and `GasLivePanel.test.tsx` for every row above. Include device changes after capture, a restart, a legacy zero, a missing required CO or HC reading, and an unchanged DIESEL upload. Verify a form edit cannot replace a saved measurement.
- **Cloud tests** — Check the serialized LTMS upload and replacement JSON, IRDS preflight and SQL parameter binding. Verify null stays null, measured values survive unchanged, and an invalid O₂ produces no LTMS request, IRDS insert or charge. Verify one successful retry cannot produce a duplicate submission or charge.
- **Pilot** — Test with stubs on `release` first. Ship the cloud guard before the desktop update. Pilot on one verified device without O₂ and one device with O₂. Confirm explicit LTMS acceptance and IRDS completion for the same CEC in an authorized environment. A mock response alone cannot confirm LTMS behavior.
- **Stop and recover** — If LTMS rejects a confirmed null with 951, or a measured reading disappears, pause the exception for that profile. Preserve the test ID, CEC, raw frame and outcome. Check the registry before retrying an uncertain submission. Never fill missing O₂ with zero, edit historical measurements or resubmit an accepted CEC to repair IRDS.
