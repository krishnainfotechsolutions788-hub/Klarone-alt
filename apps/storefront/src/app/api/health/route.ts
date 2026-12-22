import { NextResponse } from "next/server";
import { isMedusaConfigured } from "@/lib/medusa";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "klarone-storefront",
    medusaConfigured: isMedusaConfigured(),
    timestamp: new Date().toISOString(),
  });
}
