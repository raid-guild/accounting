import "server-only";

import {
  getHatIdentityKeys,
  toDecimalHatPrettyId,
} from "@/lib/hat-stewards/hat-ids";
import {
  createHatStewardDeadline,
  getHatStewardRequestTimeoutMs,
} from "@/lib/hat-stewards/deadline";
import {
  isHatMetadataPayload,
  parseHatMetadata,
  parseHatModuleAuthorities,
  type HatMetadata,
  type HatModuleSafeAuthority,
  type HatRoleDetails,
} from "@/lib/hat-stewards/hat-metadata";

const DEFAULT_TREE_ID = 1822;
const DEFAULT_CHAIN_ID = 100;
const DEFAULT_HATS_APP_BASE_URL = "https://app.hatsprotocol.xyz";
const DEFAULT_HATS_API_URL =
  "https://hats-api-production.up.railway.app/graphql";
const DEFAULT_IPFS_GATEWAY_URL = "https://ipfs.filebase.io/ipfs";
const HATS_REQUEST_TIMEOUT_MS = 10_000;
const HATS_PAGE_SIZE = 100;
const HATS_MAX_PAGES = 100;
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
        status: boolean;
      }[];
    } | null;
  };
  errors?: { message: string }[];
};

type HatOptionGraphHat = NonNullable<
  NonNullable<HatsGraphResponse["data"]>["tree"]
>["hats"][number];
type HatDetailsGraphHat = NonNullable<
  NonNullable<HatDetailsGraphResponse["data"]>["tree"]
>["hats"][number];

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
      activePrettyIds: Set<string>;
      detailsByPrettyId: Map<string, HatRoleDetails>;
      status: "ready";
    }
  | {
      activePrettyIds: Set<string>;
      detailsByPrettyId: Map<string, HatRoleDetails>;
      message: string;
      status: "unavailable";
    };

type HatRoleDetailsTarget = {
  label: string;
  prettyId: string;
};

type ResolutionResult<T> =
  | { status: "ready"; value: T }
  | { status: "unavailable"; value: null };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isHatDetailsGraphHat(value: unknown): value is HatDetailsGraphHat {
  return (
    isRecord(value) &&
    typeof value.details === "string" &&
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.prettyId === "string" &&
    value.prettyId.length > 0 &&
    typeof value.status === "boolean"
  );
}

function isHatOptionGraphHat(value: unknown): value is HatOptionGraphHat {
  if (!isRecord(value) || !isHatDetailsGraphHat(value)) {
    return false;
  }

  const record = value as Record<string, unknown>;

  return (
    typeof record.currentSupply === "string" &&
    Array.isArray(record.wearers) &&
    record.wearers.every(
      (wearer) =>
        isRecord(wearer) &&
        typeof wearer.id === "string" &&
        wearer.id.length > 0,
    )
  );
}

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
  return process.env.HATS_IPFS_GATEWAY_URL?.trim() || DEFAULT_IPFS_GATEWAY_URL;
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

async function resolveHatMetadataResult(
  details: string,
  deadlineMs = createHatStewardDeadline(),
  fetcher: typeof fetch = fetch,
): Promise<ResolutionResult<HatMetadata | null>> {
  const metadataUrl = getIpfsMetadataUrl(details.trim());

  if (!metadataUrl) {
    return { status: "ready", value: null };
  }

  try {
    const response = await fetcher(metadataUrl, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(
        getHatStewardRequestTimeoutMs(deadlineMs, HATS_REQUEST_TIMEOUT_MS),
      ),
    });

    if (!response.ok) {
      return { status: "unavailable", value: null };
    }

    const body: unknown = await response.json();

    return isHatMetadataPayload(body)
      ? { status: "ready", value: parseHatMetadata(body) }
      : { status: "unavailable", value: null };
  } catch {
    return { status: "unavailable", value: null };
  }
}

async function resolveHatMetadata(
  details: string,
  deadlineMs = createHatStewardDeadline(),
  fetcher: typeof fetch = fetch,
) {
  return (await resolveHatMetadataResult(details, deadlineMs, fetcher)).value;
}

