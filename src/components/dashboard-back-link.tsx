import { ArrowLeft } from "lucide-react";
import Link from "next/link";

export function DashboardBackLink() {
  return (
    <Link
      href="/"
      className="inline-flex h-8 w-fit shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-sm font-medium text-foreground transition-all hover:bg-muted"
    >
      <ArrowLeft data-icon="inline-start" />
      Dashboard
    </Link>
  );
}
