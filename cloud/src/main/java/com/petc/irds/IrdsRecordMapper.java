package com.petc.irds;

import com.fasterxml.jackson.databind.JsonNode;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.Map;

/** Maps a captured payload and separately trusted submission metadata to an IRDS row. */
public final class IrdsRecordMapper {
    private static final ZoneId MANILA = ZoneId.of("Asia/Manila");
    /** All metadata must be sourced from the authenticated cloud submission, never the desktop payload.
     * uploadedAt and imageFilename must remain stable when reconciling a write. */
    public record TrustedMetadata(Long itkey, String cecNumber, String petcName, String petcCode,
                                  String laneCount, String lane, Instant acceptedAt, Instant uploadedAt,
                                  String imageFilename) {}

    /** Validate before LTMS mutation; the synthetic CEC and time never leave this method. */
    public void preflight(JsonNode payload, TrustedMetadata metadata, byte[] verifiedJpeg) {
        if (metadata == null) throw new IllegalArgumentException("Missing IRDS metadata");
        map(payload, new TrustedMetadata(906L, "20000000000000", metadata.petcName(), metadata.petcCode(),
                metadata.laneCount(), metadata.lane(), Instant.EPOCH,
                metadata.uploadedAt() == null ? Instant.EPOCH : metadata.uploadedAt(), metadata.imageFilename()), verifiedJpeg);
    }

