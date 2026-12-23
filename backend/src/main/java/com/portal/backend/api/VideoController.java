package com.portal.backend.api;

import com.portal.backend.auth.AppUser;
import com.portal.backend.auth.AuthInterceptor;
import com.portal.backend.domain.Repos.*;
import com.portal.backend.domain.TestRunItem;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;

/** Not @Transactional, unlike the other controllers: a slow download must not hold one of the few database connections. */
@RestController
@RequestMapping("/api")
public class VideoController {

    private static final int STEP = 1024 * 1024;

    private final Access access;
    private final AttachmentRepo attachments;
    private final TestRunItemRepo items;

    public VideoController(Access access, AttachmentRepo attachments, TestRunItemRepo items) {
        this.access = access;
        this.attachments = attachments;
        this.items = items;
    }

    /** An attached file's bytes, read and sent piece by piece so a video never sits in memory whole. */
    @GetMapping("/attachments/{id}/file")
    public void file(@RequestAttribute(AuthInterceptor.CURRENT_USER) AppUser me, @PathVariable Long id,
                     HttpServletResponse res) throws IOException {
        Object[] a = attachments.describe(id).stream().findFirst().orElseThrow(() -> Access.notFound("Attachment"));
        TestRunItem i = items.findById(((Number) a[0]).longValue()).orElseThrow(() -> Access.notFound("Attachment"));
        access.run(me, i.getRunId());
        int size = ((Number) a[2]).intValue();
        res.setContentType((String) a[1]);
        res.setContentLength(size);
        for (int from = 1; from <= size; from += STEP) res.getOutputStream().write(attachments.chunk(id, from, STEP));
    }
}
