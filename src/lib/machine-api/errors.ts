import "server-only";

import { NextResponse } from "next/server";

import { MachineApiAuthError } from "@/lib/machine-api/auth";
import { MachineApiNonceError } from "@/lib/machine-api/nonces";
import { MachineApiRateLimitError } from "@/lib/machine-api/rate-limit";

export function machineApiErrorResponse(
  error: unknown,
  fallbackMessage = "Machine API request failed.",
) {
  if (error instanceof MachineApiAuthError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }

  if (error instanceof MachineApiNonceError) {
    return NextResponse.json({ error: error.message }, { status: 409 });
  }

  if (error instanceof MachineApiRateLimitError) {
    return NextResponse.json({ error: error.message }, { status: 429 });
  }

  if (error instanceof Error) {
    console.error(fallbackMessage, error);
  }

  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}
