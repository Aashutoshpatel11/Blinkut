"use client";

import { useEffect, useState } from "react";
import { Timer } from "lucide-react";

const INITIAL_SECONDS = Number(process.env.NEXT_PUBLIC_FLASH_SALE_DURATION_SECONDS || "3600");

export function CountdownTimer() {
    const [secondsLeft, setSecondsLeft] = useState(INITIAL_SECONDS);

    useEffect(() => {
        const interval = setInterval(() => {
            setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
        }, 1000);
        return () => clearInterval(interval);
    }, []);

    const hrs = String(Math.floor(secondsLeft / 3600)).padStart(2, "0");
    const mins = String(Math.floor((secondsLeft % 3600) / 60)).padStart(2, "0");
    const secs = String(secondsLeft % 60).padStart(2, "0");

    return (
        <div className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-medium tabular-nums">
            <Timer className="h-4 w-4 text-primary" />
            <span className="text-xs text-muted-foreground">Ends in</span>
            <span className="font-semibold text-foreground">
        {hrs}:{mins}:{secs}
      </span>
        </div>
    );
}