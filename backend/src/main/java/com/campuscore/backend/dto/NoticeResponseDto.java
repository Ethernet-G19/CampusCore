package com.campuscore.backend.dto;

import com.campuscore.backend.entity.Notice;
import com.campuscore.backend.enums.NoticeAudience;
import com.campuscore.backend.enums.NoticeCategory;

import java.time.Instant;
import java.util.UUID;

public class NoticeResponseDto {

    private UUID id;
    private String title;
    private String content;
    private NoticeCategory category;
    private NoticeAudience audience;
    private UUID authorId;
    private String authorName;
    private UUID facultyId;
    private String facultyName;
    private Instant createdAt;

    public NoticeResponseDto() {
    }

    public NoticeResponseDto(UUID id, String title, String content, NoticeCategory category,
                             NoticeAudience audience, UUID authorId, String authorName,
                             UUID facultyId, String facultyName, Instant createdAt) {
        this.id = id;
        this.title = title;
        this.content = content;
        this.category = category;
        this.audience = audience;
        this.authorId = authorId;
        this.authorName = authorName;
        this.facultyId = facultyId;
        this.facultyName = facultyName;
        this.createdAt = createdAt;
    }

    public static NoticeResponseDto fromEntity(Notice notice) {
        UUID authorId = notice.getAuthor() != null ? notice.getAuthor().getId() : null;
        String authorName = notice.getAuthor() != null
                ? notice.getAuthor().getFirstName() + " " + notice.getAuthor().getLastName() : null;
        UUID facultyId = notice.getFaculty() != null ? notice.getFaculty().getId() : null;
        String facultyName = notice.getFaculty() != null ? notice.getFaculty().getName() : null;
        return new NoticeResponseDto(notice.getId(), notice.getTitle(), notice.getContent(),
                notice.getCategory(), notice.getAudience(), authorId, authorName,
                facultyId, facultyName, notice.getCreatedAt());
    }

    public UUID getId() { return id; }

    public void setId(UUID id) { this.id = id; }

    public String getTitle() { return title; }

    public void setTitle(String title) { this.title = title; }

    public String getContent() { return content; }

    public void setContent(String content) { this.content = content; }

    public NoticeCategory getCategory() { return category; }

    public void setCategory(NoticeCategory category) { this.category = category; }

    public NoticeAudience getAudience() { return audience; }

    public void setAudience(NoticeAudience audience) { this.audience = audience; }

    public UUID getAuthorId() { return authorId; }

    public void setAuthorId(UUID authorId) { this.authorId = authorId; }

    public String getAuthorName() { return authorName; }

    public void setAuthorName(String authorName) { this.authorName = authorName; }

    public UUID getFacultyId() { return facultyId; }

    public void setFacultyId(UUID facultyId) { this.facultyId = facultyId; }

    public String getFacultyName() { return facultyName; }

    public void setFacultyName(String facultyName) { this.facultyName = facultyName; }

    public Instant getCreatedAt() { return createdAt; }

    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
