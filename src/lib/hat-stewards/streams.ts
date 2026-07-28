import "server-only";

import { formatUnits, getAddress, type Address } from "viem";

const DEFAULT_SUPERFLUID_ENDPOINT =
  "https://subgraph-endpoints.superfluid.dev/xdai-mainnet/protocol-v1";
const QUARTER_SECONDS = BigInt(Math.round((60 * 60 * 24 * 365.25) / 4));
const SUPERFLUID_REQUEST_TIMEOUT_MS = 10_000;

type SuperfluidStreamResponse = {
  data?: {
    streams: {
      currentFlowRate: string;
      id: string;
      receiver: { id: string };
      sender: { id: string };
      token: {
        decimals: number;
        id: string;
        name: string;
        symbol: string;
      };
      updatedAtTimestamp: string;
    }[];
  };
  errors?: { message: string }[];
};

type SuperfluidStreamTokenPairResponse = {
  data?: {
    streams: {
      receiver: { id: string };
      token: { id: string };
    }[];
  };
  errors?: { message: string }[];
};

type SuperfluidSnapshotResponse = {
  data?: {
    accountTokenSnapshots: {
      balanceUntilUpdatedAt: string;
      id: string;
      token: {
        decimals: number;
        id: string;
        symbol: string;
      };
      totalNetFlowRate: string;
      updatedAtTimestamp: string;
    }[];
  };
  errors?: { message: string }[];
};

type SuperfluidLifetimeEarningsResponse = {
  data?: {
    accountTokenSnapshots: {
      account: { id: string };
      id: string;
      token: {
        decimals: number;
        id: string;
        symbol: string;
      };
      totalAmountStreamedInUntilUpdatedAt: string;
      totalInflowRate: string;
      updatedAtTimestamp: string;
    }[];
  };
  errors?: { message: string }[];
};

type SuperfluidStreamRow = NonNullable<
  SuperfluidStreamResponse["data"]
>["streams"][number];
type SuperfluidSnapshotRow = NonNullable<
  SuperfluidSnapshotResponse["data"]
>["accountTokenSnapshots"][number];

export type HatStewardStream = {
  currentFlowRate: string;
  flowRatePerDay: number;
  id: string;
  projectedQuarterAmount: number;
  receiver: Address;
  sender: Address;
  tokenAddress: Address;
  tokenDecimals: number;
  tokenName: string;
  tokenSymbol: string;
  updatedAt: string;
};

export type HatStewardStreamsResult =
  | { status: "ready"; streamsByReceiver: Map<string, HatStewardStream[]> }
  | {
      message: string;
      status: "unavailable";
      streamsByReceiver: Map<string, HatStewardStream[]>;
    };

export type HatStewardStreamTokenPair = {
  receiver: Address;
  tokenAddress: Address;
};

export type HatStewardStreamTokenPairsResult =
  | { status: "ready"; tokenPairs: HatStewardStreamTokenPair[] }
  | {
      message: string;
      status: "unavailable";
      tokenPairs: HatStewardStreamTokenPair[];
    };

export type HatStewardStreamRunway = {
  balanceAmount: number;
  depletionRatePerDay: number;
  estimatedRunOutAt: string | null;
  senderCount: number;
  tokenSymbol: string;
};

export type HatStewardStreamRunwayResult =
  | { runway: HatStewardStreamRunway | null; status: "ready" }
  | { message: string; runway: null; status: "unavailable" };

export type HatStewardUnwrappableBalance = {
  amount: number;
  tokenAddress: Address;
  tokenDecimals: number;
  tokenSymbol: string;
};

export type HatStewardUnwrappableBalancesResult =
  | {
      balancesByReceiver: Map<string, HatStewardUnwrappableBalance[]>;
      status: "ready";
    }
  | {
      balancesByReceiver: Map<string, HatStewardUnwrappableBalance[]>;
      message: string;
      status: "unavailable";
    };

export type HatStewardLifetimeEarnings = {
  amount: number;
  tokenAddress: Address;
  tokenDecimals: number;
  tokenSymbol: string;
};

export type HatStewardLifetimeEarningsResult =
  | {
      earningsByReceiver: Map<string, HatStewardLifetimeEarnings[]>;
      status: "ready";
    }
  | {
      earningsByReceiver: Map<string, HatStewardLifetimeEarnings[]>;
      message: string;
      status: "unavailable";
    };

function getSuperfluidEndpoint() {
  return process.env.SUPERFLUID_SUBGRAPH_URL ?? DEFAULT_SUPERFLUID_ENDPOINT;
}

function getTokenAmount(rawAmount: bigint, decimals: number) {
  return Number(formatUnits(rawAmount, decimals));
}

