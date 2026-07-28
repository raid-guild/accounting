import "server-only";

import { formatUnits, type Address } from "viem";

import { createHatStewardDeadline } from "@/lib/hat-stewards/deadline";
import { toDecimalHatPrettyId } from "@/lib/hat-stewards/hat-ids";
import {
  getHatStewardsChainId,
  getHatStewardsTreeId,
  listHatRoleDetails,
  type HatRoleDetailsResult,
} from "@/lib/hat-stewards/hats";
import type { HatRoleMetadataItem } from "@/lib/hat-stewards/hat-metadata";
import {
  listHatStewardRoleSafes,
  type HatStewardRoleSafe,
} from "@/lib/hat-stewards/role-safes";
import {
  getLifetimeEarningsByReceiver,
  getStreamRunwaysForStreams,
  getUnwrappableBalancesForStreams,
  listIncomingStreamsByReceiver,
  listStreamTokenPairsByReceiver,
  type HatStewardLifetimeEarningsResult,
  type HatStewardStream,
  type HatStewardStreamRunwaysResult,
  type HatStewardStreamsResult,
  type HatStewardStreamTokenPairsResult,
  type HatStewardUnwrappableBalancesResult,
} from "@/lib/hat-stewards/streams";
import { HAT_STEWARDS_SCHEMA_VERSION } from "@/lib/machine-api/capabilities";

const SNAPSHOT_CACHE_TTL_SECONDS = 300;

type SnapshotAccess = {
  agent: Address;
  delegatedBy: Address;
};

type SnapshotToken = {
  address: Address;
  decimals: number;
  symbol: string;
};

type SnapshotTokenAmount = {
  amount: string;
  amountRaw: string;
  token: SnapshotToken;
};

export type HatStewardSnapshotData = {
  activeRoleSafes: HatStewardRoleSafe[];
  hatRoleDetailsResult: HatRoleDetailsResult;
  lifetimeEarningsResult: HatStewardLifetimeEarningsResult;
  runwaysResult: HatStewardStreamRunwaysResult;
  streamsResult: HatStewardStreamsResult;
  streamTokenPairsResult: HatStewardStreamTokenPairsResult;
  unwrappableBalancesResult: HatStewardUnwrappableBalancesResult;
};

type HatStewardSnapshotDependencies = {
  listRoleSafes?: typeof listHatStewardRoleSafes;
};

export type HatStewardSnapshot = {
  access: SnapshotAccess;
  data: {
    roles: {
      funding: {
        activeStreams: {
          currentFlowRatePerSecond: string;
          currentFlowRateRaw: string;
          flowRatePerDay: string;
          id: string;
          projectedQuarterAmount: string;
          receiver: Address;
          sender: Address;
          token: SnapshotToken & { name: string };
          updatedAt: string;
        }[];
        claimableBalances: SnapshotTokenAmount[];
        lifetimeEarnings: SnapshotTokenAmount[];
      };
      hat: {
        authorities: HatRoleMetadataItem[];
        chainId: number;
        id: string;
        label: string;
        prettyId: string;
        responsibilities: HatRoleMetadataItem[];
        treeId: number;
        url: string;
      };
      safe: {
        address: Address;
        chainId: number;
        url: string;
      };
    }[];
    summary: {
      activeRoleCount: number;
      projectedQuarterByToken: SnapshotTokenAmount[];
      runwayByToken: {
        balance: SnapshotTokenAmount;
        depletionRatePerDay: SnapshotTokenAmount;
        estimatedRunOutAt: string | null;
        senderCount: number;
      }[];
    };
  };
  generatedAt: string;
  provenance: {
    cacheTtlSeconds: number;
    source: "live-hat-steward-snapshot";
    sources: {
      hatAuthorities: "ready";
      hatMetadata: "ready";
      hatsSubgraph: "ready";
      roleMappings: "ready";
      superfluid: "ready";
    };
  };
  schemaVersion: typeof HAT_STEWARDS_SCHEMA_VERSION;
};

export class HatStewardSnapshotUnavailableError extends Error {
  unavailableSources: string[];

  constructor(unavailableSources: string[], options?: ErrorOptions) {
    super("A complete Hat Steward snapshot could not be produced.", options);
    this.unavailableSources = unavailableSources;
    this.name = "HatStewardSnapshotUnavailableError";
  }
}

async function loadSource<T>(source: string, loader: () => Promise<T>) {
  try {
    return await loader();
  } catch (error) {
    throw new HatStewardSnapshotUnavailableError([source], { cause: error });
  }
}

function getUnavailableSources(data: HatStewardSnapshotData) {
  const sources: string[] = [];

  if (data.hatRoleDetailsResult.status === "unavailable") {
    sources.push("hatRoleDetails");
  }

  if (data.streamsResult.status === "unavailable") {
    sources.push("superfluidStreams");
  }

  if (data.streamTokenPairsResult.status === "unavailable") {
    sources.push("superfluidStreamTokenPairs");
  }

  if (data.unwrappableBalancesResult.status === "unavailable") {
    sources.push("superfluidClaimableBalances");
  }

  if (data.lifetimeEarningsResult.status === "unavailable") {
    sources.push("superfluidLifetimeEarnings");
  }

  if (data.runwaysResult.status === "unavailable") {
    sources.push("superfluidRunway");
  }

  return sources;
}

