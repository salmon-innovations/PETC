package com.petc.ltms;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;
import static org.mockito.Mockito.mock;

class LtmsCecNumberAllocatorTest {

    @Test
    void springSelectsTheConfiguredConstructor() {
        new ApplicationContextRunner()
                .withBean(JdbcTemplate.class, () -> mock(JdbcTemplate.class))
                .withPropertyValues("petc.ltms.cec-or-number-width=4")
                .withUserConfiguration(LtmsCecNumberAllocator.class)
                .run(context -> assertThat(context).hasSingleBean(LtmsCecNumberAllocator.class));
    }
    @Test
    void formatsCurrentYearFiveDigitPetcCodeSeparatorAndFourDigitSequence() {
        var allocation = LtmsCecNumberAllocator.format(2026, "3012", 42, 4);

        assertThat(allocation.cecNumber()).isEqualTo("20260301200042");
        assertThat(allocation.orNumber()).isEqualTo("0042");
    }

    @Test
    void rejectsUnknownPetcCodesAndExhaustedSequences() {
        assertThatIllegalArgumentException()
                .isThrownBy(() -> LtmsCecNumberAllocator.format(2026, "PETC", 1, 4));
        assertThatIllegalStateException()
                .isThrownBy(() -> LtmsCecNumberAllocator.format(2026, "12345", 10_000, 4));
    }
}
