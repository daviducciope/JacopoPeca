"use client";
import { AnalyticsConnection } from "./AnalyticsConnection";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Stats } from "@/lib/admin-stats";

const number = (n: number) =>
  n.toLocaleString("it-IT", { maximumFractionDigits: 1 });
const money = (n: number) =>
  (n / 100).toLocaleString("it-IT", { style: "currency", currency: "EUR" });
const panel = "border border-white/10 bg-[#121212] p-5";
function Metric({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <div className={panel}>
      <div className="text-sm text-white/65">{label}</div>
      <strong className="mt-2 block break-words text-xl tabular-nums lg:text-3xl">
        {value}
      </strong>
      {note && <p className="mt-1 text-xs text-white/60">{note}</p>}
    </div>
  );
}
function Ranking({
  title,
  rows,
  products = false,
}: {
  title: string;
  rows: { label: string; values: number[] }[];
  products?: boolean;
}) {
  return (
    <section className={panel}>
      <h3 className="mb-4 font-bold">{title}</h3>
      {!rows.length && (
        <p className="text-sm text-white/55">Nessun dato nel periodo</p>
      )}
      {rows.map(({ label, values }) => (
        <div
          key={label}
          className="flex justify-between gap-4 border-t border-white/10 py-2 text-sm"
        >
          <span className="min-w-0 break-words text-white/75">
            {label || "Sconosciuto"}
          </span>
          <b className="shrink-0 tabular-nums">
            {number(values[0])}
            {products && " / " + number(values[1])}
          </b>
        </div>
      ))}
    </section>
  );
}
export function Statistics({ compact = false }: { compact?: boolean }) {
  const [days, setDays] = useState(compact ? 1 : 7);
  return (
    <section className="space-y-5 text-white">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-3xl uppercase tracking-wide">
          {compact ? "Oggi" : "Statistiche"}
        </h2>
        {compact ? (
          <Link
            className="text-sm font-bold text-[#ff6868]"
            href="/admin/statistiche"
          >
            Tutte le statistiche →
          </Link>
        ) : (
          <div className="flex gap-2">
            {[1, 7, 30, 90].map((d) => (
              <button
                key={d}
                aria-pressed={days === d}
                onClick={() => setDays(d)}
                className="cursor-pointer border border-white/20 px-3 py-2 text-xs font-bold aria-pressed:bg-white aria-pressed:text-black"
              >
                {d === 1 ? "Oggi" : d + " gg"}
              </button>
            ))}
          </div>
        )}
      </div>
      <Reports key={days} days={days} compact={compact} />
    </section>
  );
}
function Reports({ days, compact }: { days: number; compact: boolean }) {
  const [data, setData] = useState<Stats | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let pending = false;
    const controller = new AbortController();
    async function refresh() {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const res = await fetch("/api/admin/statistiche/?days=" + days, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) throw Error();
        setData(await res.json());
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        pending = false;
      }
    }
    void refresh();
    const timer = setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [days]);
  if (failed)
    return (
      <p role="alert">
        Aggiornamento non riuscito. Verifica la sessione. Nuovo tentativo tra 30
        secondi.
      </p>
    );
  if (!data) return <p role="status">Caricamento statistiche…</p>;
  const { live, traffic, orders } = data;
  const minutes = Array.from(
    { length: 30 },
    (_, i) =>
      live?.minutes.find((r) => Number(r.label) === 29 - i)?.values[0] ?? 0,
  );
  const max = Math.max(...minutes, 1);
  const events = (name: string) =>
    traffic?.events.find((r) => r.label === name)?.values[0] ?? 0;
  const sessions = traffic?.now[1] ?? 0;
  return (
    <>
      {!compact && (
        <AnalyticsConnection
          connected={data.configured}
          ready={data.storageReady}
        />
      )}
      {!live && (
        <p className="text-sm text-amber-200">
          {data.configured
            ? "Dati in tempo reale non disponibili."
            : "Google Analytics da collegare. Le vendite sono indipendenti dal collegamento."}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric
          label="Attivi · 5 minuti"
          value={live ? number(live.short) : "—"}
        />
        <Metric
          label="Attivi · 30 minuti"
          value={live ? number(live.long) : "—"}
        />
        <Metric
          label="Ordini pagati"
          value={orders ? number(orders.count) : "—"}
        />
        <Metric
          label="Incassi lordi"
          value={orders ? money(orders.cents) : "—"}
        />
      </div>
      {!orders && (
        <p className="text-sm text-amber-200">Dati ordini non disponibili.</p>
      )}
      {compact && (
        <p className="text-sm text-white/60">
          Sessioni di oggi · {traffic ? number(sessions) : "—"}
        </p>
      )}
      {!compact && (
        <>
          {live && (
            <>
              <section className={panel}>
                <div className="flex flex-wrap justify-between gap-2">
                  <h3 className="font-bold">
                    {number(live.views)} visualizzazioni · ultimi 30 minuti
                  </h3>
                  <span className="text-xs text-white/65">
                    Aggiornato alle{" "}
                    {new Date(live.at).toLocaleTimeString("it-IT")} · ogni 30 s
                  </span>
                </div>
                <div className="mt-6 flex h-36 items-end gap-1">
                  {minutes.map((n, i) => (
                    <div
                      key={i}
                      title={29 - i + " min fa · " + n}
                      className="flex h-full flex-1 flex-col justify-end text-center"
                    >
                      <span className="text-[10px]">{n || ""}</span>
                      <div
                        className="min-h-px bg-[#ef3535]"
                        style={{ height: Math.max(0.5, (n / max) * 85) + "%" }}
                      />
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex justify-between text-xs text-white/50">
                  <span>29 min fa</span>
                  <span>Ora</span>
                </div>
              </section>
              <div className="grid gap-4 md:grid-cols-2">
                <Ranking title="Pagine · visualizzazioni" rows={live.pages} />
                <Ranking
                  title="Dispositivi · utenti attivi"
                  rows={live.devices}
                />
                <Ranking title="Città · utenti attivi" rows={live.cities} />
                <Ranking title="Paesi · utenti attivi" rows={live.countries} />
              </div>
            </>
          )}
          <h2 className="pt-4 text-xl font-bold">
            {days === 1 ? "Oggi" : "Ultimi " + days + " giorni, oggi incluso"}
          </h2>
          {traffic ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  "Utenti unici",
                  "Sessioni",
                  "Visualizzazioni",
                  "Durata media",
                ].map((label, i) => {
                  const unit = i === 3 ? " s" : "";
                  return (
                    <Metric
                      key={label}
                      label={label}
                      value={number(traffic.now[i] ?? 0) + unit}
                      note={
                        "Periodo precedente · " +
                        number(traffic.before[i] ?? 0) +
                        unit
                      }
                    />
                  );
                })}
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <Ranking
                  title="Provenienza · sessioni"
                  rows={traffic.sources}
                />
                <Ranking
                  title="Prodotti · unità viste / acquistate"
                  rows={traffic.products}
                  products
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Metric
                  label="Sessioni con aggiunte"
                  value={number(events("add_to_cart"))}
                />
                <Metric
                  label="Sessioni con checkout"
                  value={number(events("begin_checkout"))}
                />
                <Metric
                  label="Sessioni con acquisti"
                  value={number(events("purchase"))}
                />
                <Metric
                  label="Conversione GA4"
                  value={
                    sessions
                      ? number((events("purchase") * 100) / sessions) + "%"
                      : "—"
                  }
                />
              </div>
            </>
          ) : (
            data.configured && (
              <p className="text-amber-200">
                Storico Analytics non disponibile.
              </p>
            )
          )}
          {orders && (
            <div className="grid gap-4 md:grid-cols-2">
              <Metric
                label="Ordine medio"
                value={orders.count ? money(orders.cents / orders.count) : "—"}
                note="Ordini in euro pagati o evasi, per data di creazione (Roma). Spedizione inclusa."
              />
              <Ranking title="Più venduti · pezzi" rows={orders.best} />
            </div>
          )}
          <p className="text-xs leading-5 text-white/60">
            Il periodo selezionato riguarda lo storico e le vendite. GA4 rileva
            solo il traffico con consenso e può aggiornarsi in ritardo. Gli
            eventi del negozio sono disponibili dalla loro attivazione. Gli
            acquisti GA4 richiedono il ritorno dal pagamento.
          </p>
        </>
      )}
    </>
  );
}
