package com.campuscore.backend.repository;

import com.campuscore.backend.entity.Notice;
import com.campuscore.backend.enums.NoticeCategory;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface NoticeRepository extends JpaRepository<Notice, UUID> {

    @EntityGraph(attributePaths = {"author", "faculty"})
    List<Notice> findAllByOrderByCreatedAtDesc();

    @EntityGraph(attributePaths = {"author", "faculty"})
    List<Notice> findByCategoryOrderByCreatedAtDesc(NoticeCategory category);

    @EntityGraph(attributePaths = {"author", "faculty"})
    List<Notice> findByFacultyIsNullOrFaculty_IdOrderByCreatedAtDesc(UUID facultyId);

    @EntityGraph(attributePaths = {"author", "faculty"})
    List<Notice> findByCategoryAndFacultyIsNullOrCategoryAndFaculty_IdOrderByCreatedAtDesc(
            NoticeCategory generalCategory, NoticeCategory facultyCategory, UUID facultyId);
}
