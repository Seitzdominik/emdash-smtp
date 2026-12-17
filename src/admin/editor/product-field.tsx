/**
 * Feld-Widget „E-Mails“ im Produkt-Editor (0.2.2): Zusatz in der Bestellbestätigung und optional eine eigene
 * Bestellbestätigung, die nur gilt, wenn die Bestellung genau dieses Produkt enthält.
 *
 * Im Schema des Shops: Feld vom Typ json mit `widget: "smtp-mailer:emails"` und `options: { template:
 * "commerce.order-confirmation" }`. Gespeichert wird das Format aus templates/product.ts; der Shop prüft es beim
 * Speichern mit validateProductEmails(). Ab 0.3.0 zusätzlich „Eigene Mails“ (product-mails.tsx).
 */
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import * as React from "react";
import type { ProductInfo } from "../../mails";
import { PLUGIN_ID } from "../../meta";
import type { ProductEmails } from "../../templates/product";
import type { Anrede, Block, MailContent } from "../../templates/types";
import { ADMIN_CSS } from "../styles";
import { BlockList, type BlockIssue, type Variable } from "./blocks";
import { PlainField, TargetContext, type InsertTarget } from "./richtext";
import { ProductMails } from "./product-mails";
import { EDITOR_CSS } from "./styles";

const API = `/_emdash/api/plugins/${PLUGIN_ID}`;
const DEFAULT_TEMPLATE = "commerce.order-confirmation";

type Failure = { ok: false; error: string; message?: string; issues?: BlockIssue[]; detail?: string | null };

