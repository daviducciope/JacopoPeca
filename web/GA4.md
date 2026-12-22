# Statistiche del negozio

## Collegare Google Analytics

1. Nel progetto jacopo-peca abilitare Google Analytics Data API. Configurare il pubblico e il branding in Google Auth Platform. Usare un account dedicato con accesso in lettura alla sola proprietà 562879876. Lo scope analytics.readonly può coprire tutte le proprietà leggibili dall’account.
2. Creare un client OAuth 2.0 di tipo Applicazione web e registrare esattamente https://jacopopeca.com/api/admin/analytics/oauth/ tra gli URI di reindirizzamento autorizzati. Scaricare il JSON del client e conservarlo in un gestore di segreti. Non usare il file di un account di servizio.
3. Accedere su https://jacopopeca.com/admin/statistiche/ e selezionare il JSON. Premere Collega Google Analytics e completare il consenso nello stesso browser. Se il pubblico è esterno e in modalità di test, aggiungere prima l’utente di prova e prevedere una nuova autorizzazione alla scadenza.
4. Verificare che il tag G-5WD119X4KZ sia associato al dominio, accettare Statistiche da una sessione separata e confrontare il report in tempo reale con l’admin. Scollega elimina il collegamento locale e tenta la revoca Google. Cambiando account verificare anche le autorizzazioni del vecchio account.

## Runtime

Il deploy deve applicare la modifica Prisma additiva AnalyticsGrant. Il JSON originale non viene salvato. Il client e il refresh token sono cifrati con AES-256-GCM. Il segreto di cifratura deriva via HKDF dal materiale locale GA4_PRIVATE_KEY già generato su Lightsail. Il certificato pubblico non serve per OAuth. Non caricarlo in IAM. Non ruotare il materiale locale senza pianificare una nuova autorizzazione. Proteggere separatamente i backup del database e del segreto in /etc/jacopopeca-ga4/runtime.env.

Il callback e le richieste POST richiedono la sessione admin. Il proxy deve inoltrare cookie, query string e Origin. Il flusso usa PKCE, state e un cookie cifrato di dieci minuti. Nessun URL di Google viene letto dal JSON. Il salvataggio richiede una lettura riuscita della proprietà. Il test locale usa risposte simulate.

```sh
node --conditions=react-server --require tsx/cjs scripts/test-analytics-oauth.mjs
```

## Interpretazione

- Le finestre mobili di 5 e 30 minuti contano utenti attivi, non connessioni aperte. Il grafico conta visualizzazioni. Le classifiche mostrano fino a 8 risultati.
- La scheda visibile interroga il server ogni 30 secondi. Cache per processo di 25 secondi per dati live e ordini, 5 minuti per lo storico. Lo storico GA4 può essere incompleto oggi. Il confronto include oggi e il periodo precedente completo.
- Gli incassi sommano il totale in euro degli ordini PAID e FULFILLED creati nel periodo. Non sono un estratto contabile. I pezzi sono raggruppati per nome.
- La conversione divide le sessioni con purchase per le sessioni GA4. Gli eventi richiedono consenso. Purchase usa il numero ordine come transaction_id e gli articoli confermati da Stripe. Non inviare dati personali. Se il cliente non torna al sito la vendita resta nel database ma può mancare in GA4.
- Le sessioni con aggiunte e acquisti non costituiscono una coorte di carrelli abbandonati. Le unità viste e acquistate possono riguardare sessioni diverse.

