"use client";

import { Archive, Plus, RotateCcw, Save, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useActionState, useMemo, useState } from "react";

import {
  archiveHatStewardRoleSafe,
  restoreHatStewardRoleSafe,
  saveHatStewardRoleSafeWithState,
  type HatStewardRoleSafeFormState,
} from "@/app/hat-stewards/actions";
import type { HatOption, HatOptionsResult } from "@/lib/hat-stewards/hats";
import type { HatStewardRoleSafe } from "@/lib/hat-stewards/role-safes";

const EMPTY_FORM_STATE: HatStewardRoleSafeFormState = { message: "" };

function getHatOptionLabel(hat: HatOption) {
  return `${hat.prettyId} - ${hat.label}`;
}

function getModalHref(modal: "add-mapping") {
  return `/hat-stewards?modal=${modal}`;
}

function ModalShell({
  children,
  title,
}: {
  children: ReactNode;
  title: string;
}) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[rgba(41,16,10,0.72)] px-4 py-6 backdrop-blur-sm">
      <Link
        href="/hat-stewards"
        scroll={false}
        aria-label="Close modal"
        className="absolute inset-0 cursor-default"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative z-10 max-h-[min(42rem,calc(100vh-3rem))] w-full max-w-3xl overflow-y-auto rounded-lg border border-border bg-card p-5 shadow-xl md:p-6"
      >
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-secondary text-secondary-foreground">
              <ShieldCheck className="size-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="type-label-sm text-muted-foreground">Hat Steward</p>
              <h2 className="text-lg font-semibold">{title}</h2>
            </div>
          </div>
          <Link
            href="/hat-stewards"
            scroll={false}
            className="inline-flex h-8 shrink-0 items-center justify-center rounded-lg border border-border bg-background px-3 text-sm font-medium transition-colors hover:bg-muted"
          >
            Close
          </Link>
        </div>
        {children}
      </div>
    </div>
  );
}

function ManualHatFields() {
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,0.7fr)_minmax(0,1fr)]">
      <label className="grid gap-2">
        <span className="type-label-sm text-muted-foreground">Hat ID</span>
        <input
          name="manualHatPrettyId"
          required
          className="h-11 rounded-md border border-input bg-background px-3 font-mono text-sm outline-none transition-all focus-visible:ring-2 focus-visible:ring-ring"
          placeholder="92.1.5.1.5"
        />
      </label>
      <label className="grid gap-2">
        <span className="type-label-sm text-muted-foreground">Role name</span>
        <input
          name="manualHatLabel"
          required
          className="h-11 rounded-md border border-input bg-background px-3 text-sm outline-none transition-all focus-visible:ring-2 focus-visible:ring-ring"
          placeholder="Angry Dwarf"
        />
      </label>
    </div>
  );
}

