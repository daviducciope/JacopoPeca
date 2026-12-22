"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { isAdminPath, isPreview } from "@/lib/storefront-traffic";
import Navbar from "./Navbar";
import Footer from "./Footer";
import CookieBanner from "./CookieBanner";
import GoogleAnalytics from "./GoogleAnalytics";

const subscribe = () => () => {};
const serverPreview = () => false;

export default function SiteFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const preview = useSyncExternalStore(subscribe, isPreview, serverPreview);
  useEffect(() => {
    if (location.hash !== "#jp-preview") return;
    try {
      sessionStorage.setItem("jp-preview", "1");
      history.replaceState(history.state, "", location.pathname + location.search);
    } catch {
      // Retain the fragment when browser storage is unavailable.
    }
  }, []);

  if (isAdminPath(pathname)) {
    const login = pathname === "/admin/login" || pathname === "/admin/login/";
    return (
      <>
        <header className="border-b border-white/10 bg-black">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-6 py-4 lg:px-10">
            <Link href={login ? "/admin/login/" : "/admin/"} aria-label={login ? "Jacopo Peca · Accesso" : "Jacopo Peca · Riepilogo admin"}
              className="font-display text-[28px] uppercase leading-none tracking-[2px] text-white sm:text-[34px]">
              Jacopo <span className="text-[#e01010]">Peca</span>
            </Link>
            {!login && (
              <a href="/#jp-preview" target="_blank" rel="noopener noreferrer"
                aria-label="Vedi sito live in una nuova scheda"
                className="shrink-0 border border-white/25 px-3 py-2 text-xs font-bold uppercase tracking-wider text-white hover:bg-white/10">
                Vedi sito live ↗
              </a>
            )}
          </div>
        </header>
        {children}
      </>
    );
  }
  return (
    <>
      <Navbar />
      {children}
      <Footer />
      <CookieBanner />
      {!preview && <GoogleAnalytics />}
    </>
  );
}
