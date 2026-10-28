package com.campuscore.backend.exception;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class NoticeValidationExceptionHandlerTest {

    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.standaloneSetup(new ErrorEndpoints())
                .setControllerAdvice(new GlobalExceptionHandler()).build();
    }

    @Test
    void noticeValidationIsReportedAsBadRequest() throws Exception {
        mvc.perform(get("/api/v1/test/notice-validation"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("FACULTY notices require a faculty ID."));
    }

    @Test
    void unrelatedIllegalArgumentRetainsOriginalGenericErrorBehavior() throws Exception {
        mvc.perform(get("/api/v1/test/unrelated-error"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.message").value("An unexpected internal error occurred"));
    }

    @RestController
    static class ErrorEndpoints {
        @GetMapping("/api/v1/test/notice-validation")
        public void noticeValidation() {
            throw new NoticeValidationException("FACULTY notices require a faculty ID.");
        }

        @GetMapping("/api/v1/test/unrelated-error")
        public void unrelatedError() {
            throw new IllegalArgumentException("Internal implementation detail must not be exposed");
        }
    }
}
