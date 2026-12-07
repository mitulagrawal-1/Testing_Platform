package com.portal.backend.auth;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;

/**
 * Issues and checks signed login tokens: base64url("userId:expiresAtEpochSeconds") + "." + HMAC-SHA256.
 * The role is not in the token; it is read from the database on every request, so a change takes effect at once.
 */
@Service
public class TokenService {

    private static final Logger log = LoggerFactory.getLogger(TokenService.class);
    private static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder B64D = Base64.getUrlDecoder();

    private final byte[] key;
    private final long ttlSeconds;

    public TokenService(@Value("${app.auth.secret:}") String secret,
                        @Value("${app.auth.token-hours:12}") long tokenHours) {
        if (secret == null || secret.isBlank()) {
            log.warn("AUTH_SECRET is not set: using a random key, so all users are logged out on restart.");
            this.key = new byte[32];
            new SecureRandom().nextBytes(this.key);
        } else if (secret.length() < 32) {
            throw new IllegalStateException("AUTH_SECRET must be at least 32 characters long");
        } else {
            this.key = secret.getBytes(StandardCharsets.UTF_8);
        }
        this.ttlSeconds = tokenHours * 3600;
    }

    public String issue(long userId) {
        long exp = Instant.now().getEpochSecond() + ttlSeconds;
        String payload = B64.encodeToString((userId + ":" + exp).getBytes(StandardCharsets.UTF_8));
        return payload + "." + sign(payload);
    }

    /** Returns the user id if the token is genuine and not expired. */
    public Optional<Long> verify(String token) {
        if (token == null) return Optional.empty();
        int dot = token.indexOf('.');
        if (dot <= 0) return Optional.empty();
        String payload = token.substring(0, dot);
        String sig = token.substring(dot + 1);
        if (!MessageDigest.isEqual(sign(payload).getBytes(StandardCharsets.US_ASCII),
                sig.getBytes(StandardCharsets.US_ASCII))) {
            return Optional.empty();
        }
        try {
            String[] parts = new String(B64D.decode(payload), StandardCharsets.UTF_8).split(":");
            long userId = Long.parseLong(parts[0]);
            long exp = Long.parseLong(parts[1]);
            if (Instant.now().getEpochSecond() >= exp) return Optional.empty();
            return Optional.of(userId);
        } catch (RuntimeException e) {
            return Optional.empty();
        }
    }

    private String sign(String payload) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return B64.encodeToString(mac.doFinal(payload.getBytes(StandardCharsets.US_ASCII)));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}