export function HatStewardAdminForm({
  hatOptions,
  isAddModalOpen,
  roleSafes,
}: {
  hatOptions: HatOptionsResult;
  isAddModalOpen: boolean;
  roleSafes: HatStewardRoleSafe[];
}) {
  const [query, setQuery] = useState("");
  const [formState, formAction] = useActionState(
    saveHatStewardRoleSafeWithState,
    EMPTY_FORM_STATE,
  );
  const activeMappings = new Set(
    roleSafes.flatMap((roleSafe) => [roleSafe.hatId, roleSafe.hatPrettyId]),
  );
  const hats = hatOptions.hats;
  const hatsReady = hatOptions.status === "ready";
  const filteredHats = useMemo(() => {
    const needle = query.trim().toLowerCase();

    if (!needle) {
      return hats;
    }

    return hats.filter((hat) =>
      `${hat.prettyId} ${hat.label}`.toLowerCase().includes(needle),
    );
  }, [hats, query]);

  return (
    <section className="rounded-lg border border-border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="type-label-sm text-muted-foreground">Admin</p>
          <h2 className="mt-1 text-xl font-semibold">Role Safe mappings</h2>
        </div>
        <Link
          href={getModalHref("add-mapping")}
          scroll={false}
          className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium shadow-sm transition-all hover:border-primary/40 hover:bg-muted"
        >
          <ShieldCheck className="size-5" aria-hidden="true" />
          Add Hat Steward
          <Plus className="size-4 text-muted-foreground" aria-hidden="true" />
        </Link>
      </div>

      {hatOptions.status === "unavailable" ? (
        <div className="mt-4 rounded-lg border border-border bg-background p-4 text-sm text-muted-foreground">
          {hatOptions.message}
        </div>
      ) : null}

      {roleSafes.length > 0 ? (
        <div className="mt-6 grid gap-3">
          {roleSafes.map((roleSafe) => {
            const archived = Boolean(roleSafe.archivedAt);

            return (
              <div
                key={roleSafe.id}
                className="grid gap-3 rounded-lg border border-border bg-background p-4 md:grid-cols-[minmax(0,1fr)_auto]"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{roleSafe.hatLabel}</p>
                  <p className="mt-1 font-mono text-xs text-muted-foreground">
                    {roleSafe.hatPrettyId} - {roleSafe.safeAddress}
                  </p>
                  {roleSafe.notes ? (
                    <p className="mt-2 text-sm text-muted-foreground">
                      {roleSafe.notes}
                    </p>
                  ) : null}
                </div>
                <form
                  action={
                    archived
                      ? restoreHatStewardRoleSafe
                      : archiveHatStewardRoleSafe
                  }
                >
                  <input type="hidden" name="id" value={roleSafe.id} />
                  <button
                    type="submit"
                    className="inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-card px-3 text-sm font-medium transition-all hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {archived ? (
                      <RotateCcw className="size-4" aria-hidden="true" />
                    ) : (
                      <Archive className="size-4" aria-hidden="true" />
                    )}
                    {archived ? "Restore" : "Archive"}
                  </button>
                </form>
              </div>
            );
          })}
        </div>
      ) : null}

      {isAddModalOpen ? (
        <ModalShell title="Add Hat Steward">
          <form action={formAction} className="grid gap-4">
            {hatsReady ? (
              <div className="grid gap-2">
                <label
                  htmlFor="hatSearch"
                  className="type-label-sm text-muted-foreground"
                >
                  Hat
                </label>
                <input
                  id="hatSearch"
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="h-11 rounded-md border border-input bg-background px-3 text-sm outline-none transition-all focus-visible:ring-2 focus-visible:ring-ring"
                  placeholder="Search hats"
                />
                <select
                  name="hatId"
                  required
                  className="min-h-11 rounded-md border border-input bg-background px-3 py-2 text-sm outline-none transition-all focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Select a Hat</option>
                  {filteredHats.map((hat) => (
                    <option key={hat.id} value={hat.prettyId}>
                      {getHatOptionLabel(hat)}
                      {activeMappings.has(hat.prettyId) ? " (mapped)" : ""}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <ManualHatFields />
            )}

            <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <label className="grid gap-2">
                <span className="type-label-sm text-muted-foreground">
                  Safe address
                </span>
                <input
                  name="safeAddress"
                  required
                  aria-invalid={formState.field === "safeAddress"}
                  aria-describedby={
                    formState.field === "safeAddress"
                      ? "safeAddressError"
                      : undefined
                  }
                  className="h-11 rounded-md border border-input bg-background px-3 font-mono text-sm outline-none transition-all focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20"
                  placeholder="0x..."
                />
                {formState.field === "safeAddress" ? (
                  <span id="safeAddressError" className="text-sm text-destructive">
                    {formState.message}
                  </span>
                ) : null}
              </label>
              <label className="grid gap-2">
                <span className="type-label-sm text-muted-foreground">Notes</span>
                <input
                  name="notes"
                  className="h-11 rounded-md border border-input bg-background px-3 text-sm outline-none transition-all focus-visible:ring-2 focus-visible:ring-ring"
                  placeholder="Optional"
                />
              </label>
            </div>

            <button
              type="submit"
              className="inline-flex h-10 w-fit cursor-pointer items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-all hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Save className="size-4" aria-hidden="true" />
              Save mapping
            </button>
          </form>
        </ModalShell>
      ) : null}
    </section>
  );
}
