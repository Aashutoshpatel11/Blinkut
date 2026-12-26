"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Clock, MapPin, ShoppingBag, Zap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { DARK_STORES } from "@/lib/product-metadata";
import { useAppStore } from "@/store/app-store";
import { DemoSessionDialog } from "./demo-session-dialog";
import { ThemeToggle } from "./theme-toggle";

export function Navbar() {
    const pathname = usePathname();
    const { selectedStoreId, setSelectedStoreId, reservations, waitingRoom } = useAppStore();

    const activeReservationCount = reservations.filter((r) => r.status === "RESERVED").length;

    return (
        <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/80">
            <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
                <div className="flex items-center gap-4">
                    <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Zap className="h-4 w-4" />
            </span>
                        <span className="text-lg">Blinkut</span>
                        <Badge variant="secondary" className="hidden text-[10px] font-medium sm:inline-flex">
                            FLASH
                        </Badge>
                    </Link>

                    <div className="hidden items-center gap-1.5 md:flex">
                        <MapPin className="h-3.5 w-3.5 text-primary" />
                        <Select
                            value={selectedStoreId}
                            onValueChange={(value) => {
                                if (value !== null) {
                                    setSelectedStoreId(value);
                                }
                            }}
                        >
                            <SelectTrigger className="h-8 w-[195px] border-border bg-background text-xs">
                                <SelectValue placeholder="Select dark store" />
                            </SelectTrigger>
                            <SelectContent>
                                {DARK_STORES.map((store) => (
                                    <SelectItem key={store.id} value={store.id}>
                                        {store.name} ({store.etaMinutes}m)
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                <nav className="flex items-center gap-1.5 sm:gap-2">
                    {waitingRoom && (
                        <Link
                            href="/waiting-room"
                            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                                pathname === "/waiting-room"
                                    ? "bg-accent text-accent-foreground"
                                    : "text-muted-foreground hover:bg-muted"
                            }`}
                        >
                            <Clock className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Waiting Room</span>
                        </Link>
                    )}

                    <Link
                        href="/cart"
                        className={`relative inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                            pathname === "/cart"
                                ? "bg-accent text-accent-foreground"
                                : "text-foreground hover:bg-muted"
                        }`}
                    >
                        <ShoppingBag className="h-4 w-4" />
                        <span className="hidden sm:inline">Cart</span>
                        {activeReservationCount > 0 && (
                            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">
                {activeReservationCount}
              </span>
                        )}
                    </Link>

                    <DemoSessionDialog />
                    <ThemeToggle />
                </nav>
            </div>
        </header>
    );
}