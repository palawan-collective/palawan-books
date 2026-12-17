"use client";

import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/dashboard/sidebar";
import { Topbar } from "@/components/dashboard/topbar";
import { usePathname } from "next/navigation";
import { CommandPalette } from "@/components/dashboard/command-palette";
import { OrgLoader } from "@/components/dashboard/org-loader";
import { BirPendingBanner } from "@/components/dashboard/bir-pending-banner";
import { CreateDrawerProvider } from "@/components/dashboard/create-drawer";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  // SUSI's blank-canvas home is deliberately chrome-free: no sidebar, no
  // topbar. Everything else keeps the full books layout.
  const isSusiHome = pathname === "/dashboard";

  return (
    <OrgLoader>
      <CreateDrawerProvider>
        {isSusiHome ? (
          <>
            {children}
            <CommandPalette />
          </>
        ) : (
          <SidebarProvider>
            <AppSidebar />
            <SidebarInset className="bg-content-bg">
              <Topbar />
              <div className="mx-auto w-full max-w-[1250px] flex-1 px-3 py-4 sm:px-6 sm:py-6">
                <BirPendingBanner />
                {children}
              </div>
            </SidebarInset>
            <CommandPalette />
          </SidebarProvider>
        )}
      </CreateDrawerProvider>
    </OrgLoader>
  );
}
