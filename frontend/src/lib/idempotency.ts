const STORAGE_PREFIX = "blinkut:idem:";

/**
 * Generates and persists a stable Idempotency-Key per logical reservation checkout.
 * Retrying checkout for the same reservation reuses the exact same key so the backend
 * returns the original order without creating duplicates.
 */
export function getOrCreateIdempotencyKey(reservationId: string): string {
    if (typeof window === "undefined") {
        return `chk-${reservationId}`;
    }

    const storageKey = `${STORAGE_PREFIX}${reservationId}`;
    const existing = window.sessionStorage.getItem(storageKey);
    if (existing) return existing;

    const freshKey = `chk-${reservationId}-${crypto.randomUUID().slice(0, 8)}`;
    window.sessionStorage.setItem(storageKey, freshKey);
    return freshKey;
}