import type { SpikeErrorPayload } from "@/types/api";

export class ApiError extends Error {
    readonly status: number;
    readonly correlationId: string | null;
    readonly retryAfterSeconds?: number;
    readonly queuePosition?: number;
    readonly reason?: string;

    constructor(
        message: string,
        status: number,
        correlationId: string | null,
        details?: { retryAfterSeconds?: number; queuePosition?: number; reason?: string }
    ) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.correlationId = correlationId;
        this.retryAfterSeconds = details?.retryAfterSeconds;
        this.queuePosition = details?.queuePosition;
        this.reason = details?.reason;
    }

    get isSoldOut(): boolean {
        return this.status === 409;
    }

    get isRateLimited(): boolean {
        return this.status === 429;
    }

    get isUnauthorized(): boolean {
        return this.status === 401;
    }
}

export interface RequestOptions {
    method?: "GET" | "POST" | "PUT" | "DELETE";
    body?: unknown;
    token?: string;
    idempotencyKey?: string;
    timeoutMs?: number;
}

function generateCorrelationId(): string {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return `web-${crypto.randomUUID()}`;
    }
    return `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const { method = "GET", body, token, idempotencyKey, timeoutMs = 10_000 } = options;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const correlationId = generateCorrelationId();
    const headers: Record<string, string> = {
        Accept: "application/json",
        "X-Correlation-Id": correlationId,
    };

    if (body !== undefined) {
        headers["Content-Type"] = "application/json";
    }
    if (token) {
        headers["Authorization"] = `Bearer ${token}`;
    }
    if (idempotencyKey) {
        headers["Idempotency-Key"] = idempotencyKey;
    }

    try {
        const response = await fetch(path, {
            method,
            headers,
            body: body !== undefined ? JSON.stringify(body) : undefined,
            signal: controller.signal,
            cache: "no-store",
        });

        const respCorrelationId = response.headers.get("X-Correlation-Id") ?? correlationId;

        if (!response.ok) {
            let parsed: Partial<SpikeErrorPayload & { message?: string; error?: string }> = {};
            try {
                parsed = (await response.json()) as typeof parsed;
            } catch {
                // Non-JSON error body
            }

            const retryHeader = response.headers.get("Retry-After");
            const retryAfterSeconds =
                parsed.retry_after_seconds ?? (retryHeader ? Number.parseInt(retryHeader, 10) : undefined);

            const message =
                response.status === 409
                    ? parsed.message || "This item is sold out or the reservation is no longer valid."
                    : response.status === 429
                        ? parsed.reason === "WAITING_ROOM_QUEUED"
                            ? "High flash-sale traffic — you have been placed in the waiting room."
                            : "Too many requests — please wait before retrying."
                        : parsed.message || parsed.error || `Request failed with status ${response.status}`;

            throw new ApiError(message, response.status, respCorrelationId, {
                retryAfterSeconds: Number.isFinite(retryAfterSeconds) ? retryAfterSeconds : undefined,
                queuePosition: parsed.queue_position,
                reason: parsed.reason,
            });
        }

        if (response.status === 204) {
            return undefined as T;
        }

        return (await response.json()) as T;
    } catch (err) {
        if (err instanceof ApiError) throw err;
        if (err instanceof DOMException && err.name === "AbortError") {
            throw new ApiError("Request timed out. The backend service may be under heavy load.", 504, correlationId);
        }
        throw new ApiError("Unable to reach Blinkut services. Check that the backend gateway is running.", 503, correlationId);
    } finally {
        clearTimeout(timer);
    }
}