function mapStream(
  stream: SuperfluidStreamRow,
): HatStewardStream {
  const flowRate = BigInt(stream.currentFlowRate);
  const projectedQuarterRaw = flowRate * QUARTER_SECONDS;
  const flowRatePerDayRaw = flowRate * BigInt(60 * 60 * 24);

  return {
    currentFlowRate: stream.currentFlowRate,
    flowRatePerDay: getTokenAmount(flowRatePerDayRaw, stream.token.decimals),
    id: stream.id,
    projectedQuarterAmount: getTokenAmount(
      projectedQuarterRaw,
      stream.token.decimals,
    ),
    receiver: getAddress(stream.receiver.id),
    sender: getAddress(stream.sender.id),
    tokenAddress: getAddress(stream.token.id),
    tokenDecimals: stream.token.decimals,
    tokenName: stream.token.name,
    tokenSymbol: stream.token.symbol,
    updatedAt: new Date(Number(stream.updatedAtTimestamp) * 1000).toISOString(),
  };
}

function getCurrentSnapshotBalanceRaw(
  snapshot: SuperfluidSnapshotRow,
  nowSeconds: bigint,
) {
  const updatedAt = BigInt(snapshot.updatedAtTimestamp);
  const elapsed = nowSeconds > updatedAt ? nowSeconds - updatedAt : BigInt(0);
  const currentBalance =
    BigInt(snapshot.balanceUntilUpdatedAt) +
    BigInt(snapshot.totalNetFlowRate) * elapsed;

  return currentBalance > BigInt(0) ? currentBalance : BigInt(0);
}

function getCurrentLifetimeEarningsRaw(
  snapshot: NonNullable<
    SuperfluidLifetimeEarningsResponse["data"]
  >["accountTokenSnapshots"][number],
  nowSeconds: bigint,
) {
  const updatedAt = BigInt(snapshot.updatedAtTimestamp);
  const elapsed = nowSeconds > updatedAt ? nowSeconds - updatedAt : BigInt(0);

  return (
    BigInt(snapshot.totalAmountStreamedInUntilUpdatedAt) +
    BigInt(snapshot.totalInflowRate) * elapsed
  );
}

export async function listIncomingStreamsByReceiver(
  receivers: Address[],
): Promise<HatStewardStreamsResult> {
  const streamsByReceiver = new Map<string, HatStewardStream[]>();

  for (const receiver of receivers) {
    streamsByReceiver.set(receiver.toLowerCase(), []);
  }

  if (receivers.length === 0) {
    return { status: "ready", streamsByReceiver };
  }

  const response = await fetch(getSuperfluidEndpoint(), {
    body: JSON.stringify({
      query: `
        query HatStewardStreams($receivers: [String!]!) {
          streams(
            first: 100
            orderBy: updatedAtTimestamp
            orderDirection: desc
            where: { receiver_in: $receivers, currentFlowRate_gt: "0" }
          ) {
            id
            currentFlowRate
            updatedAtTimestamp
            sender {
              id
            }
            receiver {
              id
            }
            token {
              id
              name
              symbol
              decimals
            }
          }
        }
      `,
      variables: {
        receivers: receivers.map((receiver) => receiver.toLowerCase()),
      },
    }),
    headers: { "content-type": "application/json" },
    next: { revalidate: 300 },
    method: "POST",
  });

  if (!response.ok) {
    return {
      message: `Superfluid subgraph request failed: ${response.status}`,
      status: "unavailable",
      streamsByReceiver,
    };
  }

  const body = (await response.json()) as SuperfluidStreamResponse;

  if (body.errors?.length) {
    return {
      message: body.errors.map((error) => error.message).join("; "),
      status: "unavailable",
      streamsByReceiver,
    };
  }

  for (const stream of body.data?.streams ?? []) {
    const receiver = stream.receiver.id.toLowerCase();
    const streams = streamsByReceiver.get(receiver) ?? [];

    streams.push(mapStream(stream));
    streamsByReceiver.set(receiver, streams);
  }

  return { status: "ready", streamsByReceiver };
}

