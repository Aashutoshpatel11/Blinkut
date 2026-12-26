"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FlaskConical, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { seedEvalStock } from "@/lib/api";
import { useAppStore } from "@/store/app-store";

export function DemoSessionDialog() {
    const queryClient = useQueryClient();
    const { selectedStoreId, users, activeUser, setEvalUsers, setActiveUserById } = useAppStore();
    const [open, setOpen] = useState(false);
    const [productId, setProductId] = useState("prod-1");
    const [stock, setStock] = useState("5");
    const [userCount, setUserCount] = useState("3");
    const [loading, setLoading] = useState(false);

    async function handleSeed() {
        setLoading(true);
        try {
            const res = await seedEvalStock({
                store_id: selectedStoreId,
                product_id: productId.trim() || "prod-1",
                stock: Math.max(0, Number.parseInt(stock, 10) || 0),
                users: Math.max(1, Number.parseInt(userCount, 10) || 2),
            });
            setEvalUsers(res.users);
            // Wait briefly for outbox -> Redpanda -> catalog-service sync
            setTimeout(() => {
                queryClient.invalidateQueries({ queryKey: ["catalog", selectedStoreId] });
            }, 700);
            toast.success(`Seeded ${stock} units of ${productId} at ${selectedStoreId}`);
            setOpen(false);
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "Failed to seed stock");
        } finally {
            setLoading(false);
        }
    }

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger
                render={
                    <Button
                        variant={activeUser ? "outline" : "default"}
                        size="sm"
                        className="gap-1.5 rounded-full"
                    />
                }
            >
                {activeUser ? <UserCheck className="h-3.5 w-3.5" /> : <FlaskConical className="h-3.5 w-3.5" />}
                <span className="max-w-[96px] truncate text-xs">
                  {activeUser ? activeUser.id : "Demo Setup"}
                </span>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Demo Session & Stock Seeder</DialogTitle>
                    <DialogDescription>
                        Calls <code className="text-xs">POST /api/eval/setup</code> to seed real inventory at{" "}
                        <strong>{selectedStoreId}</strong> and issue signed JWTs for multi-user contention demos.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4 pt-2">
                    <div className="grid grid-cols-3 gap-3">
                        <div className="space-y-1.5">
                            <Label htmlFor="seed-prod">Product ID</Label>
                            <Input id="seed-prod" value={productId} onChange={(e) => setProductId(e.target.value)} />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="seed-stock">Stock</Label>
                            <Input
                                id="seed-stock"
                                type="number"
                                min={0}
                                value={stock}
                                onChange={(e) => setStock(e.target.value)}
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="seed-users">Users</Label>
                            <Input
                                id="seed-users"
                                type="number"
                                min={1}
                                max={20}
                                value={userCount}
                                onChange={(e) => setUserCount(e.target.value)}
                            />
                        </div>
                    </div>

                    <Button onClick={handleSeed} disabled={loading} className="w-full">
                        {loading ? "Seeding..." : "Seed Stock & Generate User Tokens"}
                    </Button>

                    {users.length > 0 && (
                        <div className="space-y-2 border-t border-border pt-3">
                            <Label className="text-xs text-muted-foreground">
                                Switch Active Customer (test competing users)
                            </Label>
                            <div className="flex flex-wrap gap-2">
                                {users.map((u) => (
                                    <Button
                                        key={u.id}
                                        type="button"
                                        size="sm"
                                        variant={activeUser?.id === u.id ? "default" : "outline"}
                                        onClick={() => {
                                            setActiveUserById(u.id);
                                            toast.info(`Switched active session to ${u.id}`);
                                        }}
                                    >
                                        {u.id}
                                    </Button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}