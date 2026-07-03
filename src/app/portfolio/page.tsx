import {
  AlertTriangle,
  CheckCircle2,
  CircleDollarSign,
  PieChart,
  Repeat2,
  WalletCards,
  type LucideIcon,
} from "lucide-react";

import { AppHeader } from "@/components/app-header";
import { DashboardBackLink } from "@/components/dashboard-back-link";
import { AssetAllocationChart } from "@/components/portfolio/asset-allocation-chart";
import { SyncStatusBadge } from "@/components/treasury/sync-status-badge";
import { getAuthSession, serializeSession } from "@/lib/auth/session";
import {
  createFailedTreasuryBalanceSnapshot,
  getTreasuryBalanceSnapshot,
} from "@/lib/treasury/balances";
import { formatCurrency, formatPercent } from "@/lib/portfolio/formatters";
import type {
  TreasuryAssetBalance,
  TreasuryBalanceSnapshot,
} from "@/lib/treasury/types";

const STABLE_SYMBOLS = new Set(["USDC", "xDAI", "wxDAI"]);
const TARGET_STABLE_PERCENT = 25;
const STABLE_TOLERANCE_PERCENT = 5;
const CHART_COLORS = [
  "#bd482d",
  "#837820",
  "#645754",
  "#d25c41",
  "#534a13",
  "#e39b8b",
  "#b5a22c",
];

type AllocationRow = {
  asset: TreasuryAssetBalance;
  color: string;
  percent: number;
  usdValue: number;
};

type AllocationSummary = {
  isUnavailable: boolean;
  isOutOfRange: boolean;
  lowerBound: number;
  otherUsd: number;
  rebalanceAmountUsd: number;
  rebalanceCopy: string;
  stablePercent: number;
  stableUsd: number;
  targetStableUsd: number;
  totalUsd: number;
  upperBound: number;
};

type AccountRow = TreasuryBalanceSnapshot["accounts"][number] & {
  percent: number;
  totalUsdNumber: number;
};

function formatNumber(value: string) {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 6,
    minimumFractionDigits: 2,
  }).format(Number(value));
}

function formatTimestamp(value: string | null) {
  if (!value) {
    return "Not synced yet";
  }

  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function getChainName(chainId: number) {
  switch (chainId) {
    case 1:
      return "Ethereum";
    case 100:
      return "Gnosis";
    case 8453:
      return "Base";
    default:
      return `Chain ${chainId}`;
  }
}

function getAllocationSummary(
  snapshot: TreasuryBalanceSnapshot,
): AllocationSummary {
  const totalUsd = Number(snapshot.totalUsd);
  const stableUsd = snapshot.assets
    .filter((asset) => STABLE_SYMBOLS.has(asset.symbol))
    .reduce((total, asset) => total + Number(asset.usdValue), 0);
  const safeTotalUsd = Number.isFinite(totalUsd) ? totalUsd : 0;
  const safeStableUsd = Number.isFinite(stableUsd) ? stableUsd : 0;
  const otherUsd = Math.max(safeTotalUsd - safeStableUsd, 0);
  const stablePercent =
    safeTotalUsd > 0 ? (safeStableUsd / safeTotalUsd) * 100 : 0;
  const targetStableUsd = safeTotalUsd * (TARGET_STABLE_PERCENT / 100);
  const lowerBound = TARGET_STABLE_PERCENT - STABLE_TOLERANCE_PERCENT;
  const upperBound = TARGET_STABLE_PERCENT + STABLE_TOLERANCE_PERCENT;
  const isUnavailable = safeTotalUsd === 0;
  const isOutOfRange =
    !isUnavailable &&
    (stablePercent < lowerBound || stablePercent > upperBound);
  const rebalanceAmountUsd = Math.abs(safeStableUsd - targetStableUsd);
  let rebalanceCopy =
    "Stable allocation is within tolerance. No rebalance is suggested.";

  if (isUnavailable) {
    rebalanceCopy = "Portfolio value is unavailable until balances sync.";
  } else if (stablePercent > upperBound) {
    rebalanceCopy = `Buy ${formatCurrency(
      rebalanceAmountUsd,
    )} of wETH with stables to return to ${TARGET_STABLE_PERCENT}% stables.`;
  } else if (stablePercent < lowerBound) {
    rebalanceCopy = `Sell ${formatCurrency(
      rebalanceAmountUsd,
    )} of wETH into stables to return to ${TARGET_STABLE_PERCENT}% stables.`;
  }

  return {
    isUnavailable,
    isOutOfRange,
    lowerBound,
    otherUsd,
    rebalanceAmountUsd,
    rebalanceCopy,
    stablePercent,
    stableUsd: safeStableUsd,
    targetStableUsd,
    totalUsd: safeTotalUsd,
    upperBound,
  };
}

function getAllocationRows(
  snapshot: TreasuryBalanceSnapshot,
): AllocationRow[] {
  const totalUsd = Number(snapshot.totalUsd);
  const safeTotalUsd = Number.isFinite(totalUsd) ? totalUsd : 0;

  return snapshot.assets
    .map((asset, index) => {
      const usdValue = Number(asset.usdValue);
      const safeUsdValue = Number.isFinite(usdValue) ? usdValue : 0;

      return {
        asset,
        color: CHART_COLORS[index % CHART_COLORS.length],
        percent: safeTotalUsd > 0 ? (safeUsdValue / safeTotalUsd) * 100 : 0,
        usdValue: safeUsdValue,
      };
    })
    .sort((left, right) => right.usdValue - left.usdValue);
}

function getAccountRows(snapshot: TreasuryBalanceSnapshot): AccountRow[] {
  const totalUsd = Number(snapshot.totalUsd);
  const safeTotalUsd = Number.isFinite(totalUsd) ? totalUsd : 0;

  return snapshot.accounts
    .map((account) => {
      const totalUsdNumber = Number(account.totalUsd);
      const safeAccountUsd = Number.isFinite(totalUsdNumber)
        ? totalUsdNumber
        : 0;

      return {
        ...account,
        percent: safeTotalUsd > 0 ? (safeAccountUsd / safeTotalUsd) * 100 : 0,
        totalUsdNumber: safeAccountUsd,
      };
    })
    .sort((left, right) => right.totalUsdNumber - left.totalUsdNumber);
}

async function getSnapshot() {
  try {
    return await getTreasuryBalanceSnapshot();
  } catch (error) {
    console.error("Failed to load portfolio balance snapshot", error);
    return createFailedTreasuryBalanceSnapshot(
      "Treasury balance cache unavailable",
    );
  }
}

function AccessRequired({
  session,
}: {
  session: ReturnType<typeof serializeSession>;
}) {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <AppHeader initialSession={session} />
      <section className="container-custom py-10">
        <div className="rounded-lg border border-border bg-card p-6 shadow-sm">
          <p className="type-label-sm text-muted-foreground">Portfolio</p>
          <h1 className="mt-2 text-2xl font-semibold">
            Member access required
          </h1>
        </div>
      </section>
    </main>
  );
}

