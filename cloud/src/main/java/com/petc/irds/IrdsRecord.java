package com.petc.irds;

import java.math.BigDecimal;
import java.sql.Date;
import java.sql.Timestamp;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/** A fully specified IRDS row. Callers must supply measured and authoritative values;
 * this class deliberately does not substitute missing measurements or timestamps. */
public final class IrdsRecord {
    static final Map<String, Integer> STRINGS = Map.ofEntries(
            Map.entry("cec_number", 15), Map.entry("plate_no", 7), Map.entry("mv_file_no", 15),
            Map.entry("mv_owner", 50), Map.entry("address", 100), Map.entry("make", 50),
            Map.entry("mv_type", 50), Map.entry("year_model", 6), Map.entry("color", 10),
            Map.entry("petc_name", 100), Map.entry("petc_code", 8), Map.entry("fuel_type", 10),
            Map.entry("test_result", 10), Map.entry("authentication_no", 15),
            Map.entry("chassis_no", 40), Map.entry("engine_no", 40), Map.entry("classification", 40),
            Map.entry("brgy_code", 20), Map.entry("technician", 50), Map.entry("tesda", 50),
            Map.entry("lane_count", 2), Map.entry("lane", 2), Map.entry("macaddress", 50),
            Map.entry("hddserial", 50), Map.entry("image_filename", 50));
    static final Set<String> DECIMALS = Set.of("co", "co2", "o2", "nox", "lambda", "opacity", "rpm", "oiltemp");
    static final Set<String> DATES = Set.of("tesda_ex", "lto_aut_ex", "dti_acc_ex");
    static final Set<String> TIMESTAMPS = Set.of("date_time_tested", "date_time_uploaded", "date_time_validated");
    static final Set<String> OPTIONAL = Set.of("itkey", "mv_type", "co2", "o2", "nox", "lambda", "rpm", "oiltemp", "brgy_code", "tesda_ex", "macaddress", "lto_aut_ex", "dti_acc_ex");
    private final Map<String, Object> values;

    public IrdsRecord(Map<String, ?> input) {
        var expected = new java.util.HashSet<String>();
        expected.addAll(STRINGS.keySet()); expected.addAll(DECIMALS); expected.addAll(DATES); expected.addAll(TIMESTAMPS);
        expected.addAll(Set.of("itkey", "hc", "image"));
        if (!expected.containsAll(input.keySet())) throw new IllegalArgumentException("Unknown IRDS column");
        var copy = new LinkedHashMap<String, Object>();
        for (String column : expected.stream().sorted().toList()) {
            Object value = input.get(column);
            if (value == null && !OPTIONAL.contains(column)) throw new IllegalArgumentException("Missing IRDS field: " + column);
            if (value != null) validate(column, value);
            copy.put(column, value instanceof byte[] bytes ? bytes.clone() : value instanceof Timestamp ts ? Timestamp.valueOf(ts.toLocalDateTime()) : value instanceof Date d ? Date.valueOf(d.toLocalDate()) : value);
        }
        this.values = java.util.Collections.unmodifiableMap(copy);
    }
    private static void validate(String col, Object value) {
        if (STRINGS.containsKey(col)) {
            if (!(value instanceof String s) || s.isBlank() || s.codePointCount(0, s.length()) > STRINGS.get(col)) throw new IllegalArgumentException("Invalid IRDS field: " + col);
        } else if (DECIMALS.contains(col)) {
            if (!(value instanceof BigDecimal n) || n.scale() > 2 || n.precision() - n.scale() > 8) throw new IllegalArgumentException("Invalid IRDS decimal: " + col);
        } else if (DATES.contains(col)) {
            if (!(value instanceof Date)) throw new IllegalArgumentException("Invalid IRDS date: " + col);
        } else if (TIMESTAMPS.contains(col)) {
            if (!(value instanceof Timestamp)) throw new IllegalArgumentException("Invalid IRDS timestamp: " + col);
        } else if (col.equals("hc")) {
            if (!(value instanceof Integer)) throw new IllegalArgumentException("Invalid IRDS HC");
        } else if (col.equals("itkey")) {
            if (!(value instanceof Long)) throw new IllegalArgumentException("Invalid IRDS itkey");
        } else if (col.equals("image")) {
            if (!(value instanceof byte[] b) || b.length < 4 || b.length > 16_777_215 || (b[0] & 255) != 255 || (b[1] & 255) != 216 || (b[b.length-2] & 255) != 255 || (b[b.length-1] & 255) != 217) throw new IllegalArgumentException("Invalid IRDS JPEG");
        }
    }
    Map<String, Object> values() { return values; }
}
