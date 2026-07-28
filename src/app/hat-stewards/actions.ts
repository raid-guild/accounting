"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq, ne } from "drizzle-orm";
import { gnosis } from "viem/chains";

import { getDb } from "@/db";
import { hatStewardRoleSafes } from "@/db/schema";
import { canUseAdminAccess, getAuthSession } from "@/lib/auth/session";
import { writeAuditEvent } from "@/lib/audit";
import {
  getHatIdentityKeys,
  toDecimalHatPrettyId,
} from "@/lib/hat-stewards/hat-ids";
import { listHatOptions } from "@/lib/hat-stewards/hats";
import {
  getHatStewardRoleSafe,
  normalizeRoleSafeAddress,
} from "@/lib/hat-stewards/role-safes";

const HAT_STEWARDS_PATH = "/hat-stewards";

export type HatStewardRoleSafeFormState = {
  field?: "hatId" | "safeAddress";
  message: string;
};

function getString(formData: FormData, key: string) {
  const value = formData.get(key);

  return typeof value === "string" ? value.trim() : "";
}

async function requireAdminSession() {
  const session = await getAuthSession();

  if (!canUseAdminAccess(session)) {
    throw new Error("Admin access required");
  }

  return session;
}

async function getSelectedHat(hatId: string) {
  const hats = await listHatOptions();

  if (hats.status !== "ready") {
    throw new Error("Hats list is unavailable");
  }

  const hat = hats.hats.find(
    (option) => option.id === hatId || option.prettyId === hatId,
  );

  if (!hat) {
    throw new Error("Selected hat was not found in the RaidGuild tree");
  }

  return hat;
}

async function getHatFromForm(formData: FormData) {
  const hatId = getString(formData, "hatId");

  if (hatId) {
    const hat = await getSelectedHat(hatId);

    return {
      id: hat.id,
      label: hat.label,
      prettyId: hat.prettyId,
    };
  }

  const manualHatPrettyId = getString(formData, "manualHatPrettyId");
  const manualHatLabel = getString(formData, "manualHatLabel");

  if (!manualHatPrettyId || !manualHatLabel) {
    throw new Error("Hat is required");
  }

  const decimalPrettyId = toDecimalHatPrettyId(manualHatPrettyId);

  if (!decimalPrettyId) {
    throw new Error("Manual Hat ID must use dotted decimal or hexadecimal format");
  }

  return {
    id: decimalPrettyId,
    label: manualHatLabel,
    prettyId: decimalPrettyId,
  };
}

type HatIdentity = {
  id: string;
  prettyId: string;
};

async function getConflictingHatStewardRoleSafe(
  hat: HatIdentity,
  ignoredId?: string,
) {
  const query = getDb()
    .select({
      hatId: hatStewardRoleSafes.hatId,
      hatPrettyId: hatStewardRoleSafes.hatPrettyId,
      id: hatStewardRoleSafes.id,
    })
    .from(hatStewardRoleSafes);
  const rows = ignoredId
    ? await query.where(ne(hatStewardRoleSafes.id, ignoredId))
    : await query;
  const requestedKeys = getHatIdentityKeys([hat.id, hat.prettyId]);

  return (
    rows.find((row) => {
      const storedKeys = getHatIdentityKeys([row.hatId, row.hatPrettyId]);

      return Array.from(storedKeys).some((key) => requestedKeys.has(key));
    }) ?? null
  );
}

async function assertHatIsAvailable(hat: HatIdentity, ignoredId?: string) {
  const conflictingRoleSafe = await getConflictingHatStewardRoleSafe(
    hat,
    ignoredId,
  );

  if (conflictingRoleSafe) {
    throw new Error("Hat is already assigned to another Steward Safe");
  }
}

