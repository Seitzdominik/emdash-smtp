/**
 * Inhalte vergleichen, ohne dass die Reihenfolge der Angaben zählt (ab 0.8.4): `{ type, when }` ist dasselbe wie
 * `{ when, type }`. Der Editor und ein KI-Programm schreiben dieselben Angaben oft in anderer Reihenfolge. Die Reihenfolge
 * in Listen zählt weiter. Angaben mit dem Wert `undefined` gelten als nicht vorhanden, wie beim Speichern.
 */
function geordnet(v: unknown): unknown {
	if (Array.isArray(v)) return v.map(geordnet);
	if (!v || typeof v !== "object") return v;
	return Object.fromEntries(Object.keys(v).sort().map((k) => [k, geordnet((v as Record<string, unknown>)[k])]));
}

/** Text zum Vergleichen und für Prüfsummen: gleicher Inhalt ergibt immer denselben Text */
export const alsText = (v: unknown): string => JSON.stringify(geordnet(v));

export const gleich = (a: unknown, b: unknown): boolean => alsText(a) === alsText(b);
