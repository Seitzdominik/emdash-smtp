/**
 * Mail-Editor im Bereich „Vorlagen“ (Redakteur:innen und Admins): Live-Vorschau, Platzhalter, Testmail an die eigene
 * Adresse, Versionen und „Auf Standard zurücksetzen“. Der Server prüft alles selbst (Rolle, Pflichtbausteine,
 * Platzhalter, Links). Speichern, Verwerfen und Testmail stehen in der Kopfzeile.
 */
import * as React from "react";
import type { MailEditorState } from "../../mails";
import { recipientLabel, type Anrede, type Block, type MailContent } from "../../templates/types";
import { gleich } from "../../templates/gleich";
import { Address } from "../address";
import { dateTime, errorText, post, seconds, type Failure as ApiFailure } from "../api";
import { artIcon } from "../sections/mails";
import { rootCrumb, type SectionProps } from "../sections/types";
import { Button, Card, Chip, Icon, MainAside, PageHeader, Segmented, useConfirm, useGuard, type MenuItem } from "../ui";
import { BlockList, type BlockIssue, type Variable } from "./blocks";
import { PlaceholderRows } from "./placeholders";
import { ProposalCard, type ProposalPreviewData } from "./proposal";
import { PlainField, TargetContext, type InsertTarget } from "./richtext";

type Failure = Omit<ApiFailure, "issues"> & { issues?: BlockIssue[] };
/** Routen des Editors melden Bausteinfehler */
const call = post as unknown as <T>(route: string, body?: unknown) => Promise<T | Failure>;

const ANREDE_LABEL: Record<Anrede, string> = { du: "Du", sie: "Sie" };

// ------------------------------------------------------------------ Editor

interface Preview {
	subject: string;
	preheader: string;
	html: string;
	text: string;
	bytes: number;
}