export async function saveHatStewardRoleSafe(formData: FormData) {
  const session = await requireAdminSession();
  const id = getString(formData, "id");
  const notes = getString(formData, "notes");
  const safeAddress = normalizeRoleSafeAddress(getString(formData, "safeAddress"));
  const hat = await getHatFromForm(formData);
  const db = getDb();

  if (id) {
    await assertHatIsAvailable(hat, id);

    await db
      .update(hatStewardRoleSafes)
      .set({
        chainId: gnosis.id,
        hatId: hat.id,
        hatLabel: hat.label,
        hatPrettyId: hat.prettyId,
        notes: notes || null,
        safeAddress,
      })
      .where(eq(hatStewardRoleSafes.id, id));

    await writeAuditEvent({
      action: "update",
      actorWalletAddress: session.address,
      metadata: { hatPrettyId: hat.prettyId },
      subjectId: id,
      subjectTable: "hat_steward_role_safes",
      summary: "Updated Hat Steward role Safe",
    });
  } else {
    const existingRoleSafe = await getConflictingHatStewardRoleSafe(hat);
    const values = {
      archivedAt: null,
      chainId: gnosis.id,
      hatId: hat.id,
      hatLabel: hat.label,
      hatPrettyId: hat.prettyId,
      notes: notes || null,
      safeAddress,
    };
    const [roleSafe] = existingRoleSafe
      ? await db
          .update(hatStewardRoleSafes)
          .set(values)
          .where(eq(hatStewardRoleSafes.id, existingRoleSafe.id))
          .returning()
      : await db
          .insert(hatStewardRoleSafes)
          .values(values)
          .returning();

    await writeAuditEvent({
      action: existingRoleSafe ? "update" : "create",
      actorWalletAddress: session.address,
      metadata: { hatPrettyId: hat.prettyId },
      subjectId: roleSafe.id,
      subjectTable: "hat_steward_role_safes",
      summary: "Saved Hat Steward role Safe",
    });
  }

  revalidatePath(HAT_STEWARDS_PATH);
  redirect(HAT_STEWARDS_PATH);
}

export async function saveHatStewardRoleSafeWithState(
  _previousState: HatStewardRoleSafeFormState,
  formData: FormData,
): Promise<HatStewardRoleSafeFormState> {
  try {
    await saveHatStewardRoleSafe(formData);
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "Safe address must be a valid EVM address"
    ) {
      return {
        field: "safeAddress",
        message: "Enter a valid EVM Safe address.",
      };
    }

    if (
      error instanceof Error &&
      error.message === "Hat is already assigned to another Steward Safe"
    ) {
      return {
        field: "hatId",
        message: "That Hat is already assigned to another Steward Safe.",
      };
    }

    throw error;
  }

  return { message: "" };
}

export async function archiveHatStewardRoleSafe(formData: FormData) {
  const session = await requireAdminSession();
  const id = getString(formData, "id");

  if (!id) {
    throw new Error("Hat Steward mapping is required");
  }

  const roleSafe = await getHatStewardRoleSafe(id);

  if (!roleSafe) {
    throw new Error("Hat Steward mapping not found");
  }

  await getDb()
    .update(hatStewardRoleSafes)
    .set({ archivedAt: new Date() })
    .where(eq(hatStewardRoleSafes.id, id));

  await writeAuditEvent({
    action: "update",
    actorWalletAddress: session.address,
    metadata: { hatPrettyId: roleSafe.hatPrettyId },
    subjectId: id,
    subjectTable: "hat_steward_role_safes",
    summary: "Archived Hat Steward role Safe",
  });

  revalidatePath(HAT_STEWARDS_PATH);
  redirect(HAT_STEWARDS_PATH);
}

export async function restoreHatStewardRoleSafe(formData: FormData) {
  const session = await requireAdminSession();
  const id = getString(formData, "id");

  if (!id) {
    throw new Error("Hat Steward mapping is required");
  }

  const roleSafe = await getHatStewardRoleSafe(id);

  if (!roleSafe) {
    throw new Error("Hat Steward mapping not found");
  }

  await getDb()
    .update(hatStewardRoleSafes)
    .set({ archivedAt: null })
    .where(eq(hatStewardRoleSafes.id, id));

  await writeAuditEvent({
    action: "update",
    actorWalletAddress: session.address,
    metadata: { hatPrettyId: roleSafe.hatPrettyId },
    subjectId: id,
    subjectTable: "hat_steward_role_safes",
    summary: "Restored Hat Steward role Safe",
  });

  revalidatePath(HAT_STEWARDS_PATH);
  redirect(HAT_STEWARDS_PATH);
}
