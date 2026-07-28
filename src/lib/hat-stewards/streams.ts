import "server-only";

import { formatUnits, getAddress, type Address } from "viem";

import {
  createHatStewardDeadline,
  getHatStewardRequestTimeoutMs,
} from "@/lib/hat-stewards/deadline";

const DEFAULT_SUPERFLUID_ENDPOINT =
  "https://subgraph-endpoints.superfluid.dev/xdai-mainnet/protocol-v1";
const QUARTER_SECONDS = BigInt(Math.round((60 * 60 * 24 * 365.25) / 4));
const SUPERFLUID_REQUEST_TIMEOUT_MS = 10_000;
const SUPERFLUID_PAGE_SIZE = 100;
const SUPERFLUID_MAX_PAGES = 100;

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
  flowRatePerDayRaw: string;
  id: string;
  projectedQuarterAmount: number;
  projectedQuarterAmountRaw: string;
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
  balanceAmountRaw: string;
  depletionRatePerDay: number;
  depletionRatePerDayRaw: string;
  estimatedRunOutAt: string | null;
  senderCount: number;
  tokenAddress: Address;
  tokenDecimals: number;
  tokenSymbol: string;
};

export type HatStewardStreamRunwayResult =
  | { runway: HatStewardStreamRunway | null; status: "ready" }
  | { message: string; runway: null; status: "unavailable" };

export type HatStewardStreamRunwaysResult =
  | { runways: HatStewardStreamRunway[]; status: "ready" }
  | { message: string; runways: HatStewardStreamRunway[]; status: "unavailable" };

