function SkeletonBlock({ className }: { className: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-md bg-muted ${className}`}
    />
  );
}

export default function HatStewardsLoading() {
  return (
    <main
      aria-busy="true"
      aria-label="Loading Hat Stewards"
      className="min-h-screen bg-background text-foreground"
    >
      <div
        aria-hidden="true"
        className="min-h-16 border-b border-moloch-800 bg-moloch-800"
      />

      <section className="container-custom grid gap-6 py-8 md:py-12">
        <p className="sr-only" role="status">
          Loading Hat Stewards
        </p>

        <SkeletonBlock className="h-5 w-36" />

        <div>
          <p className="type-label-sm text-muted-foreground">DAO</p>
          <h1 className="mt-2 text-3xl font-semibold">Hat Stewards</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Loading role funding and stream balances…
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {Array.from({ length: 3 }, (_, index) => (
            <div
              key={index}
              aria-hidden="true"
              className="rounded-lg border border-border bg-card p-5 shadow-sm"
            >
              <div className="flex items-center gap-3">
                <SkeletonBlock className="size-10 shrink-0" />
                <div className="grid flex-1 gap-2">
                  <SkeletonBlock className="h-3 w-24" />
                  <SkeletonBlock className="h-7 w-32 max-w-full" />
                </div>
              </div>
            </div>
          ))}
        </div>

        <div
          aria-hidden="true"
          className="rounded-lg border border-border bg-card p-5 shadow-sm"
        >
          <SkeletonBlock className="h-4 w-24" />
          <SkeletonBlock className="mt-3 h-6 w-64 max-w-full" />
          <SkeletonBlock className="mt-3 h-4 w-full max-w-3xl" />
          <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => (
              <SkeletonBlock key={index} className="h-28 w-full" />
            ))}
          </div>
        </div>

        <section className="grid gap-4" aria-hidden="true">
          <div>
            <SkeletonBlock className="h-3 w-20" />
            <SkeletonBlock className="mt-3 h-6 w-36" />
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <SkeletonBlock className="h-64 w-full" />
            <SkeletonBlock className="h-64 w-full" />
          </div>
        </section>
      </section>
    </main>
  );
}
