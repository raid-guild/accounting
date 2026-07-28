import assert from "node:assert/strict";
import test from "node:test";

import { privateKeyToAccount } from "viem/accounts";

import {
  getMachineApiRequestResource,
  MachineApiAuthError,
  RAIDGUILD_DATA_REQUEST_TYPES,
  verifyMachineCapabilityRequest,
} from "../../../src/lib/machine-api/auth.ts";

const registryAddress =
  "0x0000000000000000000000000000000000000001";
const delegator = "0x0000000000000000000000000000000000000002";
const chainId = 84532;
const capabilityId = "raidguild.accounting.hat-stewards";
const schemaVersion = "hat-stewards-v1";
const resource = "/api/machine/hat-stewards";
const account = privateKeyToAccount(
  "0x0000000000000000000000000000000000000000000000000000000000000001",
);

test("uses only the pathname as the signed request resource", () => {
  assert.equal(
    getMachineApiRequestResource(
      new URL(
        "https://accounting.example/api/machine/hat-stewards?format=json",
      ),
    ),
    resource,
  );
});

function withRegistryEnvironment(callback) {
  const previous = {
    address: process.env.RG_DELEGATION_REGISTRY_ADDRESS,
    chainId: process.env.RG_DELEGATION_REGISTRY_CHAIN_ID,
    rpcUrl: process.env.RG_DELEGATION_REGISTRY_RPC_URL,
  };

  process.env.RG_DELEGATION_REGISTRY_ADDRESS = registryAddress;
  process.env.RG_DELEGATION_REGISTRY_CHAIN_ID = String(chainId);
  process.env.RG_DELEGATION_REGISTRY_RPC_URL = "http://127.0.0.1:8545";

  return Promise.resolve(callback()).finally(() => {
    if (previous.address === undefined) {
      delete process.env.RG_DELEGATION_REGISTRY_ADDRESS;
    } else {
      process.env.RG_DELEGATION_REGISTRY_ADDRESS = previous.address;
    }

    if (previous.chainId === undefined) {
      delete process.env.RG_DELEGATION_REGISTRY_CHAIN_ID;
    } else {
      process.env.RG_DELEGATION_REGISTRY_CHAIN_ID = previous.chainId;
    }

    if (previous.rpcUrl === undefined) {
      delete process.env.RG_DELEGATION_REGISTRY_RPC_URL;
    } else {
      process.env.RG_DELEGATION_REGISTRY_RPC_URL = previous.rpcUrl;
    }
  });
}

test("verifies the generic capability signature and consumes its nonce", () =>
  withRegistryEnvironment(async () => {
    const now = 1_785_264_000;
    const expiresAt = now + 120;
    const nonce = "hat-stewards-request-1";
    const signature = await account.signTypedData({
      domain: {
        chainId,
        name: "RaidGuild Machine API",
        verifyingContract: registryAddress,
        version: "1",
      },
      message: {
        agent: account.address,
        capabilityId,
        chainId: BigInt(chainId),
        delegator,
        expiresAt: BigInt(expiresAt),
        method: "POST",
        nonce,
        resource,
        schemaVersion,
      },
      primaryType: "RaidGuildDataRequest",
      types: RAIDGUILD_DATA_REQUEST_TYPES,
    });
    const consumed = [];
    const events = [];
    const result = await verifyMachineCapabilityRequest({
      auth: {
        agent: account.address,
        delegator,
        expiresAt,
        nonce,
        signature,
      },
      beforeConsumeNonce: async ({
        agent,
        delegator: verifiedDelegator,
      }) => {
        events.push("admission");
        assert.equal(agent, account.address);
        assert.equal(verifiedDelegator, delegator);
      },
      capabilityId,
      dependencies: {
        consumeNonce: async (input) => {
          events.push("nonce");
          consumed.push(input);
        },
        getDelegator: async () => delegator,
        hasShares: async () => true,
        nowSeconds: () => now,
      },
      method: "POST",
      resource,
      schemaVersion,
    });

    assert.equal(result.agent, account.address);
    assert.equal(result.delegator, delegator);
    assert.equal(result.nonce, nonce);
    assert.deepEqual(events, ["admission", "nonce"]);
    assert.equal(consumed.length, 1);
    assert.deepEqual(consumed[0], {
      agentAddress: account.address,
      delegatorAddress: delegator,
      expiresAt: new Date(expiresAt * 1000),
      nonce,
      requestScope: capabilityId,
    });
  }));

test("rejects unbounded or unsafe nonces before verification", () =>
  withRegistryEnvironment(async () => {
    await assert.rejects(
      () =>
        verifyMachineCapabilityRequest({
          auth: {
            agent: account.address,
            delegator,
            expiresAt: 1_785_264_120,
            nonce: "x".repeat(129),
            signature: `0x${"00".repeat(65)}`,
          },
          capabilityId,
          dependencies: {
            nowSeconds: () => 1_785_264_000,
          },
          method: "POST",
          resource,
          schemaVersion,
        }),
      (error) => {
        assert.ok(error instanceof MachineApiAuthError);
        assert.equal(error.status, 400);
        assert.match(error.message, /nonce must be 1-128/);
        return true;
      },
    );
  }));

test("does not persist a nonce when admission rejects the request", () =>
  withRegistryEnvironment(async () => {
    const now = 1_785_264_000;
    const expiresAt = now + 120;
    const nonce = "rate-limited-request";
    const signature = await account.signTypedData({
      domain: {
        chainId,
        name: "RaidGuild Machine API",
        verifyingContract: registryAddress,
        version: "1",
      },
      message: {
        agent: account.address,
        capabilityId,
        chainId: BigInt(chainId),
        delegator,
        expiresAt: BigInt(expiresAt),
        method: "POST",
        nonce,
        resource,
        schemaVersion,
      },
      primaryType: "RaidGuildDataRequest",
      types: RAIDGUILD_DATA_REQUEST_TYPES,
    });
    let consumed = false;

    await assert.rejects(
      () =>
        verifyMachineCapabilityRequest({
          auth: {
            agent: account.address,
            delegator,
            expiresAt,
            nonce,
            signature,
          },
          beforeConsumeNonce: async () => {
            throw new Error("rate limited");
          },
          capabilityId,
          dependencies: {
            consumeNonce: async () => {
              consumed = true;
            },
            getDelegator: async () => delegator,
            hasShares: async () => true,
            nowSeconds: () => now,
          },
          method: "POST",
          resource,
          schemaVersion,
        }),
      /rate limited/,
    );
    assert.equal(consumed, false);
  }));

test("rejects authorizations more than five minutes in the future", () =>
  withRegistryEnvironment(async () => {
    const now = 1_785_264_000;

    await assert.rejects(
      () =>
        verifyMachineCapabilityRequest({
          auth: {
            agent: account.address,
            delegator,
            expiresAt: now + 301,
            nonce: "long-lived-request",
            signature: `0x${"00".repeat(65)}`,
          },
          capabilityId,
          dependencies: {
            nowSeconds: () => now,
          },
          method: "POST",
          resource,
          schemaVersion,
        }),
      (error) => {
        assert.ok(error instanceof MachineApiAuthError);
        assert.equal(error.status, 400);
        assert.match(error.message, /within 300 seconds/);
        return true;
      },
    );
  }));