export type HatStewardUnwrappableBalance = {
  amount: number;
  amountRaw: string;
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
  amountRaw: string;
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

type SuperfluidPagesResult<T> =
  | { items: T[]; status: "ready" }
  | { items: T[]; message: string; status: "unavailable" };

async function fetchSuperfluidPages<TResponse, TItem>({
  deadlineMs = createHatStewardDeadline(),
  fetcher = fetch,
  getItems,
  query,
  source,
  variables,
}: {
  deadlineMs?: number;
  fetcher?: typeof fetch;
  getItems: (body: TResponse) => TItem[] | null;
  query: string;
  source: string;
  variables: Record<string, unknown>;
}): Promise<SuperfluidPagesResult<TItem>> {
  const items: TItem[] = [];

  for (let page = 0; page < SUPERFLUID_MAX_PAGES; page += 1) {
    let response: Response;

    try {
      response = await fetcher(getSuperfluidEndpoint(), {
        body: JSON.stringify({
          query,
          variables: {
            ...variables,
            first: SUPERFLUID_PAGE_SIZE,
            skip: page * SUPERFLUID_PAGE_SIZE,
          },
        }),
        headers: { "content-type": "application/json" },
        next: { revalidate: 300 },
        method: "POST",
        signal: AbortSignal.timeout(
          getHatStewardRequestTimeoutMs(
            deadlineMs,
            SUPERFLUID_REQUEST_TIMEOUT_MS,
          ),
        ),
      });
    } catch {
      return {
        items,
        message: `${source} request failed or timed out.`,
        status: "unavailable",
      };
    }

    if (!response.ok) {
      return {
        items,
        message: `${source} request failed: ${response.status}`,
        status: "unavailable",
      };
    }

    let body: TResponse & { errors?: { message: string }[] };

    try {
      body = (await response.json()) as TResponse & {
        errors?: { message: string }[];
      };
    } catch {
      return {
        items,
        message: `${source} returned an invalid response.`,
        status: "unavailable",
      };
    }

    if (body.errors?.length) {
      return {
        items,
        message: body.errors.map((error) => error.message).join("; "),
        status: "unavailable",
      };
    }

    const pageItems = getItems(body);

    if (!pageItems || pageItems.length > SUPERFLUID_PAGE_SIZE) {
      return {
        items,
        message: `${source} returned an invalid response.`,
        status: "unavailable",
      };
    }

    items.push(...pageItems);

    if (pageItems.length < SUPERFLUID_PAGE_SIZE) {
      return { items, status: "ready" };
    }
  }

  return {
    items,
    message: `${source} exceeded the supported pagination limit.`,
    status: "unavailable",
  };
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
    flowRatePerDayRaw: flowRatePerDayRaw.toString(),
    id: stream.id,
    projectedQuarterAmount: getTokenAmount(
      projectedQuarterRaw,
      stream.token.decimals,
    ),
    projectedQuarterAmountRaw: projectedQuarterRaw.toString(),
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
  deadlineMs = createHatStewardDeadline(),
): Promise<HatStewardStreamsResult> {
  const streamsByReceiver = new Map<string, HatStewardStream[]>();

  for (const receiver of receivers) {
    streamsByReceiver.set(receiver.toLowerCase(), []);
  }

  if (receivers.length === 0) {
    return { status: "ready", streamsByReceiver };
  }

  const result = await fetchSuperfluidPages<
    SuperfluidStreamResponse,
    SuperfluidStreamRow
  >({
    deadlineMs,
    getItems: (body) => {
      const streams = body.data?.streams;

      return Array.isArray(streams) ? streams : null;
    },
    query: `
      query HatStewardStreams(
        $first: Int!
        $receivers: [String!]!
        $skip: Int!
      ) {
        streams(
          first: $first
          orderBy: id
          orderDirection: asc
          skip: $skip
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
    source: "Superfluid stream",
    variables: {
      receivers: receivers.map((receiver) => receiver.toLowerCase()),
    },
  });

  if (result.status === "unavailable") {
    return {
      message: result.message,
      status: "unavailable",
      streamsByReceiver,
    };
  }

  for (const stream of result.items) {
    const receiver = stream.receiver.id.toLowerCase();
    const streams = streamsByReceiver.get(receiver) ?? [];

    streams.push(mapStream(stream));
    streamsByReceiver.set(receiver, streams);
  }

  return { status: "ready", streamsByReceiver };
}

export async function listStreamTokenPairsByReceiver(
  receivers: Address[],
  deadlineMs = createHatStewardDeadline(),
): Promise<HatStewardStreamTokenPairsResult> {
  if (receivers.length === 0) {
    return { status: "ready", tokenPairs: [] };
  }

  const result = await fetchSuperfluidPages<
    SuperfluidStreamTokenPairResponse,
    NonNullable<
      SuperfluidStreamTokenPairResponse["data"]
    >["streams"][number]
  >({
    deadlineMs,
    getItems: (body) => {
      const streams = body.data?.streams;

      return Array.isArray(streams) ? streams : null;
    },
    query: `
      query HatStewardStreamTokenPairs(
        $first: Int!
        $receivers: [String!]!
        $skip: Int!
      ) {
        streams(
          first: $first
          orderBy: id
          orderDirection: asc
          skip: $skip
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
    source: "Superfluid stream-token",
    variables: {
      receivers: receivers.map((receiver) => receiver.toLowerCase()),
    },
  });

  if (result.status === "unavailable") {
    return {
      message: result.message,
      status: "unavailable",
      tokenPairs: [],
    };
  }

  const tokenPairsById = new Map<string, HatStewardStreamTokenPair>();

  for (const stream of result.items) {
    const receiver = getAddress(stream.receiver.id);
    const tokenAddress = getAddress(stream.token.id);

    tokenPairsById.set(`${receiver.toLowerCase()}-${tokenAddress.toLowerCase()}`, {
      receiver,
      tokenAddress,
    });
  }

  return { status: "ready", tokenPairs: Array.from(tokenPairsById.values()) };
}

export async function getStreamRunwaysForStreams(
  streams: HatStewardStream[],
  deadlineMs = createHatStewardDeadline(),
): Promise<HatStewardStreamRunwaysResult> {
  const snapshotIds = Array.from(
    new Set(
      streams.map(
        (stream) =>
          `${stream.sender.toLowerCase()}-${stream.tokenAddress.toLowerCase()}`,
      ),
    ),
  );

  if (snapshotIds.length === 0) {
    return { runways: [], status: "ready" };
  }

  const result = await fetchSuperfluidPages<
    SuperfluidSnapshotResponse,
    SuperfluidSnapshotRow
  >({
    deadlineMs,
    getItems: (body) => {
      const snapshots = body.data?.accountTokenSnapshots;

      return Array.isArray(snapshots) ? snapshots : null;
    },
    query: `
      query HatStewardRunway(
        $first: Int!
        $ids: [String!]!
        $skip: Int!
      ) {
        accountTokenSnapshots(
          first: $first
          orderBy: id
          orderDirection: asc
          skip: $skip
          where: { id_in: $ids }
        ) {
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
    source: "Superfluid runway",
    variables: { ids: snapshotIds },
  });

  if (result.status === "unavailable") {
    return {
      message: result.message,
      runways: [],
      status: "unavailable",
    };
  }

  const snapshots = result.items;
  const nowSeconds = BigInt(Math.floor(Date.now() / 1000));
  const snapshotsByToken = new Map<string, SuperfluidSnapshotRow[]>();

  for (const snapshot of snapshots) {
    const token = snapshot.token.id.toLowerCase();
    const tokenSnapshots = snapshotsByToken.get(token) ?? [];

    tokenSnapshots.push(snapshot);
    snapshotsByToken.set(token, tokenSnapshots);
  }

  const runways = Array.from(snapshotsByToken.values()).map(
    (tokenSnapshots) => {
      const token = tokenSnapshots[0]!.token;
      let balanceRaw = BigInt(0);
      let depletionRateRaw = BigInt(0);

      for (const snapshot of tokenSnapshots) {
        const netFlowRate = BigInt(snapshot.totalNetFlowRate);

        balanceRaw += getCurrentSnapshotBalanceRaw(snapshot, nowSeconds);

        if (netFlowRate < BigInt(0)) {
          depletionRateRaw += -netFlowRate;
        }
      }

      const depletionRatePerDayRaw =
        depletionRateRaw * BigInt(60 * 60 * 24);
      const estimatedRunOutAt =
        depletionRateRaw > BigInt(0) && balanceRaw > BigInt(0)
          ? new Date(
              (Number(nowSeconds) + Number(balanceRaw / depletionRateRaw)) *
                1000,
            ).toISOString()
          : null;

      return {
        balanceAmount: getTokenAmount(balanceRaw, token.decimals),
        balanceAmountRaw: balanceRaw.toString(),
        depletionRatePerDay: getTokenAmount(
          depletionRatePerDayRaw,
          token.decimals,
        ),
        depletionRatePerDayRaw: depletionRatePerDayRaw.toString(),
        estimatedRunOutAt,
        senderCount: tokenSnapshots.length,
        tokenAddress: getAddress(token.id),
        tokenDecimals: token.decimals,
        tokenSymbol: token.symbol,
      };
    },
  );

  return { runways, status: "ready" };
}

export async function getStreamRunwayForStreams(
  streams: HatStewardStream[],
  deadlineMs = createHatStewardDeadline(),
): Promise<HatStewardStreamRunwayResult> {
  const result = await getStreamRunwaysForStreams(streams, deadlineMs);

  if (result.status === "unavailable") {
    return {
      message: result.message,
      runway: null,
      status: "unavailable",
    };
  }

  return {
    runway: result.runways.length === 1 ? result.runways[0] : null,
    status: "ready",
  };
}

export async function getUnwrappableBalancesForStreams(
  tokenPairs: HatStewardStreamTokenPair[],
  deadlineMs = createHatStewardDeadline(),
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

  const result = await fetchSuperfluidPages<
    SuperfluidSnapshotResponse,
    SuperfluidSnapshotRow
  >({
    deadlineMs,
    getItems: (body) => {
      const snapshots = body.data?.accountTokenSnapshots;

      return Array.isArray(snapshots) ? snapshots : null;
    },
    query: `
      query HatStewardUnwrappableBalances(
        $first: Int!
        $ids: [String!]!
        $skip: Int!
      ) {
        accountTokenSnapshots(
          first: $first
          orderBy: id
          orderDirection: asc
          skip: $skip
          where: { id_in: $ids }
        ) {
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
    source: "Superfluid balance",
    variables: { ids: snapshotIds },
  });

  if (result.status === "unavailable") {
    return {
      balancesByReceiver,
      message: result.message,
      status: "unavailable",
    };
  }

  const nowSeconds = BigInt(Math.floor(Date.now() / 1000));

  for (const snapshot of result.items) {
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
      amountRaw: amountRaw.toString(),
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
  deadlineMs = createHatStewardDeadline(),
): Promise<HatStewardLifetimeEarningsResult> {
  const earningsByReceiver = new Map<string, HatStewardLifetimeEarnings[]>();

  for (const receiver of receivers) {
    earningsByReceiver.set(receiver.toLowerCase(), []);
  }

  if (receivers.length === 0) {
    return { earningsByReceiver, status: "ready" };
  }

  const result = await fetchSuperfluidPages<
    SuperfluidLifetimeEarningsResponse,
    NonNullable<
      SuperfluidLifetimeEarningsResponse["data"]
    >["accountTokenSnapshots"][number]
  >({
    deadlineMs,
    fetcher,
    getItems: (body) => {
      const snapshots = body.data?.accountTokenSnapshots;

      return Array.isArray(snapshots) ? snapshots : null;
    },
    query: `
      query HatStewardLifetimeEarnings(
        $first: Int!
        $receivers: [String!]!
        $skip: Int!
      ) {
        accountTokenSnapshots(
          first: $first
          orderBy: id
          orderDirection: asc
          skip: $skip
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
    source: "Superfluid lifetime earnings",
    variables: {
      receivers: receivers.map((receiver) => receiver.toLowerCase()),
    },
  });

  if (result.status === "unavailable") {
    return {
      earningsByReceiver,
      message: result.message,
      status: "unavailable",
    };
  }

  const nowSeconds = BigInt(Math.floor(Date.now() / 1000));

  for (const snapshot of result.items) {
    const receiver = snapshot.account.id.toLowerCase();
    const receiverEarnings = earningsByReceiver.get(receiver) ?? [];
    const amountRaw = getCurrentLifetimeEarningsRaw(snapshot, nowSeconds);

    if (amountRaw === BigInt(0)) {
      continue;
    }

    receiverEarnings.push({
      amount: getTokenAmount(amountRaw, snapshot.token.decimals),
      amountRaw: amountRaw.toString(),
      tokenAddress: getAddress(snapshot.token.id),
      tokenDecimals: snapshot.token.decimals,
      tokenSymbol: snapshot.token.symbol,
    });
    earningsByReceiver.set(receiver, receiverEarnings);
  }

  return { earningsByReceiver, status: "ready" };
}
