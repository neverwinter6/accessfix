# AccessFix

Progetto per l'hackathon ForgeHacks December 2026 (Devpost, track AI for Social Good).
Scadenza consegna: 27 dicembre 2026, ore 18:00 (ora italiana). Team: Nicolo (backend, agent/),
Francesco (frontend, demo-site/ e plugin/), Alessandro (prodotto, docs, Devpost, QA).

## Cosa fa
Agente AI che trova problemi di accessibilita web, li corregge nel codice sorgente,
verifica le correzioni e apre una pull request su GitHub.
Flusso: Scanner -> Locator -> Fixer -> Verifier -> Reporter.

## Stack
Tutto Node/TypeScript (Node 22). Playwright, axe-core, Lighthouse, modello locale Qwen3.5-9B
fine-tuned con LoRA e servito da Ollama oppure Anthropic API (scelta in Account & settings), Octokit per le PR, demo site in React + Vite, test con vitest.

## Struttura
- agent/src/types.ts: contratto dati (Violation, Fix, Verification, RunSummary). Non cambiarlo senza avvisare il team.
- agent/src/scanner/: Playwright + axe-core + Lighthouse (di Francesco)
- agent/src/locator/: dalla violazione al file e alla riga (data-src, grep, fallback LLM)
- agent/src/fixer/: askModel (model.ts, chiama Ollama in locale o Anthropic), fix e vision (alt text)
- training/: dati ricavati dal demo site, fine-tuning LoRA del modello locale, valutazione e export per Ollama
- agent/src/verifier/: rilancia axe, confronto screenshot
- agent/src/reporter/: PR con Octokit e report leggibile
- plugin/vite-plugin-data-src/: aggiunge data-src="file:riga" agli elementi (solo in dev)
- demo-site/: sito demo con circa 15 errori inseriti apposta (elenco in ISSUES.md)
- extension/: estensione Chrome sperimentale (di Francesco); chiama Claude dal browser con la chiave dell'utente
- docs/: script del video demo e testo Devpost

## Regole
- Ogni chiamata al modello passa da askModel in agent/src/fixer/model.ts (provider configurabile).
  Il provider si sceglie in Account & settings: open models con Ollama (default `accessfix-qwen3.5-9b`, override `ACCESSFIX_MODEL*`) oppure Anthropic API con chiave (`ACCESSFIX_ANTHROPIC_MODEL*`).
- Il modello gira in locale con Ollama oppure usa Anthropic con chiave API. `ACCESSFIX_PROVIDER`, `OLLAMA_HOST`, `ANTHROPIC_API_KEY` e `ACCESSFIX_*MODEL*` stanno in .env.
- Scanner, verifier e agente PR non usano AI.
- `GITHUB_TOKEN` serve solo per `--pr`; le chiavi stanno in .env (mai nel repo). .env.example elenca le variabili.
- Regole supportate (7 tipi): image-alt, button-name, label, select-name, link-name, html-has-lang, document-title.
  Il contrasto colori viene solo segnalato, non corretto.
- Commit piccoli e frequenti sul proprio folder. Evitare modifiche nei folder degli altri.
- Scrivere codice semplice e leggibile: la giuria guarda anche il repo. Tenere il README aggiornato.
- Lingua: commenti e README in inglese, conversazione con il team in italiano.
