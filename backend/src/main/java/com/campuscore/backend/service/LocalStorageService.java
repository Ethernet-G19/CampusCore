package com.campuscore.backend.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import com.campuscore.backend.exception.FileSizeLimitExceededException;

import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.PushbackInputStream;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.PosixFileAttributeView;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Pattern;

/** Private local storage; access control must be enforced by the calling module. */
@Service
public class LocalStorageService implements StorageService {
    private static final Pattern KEY = Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}");
    private static final byte[] PDF = {0x25, 0x50, 0x44, 0x46, 0x2d};
    private static final byte[] JPEG = {(byte) 0xff, (byte) 0xd8, (byte) 0xff};
    private static final byte[] PNG = {(byte) 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a};
    private final Path directory;
    private final long maxBytes;

    public LocalStorageService(
            @Value("${application.storage.directory:${java.io.tmpdir}/campuscore-storage}") String directory,
            @Value("${application.storage.max-file-size-bytes:10485760}") long maxBytes) {
        if (directory == null || directory.isBlank() || maxBytes < 1) {
            throw new IllegalArgumentException("A storage directory and positive size limit are required.");
        }
        this.directory = Path.of(directory).toAbsolutePath().normalize();
        this.maxBytes = maxBytes;
    }

    @Override
    public String store(InputStream content, String declaredContentType) throws IOException {
        if (content == null || declaredContentType == null) {
            throw new IllegalArgumentException("File content and type are required.");
        }
        String type = declaredContentType.trim().toLowerCase(Locale.ROOT);
        byte[] signature = switch (type) {
            case "application/pdf" -> PDF;
            case "image/jpeg" -> JPEG;
            case "image/png" -> PNG;
            default -> throw new IllegalArgumentException("Unsupported file type.");
        };
        PushbackInputStream input = new PushbackInputStream(content, PNG.length);
        byte[] header = input.readNBytes(PNG.length);
        if (!matches(header, signature)) {
            throw new IllegalArgumentException("File content does not match its declared type.");
        }
        input.unread(header);
        Path root = root();
        Path temporary = null;
        try {
            temporary = Files.getFileAttributeView(root, PosixFileAttributeView.class) == null
                    ? Files.createTempFile(root, ".upload-", ".part")
                    : Files.createTempFile(root, ".upload-", ".part",
                            PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")));
            try (OutputStream output = Files.newOutputStream(temporary, StandardOpenOption.WRITE)) {
                byte[] buffer = new byte[8192];
                long total = 0;
                int count;
                while ((count = input.read(buffer)) != -1) {
                    if (count > maxBytes - total) {
                        throw new FileSizeLimitExceededException("Receipt exceeds the 10 MiB file size limit.");
                    }
                    output.write(buffer, 0, count);
                    total += count;
                }
            }
            String key = UUID.randomUUID().toString();
            Files.move(temporary, root.resolve(key), StandardCopyOption.ATOMIC_MOVE);
            temporary = null;
            return key;
        } catch (IOException ex) {
            throw new IOException("Unable to store file.", ex);
        } finally {
            if (temporary != null) {
                Files.deleteIfExists(temporary);
            }
        }
    }

    @Override
    public InputStream read(String key) throws IOException {
        Path file = resolve(key);
        try {
            return Files.newInputStream(file, StandardOpenOption.READ, LinkOption.NOFOLLOW_LINKS);
        } catch (java.nio.file.NoSuchFileException ex) {
            throw new FileNotFoundException("Stored file not found.");
        } catch (IOException ex) {
            throw new IOException("Unable to read stored file.", ex);
        }
    }

    @Override
    public void delete(String key) throws IOException {
        Path file = resolve(key);
        try {
            if (Files.isSymbolicLink(file)) {
                throw new IOException("Unable to delete stored file.");
            }
            Files.delete(file);
        } catch (java.nio.file.NoSuchFileException ex) {
            throw new FileNotFoundException("Stored file not found.");
        } catch (IOException ex) {
            throw new IOException("Unable to delete stored file.", ex);
        }
    }

    private Path resolve(String key) throws IOException {
        if (key == null || !KEY.matcher(key).matches()) {
            throw new IllegalArgumentException("Invalid storage key.");
        }
        return root().resolve(key);
    }

    private Path root() throws IOException {
        try {
            Files.createDirectories(directory);
            Path realDirectory = directory.toRealPath();
            if (Files.getFileAttributeView(realDirectory, PosixFileAttributeView.class) != null) {
                Files.setPosixFilePermissions(realDirectory, PosixFilePermissions.fromString("rwx------"));
            }
            return realDirectory;
        } catch (IOException ex) {
            throw new IOException("Storage directory is unavailable.", ex);
        }
    }

    private static boolean matches(byte[] header, byte[] signature) {
        if (header.length < signature.length) return false;
        for (int i = 0; i < signature.length; i++) {
            if (header[i] != signature[i]) return false;
        }
        return true;
    }
}
