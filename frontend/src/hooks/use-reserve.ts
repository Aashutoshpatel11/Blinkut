"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { reserveCartItem } from "@/lib/api";
import { ApiError } from "@/lib/api-client";
import { useAppStore } from "@/store/app-store";

interface ReserveInput {
    storeId: string;
    productId: string;
    productName: string;
    qty: number;
    allowFallback?: boolean;
}

const DEFAULT_TTL_SEC = Number(process.env.NEXT_PUBLIC_RESERVATION_TTL_SECONDS || "300");

export function useReserve() {
    const router = useRouter();
    const queryClient = useQueryClient();
    const { activeUser, addReservation, setWaitingRoom } = useAppStore();

    return useMutation({
        mutationFn: async (input: ReserveInput) => {
            if (!activeUser) {
                throw new ApiError("Please initialize a demo user session first.", 401, null);
            }
            const res = await reserveCartItem(
                {
                    store_id: input.storeId,
                    product_id: input.productId,
                    qty: input.qty,
                    allow_fallback: input.allowFallback,
                },
                activeUser.token
            );
            return { res, input, userId: activeUser.id };
        },
        onSuccess: ({ res, input, userId }) => {
            const now = Date.now();
            addReservation({
                reservationId: res.reservation_id,
                storeId: input.storeId,
                fulfilledStoreId: res.fulfilled_store_id ?? input.storeId,
                fallbackUsed: Boolean(res.fallback_used),
                distanceKm: res.distance_km,
                productId: input.productId,
                productName: input.productName,
                qty: input.qty,
                userId,
                createdAtMs: now,
                expiresAtMs: now + DEFAULT_TTL_SEC * 1000,
                status: "RESERVED",
            });

            queryClient.invalidateQueries({ queryKey: ["catalog", input.storeId] });

            if (res.fallback_used) {
                toast.success(
                    `Reserved via nearest store (${res.fulfilled_store_id}, ${res.distance_km} km away)!`
                );
            } else {
                toast.success(`Reserved ${input.qty}× ${input.productName}`);
            }
        },
        onError: (err, input) => {
            if (err instanceof ApiError) {
                if (err.isRateLimited) {
                    setWaitingRoom({
                        storeId: input.storeId,
                        productId: input.productId,
                        productName: input.productName,
                        qty: input.qty,
                        allowFallback: input.allowFallback,
                        retryAfterSeconds: err.retryAfterSeconds ?? 5,
                        queuePosition: err.queuePosition,
                        reason: err.reason,
                        enteredAtMs: Date.now(),
                    });
                    toast.warning(err.message);
                    router.push("/waiting-room");
                    return;
                }
                if (err.isSoldOut) {
                    queryClient.invalidateQueries({ queryKey: ["catalog", input.storeId] });
                    toast.error("Sold out! Zero-oversell lock prevented overbooking.");
                    return;
                }
                toast.error(err.message);
                return;
            }
            toast.error("Reservation failed. Please try again.");
        },
    });
}