async function post<T>(route: string, body: unknown): Promise<T | Failure> {
	const res = await apiFetch(`${API}/${route}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
	return parseApiResponse<T | Failure>(res, "Anfrage fehlgeschlagen");
}

interface FieldProps {
	value: unknown;
	onChange: (value: unknown) => void;
	label?: string;
	id?: string;
	options?: { template?: string } & Record<string, unknown>;
}

function parse(value: unknown, template: string): ProductEmails {
	let v = value;
	if (typeof v === "string") {
		try {
			v = JSON.parse(v);
		} catch {
			v = null;
		}
	}
	return v && typeof v === "object" && (v as ProductEmails).v === 1 ? (v as ProductEmails) : { v: 1, template };
}

/** Leerer Wert, wenn nichts eingetragen ist (spart Daten am Produkt) */
function compact(v: ProductEmails): ProductEmails | null {
	const zusatz = Object.fromEntries(Object.entries(v.zusatz ?? {}).filter(([, b]) => b && b.length));
	const hasZusatz = Object.keys(zusatz).length > 0;
	const hasEigene = Boolean(v.eigene && (v.eigene.aktiv || v.eigene.du || v.eigene.sie));
	const hasMails = Boolean(v.mails && v.mails.length);
	if (!hasZusatz && !hasEigene && !hasMails) return null;
	return { v: 1, template: v.template, ...(hasZusatz ? { zusatz } : {}), ...(hasEigene ? { eigene: v.eigene } : {}), ...(hasMails ? { mails: v.mails } : {}), updatedAt: new Date().toISOString() };
}

function strip(issues: BlockIssue[], prefix: string): BlockIssue[] {
	return issues.filter((i) => i.at.startsWith(prefix)).map((i) => ({ ...i, at: i.at.slice(prefix.length) }));
}

export function ProductEmailsField({ value, onChange, label, options }: FieldProps) {
	const template = (typeof options?.template === "string" && options.template) || parse(value, DEFAULT_TEMPLATE).template || DEFAULT_TEMPLATE;
	const data = parse(value, template);
	const [info, setInfo] = React.useState<ProductInfo | null>(null);
	const [error, setError] = React.useState<string | null>(null);
	const [anrede, setAnrede] = React.useState<Anrede>("du");
	const [open, setOpen] = React.useState(Boolean(compact(data)));
	const [preview, setPreview] = React.useState<{ html: string; subject: string; preheader: string; templateVersion: string } | null>(null);
	const [showPreview, setShowPreview] = React.useState(false);
	const [mitWeiteren, setMitWeiteren] = React.useState(false);
	const [issues, setIssues] = React.useState<BlockIssue[]>([]);
	const [note, setNote] = React.useState<{ tone: "ok" | "error" | "warn"; text: string } | null>(null);
	const [busy, setBusy] = React.useState(false);
	const target = React.useRef<InsertTarget | null>(null);
	const targets = React.useMemo(() => ({ set: (t: InsertTarget | null) => (target.current = t), current: () => target.current }), []);

	React.useEffect(() => {
		post<ProductInfo>("mails/product-info", { template })
			.then((r) => (r.ok ? setInfo(r) : setError(r.message ?? r.error)))
			.catch((e) => setError(e instanceof Error ? e.message : String(e)));
	}, [template]);

	const update = (next: ProductEmails) => onChange(compact({ ...next, template }));
	const valueKey = JSON.stringify(compact(data));

	// Prüfung und Vorschau bei jeder Änderung (verzögert)
	React.useEffect(() => {
		if (!info || !open) return;
		const t = setTimeout(() => {
			post<{ ok: true; html: string; subject: string; preheader: string; templateVersion: string }>("mails/product-preview", { template, anrede, emails: compact(data), mitWeiteren })
				.then((r) => {
					if (r.ok) {
						setPreview(r);
						setIssues([]);
					} else {
						setIssues(r.issues ?? []);
						setPreview(null);
					}
				})
				.catch(() => {});
		}, 500);
		return () => clearTimeout(t);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [valueKey, anrede, info, open, mitWeiteren]);

	const header = (
		<div className="sm-between">
			<div>
				<strong>{label || "E-Mails"}</strong>
				<p className="sm-sub">Texte für die {info?.mail.titel ?? "Bestellbestätigung"}, wenn dieses Produkt bestellt wird.</p>
			</div>
			{!open && (
				<button type="button" className="sm-btn sm-btn--sm" onClick={() => setOpen(true)}>
					Bearbeiten
				</button>
			)}
		</div>
	);

	if (error)
		return (
			<div className="sm">
				<style>{ADMIN_CSS + EDITOR_CSS}</style>
				<div className="sm-card">
					{header}
					<p className="sm-notice sm-notice--error">{error}</p>
				</div>
			</div>
		);
	if (!open || !info)
		return (
			<div className="sm">
				<style>{ADMIN_CSS + EDITOR_CSS}</style>
				<div className="sm-card">
					{header}
					{compact(data) ? <p className="sm-sub">Eigene Texte hinterlegt{data.mails?.length ? ` · ${data.mails.length} eigene ${data.mails.length === 1 ? "Mail" : "Mails"}` : ""}.</p> : <p className="sm-sub">Keine eigenen Texte: Es gilt die normale Bestellbestätigung.</p>}
				</div>
			</div>
		);

	const vars = info.variablen as Variable[];
	const zusatz = data.zusatz?.[anrede] ?? [];
	const eigene = data.eigene;
	const own = eigene?.[anrede] ?? null;
	const setZusatz = (blocks: Block[]) => update({ ...data, zusatz: { ...data.zusatz, [anrede]: blocks } });
	const setOwn = (c: MailContent) => update({ ...data, eigene: { aktiv: eigene?.aktiv ?? true, ...eigene, [anrede]: c } });
	const toggleOwn = (aktiv: boolean) => {
		const start = own ?? (anrede === "sie" ? info.standard.sie : info.standard.du) ?? info.standard.du;
		update({ ...data, eigene: { ...eigene, aktiv, ...(aktiv && !own ? { [anrede]: JSON.parse(JSON.stringify(start)) as MailContent } : {}) } });
	};
	const zIssues = strip(issues, `zusatz.${anrede}.`);
	const oIssues = strip(issues, `eigene.${anrede}.`);
	const otherIssues = issues.filter((i) => !i.at.startsWith(`zusatz.${anrede}.`) && !i.at.startsWith(`eigene.${anrede}.`) && !i.at.startsWith("mails["));

	const test = async () => {
		setBusy(true);
		setNote(null);
		try {
			const r = await post<{ ok: true; to: string }>("mails/product-test", { template, anrede, emails: compact(data), mitWeiteren });
			setNote(r.ok ? { tone: "ok", text: `Testmail an ${r.to} gesendet.` } : { tone: "error", text: [r.message ?? r.error, r.detail].filter(Boolean).join(" · ") });
		} catch (e) {
			setNote({ tone: "error", text: e instanceof Error ? e.message : String(e) });
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="sm">
			<style>{ADMIN_CSS + EDITOR_CSS}</style>
			<TargetContext.Provider value={targets}>
				<div className="sm-card">
					{header}
					{info.mail.formen.length > 1 && (
						<div className="sm-row" role="group" aria-label="Anrede">
							{info.mail.formen.map((a) => (
								<button key={a} type="button" className="sm-btn sm-btn--chip" aria-pressed={a === anrede} onClick={() => setAnrede(a)}>
									{a === "du" ? "Du" : "Sie"}-Form
									{(data.zusatz?.[a]?.length || data.eigene?.[a]) ? " ●" : ""}
								</button>
							))}
						</div>
					)}
					{otherIssues.length > 0 && <p className="sm-notice sm-notice--error">{otherIssues.map((i) => i.message).join(" ")}</p>}

					<h3>Zusatz in der Bestellbestätigung</h3>
					<p className="sm-sub">Erscheint unter dem normalen Text, auch wenn noch andere Produkte in der Bestellung sind. Platzhalter wie {"{produkt.titel}"} beziehen sich auf dieses Produkt.</p>
					<BlockList blocks={zusatz} onChange={setZusatz} issues={zIssues} vars={vars} required={[]} types={info.editorTypes as never} />

					<h3>Eigene Bestellbestätigung</h3>
					<label className="sm-row">
						<input type="checkbox" checked={Boolean(eigene?.aktiv)} onChange={(e) => toggleOwn(e.target.checked)} />
						<span>Statt der normalen Bestellbestätigung verschicken, wenn nur dieses Produkt bestellt wird</span>
					</label>
					{eigene?.aktiv && own && (
						<>
							<p className="sm-sub">Pflichtbausteine (Bestellübersicht, Rechtstexte, Rechnung) bleiben gesperrt. Mit weiteren Produkten im Warenkorb gilt die normale Bestellbestätigung mit den Zusätzen.</p>
							<label className="sm-field">
								<span className="sm-field-label">Betreff</span>
								<PlainField value={own.betreff} invalid={oIssues.some((i) => i.at === "betreff")} onChange={(betreff) => setOwn({ ...own, betreff })} />
							</label>
							<label className="sm-field">
								<span className="sm-field-label">Vorschautext</span>
								<PlainField value={own.vorschau ?? ""} onChange={(vorschau) => setOwn({ ...own, vorschau })} />
							</label>
							<BlockList blocks={own.bloecke} onChange={(bloecke) => setOwn({ ...own, bloecke })} issues={oIssues} vars={vars} required={info.bausteine} types={info.editorTypes as never} />
						</>
					)}

					<ProductMails mails={data.mails ?? []} onChange={(mails) => update({ ...data, mails })} issues={issues.filter((i) => i.at.startsWith("mails["))} anrede={anrede} formen={info.mail.formen} />

					<details className="sm-details">
						<summary>Platzhalter (Bestellbestätigung)</summary>
						<div className="sm-ph-list">
							{vars
								.filter((v) => v.kind !== "items" && v.kind !== "textlist")
								.map((v) => (
									<button key={v.name} type="button" className="sm-ph-item" onMouseDown={(e) => e.preventDefault()} onClick={() => target.current?.insert(v.name)}>
										<span className="sm-ph">{v.name}</span>
										<span className="sm-sub">{v.beschreibung}</span>
									</button>
								))}
							{info.undt.map((u) => (
								<button key={u.name} type="button" className="sm-ph-item" onMouseDown={(e) => e.preventDefault()} onClick={() => target.current?.insert(u.name)}>
									<span className="sm-ph">{u.name}</span>
									<span className="sm-sub">{u.beispiel}</span>
								</button>
							))}
						</div>
					</details>

					<div className="sm-row">
						<button type="button" className="sm-btn sm-btn--sm" onClick={() => setShowPreview(!showPreview)} aria-expanded={showPreview}>
							{showPreview ? "Vorschau ausblenden" : "Vorschau"}
						</button>
						<button type="button" className="sm-btn sm-btn--chip" aria-pressed={!mitWeiteren} onClick={() => setMitWeiteren(false)}>
							Nur dieses Produkt
						</button>
						<button type="button" className="sm-btn sm-btn--chip" aria-pressed={mitWeiteren} onClick={() => setMitWeiteren(true)}>
							Mit weiteren Produkten
						</button>
						<button type="button" className="sm-btn sm-btn--sm" disabled={busy || issues.length > 0} onClick={test}>
							{busy ? "Sende …" : "Testmail an mich"}
						</button>
					</div>
					{note && <p className={`sm-notice sm-notice--${note.tone}`}>{note.text}</p>}
					{showPreview && preview && (
						<>
							<div className="sm-inbox">
								<strong>{preview.subject}</strong>
								<span className="sm-sub">{preview.preheader}</span>
							</div>
							<iframe title="Vorschau der Bestellbestätigung" sandbox="" srcDoc={preview.html} className="sm-frame" style={{ width: "100%", colorScheme: "light" }} />
							<p className="sm-sub">Mit Beispieldaten{preview.templateVersion === "produkt" ? " · eigene Bestellbestätigung dieses Produkts" : ""}. Speichern über „Speichern“ beim Produkt.</p>
						</>
					)}
				</div>
			</TargetContext.Provider>
		</div>
	);
}
