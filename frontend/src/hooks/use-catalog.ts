"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchStoreProducts } from "@/lib/api";

export function useCatalog(storeId: string) {
    return useQuery({
        queryKey: ["catalog", storeId],
        queryFn: () => fetchStoreProducts(storeId),
        refetchInterval: 10_000, // Keep CQRS read model fresh
    });
}