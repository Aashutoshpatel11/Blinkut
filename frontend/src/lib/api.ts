import { apiRequest } from "@/lib/api-client";
import type {
    CatalogProduct,
    CheckoutRequest,
    CheckoutResponse,
    EvalSetupRequest,
    EvalSetupResponse,
    OrderDetails,
    ReserveRequest,
    ReserveResponse,
} from "@/types/api";

export function fetchStoreProducts(storeId: string): Promise<CatalogProduct[]> {
    return apiRequest<CatalogProduct[]>(`/api/stores/${encodeURIComponent(storeId)}/products`);
}

export function seedEvalStock(payload: EvalSetupRequest): Promise<EvalSetupResponse> {
    return apiRequest<EvalSetupResponse>("/api/eval/setup", {
        method: "POST",
        body: payload,
    });
}

export function reserveCartItem(payload: ReserveRequest, token: string): Promise<ReserveResponse> {
    return apiRequest<ReserveResponse>("/api/cart/reserve", {
        method: "POST",
        body: payload,
        token,
    });
}

export function submitCheckout(
    payload: CheckoutRequest,
    token: string,
    idempotencyKey: string
): Promise<CheckoutResponse> {
    return apiRequest<CheckoutResponse>("/api/checkout", {
        method: "POST",
        body: payload,
        token,
        idempotencyKey,
    });
}

export function fetchOrder(orderId: string): Promise<OrderDetails> {
    return apiRequest<OrderDetails>(`/api/orders/${encodeURIComponent(orderId)}`);
}