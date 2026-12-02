export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Cargando casos" className="space-y-8">
      <div className="h-8 w-40 animate-pulse rounded bg-surface-muted" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="overflow-hidden rounded-lg border border-border bg-surface">
            <div className="aspect-video animate-pulse bg-surface-muted" />
            <div className="space-y-2 p-4">
              <div className="h-4 w-2/3 animate-pulse rounded bg-surface-muted" />
              <div className="h-3 w-1/3 animate-pulse rounded bg-surface-muted" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
