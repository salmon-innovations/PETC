package com.petc.gov;

import org.junit.jupiter.api.Test;
import org.springframework.web.reactive.function.client.WebClient;

import static org.assertj.core.api.Assertions.assertThat;

class StradcomGovRegistryClientTest {
    @Test
    void unavailableLiveLookupsAllowManualEntryWithoutMockData() {
        var client = new StradcomGovRegistryClient(WebClient.builder());
        assertThat(client.findVehicle("ABC1234")).isEmpty();
        assertThat(client.findDriver("D1234")).isEmpty();
    }
}