function getToken({
  address,
  decimals,
  symbol,
}: {
  address: Address;
  decimals: number;
  symbol: string;
}): SnapshotToken {
  return { address, decimals, symbol };
}

function getTokenAmount({
  amountRaw,
  token,
}: {
  amountRaw: string;
  token: SnapshotToken;
}): SnapshotTokenAmount {
  return {
    amount: formatUnits(BigInt(amountRaw), token.decimals),
    amountRaw,
    token,
  };
}

function getProjectedQuarterByToken(streams: HatStewardStream[]) {
  const totals = new Map<
    string,
    { amountRaw: bigint; token: SnapshotToken }
  >();

  for (const stream of streams) {
    const key = stream.tokenAddress.toLowerCase();
    const current = totals.get(key);
    const token = getToken({
      address: stream.tokenAddress,
      decimals: stream.tokenDecimals,
      symbol: stream.tokenSymbol,
    });

    totals.set(key, {
      amountRaw:
        (current?.amountRaw ?? BigInt(0)) +
        BigInt(stream.projectedQuarterAmountRaw),
      token,
    });
  }

  return Array.from(totals.values())
    .sort((left, right) =>
      left.token.address.localeCompare(right.token.address),
    )
    .map(({ amountRaw, token }) =>
      getTokenAmount({ amountRaw: amountRaw.toString(), token }),
    );
}

function getRoleSnapshot(
  roleSafe: HatStewardRoleSafe,
  data: HatStewardSnapshotData,
) {
  const receiver = roleSafe.safeAddress.toLowerCase();
  const details = data.hatRoleDetailsResult.detailsByPrettyId.get(
    roleSafe.hatPrettyId,
  );
  const streams = data.streamsResult.streamsByReceiver.get(receiver) ?? [];
  const balances =
    data.unwrappableBalancesResult.balancesByReceiver.get(receiver) ?? [];
  const lifetimeEarnings =
    data.lifetimeEarningsResult.earningsByReceiver.get(receiver) ?? [];

  return {
    funding: {
      activeStreams: streams.map((stream) => ({
        currentFlowRatePerSecond: formatUnits(
          BigInt(stream.currentFlowRate),
          stream.tokenDecimals,
        ),
        currentFlowRateRaw: stream.currentFlowRate,
        flowRatePerDay: formatUnits(
          BigInt(stream.flowRatePerDayRaw),
          stream.tokenDecimals,
        ),
        id: stream.id,
        projectedQuarterAmount: formatUnits(
          BigInt(stream.projectedQuarterAmountRaw),
          stream.tokenDecimals,
        ),
        receiver: stream.receiver,
        sender: stream.sender,
        token: {
          ...getToken({
            address: stream.tokenAddress,
            decimals: stream.tokenDecimals,
            symbol: stream.tokenSymbol,
          }),
          name: stream.tokenName,
        },
        updatedAt: stream.updatedAt,
      })),
      claimableBalances: balances.map((balance) => {
        const token = getToken({
          address: balance.tokenAddress,
          decimals: balance.tokenDecimals,
          symbol: balance.tokenSymbol,
        });

        return getTokenAmount({ amountRaw: balance.amountRaw, token });
      }),
      lifetimeEarnings: lifetimeEarnings.map((earning) => {
        const token = getToken({
          address: earning.tokenAddress,
          decimals: earning.tokenDecimals,
          symbol: earning.tokenSymbol,
        });

        return getTokenAmount({ amountRaw: earning.amountRaw, token });
      }),
    },
    hat: {
      authorities: details?.authorities ?? [],
      chainId: getHatStewardsChainId(),
      id: roleSafe.hatId,
      label: roleSafe.hatLabel,
      prettyId: roleSafe.hatPrettyId,
      responsibilities: details?.responsibilities ?? [],
      treeId: getHatStewardsTreeId(),
      url: roleSafe.hatUrl,
    },
    safe: {
      address: roleSafe.safeAddress,
      chainId: roleSafe.chainId,
      url: roleSafe.safeUrl,
    },
  };
}

