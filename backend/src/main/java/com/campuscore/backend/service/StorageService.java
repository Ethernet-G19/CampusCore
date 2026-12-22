package com.campuscore.backend.service;

import java.io.IOException;
import java.io.InputStream;

/** Internal storage API. Callers must authorize access and never expose storage keys to clients. */
public interface StorageService {
    /** Stores a PDF, JPEG or PNG stream and returns an opaque internal key. The caller owns the stream. */
    String store(InputStream content, String declaredContentType) throws IOException;

    /** Opens a stored file. The caller must close the returned stream. */
    InputStream read(String key) throws IOException;

    /** Deletes a stored file, or throws if it does not exist. */
    void delete(String key) throws IOException;
}
