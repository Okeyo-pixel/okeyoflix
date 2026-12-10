import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import { TimeAgo } from "@/components/ui/TimeAgo";
import { catalogCount, catalogExportedAt } from "@/lib/catalog";
import { liveJobStatus } from "@/lib/live";

export const metadata: Metadata = { title: "Status" };

async function loadStatus() {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  const [exportedAt, count, live] = await Promise.all([
    catalogExportedAt(),
    catalogCount(),
    liveJobStatus(),
  ]);
  return { exportedAt, count, live };
}

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-GB", {
        timeZone: "Africa/Nairobi",
        dateStyle: "medium",
        timeStyle: "short",
      }) + " EAT"
    : "unknown";

/** Plain status page (BUILD_PLAN Phase 10, Stage B): when each automatic job last updated the site. */
export default async function StatusPage() {
  const { exportedAt, count, live } = await loadStatus();
  const rows: { name: string; at: string | null; detail: string }[] = [
    {
      name: "Live TV job (every 6 hours)",
      at: live.checkedAt,
      detail: `${live.visible} of ${live.approved} channels live now${live.fromJob ? "" : " (from the last full publish: the live job hasn't written yet)"}`,
    },
    {
      name: "Catalog / daily refresh",
      at: exportedAt,
      detail: `${count.toLocaleString("en-GB")} titles in the catalog being served`,
    },
  ];
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 pt-24 pb-12 md:px-12">
      <h1 className="text-2xl font-bold md:text-3xl">Status</h1>
      <p className="text-sm text-muted">
        Times are when each job last put new data on the site. A job that stops shows here as an old
        time. Start one by hand from GitHub: Actions, pick the workflow, Run workflow.
      </p>
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.name} className="rounded-lg border border-line bg-elevated p-4">
            <h2 className="font-semibold">{r.name}</h2>
            <p className="mt-1 text-sm">
              Last updated: {when(r.at)} {r.at && <TimeAgo iso={r.at} />}
            </p>
            <p className="mt-1 text-sm text-muted">{r.detail}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
