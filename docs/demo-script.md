# Copione video demo (circa 2:20, in inglese)

Durata massima da confermare nel regolamento Devpost: il limite di 3 minuti è una nostra ipotesi.

## Prima di registrare
- `npm run demo` in un terminale, `npm run ui` in un altro, poi aprire http://localhost:4400
- Provare tutto una volta: il giro completo gira in locale, senza chiave API
- Preparare in anticipo una pull request vera con `--pr` (l'interfaccia non le apre) e tenerla aperta in una scheda
- Chiudere `.env` e ogni finestra dove si vede una chiave (in modalità locale non ne serve nessuna)
- VoiceOver su Mac si accende e si spegne con Cmd+F5: registrare anche l'audio del computer

## Scene

| Tempo | Cosa si vede | Voce |
|---|---|---|
| 0:00–0:20 | Sito demo con VoiceOver acceso: si passa sul logo, sulla ricerca e sul carrello | "This shop looks fine. But this is what a blind customer hears: image. Button. Link. 95.9% of the top one million home pages have accessibility failures like these." |
| 0:20–0:35 | Logo e diagramma del README | "Most tools give you a list of problems. AccessFix fixes them in your source code, and proves that every fix works." |
| 0:35–0:55 | Interfaccia: clic su "Find problems", compare l'elenco con file e righe | "We give it the site and its source folder. Searching uses no AI. 37 problems on three pages, each traced to a file and a line." |
| 0:55–1:20 | Clic su "Fix with AI", i passaggi avanzano (velocizzare l'attesa e scriverlo sullo schermo) | "Only 14 edits are needed. Our fine-tuned local model writes each one, and for images it looks at a screenshot. Then AccessFix scans the site again, without AI, to check the result." |
| 1:20–1:45 | Report: numeri in alto, schede prima e dopo, modifiche al codice | "37 of 37 fixed and verified. The Lighthouse score goes from 60 to 96, on this computer and without an API key. Here is what a screen reader gets, before and after." |
| 1:45–2:00 | La pull request su GitHub | "It can also open a pull request, so a person always has the last word. If a fix fails, no pull request is opened." |
| 2:00–2:20 | Sito corretto con VoiceOver, poi logo e nomi del team | "The same shop, now with names for everything. AccessFix: accessibility problems, fixed and verified, not just reported." |

## Controlli finali
- I numeri detti a voce devono essere quelli del report mostrato: se il giro dà un risultato diverso, cambiare la frase
- Per l'ultima scena serve il sito corretto: fare il giro con "Keep the fixes in my files", registrare, poi annullare
  le modifiche a `demo-site/` (`git restore demo-site`, solo se non ci sono altre modifiche da salvare)
- Aggiungere i sottotitoli: è un progetto sull'accessibilità
