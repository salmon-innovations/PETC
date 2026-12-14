# LTMS accreditation settings and rollout plan

Add an **Accreditation** section to the emission center’s cloud setup, under its existing **LTMS Setup** panel. A Super Admin can enter values in the portal or import proposed values from the lane’s `petc.properties` file. The cloud stores the approved values and builds the `accreditation` object for LTMS. Desktop properties can keep a local copy for commissioning and comparison.

Production already maps the four wire fields when `accreditation` exists in the input. The deployed gateway passes the saved submission directly to that mapper. Center setup currently has no way to supply the four values. The cloud change can ship before the desktop update for local comparison and re-export. [Deployed center setup][center] · [Deployed gateway][gateway] · [Deployed mapper][mapper]

## Decide where the values belong

| LTMS field | Record that supplies it | Scope |
| --- | --- | --- |
| `petc_accr_exp` | Expiry printed on the current DTI Certificate of Accreditation for the emission center. | Center branch |
| `petc_auth_exp` | Expiry printed on the current DOTr PETC authorization or official extension for the emission center. | Center branch |
| `tesda_accr_no` | Number printed on the exact TESDA credential that LTMS confirms it expects. | Technician if LTMS expects the individual’s credential. Center branch if LTMS confirms a center-level credential. |
| `tesda_exp_date` | Expiry from the same document as the TESDA number. | Same record as `tesda_accr_no`. |