async function resolveHatModuleAuthorities(
  hatId: string,
  deadlineMs = createHatStewardDeadline(),
  fetcher: typeof fetch = fetch,
): Promise<ResolutionResult<HatModuleSafeAuthority[]>> {
  if (getChainId() !== 100) {
    return { status: "ready", value: [] };
  }

  try {
    const response = await fetcher(getHatsApiUrl(), {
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
      signal: AbortSignal.timeout(
        getHatStewardRequestTimeoutMs(deadlineMs, HATS_REQUEST_TIMEOUT_MS),
      ),
    });

    if (!response.ok) {
      return { status: "unavailable", value: null };
    }

    const body: unknown = await response.json();

    if (
      isRecord(body) &&
      Array.isArray(body.errors) &&
      body.errors.length > 0
    ) {
      return { status: "unavailable", value: null };
    }

    if (!isHatModuleAuthoritiesPayload(body)) {
      return { status: "unavailable", value: null };
    }

    return {
      status: "ready",
      value: parseHatModuleAuthorities(body),
    };
  } catch {
    return { status: "unavailable", value: null };
  }
}

function isHatModuleAuthoritiesPayload(value: unknown) {
  if (!isRecord(value) || !isRecord(value.data)) {
    return false;
  }

  if (
    !Object.prototype.hasOwnProperty.call(value.data, "Gno_hatAuthority")
  ) {
    return false;
  }

  const authority = value.data.Gno_hatAuthority;

  if (authority === null) {
    return true;
  }

  if (!isRecord(authority)) {
    return false;
  }

  return ["hsgOwner", "hsgSigner", "hsgV2Owner", "hsgV2Signer"].every(
    (field) =>
      Array.isArray(authority[field]) &&
      authority[field].every(
        (item) =>
          isRecord(item) &&
          typeof item.safe === "string" &&
          /^0x[0-9a-f]{40}$/i.test(item.safe),
      ),
  );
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

type HatTreePagesResult<T> =
  | { hats: T[]; status: "ready" }
  | { hats: T[]; message: string; status: "unavailable" };

async function fetchHatTreePages<TResponse, THat>({
  deadlineMs = createHatStewardDeadline(),
  endpoint,
  fetcher,
  getHats,
  query,
  source,
}: {
  deadlineMs?: number;
  endpoint: string;
  fetcher: typeof fetch;
  getHats: (body: TResponse) => THat[] | null;
  query: string;
  source: string;
}): Promise<HatTreePagesResult<THat>> {
  const hats: THat[] = [];

  for (let page = 0; page < HATS_MAX_PAGES; page += 1) {
    let response: Response;

    try {
      response = await fetcher(endpoint, {
        body: JSON.stringify({
          query,
          variables: {
            first: HATS_PAGE_SIZE,
            skip: page * HATS_PAGE_SIZE,
            treeId: getTreeEntityId(getTreeId()),
          },
        }),
        headers: getHatsSubgraphHeaders(),
        next: { revalidate: 300 },
        method: "POST",
        signal: AbortSignal.timeout(
          getHatStewardRequestTimeoutMs(deadlineMs, HATS_REQUEST_TIMEOUT_MS),
        ),
      });
    } catch {
      return {
        hats,
        message: `${source} request failed or timed out.`,
        status: "unavailable",
      };
    }

    if (!response.ok) {
      return {
        hats,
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
        hats,
        message: `${source} returned an invalid response.`,
        status: "unavailable",
      };
    }

    if (body.errors?.length) {
      return {
        hats,
        message: body.errors.map((error) => error.message).join("; "),
        status: "unavailable",
      };
    }

    const pageHats = getHats(body);

    if (!pageHats || pageHats.length > HATS_PAGE_SIZE) {
      return {
        hats,
        message: `${source} returned an invalid response.`,
        status: "unavailable",
      };
    }

    hats.push(...pageHats);

    if (pageHats.length < HATS_PAGE_SIZE) {
      return { hats, status: "ready" };
    }
  }

  return {
    hats,
    message: `${source} exceeded the supported pagination limit.`,
    status: "unavailable",
  };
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

export async function listHatOptions(
  fetcher: typeof fetch = fetch,
  deadlineMs = createHatStewardDeadline(),
): Promise<HatOptionsResult> {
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
  const result = await fetchHatTreePages<
    HatsGraphResponse,
    NonNullable<NonNullable<HatsGraphResponse["data"]>["tree"]>["hats"][number]
  >({
    deadlineMs,
    endpoint,
    fetcher,
    getHats: (body) => {
      const hats = body.data?.tree?.hats;

      return Array.isArray(hats) && hats.every(isHatOptionGraphHat)
        ? hats
        : null;
    },
    query: `
      query RaidGuildHatStewards(
        $first: Int!
        $skip: Int!
        $treeId: ID!
      ) {
        tree(id: $treeId) {
          hats(
            first: $first
            orderBy: id
            orderDirection: asc
            skip: $skip
          ) {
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
    source: "Hats subgraph",
  });

  if (result.status === "unavailable") {
    return {
      hats: [],
      message: result.message,
      status: "unavailable",
    };
  }

  const hats = await mapWithConcurrency(
    result.hats,
    METADATA_FETCH_CONCURRENCY,
    async (hat) => {
      const prettyId =
        toDecimalHatPrettyId(hat.prettyId) ??
        toDecimalHatPrettyId(hat.id) ??
        hat.prettyId;
      const metadata = await resolveHatMetadata(
        hat.details,
        deadlineMs,
        fetcher,
      );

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
  fetcher: typeof fetch = fetch,
  deadlineMs = createHatStewardDeadline(),
): Promise<HatRoleDetailsResult> {
  const activePrettyIds = new Set<string>();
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
    return { activePrettyIds, detailsByPrettyId, status: "ready" };
  }

  const endpoint = getHatsSubgraphUrl();

  if (!endpoint) {
    return {
      activePrettyIds,
      detailsByPrettyId,
      message: "Set HATS_SUBGRAPH_URL to fetch Hat role details.",
      status: "unavailable",
    };
  }

  const result = await fetchHatTreePages<
    HatDetailsGraphResponse,
    NonNullable<
      NonNullable<HatDetailsGraphResponse["data"]>["tree"]
    >["hats"][number]
  >({
    deadlineMs,
    endpoint,
    fetcher,
    getHats: (body) => {
      const hats = body.data?.tree?.hats;

      return Array.isArray(hats) && hats.every(isHatDetailsGraphHat)
        ? hats
        : null;
    },
    query: `
      query RaidGuildHatRoleDetails(
        $first: Int!
        $skip: Int!
        $treeId: ID!
      ) {
        tree(id: $treeId) {
          hats(
            first: $first
            orderBy: id
            orderDirection: asc
            skip: $skip
          ) {
            id
            prettyId
            details
            status
          }
        }
      }
    `,
    source: "Hats role details",
  });

  if (result.status === "unavailable") {
    return {
      activePrettyIds,
      detailsByPrettyId,
      message: result.message,
      status: "unavailable",
    };
  }

  const missingTargets = targets.filter((target) => {
    const keys = getHatIdentityKeys([target.prettyId]);

    return !result.hats.some((hat) =>
      Array.from(getHatIdentityKeys([hat.id, hat.prettyId])).some((key) =>
        keys.has(key),
      ),
    );
  });

  if (missingTargets.length > 0) {
    return {
      activePrettyIds,
      detailsByPrettyId,
      message: `Hat role details are incomplete for ${missingTargets
        .map((target) => target.prettyId)
        .join(", ")}.`,
      status: "unavailable",
    };
  }

  const matchingHats = result.hats.filter((hat) =>
    Array.from(getHatIdentityKeys([hat.id, hat.prettyId])).some((key) =>
      targetKeys.has(key),
    ),
  );
  const activeHats = matchingHats.filter((hat) => hat.status);

  for (const hat of activeHats) {
    activePrettyIds.add(
      toDecimalHatPrettyId(hat.prettyId) ??
        toDecimalHatPrettyId(hat.id) ??
        hat.prettyId,
    );
  }

  const resolvedDetails = await mapWithConcurrency(
    activeHats,
    METADATA_FETCH_CONCURRENCY,
    async (hat) => {
      const [metadataResult, moduleAuthoritiesResult] = await Promise.all([
        resolveHatMetadataResult(hat.details, deadlineMs, fetcher),
        resolveHatModuleAuthorities(hat.id, deadlineMs, fetcher),
      ]);

      return {
        metadataResult,
        moduleAuthoritiesResult,
        prettyId:
          toDecimalHatPrettyId(hat.prettyId) ??
          toDecimalHatPrettyId(hat.id) ??
          hat.prettyId,
      };
    },
  );
  const unavailablePrettyIds = new Set<string>();

  for (const {
    metadataResult,
    moduleAuthoritiesResult,
    prettyId,
  } of resolvedDetails) {
    if (
      metadataResult.status === "unavailable" ||
      moduleAuthoritiesResult.status === "unavailable"
    ) {
      unavailablePrettyIds.add(prettyId);
    }

    const metadata = metadataResult.value;
    const moduleAuthorities = moduleAuthoritiesResult.value ?? [];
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

  if (unavailablePrettyIds.size > 0) {
    return {
      activePrettyIds,
      detailsByPrettyId,
      message: `Hat role details are incomplete for ${Array.from(
        unavailablePrettyIds,
      ).join(", ")}.`,
      status: "unavailable",
    };
  }

  return { activePrettyIds, detailsByPrettyId, status: "ready" };
}

export function getHatUrlFromPrettyId(prettyId: string) {
  return getHatUrl({
    chainId: getChainId(),
    prettyId,
    treeId: getTreeId(),
  });
}
