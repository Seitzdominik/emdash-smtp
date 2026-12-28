/**
 * Karte „Vorschlag der KI“ über dem Editor (ab 0.7.0): was in der Fassung neu ist und nach draußen führt, dazu Vorschau,
 * Verwerfen und Übernehmen. Die Zieladresse steht immer ganz da, nicht nur der Buttontext.
 */
import * as React from "react";
import type { MailEditorState } from "../../mails";
import type { Fremd } from "../../templates/fremd";
import { Button, Segmented } from "../ui";

export type Proposal = NonNullable<MailEditorState["vorschlag"]>;

export interface ProposalPreviewData {
	subject: string;
	preheader: string;
	html: string;
	text: string;
}

const PATHS = {
	ki: "M12 4l1.7 4.3L18 10l-4.3 1.7L12 16l-1.7-4.3L6 10l4.3-1.7zM18.5 15l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8zM5 15.5l.6 1.4 1.4.6-1.4.6L5 19.500l-.6-1.4-1.4-.6 1.4-.6z",
	link: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
	bild: "M4 5h16v14H4zM4 15l4.5-4.5 4 4L15 12l5 5M15.5 9h.01",
	mail: "M3 6.5A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.500v11a1.5 1.5 0 0 1-1.5 1.500h-15A1.5 1.5 0 0 1 3 17.500zM3.5 6.5 12 13l8.5-6.5",
	telefon: "M5 4h4l2 5-2.5 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
	konto: "M3 21h18M3 10h18M5 6l7-3 7 3M4 10v11M20 10v11M8 14v3M12 14v3M16 14v3",
} as const;

/** Icons nur für diese Karte; der Ordner ui/ bleibt für alle Plugins gleich */
function Zeichen({ name, size = 20 }: { name: keyof typeof PATHS; size?: number }) {
	return (
		<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
			<path d={PATHS[name]} />
		</svg>
	);
}

/** „Heute, 14:20 Uhr“, „Gestern, …“, sonst mit Datum */
export function proposalTime(iso: string, now = new Date()): string {
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return "";
	const tag = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
	const tage = Math.round((tag(now) - tag(d)) / 86_400_000);
	const wann = tage === 0 ? "Heute" : tage === 1 ? "Gestern" : d.toLocaleDateString("de-DE", { dateStyle: "medium" });
	return `${wann}, ${d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr`;
}

/** Überschrift, Stelle, ganzes Ziel und Zusatz einer Zeile */
export function proposalRow(f: Fremd): { titel: string; stelle: string | null; ziel: string; zusatz: string | null } {
	const technisch = f.technisch ? `Technische Schreibweise: ${f.technisch}` : null;
	if (f.art === "link") return { titel: f.domain ? `Link zu ${f.domain}` : f.platzhalter ? "Link aus einem Platzhalter" : "Link", stelle: f.stelle, ziel: f.ziel, zusatz: technisch };
	if (f.art === "bild") return { titel: f.domain ? `Bild von ${f.domain}` : "Bild", stelle: null, ziel: f.ziel, zusatz: technisch };
	if (f.art === "konto") return { titel: "Kontodaten", stelle: null, ziel: f.ziel, zusatz: f.inFirmendaten === null || f.inFirmendaten === undefined ? "Firmendaten nicht lesbar" : f.inFirmendaten ? "steht in deinen Firmendaten" : "steht nicht in deinen Firmendaten" };
	return { titel: f.art === "mail" ? "E-Mail-Adresse" : "Telefonnummer", stelle: f.stelle, ziel: f.ziel, zusatz: technisch };
}

