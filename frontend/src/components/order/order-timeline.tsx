"use client";

import { CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";
import type { OrderStatus } from "@/types/api";

interface TimelineStep {
    title: string;
    description: string;
    state: "done" | "active" | "failed" | "upcoming";
}

export function OrderTimeline({ status }: { status: OrderStatus }) {
    const isConfirmed = status === "CONFIRMED";
    const isCancelled = status === "CANCELLED";
    const isPending = status === "PENDING";

    const steps: TimelineStep[] = [
        {
            title: "Inventory Reserved",
            description: "Stock atomically locked in Inventory Service with TTL.",
            state: "done",
        },
        {
            title: "Checkout Order Created",
            description: "Idempotent order persisted in Checkout Service (PENDING).",
            state: "done",
        },
        {
            title: "Payment Provider Webhook",
            description: isConfirmed
                ? "Signed HMAC-SHA256 PAID webhook verified by backend."
                : isCancelled
                    ? "Payment failed or timed out; compensation triggered."
                    : "Awaiting asynchronous signed payment webhook from provider…",
            state: isConfirmed ? "done" : isCancelled ? "failed" : "active",
        },
        {
            title: isCancelled ? "Order Cancelled & Stock Released" : "Order Confirmed",
            description: isConfirmed
                ? "Reservation confirmed and OrderConfirmed event published to Redpanda."
                : isCancelled
                    ? "Compensation released reserved units back to available stock."
                    : "Finalizing reservation confirmation once payment succeeds.",
            state: isConfirmed ? "done" : isCancelled ? "failed" : "upcoming",
        },
    ];

    return (
        <ol className="space-y-4">
            {steps.map((step, index) => (
                <li key={step.title} className="relative flex gap-3.5">
                    {index < steps.length - 1 && (
                        <span
                            className={`absolute left-[11px] top-6 h-[calc(100%-8px)] w-px ${
                                step.state === "done" ? "bg-primary/50" : "bg-border"
                            }`}
                            aria-hidden="true"
                        />
                    )}

                    <div className="mt-0.5 shrink-0">
                        {step.state === "done" && <CheckCircle2 className="h-6 w-6 text-primary" />}
                        {step.state === "active" && (
                            <Loader2 className="h-6 w-6 animate-spin text-amber-500" />
                        )}
                        {step.state === "failed" && <XCircle className="h-6 w-6 text-destructive" />}
                        {step.state === "upcoming" && (
                            <Clock className="h-6 w-6 text-muted-foreground/50" />
                        )}
                    </div>

                    <div className="space-y-0.5 pb-1">
                        <p className="text-sm font-semibold text-foreground">{step.title}</p>
                        <p className="text-xs text-muted-foreground">{step.description}</p>
                    </div>
                </li>
            ))}
        </ol>
    );
}