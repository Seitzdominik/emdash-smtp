/**
 * Aufbau der Bausteine (ab 0.6.0): eine Tabelle für beides, die Prüfung (validate.ts) und die Beschreibung für
 * KI-Programme (`aufbau` in emails_get und product_emails_info). Ein neues Feld gehört nur hierher.
 */
import { EDITOR_BLOCK_TYPES, type Block, type Span, type StepsBlock } from "./types";

export const MAX_BLOCKS = 80;
export const MAX_TEXT = 5000;
export const MIN_IMAGE_WIDTH = 16;
export const MAX_IMAGE_WIDTH = 536;
export const NOTICE_TONES = ["info", "success", "warning"] as const;

/** Was in einem Feld stehen darf, mit Erklärung für die Beschreibung */
export const FELD_ARTEN = {
	text: `Text mit Platzhaltern, Zeilenumbruch erlaubt, höchstens ${MAX_TEXT} Zeichen`,
	zeile: "einzeiliger Text mit Platzhaltern, nicht leer",
	janein: "true oder false",
	textstuecke: "Liste von Textstücken, Aufbau unter textstueck",
	punkte: "Liste von Punkten, jeder Punkt ist eine Liste von Textstücken",
	schritte: "Liste von Schritten, Aufbau unter schritt",
	datenliste: "Name eines Platzhalters mit kind „textlist“, ohne Klammern",
	link: "https://…, http://…, mailto:…, genau ein Platzhalter wie {link.url} oder {seite.url}/pfad",
	bild: "https://… oder der Pfad aus der Medienbibliothek (/_emdash/api/media/file/…), ohne Platzhalter",
	ton: `eines von: ${NOTICE_TONES.join(", ")}`,
	breite: `ganze Zahl von ${MIN_IMAGE_WIDTH} bis ${MAX_IMAGE_WIDTH}`,
} as const;
export type FeldArt = keyof typeof FELD_ARTEN;

export interface Feld {
	art: FeldArt;
	pflicht: boolean;
	beschreibung: string;
}

type Felder<T> = { [K in Exclude<keyof T, "type" | "when">]-?: Feld };
type EditorBlockType = (typeof EDITOR_BLOCK_TYPES)[number];
type BlockOf<T extends EditorBlockType> = Extract<Block, { type: T }>;

export const TEXTSTUECK: Felder<Span> = {
	text: { art: "text", pflicht: true, beschreibung: "Der Text" },
	bold: { art: "janein", pflicht: false, beschreibung: "Fett" },
	italic: { art: "janein", pflicht: false, beschreibung: "Kursiv" },
	link: { art: "link", pflicht: false, beschreibung: "Macht das Textstück zum Link" },
};

export const SCHRITT: Felder<StepsBlock["items"][number]> = {
	title: { art: "zeile", pflicht: true, beschreibung: "Überschrift des Schritts" },
	content: { art: "textstuecke", pflicht: true, beschreibung: "Text des Schritts" },
};

