import {
  ACCOUNTING_DATA_REQUEST_TYPES,
  RAIDGUILD_DATA_REQUEST_TYPES,
} from "@/lib/machine-api/auth";
import {
  HAT_STEWARDS_CAPABILITY_ID,
  HAT_STEWARDS_ENDPOINT,
  HAT_STEWARDS_SCHEMA_VERSION,
  PUBLISHED_REPORTS_CAPABILITY_ID,
} from "@/lib/machine-api/capabilities";
import {
  DELEGATION_REGISTRY_ABI,
  getDelegationRegistryConfig,
} from "@/lib/machine-api/registry";
import { MACHINE_REPORT_SLICES } from "@/lib/machine-api/report-slices";
import { getPublicAccountingX402Config } from "@/lib/machine-api/x402";

type CapabilityAuth<TPrimaryType extends string, TTypes> = {
  delegation: {
    registry: ReturnType<typeof getRegistryDiscovery>;
    type: "evm-contract";
  };
  payment: {
    facilitatorUrl: string;
    network: string;
    payTo: `0x${string}`;
    price: string;
    protocol: "x402";
    scheme: "exact";
  };
  signature: {
    domain: {
      chainId: number;
      name: string;
      verifyingContract: `0x${string}`;
      version: string;
    };
    primaryType: TPrimaryType;
    types: TTypes;
  };
};

type PublishedReportsCapability = {
  auth: CapabilityAuth<
    "AccountingDataRequest",
    typeof ACCOUNTING_DATA_REQUEST_TYPES
  >;
  endpointTemplate: string;
  id: typeof PUBLISHED_REPORTS_CAPABILITY_ID;
  methods: ["POST"];
  privacy: {
    excludes: string[];
    visibility: string;
  };
  provenance: string[];
  reportSlices: typeof MACHINE_REPORT_SLICES;
};

type HatStewardsCapability = {
  auth: CapabilityAuth<
    "RaidGuildDataRequest",
    typeof RAIDGUILD_DATA_REQUEST_TYPES
  >;
  completeness: "complete-or-no-charge";
  endpointTemplate: typeof HAT_STEWARDS_ENDPOINT;
  id: typeof HAT_STEWARDS_CAPABILITY_ID;
  methods: ["POST"];
  privacy: {
    excludes: string[];
    visibility: string;
  };
  provenance: string[];
  responseSchema: "/docs/hat-stewards-v1.schema.json";
  schemaVersion: typeof HAT_STEWARDS_SCHEMA_VERSION;
  scope: "active-roles";
};

type AgentsCapability =
  | HatStewardsCapability
  | PublishedReportsCapability;

function getRegistryDiscovery() {
  const config = getDelegationRegistryConfig();

  return {
    address: config.address,
    chainId: config.chainId,
    lookup: {
      abi: DELEGATION_REGISTRY_ABI,
      method: "delegatorOf(address)",
    },
  };
}

export function getAgentsDiscovery() {
  let capabilities: AgentsCapability[] = [];

  try {
    const x402 = getPublicAccountingX402Config();
    const registry = getRegistryDiscovery();

    capabilities = [
      {
        auth: {
          delegation: {
            registry,
            type: "evm-contract",
          },
          payment: {
            facilitatorUrl: x402.facilitatorUrl,
            network: x402.network,
            payTo: x402.payTo,
            price: x402.price,
            protocol: "x402",
            scheme: "exact",
          },
          signature: {
            domain: {
              chainId: registry.chainId,
              name: "RaidGuild Member API Demo",
              verifyingContract: registry.address,
              version: "1",
            },
            primaryType: "AccountingDataRequest",
            types: ACCOUNTING_DATA_REQUEST_TYPES,
          },
        },
        endpointTemplate: "/api/machine/reports/quarters/{quarterId}",
        id: PUBLISHED_REPORTS_CAPABILITY_ID,
        methods: ["POST"],
        privacy: {
          excludes: [
            "draft data",
            "reopened unpublished changes",
            "audit-only metadata",
            "decrypted private notes",
            "raw bank memo data",
            "admin-only records",
          ],
          visibility: "published member-visible accounting data only",
        },
        provenance: [
          "quarter",
          "quarterId",
          "publishedAt",
          "reportExportVersion",
          "reportSlice",
        ],
        reportSlices: MACHINE_REPORT_SLICES,
      },
      {
        auth: {
          delegation: {
            registry,
            type: "evm-contract",
          },
          payment: {
            facilitatorUrl: x402.facilitatorUrl,
            network: x402.network,
            payTo: x402.payTo,
            price: x402.price,
            protocol: "x402",
            scheme: "exact",
          },
          signature: {
            domain: {
              chainId: registry.chainId,
              name: "RaidGuild Machine API",
              verifyingContract: registry.address,
              version: "1",
            },
            primaryType: "RaidGuildDataRequest",
            types: RAIDGUILD_DATA_REQUEST_TYPES,
          },
        },
        completeness: "complete-or-no-charge",
        endpointTemplate: HAT_STEWARDS_ENDPOINT,
        id: HAT_STEWARDS_CAPABILITY_ID,
        methods: ["POST"],
        privacy: {
          excludes: [
            "archived Hat Steward mappings",
            "admin notes",
            "internal database identifiers",
            "mapping audit timestamps",
            "admin-only records",
          ],
          visibility: "active member-visible Hat Steward data only",
        },
        provenance: [
          "generatedAt",
          "schemaVersion",
          "roleMappings",
          "Hats Protocol",
          "Superfluid",
        ],
        responseSchema: "/docs/hat-stewards-v1.schema.json",
        schemaVersion: HAT_STEWARDS_SCHEMA_VERSION,
        scope: "active-roles",
      },
    ];
  } catch {
    capabilities = [];
  }

  return {
    capabilities,
    demo: true,
    name: "RaidGuild Accounting",
    schema: "https://raidguild.org/schemas/agents-discovery-demo-v1",
  };
}