export function ProposalCard({ proposal, canEdit, busy, onAccept, onDiscard, onPreview }: { proposal: Proposal; canEdit: boolean; busy: null | "accept" | "discard" | "other"; onAccept: () => void; onDiscard: () => void; onPreview: () => Promise<ProposalPreviewData | string | null> }) {
	const id = React.useId();
	const [preview, setPreview] = React.useState<ProposalPreviewData | null>(null);
	const [error, setError] = React.useState<string | null>(null);
	const [loading, setLoading] = React.useState(false);
	// Der Button ist beim Laden gesperrt und verliert dabei den Fokus. Danach bekommt er ihn zurück.
	const button = React.useRef<HTMLButtonElement>(null);
	const refocus = React.useRef(false);
	React.useEffect(() => {
		if (loading || preview || !refocus.current) return;
		refocus.current = false;
		if (!document.activeElement || document.activeElement === document.body) button.current?.focus();
	}, [loading, preview]);
	React.useEffect(() => setError(null), [proposal.kennung]);
	/** `onPreview` gibt die Vorschau, einen Fehlertext oder null, wenn der Editor schon Bescheid gesagt hat */
	const show = async () => {
		refocus.current = true;
		setLoading(true);
		setError(null);
		const r = await onPreview();
		setLoading(false);
		if (typeof r === "string") setError(r);
		else setPreview(r);
	};
	return (
		<section className="eda-card sm-vorschlag" aria-labelledby={id}>
			<div className="sm-vorschlag-kopf">
				<Zeichen name="ki" />
				<div>
					<h3 id={id}>Vorschlag der KI</h3>
					<p className="sm-sub">{proposalTime(proposal.at)}. Bis du übernimmst, geht die bisherige Mail raus.</p>
				</div>
			</div>
			<div className="sm-vorschlag-neu">
				{proposal.neu.length > 0 ? (
					<>
						<p className="sm-sub">Neu in dieser Mail</p>
						<ul>
							{proposal.neu.map((f, i) => {
								const z = proposalRow(f);
								return (
									<li key={i}>
										<Zeichen name={f.art} />
										<div>
											<strong>
												<bdi>{z.titel}</bdi>
											</strong>
											<span className="sm-sub">
												{z.stelle && (
													<>
														<bdi>{z.stelle}</bdi>
														{" · "}
													</>
												)}
												<bdi className="sm-ziel">{z.ziel}</bdi>
												{z.zusatz && ` · ${z.zusatz}`}
											</span>
										</div>
									</li>
								);
							})}
						</ul>
					</>
				) : (
					<p className="sm-sub">Alle fremden Adressen darin stehen inzwischen auch in der bisherigen Mail.</p>
				)}
			</div>
			{proposal.veraltet && <p className="sm-notice sm-notice--warn">Die Mail wurde nach diesem Vorschlag geändert. Übernehmen ersetzt diese Änderungen.</p>}
			{error && (
				<p className="sm-notice sm-notice--error" role="alert">
					{error}
				</p>
			)}
			<div className="sm-vorschlag-fuss">
				<Button ref={button} icon="eye" busy={loading} disabled={busy !== null} onClick={() => void show()}>
					Vorschau
				</Button>
				<Button disabled={!canEdit || busy !== null} busy={busy === "discard"} busyText="Verwirft …" onClick={onDiscard}>
					Verwerfen
				</Button>
				<Button variant="primary" disabled={!canEdit || busy !== null} busy={busy === "accept"} busyText="Übernimmt …" onClick={onAccept}>
					Übernehmen
				</Button>
			</div>
			{preview && <PreviewDialog preview={preview} onClose={() => setPreview(null)} />}
		</section>
	);
}

function PreviewDialog({ preview, onClose }: { preview: ProposalPreviewData; onClose: () => void }) {
	const ref = React.useRef<HTMLDialogElement>(null);
	const [tab, setTab] = React.useState<"html" | "text">("html");
	const id = React.useId();
	React.useEffect(() => {
		const d = ref.current;
		if (d && !d.open) {
			if (typeof d.showModal === "function") d.showModal();
			else d.setAttribute("open", "");
		}
	}, []);
	return (
		<dialog
			ref={ref}
			className="sm-vorschau"
			aria-labelledby={id}
			onCancel={(e) => {
				e.preventDefault();
				onClose();
			}}
		>
			<div className="sm-between">
				<h3 id={id}>Vorschau des Vorschlags</h3>
				<Button size="sm" onClick={onClose}>
					Schließen
				</Button>
			</div>
			<div className="sm-inbox">
				<strong>{preview.subject}</strong>
				<span className="sm-sub">{preview.preheader}</span>
			</div>
			<Segmented<"html" | "text"> size="sm" label="Ansicht der Vorschau" value={tab} options={[{ value: "html", label: "Vorschau" }, { value: "text", label: "Textfassung" }]} onChange={setTab} />
			{tab === "html" ? <iframe title="Vorschau des Vorschlags" sandbox="" referrerPolicy="no-referrer" srcDoc={preview.html} className="sm-frame" style={{ width: "100%" }} /> : <pre className="sm-textver">{preview.text}</pre>}
		</dialog>
	);
}
