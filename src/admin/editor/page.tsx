/**
 * Seite „E-Mails“ (Redakteur:innen und Admins): registrierte Mails ansehen und anpassen.
 *
 * Liste → Editor mit Live-Vorschau, Platzhaltern, Testmail an die eigene Adresse, Versionen und „Auf Standard
 * zurücksetzen“. Der Server prüft alles selbst (Rolle, Pflichtbausteine, Platzhalter, Links).
 */
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import * as React from "react";
import type { MailEditorState, MailsList } from "../../mails";
import { PLUGIN_ID } from "../../meta";
import type { Anrede, Block, MailContent } from "../../templates/types";
import { ADMIN_CSS } from "../styles";
import { EDITOR_CSS } from "./styles";
import { BlockList, type BlockIssue, type Variable } from "./blocks";
import { PlainField, TargetContext, type InsertTarget } from "./richtext";

const API = `/_emdash/api/plugins/${PLUGIN_ID}`;

type Failure = { ok: false; error: string; message?: string; issues?: BlockIssue[]; kind?: string; detail?: string | null };

async function post<T>(route: string, body: unknown = {}): Promise<T | Failure> {
	const res = await apiFetch(`${API}/${route}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
	return parseApiResponse<T | Failure>(res, "Anfrage fehlgeschlagen");
}

async function get<T>(route: string): Promise<T | Failure> {
	const res = await apiFetch(`${API}/${route}`);
	return parseApiResponse<T | Failure>(res, "Anfrage fehlgeschlagen");
}

function errorText(e: unknown): string {
	return e instanceof Error ? e.message : String(e);
}

function dateTime(iso: string | null | undefined): string {
	if (!iso) return "";
	const d = new Date(iso);
	return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" });
}

const ANREDE_LABEL: Record<Anrede, string> = { du: "Du", sie: "Sie" };
const EMPF_LABEL = { kunde: "an Kund:innen", admin: "an das Team", nutzer: "an Nutzer:innen" } as Record<string, string>;

/** Mail-ID und Anrede in der Adresse halten, damit Neuladen im Editor bleibt */
function readHash(): { id: string; anrede: Anrede } | null {
	const m = /^#mail=([a-z0-9.-]+)(?:&anrede=(du|sie))?$/.exec(window.location.hash);
	return m ? { id: m[1]!, anrede: (m[2] as Anrede) ?? "du" } : null;
}

function writeHash(sel: { id: string; anrede: Anrede } | null) {
	const url = new URL(window.location.href);
	url.hash = sel ? `mail=${sel.id}&anrede=${sel.anrede}` : "";
	window.history.replaceState(null, "", url.href);
}

export function MailsPage() {
	const [sel, setSel] = React.useState<{ id: string; anrede: Anrede } | null>(() => (typeof window === "undefined" ? null : readHash()));
	const open = (next: { id: string; anrede: Anrede } | null) => {
		writeHash(next);
		setSel(next);
	};
	return (
		<div className="sm sm-wide">
			<style>{ADMIN_CSS + EDITOR_CSS}</style>
			{sel ? <Editor key={`${sel.id}:${sel.anrede}`} id={sel.id} anrede={sel.anrede} onOpen={open} /> : <MailList onOpen={open} />}
		</div>
	);
}

// ------------------------------------------------------------------ Liste

function MailList({ onOpen }: { onOpen: (s: { id: string; anrede: Anrede }) => void }) {
	const [data, setData] = React.useState<MailsList | null>(null);
	const [error, setError] = React.useState<string | null>(null);
	const [filter, setFilter] = React.useState("");

	React.useEffect(() => {
		get<MailsList>("mails/list")
			.then((r) => (r.ok ? setData(r) : setError(r.message ?? r.error)))
			.catch((e) => setError(errorText(e)));
	}, []);

	if (error) return <p className="sm-notice sm-notice--error">{error}</p>;
	if (!data) return <p className="sm-sub">Lade …</p>;

	const q = filter.trim().toLowerCase();
	const mails = data.mails.filter((m) => !q || `${m.titel} ${m.beschreibung} ${m.id}`.toLowerCase().includes(q));
	const groups = new Map<string, typeof mails>();
	for (const m of mails) groups.set(m.plugin, [...(groups.get(m.plugin) ?? []), m]);

	return (
		<>
			<div className="sm-head">
				<div>
					<h2>E-Mails</h2>
					<p className="sm-sub">Texte der Mails anpassen, die diese Website verschickt. Standard-Anrede: {ANREDE_LABEL[data.anrede]}. Layout und Farben stellt ein Admin auf der Seite „SMTP-Versand“ ein.</p>
				</div>
				<input className="sm-input" style={{ maxWidth: 260 }} type="search" placeholder="Mail suchen" aria-label="Mail suchen" value={filter} onChange={(e) => setFilter(e.target.value)} />
			</div>
			{data.rejected.length > 0 && (
				<div className="sm-notice sm-notice--warn">
					<strong>Nicht registrierte Vorlagen</strong>
					{data.rejected.map((r) => (
						<span key={r.id}>
							{r.id}: {r.issues[0]?.message}
						</span>
					))}
				</div>
			)}
			{data.mails.length === 0 && (
				<div className="sm-card">
					<p>Noch keine Mails registriert. Plugins wie Commerce melden ihre Mails beim Start an.</p>
				</div>
			)}
			{[...groups].map(([plugin, list]) => (
				<div key={plugin} className="sm-card">
					<h3>{plugin}</h3>
					<ul className="sm-mail-list">
						{list.map((m) => (
							<li key={m.id}>
								<div className="sm-mail-main">
									<strong>{m.titel}</strong>
									<span className="sm-sub">
										{m.beschreibung} · {EMPF_LABEL[m.empfaenger] ?? m.empfaenger}
									</span>
								</div>
								<div className="sm-row">
									{m.formen.map((a) => {
										const st = m.status[a];
										return (
											<button key={a} type="button" className="sm-btn sm-btn--sm" onClick={() => onOpen({ id: m.id, anrede: a })} title={st?.problem ?? undefined}>
												{ANREDE_LABEL[a]}
												{st?.problem ? <span className="sm-badge sm-badge--error">Fehler</span> : st?.outdated ? <span className="sm-badge sm-badge--warn">Vorlage neu</span> : st?.custom ? <span className="sm-badge sm-badge--ok">angepasst</span> : <span className="sm-badge">Standard</span>}
											</button>
										);
									})}
								</div>
							</li>
						))}
					</ul>
				</div>
			))}
		</>
	);
}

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

function Editor({ id, anrede, onOpen }: { id: string; anrede: Anrede; onOpen: (s: { id: string; anrede: Anrede } | null) => void }) {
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
	const targets = React.useMemo(() => ({ set: (t: InsertTarget | null) => (target.current = t), current: () => target.current }), []);

	const apply = (s: MailEditorState) => {
		setState(s);
		setDraft(s.content);
		setIssues([]);
	};

	React.useEffect(() => {
		post<MailEditorState>("mails/get", { id, anrede })
			.then((r) => (r.ok ? apply(r) : setError(r.message ?? r.error)))
			.catch((e) => setError(errorText(e)));
	}, [id, anrede]);

	const dirty = Boolean(state && draft && !same(draft, state.content));

	// Ungespeicherte Änderungen beim Verlassen der Seite schützen
	React.useEffect(() => {
		if (!dirty) return;
		const h = (e: BeforeUnloadEvent) => {
			e.preventDefault();
			e.returnValue = "";
		};
		window.addEventListener("beforeunload", h);
		return () => window.removeEventListener("beforeunload", h);
	}, [dirty]);

	// Vorschau mit kurzer Verzögerung nach jeder Änderung
	React.useEffect(() => {
		if (!draft) return;
		const t = setTimeout(() => {
			post<Preview & { ok: true }>("mails/preview", { id, anrede, content: draft })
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

	const leave = (next: { id: string; anrede: Anrede } | null) => {
		if (dirty && !window.confirm("Ungespeicherte Änderungen verwerfen?")) return;
		onOpen(next);
	};

	if (error)
		return (
			<>
				<button type="button" className="sm-btn sm-btn--sm" style={{ alignSelf: "flex-start" }} onClick={() => onOpen(null)}>
					← Alle E-Mails
				</button>
				<p className="sm-notice sm-notice--error">{error}</p>
			</>
		);
	if (!state || !draft) return <p className="sm-sub">Lade …</p>;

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
			result(await post<MailEditorState>("mails/save", { id, anrede, content: draft, revision: state.revision }), "Gespeichert. Ab jetzt verschickt die Website diese Fassung.");
		} catch (e) {
			setNotice({ tone: "error", text: errorText(e) });
		} finally {
			setBusy(null);
		}
	};

	const reset = async () => {
		if (!window.confirm("Eigene Fassung verwerfen und wieder den Standardtext verschicken? Die bisherigen Versionen bleiben in der Liste.")) return;
		setBusy("reset");
		setNotice(null);
		try {
			result(await post<MailEditorState>("mails/reset", { id, anrede, revision: state.revision }), "Zurückgesetzt. Die Website verschickt wieder den Standardtext.");
		} catch (e) {
			setNotice({ tone: "error", text: errorText(e) });
		} finally {
			setBusy(null);
		}
	};

	const restore = async (version: number) => {
		if (dirty && !window.confirm("Ungespeicherte Änderungen verwerfen und diese Version wiederherstellen?")) return;
		setBusy("restore");
		setNotice(null);
		try {
			result(await post<MailEditorState>("mails/restore", { id, anrede, version, revision: state.revision }), `Version ${version} wiederhergestellt.`);
		} catch (e) {
			setNotice({ tone: "error", text: errorText(e) });
		} finally {
			setBusy(null);
		}
	};

	const loadVersion = async (version: number) => {
		if (dirty && !window.confirm("Ungespeicherte Änderungen durch diese Version ersetzen?")) return;
		const r = await post<{ ok: true; content: MailContent }>("mails/version", { id, anrede, version });
		if (r.ok) {
			setDraft(r.content);
			setNotice({ tone: "warn", text: `Version ${version} im Editor geladen. Erst „Speichern“ macht sie aktiv.` });
		} else setNotice({ tone: "error", text: r.message ?? r.error });
	};

	const test = async () => {
		setBusy("test");
		setNotice(null);
		try {
			const r = await post<{ ok: true; totalMs: number; to: string }>("mails/test", { id, anrede, content: draft });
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

	const topIssues = issues.filter((i) => !i.at.startsWith("bloecke["));
	const at = (f: string) => issues.filter((i) => i.at === f);
	const vars: Variable[] = state.variablen as Variable[];

	return (
		<TargetContext.Provider value={targets}>
			<div className="sm-head">
				<div className="sm-stack" style={{ gap: 4 }}>
					<button type="button" className="sm-link-btn" onClick={() => leave(null)}>
						← Alle E-Mails
					</button>
					<h2>{state.mail.titel}</h2>
					<p className="sm-sub">
						{state.mail.beschreibung} · {EMPF_LABEL[state.mail.empfaenger] ?? state.mail.empfaenger}
						{state.mail.anhaenge.length > 0 && <> · Anhang: {state.mail.anhaenge.join(", ")}</>}
					</p>
				</div>
				{state.mail.formen.length > 1 && (
					<div className="sm-row" role="group" aria-label="Anrede">
						{(state.mail.formen as Anrede[]).map((a) => (
							<button key={a} type="button" className="sm-btn sm-btn--chip" aria-pressed={a === anrede} onClick={() => a !== anrede && leave({ id, anrede: a })}>
								{ANREDE_LABEL[a]}-Form
							</button>
						))}
					</div>
				)}
			</div>

			<StatusLine state={state} dirty={dirty} />
			{state.otherCustom && <p className="sm-sub">Hinweis: Die {anrede === "du" ? "Sie" : "Du"}-Form dieser Mail ist ebenfalls angepasst. Änderungen hier gelten nur für die {ANREDE_LABEL[anrede]}-Form.</p>}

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

					<div className="sm-card sm-actions">
						{notice && <p className={`sm-notice sm-notice--${notice.tone}`}>{notice.text}</p>}
						<div className="sm-row">
							<button type="button" className="sm-btn sm-btn--primary" disabled={!dirty || busy !== null} onClick={save}>
								{busy === "save" ? "Speichere …" : "Speichern"}
							</button>
							<button type="button" className="sm-btn" disabled={!dirty || busy !== null} onClick={() => setDraft(state.content)}>
								Änderungen verwerfen
							</button>
							<button type="button" className="sm-btn" disabled={busy !== null || Boolean(previewNote)} onClick={test} title="Schickt den aktuellen Stand an deine eigene Adresse">
								{busy === "test" ? "Sende …" : "Testmail an mich"}
							</button>
							<span style={{ flex: 1 }} />
							{state.custom && (
								<button type="button" className="sm-btn sm-btn--danger" disabled={busy !== null} onClick={reset}>
									Auf Standard zurücksetzen
								</button>
							)}
						</div>
						{!same(draft, state.standard) && !state.custom && <p className="sm-sub">Beim Speichern entsteht eine eigene Fassung. Der Standardtext bleibt erhalten und lässt sich jederzeit zurückholen.</p>}
					</div>

					<Versions state={state} busy={busy !== null} onLoad={loadVersion} onRestore={restore} />
				</div>

				<div className="sm-stack sm-editor-side">
					<div className="sm-card sm-preview">
						<div className="sm-between">
							<div className="sm-row" role="tablist" aria-label="Vorschau">
								<button type="button" role="tab" className="sm-btn sm-btn--chip" aria-pressed={tab === "html"} aria-selected={tab === "html"} onClick={() => setTab("html")}>
									Vorschau
								</button>
								<button type="button" role="tab" className="sm-btn sm-btn--chip" aria-pressed={tab === "text"} aria-selected={tab === "text"} onClick={() => setTab("text")}>
									Textfassung
								</button>
							</div>
							{tab === "html" && (
								<div className="sm-row">
									<button type="button" className="sm-btn sm-btn--chip" aria-pressed={width === "desktop"} onClick={() => setWidth("desktop")}>
										Desktop
									</button>
									<button type="button" className="sm-btn sm-btn--chip" aria-pressed={width === "mobile"} onClick={() => setWidth("mobile")}>
										Handy
									</button>
									<button type="button" className="sm-btn sm-btn--chip" aria-pressed={scheme === "dark"} onClick={() => setScheme(scheme === "dark" ? "light" : "dark")} title="Dunkelmodus der Mailprogramme">
										Dunkel
									</button>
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

function StatusLine({ state, dirty }: { state: MailEditorState; dirty: boolean }) {
	const s = state.status;
	return (
		<div className="sm-row">
			{state.custom ? (
				<span className="sm-badge sm-badge--ok">
					Eigene Fassung, Version {state.custom.version} · {dateTime(state.custom.updatedAt)}
					{state.custom.updatedBy ? ` · ${state.custom.updatedBy}` : ""}
				</span>
			) : (
				<span className="sm-badge">Standardtext</span>
			)}
			{s.outdated && !s.problem && <span className="sm-badge sm-badge--warn">Die Vorlage wurde aktualisiert (jetzt {state.mail.version}); deine Fassung passt weiter.</span>}
			{s.problem && <span className="sm-badge sm-badge--error">Passt nicht mehr zur Vorlage, es geht der Standardtext raus: {s.problem}</span>}
			{dirty && <span className="sm-badge sm-badge--warn">Ungespeicherte Änderungen</span>}
		</div>
	);
}

function Placeholders({ vars, undt, onInsert }: { vars: Variable[]; undt: { name: string; beispiel: string }[]; onInsert: (name: string) => void }) {
	const [q, setQ] = React.useState("");
	const match = (s: string) => !q || s.toLowerCase().includes(q.toLowerCase());
	const insertable = vars.filter((v) => v.kind !== "items" && v.kind !== "textlist");
	return (
		<div className="sm-card">
			<h3>Platzhalter</h3>
			<p className="sm-sub">In ein Feld klicken, dann hier einen Platzhalter wählen. Beim Versand steht dort der echte Wert.</p>
			<input className="sm-input" type="search" placeholder="Filtern" aria-label="Platzhalter filtern" value={q} onChange={(e) => setQ(e.target.value)} />
			<div className="sm-ph-list">
				{insertable
					.filter((v) => match(`${v.name} ${v.beschreibung}`))
					.map((v) => (
						<button key={v.name} type="button" className="sm-ph-item" onMouseDown={(e) => e.preventDefault()} onClick={() => onInsert(v.name)} title={`Beispiel: ${String(v.beispiel ?? "")}`}>
							<span className="sm-ph">{v.name}</span>
							<span className="sm-sub">
								{v.beschreibung}
								{v.optional ? " (kann fehlen)" : ""}
							</span>
						</button>
					))}
				{undt.filter((u) => match(u.name)).length > 0 && <p className="sm-sub" style={{ marginTop: 8 }}>Firmendaten</p>}
				{undt
					.filter((u) => match(u.name))
					.map((u) => (
						<button key={u.name} type="button" className="sm-ph-item" onMouseDown={(e) => e.preventDefault()} onClick={() => onInsert(u.name)}>
							<span className="sm-ph">{u.name}</span>
							<span className="sm-sub">{u.beispiel}</span>
						</button>
					))}
			</div>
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
