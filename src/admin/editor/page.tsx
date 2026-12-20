/**
 * Mail-Editor im Bereich „E-Mails“ (Redakteur:innen und Admins): Live-Vorschau, Platzhalter, Testmail an die eigene
 * Adresse, Versionen und „Auf Standard zurücksetzen“. Der Server prüft alles selbst (Rolle, Pflichtbausteine,
 * Platzhalter, Links). Speichern, Verwerfen und Testmail stehen in der Kopfzeile.
 */
import * as React from "react";
import type { MailEditorState } from "../../mails";
import type { Anrede, Block, MailContent } from "../../templates/types";
import { dateTime, errorText, post, seconds, type Failure as ApiFailure } from "../api";
import { artIcon } from "../sections/mails";
import { rootCrumb, type SectionProps } from "../sections/types";
import { Chip, Icon, MenuButton, PageHeader, Segmented, useConfirm, useGuard, type MenuItem } from "../ui";
import { BlockList, type BlockIssue, type Variable } from "./blocks";
import { PlaceholderRows } from "./placeholders";
import { PlainField, TargetContext, type InsertTarget } from "./richtext";

type Failure = Omit<ApiFailure, "issues"> & { issues?: BlockIssue[] };
/** Routen des Editors melden Bausteinfehler */
const call = post as unknown as <T>(route: string, body?: unknown) => Promise<T | Failure>;

const ANREDE_LABEL: Record<Anrede, string> = { du: "Du", sie: "Sie" };
const EMPF_LABEL = { kunde: "an Kund:innen", admin: "an das Team", nutzer: "an Nutzer:innen", shop: "an den Shop", buchhaltung: "an die Buchhaltung" } as Record<string, string>;

// ------------------------------------------------------------------ Editor

interface Preview {
	subject: string;
	preheader: string;
	html: string;
	text: string;
	bytes: number;
}

function same(a: unknown, b: unknown): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}

