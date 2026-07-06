import "server-only";

const DEFAULT_TREE_ID = 92;
const DEFAULT_CHAIN_ID = 100;
const DEFAULT_HATS_APP_BASE_URL = "https://app.hatsprotocol.xyz";
const DEFAULT_IPFS_GATEWAY_URL = "https://ipfs.io/ipfs";
const METADATA_FETCH_CONCURRENCY = 12;

type HatsGraphResponse = {
  data?: {
    tree?: {
      hats: {
        currentSupply: string;
        details: string;
        id: string;
        prettyId: string;
        status: boolean;
        wearers: { id: string }[];
      }[];
    } | null;
  };
  errors?: { message: string }[];
};

type HatMetadataResponse = {
  data?: {
    description?: string;
    name?: string;
  };
  description?: string;
  name?: string;
};

export type HatOption = {
  currentSupply: number;
  id: string;
  label: string;
  prettyId: string;
  status: boolean;
  url: string;
  wearerCount: number;
};

export type HatOptionsResult =
  | { hats: HatOption[]; status: "ready" }
  | { hats: HatOption[]; message: string; status: "unavailable" };

function getHatsSubgraphUrl() {
  return process.env.HATS_SUBGRAPH_URL ?? "";
}

function getHatsSubgraphHeaders() {
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  const authToken = process.env.HATS_SUBGRAPH_AUTH_TOKEN?.trim();

  if (authToken) {
    headers.authorization = authToken.toLowerCase().startsWith("bearer ")
      ? authToken
      : `Bearer ${authToken}`;
  }

  return headers;
}

function getTreeId() {
  const value = process.env.HAT_STEWARDS_TREE_ID;

  if (!value) {
    return DEFAULT_TREE_ID;
  }

  const treeId = Number(value);

  if (!Number.isInteger(treeId) || treeId <= 0) {
    throw new Error("HAT_STEWARDS_TREE_ID must be a positive integer");
  }

  return treeId;
}

function getChainId() {
  const value = process.env.HAT_STEWARDS_CHAIN_ID;

  if (!value) {
    return DEFAULT_CHAIN_ID;
  }

  const chainId = Number(value);

  if (!Number.isInteger(chainId) || chainId <= 0) {
    throw new Error("HAT_STEWARDS_CHAIN_ID must be a positive integer");
  }

  return chainId;
}

function getHatsAppBaseUrl() {
  return process.env.HATS_APP_BASE_URL ?? DEFAULT_HATS_APP_BASE_URL;
}

function getIpfsGatewayUrl() {
  return process.env.HATS_IPFS_GATEWAY_URL ?? DEFAULT_IPFS_GATEWAY_URL;
}

function getIpfsMetadataUrl(uri: string) {
  if (uri.startsWith("ipfs://")) {
    const cid = uri.slice("ipfs://".length);

    return `${getIpfsGatewayUrl().replace(/\/$/, "")}/${cid}`;
  }

  if (uri.startsWith("http://") || uri.startsWith("https://")) {
    return uri;
  }

  return null;
}

async function resolveHatMetadataName(details: string) {
  const metadataUrl = getIpfsMetadataUrl(details.trim());

  if (!metadataUrl) {
    return null;
  }

  try {
    const response = await fetch(metadataUrl, {
      next: { revalidate: 300 },
    });

    if (!response.ok) {
      return null;
    }

    const body = (await response.json()) as HatMetadataResponse;
    const name = body.data?.name ?? body.name;

    return name?.trim() || null;
  } catch {
    return null;
  }
}

async function mapWithConcurrency<TValue, TResult>(
  values: TValue[],
  limit: number,
  mapper: (value: TValue, index: number) => Promise<TResult>,
) {
  const results = new Array<TResult>(values.length);
  let nextIndex = 0;

  async function worker() {
    for (;;) {
      const index = nextIndex;
      nextIndex += 1;

      if (index >= values.length) {
        return;
      }

      results[index] = await mapper(values[index], index);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(limit, values.length) }, () => worker()),
  );

  return results;
}

function getTreeEntityId(treeId: number) {
  return `0x${treeId.toString(16).padStart(8, "0")}`;
}

function getDecimalPrettyId(hatId: string) {
  const raw = hatId.toLowerCase().replace(/^0x/, "");
  const chunks = [raw.slice(0, 8)];

  for (let index = 8; index < raw.length; index += 4) {
    chunks.push(raw.slice(index, index + 4));
  }

  return chunks
    .map((chunk) => Number.parseInt(chunk || "0", 16))
    .filter((value, index) => index === 0 || value > 0)
    .join(".");
}

async function getHatLabel(details: string, prettyId: string) {
  const cleanDetails = details.trim();

  if (!cleanDetails) {
    return `Hat ${prettyId}`;
  }

  const metadataName = await resolveHatMetadataName(cleanDetails);

  if (metadataName) {
    return metadataName;
  }

  if (cleanDetails.startsWith("ipfs://")) {
    return `Hat ${prettyId}`;
  }

  return cleanDetails.length > 96
    ? `${cleanDetails.slice(0, 93).trim()}...`
    : cleanDetails;
}

function getHatUrl({ chainId, prettyId, treeId }: {
  chainId: number;
  prettyId: string;
  treeId: number;
}) {
  return `${getHatsAppBaseUrl()}/trees/${chainId}/${treeId}?hatId=${encodeURIComponent(
    prettyId,
  )}`;
}

export function getHatStewardsChainId() {
  return getChainId();
}

export function getHatStewardsTreeId() {
  return getTreeId();
}

export async function listHatOptions(): Promise<HatOptionsResult> {
  const endpoint = getHatsSubgraphUrl();

  if (!endpoint) {
    return {
      hats: [],
      message: "Set HATS_SUBGRAPH_URL to fetch RaidGuild Hats.",
      status: "unavailable",
    };
  }

  const treeId = getTreeId();
  const chainId = getChainId();
  const response = await fetch(endpoint, {
    body: JSON.stringify({
      query: `
        query RaidGuildHatStewards($treeId: ID!) {
          tree(id: $treeId) {
            hats(first: 500, orderBy: id, orderDirection: asc) {
              id
              prettyId
              status
              details
              currentSupply
              wearers {
                id
              }
            }
          }
        }
      `,
      variables: { treeId: getTreeEntityId(treeId) },
    }),
    headers: getHatsSubgraphHeaders(),
    next: { revalidate: 300 },
    method: "POST",
  });

  if (!response.ok) {
    return {
      hats: [],
      message: `Hats subgraph request failed: ${response.status}`,
      status: "unavailable",
    };
  }

  const body = (await response.json()) as HatsGraphResponse;

  if (body.errors?.length) {
    return {
      hats: [],
      message: body.errors.map((error) => error.message).join("; "),
      status: "unavailable",
    };
  }

  const treeHats = body.data?.tree?.hats ?? [];
  const hats = await mapWithConcurrency(
    treeHats,
    METADATA_FETCH_CONCURRENCY,
    async (hat) => {
      const prettyId = hat.prettyId || getDecimalPrettyId(hat.id);

      return {
        currentSupply: Number(hat.currentSupply),
        id: hat.id,
        label: await getHatLabel(hat.details, prettyId),
        prettyId,
        status: hat.status,
        url: getHatUrl({ chainId, prettyId, treeId }),
        wearerCount: hat.wearers.length,
      };
    },
  );

  return {
    hats,
    status: "ready",
  };
}

export function getHatUrlFromPrettyId(prettyId: string) {
  return getHatUrl({
    chainId: getChainId(),
    prettyId,
    treeId: getTreeId(),
  });
}
