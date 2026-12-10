package com.campuscore.backend.controller;

import com.campuscore.backend.dto.DegreeOptionDto;
import com.campuscore.backend.dto.NoticeRequestDto;
import com.campuscore.backend.dto.NoticeResponseDto;
import com.campuscore.backend.enums.NoticeCategory;
import com.campuscore.backend.service.NoticeService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/notices")
public class NoticeController {

    private final NoticeService noticeService;

    public NoticeController(NoticeService noticeService) {
        this.noticeService = noticeService;
    }

    @PostMapping
    public ResponseEntity<NoticeResponseDto> publishNotice(
            @Valid @RequestBody NoticeRequestDto request, Principal actor) {
        NoticeResponseDto notice = noticeService.publishNotice(request, actor.getName());
        return ResponseEntity.status(HttpStatus.CREATED).body(notice);
    }

    @GetMapping
    public ResponseEntity<List<NoticeResponseDto>> getNotices(
            @RequestParam(required = false) NoticeCategory category, Principal actor) {
        return ResponseEntity.ok(noticeService.getNotices(category, actor.getName()));
    }
    @DeleteMapping("/{noticeId}")
    public ResponseEntity<Void> deleteNotice(@PathVariable UUID noticeId, Principal actor) {
        noticeService.deleteNotice(noticeId, actor.getName());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/degree-options")
    public ResponseEntity<List<DegreeOptionDto>> getDegreeOptions(Principal actor) {
    return ResponseEntity.ok(noticeService.getDegreeOptions(actor.getName()));
    }
}
