package com.petc.irds;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.math.BigDecimal;
import java.time.Instant;
import java.sql.Timestamp;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class IrdsRecordMapperTest {
    private final ObjectMapper json = new ObjectMapper();
    private final IrdsRecordMapper mapper = new IrdsRecordMapper();
    private final byte[] image = {(byte)255,(byte)216,(byte)255,(byte)217};
    private final IrdsRecordMapper.TrustedMetadata meta = new IrdsRecordMapper.TrustedMetadata(906L, "20260338800001", "Center", "3388", "1", "1", Instant.parse("2026-12-11T04:00:00Z"), Instant.parse("2026-12-11T04:01:00Z"), "evidence.jpg");
    private ObjectNode payload(String fuel) throws Exception {
        return (ObjectNode) json.readTree("""
            {"testDatetime":"2026-12-11T11:00:00+08:00", "hddserial":"DISK-1",
             "vehicle":{"plateNo":"ABC123", "mvNo":"1234", "make":"MAKE", "yearModel":2020, "color":"RED", "fuelType":"%s", "chassisNo":"CHASSIS", "engineNo":"ENGINE", "classification":"PRIVATE"},
             "owner":{"ownerType":"INDIVIDUAL", "firstName":"ANA", "lastName":"SANTOS", "address":"MANILA"},
             "technician":{"technicianName":"TECH", "tesdaCertNo":"TESDA"},
             "verdict":{"label":"PASSED"}, "readings":{"opacity_pct":12.3,"hc_ppm":100,"co_pct":0.32}}
            """.formatted(fuel));
    }
    @Test void dieselUsesApprovedDefaultsAndAcceptanceTime() throws Exception {
        var row = mapper.map(payload("DIESEL"), meta, image).values();
        assertEquals(906L, row.get("itkey")); assertEquals("906", row.get("authentication_no"));
        assertEquals(0, row.get("hc")); assertEquals(BigDecimal.ZERO, row.get("co"));
        assertEquals(new BigDecimal("12.3"), row.get("opacity"));
        assertEquals(Timestamp.valueOf("2026-12-11 12:00:00"), row.get("date_time_validated"));
        assertEquals("DISK-1", row.get("hddserial"));
    }
    @Test void gasolineUsesMeasuredReadingsAndApprovedOpacity() throws Exception {
        var row = mapper.map(payload("GAS"), meta, image).values();
        assertEquals(100, row.get("hc")); assertEquals(new BigDecimal("0.32"), row.get("co"));
        assertEquals(BigDecimal.ZERO, row.get("opacity"));
    }
    @Test void blankOptionalMiddleNameIsTreatedAsAbsent() throws Exception {
        var request = payload("GAS");
        ((ObjectNode) request.path("owner")).put("middleName", "");

        var row = mapper.map(request, meta, image).values();

        assertEquals("ANA SANTOS", row.get("mv_owner"));
    }
    @Test void twoToneOrCrColorUsesPrimaryColorForTheConstrainedIrdsColumn() throws Exception {
        var request = payload("GAS");
        ((ObjectNode) request.path("vehicle")).put("color", "GREEN/WHITE");

        var row = mapper.map(request, meta, image).values();

        assertEquals("GREEN", row.get("color"));
    }
    @Test void longSingleColorIsNotSilentlyTruncatedForIrds() throws Exception {
        var request = payload("GAS");
        ((ObjectNode) request.path("vehicle")).put("color", "METALLIC BLUE");

        assertThrows(IllegalArgumentException.class, () -> mapper.map(request, meta, image));
    }
    @Test void mysqlDatetimePrecisionIsStableForDuplicateComparison() throws Exception {
        var fractional = new IrdsRecordMapper.TrustedMetadata(906L, meta.cecNumber(), meta.petcName(),
                meta.petcCode(), meta.laneCount(), meta.lane(),
                Instant.parse("2026-12-11T04:00:00.987Z"), Instant.parse("2026-12-11T04:01:00.123Z"),
                meta.imageFilename());
        var row = mapper.map(payload("GAS"), fractional, image).values();
        assertEquals(Timestamp.valueOf("2026-12-11 12:00:00"), row.get("date_time_validated"));
        assertEquals(Timestamp.valueOf("2026-12-11 12:01:00"), row.get("date_time_uploaded"));
    }
    @Test void preflightDoesNotRequireAcceptanceTimeOrCec() throws Exception {
        var pending = new IrdsRecordMapper.TrustedMetadata(null, null, "Center", "3388", "1", "1", null, null, "evidence.jpg");
        assertDoesNotThrow(() -> mapper.preflight(payload("GAS"), pending, image));
        assertThrows(IllegalArgumentException.class, () -> mapper.map(payload("GAS"), pending, image));
    }
    @Test void missingMandatoryDataFailsClosed() throws Exception {
        var diesel = payload("DIESEL"); ((ObjectNode) diesel.path("readings")).remove("opacity_pct");
        assertThrows(IllegalArgumentException.class, () -> mapper.map(diesel, meta, image));
        var missing = payload("GAS"); missing.remove("hddserial"); assertThrows(IllegalArgumentException.class, () -> mapper.map(missing, meta, image));
        var wrong = new IrdsRecordMapper.TrustedMetadata(null, meta.cecNumber(), meta.petcName(), meta.petcCode(), meta.laneCount(), meta.lane(), meta.acceptedAt(), meta.uploadedAt(), meta.imageFilename());
        assertThrows(IllegalArgumentException.class, () -> mapper.map(payload("GAS"), wrong, image));
    }
}