The center supervisor should supply the current documents for the pilot branch. Ask the LTMS integration contact to confirm the TESDA document type and owner, which fields are required, the accepted date format, and the date used to check expiry. The public DTI requirements establish that the center has separate accreditation and authorization documents and that technicians have TESDA credentials. The LTMS field names alone cannot settle which TESDA document the API expects. Build the center fields and the cloud setup while the TESDA mapping is being confirmed. [DTI requirements](https://fairtrade.dti.gov.ph/services/accreditation/) · [DOTr authorization rules](https://naro.law.upd.edu.ph/issuances/574)

## Cloud center setup and storage

1. Add an additive Flyway migration on current `main`. Store the confirmed center fields by authenticated tenant and center, with dates stored as `DATE`. Check whether `center_authorizations.authorization_expires_at` represents the same official DOTr document and validity boundary. Reuse it only if both match. Otherwise keep the LTMS certificate date explicitly scoped and document how the two values differ. Existing rows start unconfigured until verified values are entered.
2. Add an **Accreditation** section for both center onboarding and editing. Show the relevant document labels, saved values, missing or expired fields, and last update time. Keep updates on a dedicated Super Admin API operation so saving dates preserves the LTMS account, enabled state and credential verification. Apply tenant and center checks, use optimistic concurrency for edits, and audit the actor, target center, time and changed field names. A lane credential has read access only to the accreditation status and center fields needed by its own workstation.
3. Store the TESDA fields according to the confirmed scope. For a technician credential, add the number and expiry to the verified cloud technician record. Resolve the technician from a trusted operator-to-technician binding for the submitted test. If the current lane workflow cannot establish that binding, add it before enabling pilot uploads for that case. A typed name or certificate number in the wizard cannot establish the binding. If LTMS confirms a center credential, include its two fields in the cloud center section.

[Existing center authorization migration][lane-migration] · [Super Admin LTMS setup API][admin]

## Desktop `petc.properties`

Support optional center-scoped keys on the existing commissioning file. Use `YYYY-MM-DD` for local entry and storage, with conversion to LTMS’s confirmed format at the outbound boundary. The example leaves values blank for commissioning.

```properties
petc.accreditation.center.expires=
petc.accreditation.authorization.expires=
```

If LTMS confirms the TESDA credential belongs to the center, also accept `petc.accreditation.tesda.number` and `petc.accreditation.tesda.expires`. For a technician credential, maintain the values on the technician profile so a shared lane can handle multiple technicians.

- **Edit locally and publish through the portal.** Let the center supervisor edit the optional keys and give the file to the Super Admin through the approved commissioning handoff, or provide a separate accreditation-only copy without the lane key. In the center portal, parse the file locally, extract only the allowlisted accreditation fields and center identifier, resolve or verify the selected center, and review the changes before saving through the same Super Admin API. The import must exclude credentials and unrelated file contents from the request.
- **Compare in Desktop.** Read the optional keys in the Electron and sidecar commissioning parsers, preserve them when the file is saved again, and show the cloud-verified status in **Settings → Center Commissioning**. Show differences when the file is newer or stale. Allow existing files without the new keys, and allow the local copy to be refreshed by an updated commissioning export. Editing a workstation file changes its local copy. The cloud values change when the Super Admin saves or approves the import.

[Electron properties import][electron] · [Sidecar properties loader and writer][sidecar-config]

## Build and validate the LTMS request

1. In the cloud worker, load the applicable accreditation record by the submission’s bound center and, if required, verified technician. Remove any client-supplied `accreditation` block from the LTMS-bound copy, then build the trusted block and apply the confirmed field and date rules before allocating a new CEC number or authenticating to LTMS. Preserve the original local evidence bundle and record the accreditation revision used for the attempt.
2. If a required value is missing, invalid or expired, return `ACTION_REQUIRED` with a specific accreditation error and the field to correct in the portal. Record the reason in the submission details and confirm test coverage for zero LTMS calls, zero charges and zero IRDS writes on this path. Keep the normal IRDS preflight and acceptance flow. The desktop should clearly display an `ACTION_REQUIRED` error and retain the existing success behavior for accepted uploads.
3. Add or verify recovery for a confirmed accreditation rejection. The existing desktop can reopen its saved `ACTION_REQUIRED` attempt without sending the updated bundle. Provide a supported same-record retry for a definitively rejected or locally blocked attempt after configuration is fixed. Validate the current state and attempt version, same-day eligibility, lane identity and quota. Keep the test ID, cloud submission ID and any allocated CEC, and create a new attempt in the history. An accepted or uncertain attempt stays on its existing recovery path. Older-day records follow the center’s incident or authorized retest process.

[Deployed worker][worker] · [Cloud re-enqueue path][cloud-enqueue] · [Desktop submission reuse][desktop-submit] · [Live testing runbook][runbook]

## Test and deploy

| Order | Owner | Exit check |
| --- | --- | --- |
| 1. Confirm and collect | Center supervisor and LTMS integration contact | Obtain the current pilot documents and confirm TESDA scope, field requirements and the wire date rules. |
| 2. Implement cloud changes | Backend and portal developers | Verify the migration on an existing database, portal create/edit/import, role and center isolation, stale-edit handling, and that credential settings survive an accreditation edit. |
| 3. Run offline upload tests | QA and backend developer | Run GAS and DIESEL fixtures through the production mapper and fake transport. Assert the exact `accreditation` object, trusted values following a conflicting desktop value, missing and expired values blocking the request, technician scope where required, and correction of a rejected attempt without a new CEC. Test pending and uncertain attempts for duplicate protection. |
| 4. Roll out the cloud release | Cloud operations and Super Admin | Deploy the additive migration, server and portal through the normal release pipeline. Verify the active task settings and worker health. Populate and verify the pilot record in the portal. Review queued work and confirm the applicable centers have their values before exposing their submissions to the changed worker. |
| 5. Verify one live record | Pilot center and on-call developer | Use the submission ID from the pilot incident to check its saved state, LTMS outcome and Manila capture date. Use the supported retry once if still eligible and definitively rejected. If the date has passed, follow the authorized retest process and use an eligible same-day inspection. Verify LTMS acceptance and the IRDS outcome separately. |
| 6. Release the desktop changes | Desktop developer and QA | Test optional-key parsing and save round trips, old files, stale-file comparison, and the rejection notification on the production Windows build. Release the installer for the local-file and UI improvements after validation. |

If the cloud rollout needs to be reversed, hold the affected pilot lane, preserve the existing cloud and IRDS attempt history, and record a known-good application revision. The additive schema and verified values can remain in place. Resolve any in-flight attempt before restoring dispatch.

[center]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/cloud/frontend/src/pages/centers/CenterDetailPage.tsx#L281
[gateway]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/cloud/src/main/java/com/petc/ltms/LtmsSubmissionGateway.java#L42
[mapper]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/cloud/src/main/java/com/petc/ltms/LtmsCecPayloadMapper.java#L152
[lane-migration]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/cloud/src/main/resources/db/migration/V15__multi_lane_support.sql#L8
[admin]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/cloud/src/main/java/com/petc/admin/LtmsCenterConfigsController.java#L24
[electron]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/desktop/electron/commissioning.ts#L43
[sidecar-config]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/desktop/sidecar/petc/config.py#L100
[worker]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/cloud/src/main/java/com/petc/submissions/SubmissionJobRunner.java#L160
[cloud-enqueue]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/cloud/src/main/java/com/petc/submissions/SubmissionService.java#L95
[desktop-submit]: https://github.com/salmon-innovations/PETC/blob/2dee194229f016d9415351ad2e0169e90dd66d87/desktop/sidecar/petc/api/server.py#L1559
[runbook]: https://github.com/salmon-innovations/PETC/blob/main/docs/live-petc-upload-runbook.md