function AllocationFlag({ summary }: { summary: AllocationSummary }) {
  const Icon =
    summary.isUnavailable || summary.isOutOfRange
      ? AlertTriangle
      : CheckCircle2;

  return (
    <section
      className={`rounded-lg border p-5 shadow-sm ${
        summary.isUnavailable
          ? "border-border bg-card"
          : summary.isOutOfRange
            ? "border-primary/35 bg-primary/10"
            : "border-emerald-600/25 bg-emerald-600/10"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${
              summary.isUnavailable
                ? "bg-muted text-muted-foreground"
                : summary.isOutOfRange
                ? "bg-primary text-primary-foreground"
                : "bg-emerald-700 text-white"
            }`}
          >
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <div>
            <p className="type-label-sm text-muted-foreground">
              Stable Allocation
            </p>
            <h2 className="mt-1 text-2xl font-semibold">
              {summary.isUnavailable
                ? "Allocation unavailable"
                : `${formatPercent(summary.stablePercent)}% stables`}
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              {summary.isUnavailable
                ? summary.rebalanceCopy
                : `Target is ${TARGET_STABLE_PERCENT}% stables with an acceptable ${summary.lowerBound}% - ${summary.upperBound}% range.`}
            </p>
          </div>
        </div>
        <span
          className={`rounded-md border px-3 py-1.5 text-sm font-medium ${
            summary.isUnavailable
              ? "border-border bg-background text-muted-foreground"
              : summary.isOutOfRange
              ? "border-primary/30 bg-card text-primary"
              : "border-emerald-700/25 bg-card text-emerald-800"
          }`}
        >
          {summary.isUnavailable
            ? "Unavailable"
            : summary.isOutOfRange
              ? "Rebalance flagged"
              : "Within tolerance"}
        </span>
      </div>
    </section>
  );
}

function MetricCard({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <article className="rounded-lg border border-border bg-card p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="type-label-sm text-muted-foreground">{label}</p>
          <p className="mt-2 text-xl font-semibold">{value}</p>
        </div>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <Icon className="size-5" aria-hidden="true" />
        </span>
      </div>
    </article>
  );
}

function RebalanceCard({ summary }: { summary: AllocationSummary }) {
  return (
    <section className="rounded-lg border border-border bg-card px-4 py-3 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <Repeat2 className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="type-label-sm text-muted-foreground">
              Rebalance Guidance
            </p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              {summary.rebalanceCopy}
            </p>
          </div>
        </div>
        <span className="rounded-md border border-border bg-background px-3 py-1.5 text-sm font-semibold">
          {summary.isOutOfRange
            ? formatCurrency(summary.rebalanceAmountUsd)
            : "No action suggested"}
        </span>
      </div>
    </section>
  );
}

