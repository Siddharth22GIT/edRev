import type { ReactNode } from "react";
import { LogoMark } from "./logo";

// B4 (docs/modules/ui-shell.md): one branded full-page message for "not found" and "something went wrong", so a
// visitor never lands on the framework's default black page.
export function StatusPage({ code, title, children, actions }: { code?: string; title: string; children: ReactNode; actions: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F7F7F6] px-6 py-16">
      <div className="w-full max-w-md text-center">
        <div className="mx-auto w-fit">
          <LogoMark size={56} />
        </div>
        {code && <p className="num mt-6 text-sm font-bold tracking-widest text-[#C27803]">{code}</p>}
        <h1 className="mt-2 text-2xl font-extrabold text-[#30343B]">{title}</h1>
        <div className="mt-3 text-sm leading-6 text-[#666D7A]">{children}</div>
        <div className="mt-7 flex flex-wrap justify-center gap-3">{actions}</div>
      </div>
    </main>
  );
}

export const statusPrimary =
  "inline-flex items-center justify-center rounded-lg bg-[#F2A65A] px-4 py-2 text-sm font-bold text-[#30343B] shadow-sm transition hover:bg-[#E59443] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F2A65A]";
export const statusSecondary =
  "inline-flex items-center justify-center rounded-lg border border-[#E6E6E6] bg-white px-4 py-2 text-sm font-semibold text-[#30343B] transition hover:bg-[#F7F7F6] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3978B8]";