    public IrdsRecord map(JsonNode payload, TrustedMetadata metadata, byte[] verifiedJpeg) {
        if (payload == null || !payload.isObject() || metadata == null) throw new IllegalArgumentException("Missing IRDS payload or metadata");
        if (!Long.valueOf(906).equals(metadata.itkey())) throw new IllegalArgumentException("IRDS itkey must be the approved ITP code 906");
        if (metadata.cecNumber() == null || !metadata.cecNumber().matches("[0-9]{11,20}")) throw new IllegalArgumentException("IRDS CEC must contain the PETC prefix and a 1 to 10 digit OR number");
        var v = payload.path("vehicle"); var o = payload.path("owner"); var t = payload.path("technician");
        var r = payload.path("readings"); var result = payload.path("verdict");
        var row = new LinkedHashMap<String, Object>();
        row.put("itkey", metadata.itkey()); row.put("cec_number", metadata.cecNumber());
        row.put("plate_no", required(v, "plateNo")); row.put("mv_file_no", required(v, "mvNo"));
        String ownerType = required(o, "ownerType");
        String owner;
        if (ownerType.equals("ORGANIZATION")) owner = required(o, "organization");
        else if (ownerType.equals("INDIVIDUAL")) {
            owner = required(o, "firstName") + " " + (optional(o, "middleName") == null ? "" : optional(o, "middleName") + " ") + required(o, "lastName");
        } else throw new IllegalArgumentException("Invalid IRDS owner type");
        row.put("mv_owner", owner); row.put("address", required(o, "address"));
        row.put("make", required(v, "make")); row.put("mv_type", optional(v, "vehicleType"));
        JsonNode year = v.path("yearModel");
        if (!year.isIntegralNumber() || !year.canConvertToInt() || year.intValue() < 1) throw new IllegalArgumentException("Missing vehicle.yearModel");
        row.put("year_model", year.asText()); row.put("color", irdsColor(required(v, "color")));
        row.put("petc_name", metadata.petcName()); row.put("petc_code", metadata.petcCode());
        try { row.put("date_time_tested", local(OffsetDateTime.parse(required(payload, "testDatetime")).toInstant())); }
        catch (java.time.DateTimeException e) { throw new IllegalArgumentException("testDatetime must include a timezone", e); }
        row.put("date_time_uploaded", local(metadata.uploadedAt())); row.put("date_time_validated", local(metadata.acceptedAt()));
        String fuel = required(v, "fuelType");
        if (!fuel.equals("GAS") && !fuel.equals("DIESEL")) throw new IllegalArgumentException("Unsupported IRDS fuel type");
        row.put("fuel_type", fuel); row.put("test_result", required(result, "label"));
        row.put("authentication_no", "906"); row.put("chassis_no", required(v, "chassisNo"));
        row.put("engine_no", required(v, "engineNo")); row.put("classification", required(v, "classification"));
        if (fuel.equals("DIESEL")) { row.put("hc", 0); row.put("co", BigDecimal.ZERO); }
        else { row.put("hc", integer(r, "hc_ppm")); row.put("co", decimal(r, "co_pct", true)); }
        row.put("opacity", fuel.equals("GAS") ? BigDecimal.ZERO : decimal(r, "opacity_pct", true));
        row.put("co2", decimal(r, "co2_pct", false)); row.put("o2", decimal(r, "o2_pct", false));
        // The analyzer NO-to-IRDS NOx mapping is unconfirmed; leave the nullable field unset.
        row.put("lambda", decimal(r, "lambda_value", false));
        row.put("rpm", decimal(r, "rpm", false)); row.put("oiltemp", decimal(r, "oil_temp_c", false));
        row.put("technician", required(t, "technicianName")); row.put("tesda", required(t, "tesdaCertNo"));
        row.put("lane_count", metadata.laneCount()); row.put("lane", metadata.lane());
        row.put("hddserial", required(payload, "hddserial")); row.put("image_filename", metadata.imageFilename());
        row.put("image", verifiedJpeg);
        return new IrdsRecord(row);
    }
    private static Timestamp local(Instant instant) {
        if (instant == null) throw new IllegalArgumentException("Missing trusted IRDS timestamp");
        // IRDS DATETIME columns have second precision. Match the stored value
        // exactly when a duplicate is reconciled after an uncertain write.
        return Timestamp.valueOf(instant.atZone(MANILA).toLocalDateTime().truncatedTo(ChronoUnit.SECONDS));
    }
    private static String required(JsonNode node, String field) {
        String value = optional(node, field);
        if (value == null) throw new IllegalArgumentException("Missing IRDS field: " + field);
        return value;
    }
    private static String optional(JsonNode node, String field) {
        JsonNode value = node.path(field);
        if (value.isMissingNode() || value.isNull()) return null;
        if (!value.isTextual()) throw new IllegalArgumentException("Invalid IRDS field: " + field);
        String text = value.textValue().trim();
        return text.isEmpty() ? null : text;
    }
    /**
     * IRDS accepts at most ten characters for its color column, while an OR/CR
     * can legitimately identify a two-tone color such as {@code GREEN/WHITE}.
     * Keep the original color in the submission payload and CEC; IRDS receives
     * the primary color only when a supported separator identifies a composite
     * color. Do not silently truncate a single long color value.
     */
    private static String irdsColor(String color) {
        String normalized = color.trim().toUpperCase(java.util.Locale.ROOT);
        if (normalized.codePointCount(0, normalized.length()) <= 10) return normalized;
        String[] colors = normalized.split("[\\\\/,;&+]", 2);
        String primary = colors[0].trim();
        if (!primary.isBlank() && primary.codePointCount(0, primary.length()) <= 10) return primary;
        throw new IllegalArgumentException("Invalid IRDS field: color");
    }
    private static BigDecimal decimal(JsonNode node, String field, boolean required) {
        JsonNode n = node.path(field);
        if (n.isMissingNode() || n.isNull()) {
            if (required) throw new IllegalArgumentException("Missing IRDS reading: " + field);
            return null;
        }
        if (!n.isNumber()) throw new IllegalArgumentException("Invalid IRDS reading: " + field);
        return n.decimalValue().stripTrailingZeros();
    }
    private static int integer(JsonNode node, String field) {
        JsonNode n = node.path(field);
        if (!n.isNumber() || n.decimalValue().stripTrailingZeros().scale() > 0) throw new IllegalArgumentException("Invalid IRDS integer: " + field);
        try { return n.decimalValue().intValueExact(); }
        catch (ArithmeticException e) { throw new IllegalArgumentException("Invalid IRDS integer: " + field, e); }
    }
}
