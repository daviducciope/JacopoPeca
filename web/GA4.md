# Statistiche del negozio

La voce Statistiche apre /admin/statistiche/. La pagina e /api/admin/statistiche/ usano il middleware di amministrazione esistente. Nessuna migrazione del database.

## Attivazione

1. Verificare che il tag NEXT_PUBLIC_GA_ID corrisponda allo stream web della proprietà GA4 e che il fuso orario della proprietà sia Europa/Roma.
2. In Google Cloud abilitare Google Analytics Data API e creare un account di servizio dedicato. In Amministrazione GA4, Gestione accessi alla proprietà, aggiungere la sua email come Visualizzatore.
3. Impostare nel gestore dei segreti del runtime Next.js GA4_PROPERTY_ID (ID numerico della proprietà), GA4_CLIENT_EMAIL (client_email) e GA4_PRIVATE_KEY (private_key PEM, anche con newline escaped). Non inserire la chiave nel repository, nel browser o in variabili pubbliche.
4. Riavviare il runtime e verificare da una finestra privata che la API senza login risponda 401. Aprire un prodotto accettando Statistiche, aggiungerlo al carrello e controllare il tempo reale da una seconda sessione admin. Verificare in ambiente di test un pagamento Stripe e il ritorno alla pagina di conferma.

## Interpretazione

- Le finestre mobili di 5 e 30 minuti contano utenti attivi, non connessioni aperte. Il grafico conta visualizzazioni. Le classifiche mostrano fino a 8 risultati.
- La scheda visibile interroga il server ogni 30 secondi. Cache per processo di 25 secondi per dati live e ordini, 5 minuti per lo storico. Lo storico GA4 può essere incompleto oggi. Il confronto include oggi e il periodo precedente completo.
- Gli incassi sommano il totale in euro degli ordini PAID e FULFILLED creati nel periodo. Non sono un estratto contabile. I pezzi sono raggruppati per nome.
- La conversione divide le sessioni con purchase per le sessioni GA4. Gli eventi richiedono consenso. Purchase usa il numero ordine come transaction_id e gli articoli confermati da Stripe. Non inviare dati personali. Se il cliente non torna al sito la vendita resta nel database ma può mancare in GA4.
- Le sessioni con aggiunte e acquisti non costituiscono una coorte di carrelli abbandonati. Le unità viste e acquistate possono riguardare sessioni diverse.
