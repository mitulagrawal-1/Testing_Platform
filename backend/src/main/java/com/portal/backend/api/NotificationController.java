package com.portal.backend.api;

import com.portal.backend.auth.AppUser;
import com.portal.backend.auth.AuthInterceptor;
import com.portal.backend.domain.Notification;
import com.portal.backend.domain.Repos.NotificationRepo;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.*;

@RestController
@RequestMapping("/api/me/notifications")
@Transactional
public class NotificationController {

    private final NotificationRepo repo;

    public NotificationController(NotificationRepo repo) {
        this.repo = repo;
    }

    public record View(Long id, String kind, String title, String body, String link, boolean read, Instant createdAt) {
        static View of(Notification n) {
            return new View(n.getId(), n.getKind(), n.getTitle(), n.getBody(), n.getLink(), n.isRead(), n.getCreatedAt());
        }
    }

    public record ReadBody(List<Long> ids) {}

    @GetMapping
    @Transactional(readOnly = true)
    public Map<String, Object> list(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("unread", repo.countByUserIdAndReadFalse(me.getId()));
        out.put("items", repo.findTop40ByUserIdOrderByCreatedAtDesc(me.getId()).stream().map(View::of).toList());
        return out;
    }

    /** Marks the given notifications read, or all of them when no ids are given. */
    @PostMapping("/read")
    public Map<String, Object> read(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @RequestBody(required = false) ReadBody body) {
        Set<Long> ids = body == null || body.ids() == null ? null : new HashSet<>(body.ids());
        for (Notification n : repo.findByUserIdAndReadFalse(me.getId())) {
            if (ids == null || ids.contains(n.getId())) n.setRead(true);
        }
        repo.flush();
        return list(me);
    }
}
