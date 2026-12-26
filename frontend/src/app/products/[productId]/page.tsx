"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    AlertTriangle,
    ArrowLeft,
    CheckCircle2,
    MapPin,
    Minus,
    PackageX,
    Plus,
    ShieldCheck,
    ShoppingBag,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useCatalog } from "@/hooks/use-catalog";
import { useReserve } from "@/hooks/use-reserve";
import { ApiError } from "@/lib/api-client";
import { DARK_STORES, formatINR, getProductPresentation } from "@/lib/product-metadata";
import { useAppStore } from "@/store/app-store";

export default function ProductDetailsPage({
                                               params,
                                           }: {
    params: Promise<{ productId: string }>;
}) {
    const { productId: rawProductId } = use(params);
    const productId = decodeURIComponent(rawProductId);
    const router = useRouter();

    const { selectedStoreId, activeUser } = useAppStore();
    const { data: products, isLoading, refetch } = useCatalog(selectedStoreId);
    const reserveMutation = useReserve();

    const [qty, setQty] = useState(1);
    const [allowFallback, setAllowFallback] = useState(false);

    const product = products?.find((p) => p.productId === productId);
    const meta = getProductPresentation(productId, product?.name);
    const currentStore = DARK_STORES.find((s) => s.id === selectedStoreId) ?? DARK_STORES[0];

    const availableStock = product?.availableStock ?? 0;
    const isOutOfStock = availableStock <= 0;
    const discountPct = Math.round(((meta.mrp - meta.flashPrice) / meta.mrp) * 100);
    const lastError = reserveMutation.error instanceof ApiError ? reserveMutation.error : null;

    function handleReserve() {
        reserveMutation.mutate(
            {
                storeId: selectedStoreId,
                productId,
                productName: meta.displayName,
                qty,
                allowFallback,
            },
            {
                onSuccess: () => {
                    router.push("/cart");
                },
            }
        );
    }

    if (isLoading) {
        return (
            <div className="grid gap-6 md:grid-cols-2">
                <Skeleton className="aspect-square w-full rounded-xl" />
                <div className="space-y-4">
                    <Skeleton className="h-6 w-32" />
                    <Skeleton className="h-9 w-3/4" />
                    <Skeleton className="h-24 w-full" />
                    <Skeleton className="h-12 w-full" />
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <Button
                variant="ghost"
                size="sm"
                nativeButton={false}
                render={<Link href="/" />}
                className="gap-1.5 text-muted-foreground"
            >
                <ArrowLeft className="h-4 w-4" /> Back to Flash Sale
            </Button>

            <div className="grid gap-8 md:grid-cols-2">
                {/* Product Image */}
                <Card className="overflow-hidden border-border bg-card">
                    <div className="relative aspect-[4/3] w-full bg-muted">
                        <img
                            src={meta.imageUrl}
                            alt={meta.displayName}
                            className="h-full w-full object-cover"
                        />
                        <Badge className="absolute left-4 top-4 bg-primary text-primary-foreground">
                            {discountPct}% OFF
                        </Badge>
                    </div>
                </Card>

                {/* Product Details & Reserve Controls */}
                <div className="flex flex-col space-y-5">
                    <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="secondary">{meta.category}</Badge>
                            <Badge variant="outline" className="gap-1 text-xs">
                                <MapPin className="h-3 w-3 text-primary" /> {currentStore.name}
                            </Badge>
                        </div>
                        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                            {meta.displayName}
                        </h1>
                        <p className="text-sm text-muted-foreground">{meta.description}</p>
                    </div>

                    <div className="flex items-baseline gap-3">
                        <span className="text-3xl font-bold text-foreground">{formatINR(meta.flashPrice)}</span>
                        <span className="text-base text-muted-foreground line-through">
              {formatINR(meta.mrp)}
            </span>
                        <span className="text-xs font-medium text-primary">({meta.unit})</span>
                    </div>

                    {/* Live Stock Status Card */}
                    <Card className="border-border bg-muted/40">
                        <CardContent className="flex items-center justify-between p-4">
                            <div className="space-y-0.5">
                                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                                    Catalog Read Model Stock
                                </p>
                                <p className="text-sm font-semibold text-foreground">
                                    {isOutOfStock ? "Currently Sold Out" : `${availableStock} units available`}
                                </p>
                            </div>
                            {isOutOfStock ? (
                                <Badge variant="destructive" className="gap-1">
                                    <PackageX className="h-3.5 w-3.5" /> 0 Left
                                </Badge>
                            ) : (
                                <Badge className="gap-1 bg-accent text-accent-foreground hover:bg-accent">
                                    <ShieldCheck className="h-3.5 w-3.5" /> Atomic Lock
                                </Badge>
                            )}
                        </CardContent>
                    </Card>

                    {/* Quantity Selector */}
                    <div className="flex items-center justify-between rounded-lg border border-border bg-card p-3">
                        <span className="text-sm font-medium text-foreground">Quantity</span>
                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="h-8 w-8"
                                onClick={() => setQty((q) => Math.max(1, q - 1))}
                                disabled={qty <= 1 || reserveMutation.isPending}
                            >
                                <Minus className="h-3.5 w-3.5" />
                            </Button>
                            <span className="w-8 text-center text-sm font-semibold tabular-nums">{qty}</span>
                            <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="h-8 w-8"
                                onClick={() => setQty((q) => Math.min(Math.max(1, availableStock || 5), q + 1))}
                                disabled={reserveMutation.isPending}
                            >
                                <Plus className="h-3.5 w-3.5" />
                            </Button>
                        </div>
                    </div>

                    {/* Bonus: Nearest-Store Fulfillment Fallback Toggle */}
                    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-card p-3 text-sm">
                        <input
                            type="checkbox"
                            checked={allowFallback}
                            onChange={(e) => setAllowFallback(e.target.checked)}
                            className="mt-0.5 h-4 w-4 accent-primary"
                        />
                        <span className="space-y-0.5">
              <span className="block font-medium text-foreground">
                Allow nearest-store fallback
              </span>
              <span className="block text-xs text-muted-foreground">
                If {currentStore.name} is sold out, automatically reserve from the closest dark
                store with stock.
              </span>
            </span>
                    </label>

                    {/* Inline 409 / 429 / 401 Error Feedback */}
                    {lastError && (
                        <div className="flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                            <div className="space-y-1">
                                <p className="font-semibold">
                                    HTTP {lastError.status} — {lastError.isSoldOut ? "Sold Out" : "Reservation Error"}
                                </p>
                                <p>{lastError.message}</p>
                                {lastError.correlationId && (
                                    <p className="font-mono text-[10px] opacity-80">
                                        Correlation ID: {lastError.correlationId}
                                    </p>
                                )}
                            </div>
                        </div>
                    )}

                    {!activeUser && (
                        <p className="text-xs text-muted-foreground">
                            Tip: Click <strong>Demo Setup</strong> in the top bar first to initialize a signed
                            customer session.
                        </p>
                    )}

                    <div className="flex gap-3 pt-1">
                        <Button
                            size="lg"
                            className="flex-1 gap-2"
                            disabled={(isOutOfStock && !allowFallback) || reserveMutation.isPending}
                            onClick={handleReserve}
                        >
                            {reserveMutation.isPending ? (
                                "Locking Inventory..."
                            ) : isOutOfStock && !allowFallback ? (
                                "Sold Out"
                            ) : (
                                <>
                                    <CheckCircle2 className="h-4 w-4" /> Reserve {qty} Unit{qty > 1 ? "s" : ""}
                                </>
                            )}
                        </Button>
                        <Button
                            size="lg"
                            variant="outline"
                            nativeButton={false}
                            render={<Link href="/cart" />}
                            aria-label="Go to cart"
                        >
                            <ShoppingBag className="h-4 w-4" />
                        </Button>
                    </div>

                    <button
                        type="button"
                        onClick={() => refetch()}
                        className="self-start text-xs text-muted-foreground underline-offset-4 hover:underline"
                    >
                        Refresh stock from Catalog Service
                    </button>
                </div>
            </div>
        </div>
    );
}