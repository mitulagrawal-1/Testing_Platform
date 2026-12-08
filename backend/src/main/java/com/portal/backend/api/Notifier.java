package com.portal.backend.api;

import com.portal.backend.domain.Notification;
import com.portal.backend.domain.Repos.NotificationRepo;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.Objects;

/** Writes in-app notifications. Never notifies the person who caused the event. */
@Component
public class Notifier {

    private final NotificationRepo repo;

    public Notifier(NotificationRepo repo) {
        this.repo = repo;
    }

    public void send(Collection<Long> userIds, Long actorId, String kind, String title, String body, String link) {
        for (Long u : new LinkedHashSet<>(userIds)) {
            if (u == null || Objects.equals(u, actorId)) continue;
            repo.save(new Notification(u, kind, title, body, link));
        }
    }

    public void send(Long userId, Long actorId, String kind, String title, String body, String link) {
        if (userId == null) return;
        send(java.util.List.of(userId), actorId, kind, title, body, link);
    }
}
