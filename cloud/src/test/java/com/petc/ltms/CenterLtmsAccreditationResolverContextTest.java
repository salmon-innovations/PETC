package com.petc.ltms;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.petc.ltms.config.CenterLtmsAccreditationRepository;
import com.petc.ltms.config.CenterLtmsTechnicianRepository;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

class CenterLtmsAccreditationResolverContextTest {
    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withBean(CenterLtmsAccreditationRepository.class,
                    () -> mock(CenterLtmsAccreditationRepository.class))
            .withBean(CenterLtmsTechnicianRepository.class,
                    () -> mock(CenterLtmsTechnicianRepository.class))
            .withBean(ObjectMapper.class, ObjectMapper::new)
            .withBean(CenterLtmsAccreditationResolver.class);

    @Test
    void springSelectsTheProductionConstructor() {
        runner.run(context -> {
            assertThat(context).hasNotFailed();
            assertThat(context).hasSingleBean(CenterLtmsAccreditationResolver.class);
        });
    }
}