export const BAUSTEINE: { [T in EditorBlockType]: { beschreibung: string; felder: Felder<BlockOf<T>>; genauEines?: readonly string[]; beispiel: BlockOf<T> } } = {
	text: {
		beschreibung: "Absatz",
		felder: { content: { art: "textstuecke", pflicht: true, beschreibung: "Inhalt des Absatzes" } },
		beispiel: { type: "text", content: [{ text: "Alles Weitere findest du auf " }, { text: "unserer Website", link: "{seite.url}/" }, { text: "." }] },
	},
	list: {
		beschreibung: "Aufzählung, entweder mit eigenen Punkten (items) oder aus Daten (from)",
		felder: {
			items: { art: "punkte", pflicht: false, beschreibung: "Eigene Punkte" },
			from: { art: "datenliste", pflicht: false, beschreibung: "Punkte aus den Daten der Mail" },
		},
		genauEines: ["items", "from"],
		beispiel: { type: "list", items: [[{ text: "Erster Punkt" }], [{ text: "Zweiter Punkt", bold: true }]] },
	},
	image: {
		beschreibung: "Bild. Am besten JPG, PNG oder GIF: WebP, AVIF und SVG zeigen manche Mailprogramme nicht an.",
		felder: {
			src: { art: "bild", pflicht: true, beschreibung: "Bildadresse" },
			alt: { art: "zeile", pflicht: true, beschreibung: "Was das Bild zeigt" },
			link: { art: "link", pflicht: false, beschreibung: "Ziel beim Klick auf das Bild" },
			width: { art: "breite", pflicht: false, beschreibung: "Breite in Pixel, ohne Angabe volle Breite" },
		},
		beispiel: { type: "image", src: "/_emdash/api/media/file/01EXAMPLE.jpg", alt: "Blick in den Kursraum", width: 536 },
	},
	button: {
		beschreibung: "Button in der Farbe der Website",
		felder: {
			label: { art: "zeile", pflicht: true, beschreibung: "Beschriftung" },
			url: { art: "link", pflicht: true, beschreibung: "Ziel" },
		},
		beispiel: { type: "button", label: "Zur Website", url: "{seite.url}/" },
	},
	notice: {
		beschreibung: "Hervorgehobener Hinweis",
		felder: {
			tone: { art: "ton", pflicht: true, beschreibung: "Art des Hinweises, bestimmt die Farbe" },
			content: { art: "textstuecke", pflicht: true, beschreibung: "Text des Hinweises" },
		},
		beispiel: { type: "notice", tone: "info", content: [{ text: "Bitte bring die Unterlagen mit." }] },
	},
	steps: {
		beschreibung: "Nummerierte Schritte",
		felder: { items: { art: "schritte", pflicht: true, beschreibung: "Mindestens ein Schritt" } },
		beispiel: { type: "steps", items: [{ title: "Anmelden", content: [{ text: "Öffne die Website." }] }, { title: "Loslegen", content: [{ text: "Starte mit der ersten Lektion." }] }] },
	},
	video: {
		beschreibung: "Vorschaubild mit Link zum Video. Mailprogramme spielen Videos nicht direkt ab.",
		felder: {
			url: { art: "link", pflicht: true, beschreibung: "Adresse des Videos" },
			thumbnail: { art: "bild", pflicht: true, beschreibung: "Vorschaubild" },
			title: { art: "zeile", pflicht: true, beschreibung: "Titel des Videos" },
		},
		beispiel: { type: "video", url: "https://www.example.com/video", thumbnail: "/_emdash/api/media/file/01EXAMPLE.jpg", title: "So geht es weiter" },
	},
	divider: { beschreibung: "Trennlinie", felder: {}, beispiel: { type: "divider" } },
};

export function isEditorBlockType(type: string): type is EditorBlockType {
	return Object.hasOwn(BAUSTEINE, type);
}

// ------------------------------------------------------------------ Bilder aus der Medienbibliothek

/** Genau der Pfad, den EmDash für hochgeladene Dateien liefert: ein Dateiname, keine Ordner, keine Parameter */
export const MEDIA_PATH_RE = /^\/_emdash\/api\/media\/file\/[A-Za-z0-9][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+)*$/;

/** Pfad aus der Medienbibliothek mit der Adresse der Website ergänzen; alles andere bleibt, wie es ist */
export function absoluteMediaUrl(url: string, origin: string | null): string | null {
	if (!MEDIA_PATH_RE.test(url)) return url;
	return origin ? `${origin}${url}` : null;
}

/** Alle Bildadressen der Bausteine mit Ort, z. B. `bloecke[2].src` */
export function mediaFields(blocks: readonly Block[]): { at: string; block: Record<string, unknown>; feld: string }[] {
	return blocks.flatMap((block, i) =>
		isEditorBlockType(block.type)
			? Object.entries(BAUSTEINE[block.type].felder as Record<string, Feld>)
					.filter(([, f]) => f.art === "bild")
					.map(([feld]) => ({ at: `bloecke[${i}].${feld}`, block: block as unknown as Record<string, unknown>, feld }))
			: [],
	);
}

// ------------------------------------------------------------------ Beschreibung für KI-Programme

const beschreibe = (felder: Record<string, Feld>) => Object.fromEntries(Object.entries(felder).map(([name, f]) => [name, { pflicht: f.pflicht, werte: FELD_ARTEN[f.art], beschreibung: f.beschreibung }]));

/** Aufbau aller Bausteine, die sich frei setzen lassen, mit Feldern und je einem gültigen Beispiel */
export function bausteinAufbau() {
	return {
		hinweis: `Aussehen, Schrift, Farben und Fußzeile kommen aus der Vorlage und lassen sich über die KI nicht ändern. Andere Felder als hier haben keine Wirkung. Höchstens ${MAX_BLOCKS} Bausteine je Mail.`,
		textstueck: beschreibe(TEXTSTUECK),
		schritt: beschreibe(SCHRITT),
		bausteine: Object.fromEntries(
			EDITOR_BLOCK_TYPES.map((type) => {
				const b = BAUSTEINE[type];
				return [type, { beschreibung: b.beschreibung, felder: beschreibe(b.felder as Record<string, Feld>), ...(b.genauEines ? { genauEinesVon: [...b.genauEines] } : {}), beispiel: b.beispiel as Block }];
			}),
		),
		jederBaustein: { when: "Optional: Baustein nur zeigen, wenn dieser Platzhalter oder diese Gruppe gesetzt ist (z. B. kunde.vorname, ohne Klammern), mit ! davor nur, wenn nicht." },
	};
}
