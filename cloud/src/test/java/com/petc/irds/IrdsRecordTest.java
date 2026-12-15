package com.petc.irds;
import org.junit.jupiter.api.Test;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.util.HashMap;
import static org.junit.jupiter.api.Assertions.*;
class IrdsRecordTest {
    private HashMap<String, Object> row() {
        var row = new HashMap<String, Object>();
        IrdsRecord.STRINGS.keySet().forEach(k -> row.put(k, "X"));
        IrdsRecord.DECIMALS.forEach(k -> row.put(k, new BigDecimal("1.00")));
        IrdsRecord.TIMESTAMPS.forEach(k -> row.put(k, Timestamp.valueOf("2026-12-11 12:00:00")));
        row.put("itkey", 1L); row.put("hc", 4); row.put("image", new byte[]{(byte)255,(byte)216,(byte)255,(byte)217});
        return row;
    }
    @Test void missingMeasurementsAndValidationTimeAreNeverInvented() {
        for (String key : new String[]{"date_time_validated", "hc", "co"}) {
            var r = row(); r.remove(key);
            assertThrows(IllegalArgumentException.class, () -> new IrdsRecord(r));
        }
    }
    @Test void rejectsOversizedCecAndInvalidEvidence() {
        var r = row(); r.put("cec_number", "123456789012345678901");
        assertThrows(IllegalArgumentException.class, () -> new IrdsRecord(r));
        r.put("cec_number", "123"); r.put("image", new byte[]{1,2,3,4});
        assertThrows(IllegalArgumentException.class, () -> new IrdsRecord(r));
    }
    @Test void requiresNonNullCompositeUniqueKey() {
        var r = row(); assertDoesNotThrow(() -> new IrdsRecord(r));
        r.remove("itkey"); assertDoesNotThrow(() -> new IrdsRecord(r));
        assertThrows(IllegalArgumentException.class, () -> new IrdsWriter(null, true).insert(new IrdsRecord(r)));
    }
}