export function Editor({ id, anrede, go, dash, reloadDash, isAdmin }: SectionProps & { id: string; anrede: Anrede }) {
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
	const [busy, setBusy] = React.useState<null | "save" | "test" | "reset" | "restore" | "accept" | "discard">(null);
	const [notice, setNotice] = React.useState<{ tone: "ok" | "error" | "warn"; text: string } | null>(null);
	// Mit der Karte verschwindet der gedrückte Button. Der Fokus geht dann auf die Meldung, außer er steht schon woanders.
	const noticeRef = React.useRef<HTMLParagraphElement>(null);
	const focusNotice = React.useRef(false);
	React.useEffect(() => {
		if (!focusNotice.current || busy !== null || !notice) return;
		focusNotice.current = false;
		const active = document.activeElement;
		if (!active || active === document.body || active.matches(":disabled")) noticeRef.current?.focus();
	}, [busy, notice]);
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

	const dirty = Boolean(state && draft && !gleich(draft, state.content));

	// Nach Übernehmen, Verwerfen oder einem neuen Vorschlag stimmt die Zahl in der Navigation nicht mehr
	const waiting = state?.canEdit ? Boolean(state.vorschlag) : null;
	React.useEffect(() => {
		if (waiting !== null && waiting !== dash.vorschlaege.some((v) => v.id === id && v.anrede === anrede)) void reloadDash({ quiet: true });
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [waiting, id, anrede, reloadDash]);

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

	// Pfad: E-Mails › Vorlagen › Shop › Bestellbestätigung. „E-Mails“ führt wie überall zum Dashboard, „Vorlagen“
	// zur Liste, „Shop“ zur Gruppe darin.
	const crumbs = [rootCrumb(go), { label: "Vorlagen", onClick: () => go({ section: "mails" }) }];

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

	// Vorschlag der KI: immer mit der angezeigten Kennung und dem angezeigten Stand der Mail
	const proposal = state.vorschlag;
	const decide = async (was: "accept" | "discard") => {
		if (!proposal) return;
		if (was === "accept" && dirty && !(await ask({ title: "Ungespeicherte Änderungen verwerfen?", text: "Danach gilt der Vorschlag der KI.", confirmLabel: "Verwerfen und übernehmen", tone: "danger" }))) return;
		setBusy(was);
		setNotice(null);
		focusNotice.current = true;
		try {
			const r = await call<MailEditorState>(`mails/proposal-${was}`, { id, anrede, kennung: proposal.kennung, revision: state.revision });
			const stand = r.ok ? r : r.error === "CONFLICT" ? await call<MailEditorState>("mails/get", { id, anrede }) : null;
			// Ein eigener Entwurf bleibt beim Verwerfen stehen, mit seinem alten Stand der Mail
			if (stand?.ok) was === "discard" && dirty ? setState({ ...state, vorschlag: stand.vorschlag }) : apply(stand);
			if (r.ok) setNotice({ tone: "ok", text: was === "accept" ? "Übernommen. Ab jetzt verschickt die Website diese Fassung." : "Vorschlag verworfen. Die Mail bleibt, wie sie ist." });
			else setNotice({ tone: r.error === "CONFLICT" ? "warn" : "error", text: r.message ?? r.error });
		} catch (e) {
			setNotice({ tone: "error", text: errorText(e) });
		} finally {
			setBusy(null);
		}
	};
	const previewProposal = async (): Promise<ProposalPreviewData | string | null> => {
		setNotice(null);
		try {
			const r = await call<ProposalPreviewData & { ok: true }>("mails/proposal-preview", { id, anrede, kennung: proposal?.kennung });
			if (r.ok) return r;
			const stand = r.error === "CONFLICT" ? await call<MailEditorState>("mails/get", { id, anrede }) : null;
			if (!stand?.ok) return r.message ?? r.error;
			// Nur die Karte erneuern, der eigene Entwurf bleibt stehen
			setState((s) => s && { ...s, vorschlag: stand.vorschlag });
			focusNotice.current = !stand.vorschlag;
			setNotice({ tone: "warn", text: r.message ?? r.error });
			return null;
		} catch (e) {
			return errorText(e);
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
		{ label: "Auf Standard zurücksetzen", icon: "refresh", danger: true, disabled: !state.canEdit || !state.custom || busy !== null, onSelect: () => void reset() },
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
				primary={{ label: "Speichern", onClick: save, disabled: !state.canEdit || !dirty || (busy !== null && busy !== "save"), busy: busy === "save", busyText: "Speichert …" }}
				secondary={[
					{ label: "Verwerfen", onClick: () => (setDraft(state.content), setNotice(null)), disabled: !dirty || busy !== null },
					{ label: busy === "test" ? "Sendet …" : "Testmail", icon: "send", onClick: test, disabled: busy !== null || Boolean(previewNote) || !dash.setup.ready, title: dash.setup.ready ? "Schickt den aktuellen Stand an deine eigene Adresse" : "Erst den Versand einrichten" },
				]}
				menu={menu}
			/>

			<div className="sm-editor-top">
				<p className="sm-sub" style={{ margin: 0 }}>
					<span className="sm-art" title={art.label}>
						<Icon name={art.icon} size={16} />
						<span className="eda-sr">{art.label}:</span>
					</span>
					{[state.mail.beschreibung, recipientLabel(state.mail.empfaenger)].filter(Boolean).join(" · ")}
					{state.mail.anhaenge.length > 0 && <> · Anhang: {state.mail.anhaenge.join(", ")}</>}
				</p>
				{state.mail.formen.length > 1 && (
					<div className="sm-anrede">
						<Segmented<Anrede>
							label="Fassung bearbeiten"
							value={anrede}
							options={(state.mail.formen as Anrede[]).map((a) => ({ value: a, label: ANREDE_LABEL[a], badge: a === anrede ? undefined : state.otherVorschlag ? "KI-Vorschlag" : state.otherCustom ? "angepasst" : undefined }))}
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
				<p ref={noticeRef} tabIndex={-1} className={`sm-notice sm-notice--${notice.tone}`} role="status">
					{notice.text}
				</p>
			)}
			{proposal && <ProposalCard proposal={proposal} canEdit={state.canEdit} busy={busy === null || busy === "accept" || busy === "discard" ? busy : "other"} onAccept={() => void decide("accept")} onDiscard={() => void decide("discard")} onPreview={previewProposal} />}
			{!state.canEdit && <p className="sm-notice sm-notice--warn">Diese Mail enthält einen Einmal-Link von EmDash. Anpassen darf sie nur ein Admin; du kannst sie ansehen und als Testmail schicken.</p>}
			{state.status.problem && <p className="sm-notice sm-notice--error">Diese Fassung passt nicht mehr zur Vorlage, deshalb geht der Standardtext raus: {state.status.problem}</p>}
			{state.otherCustom && <p className="sm-sub">Die {anrede === "du" ? "Sie" : "Du"}-Fassung dieser Mail ist ebenfalls angepasst. Änderungen hier gelten nur für die {ANREDE_LABEL[anrede]}-Fassung.</p>}

			<MainAside
				asideLabel="Vorschau und Platzhalter"
				asideWidth="minmax(340px,480px)"
				scroll
				aside={
					<>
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
					</>
				}
			>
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

				{!gleich(draft, state.standard) && !state.custom && <p className="sm-sub">Beim Speichern entsteht eine eigene Fassung. Der Standardtext bleibt erhalten und lässt sich jederzeit zurückholen.</p>}

				<div ref={versionsRef} style={{ scrollMarginTop: 120 }}>
					<Versions state={state} busy={busy !== null} onLoad={loadVersion} onRestore={restore} />
				</div>
			</MainAside>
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
			{state.custom?.ki && (
				<span title={`Diese Fassung hat eine KI geschrieben${state.custom.uebernommenVon ? `, übernommen von ${state.custom.uebernommenVon}` : ""}.`}>
					<Chip tone="info">von KI</Chip>
				</span>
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
		<Card title="Platzhalter" info={<p>In ein Feld klicken, dann hier einen Platzhalter wählen, oder ihn kopieren. Beim Versand steht dort der echte Wert.</p>} infoLabel="Mehr zu den Platzhaltern">
			<input className="sm-input" type="search" placeholder="Filtern" aria-label="Platzhalter filtern" value={q} onChange={(e) => setQ(e.target.value)} />
			<PlaceholderRows vars={vars} undt={undt} onInsert={onInsert} filter={q} />
		</Card>
	);
}

function Versions({ state, busy, onLoad, onRestore }: { state: MailEditorState; busy: boolean; onLoad: (v: number) => void; onRestore: (v: number) => void }) {
	const current = state.custom?.version ?? null;
	return (
		<Card title="Versionen" intro={state.versions.length ? "Jede Speicherung legt eine Version an; die letzten 50 bleiben." : undefined}>
			{state.versions.length === 0 ? (
				<p className="sm-sub">Noch keine Änderungen. Jede Speicherung legt eine Version an (die letzten 50 bleiben).</p>
			) : (
				<ul className="sm-log sm-versions">
					{state.versions.map((v) => (
						<li key={v.version} className="sm-version">
							<span>
								<strong>Version {v.version}</strong>
								{v.version === current && <span className="sm-badge sm-badge--ok">aktiv</span>}
								<br />
								<span className="sm-sub">
									{dateTime(v.at)}
									{v.by ? ` · ${v.ki ? "KI über das Konto " : ""}` : v.ki ? " · KI" : ""}
									{v.by && <Address to={v.by} />}
									{v.uebernommenVon && (
										<>
											{" · übernommen von "}
											<Address to={v.uebernommenVon} />
										</>
									)}
								</span>
							</span>
							<span>
								{v.changes.join(", ") || "ohne Änderung"}
								<span className="sm-row" style={{ marginTop: 6 }}>
									{!v.standard && (
										<Button size="sm" disabled={busy} onClick={() => onLoad(v.version)}>
											In Editor laden
										</Button>
									)}
									{v.version !== current && state.canEdit && (
										<Button size="sm" icon="refresh" disabled={busy} onClick={() => onRestore(v.version)}>
											{!v.standard ? "Wiederherstellen" : "Standard wiederherstellen"}
										</Button>
									)}
								</span>
							</span>
						</li>
					))}
				</ul>
			)}
		</Card>
	);
}
