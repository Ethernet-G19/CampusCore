package com.campuscore.backend.repository;

import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.Role;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface UserRepository extends JpaRepository<User, UUID> {

    Optional<User> findByEmailIgnoreCase(String email);

    @EntityGraph(attributePaths = {"faculty", "batch", "batch.degree", "batch.degree.faculty"})
    Optional<User> findWithOrganizationByEmailIgnoreCase(String email);

    @EntityGraph(attributePaths = {"faculty", "degree", "batch", "batch.degree", "batch.degree.faculty"})
    Optional<User> findWithOrganizationById(UUID id);

    @EntityGraph(attributePaths = {"faculty", "degree", "batch", "batch.degree", "batch.degree.faculty"})
    List<User> findWithOrganizationByRoleInOrderByCreatedAtDesc(Collection<Role> roles);

    @EntityGraph(attributePaths = {"faculty", "degree", "batch", "batch.degree", "batch.degree.faculty"})
    List<User> findWithOrganizationByFaculty_IdAndRoleInOrderByCreatedAtDesc(UUID facultyId, Collection<Role> roles);

    @EntityGraph(attributePaths = {"faculty", "degree", "batch", "batch.degree", "batch.degree.faculty"})
    @Query("SELECT u FROM User u LEFT JOIN u.degree d LEFT JOIN u.batch b LEFT JOIN b.degree bd " +
            "WHERE (d.id = :degreeId OR bd.id = :degreeId) AND u.role IN :roles ORDER BY u.createdAt DESC")
    List<User> findRosterByDegreeIdAndRoles(@Param("degreeId") UUID degreeId, @Param("roles") Collection<Role> roles);

    @EntityGraph(attributePaths = {"faculty", "degree", "batch", "batch.degree", "batch.degree.faculty"})
    List<User> findWithOrganizationByBatch_IdAndRoleInOrderByCreatedAtDesc(UUID batchId, Collection<Role> roles);

    default Optional<User> findByEmail(String email) {
        return findByEmailIgnoreCase(email);
    }

    boolean existsByEmailIgnoreCase(String email);

    boolean existsByEmailIgnoreCaseAndRoleAndBatch_Id(String email, Role role, UUID batchId);

    default boolean existsByEmail(String email) {
        return existsByEmailIgnoreCase(email);
    }
}
