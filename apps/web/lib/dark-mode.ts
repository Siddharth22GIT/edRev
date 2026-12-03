"use client";

import { useState } from "react";
import { DEFAULT_USER_PREFERENCES } from "@edurev/types";
import { useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/lib/toast";

/** localStorage key read by the tiny script in app/layout.tsx so the right theme paints on the first frame. */
export const THEME_STORAGE_KEY = "revalanche-theme";

/**
 * Dark mode for the workspace, saved on `user.preferences.darkMode` so it follows the account. Applied at once;
 * if saving fails the choice stays on this device and a toast says so (same pattern as the menu collapse).
 */
export function useDarkMode(): { dark: boolean; toggle: () => void; saving: boolean } {
  const { user, updateUser } = useAuth();
  const { apiFetch } = useApi();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const dark = Boolean(user?.preferences?.darkMode);

  const toggle = async () => {
    if (!user) return;
    const next = !dark;
    const current = { ...DEFAULT_USER_PREFERENCES, ...user.preferences };
    updateUser({ preferences: { ...current, darkMode: next } });
    setSaving(true);
    try {
      const res = await apiFetch("/auth/me/preferences", { method: "PATCH", body: JSON.stringify({ darkMode: next }) });
      if (!res.ok) throw new Error();
    } catch {
      toast("Couldn't save the theme. It applies on this device only for now.", "info");
    } finally {
      setSaving(false);
    }
  };

  return { dark, toggle, saving };
}
