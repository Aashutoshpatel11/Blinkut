"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";

interface ExpiryTimerProps {
    expiresAtMs: number;
    isActive: boolean;
    onExpire?: () => void;
}

export function ExpiryTimer({ expiresAtMs, isActive, onExpire }: ExpiryTimerProps) {
    const [remainingSec, setRemainingSec] = useState<number>(() =>
        Math.max(0, Math.floor((expiresAtMs - Date.now()) / 1000))
    );

    useEffect(() => {
        if (!isActive) return;

        const tick = () => {
            const next = Math.max(0, Math.floor((expiresAtMs - Date.now()) / 1000));
            setRemainingSec(next);
            if (next === 0 && onExpire) {
                onExpire();
            }
        };

        tick();
        const id = setInterval(tick, 1000);
        return () => clearInterval(id);
    }, [expiresAtMs, isActive, onExpire]);

    const mins = String(Math.floor(remainingSec / 60)).padStart(2, "0");
    const secs = String(remainingSec % 60).padStart(2, "0");
    const isUrgent = remainingSec > 0 && remainingSec <= 60;

    return (
        <span
            className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium tabular-nums ${
                remainingSec === 0
                    ? "bg-destructive/10 text-destructive"
                    : isUrgent
                        ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                        : "bg-accent text-accent-foreground"
            }`}
        >
      <Clock className="h-3 w-3" />
            {remainingSec === 0 ? "Expired" : `${mins}:${secs} left`}
    </span>
    );
}