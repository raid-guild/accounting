import {
  BadgeDollarSign,
  ChevronDown,
  CircleCheckBig,
  ExternalLink,
  History,
  KeyRound,
  ListChecks,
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
  listHatRoleDetails,
  type HatOptionsResult,
} from "@/lib/hat-stewards/hats";
import type {
  HatRoleDetails,
  HatRoleMetadataItem,
} from "@/lib/hat-stewards/hat-metadata";
import {
  listHatStewardRoleSafes,
  type HatStewardRoleSafe,
} from "@/lib/hat-stewards/role-safes";
import {
  getLifetimeEarningsByReceiver,
  listIncomingStreamsByReceiver,
  listStreamTokenPairsByReceiver,
  getStreamRunwayForStreams,
  getUnwrappableBalancesForStreams,
  type HatStewardLifetimeEarnings,
  type HatStewardLifetimeEarningsResult,
  type HatStewardStream,
  type HatStewardUnwrappableBalance,
} from "@/lib/hat-stewards/streams";

type SearchParams = Promise<{
  modal?: string | string[];
}>;

type SessionState = ReturnType<typeof serializeSession>;

async function waitForE2ERouteDelay() {
  const rawDelay = process.env.E2E_HAT_STEWARDS_DELAY_MS;

  if (
    process.env.NODE_ENV === "production" ||
    process.env.E2E_AUTH_ENABLED !== "true" ||
    !rawDelay
  ) {
    return;
  }

  const delay = Number(rawDelay);

  if (!Number.isInteger(delay) || delay < 0 || delay > 5_000) {
    throw new Error(
      "E2E_HAT_STEWARDS_DELAY_MS must be an integer between 0 and 5000",
    );
  }

  await new Promise((resolve) => setTimeout(resolve, delay));
}

function getQueryValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function formatAddress(address: string) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function getSafeSuperfluidAppUrl(safeUrl: string) {
  const safe = new URL(safeUrl).searchParams.get("safe");
  const appUrl = encodeURIComponent("https://app.superfluid.org");

  return safe
    ? `https://app.safe.global/apps/open?safe=${safe}&appUrl=${appUrl}`
    : safeUrl;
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

function getUnwrappableBalanceSummary({
  balances,
  streams,
}: {
  balances: HatStewardUnwrappableBalance[];
  streams: HatStewardStream[];
}) {
  if (balances.length === 0) {
    const streamTokenSymbols = Array.from(
      new Set(streams.map((stream) => stream.tokenSymbol)),
    );

    if (streamTokenSymbols.length === 1) {
      return {
        detail: "No accrued balance yet",
        value: `0 ${streamTokenSymbols[0]}`,
      };
    }

    return { detail: undefined, value: "No balance" };
  }

  if (balances.length === 1) {
    const [balance] = balances;

    return {
      detail: undefined,
      value: `${formatTokenAmount(balance.amount)} ${balance.tokenSymbol}`,
    };
  }

  return {
    detail: balances
      .map(
        (balance) =>
          `${formatTokenAmount(balance.amount)} ${balance.tokenSymbol}`,
      )
      .join(", "),
    value: "Mixed tokens",
  };
}

function getLifetimeEarningsSummary(
  earnings: HatStewardLifetimeEarnings[],
) {
  if (earnings.length === 0) {
    return { detail: undefined, value: "No earnings yet" };
  }

  if (earnings.length === 1) {
    const [earning] = earnings;

    return {
      detail: undefined,
      value: `${formatTokenAmount(earning.amount)} ${earning.tokenSymbol}`,
    };
  }

  return {
    detail: earnings
      .map(
        (earning) =>
          `${formatTokenAmount(earning.amount)} ${earning.tokenSymbol}`,
      )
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

function ClaimingStreamGuide() {
  const steps = [
    {
      detail:
        "Open the linked role Safe below and connect with the signer wallet for that Safe.",
      title: "Connect to the Safe",
    },
    {
      detail:
        "From Safe Apps, open Superfluid so the unwrap transaction is proposed from the Safe, not a personal wallet.",
      title: "Open Superfluid inside Safe",
    },
    {
      detail:
        "Claim the available streamed balance by unwrapping the Super Token into its underlying token.",
      title: "Unwrap the stream",
    },
    {
      detail:
        "Once the unwrap is executed, send the underlying token from the Safe to your payout address.",
      title: "Send the payout",
    },
  ];

  return (
    <section className="rounded-lg border border-border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-5xl">
          <p className="type-label-sm text-muted-foreground">Claiming</p>
          <h2 className="mt-1 text-xl font-semibold">
            How stewards claim streams
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Streams accrue to the role Safe as Superfluid Super Tokens. To claim
            your stream, open the Safe, unwrap the available balance, and pay
            yourself from the correct role account.
          </p>
        </div>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <ListChecks className="size-5" aria-hidden="true" />
        </span>
      </div>

      <ol className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {steps.map((step, index) => (
          <li
            key={step.title}
            className="rounded-lg border border-border bg-background p-4"
          >
            <div className="flex items-center gap-2">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-sm font-semibold text-primary">
                {index + 1}
              </span>
              <p className="text-sm font-semibold">{step.title}</p>
            </div>
            <p className="mt-3 text-sm text-muted-foreground">{step.detail}</p>
          </li>
        ))}
      </ol>

      <div className="mt-4 flex items-start gap-3 rounded-lg border border-border bg-background p-4 text-sm text-muted-foreground">
        <ShieldCheck
          className="mt-0.5 size-4 shrink-0 text-primary"
          aria-hidden="true"
        />
        <p>
          Confirm the payout address before signing. The visible stream amount
          is projected; the actual claimable balance is the live balance shown
          in Superfluid at the time the Safe transaction is created.
        </p>
      </div>
    </section>
  );
}

function RoleMetadataList({
  icon: Icon,
  items,
}: {
  icon: LucideIcon;
  items: HatRoleMetadataItem[];
}) {
  return (
    <ul className="mt-3 grid gap-2">
      {items.map((item, index) => (
        <li
          key={`${item.label}-${index}`}
          className="flex items-start gap-3 rounded-md border border-border bg-card p-3"
        >
          <Icon
            className="mt-0.5 size-4 shrink-0 text-primary"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="text-sm font-medium">{item.label}</p>
              {item.link ? (
                <a
                  href={item.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Open link for ${item.label}`}
                  className="inline-flex rounded-sm text-primary transition-colors hover:text-primary/80 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
              ) : null}
            </div>
            {item.description ? (
              <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">
                {item.description}
              </p>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

function RoleDetailsDisclosure({ details }: { details?: HatRoleDetails }) {
  if (
    !details ||
    (details.authorities.length === 0 &&
      details.responsibilities.length === 0)
  ) {
    return null;
  }

  const hasBothSections =
    details.authorities.length > 0 && details.responsibilities.length > 0;

  return (
    <details className="group mt-4 rounded-lg border border-border bg-background">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-4 py-3 text-sm font-medium transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <span>View authorities and responsibilities</span>
        <ChevronDown
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div
        className={`grid gap-5 border-t border-border px-4 py-4 ${
          hasBothSections ? "md:grid-cols-2" : ""
        }`}
      >
        {details.authorities.length > 0 ? (
          <section>
            <div className="flex items-center gap-2">
              <KeyRound className="size-4 text-primary" aria-hidden="true" />
              <h3 className="text-sm font-semibold">
                Authorities ({details.authorities.length})
              </h3>
            </div>
            <RoleMetadataList icon={KeyRound} items={details.authorities} />
          </section>
        ) : null}
        {details.responsibilities.length > 0 ? (
          <section>
            <div className="flex items-center gap-2">
              <CircleCheckBig
                className="size-4 text-primary"
                aria-hidden="true"
              />
              <h3 className="text-sm font-semibold">
                Responsibilities ({details.responsibilities.length})
              </h3>
            </div>
            <RoleMetadataList
              icon={CircleCheckBig}
              items={details.responsibilities}
            />
          </section>
        ) : null}
      </div>
    </details>
  );
}

function RoleStreamCard({
  hatRoleDetails,
  lifetimeEarnings,
  lifetimeEarningsAvailable,
  unwrappableBalances,
  roleSafe,
  streams,
}: {
  hatRoleDetails?: HatRoleDetails;
  lifetimeEarnings: HatStewardLifetimeEarnings[];
  lifetimeEarningsAvailable: boolean;
  unwrappableBalances: HatStewardUnwrappableBalance[];
  roleSafe: HatStewardRoleSafe;
  streams: HatStewardStream[];
}) {
  const unwrappableBalance = getUnwrappableBalanceSummary({
    balances: unwrappableBalances,
    streams,
  });
  const lifetimeEarningsSummary = lifetimeEarningsAvailable
    ? getLifetimeEarningsSummary(lifetimeEarnings)
    : {
        detail: undefined,
        value: "Unavailable",
      };

  return (
    <article className="rounded-lg border border-border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="type-label-sm text-muted-foreground">
            {roleSafe.hatPrettyId}
          </p>
          <h2 className="mt-1 text-xl font-semibold">{roleSafe.hatLabel}</h2>
        </div>
        <div className="grid w-full gap-2 text-left sm:w-auto sm:min-w-64">
          <a
            href={getSafeSuperfluidAppUrl(roleSafe.safeUrl)}
            target="_blank"
            rel="noopener noreferrer"
            className="block rounded-md border border-moloch-300 bg-moloch-100/40 px-3 py-2.5 shadow-sm shadow-moloch-200/30 transition-all hover:border-moloch-400 hover:bg-moloch-100/70 focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Open Superfluid in Safe for ${roleSafe.hatLabel}`}
          >
            <div className="flex items-baseline justify-between gap-3">
              <p className="type-label-sm text-muted-foreground">
                Claimable now
              </p>
              <ExternalLink
                className="size-3.5 text-moloch-500"
                aria-hidden="true"
              />
            </div>
            <p className="mt-1 text-xl font-semibold leading-tight text-foreground">
              {unwrappableBalance.value}
            </p>
            {unwrappableBalance.detail ? (
              <p className="mt-1 text-xs text-muted-foreground">
                {unwrappableBalance.detail}
              </p>
            ) : null}
          </a>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <a
          href={roleSafe.hatUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium transition-all hover:bg-muted"
        >
          Hat
          <ExternalLink className="size-3.5" aria-hidden="true" />
        </a>
        <a
          href={roleSafe.safeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium transition-all hover:bg-muted"
        >
          Safe {formatAddress(roleSafe.safeAddress)}
          <ExternalLink className="size-3.5" aria-hidden="true" />
        </a>
      </div>

      <RoleDetailsDisclosure details={hatRoleDetails} />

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
                  {stream.tokenSymbol} / quarter
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {formatTokenAmount(stream.flowRatePerDay)}{" "}
                  {stream.tokenSymbol} / day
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

      <div className="mt-3 flex items-start gap-1.5 px-1 text-xs text-muted-foreground">
        <History className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
        <p>
          Lifetime earnings:{" "}
          <span className="font-medium text-foreground">
            {lifetimeEarningsSummary.value}
          </span>
          {lifetimeEarningsSummary.detail
            ? ` · ${lifetimeEarningsSummary.detail}`
            : null}
        </p>
      </div>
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

  await waitForE2ERouteDelay();

  const canAdmin = canUseAdminAccess(sessionData);
  const emptyHatOptions: HatOptionsResult = { hats: [], status: "ready" };
  const roleSafes = await listHatStewardRoleSafes();
  const activeRoleSafes = roleSafes.filter((roleSafe) => !roleSafe.archivedAt);
  const roleSafeAddresses = activeRoleSafes.map(
    (roleSafe) => roleSafe.safeAddress,
  );
  const [hatOptions, hatRoleDetailsResult, streamsResult, streamTokenPairsResult] =
    await Promise.all([
      canAdmin ? listHatOptions() : Promise.resolve(emptyHatOptions),
      listHatRoleDetails(
        activeRoleSafes.map((roleSafe) => ({
          label: roleSafe.hatLabel,
          prettyId: roleSafe.hatPrettyId,
        })),
      ),
      listIncomingStreamsByReceiver(roleSafeAddresses),
      listStreamTokenPairsByReceiver(roleSafeAddresses),
    ]);
  const allActiveStreams = Array.from(
    streamsResult.streamsByReceiver.values(),
  ).flat();
  const activeStreamTokenPairs = allActiveStreams.map((stream) => ({
    receiver: stream.receiver,
    tokenAddress: stream.tokenAddress,
  }));
  const streamTokenPairs =
    streamTokenPairsResult.status === "ready"
      ? streamTokenPairsResult.tokenPairs
      : activeStreamTokenPairs;
  const lifetimeEarningsRequest: Promise<HatStewardLifetimeEarningsResult> =
    getLifetimeEarningsByReceiver(roleSafeAddresses);
  const [
    runwayResult,
    unwrappableBalancesResult,
    lifetimeEarningsResult,
  ] = await Promise.all([
    getStreamRunwayForStreams(allActiveStreams),
    getUnwrappableBalancesForStreams(streamTokenPairs),
    lifetimeEarningsRequest,
  ]);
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

        <ClaimingStreamGuide />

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
        {streamTokenPairsResult.status === "unavailable" ? (
          <div className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
            {streamTokenPairsResult.message}
          </div>
        ) : null}
        {unwrappableBalancesResult.status === "unavailable" ? (
          <div className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
            {unwrappableBalancesResult.message}
          </div>
        ) : null}
        {lifetimeEarningsResult.status === "unavailable" ? (
          <div className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
            {lifetimeEarningsResult.message}
          </div>
        ) : null}
        {hatRoleDetailsResult.status === "unavailable" ? (
          <div className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
            {hatRoleDetailsResult.message}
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
                  hatRoleDetails={hatRoleDetailsResult.detailsByPrettyId.get(
                    roleSafe.hatPrettyId,
                  )}
                  lifetimeEarnings={
                    lifetimeEarningsResult.earningsByReceiver.get(
                      roleSafe.safeAddress.toLowerCase(),
                    ) ?? []
                  }
                  lifetimeEarningsAvailable={
                    lifetimeEarningsResult.status === "ready"
                  }
                  roleSafe={roleSafe}
                  streams={
                    streamsResult.streamsByReceiver.get(
                      roleSafe.safeAddress.toLowerCase(),
                    ) ?? []
                  }
                  unwrappableBalances={
                    unwrappableBalancesResult.balancesByReceiver.get(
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
