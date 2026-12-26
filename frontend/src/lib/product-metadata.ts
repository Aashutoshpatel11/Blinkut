import type { StoreOption } from "@/types/api";

export interface ProductPresentation {
    displayName: string;
    category: "Electronics" | "Groceries" | "Festive Hampers" | "Beverages";
    mrp: number;
    flashPrice: number;
    unit: string;
    description: string;
    imageUrl: string;
}

export const DARK_STORES: StoreOption[] = [
    { id: "store-1", name: "Dark Store Sector 18", area: "Noida Sector 18", etaMinutes: 9 },
    { id: "store-2", name: "Dark Store Sector 62", area: "Noida Sector 62", etaMinutes: 11 },
    { id: "store-3", name: "Dark Store Indirapuram", area: "Indirapuram", etaMinutes: 14 },
    { id: "store-4", name: "Dark Store Gurugram", area: "Cyber City", etaMinutes: 18 },
];

const METADATA_MAP: Record<string, ProductPresentation> = {
    "prod-1": {
        displayName: "Apple AirPods Pro (2nd Gen) Festive Drop",
        category: "Electronics",
        mrp: 24900,
        flashPrice: 17999,
        unit: "1 Unit",
        description: "Active Noise Cancellation with MagSafe USB-C charging case. Festival 8 PM limited-stock drop.",
        imageUrl: "https://images.unsplash.com/photo-1606220588913-b3aacb4d2f46?auto=format&fit=crop&w=640&q=80",
    },
    "prod-2": {
        displayName: "Royal Dry Fruit & Saffron Diwali Hamper",
        category: "Festive Hampers",
        mrp: 2499,
        flashPrice: 1299,
        unit: "750 g Box",
        description: "Handpicked Kashmiri almonds, Iranian pistachios, and saffron gift box delivered in 10 minutes.",
        imageUrl: "https://images.unsplash.com/photo-1596040033229-a9821ebd058d?auto=format&fit=crop&w=640&q=80",
    },
    "prod-3": {
        displayName: "Sony WH-1000XM5 Wireless Headphones",
        category: "Electronics",
        mrp: 34990,
        flashPrice: 24499,
        unit: "1 Unit",
        description: "Industry-leading noise cancellation with 30-hour battery life and multipoint Bluetooth.",
        imageUrl: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=640&q=80",
    },
    "flash-prod-1": {
        displayName: "Artisanal Cold Brew Festival Pack",
        category: "Beverages",
        mrp: 899,
        flashPrice: 449,
        unit: "Pack of 6",
        description: "Small-batch Arabica cold brew bottles chilled and dispatched from your nearest dark store.",
        imageUrl: "https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=640&q=80",
    },
};

export function getProductPresentation(productId: string, backendName?: string): ProductPresentation {
    const known = METADATA_MAP[productId];
    if (known) return known;

    return {
        displayName: backendName || `Festival Flash Deal (${productId})`,
        category: "Festive Hampers",
        mrp: 1999,
        flashPrice: 999,
        unit: "1 Pack",
        description: "Limited-quantity festival flash-sale item backed by atomic zero-oversell inventory.",
        imageUrl: "https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?auto=format&fit=crop&w=640&q=80",
    };
}

export function formatINR(amount: number): string {
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0,
    }).format(amount);
}