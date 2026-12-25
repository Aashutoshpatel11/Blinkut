package com.blinkut.notification.web;

import com.blinkut.notification.service.NotificationService;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
public class NotificationAdminController {

    private final NotificationService notificationService;

    public NotificationAdminController(NotificationService notificationService) {
        this.notificationService = notificationService;
    }

    @GetMapping("/api/notifications")
    public List<NotificationService.NotificationView> recent(@RequestParam(defaultValue = "20") int limit) {
        return notificationService.listRecentNotifications(limit);
    }

    @GetMapping("/api/admin/dlq")
    public List<NotificationService.DlqRecord> listDlq() {
        return notificationService.listUnreplayedDlq();
    }

    @PostMapping("/api/admin/dlq/replay")
    public Map<String, Object> replayDlq() {
        int count = notificationService.replayAllDlq();
        return Map.of("status", "REPLAYED", "replayed_count", count);
    }
}