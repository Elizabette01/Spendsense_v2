/** Placeholder cards while the Settings data loads (shape of each section). */
export function SettingsSkeleton() {
  return (
    <div className="flex flex-col gap-8" aria-hidden="true">
      {[3, 3, 3, 2, 3].map((rows, index) => (
        <div key={index} className="flex animate-pulse flex-col gap-4 rounded-card bg-card p-6 shadow-card">
          <div className="h-5 w-40 rounded-icon bg-divider" />
          <div className="h-px bg-divider" />
          {Array.from({ length: rows }, (_, row) => (
            <div key={row} className="flex max-w-200 flex-col gap-2">
              <div className="h-4 w-28 rounded-icon bg-divider" />
              <div className="h-11 rounded-control bg-divider" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
