import {
  BadgeDollarSign,
  ExternalLink,
  ShieldCheck,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import { HatStewardAdminForm } from "@/app/hat-stewards/hat-steward-admin-form";
import { AppHeader } from "@/components/app-header";
import { DashboardBackLink } from "@/components/dashboard-back-link";
import {
  canUseAdminAccess,
  getAuthSession,
  serializeSession,
} from "@/lib/auth/session";
import {
  listHatOptions,
  type HatOptionsResult,
} from "@/lib/hat-stewards/hats";
import {
  listHatStewardRoleSafes,
  type HatStewardRoleSafe,
} from "@/lib/hat-stewards/role-safes";
import {
  listIncomingStreamsByReceiver,
  getStreamRunwayForStreams,
  type HatStewardStream,
} from "@/lib/hat-stewards/streams";

type SearchParams = Promise<{
  modal?: string | string[];
}>;

type SessionState = ReturnType<typeof serializeSession>;

function getQueryValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function formatAddress(address: string) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function formatTokenAmount(value: number) {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: value >= 100 ? 0 : 2,
    minimumFractionDigits: 0,
  }).format(value);
}

function formatRunwayDate(value: string | null) {
  if (!value) {
    return "No projected runout";
  }

  return `Runs out ${new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value))}`;
}

function getProjectedQuarterSummary(streams: HatStewardStream[]) {
  const amountsBySymbol = new Map<string, number>();

  for (const stream of streams) {
    amountsBySymbol.set(
      stream.tokenSymbol,
      (amountsBySymbol.get(stream.tokenSymbol) ?? 0) +
        stream.projectedQuarterAmount,
    );
  }

  const amounts = Array.from(amountsBySymbol.entries()).filter(
    ([, amount]) => amount > 0,
  );

  if (amounts.length === 0) {
    return { detail: undefined, value: "No stream" };
  }

  if (amounts.length === 1) {
    const [symbol, amount] = amounts[0];

    return { detail: undefined, value: `${formatTokenAmount(amount)} ${symbol}` };
  }

  return {
    detail: amounts
      .map(([symbol, amount]) => `${formatTokenAmount(amount)} ${symbol}`)
      .join(", "),
    value: "Mixed tokens",
  };
}

function parseHatStewardModal(value: string | string[] | undefined) {
  const modal = getQueryValue(value);

  return modal === "add-mapping" ? modal : null;
}

function AccessRequired({ session }: { session: SessionState }) {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <AppHeader initialSession={session} />
      <section className="container-custom py-10">
        <div className="rounded-lg border border-border bg-card p-6 shadow-sm">
          <p className="type-label-sm text-muted-foreground">Hat Stewards</p>
          <h1 className="mt-2 text-2xl font-semibold">
            Member access required
          </h1>
        </div>
      </section>
    </main>
  );
}

