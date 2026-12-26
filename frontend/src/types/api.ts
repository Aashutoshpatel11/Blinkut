export interface CatalogProduct {
    storeId: string;
    productId: string;
    name: string;
    availableStock: number;
    isFlash: boolean;
    updatedAt: string;
}

export interface EvalUser {
    id: string;
    token: string;
}

export interface EvalSetupRequest {
    store_id: string;
    product_id: string;
    stock: number;
    users: number;
}

export interface EvalSetupResponse {
    users: EvalUser[];
}

export interface ReserveRequest {
    store_id: string;
    product_id: string;
    qty: number;
    allow_fallback?: boolean;
}

export interface ReserveResponse {
    reservation_id: string;
    fulfilled_store_id?: string;
    fallback_used?: boolean;
    distance_km?: number;
}

export interface SpikeErrorPayload {
    error: "TOO_MANY_REQUESTS";
    reason: "USER_RATE_LIMITED" | "PRODUCT_RATE_LIMITED" | "WAITING_ROOM_QUEUED" | string;
    retry_after_seconds: number;
    queue_position?: number;
}

export interface CheckoutRequest {
    reservation_id: string;
}

export type OrderStatus = "PENDING" | "CONFIRMED" | "CANCELLED";

export interface CheckoutResponse {
    id: string;
    status: OrderStatus;
    reservation_id: string;
}

export interface OrderDetails {
    id: string;
    status: OrderStatus;
    reservation_id: string;
    store_id: string;
    product_id: string;
    qty: number;
}

export interface LocalReservation {
    reservationId: string;
    storeId: string;
    fulfilledStoreId: string;
    fallbackUsed: boolean;
    distanceKm?: number;
    productId: string;
    productName: string;
    qty: number;
    userId: string;
    createdAtMs: number;
    expiresAtMs: number;
    status: "RESERVED" | "EXPIRED" | "CHECKED_OUT";
    orderId?: string;
}

export interface StoreOption {
    id: string;
    name: string;
    area: string;
    etaMinutes: number;
}