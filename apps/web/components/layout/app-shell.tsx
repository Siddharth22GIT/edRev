"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ServerWakeBanner } from "./server-wake-banner";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { MyProfileProvider } from "@/lib/my-profile";
import { THEME_STORAGE_KEY } from "@/lib/dark-mode";
import { useNavCollapsed } from "@/lib/nav-collapse";
import { WorkQueueProvider } from "@/lib/work-queue";
import { BottomNav } from "./bottom-nav";
import { CommandPalette } from "./command-palette";
import { OnboardingRedirect } from "./onboarding-redirect";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";

export function AppShell({ children }: { children: ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const pathname = usePathname();
  const { user } = useAuth();
  const { collapsed, toggle: toggleCollapsed } = useNavCollapsed();
  const reduceMotion = Boolean(user?.preferences?.reduceMotion);
  const celebrations = user?.preferences?.celebrations !== false;

  // Apply the signed-in user's Account settings preferences to the whole page
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.reduceMotion = String(reduceMotion);
    root.dataset.celebrations = celebrations ? "on" : "off";
    return () => {
      delete root.dataset.reduceMotion;
      delete root.dataset.celebrations;
    };
  }, [reduceMotion, celebrations]);

  // Dark mode: the theme is a data attribute on <html>; it is remembered on this device so the next page load
  // paints the right colours before the account has loaded (script in app/layout.tsx).
  const dark = Boolean(user?.preferences?.darkMode);
  useEffect(() => {
    const root = document.documentElement;
    if (dark) root.dataset.theme = "dark";
    else delete root.dataset.theme;
    try {
      if (user) localStorage.setItem(THEME_STORAGE_KEY, dark ? "dark" : "light");
    } catch {
      /* private mode: the account setting still applies */
    }
    return () => {
      delete root.dataset.theme; // the login page is always light
    };
  }, [dark, user]);

  // Ctrl/⌘ + K opens the command bar from anywhere in the workspace
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <MyProfileProvider>
      <WorkQueueProvider>
        <OnboardingRedirect />
        <div className="app-shell min-h-screen bg-brand-bg">
          {/* Brand line: one thin orange edge across the full width, over both the rail and the top bar */}
          <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-[45] h-[3px] bg-gradient-to-r from-brand-orange via-brand-orange-hover to-brand-orange" />
          {sidebarOpen ? (
            <button
              aria-label="Close navigation"
              className="fixed inset-0 z-30 bg-[#30343B]/40 backdrop-blur-xs lg:hidden"
              onClick={() => setSidebarOpen(false)}
              type="button"
            />
          ) : null}
          <Sidebar collapsed={collapsed} onNavigate={() => setSidebarOpen(false)} onToggleCollapsed={toggleCollapsed} open={sidebarOpen} />
          {/* U3: content makes room for the rail; the padding follows its width (expanded or collapsed) */}
          <div className={`min-h-screen transition-[padding] duration-200 print:!pl-0 ${collapsed ? "lg:pl-[var(--rail-width-collapsed)]" : "lg:pl-[var(--rail-width)]"}`}>
            <Topbar onMenuClick={() => setSidebarOpen(true)} onOpenSearch={() => setPaletteOpen(true)} />
            {/* B10: says so when the API is waking up (free hosting sleeps) */}
            <ServerWakeBanner />
            <main className="mx-auto w-full max-w-screen-2xl px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:py-8">
              {/* Keyed by route so each page gently fades in on navigation (opacity only, so fixed-position modals are unaffected) */}
              <div className="page-fade" key={pathname}>
                {children}
              </div>
            </main>
          </div>
          <BottomNav onOpenMenu={() => setSidebarOpen(true)} onOpenSearch={() => setPaletteOpen(true)} />
          <CommandPalette onClose={() => setPaletteOpen(false)} open={paletteOpen} />
        </div>
      </WorkQueueProvider>
    </MyProfileProvider>
  );
}
