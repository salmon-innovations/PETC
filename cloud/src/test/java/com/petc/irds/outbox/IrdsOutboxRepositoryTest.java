package com.petc.irds.outbox;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

import java.time.Instant;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class IrdsOutboxRepositoryTest {
    @Mock JdbcTemplate jdbc;

    @Test
    void enqueueIsIdempotentButRejectsMissingAcceptance() {
        var repo = new IrdsOutboxRepository(jdbc);
        when(jdbc.update(anyString(), eq("id"), eq(2))).thenReturn(0);
        when(jdbc.queryForObject(anyString(), eq(Boolean.class), eq("id"), eq(2)))
                .thenReturn(true, false);
        repo.enqueue("id", 2);
        assertThatThrownBy(() -> repo.enqueue("id", 2)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void claimsOnlyPendingRowsAndExpiredLeasesRequireReconciliation() {
        var repo = new IrdsOutboxRepository(jdbc);
        repo.claimPending(5, 60);
        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
        verify(jdbc).query(sql.capture(), any(RowMapper.class), eq(5), anyString(), eq(60));
        assertThat(sql.getValue()).contains("state = 'PENDING'", "FOR UPDATE SKIP LOCKED", "claim_token");
        repo.moveExpiredToReconciling();
        verify(jdbc).update(sql.capture());
        assertThat(sql.getValue()).contains("state = 'RECONCILING'", "claim_lease_until <= now()");
    }

    @Test
    void staleLeaseCannotCompleteAnAttempt() {
        var repo = new IrdsOutboxRepository(jdbc);
        var claim = new IrdsOutboxRepository.Claim("id", 1, "tenant", "center", "lane",
                "test", "20260338800001", "Center", "03388", 1, 1,
                Instant.EPOCH, Instant.EPOCH, "{}", "token");
        when(jdbc.update(anyString(), eq("COMPLETED"), eq("id"), eq(1), eq("token"))).thenReturn(0);
        assertThat(repo.complete(claim)).isFalse();
        ArgumentCaptor<String> sql = ArgumentCaptor.forClass(String.class);
        verify(jdbc).update(sql.capture(), eq("COMPLETED"), eq("id"), eq(1), eq("token"));
        assertThat(sql.getValue()).contains("claim_token = ?::uuid", "claim_lease_until > now()");
    }
}
