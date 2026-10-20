package com.campuscore.backend.repository;

import com.campuscore.backend.entity.Degree;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface DegreeRepository extends JpaRepository<Degree, UUID> {

    List<Degree> findByFacultyId(UUID facultyId);

    boolean existsByNameIgnoreCaseAndFacultyId(String name, UUID facultyId);

    boolean existsByNameIgnoreCaseAndFacultyIdAndIdNot(String name, UUID facultyId, UUID id);

    boolean existsByFacultyId(UUID facultyId);
}
