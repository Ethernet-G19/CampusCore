package com.campuscore.backend.repository;

import com.campuscore.backend.entity.Batch;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.EntityGraph;

@Repository
public interface BatchRepository extends JpaRepository<Batch, UUID> {

    @EntityGraph(attributePaths = "degree")
List<Batch> findByDegree_Faculty_IdAndBatchNumber(UUID facultyId, String batchNumber);

    List<Batch> findByDegreeId(UUID degreeId);

    List<Batch> findByDegreeIdAndBatchNumber(UUID degreeId, String batchNumber);

    List<Batch> findByDegree_Faculty_Id(UUID facultyId);

    boolean existsByNameIgnoreCaseAndDegreeId(String name, UUID degreeId);

    boolean existsByNameIgnoreCaseAndDegreeIdAndIdNot(String name, UUID degreeId, UUID id);

    boolean existsByDegreeId(UUID degreeId);
}