export function Editor({ id, anrede, go, dash, isAdmin }: SectionProps & { id: string; anrede: Anrede }) {
	const guard = useGuard();
	const [confirmDialog, ask] = useConfirm();
	const [state, setState] = React.useState<MailEditorState | null>(null);
	const [draft, setDraft] = React.useState<MailContent | null>(null);
	const [error, setError] = React.useState<string | null>(null);
	const [issues, setIssues] = React.useState<BlockIssue[]>([]);
	const [preview, setPreview] = React.useState<Preview | null>(null);
	const [previewNote, setPreviewNote] = React.useState<string | null>(null);
	const [tab, setTab] = React.useState<"html" | "text">("html");
	const [width, setWidth] = React.useState<"desktop" | "mobile">("desktop");
	const [scheme, setScheme] = React.useState<"light" | "dark">("light");
	const [busy, setBusy] = React.useState<null | "save" | "test" | "reset" | "restore">(null);
	const [notice, setNotice] = React.useState<{ tone: "ok" | "error" | "warn"; text: string } | null>(null);
	const target = React.useRef<InsertTarget | null>(null);
	const versionsRef = React.useRef<HTMLDivElement>(null);
	const targets = React.useMemo(() => ({ set: (t: InsertTarget | null) => (target.current = t), current: () => target.current }), []);

	const apply = (s: MailEditorState) => {
		setState(s);
		setDraft(s.content);
		setIssues([]);
	};

	React.useEffect(() => {
		call<MailEditorState>("mails/get", { id, anrede })
			.then((r) => (r.ok ? apply(r) : setError(r.message ?? r.error)))
			.catch((e) => setError(errorText(e)));
	}, [id, anrede]);

	const dirty = Boolean(state && draft && !same(draft, state.content));

	// Vorschau mit kurzer Verzögerung nach jeder Änderung
	React.useEffect(() => {
		if (!draft) return;
		const t = setTimeout(() => {
			call<Preview & { ok: true }>("mails/preview", { id, anrede, content: draft })
				.then((r) => {
					if (r.ok) {
						setPreview(r);
						setPreviewNote(null);
						setIssues([]);
					} else {
						setPreviewNote(r.message ?? r.error);
						setIssues(r.issues ?? []);
					}
				})
				.catch((e) => setPreviewNote(errorText(e)));
		}, 450);
		return () => clearTimeout(t);
	}, [draft, id, anrede]);

	// Pfad ohne Dopplung: E-Mails › Shop › Bestellbestätigung. „E-Mails“ führt wie überall zum Dashboard,
	// „Shop“ zur Gruppe in der Liste.
	const crumbs = [rootCrumb(go)];

	if (error || !state || !draft)
		return (
			<>
				<PageHeader crumbs={[...crumbs, { label: "Mail" }]} title="Mail bearbeiten" />
				{error ? <p className="sm-notice sm-notice--error">{error}</p> : <p className="sm-sub">Lade …</p>}
			</>
		);

	const result = (r: MailEditorState | Failure, okText: string) => {
		if (r.ok) {
			apply(r);
			setNotice({ tone: "ok", text: okText });
		} else {
			setIssues(r.issues ?? []);
			setNotice({ tone: r.error === "CONFLICT" ? "warn" : "error", text: r.message ?? r.error });
		}
	};

	const save = async () => {
		setBusy("save");
		setNotice(null);
		try {
			result(await call<MailEditorState>("mails/save", { id, anrede, content: draft, revision: state.revision }), "Gespeichert. Ab jetzt verschickt die Website diese Fassung.");
		} catch (e) {
			setNotice({ tone: "error", text: errorText(e) });
		} finally {
			setBusy(null);
		}
	};

	const reset = async () => {
		if (!(await ask({ title: "Eigene Fassung verwerfen?", text: "Die Website verschickt dann wieder den Standardtext. Die bisherigen Versionen bleiben in der Liste.", confirmLabel: "Verwerfen", tone: "danger" }))) return;
		setBusy("reset");
		setNotice(null);
		try {
			result(await call<MailEditorState>("mails/reset", { id, anrede, revision: state.revision }), "Zurückgesetzt. Die Website verschickt wieder den Standardtext.");
		} catch (e) {
			setNotice({ tone: "error", text: errorText(e) });
		} finally {
			setBusy(null);
		}
	};

	const restore = async (version: number) => {
		if (dirty && !(await ask({ title: "Ungespeicherte Änderungen verwerfen?", text: `Danach wird Version ${version} wiederhergestellt.`, confirmLabel: "Verwerfen und wiederherstellen", tone: "danger" }))) return;
		setBusy("restore");
		setNotice(null);
		try {
			result(await call<MailEditorState>("mails/restore", { id, anrede, version, revision: state.revision }), `Version ${version} wiederhergestellt.`);
		} catch (e) {
			setNotice({ tone: "error", text: errorText(e) });
		} finally {
			setBusy(null);
		}
	};

	const loadVersion = async (version: number) => {
		if (dirty && !(await ask({ title: "Ungespeicherte Änderungen ersetzen?", text: `Version ${version} wird in den Editor geladen.`, confirmLabel: "Ersetzen", tone: "danger" }))) return;
		const r: { ok: true; content: MailContent } | Failure = await call<{ ok: true; content: MailContent }>("mails/version", { id, anrede, version });
		if (r.ok) {
			setDraft(r.content);
			setNotice({ tone: "warn", text: `Version ${version} im Editor geladen. Erst „Speichern“ macht sie aktiv.` });
		} else setNotice({ tone: "error", text: r.message ?? r.error });
	};

	const test = async () => {
		setBusy("test");
		setNotice(null);
		try {
			const r: { ok: true; totalMs: number; to: string } | Failure = await call<{ ok: true; totalMs: number; to: string }>("mails/test", { id, anrede, content: draft });
			if (r.ok) setNotice({ tone: "ok", text: `Testmail an ${r.to} gesendet (${(r.totalMs / 1000).toFixed(1).replace(".", ",")} s). Betreff beginnt mit „[Test]“.` });
			else {
				setIssues(r.issues ?? []);
				setNotice({ tone: "error", text: [r.message ?? r.error, r.detail].filter(Boolean).join(" · ") });
			}
		} catch (e) {
			setNotice({ tone: "error", text: errorText(e) });
		} finally {
			setBusy(null);
		}
	};

	const art = artIcon(state.mail.art);
	const menu: MenuItem[] = [
		{ label: "Versionen", icon: "log", onSelect: () => versionsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }) },
		{ label: "Auf Standard zurücksetzen", icon: "refresh", danger: true, disabled: !state.custom || busy !== null, onSelect: () => void reset() },
	];
	const topIssues = issues.filter((i) => !i.at.startsWith("bloecke["));
	const at = (f: string) => issues.filter((i) => i.at === f);
	const vars: Variable[] = state.variablen as Variable[];

	return (
		<TargetContext.Provider value={targets}>
			{confirmDialog}
			<PageHeader
				crumbs={[...crumbs, { label: state.mail.herkunft.label, onClick: () => go({ section: "mails", gruppe: state.mail.herkunft.key }) }, { label: state.mail.titel }]}
				title={state.mail.titel}
				status={<StatusChips state={state} />}
				dirty={dirty}
				actions={
					<>
						<button type="button" className="eda-btn" disabled={busy !== null || Boolean(previewNote) || !dash.setup.ready} onClick={test} title={dash.setup.ready ? "Schickt den aktuellen Stand an deine eigene Adresse" : "Erst den Versand einrichten"}>
							<Icon name="send" size={16} />
							{busy === "test" ? "Sendet …" : "Testmail"}
						</button>
						<button type="button" className="eda-btn" disabled={!dirty || busy !== null} onClick={() => (setDraft(state.content), setNotice(null))}>
							Verwerfen
						</button>
						<button type="button" className="eda-btn eda-btn--primary" disabled={!dirty || busy !== null} onClick={save}>
							{busy === "save" ? "Speichert …" : "Speichern"}
						</button>
						<MenuButton label="Weitere Aktionen" items={menu} />
					</>
				}
			/>

			<div className="sm-editor-top">
				<p className="sm-sub" style={{ margin: 0 }}>
					<span className="sm-art" title={art.label}>
						<Icon name={art.icon} size={16} />
						<span className="eda-sr">{art.label}:</span>
					</span>
					{state.mail.beschreibung} · {EMPF_LABEL[state.mail.empfaenger] ?? state.mail.empfaenger}
					{state.mail.anhaenge.length > 0 && <> · Anhang: {state.mail.anhaenge.join(", ")}</>}
				</p>
				{state.mail.formen.length > 1 && (
					<div className="sm-anrede">
						<Segmented<Anrede>
							label="Fassung bearbeiten"
							value={anrede}
							options={(state.mail.formen as Anrede[]).map((a) => ({ value: a, label: ANREDE_LABEL[a], badge: a !== anrede && state.otherCustom ? "angepasst" : undefined }))}
							onChange={(a) => a !== anrede && guard(() => go({ section: "mails", mail: { id, anrede: a } }))}
						/>
						<span className="sm-sub">
							Verschickt wird: {ANREDE_LABEL[dash.settings.anrede]}
							{isAdmin ? " · in den Einstellungen änderbar" : ""}
						</span>
					</div>
				)}
			</div>
			{notice && (
				<p className={`sm-notice sm-notice--${notice.tone}`} role="status">
					{notice.text}
				</p>
			)}
			{state.status.problem && <p className="sm-notice sm-notice--error">Diese Fassung passt nicht mehr zur Vorlage, deshalb geht der Standardtext raus: {state.status.problem}</p>}
			{state.otherCustom && <p className="sm-sub">Die {anrede === "du" ? "Sie" : "Du"}-Fassung dieser Mail ist ebenfalls angepasst. Änderungen hier gelten nur für die {ANREDE_LABEL[anrede]}-Fassung.</p>}

			<div className="sm-editor">
				<div className="sm-stack sm-editor-main">
					<div className="sm-card">
						<label className="sm-field">
							<span className="sm-field-label">Betreff</span>
							<PlainField value={draft.betreff} invalid={at("betreff").length > 0} onChange={(betreff) => setDraft({ ...draft, betreff })} />
							{at("betreff").map((i, n) => (
								<small key={n} className="sm-err">
									{i.message}
								</small>
							))}
						</label>
						<label className="sm-field">
							<span className="sm-field-label">Vorschautext (erscheint im Postfach neben dem Betreff)</span>
							<PlainField value={draft.vorschau ?? ""} invalid={at("vorschau").length > 0} onChange={(vorschau) => setDraft({ ...draft, vorschau })} />
							{at("vorschau").map((i, n) => (
								<small key={n} className="sm-err">
									{i.message}
								</small>
							))}
						</label>
					</div>

					{topIssues.filter((i) => i.at !== "betreff" && i.at !== "vorschau").length > 0 && (
						<div className="sm-notice sm-notice--error">
							{topIssues
								.filter((i) => i.at !== "betreff" && i.at !== "vorschau")
								.map((i, n) => (
									<span key={n}>{i.message}</span>
								))}
						</div>
					)}

					<BlockList blocks={draft.bloecke} onChange={(bloecke: Block[]) => setDraft({ ...draft, bloecke })} issues={issues} vars={vars} required={state.bausteine} types={state.editorTypes as never} />

					{!same(draft, state.standard) && !state.custom && <p className="sm-sub">Beim Speichern entsteht eine eigene Fassung. Der Standardtext bleibt erhalten und lässt sich jederzeit zurückholen.</p>}

					<div ref={versionsRef} style={{ scrollMarginTop: 120 }}>
						<Versions state={state} busy={busy !== null} onLoad={loadVersion} onRestore={restore} />
					</div>
				</div>

				<div className="sm-stack sm-editor-side">
					<div className="sm-card sm-preview">
						<div className="sm-between">
							<Segmented<"html" | "text"> size="sm" label="Ansicht der Vorschau" value={tab} options={[{ value: "html", label: "Vorschau" }, { value: "text", label: "Textfassung" }]} onChange={setTab} />
							{tab === "html" && (
								<div className="sm-row">
									<Segmented<"desktop" | "mobile"> size="sm" label="Breite" value={width} options={[{ value: "desktop", label: "Desktop" }, { value: "mobile", label: "Handy" }]} onChange={setWidth} />
									<Segmented<"light" | "dark"> size="sm" label="Farbschema der Mailprogramme" value={scheme} options={[{ value: "light", label: "Hell" }, { value: "dark", label: "Dunkel" }]} onChange={setScheme} />
								</div>
							)}
						</div>
						{preview && (
							<div className="sm-inbox">
								<strong>{preview.subject}</strong>
								<span className="sm-sub">{preview.preheader}</span>
							</div>
						)}
						{previewNote && <p className="sm-notice sm-notice--warn">{previewNote}</p>}
						{preview && tab === "html" && <iframe title="Vorschau der Mail" sandbox="" srcDoc={preview.html} className="sm-frame" style={{ width: width === "mobile" ? 375 : "100%", colorScheme: scheme, background: scheme === "dark" ? "#111" : "#fff" }} />}
						{preview && tab === "text" && <pre className="sm-textver">{preview.text}</pre>}
						{preview && <p className="sm-sub">Mit Beispieldaten · {(preview.bytes / 1024).toFixed(1).replace(".", ",")} KB · Gmail kürzt Mails ab 102 KB</p>}
					</div>
					<Placeholders vars={vars} undt={state.undt} onInsert={(n) => target.current?.insert(n)} />
				</div>
			</div>
		</TargetContext.Provider>
	);
}

