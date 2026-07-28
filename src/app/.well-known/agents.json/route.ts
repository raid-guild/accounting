import { NextResponse } from "next/server";

import { getAgentsDiscovery } from "@/lib/machine-api/discovery";

export function GET() {
  return NextResponse.json(getAgentsDiscovery());
}
