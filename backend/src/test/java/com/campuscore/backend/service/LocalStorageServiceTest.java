package com.campuscore.backend.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.ByteArrayInputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import com.campuscore.backend.exception.FileSizeLimitExceededException;

import static org.junit.jupiter.api.Assertions.*;

class LocalStorageServiceTest {
    @TempDir Path directory;
    private static final byte[] PDF = "%PDF-1.7\ncontent".getBytes(java.nio.charset.StandardCharsets.US_ASCII);
    private static final byte[] JPEG = {(byte) 0xff, (byte) 0xd8, (byte) 0xff, 0x01, 0x02};
    private static final byte[] PNG = {(byte) 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01};

    private LocalStorageService storage(long limit) {
        return new LocalStorageService(directory.toString(), limit);
    }

    @Test
    void storesReadsAndDeletesSupportedTypesWithDistinctOpaqueKeys() throws Exception {
        StorageService storage = storage(100);
        for (var item : new Object[][] {{PDF, "application/pdf"}, {JPEG, "image/jpeg"}, {PNG, "image/png"}}) {
            byte[] bytes = (byte[]) item[0];
            String first = storage.store(new ByteArrayInputStream(bytes), (String) item[1]);
            String second = storage.store(new ByteArrayInputStream(bytes), (String) item[1]);
            assertNotEquals(first, second);
            assertEquals(4, UUID.fromString(first).version());
            try (InputStream read = storage.read(first)) { assertArrayEquals(bytes, read.readAllBytes()); }
            storage.delete(first);
            assertThrows(FileNotFoundException.class, () -> storage.read(first));
            storage.delete(second);
        }
    }

    @Test
    void rejectsOversizedFilesWithoutLeavingPartialFiles() throws Exception {
        StorageService storage = storage(PDF.length - 1);
        var error = assertThrows(FileSizeLimitExceededException.class, () -> storage.store(new ByteArrayInputStream(PDF), "application/pdf"));
        assertEquals("Receipt exceeds the 10 MiB file size limit.", error.getMessage());
        try (var files = Files.list(directory)) { assertEquals(0, files.count()); }
    }

    @Test
    void rejectsDisguisedUnsupportedAndTruncatedFiles() throws Exception {
        StorageService storage = storage(100);
        assertThrows(IllegalArgumentException.class, () -> storage.store(new ByteArrayInputStream(PNG), "application/pdf"));
        assertThrows(IllegalArgumentException.class, () -> storage.store(new ByteArrayInputStream(PDF), "image/png"));
        assertThrows(IllegalArgumentException.class, () -> storage.store(new ByteArrayInputStream(PDF), "text/plain"));
        assertThrows(IllegalArgumentException.class, () -> storage.store(new ByteArrayInputStream(new byte[] {0x25, 0x50}), "application/pdf"));
        try (var files = Files.list(directory)) { assertEquals(0, files.count()); }
    }

    @Test
    void rejectsTraversalAndMissingFiles() throws Exception {
        StorageService storage = storage(100);
        for (String invalid : new String[] {"../secret", "..\\secret", "/etc/passwd", UUID.randomUUID() + "/x", ""}) {
            assertThrows(IllegalArgumentException.class, () -> storage.read(invalid));
            assertThrows(IllegalArgumentException.class, () -> storage.delete(invalid));
        }
        String missing = UUID.randomUUID().toString();
        assertThrows(FileNotFoundException.class, () -> storage.read(missing));
        assertThrows(FileNotFoundException.class, () -> storage.delete(missing));
    }

    @Test
    void failedStreamAndUnavailableDirectoryAreHandledWithoutPartialUpload() throws Exception {
        StorageService storage = storage(100);
        InputStream broken = new InputStream() {
            int offset;
            @Override public int read() throws IOException {
                if (offset == 10) throw new IOException("simulated failure");
                return PDF[offset++];
            }
        };
        assertThrows(IOException.class, () -> storage.store(broken, "application/pdf"));
        try (var files = Files.list(directory)) { assertEquals(0, files.count()); }
        Path regularFile = Files.writeString(directory.resolve("not-a-directory"), "x");
        StorageService unavailable = new LocalStorageService(regularFile.toString(), 100);
        assertThrows(IOException.class, () -> unavailable.store(new ByteArrayInputStream(PDF), "application/pdf"));
    }
}