function StatusChips({ state }: { state: MailEditorState }) {
	const s = state.status;
	return (
		<>
			{state.custom ? (
				<span title={`Version ${state.custom.version} · ${dateTime(state.custom.updatedAt)}${state.custom.updatedBy ? ` · ${state.custom.updatedBy}` : ""}`}>
					<Chip tone="info">angepasst · Version {state.custom.version}</Chip>
				</span>
			) : (
				<Chip>Standardtext</Chip>
			)}
			{s.outdated && !s.problem && (
				<span title={`Die Vorlage wurde aktualisiert (jetzt ${state.mail.version}); deine Fassung passt weiter.`}>
					<Chip tone="warn">Vorlage neu</Chip>
				</span>
			)}
			{s.problem && (
				<span title={`Passt nicht mehr zur Vorlage, es geht der Standardtext raus: ${s.problem}`}>
					<Chip tone="error">Fehler</Chip>
				</span>
			)}
		</>
	);
}

function Placeholders({ vars, undt, onInsert }: { vars: Variable[]; undt: { name: string; beispiel: string }[]; onInsert: (name: string) => void }) {
	const [q, setQ] = React.useState("");
	return (
		<div className="sm-card">
			<h3>Platzhalter</h3>
			<p className="sm-sub">In ein Feld klicken, dann hier einen Platzhalter wählen, oder ihn kopieren. Beim Versand steht dort der echte Wert.</p>
			<input className="sm-input" type="search" placeholder="Filtern" aria-label="Platzhalter filtern" value={q} onChange={(e) => setQ(e.target.value)} />
			<PlaceholderRows vars={vars} undt={undt} onInsert={onInsert} filter={q} />
		</div>
	);
}

