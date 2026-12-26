"use client";

import { use } from "react";
import Link from "next/link";
import {
    AlertCircle,
    ArrowLeft,
    CheckCircle2,
    Loader2,
    MapPin,
    RefreshCw,
    XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { OrderTimeline } from "@/components/order/order-timeline";
import { useOrder } from "@/hooks/use-order";
import { formatINR, getProductPresentation } from "@/lib/product-metadata";

export default function OrderTrackingPage({
                                              params,
                                          }: {
    params: Promise<{ id: string }>;
}) {
    const { id: rawId } = use(params);
    const orderId = decodeURIComponent(rawId);

    const { data: order, isLoading, isError, error, refetch, isFetching } = useOrder(orderId);

    if (isLoading) {
        return (
            <div className="mx-auto max-w-2xl space-y-4">
                <Skeleton className="h-8 w-40" />
                <Skeleton className="h-44 w-full rounded-xl" />
                <Skeleton className="h-56 w-full rounded-xl" />
            </div>
        );
    }

    if (isError || !order) {
        return (
            <div className="mx-auto max-w-lg py-10">
                <Card className="border-destructive/40 bg-card text-center">
                    <CardContent className="space-y-4 py-10">
                        <AlertCircle className="mx-auto h-10 w-10 text-destructive" />
                        <h1 className="text-lg font-semibold text-foreground">Order Not Found</h1>
                        <p className="text-sm text-muted-foreground">
                            {error instanceof Error ? error.message : "Unable to load order details."}
                        </p>
                        <div className="flex justify-center gap-2">
                            <Button variant="outline" onClick={() => refetch()}>
                                Retry
                            </Button>
                            <Button nativeButton={false} render={<Link href="/" />}>
                                Back to Flash Sale
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </div>
        );
    }

    const meta = getProductPresentation(order.product_id);
    const isConfirmed = order.status === "CONFIRMED";
    const isCancelled = order.status === "CANCELLED";
    const isPending = order.status === "PENDING";

    return (
        <div className="mx-auto max-w-2xl space-y-6">
            <div className="flex items-center justify-between">
                <Button
                    variant="ghost"
                    size="sm"
                    nativeButton={false}
                    render={<Link href="/" />}
                    className="gap-1.5 text-muted-foreground"
                >
                    <ArrowLeft className="h-4 w-4" /> Flash Sale Home
                </Button>

                <Button
                    variant="outline"
                    size="sm"
                    onClick={() => refetch()}
                    disabled={isFetching}
                    className="gap-1.5 text-xs"
                >
                    <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
                    {isPending ? "Auto-Polling…" : "Refresh"}
                </Button>
            </div>

            {/* Order Status Banner Card */}
            <Card
                className={`border ${
                    isConfirmed
                        ? "border-primary/40 bg-card"
                        : isCancelled
                            ? "border-destructive/40 bg-card"
                            : "border-border bg-card"
                }`}
            >
                <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3.5">
                        {isConfirmed ? (
                            <CheckCircle2 className="mt-0.5 h-8 w-8 shrink-0 text-primary" />
                        ) : isCancelled ? (
                            <XCircle className="mt-0.5 h-8 w-8 shrink-0 text-destructive" />
                        ) : (
                            <Loader2 className="mt-0.5 h-8 w-8 shrink-0 animate-spin text-amber-500" />
                        )}
                        <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <h1 className="text-xl font-bold text-foreground">
                                    {isConfirmed
                                        ? "Order Confirmed!"
                                        : isCancelled
                                            ? "Order Cancelled"
                                            : "Confirming Payment…"}
                                </h1>
                                <Badge
                                    variant={isConfirmed ? "default" : isCancelled ? "destructive" : "secondary"}
                                >
                                    {order.status}
                                </Badge>
                            </div>
                            <p className="font-mono text-xs text-muted-foreground break-all">
                                Order ID: {order.id}
                            </p>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Order Details */}
            <Card className="border-border bg-card">
                <CardHeader className="border-b border-border/60 pb-3">
                    <CardTitle className="text-base">Order &amp; Reservation Details</CardTitle>
                </CardHeader>
                <CardContent className="grid gap-3 pt-4 text-sm sm:grid-cols-2">
                    <div>
                        <p className="text-xs text-muted-foreground">Product</p>
                        <p className="font-medium text-foreground">{meta.displayName}</p>
                    </div>
                    <div>
                        <p className="text-xs text-muted-foreground">Quantity &amp; Total</p>
                        <p className="font-medium text-foreground">
                            {order.qty} unit{order.qty > 1 ? "s" : ""} • {formatINR(meta.flashPrice * order.qty)}
                        </p>
                    </div>
                    <div>
                        <p className="text-xs text-muted-foreground">Fulfillment Dark Store</p>
                        <p className="inline-flex items-center gap-1 font-medium text-foreground">
                            <MapPin className="h-3.5 w-3.5 text-primary" /> {order.store_id}
                        </p>
                    </div>
                    <div>
                        <p className="text-xs text-muted-foreground">Payment / Reservation State</p>
                        <p className="font-medium text-foreground">
                            {isConfirmed
                                ? "PAID / CONFIRMED"
                                : isCancelled
                                    ? "FAILED / RELEASED"
                                    : "PENDING / RESERVED"}
                        </p>
                    </div>
                    <div className="sm:col-span-2">
                        <p className="text-xs text-muted-foreground">Reservation ID</p>
                        <p className="font-mono text-xs text-foreground break-all">{order.reservation_id}</p>
                    </div>
                </CardContent>
            </Card>

            {/* Lifecycle Timeline */}
            <Card className="border-border bg-card">
                <CardHeader className="border-b border-border/60 pb-3">
                    <CardTitle className="text-base">Saga Lifecycle Timeline</CardTitle>
                </CardHeader>
                <CardContent className="pt-5">
                    <OrderTimeline status={order.status} />
                </CardContent>
            </Card>
        </div>
    );
}