export async function listStreamTokenPairsByReceiver(
  receivers: Address[],
): Promise<HatStewardStreamTokenPairsResult> {
  if (receivers.length === 0) {
    return { status: "ready", tokenPairs: [] };
  }

  const response = await fetch(getSuperfluidEndpoint(), {
    body: JSON.stringify({
      query: `
        query HatStewardStreamTokenPairs($receivers: [String!]!) {
          streams(
            first: 1000
            orderBy: updatedAtTimestamp
            orderDirection: desc
            where: { receiver_in: $receivers }
          ) {
            receiver {
              id
            }
            token {
              id
            }
          }
        }
      `,
      variables: {
        receivers: receivers.map((receiver) => receiver.toLowerCase()),
      },
    }),
    headers: { "content-type": "application/json" },
    next: { revalidate: 300 },
    method: "POST",
  });

  if (!response.ok) {
    return {
      message: `Superfluid stream-token request failed: ${response.status}`,
      status: "unavailable",
      tokenPairs: [],
    };
  }

  const body = (await response.json()) as SuperfluidStreamTokenPairResponse;

  if (body.errors?.length) {
    return {
      message: body.errors.map((error) => error.message).join("; "),
      status: "unavailable",
      tokenPairs: [],
    };
  }

  const tokenPairsById = new Map<string, HatStewardStreamTokenPair>();

  for (const stream of body.data?.streams ?? []) {
    const receiver = getAddress(stream.receiver.id);
    const tokenAddress = getAddress(stream.token.id);

    tokenPairsById.set(`${receiver.toLowerCase()}-${tokenAddress.toLowerCase()}`, {
      receiver,
      tokenAddress,
    });
  }

  return { status: "ready", tokenPairs: Array.from(tokenPairsById.values()) };
}

export async function getStreamRunwayForStreams(
  streams: HatStewardStream[],
): Promise<HatStewardStreamRunwayResult> {
  const snapshotIds = Array.from(
    new Set(
      streams.map(
        (stream) =>
          `${stream.sender.toLowerCase()}-${stream.tokenAddress.toLowerCase()}`,
      ),
    ),
  );

  if (snapshotIds.length === 0) {
    return { runway: null, status: "ready" };
  }

  const response = await fetch(getSuperfluidEndpoint(), {
    body: JSON.stringify({
      query: `
        query HatStewardRunway($ids: [String!]!) {
          accountTokenSnapshots(first: 100, where: { id_in: $ids }) {
            id
            balanceUntilUpdatedAt
            totalNetFlowRate
            updatedAtTimestamp
            token {
              id
              symbol
              decimals
            }
          }
        }
      `,
      variables: { ids: snapshotIds },
    }),
    headers: { "content-type": "application/json" },
    next: { revalidate: 300 },
    method: "POST",
  });

  if (!response.ok) {
    return {
      message: `Superfluid runway request failed: ${response.status}`,
      runway: null,
      status: "unavailable",
    };
  }

  const body = (await response.json()) as SuperfluidSnapshotResponse;

  if (body.errors?.length) {
    return {
      message: body.errors.map((error) => error.message).join("; "),
      runway: null,
      status: "unavailable",
    };
  }

  const snapshots = body.data?.accountTokenSnapshots ?? [];
  const tokenSymbols = new Set(snapshots.map((snapshot) => snapshot.token.symbol));

  if (snapshots.length === 0 || tokenSymbols.size !== 1) {
    return { runway: null, status: "ready" };
  }

  const nowSeconds = BigInt(Math.floor(Date.now() / 1000));
  const decimals = snapshots[0]?.token.decimals ?? 18;
  const tokenSymbol = snapshots[0]?.token.symbol ?? "";
  let balanceRaw = BigInt(0);
  let depletionRateRaw = BigInt(0);

  for (const snapshot of snapshots) {
    const netFlowRate = BigInt(snapshot.totalNetFlowRate);
    const currentBalance = getCurrentSnapshotBalanceRaw(snapshot, nowSeconds);

    balanceRaw += currentBalance;

    if (netFlowRate < BigInt(0)) {
      depletionRateRaw += -netFlowRate;
    }
  }

  const estimatedRunOutAt =
    depletionRateRaw > BigInt(0) && balanceRaw > BigInt(0)
      ? new Date(
          (Number(nowSeconds) + Number(balanceRaw / depletionRateRaw)) * 1000,
        ).toISOString()
      : null;

  return {
    runway: {
      balanceAmount: getTokenAmount(balanceRaw, decimals),
      depletionRatePerDay: getTokenAmount(
        depletionRateRaw * BigInt(60 * 60 * 24),
        decimals,
      ),
      estimatedRunOutAt,
      senderCount: snapshots.length,
      tokenSymbol,
    },
    status: "ready",
  };
}

