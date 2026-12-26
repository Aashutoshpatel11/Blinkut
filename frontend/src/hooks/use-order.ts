"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchOrder } from "@/lib/api";

export function useOrder(orderId: string) {
    return useQuery({
        queryKey: ["order", orderId],
        queryFn: () => fetchOrder(orderId),
        enabled: Boolean(orderId),
        refetchInterval: (query) => {
            const status = query.state.data?.status;
            // Stop polling once the saga reaches a terminal state
            if (status === "CONFIRMED" || status === "CANCELLED") {
                return false;
            }
            return 1_500;
        },
    });
}