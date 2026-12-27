"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Clock, Loader2, ShieldAlert, Users } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { reserveCartItem } from "@/lib/api";
import { ApiError } from "@/lib/api-client";
import { useAppStore } from "@/store/app-store";

const DEFAULT_TTL_SEC = Number(process.env.NEXT_PUBLIC_RESERVATION_TTL_SECONDS || "300");

export default function WaitingRoomPage() {
    const router = useRouter();
    const { waitingRoom, setWaitingRoom, activeUser, addReservation } = useAppStore();

    const [countdown, setCountdown] = useState<number>(waitingRoom?.retryAfterSeconds ?? 5);
    const [status, setStatus] = useState<"WAITING" | "CHECKING" | "ADMITTED" | "SOLD_OUT">("WAITING");
    const [attemptCount, setAttemptCount] = useState(0);

    const attemptAdmission = useCallback(async () => {
        if (!waitingRoom || !activeUser) return;
        setStatus("CHECKING");
        setAttemptCount((c) => c + 1);

        try {
            const res = await reserveCartItem(
                {
                    store_id: waitingRoom.storeId,
                    product_id: waitingRoom.productId,
                    qty: waitingRoom.qty,
                    allow_fallback: waitingRoom.allowFallback,
                },
                activeUser.token
            );

            const now = Date.now();
            addReservation({
                reservationId: res.reservation_id,
                storeId: waitingRoom.storeId,
                fulfilledStoreId: res.fulfilled_store_id ?? waitingRoom.storeId,
                fallbackUsed: Boolean(res.fallback_used),
                distanceKm: res.distance_km,
                productId: waitingRoom.productId,
                productName: waitingRoom.productName,
                qty: waitingRoom.qty,
                userId: activeUser.id,
                createdAtMs: now,
                expiresAtMs: now + DEFAULT_TTL_SEC * 1000,
                status: "RESERVED",
            });

            setStatus("ADMITTED");
            setWaitingRoom(null);
            toast.success("Admitted! Your stock is now reserved.");
        } catch (err) {
            if (err instanceof ApiError) {
                if (err.isRateLimited) {
                    const nextRetry = err.retryAfterSeconds ?? 5;
                    setWaitingRoom({
                        ...waitingRoom,
                        retryAfterSeconds: nextRetry,
                        queuePosition: err.queuePosition ?? waitingRoom.queuePosition,
                        reason: err.reason ?? waitingRoom.reason,
                    });
                    setCountdown(nextRetry);
                    setStatus("WAITING");
                    return;
                }
                if (err.isSoldOut) {
                    setStatus("SOLD_OUT");
                    setWaitingRoom(null);
                    return;
                }
            }
            setCountdown(5);
            setStatus("WAITING");
        }
    }, [waitingRoom, activeUser, addReservation, setWaitingRoom]);

    useEffect(() => {
        if (status !== "WAITING" || !waitingRoom) return;

        const timer = setInterval(() => {
            setCountdown((prev) => {
                if (prev <= 1) {
                    clearInterval(timer);
                    void attemptAdmission();
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);

        return () => clearInterval(timer);
    }, [status, waitingRoom, attemptAdmission]);

    if (status === "ADMITTED") {
        return (
            <div className="mx-auto max-w-lg py-10">
                <Card className="border-primary/40 bg-card text-center">
                    <CardContent className="space-y-4 py-10">
                        <CheckCircle2 className="mx-auto h-12 w-12 text-primary" />
                        <h1 className="text-xl font-bold text-foreground">You&apos;re In! Stock Reserved</h1>
                        <p className="text-sm text-muted-foreground">
                            You have been admitted from the flash-sale waiting room. Proceed to your cart to
                            complete checkout before the reservation expires.
                        </p>
                        <Button onClick={() => router.push("/cart")} className="w-full">
                            Proceed to Cart &amp; Checkout
                        </Button>
                    </CardContent>
                </Card>
            </div>
        );
    }

    if (status === "SOLD_OUT") {
        return (
            <div className="mx-auto max-w-lg py-10">
                <Card className="border-destructive/40 bg-card text-center">
                    <CardContent className="space-y-4 py-10">
                        <ShieldAlert className="mx-auto h-12 w-12 text-destructive" />
                        <h1 className="text-xl font-bold text-foreground">Item Sold Out While Waiting</h1>
                        <p className="text-sm text-muted-foreground">
                            All units were claimed before your turn arrived. Inventory Service enforced zero
                            oversell (HTTP 409).
                        </p>
                        <Button nativeButton={false} render={<Link href="/" />} variant="outline">
                            Return to Flash Sale
                        </Button>
                    </CardContent>
                </Card>
            </div>
        );
    }

    if (!waitingRoom) {
        return (
            <div className="mx-auto max-w-lg py-10">
                <Card className="border-border bg-card text-center">
                    <CardContent className="space-y-4 py-10">
                        <Clock className="mx-auto h-10 w-10 text-muted-foreground" />
                        <h1 className="text-lg font-semibold text-foreground">No Active Waiting Room Queue</h1>
                        <p className="text-sm text-muted-foreground">
                            When flash-sale traffic exceeds the Inventory Service rate limit or concurrency cap
                            (HTTP 429), you&apos;ll be held here automatically until a slot opens.
                        </p>
                        <Button nativeButton={false} render={<Link href="/" />}>
                            Browse Flash Sale
                        </Button>
                    </CardContent>
                </Card>
            </div>
        );
    }

    return (
        <div className="mx-auto max-w-lg py-8">
            <Card className="border-border bg-card">
                <CardHeader className="space-y-2 border-b border-border/60 pb-4">
                    <div className="flex items-center justify-between">
                        <Badge className="bg-accent text-accent-foreground hover:bg-accent">
                            Spike Protection Active (HTTP 429)
                        </Badge>
                        <span className="text-xs text-muted-foreground">Attempt #{attemptCount + 1}</span>
                    </div>
                    <CardTitle className="text-xl">Festival Flash Sale Waiting Room</CardTitle>
                </CardHeader>

                <CardContent className="space-y-6 pt-6">
                    <p className="text-sm text-muted-foreground">
                        High demand for <strong>{waitingRoom.productName}</strong> ({waitingRoom.storeId}).
                        Please keep this tab open — we automatically retry honoring the server&apos;s{" "}
                        <code>Retry-After</code> header.
                    </p>

                    <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-lg border border-border bg-muted/40 p-4 text-center">
                            <Users className="mx-auto mb-1 h-4 w-4 text-primary" />
                            <p className="text-xs text-muted-foreground">Queue Position</p>
                            <p className="text-2xl font-bold tabular-nums text-foreground">
                                {waitingRoom.queuePosition !== undefined ? `#${waitingRoom.queuePosition}` : "—"}
                            </p>
                        </div>
                        <div className="rounded-lg border border-border bg-muted/40 p-4 text-center">
                            <Clock className="mx-auto mb-1 h-4 w-4 text-primary" />
                            <p className="text-xs text-muted-foreground">Next Auto-Retry</p>
                            <p className="text-2xl font-bold tabular-nums text-foreground">
                                {status === "CHECKING" ? (
                                    <Loader2 className="mx-auto mt-1 h-6 w-6 animate-spin text-primary" />
                                ) : (
                                    `${countdown}s`
                                )}
                            </p>
                        </div>
                    </div>

                    <div className="flex gap-3">
                        <Button
                            onClick={() => void attemptAdmission()}
                            disabled={status === "CHECKING"}
                            className="flex-1"
                        >
                            {status === "CHECKING" ? "Checking Slot..." : "Retry Now"}
                        </Button>
                        <Button
                            variant="outline"
                            onClick={() => {
                                setWaitingRoom(null);
                                router.push("/");
                            }}
                        >
                            Leave Queue
                        </Button>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}