"use client";

import Link from "next/link";
import { ArrowRight, MapPin, ShoppingBag } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ExpiryTimer } from "@/components/reservation/expiry-timer";
import { formatINR, getProductPresentation } from "@/lib/product-metadata";
import { useAppStore } from "@/store/app-store";

export default function CartPage() {
    const { reservations, markReservationExpired } = useAppStore();

    return (
        <div className="mx-auto max-w-3xl space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">Your Reservations</h1>
                    <p className="text-sm text-muted-foreground">
                        Stock is atomically locked in Inventory Service until the reservation TTL expires.
                    </p>
                </div>
                <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/" />}>
                    Continue Shopping
                </Button>
            </div>

            {reservations.length === 0 ? (
                <Card className="border-border bg-card">
                    <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
                        <ShoppingBag className="h-10 w-10 text-muted-foreground" />
                        <p className="font-semibold text-foreground">No active reservations</p>
                        <p className="max-w-sm text-sm text-muted-foreground">
                            Reserve a flash-sale product from the catalog to lock inventory and start checkout.
                        </p>
                        <Button nativeButton={false} render={<Link href="/" />}>
                            Browse Flash Sale
                        </Button>
                    </CardContent>
                </Card>
            ) : (
                <div className="space-y-4">
                    {reservations.map((res) => {
                        const meta = getProductPresentation(res.productId, res.productName);
                        const total = meta.flashPrice * res.qty;
                        const isReserved = res.status === "RESERVED";

                        return (
                            <Card key={res.reservationId} className="border-border bg-card">
                                <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="flex items-start gap-4">
                                        <img
                                            src={meta.imageUrl}
                                            alt={meta.displayName}
                                            className="h-16 w-16 rounded-lg object-cover bg-muted"
                                        />
                                        <div className="space-y-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <h2 className="text-sm font-semibold text-foreground">
                                                    {meta.displayName}
                                                </h2>
                                                <Badge
                                                    variant={
                                                        res.status === "CHECKED_OUT"
                                                            ? "default"
                                                            : res.status === "EXPIRED"
                                                                ? "destructive"
                                                                : "secondary"
                                                    }
                                                    className="text-[10px]"
                                                >
                                                    {res.status}
                                                </Badge>
                                            </div>
                                            <p className="text-xs text-muted-foreground">
                                                Qty: <strong>{res.qty}</strong> • Total:{" "}
                                                <strong className="text-foreground">{formatINR(total)}</strong> • User:{" "}
                                                <span className="font-mono">{res.userId}</span>
                                            </p>
                                            <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-primary" />
                            {res.fulfilledStoreId}
                            {res.fallbackUsed && ` (Fallback • ${res.distanceKm} km)`}
                        </span>
                                                <span>•</span>
                                                <span className="font-mono">ID: {res.reservationId.slice(0, 12)}…</span>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                                        {isReserved && (
                                            <ExpiryTimer
                                                expiresAtMs={res.expiresAtMs}
                                                isActive={isReserved}
                                                onExpire={() => markReservationExpired(res.reservationId)}
                                            />
                                        )}

                                        {isReserved ? (
                                            <Button
                                                size="sm"
                                                nativeButton={false}
                                                render={
                                                    <Link
                                                        href={`/checkout?reservationId=${encodeURIComponent(res.reservationId)}`}
                                                    />
                                                }
                                                className="gap-1.5"
                                            >
                                                Checkout <ArrowRight className="h-3.5 w-3.5" />
                                            </Button>
                                        ) : res.orderId ? (
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                nativeButton={false}
                                                render={<Link href={`/orders/${encodeURIComponent(res.orderId)}`} />}
                                            >
                                                Track Order
                                            </Button>
                                        ) : (
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                nativeButton={false}
                                                render={<Link href={`/products/${encodeURIComponent(res.productId)}`} />}
                                            >
                                                Reserve Again
                                            </Button>
                                        )}
                                    </div>
                                </CardContent>
                            </Card>
                        );
                    })}
                </div>
            )}
        </div>
    );
}