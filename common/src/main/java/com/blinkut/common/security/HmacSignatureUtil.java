package com.blinkut.common.security;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;

public final class HmacSignatureUtil {

    private static final String HMAC_SHA256 = "HmacSHA256";

    private HmacSignatureUtil() {}

    /**
     * Generates: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<rawBody>")>
     */
    public static String sign(String secret, String rawBody, long unixSeconds) {
        String payload = unixSeconds + "." + rawBody;
        String hex = computeHexHmac(secret, payload);
        return "t=" + unixSeconds + ",v1=" + hex;
    }

    public static boolean verify(String secret, String rawBody, String header, long maxToleranceSeconds) {
        if (header == null || header.isBlank()) return false;
        String timestamp = null;
        String signature = null;

        for (String part : header.split(",")) {
            String[] kv = part.trim().split("=", 2);
            if (kv.length == 2) {
                if ("t".equals(kv[0])) timestamp = kv[1];
                if ("v1".equals(kv[0])) signature = kv[1];
            }
        }
        if (timestamp == null || signature == null) return false;

        try {
            long ts = Long.parseLong(timestamp);
            long now = Instant.now().getEpochSecond();
            if (maxToleranceSeconds > 0 && Math.abs(now - ts) > maxToleranceSeconds) {
                return false;
            }
            String expected = computeHexHmac(secret, timestamp + "." + rawBody);
            return MessageDigest.isEqual(
                    expected.getBytes(StandardCharsets.UTF_8),
                    signature.toLowerCase().getBytes(StandardCharsets.UTF_8)
            );
        } catch (NumberFormatException e) {
            return false;
        }
    }

    private static String computeHexHmac(String secret, String data) {
        try {
            Mac mac = Mac.getInstance(HMAC_SHA256);
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), HMAC_SHA256));
            return HexFormat.of().formatHex(mac.doFinal(data.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException("Failed to compute HMAC-SHA256", e);
        }
    }
}