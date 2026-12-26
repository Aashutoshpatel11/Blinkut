"use client";

import { Suspense, useMemo } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
    AlertTriangle,
    ArrowLeft,
    ArrowRight,
    CheckCircle2,
    KeyRound,
    Loader2,
    Lock,
    ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ExpiryTimer } from "@/components/reservation/expiry-timer";
import { useCheckout } from "@/hooks/use-checkout";
import { ApiError } from "@/lib/api-client";
import { getOrCreateIdempotencyKey } from "@/lib/idempotency";
import { formatINR, getProductPresentation } from "@/lib/product-metadata";
import { useAppStore } from "@/store/app-store";

function CheckoutContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const reservationIdParam = searchParams.get("reservationId");

    const { reservations, markReservationExpired } = useAppStore();
    const checkoutMutation = useCheckout();

    const reservation = useMemo(() => {
        if (reservationIdParam) {
            return reservations.find((r) => r.reservationId === reservationIdParam) ?? null;
        }
        return reservations.find((r) => r.status === "RESERVED") ?? reservations[0] ?? null;
    }, [reservations, reservationIdParam]);

    const idempotencyKey = useMemo(() => {
        if (!reservation) return "";
        return getOrCreateIdempotencyKey(reservation.reservationId);
    }, [reservation]);

    if (!reservation) {
        return (
            <div className="mx-auto max-w-lg py-10">
                <Card className="border-border bg-card text-center">
                    <CardContent className="space-y-4 py-10">
                        <Lock className="mx-auto h-10 w-10 text-muted-foreground" />
                        <h1 className="text-lg font-semibold text-foreground">No Reservation Selected</h1>
                        <p className="text-sm text-muted-foreground">
                            Reserve a product first before starting the checkout saga.
                        </p>
                        <Button nativeButton={false} render={<Link href="/" />}>
                            Browse Flash Sale
                        </Button>
                    </CardContent>
                </Card>
            </div>
        );
    }

    const meta = getProductPresentation(reservation.productId, reservation.productName);
    const subtotal = meta.flashPrice * reservation.qty;
    const isExpired = reservation.status === "EXPIRED";
    const createdOrder = checkoutMutation.data?.order;
    const lastError = checkoutMutation.error instanceof ApiError ? checkoutMutation.error : null;

    function handleCheckout(redirectOnSuccess: boolean) {
        if (!reservation) return;
        checkoutMutation.mutate(
            { reservationId: reservation.reservationId, storeId: reservation.storeId },
            {
                onSuccess: ({ order }) => {
                    if (redirectOnSuccess) {
                        router.push(`/orders/${encodeURIComponent(order.id)}`);
                    }
                },
            }
        );
    }

    return (
        <div className="mx-auto max-w-3xl space-y-6">
            <div className="flex items-center justify-between">
                <Button
                    variant="ghost"
                    size="sm"
                    nativeButton={false}
                    render={<Link href="/cart" />}
                    className="gap-1.5 text-muted-foreground"
                >
                    <ArrowLeft className="h-4 w-4" /> Back to Cart
                </Button>

                {reservation.status === "RESERVED" && (
                    <ExpiryTimer
                        expiresAtMs={reservation.expiresAtMs}
                        isActive={reservation.status === "RESERVED"}
                        onExpire={() => markReservationExpired(reservation.reservationId)}
                    />
                )}
            </div>

            <div className="grid gap-6 md:grid-cols-5">
                {/* Order & Reservation Summary */}
                <Card className="border-border bg-card md:col-span-3">
                    <CardHeader className="border-b border-border/60 pb-4">
                        <CardTitle className="text-lg">Order Summary</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4 pt-5">
                        <div className="flex items-start gap-4">
                            <img
                                src={meta.imageUrl}
                                alt={meta.displayName}
                                className="h-16 w-16 rounded-lg bg-muted object-cover"
                            />
                            <div className="space-y-1">
                                <p className="text-sm font-semibold text-foreground">{meta.displayName}</p>
                                <p className="text-xs text-muted-foreground">
                                    {reservation.qty} × {formatINR(meta.flashPrice)} • Store:{" "}
                                    <strong>{reservation.fulfilledStoreId}</strong>
                                </p>
                                <p className="font-mono text-[11px] text-muted-foreground">
                                    Reservation: {reservation.reservationId}
                                </p>
                            </div>
                        </div>

                        <div className="space-y-2 border-t border-border/60 pt-4 text-sm">
                            <div className="flex justify-between text-muted-foreground">
                                <span>Item Subtotal</span>
                                <span>{formatINR(subtotal)}</span>
                            </div>
                            <div className="flex justify-between text-muted-foreground">
                                <span>Instant Delivery</span>
                                <span className="font-medium text-primary">FREE</span>
                            </div>
                            <div className="flex justify-between border-t border-border/60 pt-2 text-base font-bold text-foreground">
                                <span>Total Payable</span>
                                <span>{formatINR(subtotal)}</span>
                            </div>
                        </div>

                        {/* Idempotency-Key Transparency Box */}
                        <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs">
                            <div className="flex items-center gap-1.5 font-medium text-foreground">
                                <KeyRound className="h-3.5 w-3.5 text-primary" />
                                Idempotency-Key Protected
                            </div>
                            <p className="mt-1 font-mono text-[11px] text-muted-foreground break-all">
                                {idempotencyKey}
                            </p>
                            <p className="mt-1 text-[11px] text-muted-foreground">
                                Retrying checkout reuses this key so Checkout Service never creates duplicate orders.
                            </p>
                        </div>
                    </CardContent>
                </Card>

                {/* Payment Saga Action Panel */}
                <Card className="border-border bg-card md:col-span-2">
                    <CardHeader className="border-b border-border/60 pb-4">
                        <CardTitle className="flex items-center gap-2 text-lg">
                            <ShieldCheck className="h-4 w-4 text-primary" /> Payment
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4 pt-5">
                        <div className="rounded-lg border border-border bg-background p-3 text-xs text-muted-foreground">
                            <p className="font-medium text-foreground">Backend Async Payment Saga</p>
                            <p className="mt-1">
                                Submitting calls <code>POST /api/checkout</code>. The backend mock payment provider
                                then dispatches a signed <code>HMAC-SHA256</code> webhook to confirm or compensate
                                your order.
                            </p>
                        </div>

                        {isExpired && (
                            <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                                <span>This reservation has expired. Please reserve the item again.</span>
                            </div>
                        )}

                        {lastError && (
                            <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                                <span>
                  HTTP {lastError.status}: {lastError.message}
                </span>
                            </div>
                        )}

                        {createdOrder ? (
                            <div className="space-y-3 rounded-lg border border-primary/40 bg-accent/40 p-3 text-xs">
                                <div className="flex items-center gap-1.5 font-semibold text-foreground">
                                    <CheckCircle2 className="h-4 w-4 text-primary" />
                                    Order Submitted
                                </div>
                                <p className="font-mono text-[11px] text-muted-foreground break-all">
                                    ID: {createdOrder.id}
                                </p>
                                <Badge variant="secondary">{createdOrder.status}</Badge>
                                <div className="flex flex-col gap-2 pt-1">
                                    <Button
                                        size="sm"
                                        nativeButton={false}
                                        render={<Link href={`/orders/${encodeURIComponent(createdOrder.id)}`} />}
                                        className="w-full gap-1.5"
                                    >
                                        Track Order <ArrowRight className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        disabled={checkoutMutation.isPending}
                                        onClick={() => handleCheckout(false)}
                                        className="w-full text-xs"
                                    >
                                        Test Idempotent Retry
                                    </Button>
                                </div>
                            </div>
                        ) : (
                            <Button
                                size="lg"
                                className="w-full gap-2"
                                disabled={isExpired || checkoutMutation.isPending}
                                onClick={() => handleCheckout(true)}
                            >
                                {checkoutMutation.isPending ? (
                                    <>
                                        <Loader2 className="h-4 w-4 animate-spin" /> Processing Saga…
                                    </>
                                ) : (
                                    <>Pay {formatINR(subtotal)} &amp; Place Order</>
                                )}
                            </Button>
                        )}
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}

export default function CheckoutPage() {
    return (
        <Suspense
            fallback={
                <div className="mx-auto max-w-3xl py-10 text-center text-sm text-muted-foreground">
                    Loading checkout…
                </div>
            }
        >
            <CheckoutContent />
        </Suspense>
    );
}