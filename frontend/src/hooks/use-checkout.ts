"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { submitCheckout } from "@/lib/api";
import { ApiError } from "@/lib/api-client";
import { getOrCreateIdempotencyKey } from "@/lib/idempotency";
import { useAppStore } from "@/store/app-store";

interface CheckoutInput {
    reservationId: string;
    storeId?: string;
}

export function useCheckout() {
    const queryClient = useQueryClient();
    const { activeUser, markReservationCheckedOut, markReservationExpired } = useAppStore();

    return useMutation({
        mutationFn: async ({ reservationId }: CheckoutInput) => {
            if (!activeUser) {
                throw new ApiError("Please initialize a demo user session first.", 401, null);
            }
            const idempotencyKey = getOrCreateIdempotencyKey(reservationId);
            const order = await submitCheckout(
                { reservation_id: reservationId },
                activeUser.token,
                idempotencyKey
            );
            return { order, idempotencyKey };
        },
        onSuccess: ({ order }, { reservationId, storeId }) => {
            markReservationCheckedOut(reservationId, order.id);
            if (storeId) {
                queryClient.invalidateQueries({ queryKey: ["catalog", storeId] });
            }
            toast.success(`Order ${order.id.slice(0, 8)}… created (${order.status})`);
        },
        onError: (err, { reservationId }) => {
            if (err instanceof ApiError) {
                if (err.status === 409) {
                    markReservationExpired(reservationId);
                    toast.error("Reservation expired or already used.");
                    return;
                }
                toast.error(err.message);
                return;
            }
            toast.error("Checkout failed. You can safely retry with the same Idempotency-Key.");
        },
    });
}