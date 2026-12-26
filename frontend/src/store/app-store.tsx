"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { EvalUser, LocalReservation } from "@/types/api";

export interface WaitingRoomContext {
    storeId: string;
    productId: string;
    productName: string;
    qty: number;
    allowFallback?: boolean;
    retryAfterSeconds: number;
    queuePosition?: number;
    reason?: string;
    enteredAtMs: number;
}

interface AppState {
    selectedStoreId: string;
    users: EvalUser[];
    activeUser: EvalUser | null;
    reservations: LocalReservation[];
    waitingRoom: WaitingRoomContext | null;
    setSelectedStoreId: (storeId: string) => void;
    setEvalUsers: (users: EvalUser[]) => void;
    setActiveUserById: (userId: string) => void;
    addReservation: (res: LocalReservation) => void;
    markReservationCheckedOut: (reservationId: string, orderId: string) => void;
    markReservationExpired: (reservationId: string) => void;
    setWaitingRoom: (ctx: WaitingRoomContext | null) => void;
}

const STORAGE_KEY = "blinkut:app-state:v1";

interface PersistedState {
    selectedStoreId: string;
    users: EvalUser[];
    activeUserId: string | null;
    reservations: LocalReservation[];
}

const AppStoreContext = createContext<AppState | null>(null);

export function AppStoreProvider({ children }: { children: React.ReactNode }) {
    const [selectedStoreId, setSelectedStoreIdState] = useState<string>("store-1");
    const [users, setUsers] = useState<EvalUser[]>([]);
    const [activeUserId, setActiveUserId] = useState<string | null>(null);
    const [reservations, setReservations] = useState<LocalReservation[]>([]);
    const [waitingRoom, setWaitingRoom] = useState<WaitingRoomContext | null>(null);
    const [hydrated, setHydrated] = useState(false);

    useEffect(() => {
        try {
            const raw = window.sessionStorage.getItem(STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as Partial<PersistedState>;
                if (parsed.selectedStoreId) setSelectedStoreIdState(parsed.selectedStoreId);
                if (Array.isArray(parsed.users)) setUsers(parsed.users);
                if (parsed.activeUserId) setActiveUserId(parsed.activeUserId);
                if (Array.isArray(parsed.reservations)) setReservations(parsed.reservations);
            }
        } catch {
            // Ignore corrupt sessionStorage
        } finally {
            setHydrated(true);
        }
    }, []);

    useEffect(() => {
        if (!hydrated) return;
        const payload: PersistedState = {
            selectedStoreId,
            users,
            activeUserId,
            reservations,
        };
        window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    }, [hydrated, selectedStoreId, users, activeUserId, reservations]);

    const setSelectedStoreId = useCallback((storeId: string) => {
        setSelectedStoreIdState(storeId);
    }, []);

    const setEvalUsers = useCallback((newUsers: EvalUser[]) => {
        setUsers(newUsers);
        setActiveUserId((prev) => {
            if (prev && newUsers.some((u) => u.id === prev)) return prev;
            return newUsers[0]?.id ?? null;
        });
    }, []);

    const setActiveUserById = useCallback((userId: string) => {
        setActiveUserId(userId);
    }, []);

    const addReservation = useCallback((res: LocalReservation) => {
        setReservations((prev) => [res, ...prev.filter((r) => r.reservationId !== res.reservationId)]);
    }, []);

    const markReservationCheckedOut = useCallback((reservationId: string, orderId: string) => {
        setReservations((prev) =>
            prev.map((r) =>
                r.reservationId === reservationId ? { ...r, status: "CHECKED_OUT", orderId } : r
            )
        );
    }, []);

    const markReservationExpired = useCallback((reservationId: string) => {
        setReservations((prev) =>
            prev.map((r) =>
                r.reservationId === reservationId && r.status === "RESERVED"
                    ? { ...r, status: "EXPIRED" }
                    : r
            )
        );
    }, []);

    const activeUser = users.find((u) => u.id === activeUserId) ?? users[0] ?? null;

    return (
        <AppStoreContext.Provider
            value={{
                selectedStoreId,
                users,
                activeUser,
                reservations,
                waitingRoom,
                setSelectedStoreId,
                setEvalUsers,
                setActiveUserById,
                addReservation,
                markReservationCheckedOut,
                markReservationExpired,
                setWaitingRoom,
            }}
        >
            {children}
        </AppStoreContext.Provider>
    );
}

export function useAppStore(): AppState {
    const ctx = useContext(AppStoreContext);
    if (!ctx) throw new Error("useAppStore must be used inside AppStoreProvider");
    return ctx;
}