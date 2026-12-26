package com.blinkut.common.security;

import io.jsonwebtoken.JwtException;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class JwtUtilTest {

    private static final String SECRET = "blinkut-super-secret-jwt-key-32-chars-minimum!!";

    @Test
    void generateAndExtractUserId() {
        JwtUtil jwtUtil = new JwtUtil(SECRET);

        String token = jwtUtil.generateToken("eval-user-42", 3600);

        assertNotNull(token);
        assertEquals("eval-user-42", jwtUtil.extractUserId(token));
    }

    @Test
    void rejectExpiredOrWrongSecretToken() {
        JwtUtil jwtUtil = new JwtUtil(SECRET);
        JwtUtil otherJwtUtil = new JwtUtil("another-super-secret-jwt-key-32-chars-minimum!!");

        String validToken = jwtUtil.generateToken("eval-user-1", 3600);
        String expiredToken = jwtUtil.generateToken("eval-user-1", -10);

        assertThrows(JwtException.class, () -> otherJwtUtil.extractUserId(validToken));
        assertThrows(JwtException.class, () -> jwtUtil.extractUserId(expiredToken));
    }
}