package com.campuscore.backend.service;

import com.campuscore.backend.dto.BatchRequestDto;
import com.campuscore.backend.dto.BatchResponseDto;
import com.campuscore.backend.entity.Batch;
import com.campuscore.backend.entity.Degree;
import com.campuscore.backend.entity.Faculty;
import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.Role;
import com.campuscore.backend.repository.BatchRepository;
import com.campuscore.backend.repository.DegreeRepository;
import com.campuscore.backend.repository.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import static org.mockito.Mockito.lenient;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class BatchNumberTest {

    private static final String ACTOR_EMAIL = "admin@campus.edu";
    private static final Validator VALIDATOR =
            Validation.buildDefaultValidatorFactory().getValidator();

    @Mock private BatchRepository batchRepository;
    @Mock private DegreeRepository degreeRepository;
    @Mock private UserRepository userRepository;
    @InjectMocks private BatchService batchService;

    private Degree degree;

    @BeforeEach
    void setUp() {
        Faculty faculty = new Faculty(UUID.randomUUID(), "Computing");
        degree = new Degree(UUID.randomUUID(), "AI", faculty);
        User admin = new User();
        admin.setEmail(ACTOR_EMAIL);
        admin.setRole(Role.SYSTEM_ADMIN);
        admin.setActivated(true);
                lenient().when(userRepository.findWithOrganizationByEmailIgnoreCase(ACTOR_EMAIL))
                .thenReturn(Optional.of(admin));
        lenient().when(degreeRepository.findById(degree.getId())).thenReturn(Optional.of(degree));
    }

    private BatchRequestDto request(String batchNumber) {
        BatchRequestDto dto = new BatchRequestDto("B24", "2024", degree.getId());
        dto.setBatchNumber(batchNumber);
        return dto;
    }

    @Test
    void createUppercasesAndTrimsBatchNumber() {
        when(batchRepository.save(any(Batch.class))).thenAnswer(call -> call.getArgument(0));
        BatchResponseDto response = batchService.createBatch(request(" b24 "), ACTOR_EMAIL);
        assertEquals("B24", response.getBatchNumber());
    }

    @Test
    void createWithBlankBatchNumberStoresNull() {
        when(batchRepository.save(any(Batch.class))).thenAnswer(call -> call.getArgument(0));
        assertNull(batchService.createBatch(request("   "), ACTOR_EMAIL).getBatchNumber());
    }

    @Test
    void createWithMissingBatchNumberStoresNull() {
        when(batchRepository.save(any(Batch.class))).thenAnswer(call -> call.getArgument(0));
        assertNull(batchService.createBatch(request(null), ACTOR_EMAIL).getBatchNumber());
    }

    @Test
    void updateSetsThenClearsBatchNumber() {
        UUID id = UUID.randomUUID();
        Batch existing = new Batch(id, "B24", "2024", degree);
        when(batchRepository.findById(id)).thenReturn(Optional.of(existing));
        when(batchRepository.existsByNameIgnoreCaseAndDegreeIdAndIdNot("B24", degree.getId(), id))
                .thenReturn(false);
        when(batchRepository.save(any(Batch.class))).thenAnswer(call -> call.getArgument(0));

        assertEquals("B24", batchService.updateBatch(id, request("b24"), ACTOR_EMAIL).getBatchNumber());
        assertNull(batchService.updateBatch(id, request(null), ACTOR_EMAIL).getBatchNumber());
    }

    private Batch existingBatchWithNumber(UUID id, String number) {
        Batch existing = new Batch(id, "B24", "2024", degree);
        existing.setBatchNumber(number);
        when(batchRepository.findById(id)).thenReturn(Optional.of(existing));
        when(batchRepository.existsByNameIgnoreCaseAndDegreeIdAndIdNot("B24", degree.getId(), id))
                .thenReturn(false);
        when(batchRepository.save(any(Batch.class))).thenAnswer(call -> call.getArgument(0));
        return existing;
    }

    @Test
    void legacyUpdateOmittingBatchNumberPreservesStoredValue() {
        UUID id = UUID.randomUUID();
        existingBatchWithNumber(id, "B25");
        BatchRequestDto legacy = new BatchRequestDto("B24", "2024", degree.getId());
        assertFalse(legacy.isBatchNumberProvided());
        assertEquals("B25", batchService.updateBatch(id, legacy, ACTOR_EMAIL).getBatchNumber());
    }

    @Test
    void updateWithNewValueReplacesStoredBatchNumber() {
        UUID id = UUID.randomUUID();
        existingBatchWithNumber(id, "B25");
        assertEquals("B26", batchService.updateBatch(id, request("b26"), ACTOR_EMAIL).getBatchNumber());
    }

    @Test
    void updateWithExplicitNullOrBlankClearsStoredBatchNumber() {
        UUID first = UUID.randomUUID();
        existingBatchWithNumber(first, "B25");
        assertNull(batchService.updateBatch(first, request(null), ACTOR_EMAIL).getBatchNumber());

        UUID second = UUID.randomUUID();
        existingBatchWithNumber(second, "B25");
        assertNull(batchService.updateBatch(second, request("   "), ACTOR_EMAIL).getBatchNumber());
    }

    @Test
    void jsonBindingDistinguishesOmittedNullAndValue() throws Exception {
        ObjectMapper mapper = new ObjectMapper();
        String base = "\"name\":\"B24\",\"year\":\"2024\",\"degreeId\":\"" + degree.getId() + "\"";

        BatchRequestDto omitted = mapper.readValue("{" + base + "}", BatchRequestDto.class);
        assertFalse(omitted.isBatchNumberProvided());
        assertNull(omitted.getBatchNumber());

        BatchRequestDto explicitNull =
                mapper.readValue("{" + base + ",\"batchNumber\":null}", BatchRequestDto.class);
        assertTrue(explicitNull.isBatchNumberProvided());
        assertNull(explicitNull.getBatchNumber());

        BatchRequestDto value =
                mapper.readValue("{" + base + ",\"batchNumber\":\" b24 \"}", BatchRequestDto.class);
        assertTrue(value.isBatchNumberProvided());
        assertEquals("b24", value.getBatchNumber());
    }
    @Test
    void requestDtoRejectsMalformedBatchNumbers() {
        for (String bad : new String[] {"24", "Batch 24", "B", "B1234567", "B2 4"}) {
            assertFalse(VALIDATOR.validate(request(bad)).isEmpty(), "should reject: '" + bad + "'");
        }
    }

    @Test
    void requestDtoAcceptsValidOrMissingBatchNumber() {
        for (String ok : new String[] {"B24", "b24", "B1", " B24 ", "", "   ", null}) {
            assertTrue(VALIDATOR.validate(request(ok)).isEmpty(), "should accept: " + ok);
        }
    }

    @Test
    void entityRejectsMalformedBatchNumber() {
        Batch batch = new Batch(UUID.randomUUID(), "B24", "2024", "Batch 24", degree);
        assertFalse(VALIDATOR.validate(batch).isEmpty());
        batch.setBatchNumber("B24");
        assertTrue(VALIDATOR.validate(batch).isEmpty());
    }
}