function Versions({ state, busy, onLoad, onRestore }: { state: MailEditorState; busy: boolean; onLoad: (v: number) => void; onRestore: (v: number) => void }) {
	const current = state.custom?.version ?? null;
	return (
		<div className="sm-card">
			<h3>Versionen</h3>
			{state.versions.length === 0 ? (
				<p className="sm-sub">Noch keine Änderungen. Jede Speicherung legt eine Version an (die letzten 50 bleiben).</p>
			) : (
				<ul className="sm-log">
					{state.versions.map((v) => (
						<li key={v.version} className="sm-version">
							<span>
								<strong>Version {v.version}</strong>
								{v.version === current && <span className="sm-badge sm-badge--ok">aktiv</span>}
								<br />
								<span className="sm-sub">
									{dateTime(v.at)}
									{v.by ? ` · ${v.by}` : ""}
								</span>
							</span>
							<span>
								{v.changes.join(", ") || "ohne Änderung"}
								<span className="sm-row" style={{ marginTop: 6 }}>
									{!v.standard && (
										<button type="button" className="sm-btn sm-btn--sm" disabled={busy} onClick={() => onLoad(v.version)}>
											In Editor laden
										</button>
									)}
									{v.version !== current && (
										<button type="button" className="sm-btn sm-btn--sm" disabled={busy} onClick={() => onRestore(v.version)}>
											{!v.standard ? "Wiederherstellen" : "Standard wiederherstellen"}
										</button>
									)}
								</span>
							</span>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
