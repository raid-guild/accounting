import "server-only";

import { asc, eq } from "drizzle-orm";
import { getAddress, isAddress } from "viem";
import { gnosis } from "viem/chains";

import { getDb } from "@/db";
import { hatStewardRoleSafes } from "@/db/schema";
import { toDecimalHatPrettyId } from "@/lib/hat-stewards/hat-ids";
import { getHatUrlFromPrettyId } from "@/lib/hat-stewards/hats";

export type HatStewardRoleSafe = {
  archivedAt: string | null;
  chainId: number;
  createdAt: string;
  hatId: string;
  hatLabel: string;
  hatPrettyId: string;
  hatUrl: string;
  id: string;
  notes: string | null;
  safeAddress: `0x${string}`;
  safeUrl: string;
  updatedAt: string;
};

export function normalizeRoleSafeAddress(address: string) {
  if (!isAddress(address, { strict: false })) {
    throw new Error("Safe address must be a valid EVM address");
  }

  return getAddress(address);
}

export function getSafeUrl(address: `0x${string}`, chainId: number = gnosis.id) {
  if (chainId === gnosis.id) {
    return `https://app.safe.global/home?safe=gno:${address}`;
  }

  return `https://app.safe.global/home?safe=${chainId}:${address}`;
}

function mapRoleSafe(
  row: typeof hatStewardRoleSafes.$inferSelect,
): HatStewardRoleSafe {
  const safeAddress = normalizeRoleSafeAddress(row.safeAddress);
  const hatPrettyId =
    toDecimalHatPrettyId(row.hatPrettyId) ?? row.hatPrettyId;

  return {
    archivedAt: row.archivedAt?.toISOString() ?? null,
    chainId: row.chainId,
    createdAt: row.createdAt.toISOString(),
    hatId: row.hatId,
    hatLabel: row.hatLabel,
    hatPrettyId,
    hatUrl: getHatUrlFromPrettyId(hatPrettyId),
    id: row.id,
    notes: row.notes,
    safeAddress,
    safeUrl: getSafeUrl(safeAddress, row.chainId),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listHatStewardRoleSafes() {
  const rows = await getDb()
    .select()
    .from(hatStewardRoleSafes)
    .orderBy(asc(hatStewardRoleSafes.archivedAt), asc(hatStewardRoleSafes.hatPrettyId));

  return rows.map(mapRoleSafe);
}

export async function getHatStewardRoleSafe(id: string) {
  const [row] = await getDb()
    .select()
    .from(hatStewardRoleSafes)
    .where(eq(hatStewardRoleSafes.id, id))
    .limit(1);

  return row ? mapRoleSafe(row) : null;
}
