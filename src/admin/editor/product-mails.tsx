/**
 * Eigene Mails eines Produkts (ab 0.3.0) im Feld-Widget „E-Mails“: Auslöser, Verzögerung, Texte, Freigabe.
 *
 * Redakteur:innen schreiben die Texte; ob eine Mail „Info zum Produkt“ oder „Werbung“ ist, legt ein Admin per
 * Freigabe fest (gespeichert in emdash-smtp, nicht am Produkt). Ohne Freigabe wird die Mail nicht eingeplant.
 */
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import * as React from "react";
import { PLUGIN_ID } from "../../meta";
import type { ApprovalState } from "../../queue/approval";
import type { ProductMail } from "../../templates/product";
import type { Anrede, MailContent } from "../../templates/types";
import { Icon, useConfirm, buttonClass } from "../ui";
import { BlockList, type BlockIssue, type Variable } from "./blocks";
import { PlaceholderRows } from "./placeholders";
import { PlainField, TargetContext } from "./richtext";

const API = `/_emdash/api/plugins/${PLUGIN_ID}`;
type Failure = { ok: false; error: string; message?: string; issues?: BlockIssue[]; detail?: string | null };

async function post<T>(route: string, body: unknown): Promise<T | Failure> {
	const res = await apiFetch(`${API}/${route}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
	return parseApiResponse<T | Failure>(res, "Anfrage fehlgeschlagen");
}

interface TriggerInfo {
	id: string;
	titel: string;
	plugin: string;
	beschreibung: string;
	/** Kleinste Verzögerung in Tagen, 0 = „sofort“ ist erlaubt */
	minTage: number;
	standard: { du: MailContent; sie?: MailContent };
	variablen: Variable[];
}

interface StatesResponse {
	ok: true;
	isAdmin: boolean;
	states: Record<string, ApprovalState>;
	triggers: TriggerInfo[];
	undt: { name: string; beispiel: string }[];
	editorTypes: string[];
}

/** Hinweis für Admins bei der Freigabe als Werbung (Entscheidung 18.12.2026; rechtlich zu prüfen) */
export const WERBUNG_HINWEIS =
	"„Werbung“: nur für ähnliche eigene Produkte (§ 7 Abs. 3 UWG). Jede Werbemail bekommt einen Abmeldelink. Geht nur an Kund:innen, denen beim Kauf der Widerspruchshinweis angezeigt wurde.";

function newId() {
	const bytes = crypto.getRandomValues(new Uint8Array(10));
	return `pm_${[...bytes].map((b) => (b % 36).toString(36)).join("")}`;
}

const MAX_TAGE = 365;

/** Verzögerung, wie sie gilt: nie unter dem Mindestwert des Auslösers, auch bei Mails von früher */
function daysOf(mail: ProductMail, trigger: TriggerInfo | null | undefined): number {
	return Math.max(mail.tage, trigger?.minTage ?? 0);
}

function strip(issues: BlockIssue[], prefix: string): BlockIssue[] {
	return issues.filter((i) => i.at.startsWith(prefix)).map((i) => ({ ...i, at: i.at.slice(prefix.length) }));
}

function StateBadge({ state }: { state: ApprovalState | undefined }) {
	if (!state) return null;
	if (state.state === "wartet") return <span className="sm-badge sm-badge--warn">Wartet auf Freigabe</span>;
	if (state.state === "geaendert") return <span className="sm-badge sm-badge--warn">Text geändert: neue Freigabe nötig</span>;
	return <span className={`sm-badge ${state.art === "werbung" ? "sm-badge--info" : "sm-badge--ok"}`}>{state.art === "werbung" ? "Werbung" : "Info zum Produkt"}</span>;
}

export function ProductMails(props: { mails: ProductMail[]; onChange: (mails: ProductMail[]) => void; issues: BlockIssue[]; anrede: Anrede; formen: Anrede[] }) {
	const { mails, onChange, anrede } = props;
	const [info, setInfo] = React.useState<StatesResponse | null>(null);
	const [error, setError] = React.useState<string | null>(null);
	const [openId, setOpenId] = React.useState<string | null>(null);
	const [newTrigger, setNewTrigger] = React.useState("");
	const key = JSON.stringify(mails);

	const reload = React.useCallback(() => {
		post<StatesResponse>("mails/productmail-states", { mails })
			.then((r) => (r.ok ? (setInfo(r), setError(null)) : setError(r.message ?? r.error)))
			.catch((e) => setError(e instanceof Error ? e.message : String(e)));
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [key]);

	React.useEffect(() => {
		const t = setTimeout(reload, 400);
		return () => clearTimeout(t);
	}, [reload]);

	if (error) return <p className="sm-notice sm-notice--error">Eigene Mails: {error}</p>;
	if (!info) return null;

	const triggers = info.triggers;
	const set = (i: number, m: ProductMail) => onChange(mails.map((x, j) => (j === i ? m : x)));
	const add = () => {
		const t = triggers.find((x) => x.id === (newTrigger || triggers[0]?.id));
		if (!t) return;
		const m: ProductMail = { id: newId(), titel: "", ausloeser: t.id, tage: t.minTage, aktiv: false, du: structuredClone(t.standard.du), sie: t.standard.sie ? structuredClone(t.standard.sie) : undefined };
		onChange([...mails, m]);
		setOpenId(m.id);
	};

	return (
		<div className="sm-pm">
			<h3>Eigene Mails</h3>
			<p className="sm-sub">
				Mails zu diesem Produkt, ausgelöst durch ein Ereignis (z. B. Kauf) und auf Wunsch einige Tage später verschickt. <strong>Info zum Produkt</strong> sind Hinweise, die zur
				Nutzung nötig sind (Zugang, Anleitung, Termine). <strong>Werbung</strong> ist alles, was zu weiteren Käufen anregen soll; sie bekommt automatisch einen Abmeldelink, geht nicht an
				Adressen mit Widerspruch und nur an Kund:innen, denen beim Kauf der Widerspruchshinweis angezeigt wurde. Die Einordnung legt ein Admin fest; vorher wird nichts verschickt.
			</p>
			{mails.map((m, i) => {
				const t = triggers.find((x) => x.id === m.ausloeser);
				const st = info.states[m.id];
				const prefix = `mails[${i}].`;
				const own = strip(props.issues, prefix);
				const isOpen = openId === m.id;
				const tage = daysOf(m, t);
				return (
					<div key={m.id} className="sm-pm-item">
						<div className="sm-between">
							<button type="button" className="sm-pm-toggle" aria-expanded={isOpen} onClick={() => setOpenId(isOpen ? null : m.id)}>
								<Icon name={isOpen ? "chevronDown" : "chevronRight"} size={16} />
								<strong>{m.titel || "(ohne Titel)"}</strong>{" "}
								<span className="sm-sub">
									{t?.titel ?? m.ausloeser} · {tage === 0 ? "sofort" : `nach ${tage} ${tage === 1 ? "Tag" : "Tagen"}`}
									{m.aktiv ? "" : " · aus"}
								</span>
							</button>
							<span className="sm-row">
								<StateBadge state={st} />
								{own.length > 0 && <span className="sm-badge sm-badge--error">Fehler</span>}
							</span>
						</div>
						{isOpen && (
							<MailEditor
								mail={m}
								onChange={(x) => set(i, x)}
								onDelete={() => onChange(mails.filter((_, j) => j !== i))}
								issues={own}
								trigger={t ?? null}
								triggers={triggers}
								anrede={props.formen.includes(anrede) ? anrede : "du"}
								state={st}
								isAdmin={info.isAdmin}
								undt={info.undt}
								types={info.editorTypes}
								onApproved={reload}
							/>
						)}
					</div>
				);
			})}
			{triggers.length === 0 ? (
				<p className="sm-sub">Noch kein Auslöser angemeldet. Auslöser kommen von Shop und Kursen (smtpMailer({"{"} triggers {"}"})).</p>
			) : mails.length < 10 ? (
				<div className="sm-row">
					<select className="sm-input sm-input--sm" value={newTrigger || triggers[0]!.id} onChange={(e) => setNewTrigger(e.target.value)} aria-label="Auslöser der neuen Mail">
						{triggers.map((t) => (
							<option key={t.id} value={t.id}>
								{t.titel}
							</option>
						))}
					</select>
					<button type="button" className={buttonClass("secondary", "sm")} onClick={add}>
						Neue Mail
					</button>
				</div>
			) : null}
		</div>
	);
}

/** Tage als Zahl. Beim Tippen bleibt die Eingabe stehen, gespeichert wird immer ein gültiger Wert; beim Verlassen steht er auch im Feld. */
function DaysInput(props: { value: number; min: number; invalid: boolean; onChange: (tage: number) => void }) {
	const [draft, setDraft] = React.useState<string | null>(null);
	return (
		<input
			type="number"
			className="sm-input"
			min={props.min}
			max={MAX_TAGE}
			step={1}
			value={draft ?? props.value}
			aria-invalid={props.invalid}
			onChange={(e) => {
				setDraft(e.target.value);
				props.onChange(Math.max(props.min, Math.min(MAX_TAGE, Math.round(Number(e.target.value) || 0))));
			}}
			onBlur={() => setDraft(null)}
		/>
	);
}

function MailEditor(props: {
	mail: ProductMail;
	onChange: (m: ProductMail) => void;
	onDelete: () => void;
	issues: BlockIssue[];
	trigger: TriggerInfo | null;
	triggers: TriggerInfo[];
	anrede: Anrede;
	state: ApprovalState | undefined;
	isAdmin: boolean;
	undt: { name: string; beispiel: string }[];
	types: string[];
	onApproved: () => void;
}) {
	const [confirmDialog, ask] = useConfirm();
	const { mail, onChange, anrede } = props;
	const targets = React.useContext(TargetContext);
	const [preview, setPreview] = React.useState<{ html: string; subject: string; werbung: boolean } | null>(null);
	const [note, setNote] = React.useState<{ tone: "ok" | "error" | "warn"; text: string } | null>(null);
	const [busy, setBusy] = React.useState(false);
	const content = mail[anrede] ?? mail.du ?? null;
	const setContent = (c: MailContent) => onChange({ ...mail, [anrede]: c });
	const vars = props.trigger?.variablen ?? [];
	const minTage = props.trigger?.minTage ?? 0;
	const issueAt = (p: string) => props.issues.some((i) => i.at === `${anrede}.${p}` || i.at === p);
	const contentIssues = strip(props.issues, `${anrede}.`);

	const run = async (fn: () => Promise<void>) => {
		setBusy(true);
		setNote(null);
		try {
			await fn();
		} catch (e) {
			setNote({ tone: "error", text: e instanceof Error ? e.message : String(e) });
		} finally {
			setBusy(false);
		}
	};
	const showPreview = () =>
		run(async () => {
			const r = await post<{ ok: true; html: string; subject: string; werbung: boolean }>("mails/productmail-preview", { mail, anrede });
			if (r.ok) setPreview(r);
			else setNote({ tone: "error", text: r.message ?? r.error });
		});
	const test = () =>
		run(async () => {
			const r = await post<{ ok: true; to: string }>("mails/productmail-test", { mail, anrede });
			setNote(r.ok ? { tone: "ok", text: `Testmail an ${r.to} gesendet.` } : { tone: "error", text: [r.message ?? r.error, r.detail].filter(Boolean).join(" · ") });
		});
	const approve = (art: "info" | "werbung" | null) =>
		run(async () => {
			const r = art ? await post<{ ok: true }>("admin/productmail-approve", { mail, art }) : await post<{ ok: true }>("admin/productmail-revoke", { mail });
			if (r.ok) {
				setNote({ tone: "ok", text: art ? `Als ${art === "werbung" ? "Werbung" : "Info zum Produkt"} freigegeben. Das Produkt noch speichern.` : "Freigabe zurückgezogen." });
				props.onApproved();
			} else setNote({ tone: "error", text: r.message ?? r.error });
		});

	return (
		<div className="sm-pm-edit">
			{confirmDialog}
			<div className="sm-grid">
				<label className="sm-field">
					<span className="sm-field-label">Titel (intern)</span>
					<input type="text" className="sm-input" value={mail.titel} maxLength={120} aria-invalid={issueAt("titel")} onChange={(e) => onChange({ ...mail, titel: e.target.value })} />
				</label>
				<label className="sm-field">
					<span className="sm-field-label">Auslöser</span>
					<select
						className="sm-input"
						value={mail.ausloeser}
						onChange={(e) => onChange({ ...mail, ausloeser: e.target.value, tage: daysOf(mail, props.triggers.find((t) => t.id === e.target.value)) })}
					>
						{props.triggers.map((t) => (
							<option key={t.id} value={t.id}>
								{t.titel}
							</option>
						))}
						{!props.trigger && <option value={mail.ausloeser}>{mail.ausloeser} (nicht angemeldet)</option>}
					</select>
				</label>
				<label className="sm-field">
					<span className="sm-field-label">Verzögerung in Tagen {minTage > 0 ? `(mindestens ${minTage})` : "(0 = sofort)"}</span>
					<DaysInput value={daysOf(mail, props.trigger)} min={minTage} invalid={issueAt("tage")} onChange={(tage) => onChange({ ...mail, tage })} />
				</label>
			</div>
			{props.trigger?.beschreibung && <p className="sm-sub">{props.trigger.beschreibung}</p>}
			<label className="sm-check">
				<input type="checkbox" checked={mail.aktiv} onChange={(e) => onChange({ ...mail, aktiv: e.target.checked })} />
				<span>Aktiv (nach Freigabe wird die Mail bei jedem passenden Ereignis eingeplant)</span>
			</label>

			{content ? (
				<>
					<label className="sm-field">
						<span className="sm-field-label">Betreff</span>
						<PlainField value={content.betreff} invalid={issueAt("betreff")} onChange={(betreff) => setContent({ ...content, betreff })} />
					</label>
					<label className="sm-field">
						<span className="sm-field-label">Vorschautext</span>
						<PlainField value={content.vorschau ?? ""} onChange={(vorschau) => setContent({ ...content, vorschau })} />
					</label>
					<BlockList blocks={content.bloecke} onChange={(bloecke) => setContent({ ...content, bloecke })} issues={contentIssues} vars={vars} required={[]} types={props.types as never} />
				</>
			) : (
				<button type="button" className={buttonClass("secondary", "sm")} onClick={() => props.trigger && setContent(structuredClone(anrede === "sie" ? (props.trigger.standard.sie ?? props.trigger.standard.du) : props.trigger.standard.du))}>
					{anrede === "sie" ? "Sie-Form anlegen" : "Du-Form anlegen"}
				</button>
			)}

			<details className="sm-details">
				<summary>Platzhalter</summary>
				<p className="sm-sub">Klick fügt an der Schreibmarke ein; der Button daneben kopiert den Platzhalter.</p>
				<PlaceholderRows vars={vars} undt={props.undt} onInsert={(n) => targets.current()?.insert(n)} />
			</details>

			<div className="sm-row">
				<button type="button" className={buttonClass("secondary", "sm")} disabled={busy} onClick={showPreview}>
					Vorschau
				</button>
				<button type="button" className={buttonClass("secondary", "sm")} disabled={busy || props.issues.length > 0} onClick={test}>
					Testmail an mich
				</button>
				{props.isAdmin && (
					<>
						<button type="button" className={buttonClass("secondary", "sm")} disabled={busy || props.issues.length > 0} onClick={() => approve("info")}>
							Als Info freigeben
						</button>
						<button type="button" className={buttonClass("secondary", "sm")} disabled={busy || props.issues.length > 0} onClick={() => approve("werbung")}>
							Als Werbung freigeben
						</button>
						{props.state && props.state.state !== "wartet" && (
							<button type="button" className={buttonClass("secondary", "sm")} disabled={busy} onClick={() => approve(null)}>
								Freigabe zurückziehen
							</button>
						)}
					</>
				)}
				<button type="button" className={buttonClass("danger", "sm")} onClick={() => void ask({ title: "Diese Mail entfernen?", text: "Schon geplante Mails werden dann nicht verschickt.", confirmLabel: "Entfernen", tone: "danger" }).then((ok) => ok && props.onDelete())}>
					Entfernen
				</button>
			</div>
			{props.isAdmin && <p className="sm-sub">{WERBUNG_HINWEIS}</p>}
			{!props.isAdmin && props.state?.state !== "freigegeben" && <p className="sm-sub">Ein Admin muss die Mail als „Info zum Produkt“ oder „Werbung“ freigeben.</p>}
			{note && <p className={`sm-notice sm-notice--${note.tone}`}>{note.text}</p>}
			{preview && (
				<>
					<div className="sm-inbox">
						<strong>{preview.subject}</strong>
						{preview.werbung && <span className="sm-sub">mit Abmeldelink (Werbung)</span>}
					</div>
					<iframe title={`Vorschau ${mail.titel}`} sandbox="" srcDoc={preview.html} className="sm-frame" style={{ width: "100%", colorScheme: "light" }} />
				</>
			)}
		</div>
	);
}
