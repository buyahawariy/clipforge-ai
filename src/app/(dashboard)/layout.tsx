import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getServerSetupStatus } from "@/lib/config";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { SetupBanner } from "@/components/layout/setup-banner";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const setupStatus = getServerSetupStatus();
  let userEmail: string | null = null;
  let creditBalance = 46; // Demo sample balance ONLY when Supabase is unconfigured

  if (setupStatus.supabaseConfigured) {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        redirect("/login");
      }

      userEmail = user.email ?? null;
      const { data: profile } = await supabase
        .from("profiles")
        .select("credit_balance")
        .eq("id", user.id)
        .single();
      creditBalance = profile?.credit_balance ?? 0;
    }
  } else {
    userEmail = null;
  }

  const demoMode = !setupStatus.supabaseConfigured || !userEmail;

  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar creditBalance={creditBalance} demoMode={demoMode} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar userEmail={userEmail} creditBalance={creditBalance} setupStatus={setupStatus} />
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 md:p-6">
          <SetupBanner status={setupStatus} />
          {children}
        </main>
      </div>
    </div>
  );
}
