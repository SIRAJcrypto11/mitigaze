"use client";
import Link from "next/link";
import { Megaphone, LifeBuoy } from "lucide-react";
import { AboutContent, LangToggle, useLang, DevCredit, IntegrationCard } from "@/components/About";

export default function TentangPage() {
  const [lang, setLang] = useLang();
  const en = lang === "en";
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-10 pt-4 lg:px-8 lg:pt-8" data-testid="tentang-page">
      <header className="flex items-start justify-between gap-4 border-b border-line pb-5">
        <div className="min-w-0"><p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-subtle">{en ? "About" : "Tentang"}</p>
          <h1 className="mt-1 text-[26px] font-semibold leading-tight tracking-[-0.025em] lg:text-[30px]">{en ? "About MitiGaze" : "Tentang MitiGaze"}</h1></div>
        <LangToggle lang={lang} setLang={setLang} />
      </header>
      <div className="mt-6"><AboutContent lang={lang} /></div>
      <div className="mt-8"><IntegrationCard lang={lang} /></div>
      <div className="mt-8 flex flex-wrap gap-2">
        <Link href="/lapor" className="motion inline-flex h-11 items-center gap-2 rounded-md bg-ink px-4 text-[14px] font-medium text-surface hover:bg-ink/90"><Megaphone className="size-4" strokeWidth={1.75} />{en ? "Report incident" : "Lapor kejadian"}</Link>
        <Link href="/lapor?mode=bantuan" className="motion inline-flex h-11 items-center gap-2 rounded-md bg-surface px-4 text-[14px] font-medium text-ink ring-1 ring-inset ring-line hover:bg-raised"><LifeBuoy className="size-4" strokeWidth={1.75} />{en ? "Need help" : "Butuh bantuan"}</Link>
      </div>
      <DevCredit className="mt-10" />
    </div>
  );
}
