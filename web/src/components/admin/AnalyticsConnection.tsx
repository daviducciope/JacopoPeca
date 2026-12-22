"use client";
import { useState } from "react";

const notices: Record<string, string> = {
  connected: "Google Analytics collegato. Accesso alla proprietà verificato.",
  removed: "Collegamento rimosso e autorizzazione revocata.",
  local:
    "Collegamento rimosso dal sito. Verifica la revoca anche nelle autorizzazioni del tuo account Google.",
  file: "Seleziona il JSON originale di un client OAuth per applicazione web con l’URI di reindirizzamento indicato.",
  expired:
    "La richiesta è scaduta o è stata sostituita. Ripeti il collegamento.",
  cancelled: "Autorizzazione annullata. Nessun nuovo collegamento salvato.",
  refresh:
    "Google non ha concesso accesso offline. Verifica le autorizzazioni e riprova.",
  access:
    "Verifica che Google Analytics Data API sia abilitata e che l’account possa leggere la proprietà 562879876.",
  api: "La verifica dei dati non è riuscita. Riprova tra poco.",
  setup:
    "Configurazione del server non disponibile. Controlla la migrazione e il segreto di cifratura.",
  exchange:
    "Autorizzazione non completata. Verifica le credenziali OAuth e riprova.",
};
const endpoint = "/api/admin/analytics/oauth/";
export function AnalyticsConnection({
  connected,
  ready,
}: {
  connected: boolean;
  ready: boolean;
}) {
  const [status] = useState(() =>
    typeof window === "undefined"
      ? ""
      : (new URLSearchParams(window.location.search).get("ga") ?? ""),
  );
  return (
    <div className="border border-white/15 bg-[#121212] p-5 text-sm">
      {Object.hasOwn(notices, status) && (
        <p role="status" className="mb-4 text-white">
          {notices[status]}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold">Google Analytics 4 · Jacopo Peca</h3>
          <p className="mt-1 text-white/65">
            Proprietà 562879876 ·{" "}
            {connected ? "Autorizzazione salvata" : "Da collegare"}
          </p>
        </div>
        {connected && (
          <form
            method="post"
            action={endpoint}
            onSubmit={(e) => {
              if (
                !window.confirm(
                  "Scollegare Analytics per tutti gli amministratori e revocare l’autorizzazione Google di questa app?",
                )
              )
                e.preventDefault();
            }}
          >
            <button
              name="action"
              value="disconnect"
              className="cursor-pointer border border-white/25 px-4 py-2"
            >
              Scollega
            </button>
          </form>
        )}
      </div>
      {!ready ? (
        <p className="mt-3 text-amber-200">
          Archivio delle autorizzazioni non disponibile.
        </p>
      ) : (
        <details open={!connected} className="mt-4">
          <summary className="cursor-pointer font-bold">
            {connected
              ? "Rinnova o cambia account"
              : "Configura il collegamento"}
          </summary>
          <p className="mt-3 text-white/75">
            Crea un client OAuth di tipo Applicazione web in Google Cloud. Usa
            questo URI di reindirizzamento autorizzato, inclusa la barra finale.
          </p>
          <code className="my-3 block select-all break-all bg-black p-3">
            https://jacopopeca.com/api/admin/analytics/oauth/
          </code>
          <p className="text-white/75">
            Carica il JSON del client OAuth e accedi con un account dedicato a
            Jacopo. Google concede la lettura delle proprietà accessibili
            all’account. Questa dashboard interroga solo la proprietà indicata.
          </p>
          <form
            method="post"
            action={endpoint}
            encType="multipart/form-data"
            className="mt-4 flex flex-wrap items-end gap-4"
          >
            <label className="min-w-0">
              File JSON del client OAuth
              <input
                className="mt-2 block w-full text-sm file:mr-3 file:cursor-pointer file:bg-white file:px-3 file:py-2 file:text-black"
                type="file"
                name="client"
                accept=".json,application/json"
                required
              />
            </label>
            <button className="cursor-pointer bg-[#c81019] px-4 py-2 font-bold text-white">
              Collega Google Analytics
            </button>
          </form>
        </details>
      )}
    </div>
  );
}
