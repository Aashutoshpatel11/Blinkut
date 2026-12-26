package com.blinkut.common.security;

import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.*;

class HmacSignatureUtilTest {

    private static final String SECRET = "whsec_aiopen_r2_test";

    @Test
    void signAndVerifyValidSignature() {
        String rawBody = "{\"event_id\":\"evt_1\",\"order_id\":\"123\",\"status\":\"PAID\"}";
        long now = Instant.now().getEpochSecond();

        String header = HmacSignatureUtil.sign(SECRET, rawBody, now);

        assertTrue(header.startsWith("t=" + now + ",v1="));
        assertTrue(HmacSignatureUtil.verify(SECRET, rawBody, header, 300));
    }

    @Test
    void rejectTamperedBodyOrWrongSecret() {
        String rawBody = "{\"order_id\":\"123\",\"status\":\"PAID\"}";
        long now = Instant.now().getEpochSecond();
        String header = HmacSignatureUtil.sign(SECRET, rawBody, now);

        assertFalse(HmacSignatureUtil.verify(SECRET, "{\"order_id\":\"123\",\"status\":\"FAILED\"}", header, 300));
        assertFalse(HmacSignatureUtil.verify("wrong_secret", rawBody, header, 300));
    }

    @Test
    void rejectExpiredTimestampAndMalformedHeader() {
        String rawBody = "{\"order_id\":\"123\",\"status\":\"PAID\"}";
        long expiredTs = Instant.now().getEpochSecond() - 600;
        String expiredHeader = HmacSignatureUtil.sign(SECRET, rawBody, expiredTs);

        assertFalse(HmacSignatureUtil.verify(SECRET, rawBody, expiredHeader, 300));
        assertFalse(HmacSignatureUtil.verify(SECRET, rawBody, "invalid-header", 300));
        assertFalse(HmacSignatureUtil.verify(SECRET, rawBody, null, 300));
    }
}