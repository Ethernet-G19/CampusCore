package com.campuscore.backend.repository;

import com.campuscore.backend.entity.CalendarEvent;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface CalendarEventRepository extends JpaRepository<CalendarEvent, UUID> {

    @Query("""
            SELECT DISTINCT e FROM CalendarEvent e
            LEFT JOIN FETCH e.faculty
            LEFT JOIN FETCH e.degree
            LEFT JOIN FETCH e.batch
            LEFT JOIN FETCH e.createdBy
            WHERE e.startTime < :to AND e.endTime > :from
            ORDER BY e.startTime ASC
            """)
    List<CalendarEvent> findOverlappingEventsForAdmin(
            @Param("from") Instant from,
            @Param("to") Instant to
    );

    @Query("""
            SELECT DISTINCT e FROM CalendarEvent e
            LEFT JOIN FETCH e.faculty
            LEFT JOIN FETCH e.degree
            LEFT JOIN FETCH e.batch
            LEFT JOIN FETCH e.createdBy
            WHERE e.startTime < :to AND e.endTime > :from
              AND (
                    e.scope = com.campuscore.backend.enums.EventScope.GENERAL
                 OR (:facultyId IS NOT NULL AND e.scope = com.campuscore.backend.enums.EventScope.FACULTY AND e.faculty.id = :facultyId)
                 OR (:degreeId IS NOT NULL AND e.scope = com.campuscore.backend.enums.EventScope.DEGREE AND e.degree.id = :degreeId)
                 OR (:batchId IS NOT NULL AND e.scope = com.campuscore.backend.enums.EventScope.BATCH AND e.batch.id = :batchId)
              )
            ORDER BY e.startTime ASC
            """)
    List<CalendarEvent> findScopedEventsInRange(
            @Param("from") Instant from,
            @Param("to") Instant to,
            @Param("facultyId") UUID facultyId,
            @Param("degreeId") UUID degreeId,
            @Param("batchId") UUID batchId
    );

    @Query("""
            SELECT DISTINCT e FROM CalendarEvent e
            LEFT JOIN FETCH e.faculty
            LEFT JOIN FETCH e.degree
            LEFT JOIN FETCH e.batch
            WHERE e.startTime < :to AND e.endTime > :from
              AND (
                    e.scope = com.campuscore.backend.enums.EventScope.GENERAL
                 OR (:facultyId IS NOT NULL AND e.scope = com.campuscore.backend.enums.EventScope.FACULTY AND e.faculty.id = :facultyId)
                 OR (:degreeId IS NOT NULL AND e.scope = com.campuscore.backend.enums.EventScope.DEGREE AND e.degree.id = :degreeId)
                 OR (e.scope = com.campuscore.backend.enums.EventScope.BATCH AND e.batch.id = :batchId)
              )
            ORDER BY e.startTime ASC
            """)
    List<CalendarEvent> findEventsAffectingBatchInRange(
            @Param("from") Instant from,
            @Param("to") Instant to,
            @Param("facultyId") UUID facultyId,
            @Param("degreeId") UUID degreeId,
            @Param("batchId") UUID batchId
    );
}