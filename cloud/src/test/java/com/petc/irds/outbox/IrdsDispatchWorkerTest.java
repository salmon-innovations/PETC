package com.petc.irds.outbox;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.petc.irds.IrdsEvidenceLoader;
import com.petc.irds.IrdsWriter;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.sql.SQLException;
import java.time.Instant;
import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class IrdsDispatchWorkerTest {
    @Mock IrdsOutboxRepository outbox;
    @Mock IrdsWriter writer;
    @Mock IrdsEvidenceLoader evidence;

    private final IrdsOutboxRepository.Claim claim = new IrdsOutboxRepository.Claim(
            "submission", 1, "tenant", "center", "lane", "test", "20260338800001",
            "Center", "3388", 1, 1, Instant.EPOCH, Instant.EPOCH, "{}", "token");

    @Test
    void invalidEvidenceRequiresActionWithoutCallingMySql() throws Exception {
        when(outbox.claimPending(5, 120)).thenReturn(List.of(claim));
        doThrow(new IllegalArgumentException("missing evidence"))
                .when(evidence).load(eq("tenant"), eq("lane"), eq("test"), any());
        new IrdsDispatchWorker(outbox, writer, evidence, new ObjectMapper()).dispatch();
        verify(outbox).requireAction(claim);
        verifyNoInteractions(writer);
    }

    @Test
    void uncertainMySqlWriteRequiresReconciliation() throws Exception {
        var valid = """
                {"testDatetime":"2026-12-11T11:00:00+08:00","hddserial":"DISK-1",
                 "vehicle":{"plateNo":"ABC123","mvNo":"1234","make":"MAKE","yearModel":2020,
                    "color":"RED","fuelType":"DIESEL","chassisNo":"CHASSIS","engineNo":"ENGINE","classification":"PRIVATE"},
                 "owner":{"ownerType":"INDIVIDUAL","firstName":"ANA","lastName":"SANTOS","address":"MANILA"},
                 "technician":{"technicianName":"TECH","tesdaCertNo":"TESDA"},
                 "verdict":{"label":"PASSED"},"readings":{"opacity_pct":12.3}}
                """;
        var accepted = new IrdsOutboxRepository.Claim("submission", 1, "tenant", "center", "lane",
                "test", "20260338800001", "Center", "3388", 1, 1,
                Instant.parse("2026-12-11T04:00:00Z"), Instant.parse("2026-12-11T04:01:00Z"), valid, "token");
        when(outbox.claimPending(5, 120)).thenReturn(List.of(accepted));
        when(evidence.load(eq("tenant"), eq("lane"), eq("test"), any()))
                .thenReturn(new byte[]{(byte)255, (byte)216, (byte)255, (byte)217});
        when(writer.insert(any())).thenThrow(new SQLException("timeout"));
        new IrdsDispatchWorker(outbox, writer, evidence, new ObjectMapper()).dispatch();
        verify(outbox).requireReconciliation(accepted);
        verify(outbox, never()).complete(accepted);
    }
}
