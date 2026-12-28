import { Layers3 } from "lucide-react";
import { cn } from "./cn";

export function Spinner() {
  return (
    <svg
      data-slot="spinner"
      aria-hidden="true"
      viewBox="0 0 20 20"
      width="16"
      height="16"
      className="shrink-0"
      stroke="currentColor"
      strokeLinecap="round"
      strokeWidth="2.3"
    >
      {Array.from({ length: 8 }, (_, i) => (
        <path
          key={i}
          d="M10 2v3.6"
          transform={"rotate(" + i * 45 + " 10 10)"}
          opacity={0.23 + i * 0.11}
        />
      ))}
    </svg>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      data-slot="skeleton"
      className={cn("rounded-md motion-safe:animate-pulse", className)}
    />
  );
}

export function TableSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label}>
      {Array.from({ length: 5 }, (_, i) => (
        <div
          key={i}
          className="grid grid-cols-[2fr_1fr_1fr_1fr] gap-5 px-6 py-4"
        >
          <Skeleton className={i % 2 ? "h-4 w-3/4" : "h-4"} />
          <Skeleton className="h-4" />
          <Skeleton className="h-4" />
          <Skeleton className="h-4 w-3/4" />
        </div>
      ))}
    </div>
  );
}

function Panel({ rows = 3 }: { rows?: number }) {
  return (
    <div className="card">
      <div className="cardhead">
        <Skeleton className="size-5" />
        <Skeleton className="h-5 w-36" />
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <section key={i}>
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="mt-5 h-4 w-1/4" />
          <Skeleton className="mt-2 h-11" />
        </section>
      ))}
    </div>
  );
}

export function PageSkeleton({ path }: { path: string }) {
  return (
    <div role="status" aria-label="Loading page">
      <div className="heading">
        <div className="w-full">
          <div className="flex items-center gap-3">
            <Skeleton className="h-9 w-1/3" />
            <Spinner />
          </div>
          <Skeleton className="mt-3 h-4 w-2/3" />
        </div>
      </div>
      {path === "/" ? (
        <div className="overview">
          <div className="stat-grid">
            {[1, 2, 3, 4].map((k) => (
              <div className="card statistic" key={k}>
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="mt-4 h-9 w-3/4" />
              </div>
            ))}
          </div>
          <div className="overview-grid">
            <Skeleton className="h-80 rounded-xl" />
            <div className="card dash-panel">
              <Skeleton className="h-5 w-1/2" />
              <div className="breakdown">
                <Skeleton className="donut aspect-square rounded-full" />
                <div>
                  {[1, 2, 3, 4].map((n) => (
                    <Skeleton key={n} className="my-5 h-4" />
                  ))}
                </div>
              </div>
            </div>
            <div className="card source-table">
              <TableSkeleton label="Loading records" />
            </div>
            <div className="card dash-panel">
              <Skeleton className="w-1/2 h-5" />
              {[1, 2, 3, 4].map((n) => (
                <Skeleton className="mt-6 h-6" key={n} />
              ))}
            </div>
          </div>
        </div>
      ) : path === "/quality" ? (
        <>
          <div className="metrics">
            {[1, 2, 3, 4].map((n) => (
              <div className="card" key={n}>
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="mt-3 h-8 w-3/4" />
              </div>
            ))}
          </div>
          <div className="card">
            <TableSkeleton label="Loading source totals" />
          </div>
          <Skeleton className="mt-5 h-64 rounded-xl" />
        </>
      ) : path === "/explorer" ? (
        <div className="columns">
          <Panel />
          <div className="stack">
            <Skeleton className="h-64 rounded-xl max-[660px]:row-start-1 max-[660px]:h-44" />
            <Panel rows={1} />
          </div>
        </div>
      ) : (
        <Panel />
      )}
    </div>
  );
}

export function WorkspaceSkeleton({
  path,
  folded,
  drawer,
  collapsed,
}: {
  path: string;
  folded: boolean;
  drawer: boolean;
  collapsed: Record<string, boolean>;
}) {
  return (
    <div className={folded ? "shell fold" : drawer ? "shell drawer" : "shell"}>
      <aside aria-hidden="true">
        <div className="brand">
          <div className="logo">
            <Layers3 size={23} />
          </div>
          {!folded && "Clarity"}
        </div>
        {["Workspace", "Operations", "Resources"].map((group) => (
          <div key={group} className={folded ? "pt-4" : "px-3 pt-8"}>
            {!folded && <Skeleton className="h-3 w-1/2" />}
            {(folded || !collapsed[group]) &&
              Array.from(
                {
                  length:
                    group === "Resources" ? 1 : group === "Workspace" ? 3 : 2,
                },
                (_, i) => (
                  <Skeleton
                    key={i}
                    className={folded ? "mb-1 h-8" : "mt-5 h-5"}
                  />
                ),
              )}
          </div>
        ))}
      </aside>
      <div className="workspace">
        <header>
          <Skeleton className="size-5" />
          <Skeleton className="h-4 w-36" />
        </header>
        <main>
          <PageSkeleton path={path} />
        </main>
      </div>
    </div>
  );
}
