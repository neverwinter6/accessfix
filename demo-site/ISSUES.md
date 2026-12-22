# Errori inseriti apposta (verità per la metrica)

17 errori corregibili (14 modifiche al codice: le card prodotto sono generate da un `.map` e il logo conta sia come immagine sia come link), più 1 errore di contrasto che viene solo segnalato.

| # | Elemento | Regola axe | File | Corretto? |
|---|----------|------------|------|-----------|
| 1 | `<html>` senza lang | html-has-lang | index.html |✅ |
| 2 | titolo mancante | document-title | index.html |✅ |
| 3 | logo | image-alt | src/components/Header.tsx |✅ |
| 4 | campo di ricerca | label | src/components/Header.tsx |✅ |
| 5 | bottone lente | button-name | src/components/Header.tsx |✅ |
| 6 | link account | link-name | src/components/Header.tsx |✅ |
| 7 | link carrello | link-name | src/components/Header.tsx |✅ |
| 8 | immagine hero | image-alt | src/App.tsx |✅ |
| 9-10 | 2 immagini prodotto | image-alt | src/components/Products.tsx |✅ |
| 11-12 | 2 bottoni "+" | button-name | src/components/Products.tsx |✅ |
| 13 | campo email | label | src/components/Newsletter.tsx |✅ |
| 14 | link del logo | link-name | src/components/Header.tsx |✅ |
| 15 | link foto | link-name | src/components/Footer.tsx |✅ |
| 16 | link chat | link-name | src/components/Footer.tsx |✅ |
| 17 | select frequenza | select-name | src/components/Newsletter.tsx |✅ |
| – | testo grigio chiaro | color-contrast (solo segnalato) | src/styles.css | no |

Nota: con `--crawl` header, footer e i due errori di pagina (`index.html`) compaiono su ogni pagina. La home ha 17 errori; `/cart` e `/contact` ne hanno 10 ciascuna, per 37 violazioni totali su 3 pagine.

Ultima verifica: 21 dicembre 2026, `--dry-run --crawl` sul nuovo sito demo: 17 errori in home, 37 in totale su 3 pagine (nessuna chiamata al modello).