export async function loadHatStewardSnapshotData(
  roleSafes?: HatStewardRoleSafe[],
  deadlineMs = createHatStewardDeadline(),
  dependencies: HatStewardSnapshotDependencies = {},
): Promise<HatStewardSnapshotData> {
  const allRoleSafes =
    roleSafes ??
    (await loadSource("roleMappings", () =>
      (dependencies.listRoleSafes ?? listHatStewardRoleSafes)(),
    ));
  const mappedRoleSafes = allRoleSafes.filter(
    (roleSafe) => !roleSafe.archivedAt,
  );
  const hatRoleDetailsResult = await loadSource("hatRoleDetails", () =>
    listHatRoleDetails(
      mappedRoleSafes.map((roleSafe) => ({
        label: roleSafe.hatLabel,
        prettyId: roleSafe.hatPrettyId,
      })),
      fetch,
      deadlineMs,
    ),
  );
  const activeRoleSafes = mappedRoleSafes.filter((roleSafe) =>
    hatRoleDetailsResult.activePrettyIds.has(
      toDecimalHatPrettyId(roleSafe.hatPrettyId) ?? roleSafe.hatPrettyId,
    ),
  );
  const receivers = activeRoleSafes.map((roleSafe) => roleSafe.safeAddress);
  const [
    streamsResult,
    streamTokenPairsResult,
    lifetimeEarningsResult,
  ] = await Promise.all([
    loadSource("superfluidStreams", () =>
      listIncomingStreamsByReceiver(receivers, deadlineMs),
    ),
    loadSource("superfluidStreamTokenPairs", () =>
      listStreamTokenPairsByReceiver(receivers, deadlineMs),
    ),
    loadSource("superfluidLifetimeEarnings", () =>
      getLifetimeEarningsByReceiver(receivers, fetch, deadlineMs),
    ),
  ]);
  const allActiveStreams = Array.from(
    streamsResult.streamsByReceiver.values(),
  ).flat();
  const fallbackTokenPairs = allActiveStreams.map((stream) => ({
    receiver: stream.receiver,
    tokenAddress: stream.tokenAddress,
  }));
  const tokenPairs =
    streamTokenPairsResult.status === "ready"
      ? streamTokenPairsResult.tokenPairs
      : fallbackTokenPairs;
  const [runwaysResult, unwrappableBalancesResult] = await Promise.all([
    loadSource("superfluidRunway", () =>
      getStreamRunwaysForStreams(allActiveStreams, deadlineMs),
    ),
    loadSource("superfluidClaimableBalances", () =>
      getUnwrappableBalancesForStreams(tokenPairs, deadlineMs),
    ),
  ]);

  return {
    activeRoleSafes,
    hatRoleDetailsResult,
    lifetimeEarningsResult,
    runwaysResult,
    streamsResult,
    streamTokenPairsResult,
    unwrappableBalancesResult,
  };
}

export function createCompleteHatStewardSnapshot({
  access,
  data,
  generatedAt = new Date(),
}: {
  access: SnapshotAccess;
  data: HatStewardSnapshotData;
  generatedAt?: Date;
}): HatStewardSnapshot {
  const unavailableSources = getUnavailableSources(data);

  if (unavailableSources.length > 0) {
    throw new HatStewardSnapshotUnavailableError(unavailableSources);
  }

  const activeRoleSafes = data.activeRoleSafes.filter(
    (roleSafe) => !roleSafe.archivedAt,
  );
  const activeReceivers = new Set(
    activeRoleSafes.map((roleSafe) => roleSafe.safeAddress.toLowerCase()),
  );
  const allActiveStreams = Array.from(
    data.streamsResult.streamsByReceiver.entries(),
  ).flatMap(([receiver, streams]) =>
    activeReceivers.has(receiver.toLowerCase()) ? streams : [],
  );

  return {
    access,
    data: {
      roles: activeRoleSafes.map((roleSafe) =>
        getRoleSnapshot(roleSafe, data),
      ),
      summary: {
        activeRoleCount: activeRoleSafes.length,
        projectedQuarterByToken:
          getProjectedQuarterByToken(allActiveStreams),
        runwayByToken: data.runwaysResult.runways.map((runway) => {
          const token = getToken({
            address: runway.tokenAddress,
            decimals: runway.tokenDecimals,
            symbol: runway.tokenSymbol,
          });

          return {
            balance: getTokenAmount({
              amountRaw: runway.balanceAmountRaw,
              token,
            }),
            depletionRatePerDay: getTokenAmount({
              amountRaw: runway.depletionRatePerDayRaw,
              token,
            }),
            estimatedRunOutAt: runway.estimatedRunOutAt,
            senderCount: runway.senderCount,
          };
        }),
      },
    },
    generatedAt: generatedAt.toISOString(),
    provenance: {
      cacheTtlSeconds: SNAPSHOT_CACHE_TTL_SECONDS,
      source: "live-hat-steward-snapshot",
      sources: {
        hatAuthorities: "ready",
        hatMetadata: "ready",
        hatsSubgraph: "ready",
        roleMappings: "ready",
        superfluid: "ready",
      },
    },
    schemaVersion: HAT_STEWARDS_SCHEMA_VERSION,
  };
}

export async function getCompleteHatStewardSnapshot(
  access: SnapshotAccess,
  deadlineMs = createHatStewardDeadline(),
): Promise<HatStewardSnapshot> {
  return createCompleteHatStewardSnapshot({
    access,
    data: await loadHatStewardSnapshotData(undefined, deadlineMs),
  });
}
