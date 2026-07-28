import "server-only";

import {
  getHatIdentityKeys,
  toDecimalHatPrettyId,
} from "@/lib/hat-stewards/hat-ids";
import {
  parseHatMetadata,
  parseHatModuleAuthorities,
  type HatMetadata,
  type HatModuleSafeAuthority,
  type HatRoleDetails,
} from "@/lib/hat-stewards/hat-metadata";

const DEFAULT_TREE_ID = 92;
const DEFAULT_CHAIN_ID = 100;
const DEFAULT_HATS_APP_BASE_URL = "https://app.hatsprotocol.xyz";
const DEFAULT_HATS_API_URL =
  "https://hats-api-production.up.railway.app/graphql";
const DEFAULT_IPFS_GATEWAY_URL = "https://ipfs.io/ipfs";
const HATS_REQUEST_TIMEOUT_MS = 10_000;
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

type HatDetailsGraphResponse = {
  data?: {
    tree?: {
      hats: {
        details: string;
        id: string;
        prettyId: string;
      }[];
    } | null;
  };
  errors?: { message: string }[];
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

export type HatRoleDetailsResult =
  | {
      detailsByPrettyId: Map<string, HatRoleDetails>;
      status: "ready";
    }
  | {
      detailsByPrettyId: Map<string, HatRoleDetails>;
      message: string;
      status: "unavailable";
    };

type HatRoleDetailsTarget = {
  label: string;
  prettyId: string;
};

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

function getHatsApiUrl() {
  return process.env.HATS_API_URL?.trim() || DEFAULT_HATS_API_URL;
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

async function resolveHatMetadata(details: string) {
  const metadataUrl = getIpfsMetadataUrl(details.trim());

  if (!metadataUrl) {
    return null;
  }

  try {
    const response = await fetch(metadataUrl, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(HATS_REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      return null;
    }

    return parseHatMetadata(await response.json());
  } catch {
    return null;
  }
}

async function resolveHatModuleAuthorities(hatId: string) {
  if (getChainId() !== 100) {
    return [];
  }

  try {
    const response = await fetch(getHatsApiUrl(), {
      body: JSON.stringify({
        query: `
          query GetModuleAuthorities($id: ID!) {
            Gno_hatAuthority(id: $id) {
              hsgOwner {
                safe
              }
              hsgSigner {
                safe
              }
              hsgV2Owner {
                safe
              }
              hsgV2Signer {
                safe
              }
            }
          }
        `,
        variables: { id: hatId },
      }),
      headers: { "content-type": "application/json" },
      next: { revalidate: 300 },
      method: "POST",
      signal: AbortSignal.timeout(HATS_REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      return [];
    }

    return parseHatModuleAuthorities(await response.json());
  } catch {
    return [];
  }
}

function getSafeAuthorityItem(
  authority: HatModuleSafeAuthority,
  roleName: string,
) {
  const safe = authority.safeAddress;

  return {
    label:
      authority.kind === "safe-owner"
        ? `Edit Safe multisig for ${roleName}`
        : `Safe access for ${roleName}`,
    link: `https://app.safe.global/home?safe=gno:${safe}`,
  };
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

function getHatLabel(
  details: string,
  prettyId: string,
  metadata: HatMetadata | null,
) {
  const cleanDetails = details.trim();

  if (!cleanDetails) {
    return `Hat ${prettyId}`;
  }

  if (metadata?.name) {
    return metadata.name;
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
  const decimalPrettyId = toDecimalHatPrettyId(prettyId) ?? prettyId;

  return `${getHatsAppBaseUrl()}/trees/${chainId}/${treeId}?hatId=${encodeURIComponent(
    decimalPrettyId,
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
      const prettyId =
        toDecimalHatPrettyId(hat.prettyId) ??
        toDecimalHatPrettyId(hat.id) ??
        hat.prettyId;
      const metadata = await resolveHatMetadata(hat.details);

      return {
        currentSupply: Number(hat.currentSupply),
        id: hat.id,
        label: getHatLabel(hat.details, prettyId, metadata),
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

export async function listHatRoleDetails(
  targets: readonly HatRoleDetailsTarget[],
): Promise<HatRoleDetailsResult> {
  const detailsByPrettyId = new Map<string, HatRoleDetails>();
  const targetKeys = getHatIdentityKeys(
    targets.map((target) => target.prettyId),
  );
  const roleNamesByPrettyId = new Map(
    targets.map((target) => [
      toDecimalHatPrettyId(target.prettyId) ?? target.prettyId,
      target.label,
    ]),
  );

  if (targetKeys.size === 0) {
    return { detailsByPrettyId, status: "ready" };
  }

  const endpoint = getHatsSubgraphUrl();

  if (!endpoint) {
    return {
      detailsByPrettyId,
      message: "Set HATS_SUBGRAPH_URL to fetch Hat role details.",
      status: "unavailable",
    };
  }

  let response: Response;

  try {
    response = await fetch(endpoint, {
      body: JSON.stringify({
        query: `
          query RaidGuildHatRoleDetails($treeId: ID!) {
            tree(id: $treeId) {
              hats(first: 500, orderBy: id, orderDirection: asc) {
                id
                prettyId
                details
              }
            }
          }
        `,
        variables: { treeId: getTreeEntityId(getTreeId()) },
      }),
      headers: getHatsSubgraphHeaders(),
      next: { revalidate: 300 },
      method: "POST",
      signal: AbortSignal.timeout(HATS_REQUEST_TIMEOUT_MS),
    });
  } catch {
    return {
      detailsByPrettyId,
      message: "Hats role details request failed.",
      status: "unavailable",
    };
  }

  if (!response.ok) {
    return {
      detailsByPrettyId,
      message: `Hats role details request failed: ${response.status}`,
      status: "unavailable",
    };
  }

  let body: HatDetailsGraphResponse;

  try {
    body = (await response.json()) as HatDetailsGraphResponse;
  } catch {
    return {
      detailsByPrettyId,
      message: "Hats role details returned an invalid response.",
      status: "unavailable",
    };
  }

  if (body.errors?.length) {
    return {
      detailsByPrettyId,
      message: body.errors.map((error) => error.message).join("; "),
      status: "unavailable",
    };
  }

  const matchingHats = (body.data?.tree?.hats ?? []).filter((hat) =>
    Array.from(getHatIdentityKeys([hat.id, hat.prettyId])).some((key) =>
      targetKeys.has(key),
    ),
  );
  const resolvedDetails = await mapWithConcurrency(
    matchingHats,
    METADATA_FETCH_CONCURRENCY,
    async (hat) => {
      const [metadata, moduleAuthorities] = await Promise.all([
        resolveHatMetadata(hat.details),
        resolveHatModuleAuthorities(hat.id),
      ]);

      return {
        metadata,
        moduleAuthorities,
        prettyId:
          toDecimalHatPrettyId(hat.prettyId) ??
          toDecimalHatPrettyId(hat.id) ??
          hat.prettyId,
      };
    },
  );

  for (const { metadata, moduleAuthorities, prettyId } of resolvedDetails) {
    const roleName =
      roleNamesByPrettyId.get(prettyId) ?? metadata?.name ?? `Hat ${prettyId}`;
    const authorities = [
      ...moduleAuthorities.map((authority) =>
        getSafeAuthorityItem(authority, roleName),
      ),
      ...(metadata?.authorities ?? []),
    ];
    const responsibilities = metadata?.responsibilities ?? [];

    if (
      authorities.length > 0 ||
      responsibilities.length > 0
    ) {
      detailsByPrettyId.set(prettyId, {
        authorities,
        responsibilities,
      });
    }
  }

  return { detailsByPrettyId, status: "ready" };
}

export function getHatUrlFromPrettyId(prettyId: string) {
  return getHatUrl({
    chainId: getChainId(),
    prettyId,
    treeId: getTreeId(),
  });
}
