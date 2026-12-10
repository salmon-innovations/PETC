package com.petc.irds.outbox;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.petc.irds.IrdsEvidenceLoader;
import com.petc.irds.IrdsRecordMapper;
import com.petc.irds.IrdsWriter;
import com.petc.submissions.IrdsSubmissionPreparation;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.sql.SQLException;

/** Sends accepted LTMS records to IRDS once. Ambiguous writes require operator reconciliation. */
@Component
@ConditionalOnProperty(name = "IRDS_ENABLED", havingValue = "true")
public final class IrdsDispatchWorker {
    private static final Logger log = LoggerFactory.getLogger(IrdsDispatchWorker.class);
    private final IrdsOutboxRepository outbox;
    private final IrdsWriter writer;
    private final IrdsEvidenceLoader evidence;
    private final ObjectMapper json;
    private final IrdsRecordMapper mapper = new IrdsRecordMapper();

    public IrdsDispatchWorker(IrdsOutboxRepository outbox, IrdsWriter writer,
                              IrdsEvidenceLoader evidence, ObjectMapper json) {
        this.outbox = outbox;
        this.writer = writer;
        this.evidence = evidence;
        this.json = json;
    }

    @Scheduled(fixedDelay = 3000)
    public void dispatch() {
        int expired = outbox.moveExpiredToReconciling();
        if (expired > 0) log.warn("{} IRDS upload(s) require reconciliation after an expired lease", expired);
        for (var claim : outbox.claimPending(5, 120)) {
            try {
                var payload = json.readTree(claim.canonicalPayload());
                byte[] image = evidence.load(claim.tenantId(), claim.laneId(), claim.testId(),
                        payload.path("irdsEvidence"));
                var metadata = new IrdsRecordMapper.TrustedMetadata(906L, claim.cecNumber(),
                        claim.petcName(), IrdsSubmissionPreparation.fiveDigitCode(claim.petcCode()),
                        Integer.toString(claim.laneCount()), Integer.toString(claim.laneNumber()),
                        claim.acceptedAt(), claim.uploadStartedAt(), claim.cecNumber() + ".jpg");
                var record = mapper.map(payload, metadata, image);
                writer.insert(record);
                if (!outbox.complete(claim)) log.warn("IRDS completed but claim state changed; manual reconciliation required");
            } catch (IllegalArgumentException | IOException badData) {
                outbox.requireAction(claim);
                log.warn("IRDS upload requires corrected source data for submission {}", claim.submissionId());
            } catch (SQLException | RuntimeException uncertain) {
                outbox.requireReconciliation(claim);
                log.warn("IRDS upload outcome is uncertain for submission {}", claim.submissionId());
            }
        }
    }
}