export async function getUnwrappableBalancesForStreams(
  tokenPairs: HatStewardStreamTokenPair[],
): Promise<HatStewardUnwrappableBalancesResult> {
  const balancesByReceiver = new Map<string, HatStewardUnwrappableBalance[]>();
  const snapshotIds = Array.from(
    new Set(
      tokenPairs.map((tokenPair) => {
        const receiver = tokenPair.receiver.toLowerCase();

        balancesByReceiver.set(receiver, []);
        return `${receiver}-${tokenPair.tokenAddress.toLowerCase()}`;
      }),
    ),
  );

  if (snapshotIds.length === 0) {
    return { balancesByReceiver, status: "ready" };
  }

  const response = await fetch(getSuperfluidEndpoint(), {
    body: JSON.stringify({
      query: `
        query HatStewardUnwrappableBalances($ids: [String!]!) {
          accountTokenSnapshots(first: 100, where: { id_in: $ids }) {
            id
            balanceUntilUpdatedAt
            totalNetFlowRate
            updatedAtTimestamp
            token {
              id
              symbol
              decimals
            }
          }
        }
      `,
      variables: { ids: snapshotIds },
    }),
    headers: { "content-type": "application/json" },
    next: { revalidate: 300 },
    method: "POST",
  });

  if (!response.ok) {
    return {
      balancesByReceiver,
      message: `Superfluid balance request failed: ${response.status}`,
      status: "unavailable",
    };
  }

  const body = (await response.json()) as SuperfluidSnapshotResponse;

  if (body.errors?.length) {
    return {
      balancesByReceiver,
      message: body.errors.map((error) => error.message).join("; "),
      status: "unavailable",
    };
  }

  const nowSeconds = BigInt(Math.floor(Date.now() / 1000));

  for (const snapshot of body.data?.accountTokenSnapshots ?? []) {
    const [receiverId] = snapshot.id.split("-");
    const receiver = receiverId?.toLowerCase();

    if (!receiver) {
      continue;
    }

    const amountRaw = getCurrentSnapshotBalanceRaw(snapshot, nowSeconds);

    if (amountRaw === BigInt(0)) {
      continue;
    }

    const receiverBalances = balancesByReceiver.get(receiver) ?? [];

    receiverBalances.push({
      amount: getTokenAmount(amountRaw, snapshot.token.decimals),
      tokenAddress: getAddress(snapshot.token.id),
      tokenDecimals: snapshot.token.decimals,
      tokenSymbol: snapshot.token.symbol,
    });
    balancesByReceiver.set(receiver, receiverBalances);
  }

  return { balancesByReceiver, status: "ready" };
}

export async function getLifetimeEarningsByReceiver(
  receivers: Address[],
  fetcher: typeof fetch = fetch,
): Promise<HatStewardLifetimeEarningsResult> {
  const earningsByReceiver = new Map<string, HatStewardLifetimeEarnings[]>();

  for (const receiver of receivers) {
    earningsByReceiver.set(receiver.toLowerCase(), []);
  }

  if (receivers.length === 0) {
    return { earningsByReceiver, status: "ready" };
  }

  let response: Response;

  try {
    response = await fetcher(getSuperfluidEndpoint(), {
      body: JSON.stringify({
        query: `
          query HatStewardLifetimeEarnings($receivers: [String!]!) {
            accountTokenSnapshots(
              first: 1000
              where: { account_in: $receivers }
            ) {
              id
              totalAmountStreamedInUntilUpdatedAt
              totalInflowRate
              updatedAtTimestamp
              account {
                id
              }
              token {
                id
                symbol
                decimals
              }
            }
          }
        `,
        variables: {
          receivers: receivers.map((receiver) => receiver.toLowerCase()),
        },
      }),
      headers: { "content-type": "application/json" },
      next: { revalidate: 300 },
      method: "POST",
      signal: AbortSignal.timeout(SUPERFLUID_REQUEST_TIMEOUT_MS),
    });
  } catch {
    return {
      earningsByReceiver,
      message:
        "Superfluid lifetime earnings request failed or timed out before receiving a response.",
      status: "unavailable",
    };
  }

  if (!response.ok) {
    return {
      earningsByReceiver,
      message: `Superfluid lifetime earnings request failed: ${response.status}`,
      status: "unavailable",
    };
  }

  let body: SuperfluidLifetimeEarningsResponse;

  try {
    body = (await response.json()) as SuperfluidLifetimeEarningsResponse;
  } catch {
    return {
      earningsByReceiver,
      message: "Superfluid lifetime earnings returned an invalid response.",
      status: "unavailable",
    };
  }

  if (body.errors?.length) {
    return {
      earningsByReceiver,
      message: body.errors.map((error) => error.message).join("; "),
      status: "unavailable",
    };
  }

  const nowSeconds = BigInt(Math.floor(Date.now() / 1000));

  for (const snapshot of body.data?.accountTokenSnapshots ?? []) {
    const receiver = snapshot.account.id.toLowerCase();
    const receiverEarnings = earningsByReceiver.get(receiver) ?? [];
    const amountRaw = getCurrentLifetimeEarningsRaw(snapshot, nowSeconds);

    if (amountRaw === BigInt(0)) {
      continue;
    }

    receiverEarnings.push({
      amount: getTokenAmount(amountRaw, snapshot.token.decimals),
      tokenAddress: getAddress(snapshot.token.id),
      tokenDecimals: snapshot.token.decimals,
      tokenSymbol: snapshot.token.symbol,
    });
    earningsByReceiver.set(receiver, receiverEarnings);
  }

  return { earningsByReceiver, status: "ready" };
}
