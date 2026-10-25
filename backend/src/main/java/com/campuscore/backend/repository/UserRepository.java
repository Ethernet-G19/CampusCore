package com.campuscore.backend.repository;

import com.campuscore.backend.entity.User;
import com.campuscore.backend.enums.Role;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface UserRepository extends JpaRepository<User, UUID> {

    Optional<User> findByEmailIgnoreCase(String email);

    @EntityGraph(attributePaths = {"faculty", "batch", "batch.degree", "batch.degree.faculty"})
    Optional<User> findWithOrganizationByEmailIgnoreCase(String email);

    default Optional<User> findByEmail(String email) {
        return findByEmailIgnoreCase(email);
    }

    boolean existsByEmailIgnoreCase(String email);

    boolean existsByEmailIgnoreCaseAndRoleAndBatch_Id(String email, Role role, UUID batchId);

    default boolean existsByEmail(String email) {
        return existsByEmailIgnoreCase(email);
    }
}
