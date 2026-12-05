import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CardGrid } from "@/components/browse/CardGrid";
import { RowSkeleton } from "@/components/ui/Skeleton";
import { getRow, getRowPage } from "@/lib/catalog";
import { paramToScope } from "@/lib/home";

export async function generateMetadata({
  params,
}: PageProps<"/rows/[scope]/[rowId]">): Promise<Metadata> {
  const { scope, rowId } = await params;
  const row = await getRow(paramToScope(scope), decodeURIComponent(rowId));
  return { title: row?.label ?? "Row" };
}

/** "See all" for a row: every title the row's rule matched, paginated. */
export default function RowPage({ params, searchParams }: PageProps<"/rows/[scope]/[rowId]">) {
  return (
    <Suspense
      fallback={
        <div className="space-y-8 pt-28">
          <RowSkeleton />
        </div>
      }
    >
      <RowGrid params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function RowGrid({
  params,
  searchParams,
}: Pick<PageProps<"/rows/[scope]/[rowId]">, "params" | "searchParams">) {
  const { scope: scopeParam, rowId: rawId } = await params;
  const sp = await searchParams;
  const scope = paramToScope(scopeParam);
  const rowId = decodeURIComponent(rawId);
  const row = await getRow(scope, rowId);
  if (!row || row.type !== "rule") notFound();
  const page = Math.max(1, Number(Array.isArray(sp.page) ? sp.page[0] : sp.page) || 1);
  const result = await getRowPage(scope, rowId, page, 48);
  const base = `/rows/${scopeParam}/${encodeURIComponent(rowId)}`;
  return (
    <div className="space-y-6 px-4 pt-20 md:px-12 md:pt-28">
      <h1 className="text-3xl font-bold text-fg md:text-4xl">{row.label}</h1>
      <CardGrid result={result} pageHref={(p) => (p > 1 ? `${base}?page=${p}` : base)} />
    </div>
  );
}
