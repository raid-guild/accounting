import { withX402 } from "@x402/next";
import { NextRequest, NextResponse } from "next/server";

import {
  getCompleteHatStewardSnapshot,
  HatStewardSnapshotUnavailableError,
} from "@/lib/hat-stewards/snapshot";
import {
  createHatStewardDeadline,
  HAT_STEWARD_OPERATION_TIMEOUT_MS,
} from "@/lib/hat-stewards/deadline";
import {
  getMachineApiRequestResource,
  verifyMachineCapabilityRequest,
} from "@/lib/machine-api/auth";
import {
  HAT_STEWARDS_CAPABILITY_ID,
  HAT_STEWARDS_SCHEMA_VERSION,
} from "@/lib/machine-api/capabilities";
import { machineApiErrorResponse } from "@/lib/machine-api/errors";
import { checkMachineApiRateLimit } from "@/lib/machine-api/rate-limit";
import { createAccountingX402Server } from "@/lib/machine-api/x402";

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 10;
const X402_TIMEOUT_HEADROOM_MS = 5_000;

function errorResponse(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

async function handler(request: NextRequest, operationTimeoutMs: number) {
  try {
    const payload = (await request.json().catch(() => null)) as {
      auth?: unknown;
    } | null;

    if (!payload || typeof payload.auth !== "object" || !payload.auth) {
      return errorResponse("Machine API auth payload is required.");
    }

    const resource = getMachineApiRequestResource(request.nextUrl);
    const verified = await verifyMachineCapabilityRequest({
      auth: payload.auth,
      beforeConsumeNonce: async ({ agent, delegator }) =>
        checkMachineApiRateLimit({
          key: `${HAT_STEWARDS_CAPABILITY_ID}:${delegator}:${agent}`,
          maxRequests: RATE_LIMIT_MAX_REQUESTS,
          windowMs: RATE_LIMIT_WINDOW_MS,
        }),
      capabilityId: HAT_STEWARDS_CAPABILITY_ID,
      method: request.method,
      resource,
      schemaVersion: HAT_STEWARDS_SCHEMA_VERSION,
    });

    return NextResponse.json(
      await getCompleteHatStewardSnapshot({
        agent: verified.agent,
        delegatedBy: verified.delegator,
      }, createHatStewardDeadline(operationTimeoutMs)),
    );
  } catch (error) {
    if (error instanceof HatStewardSnapshotUnavailableError) {
      return NextResponse.json(
        {
          error: {
            code: "HAT_STEWARD_SNAPSHOT_UNAVAILABLE",
            message: error.message,
            retryable: true,
            unavailableSources: error.unavailableSources,
          },
        },
        {
          headers: { "retry-after": "60" },
          status: 503,
        },
      );
    }

    return machineApiErrorResponse(
      error,
      "Hat Steward machine API request failed.",
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const { config, server } = createAccountingX402Server();
    const operationTimeoutMs = Math.max(
      1,
      Math.min(
        HAT_STEWARD_OPERATION_TIMEOUT_MS,
        config.maxTimeoutSeconds * 1_000 - X402_TIMEOUT_HEADROOM_MS,
      ),
    );
    const paidHandler = withX402<unknown>(
      (request) => handler(request, operationTimeoutMs),
      {
        accepts: {
          maxTimeoutSeconds: config.maxTimeoutSeconds,
          network: config.network,
          payTo: config.payTo,
          price: config.price,
          scheme: "exact",
        },
        description: "Access complete active RaidGuild Hat Steward data",
      },
      server,
    );

    return await paidHandler(request);
  } catch (error) {
    return machineApiErrorResponse(
      error,
      "Hat Steward machine API request failed.",
    );
  }
}
