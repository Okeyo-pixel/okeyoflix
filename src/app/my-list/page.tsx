import type { Metadata } from "next";
import { MyListClient } from "@/components/mylist/MyListClient";

export const metadata: Metadata = { title: "My List" };

/** My List (BUILD_PLAN Phase 8): saved per profile in this browser, with JSON export/import. */
export default function MyListPage() {
  return (
    <div className="px-4 pt-20 pb-10 md:px-12 md:pt-24">
      <MyListClient />
    </div>
  );
}
