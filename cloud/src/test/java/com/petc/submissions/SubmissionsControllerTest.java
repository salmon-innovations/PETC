package com.petc.submissions;

import com.petc.ingest.CenterKeyValidator;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ExtendWith(MockitoExtension.class)
class SubmissionsControllerTest {

    @Mock private SubmissionService service;
    @Mock private CenterKeyValidator validator;

    @Test
    void submitPersistsTheCenterIdDerivedFromTheValidatedKey() {
        var context = new CenterKeyValidator.CenterContext(
                "tenant-a", "center-a", "Center A", "lane-a", 1, true, 80, "ACTIVE", null);
        when(validator.validateContext("key-a")).thenReturn(context);
        when(service.enqueue("tenant-a", "lane-a", "center-a", "test-a", Map.of("value", "x"), false, null))
                .thenReturn("submission-a");
        var controller = new SubmissionsController(service, validator);

        var response = controller.submit("key-a", new SubmissionsController.SubmitRequest(
                "center-a", "test-a", Map.of("value", "x")));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
        verify(validator).requireMatchingCenter(context, "center-a");
        verify(service).enqueue("tenant-a", "lane-a", "center-a", "test-a", Map.of("value", "x"), false, null);
    }

    @Test
    void laneAwareRequestMayOmitCenterId() throws Exception {
        var context = new CenterKeyValidator.CenterContext(
                "tenant-a", "center-a", "Center A", "lane-a", 1, true, 80, "ACTIVE", null);
        when(validator.validateContext("key-a")).thenReturn(context);
        when(service.enqueue("tenant-a", "lane-a", "center-a", "test-a", Map.of("value", "x"), false, null))
                .thenReturn("submission-a");
        var mvc = MockMvcBuilders.standaloneSetup(new SubmissionsController(service, validator)).build();

        mvc.perform(post("/api/submissions").header("X-Center-Key", "key-a").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"testId":"test-a","payload":{"value":"x"}}
                                """))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.submissionId").value("submission-a"));
        verify(validator, never()).requireMatchingCenter(any(), any());
    }

    @Test
    void authorizedReconciliationReplayIsForwardedToTheSubmissionService() {
        var context = new CenterKeyValidator.CenterContext(
                "tenant-a", "center-a", "Center A", "lane-a", 1, true, 80, "ACTIVE", null);
        when(validator.validateContext("key-a")).thenReturn(context);
        when(service.enqueue("tenant-a", "lane-a", "center-a", "test-a", Map.of("value", "x"),
                true, "LTMS IT ticket 123"))
                .thenReturn("submission-a");
        var controller = new SubmissionsController(service, validator);

        var response = controller.submit("key-a", new SubmissionsController.SubmitRequest(
                "center-a", "test-a", Map.of("value", "x"), true, "LTMS IT ticket 123"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
        verify(service).enqueue("tenant-a", "lane-a", "center-a", "test-a", Map.of("value", "x"),
                true, "LTMS IT ticket 123");
    }
}
