import "server-only";

import { getAddress, isAddress, verifyTypedData } from "viem";

import { hasDaoShares } from "@/lib/auth/permissions";
import { consumeMachineApiNonce } from "@/lib/machine-api/nonces";
import {
  getDelegationRegistryConfig,
  getRegistryDelegator,
} from "@/lib/machine-api/registry";
import {
  isMachineReportSlice,
  type MachineReportSlice,
} from "@/lib/machine-api/report-slices";

export type MachineApiAuthPayload = {
  agent?: unknown;
  delegator?: unknown;
  expiresAt?: unknown;
  nonce?: unknown;
  signature?: unknown;
};

export type VerifiedMachineApiRequest = {
  agent: `0x${string}`;
  delegator: `0x${string}`;
  expiresAt: Date;
  nonce: string;
  reportSlice: MachineReportSlice;
};

export type VerifiedMachineCapabilityRequest = Omit<
  VerifiedMachineApiRequest,
  "reportSlice"
>;

export type MachineCapabilityAuthDependencies = {
  consumeNonce?: typeof consumeMachineApiNonce;
  getDelegator?: typeof getRegistryDelegator;
  hasShares?: typeof hasDaoShares;
  nowSeconds?: () => number;
  verifySignature?: typeof verifyTypedData;
};

export class MachineApiAuthError extends Error {
  status: number;

  constructor(
    message: string,
    status = 401,
  ) {
    super(message);
    this.status = status;
    this.name = "MachineApiAuthError";
  }
}

export function getMachineApiRequestResource(
  requestUrl: Pick<URL, "pathname">,
) {
  return requestUrl.pathname;
}

const ACCOUNTING_DATA_REQUEST_TYPES = {
  AccountingDataRequest: [
    { name: "agent", type: "address" },
    { name: "delegator", type: "address" },
    { name: "method", type: "string" },
    { name: "resource", type: "string" },
    { name: "quarterId", type: "string" },
    { name: "reportSlice", type: "string" },
    { name: "nonce", type: "string" },
    { name: "expiresAt", type: "uint256" },
    { name: "chainId", type: "uint256" },
  ],
} as const;

const RAIDGUILD_DATA_REQUEST_TYPES = {
  RaidGuildDataRequest: [
    { name: "agent", type: "address" },
    { name: "delegator", type: "address" },
    { name: "method", type: "string" },
    { name: "resource", type: "string" },
    { name: "capabilityId", type: "string" },
    { name: "schemaVersion", type: "string" },
    { name: "nonce", type: "string" },
    { name: "expiresAt", type: "uint256" },
    { name: "chainId", type: "uint256" },
  ],
} as const;

function requireString(value: unknown, field: string) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new MachineApiAuthError(`${field} is required.`, 400);
  }

  return value.trim();
}

function normalizeAddress(value: unknown, field: string) {
  const address = requireString(value, field);

  if (!isAddress(address)) {
    throw new MachineApiAuthError(`${field} must be a valid EVM address.`, 400);
  }

  return getAddress(address);
}

function parseExpiry(
  value: unknown,
  maxFutureSeconds?: number,
  nowSeconds = Math.floor(Date.now() / 1000),
) {
  const expiresAt = Number(value);

  if (!Number.isInteger(expiresAt) || expiresAt <= 0) {
    throw new MachineApiAuthError("expiresAt must be a Unix timestamp.", 400);
  }

  if (expiresAt <= nowSeconds) {
    throw new MachineApiAuthError("Machine API request has expired.", 401);
  }

  if (
    maxFutureSeconds &&
    expiresAt > nowSeconds + maxFutureSeconds
  ) {
    throw new MachineApiAuthError(
      `expiresAt must be within ${maxFutureSeconds} seconds.`,
      400,
    );
  }

  return {
    date: new Date(expiresAt * 1000),
    timestamp: BigInt(expiresAt),
  };
}

function parseSignature(value: unknown) {
  const signature = requireString(value, "signature");

  if (!/^0x[0-9a-fA-F]{130}$/.test(signature)) {
    throw new MachineApiAuthError(
      "signature must be a 65-byte hex EVM signature.",
      400,
    );
  }

  return signature as `0x${string}`;
}

function parseNonce(value: unknown) {
  const nonce = requireString(value, "nonce");

  if (!/^[A-Za-z0-9._:-]{1,128}$/.test(nonce)) {
    throw new MachineApiAuthError(
      "nonce must be 1-128 ASCII letters, numbers, dots, underscores, colons, or hyphens.",
      400,
    );
  }

  return nonce;
}

