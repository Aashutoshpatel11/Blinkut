"use client";

import { useState } from "react";
import { AlertCircle, MapPin, RefreshCw, ShieldCheck, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { CountdownTimer } from "@/components/flash-sale/countdown-timer";
import { ProductCard } from "@/components/flash-sale/product-card";
import { useCatalog } from "@/hooks/use-catalog";
import { DARK_STORES, getProductPresentation } from "@/lib/product-metadata";
import { useAppStore } from "@/store/app-store";

const CATEGORIES = ["All", "Electronics", "Festive Hampers", "Beverages", "Groceries"] as const;

export default function FlashSaleHomePage() {
  const { selectedStoreId, setSelectedStoreId } = useAppStore();
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const { data: products, isLoading, isError, error, refetch, isFetching } = useCatalog(selectedStoreId);

  const currentStore = DARK_STORES.find((s) => s.id === selectedStoreId) ?? DARK_STORES[0];

  const filteredProducts = (products ?? []).filter((p) => {
    if (selectedCategory === "All") return true;
    return getProductPresentation(p.productId, p.name).category === selectedCategory;
  });

  return (
      <div className="space-y-6">
        {/* Festival Flash Sale Hero */}
        <section className="rounded-xl border border-border bg-card p-6 shadow-xs sm:p-8">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="gap-1 bg-accent text-accent-foreground hover:bg-accent">
                  <Sparkles className="h-3 w-3" /> 8 PM Festival Flash Drop
                </Badge>
                <Badge variant="outline" className="gap-1 text-xs text-muted-foreground">
                  <ShieldCheck className="h-3 w-3 text-primary" /> Zero-Oversell Atomic Stock
                </Badge>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                Limited-stock festive deals, delivered in {currentStore.etaMinutes} mins.
              </h1>
              <p className="max-w-xl text-sm text-muted-foreground">
                Live inventory synced from <strong>{currentStore.name}</strong> ({currentStore.area}) via
                CQRS read model. Reserve items to lock stock for 5 minutes while you check out.
              </p>
            </div>
            <div className="flex flex-col items-start gap-3 md:items-end">
              <CountdownTimer />
              <div className="flex items-center gap-2 md:hidden">
                <MapPin className="h-4 w-4 text-primary" />
                <Select
                    value={selectedStoreId}
                    onValueChange={(value) => {
                      if (value !== null) {
                        setSelectedStoreId(value);
                      }
                    }}
                >
                  <SelectTrigger className="h-8 w-[200px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DARK_STORES.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name} ({s.etaMinutes}m)
                        </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        </section>

        {/* Category Filter + Sync Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((cat) => (
                <Button
                    key={cat}
                    size="sm"
                    variant={selectedCategory === cat ? "default" : "outline"}
                    className="rounded-full text-xs"
                    onClick={() => setSelectedCategory(cat)}
                >
                  {cat}
                </Button>
            ))}
          </div>
          <Button
              size="sm"
              variant="ghost"
              onClick={() => refetch()}
              disabled={isFetching}
              className="gap-1.5 text-xs text-muted-foreground"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            Sync Catalog
          </Button>
        </div>

        {/* Product Grid States */}
        {isLoading ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }).map((_, idx) => (
                  <Card key={idx} className="overflow-hidden border-border">
                    <Skeleton className="aspect-[4/3] w-full" />
                    <CardContent className="space-y-2 p-4">
                      <Skeleton className="h-3 w-24" />
                      <Skeleton className="h-5 w-4/5" />
                      <Skeleton className="h-9 w-full" />
                    </CardContent>
                  </Card>
              ))}
            </div>
        ) : isError ? (
            <Card className="border-destructive/40 bg-card">
              <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
                <AlertCircle className="h-8 w-8 text-destructive" />
                <div className="space-y-1">
                  <p className="font-semibold text-foreground">Catalog Service Unavailable</p>
                  <p className="text-sm text-muted-foreground">
                    {error instanceof Error ? error.message : "Could not load products for this store."}
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => refetch()}>
                  Retry
                </Button>
              </CardContent>
            </Card>
        ) : filteredProducts.length === 0 ? (
            <Card className="border-border bg-card">
              <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
                <p className="font-semibold text-foreground">
                  No flash-sale products seeded at {currentStore.name} yet.
                </p>
                <p className="max-w-md text-sm text-muted-foreground">
                  Click <strong>Demo Setup</strong> in the top bar to seed stock via{" "}
                  <code>POST /api/eval/setup</code> and watch it sync here in real time.
                </p>
              </CardContent>
            </Card>
        ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredProducts.map((product) => (
                  <ProductCard key={`${product.storeId}-${product.productId}`} product={product} />
              ))}
            </div>
        )}
      </div>
  );
}