"use client";

import { useDarkMode } from "@/lib/dark-mode";
import { IconMoon, IconSun } from "@/components/ui/icons";

/** Top bar button: light / dark theme. */
export function ThemeToggle() {
  const { dark, toggle, saving } = useDarkMode();
  return (
    <button
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={dark}
      className="grid h-9 w-9 place-items-center rounded-xl text-[#666D7A] transition hover:bg-brand-orange-light hover:text-[#C27803] disabled:opacity-60"
      disabled={saving}
      onClick={toggle}
      title={dark ? "Light mode" : "Dark mode"}
      type="button"
    >
      {dark ? <IconSun size={18} /> : <IconMoon size={18} />}
    </button>
  );
}