export async function verifyMachineApiRequest({
  auth,
  method,
  quarterId,
  reportSlice,
  resource,
}: {
  auth: MachineApiAuthPayload;
  method: string;
  quarterId: string;
  reportSlice: unknown;
  resource: string;
}): Promise<VerifiedMachineApiRequest> {
  if (!isMachineReportSlice(reportSlice)) {
    throw new MachineApiAuthError("Unsupported report slice.", 400);
  }

  const registryConfig = getDelegationRegistryConfig();
  const agent = normalizeAddress(auth.agent, "agent");
  const delegator = normalizeAddress(auth.delegator, "delegator");
  const nonce = parseNonce(auth.nonce);
  const signature = parseSignature(auth.signature);
  const expiresAt = parseExpiry(auth.expiresAt);

  const validSignature = await verifyTypedData({
    address: agent,
    domain: {
      chainId: registryConfig.chainId,
      name: "RaidGuild Member API Demo",
      verifyingContract: registryConfig.address,
      version: "1",
    },
    message: {
      agent,
      chainId: BigInt(registryConfig.chainId),
      delegator,
      expiresAt: expiresAt.timestamp,
      method,
      nonce,
      quarterId,
      reportSlice,
      resource,
    },
    primaryType: "AccountingDataRequest",
    signature,
    types: ACCOUNTING_DATA_REQUEST_TYPES,
  }).catch(() => {
    throw new MachineApiAuthError("Invalid agent signature.");
  });

  if (!validSignature) {
    throw new MachineApiAuthError("Invalid agent signature.");
  }

  const currentDelegator = await getRegistryDelegator(agent);

  if (!currentDelegator || currentDelegator !== delegator) {
    throw new MachineApiAuthError("Agent is not delegated by this member.");
  }

  if (!(await hasDaoShares(delegator))) {
    throw new MachineApiAuthError("Delegator is not a current member.", 403);
  }

  await consumeMachineApiNonce({
    agentAddress: agent,
    delegatorAddress: delegator,
    expiresAt: expiresAt.date,
    nonce,
    requestScope: reportSlice,
  });

  return {
    agent,
    delegator,
    expiresAt: expiresAt.date,
    nonce,
    reportSlice,
  };
}

export async function verifyMachineCapabilityRequest({
  auth,
  beforeConsumeNonce,
  capabilityId,
  dependencies = {},
  method,
  resource,
  schemaVersion,
}: {
  auth: MachineApiAuthPayload;
  beforeConsumeNonce?: (
    request: VerifiedMachineCapabilityRequest,
  ) => Promise<void>;
  capabilityId: string;
  dependencies?: MachineCapabilityAuthDependencies;
  method: string;
  resource: string;
  schemaVersion: string;
}): Promise<VerifiedMachineCapabilityRequest> {
  const registryConfig = getDelegationRegistryConfig();
  const agent = normalizeAddress(auth.agent, "agent");
  const delegator = normalizeAddress(auth.delegator, "delegator");
  const nonce = parseNonce(auth.nonce);
  const signature = parseSignature(auth.signature);
  const expiresAt = parseExpiry(
    auth.expiresAt,
    300,
    dependencies.nowSeconds?.(),
  );
  const verifySignature = dependencies.verifySignature ?? verifyTypedData;

  const validSignature = await verifySignature({
    address: agent,
    domain: {
      chainId: registryConfig.chainId,
      name: "RaidGuild Machine API",
      verifyingContract: registryConfig.address,
      version: "1",
    },
    message: {
      agent,
      capabilityId,
      chainId: BigInt(registryConfig.chainId),
      delegator,
      expiresAt: expiresAt.timestamp,
      method,
      nonce,
      resource,
      schemaVersion,
    },
    primaryType: "RaidGuildDataRequest",
    signature,
    types: RAIDGUILD_DATA_REQUEST_TYPES,
  }).catch(() => {
    throw new MachineApiAuthError("Invalid agent signature.");
  });

  if (!validSignature) {
    throw new MachineApiAuthError("Invalid agent signature.");
  }

  const currentDelegator = await (
    dependencies.getDelegator ?? getRegistryDelegator
  )(agent);

  if (!currentDelegator || currentDelegator !== delegator) {
    throw new MachineApiAuthError("Agent is not delegated by this member.");
  }

  if (!(await (dependencies.hasShares ?? hasDaoShares)(delegator))) {
    throw new MachineApiAuthError("Delegator is not a current member.", 403);
  }

  const verified = {
    agent,
    delegator,
    expiresAt: expiresAt.date,
    nonce,
  };

  await beforeConsumeNonce?.(verified);
  await (dependencies.consumeNonce ?? consumeMachineApiNonce)({
    agentAddress: agent,
    delegatorAddress: delegator,
    expiresAt: expiresAt.date,
    nonce,
    requestScope: capabilityId,
  });

  return verified;
}

export {
  ACCOUNTING_DATA_REQUEST_TYPES,
  RAIDGUILD_DATA_REQUEST_TYPES,
};
