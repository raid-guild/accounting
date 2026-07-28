import assert from "node:assert/strict";
import test from "node:test";

import { getAgentsDiscovery } from "../../../src/lib/machine-api/discovery.ts";

const TEST_ENV = {
  RG_DELEGATION_REGISTRY_ADDRESS:
    "0x0000000000000000000000000000000000000001",
  RG_DELEGATION_REGISTRY_CHAIN_ID: "84532",
  RG_DELEGATION_REGISTRY_RPC_URL: "http://127.0.0.1:8545",
  X402_ACCOUNTING_CHAIN_ID: "84532",
  X402_ACCOUNTING_ENDPOINT_PRICE: "0.02",
  X402_ACCOUNTING_PAY_TO_ADDRESS:
    "0x0000000000000000000000000000000000000002",
  X402_FACILITATOR_URL: "https://x402.org/facilitator",
};

test("publishes report and Hat Steward capabilities at one universal price", async () => {
  const previous = new Map(
    Object.keys(TEST_ENV).map((key) => [key, process.env[key]]),
  );

  Object.assign(process.env, TEST_ENV);

  try {
    const body = getAgentsDiscovery();

    assert.equal(body.capabilities.length, 2);
    assert.deepEqual(
      body.capabilities.map((capability) => capability.auth.payment.price),
      ["0.02", "0.02"],
    );

    const hatStewards = body.capabilities.find(
      (capability) =>
        capability.id === "raidguild.accounting.hat-stewards",
    );

    assert.ok(hatStewards);
    assert.equal(
      hatStewards.endpointTemplate,
      "/api/machine/hat-stewards",
    );
    assert.equal(hatStewards.schemaVersion, "hat-stewards-v1");
    assert.equal(
      hatStewards.responseSchema,
      "/docs/hat-stewards-v1.schema.json",
    );
    assert.equal(hatStewards.scope, "active-roles");
    assert.equal(hatStewards.completeness, "complete-or-no-charge");
    assert.equal(
      hatStewards.auth.signature.primaryType,
      "RaidGuildDataRequest",
    );
    assert.deepEqual(
      hatStewards.auth.signature.types.RaidGuildDataRequest.map(
        (field) => field.name,
      ),
      [
        "agent",
        "delegator",
        "method",
        "resource",
        "capabilityId",
        "schemaVersion",
        "nonce",
        "expiresAt",
        "chainId",
      ],
    );
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
});
