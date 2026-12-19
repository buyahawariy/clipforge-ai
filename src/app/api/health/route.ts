import { NextResponse } from "next/server";
import { getServerSetupStatus } from "@/lib/config";

export const dynamic = "force-dynamic";

export async function GET() {
  const status = getServerSetupStatus();
  return NextResponse.json({
    ok: true,
    service: "clipforge-ai-web",
    timestamp: new Date().toISOString(),
    setup: status,
  });
}
