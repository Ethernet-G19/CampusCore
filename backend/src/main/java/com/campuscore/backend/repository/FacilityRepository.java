package com.campuscore.backend.repository;

import com.campuscore.backend.entity.Facility;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface FacilityRepository extends JpaRepository<Facility, UUID> {

    @EntityGraph(attributePaths = "faculty")
    List<Facility> findAllByOrderByNameAscIdAsc();

    @EntityGraph(attributePaths = "faculty")
    List<Facility> findByFaculty_IdOrderByNameAscIdAsc(UUID facultyId);

    @EntityGraph(attributePaths = "faculty")
    List<Facility> findByFaculty_IdAndActiveTrueOrderByNameAscIdAsc(UUID facultyId);

    @EntityGraph(attributePaths = "faculty")
    Optional<Facility> findByIdAndFaculty_Id(UUID id, UUID facultyId);

    /** Must be called inside the approval transaction, before the overlap recheck and write. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select f from Facility f where f.id = :id and f.faculty.id = :facultyId")
    Optional<Facility> findForUpdate(@Param("id") UUID id, @Param("facultyId") UUID facultyId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select f from Facility f where f.id = :id")
    Optional<Facility> findForUpdate(@Param("id") UUID id);
}
