import { AdminNav } from "@/components/admin/AdminNav";
import { Statistics } from "@/components/admin/Statistics";

export const dynamic = "force-dynamic";

export default function StatisticsPage() {
  return (
    <div className="flex flex-1 flex-col">
      <AdminNav />
      <main className="mx-auto w-full max-w-7xl px-6 py-8 lg:px-10">
        <Statistics />
      </main>
    </div>
  );
}
