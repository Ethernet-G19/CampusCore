package com.campuscore.backend.dto;

import com.campuscore.backend.enums.NoticeAudience;
import com.campuscore.backend.enums.NoticeCategory;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public class NoticeRequestDto {

    @NotBlank(message = "Title is required")
    @Size(max = 255, message = "Title must not exceed 255 characters")
    private String title;

    @NotBlank(message = "Content is required")
    private String content;

    @NotNull(message = "Category is required")
    private NoticeCategory category;

    @NotNull(message = "Audience is required")
    private NoticeAudience audience;

    private UUID facultyId;

    /** Only used for DEGREE_BATCH notices: which degree of the rep's cohort to target. */
    private UUID degreeId;

    /** Optional poll attached to this notice. */
    private PollRequestDto poll;

    public NoticeRequestDto() {
    }

    public NoticeRequestDto(String title, String content, NoticeCategory category,
                            NoticeAudience audience, UUID facultyId) {
        this.title = title;
        this.content = content;
        this.category = category;
        this.audience = audience;
        this.facultyId = facultyId;
    }

    public NoticeRequestDto(String title, String content, NoticeCategory category,
                            NoticeAudience audience, UUID facultyId, UUID degreeId) {
        this(title, content, category, audience, facultyId);
        this.degreeId = degreeId;
    }

    public String getTitle() { return title; }

    public void setTitle(String title) { this.title = title; }

    public String getContent() { return content; }

    public void setContent(String content) { this.content = content; }

    public NoticeCategory getCategory() { return category; }

    public void setCategory(NoticeCategory category) { this.category = category; }

    public NoticeAudience getAudience() { return audience; }

    public void setAudience(NoticeAudience audience) { this.audience = audience; }

    public UUID getFacultyId() { return facultyId; }

    public void setFacultyId(UUID facultyId) { this.facultyId = facultyId; }

    public UUID getDegreeId() { return degreeId; }

    public PollRequestDto getPoll() { return poll; }

    public void setPoll(PollRequestDto poll) { this.poll = poll; }

    public void setDegreeId(UUID degreeId) { this.degreeId = degreeId; }
}