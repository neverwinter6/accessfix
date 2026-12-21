// Contratto dei dati tra i passi dell'agente.
// Non modificare senza avvisare il team in #codice.

export type Rule =
  | "image-alt"
  | "button-name"
  | "label"
  | "select-name"
  | "link-name"
  | "html-has-lang"
  | "document-title";

export type Impact = "critical" | "serious" | "moderate" | "minor";

/** Problema trovato dallo scanner (Francesco) */
export type Violation = {
  id: string;            // "v-012"
  rule: Rule;            // "image-alt"
  impact: Impact;        // "critical"
  page: string;          // URL della pagina
  selector: string;      // "header > img.logo"
  html: string;          // "<img src=\"/logo.png\">"
  source?: { file: string; line: number }; // aggiunto dal locator
  screenshot?: string;   // "out/shots/v-012.png"
};

/** Correzione prodotta dal fixer (Nicolò) */
export type Fix = {
  violationId: string;
  file: string;
  diff: string;          // unified diff
  explanation: string;   // spiegazione in linguaggio semplice
};

/** Esito della verifica (Nicolò) */
export type Verification = {
  violationId: string;
  passed: boolean;       // axe non segnala più il problema
  layoutChanged: boolean;// confronto screenshot prima/dopo
  notes?: string;
};

/** Riepilogo finale per report e PR */
export type RunSummary = {
  url: string;
  lighthouseBefore?: number;
  lighthouseAfter?: number;
  violations: Violation[];
  fixes: Fix[];
  verifications: Verification[];
};
