# Simplified GAS upload plan for O₂

**Proposed rule for all analyzers, including the MQ-550.** Omit the `inspection.o2` key from LTMS upload and replacement requests when O₂ is unavailable or zero. Preserve the original reading locally and in IRDS. No per-model list, operator checkbox or new database column.

**Open decision before enabling zero omission.** The LTMS guide allows omission when the equipment cannot measure O₂. It does not cover a real zero from a working sensor. Confirm that case with LTMS before enabling it. Until then, preserve measured zero and block it before CEC allocation. Do not retry a rejected record by silently dropping its measurement.

| Captured GAS O₂ | Proposed LTMS JSON | IRDS after LTMS acceptance |
| --- | --- | --- |
| Unavailable on an otherwise valid capture | Omit the key | SQL `NULL` |
| Measured `0.00` | Omit only if LTMS confirms this case | Preserve `0.00` |
| Positive, e.g. `0.01` | Send the number unchanged | Preserve the value within existing precision limits |
| Negative, malformed, nonfinite or sensor fault | Block before dispatch | No insert |

## Implementation

1. **Capture and display.** Make `o2_pct` nullable in the desktop types and validation. Remove missing-to-zero defaults. Keep frame length, checksum and fault checks. Preserve raw frames and actual values. Show “Not measured” for unavailable O₂ and two decimals for readings, including `0.00` and `0.01`. Keep saved readings authoritative on retries.
2. **Cloud.** Validate GAS O₂ in `LtmsSubmissionGateway` before allocating a CEC. Apply the same rule to replacement. In `LtmsCecPayloadMapper`, skip adding the key for permitted omissions. Keep the canonical payload intact for `IrdsRecordMapper`. Leave DIESEL, other gas readings, verdicts and reconciliation unchanged.
3. **Verify.** Check the serialized JSON for an absent key rather than JSON null. Test missing, zero, positive and invalid readings, including a checksum-valid MQ-550 zero. Check IRDS values separately. Blocked cases must consume no new CEC or charge. Confirm the unavailable case in an authorized LTMS pilot. Test the measured-zero proposal separately if authorized. Never infer permission from a successful mock or a missing error.

## Evidence in this package

- **Inspection photo, page 24 and following excerpt.** Section i.1 identifies CO and HC as the gasoline idle-test targets. Section i.2.1 lists O₂ among the exhaust gas analyzer measurements. Neither section specifies LTMS request fields or how to report zero.
- **LTMS API 2.1.2.** In `interface_PETC_v2_2.yml`, lines 478–482 and 521–525, O₂ is numeric and absent from the required list. The schema does not explicitly allow JSON null.
- **LTMS error guide.** In `PETV_V2_ERROR_CODES.xlsx`, `Export Worksheet`, C74:E75 (933/934) permits omission or null without measuring equipment. C92:E92 (962) rejects submitted zeros and negatives. C87:E87 (951) gives a general missing-parameter warning.
- **IRDS.** `IRDS-column-evidence.json` confirms `lto_petcdb.digiflash.o2` is nullable `DECIMAL(10,2)`. This establishes storage capability only.
- **MQ-550.** The [17-byte decoder](https://github.com/salmon-innovations/PETC/blob/fcece6337e75ece0336d8178b58c9152b12b451d/desktop/sidecar/petc/analyzer/cartesykj_gas.py#L51-L73) reads O₂ from bytes 7–8 using zero-based offsets. Raw zero decodes to a measured zero. Investigate recurring zeros separately from LTMS transport timeouts.