function MetricCard({
  detail,
  icon: Icon,
  label,
  value,
}: {
  detail?: string;
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border border-border bg-card p-5 shadow-sm">
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="type-label-sm text-muted-foreground">{label}</p>
          <p className="mt-1 text-2xl font-semibold">{value}</p>
          {detail ? (
            <p className="mt-1 text-sm text-muted-foreground">{detail}</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function RoleStreamCard({
  roleSafe,
  streams,
}: {
  roleSafe: HatStewardRoleSafe;
  streams: HatStewardStream[];
}) {
  const projectedQuarter = getProjectedQuarterSummary(streams);

  return (
    <article className="rounded-lg border border-border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="type-label-sm text-muted-foreground">
            {roleSafe.hatPrettyId}
          </p>
          <h2 className="mt-1 text-xl font-semibold">{roleSafe.hatLabel}</h2>
        </div>
        <div className="rounded-md border border-border bg-background px-3 py-2 text-right">
          <p className="type-label-sm text-muted-foreground">Per quarter</p>
          <p className="mt-1 text-lg font-semibold">{projectedQuarter.value}</p>
          {projectedQuarter.detail ? (
            <p className="mt-1 text-xs text-muted-foreground">
              {projectedQuarter.detail}
            </p>
          ) : null}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <a
          href={roleSafe.hatUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium transition-all hover:bg-muted"
        >
          Hat
          <ExternalLink className="size-3.5" aria-hidden="true" />
        </a>
        <a
          href={roleSafe.safeUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium transition-all hover:bg-muted"
        >
          Safe {formatAddress(roleSafe.safeAddress)}
          <ExternalLink className="size-3.5" aria-hidden="true" />
        </a>
      </div>

      {streams.length > 0 ? (
        <div className="mt-5 grid gap-3">
          {streams.map((stream) => (
            <div
              key={stream.id}
              className="grid gap-3 rounded-lg border border-border bg-background p-4 md:grid-cols-[minmax(0,1fr)_auto]"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  {stream.tokenSymbol} stream
                </p>
                <p className="mt-1 font-mono text-xs text-muted-foreground">
                  From {formatAddress(stream.sender)}
                </p>
              </div>
              <div className="text-left md:text-right">
                <p className="text-sm font-semibold">
                  {formatTokenAmount(stream.projectedQuarterAmount)}{" "}
                  {stream.tokenSymbol}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {formatTokenAmount(stream.flowRatePerDay)} / day
                </p>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-5 rounded-lg border border-dashed border-border bg-background p-4 text-sm text-muted-foreground">
          No active incoming Superfluid streams found.
        </div>
      )}
    </article>
  );
}

export default async function HatStewardsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const sessionData = await getAuthSession();
  const session = serializeSession(sessionData);
  const params = await searchParams;
  const modal = parseHatStewardModal(params.modal);

  if (!session.authenticated || !session.permissions?.canAccess) {
    return <AccessRequired session={session} />;
  }

  const canAdmin = canUseAdminAccess(sessionData);
  const emptyHatOptions: HatOptionsResult = { hats: [], status: "ready" };
  const [hatOptions, roleSafes] = await Promise.all([
    canAdmin ? listHatOptions() : Promise.resolve(emptyHatOptions),
    listHatStewardRoleSafes(),
  ]);
  const activeRoleSafes = roleSafes.filter((roleSafe) => !roleSafe.archivedAt);
  const streamsResult = await listIncomingStreamsByReceiver(
    activeRoleSafes.map((roleSafe) => roleSafe.safeAddress),
  );
  const allActiveStreams = Array.from(
    streamsResult.streamsByReceiver.values(),
  ).flat();
  const runwayResult = await getStreamRunwayForStreams(allActiveStreams);
  const projectedQuarter = getProjectedQuarterSummary(allActiveStreams);

  return (
    <main className="min-h-screen bg-background text-foreground">
      <AppHeader initialSession={session} />

      <section className="container-custom grid gap-6 py-8 md:py-12">
        <DashboardBackLink />

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="type-label-sm text-muted-foreground">DAO</p>
            <h1 className="mt-2 text-3xl font-semibold">Hat Stewards</h1>
            <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
              Paid operational roles, their Safes, and active Superfluid streams.
            </p>
          </div>
        </div>

        {canAdmin ? (
          <HatStewardAdminForm
            hatOptions={hatOptions}
            isAddModalOpen={modal === "add-mapping"}
            roleSafes={roleSafes}
          />
        ) : null}

        <div className="grid gap-3 md:grid-cols-3">
          <MetricCard
            icon={ShieldCheck}
            label="Hat Stewards"
            value={activeRoleSafes.length.toString()}
          />
          <MetricCard
            icon={Wallet}
            label="Stream Runway"
            value={
              runwayResult.runway
                ? `${formatTokenAmount(runwayResult.runway.balanceAmount)} ${runwayResult.runway.tokenSymbol}`
                : "Unavailable"
            }
            detail={
              runwayResult.runway
                ? formatRunwayDate(runwayResult.runway.estimatedRunOutAt)
                : "No active sender balance"
            }
          />
          <MetricCard
            icon={BadgeDollarSign}
            label="Projected Quarter"
            value={projectedQuarter.value}
            detail={projectedQuarter.detail}
          />
        </div>

        {streamsResult.status === "unavailable" ? (
          <div className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
            {streamsResult.message}
          </div>
        ) : null}
        {runwayResult.status === "unavailable" ? (
          <div className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
            {runwayResult.message}
          </div>
        ) : null}

        <section className="grid gap-4">
          <div>
            <p className="type-label-sm text-muted-foreground">Streams</p>
            <h2 className="mt-1 text-xl font-semibold">Role funding</h2>
          </div>

          {activeRoleSafes.length > 0 ? (
            <div className="grid gap-4 xl:grid-cols-2">
              {activeRoleSafes.map((roleSafe) => (
                <RoleStreamCard
                  key={roleSafe.id}
                  roleSafe={roleSafe}
                  streams={
                    streamsResult.streamsByReceiver.get(
                      roleSafe.safeAddress.toLowerCase(),
                    ) ?? []
                  }
                />
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
              No Hat Steward Safes have been mapped yet.
            </div>
          )}
        </section>

      </section>
    </main>
  );
}
