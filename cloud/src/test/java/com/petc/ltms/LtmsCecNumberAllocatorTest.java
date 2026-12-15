package com.petc.ltms;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.mockito.Mockito.mock;

class LtmsCecNumberAllocatorTest {

    @Test
    void springSelectsTheConfiguredConstructor() {
        new ApplicationContextRunner()
                .withBean(JdbcTemplate.class, () -> mock(JdbcTemplate.class))
                .withUserConfiguration(LtmsCecNumberAllocator.class)
                .run(context -> assertThat(context).hasSingleBean(LtmsCecNumberAllocator.class));
    }
    @Test
    void formatsYearFiveDigitPetcCodeSeparatorAndManualOrNumber() {
        var allocation = LtmsCecNumberAllocator.format(2026, "3012", "198567");

        assertThat(allocation.cecNumber()).isEqualTo("2026030120198567");
        assertThat(allocation.orNumber()).isEqualTo("198567");
    }

    @Test
    void rejectsUnknownPetcCodesAndInvalidManualOrNumbers() {
        assertThatIllegalArgumentException()
                .isThrownBy(() -> LtmsCecNumberAllocator.format(2026, "PETC", "1"));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> LtmsCecNumberAllocator.format(2026, "12345", "198-567"));
        assertThatIllegalArgumentException()
                .isThrownBy(() -> LtmsCecNumberAllocator.format(2026, "12345", "12345678901"));
    }
}
