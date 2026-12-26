"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle2, Flame, PackageX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { useReserve } from "@/hooks/use-reserve";
import { formatINR, getProductPresentation } from "@/lib/product-metadata";
import type { CatalogProduct } from "@/types/api";

export function ProductCard({ product }: { product: CatalogProduct }) {
    const reserveMutation = useReserve();
    const meta = getProductPresentation(product.productId, product.name);
    const discountPct = Math.round(((meta.mrp - meta.flashPrice) / meta.mrp) * 100);
    const isOutOfStock = product.availableStock <= 0;

    return (
        <Card className="group flex flex-col overflow-hidden border-border bg-card transition-shadow hover:shadow-md">
            <Link href={`/products/${encodeURIComponent(product.productId)}`} className="relative block aspect-[4/3] overflow-hidden bg-muted">
                <img
                    src={meta.imageUrl}
                    alt={meta.displayName}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <div className="absolute left-3 top-3 flex gap-1.5">
                    {product.isFlash && (
                        <Badge className="gap-1 bg-primary text-primary-foreground">
                            <Flame className="h-3 w-3" /> {discountPct}% OFF
                        </Badge>
                    )}
                </div>
                <div className="absolute right-3 top-3">
                    {isOutOfStock ? (
                        <Badge variant="destructive" className="gap-1">
                            <PackageX className="h-3 w-3" /> Sold Out
                        </Badge>
                    ) : (
                        <Badge variant="secondary" className="border border-border bg-card/90 text-foreground">
                            {product.availableStock} left
                        </Badge>
                    )}
                </div>
            </Link>

            <CardContent className="flex flex-1 flex-col gap-1.5 p-4">
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          {meta.category} • {meta.unit}
        </span>
                <Link
                    href={`/products/${encodeURIComponent(product.productId)}`}
                    className="line-clamp-2 text-sm font-semibold text-foreground hover:text-primary"
                >
                    {meta.displayName}
                </Link>
                <div className="mt-auto flex items-baseline gap-2 pt-2">
                    <span className="text-lg font-bold text-foreground">{formatINR(meta.flashPrice)}</span>
                    <span className="text-xs text-muted-foreground line-through">{formatINR(meta.mrp)}</span>
                </div>
            </CardContent>

            <CardFooter className="flex gap-2 border-t border-border/60 p-4 pt-3">
                <Button
                    size="sm"
                    className="flex-1"
                    disabled={isOutOfStock || reserveMutation.isPending}
                    onClick={() =>
                        reserveMutation.mutate({
                            storeId: product.storeId,
                            productId: product.productId,
                            productName: meta.displayName,
                            qty: 1,
                        })
                    }
                >
                    {reserveMutation.isPending ? (
                        "Reserving..."
                    ) : isOutOfStock ? (
                        "Sold Out"
                    ) : (
                        <>
                            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Reserve
                        </>
                    )}
                </Button>
                <Button
                    size="sm"
                    variant="outline"
                    nativeButton={false}
                    render={
                        <Link
                            href={`/products/${encodeURIComponent(product.productId)}`}
                            aria-label="View details"
                        />
                    }
                >
                    <ArrowRight className="h-4 w-4" />
                </Button>
            </CardFooter>
        </Card>
    );
}