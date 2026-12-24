package com.campuscore.backend.integration;

import com.campuscore.backend.exception.GlobalExceptionHandler;
import org.junit.jupiter.api.Test;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.autoconfigure.flyway.FlywayAutoConfiguration;
import org.springframework.boot.autoconfigure.jdbc.DataSourceAutoConfiguration;
import org.springframework.boot.autoconfigure.orm.jpa.HibernateJpaAutoConfiguration;
import org.springframework.boot.autoconfigure.security.servlet.SecurityAutoConfiguration;
import org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration;
import org.springframework.boot.autoconfigure.web.servlet.MultipartProperties;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(classes = MultipartLimitsTest.TestApplication.class,
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class MultipartLimitsTest {
    private static final int MIB = 1024 * 1024;
    private static final String BOUNDARY = "campuscore-multipart-boundary";
    @LocalServerPort int port;
    @Autowired MultipartProperties properties;

    @SpringBootConfiguration
    @EnableAutoConfiguration(exclude = {DataSourceAutoConfiguration.class, HibernateJpaAutoConfiguration.class,
            FlywayAutoConfiguration.class, SecurityAutoConfiguration.class, UserDetailsServiceAutoConfiguration.class})
    @Import({UploadController.class, GlobalExceptionHandler.class})
    static class TestApplication { }

    @RestController
    static class UploadController {
        @PostMapping(path = "/upload-limit-test", consumes = "multipart/form-data")
        ResponseEntity<Void> upload(@RequestPart("receipt") MultipartFile receipt) {
            return ResponseEntity.noContent().build();
        }
    }

    @Test
    void configurationMatchesStorageAndProxyLimits() {
        assertEquals(10L * MIB, properties.getMaxFileSize().toBytes());
        assertEquals(11L * MIB, properties.getMaxRequestSize().toBytes());
    }

    @Test
    void servletAcceptsTenMibReceiptAndJsonPart() throws Exception {
        assertEquals(HttpStatus.NO_CONTENT.value(), upload(10 * MIB, 128).statusCode());
    }

    @Test
    void servletRejectsOversizedFileAndTotalRequestWithSafe413() throws Exception {
        HttpResponse<String> largeFile = upload(10 * MIB + 1, 128);
        assertEquals(413, largeFile.statusCode());
        assertTrue(largeFile.body().contains("Receipt exceeds the 10 MiB file size limit."));
        assertFalse(largeFile.body().contains("campuscore-multipart-boundary"));
        HttpResponse<String> largeRequest = upload(10 * MIB, MIB + 128);
        assertEquals(413, largeRequest.statusCode());
        assertTrue(largeRequest.body().contains("Receipt exceeds the 10 MiB file size limit."));
    }

    private HttpResponse<String> upload(int fileSize, int extraSize) throws Exception {
        ByteArrayOutputStream body = new ByteArrayOutputStream(fileSize + extraSize + 512);
        body.write(("--" + BOUNDARY + "\r\nContent-Disposition: form-data; name=\"receipt\"; filename=\"test.pdf\"\r\n"
                + "Content-Type: application/pdf\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
        body.write(new byte[fileSize]);
        body.write(("\r\n--" + BOUNDARY + "\r\nContent-Disposition: form-data; name=\"entry\"\r\n"
                + "Content-Type: application/json\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
        body.write(new byte[extraSize]);
        body.write(("\r\n--" + BOUNDARY + "--\r\n").getBytes(StandardCharsets.US_ASCII));
        HttpRequest request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/upload-limit-test"))
                .header("Content-Type", "multipart/form-data; boundary=" + BOUNDARY)
                .POST(HttpRequest.BodyPublishers.ofByteArray(body.toByteArray())).build();
        return HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString());
    }
}