function AssetTable({ rows }: { rows: AllocationRow[] }) {
  return (
    <section className="rounded-lg border border-border bg-card p-3 shadow-sm lg:p-0">
      <table className="mobile-card-table-lg portfolio-asset-table">
        <thead className="border-b border-border text-xs uppercase text-muted-foreground">
          <tr>
            <th className="px-4 py-3 font-medium">Asset</th>
            <th className="px-4 py-3 font-medium">Bucket</th>
            <th className="px-4 py-3 font-medium">Chain</th>
            <th className="px-4 py-3 text-right font-medium">Balance</th>
            <th className="px-4 py-3 text-right font-medium">USD Value</th>
            <th className="px-4 py-3 text-right font-medium">Allocation</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row) => {
            const isStable = STABLE_SYMBOLS.has(row.asset.symbol);

            return (
              <tr key={row.asset.symbol}>
                <td data-label="Asset" data-full="true">
                  <span className="sr-only">Asset: </span>
                  <p className="font-medium">{row.asset.symbol}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {row.asset.name}
                  </p>
                </td>
                <td data-label="Bucket">
                  <span className="sr-only">Bucket: </span>
                  <span
                    className={`inline-flex w-fit justify-self-end rounded-md border px-2 py-0.5 text-xs font-medium ${
                      isStable
                        ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-800"
                        : "border-primary/25 bg-primary/10 text-primary"
                    }`}
                  >
                    {isStable ? "Stable" : "Other"}
                  </span>
                </td>
                <td data-label="Chain">
                  <span className="sr-only">Chain: </span>
                  {row.asset.chainIds.map(getChainName).join(", ")}
                </td>
                <td
                  data-align="right"
                  data-label="Balance"
                  className="font-medium"
                >
                  <span className="sr-only">Balance: </span>
                  {formatNumber(row.asset.balance)} {row.asset.symbol}
                </td>
                <td
                  data-align="right"
                  data-label="USD Value"
                  className="font-medium"
                >
                  <span className="sr-only">USD Value: </span>
                  {formatCurrency(row.usdValue)}
                </td>
                <td
                  data-align="right"
                  data-label="Allocation"
                  className="font-medium"
                >
                  <span className="sr-only">Allocation: </span>
                  {formatPercent(row.percent)}%
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function formatAddress(address: string) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function AccountBreakdown({ rows }: { rows: AccountRow[] }) {
  return (
    <section className="rounded-lg border border-border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="type-label-sm text-muted-foreground">Accounts</p>
          <h2 className="mt-1 text-xl font-semibold">Included holdings</h2>
        </div>
        <WalletCards className="size-5 text-primary" aria-hidden="true" />
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-2">
        {rows.map((account) => (
          <article
            key={account.id}
            className="rounded-lg border border-border bg-background p-4"
          >
            <div className="flex min-w-0 items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="truncate font-semibold">{account.name}</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  {getChainName(account.chainId)}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-semibold">
                  {formatCurrency(account.totalUsdNumber)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {formatPercent(account.percent)}%
                </p>
              </div>
            </div>
            <p className="mt-3 truncate font-mono text-xs text-muted-foreground">
              {account.address ? formatAddress(account.address) : "No address"}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}

export default async function PortfolioPage() {
  const session = serializeSession(await getAuthSession());

  if (!session.authenticated || !session.permissions?.canAccess) {
    return <AccessRequired session={session} />;
  }

  const snapshot = await getSnapshot();
  const summary = getAllocationSummary(snapshot);
  const rows = getAllocationRows(snapshot);
  const accountRows = getAccountRows(snapshot);

  return (
    <main className="min-h-screen bg-background text-foreground">
      <AppHeader initialSession={session} />

      <section className="container-custom grid gap-6 py-8 md:py-12">
        <DashboardBackLink />

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="type-label-sm text-muted-foreground">Portfolio</p>
            <h1 className="mt-2 text-3xl font-semibold">Treasury portfolio</h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              Track the treasury mix against the 25% stablecoin target.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SyncStatusBadge isRefreshing={false} status={snapshot.status} />
            <span className="rounded-md border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground">
              Synced {formatTimestamp(snapshot.syncedAt)}
            </span>
          </div>
        </div>

        <AllocationFlag summary={summary} />

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            icon={CircleDollarSign}
            label="Total Value"
            value={formatCurrency(summary.totalUsd)}
          />
          <MetricCard
            icon={WalletCards}
            label="Stablecoins"
            value={formatCurrency(summary.stableUsd)}
          />
          <MetricCard
            icon={PieChart}
            label="Other Assets"
            value={formatCurrency(summary.otherUsd)}
          />
          <MetricCard
            icon={Repeat2}
            label="Target Stables"
            value={formatCurrency(summary.targetStableUsd)}
          />
        </div>

        <RebalanceCard summary={summary} />
        <AssetAllocationChart
          rows={rows.map((row) => ({
            color: row.color,
            name: row.asset.name,
            percent: row.percent,
            symbol: row.asset.symbol,
            usdValue: row.usdValue,
          }))}
        />

        <div className="grid gap-4">
          <div>
            <p className="type-label-sm text-muted-foreground">
              Tracked Holdings
            </p>
            <h2 className="mt-1 text-xl font-semibold">Asset details</h2>
          </div>
          <AssetTable rows={rows} />
        </div>

        <AccountBreakdown rows={accountRows} />
      </section>
    </main>
  );
}
