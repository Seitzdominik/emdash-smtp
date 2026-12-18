/**
 * SMTP-Versand – Admin-Seite (nur Administrator:innen).
 *
 * Zugangsdaten eintragen (Vorlagen für verbreitete Anbieter), Testmail an eine frei wählbare Adresse, Quelle und
 * Protokoll anzeigen. Das Passwort ist nur schreibbar: Die Seite bekommt vom Server nie den Wert, nur den Zustand
 * „gesetzt / nicht gesetzt / nicht lesbar“. Der Server prüft Rolle und Eingaben selbst.
 */
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import * as React from "react";
import type { AuditEntry } from "../engine/audit";
import { FIELD_LABELS, normalizeInput, type FieldIssue, type FieldKey } from "../engine/config";
import { PORT_LABELS, PORTS, presetFor, type Preset } from "../engine/presets";
import type { AdminState } from "../plugin";
import { PLUGIN_ID } from "../meta";
import { ADMIN_CSS } from "./styles";
import { MailsCard } from "./mails";
import { MailsPage } from "./editor/page";
import { ProductEmailsField } from "./editor/product-field";
import { QueuePage } from "./queue";

const API = `/_emdash/api/plugins/${PLUGIN_ID}`;

type Failure = { ok: false; error: string; message?: string; issues?: FieldIssue[] };

async function post<T>(route: string, body: unknown = {}): Promise<T | Failure> {
	const res = await apiFetch(`${API}/${route}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
	return parseApiResponse<T | Failure>(res, "Anfrage fehlgeschlagen");
}

type TestResult =
	| { ok: true; source: "admin" | "secrets"; host: string; port: number; connectMs: number; sendMs: number; totalMs: number }
	| { ok: false; error: string; kind?: string; message: string; detail?: string | null; totalMs?: number };

const SOURCE_LABEL = { admin: "Eingabe im Admin", secrets: "Secrets (SMTP_*)" } as const;

const KIND_TITLE: Record<string, string> = {
	auth: "Anmeldung fehlgeschlagen",
	connection: "Keine Verbindung",
	sender: "Absender nicht erlaubt",
	recipient: "Empfänger abgelehnt",
	message: "Mail abgelehnt",
	config: "Nicht eingerichtet",
	template: "Vorlage passt nicht",
	unknown: "Versand fehlgeschlagen",
};

function seconds(ms: number): string {
	return `${(ms / 1000).toFixed(1).replace(".", ",")} s`;
}

function dateTime(iso: string): string {
	const d = new Date(iso);
	return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" });
}

function errorText(e: unknown): string {
	return e instanceof Error ? e.message : String(e);
}

interface Form {
	host: string;
	port: number;
	user: string;
	password: string;
	from: string;
	fromName: string;
	replyTo: string;
}

function formFrom(state: AdminState): Form {
	const a = state.admin;
	return {
		host: a?.host ?? "",
		port: a?.port ?? 465,
		user: a?.user ?? "",
		password: "",
		from: a?.from ?? "",
		fromName: a?.fromName ?? "",
		replyTo: a?.replyTo ?? "",
	};
}

function SmtpPage() {
	const [state, setState] = React.useState<AdminState | null>(null);
	const [loadError, setLoadError] = React.useState<string | null>(null);
	const [provider, setProvider] = React.useState<string | null | undefined>(undefined);

	const load = React.useCallback(async () => {
		try {
			const res = await post<AdminState>("admin/state");
			if (!res.ok) setLoadError(res.message ?? "Kein Zugriff");
			else setState(res);
		} catch (e) {
			setLoadError(errorText(e));
		}
	}, []);

	React.useEffect(() => {
		void load();
		// Welcher Anbieter ist unter Einstellungen → E-Mail gewählt? (EmDash-API, nur lesen)
		void (async () => {
			try {
				const res = await apiFetch("/_emdash/api/settings/email");
				const data = await parseApiResponse<{ selectedProviderId: string | null }>(res, "");
				setProvider(data.selectedProviderId);
			} catch {
				setProvider(undefined);
			}
		})();
	}, [load]);

	if (loadError) {
		return (
			<div className="sm">
				<style>{ADMIN_CSS}</style>
				<div className="sm-notice sm-notice--error">SMTP-Versand: {loadError}</div>
			</div>
		);
	}
	if (!state) return null;

	return (
		<div className="sm">
			<style>{ADMIN_CSS}</style>
			<Header state={state} />
			<ProviderNotice provider={provider} />
			<Problems state={state} />
			<CredentialsCard state={state} onSaved={setState} />
			<TestCard state={state} onDone={load} />
			<MailsCard ready={state.active.ready} testLimit={state.testLimitPerHour} onLog={load} />
			<LogCard log={state.log} />
		</div>
	);
}

function Header({ state }: { state: AdminState }) {
	const { active } = state;
	const badge = active.ready
		? { cls: "sm-badge--ok", text: `Aktiv: ${SOURCE_LABEL[active.source!]}` }
		: active.problem
			? { cls: "sm-badge--error", text: "Passwort nicht lesbar" }
			: { cls: "sm-badge--warn", text: "Nicht eingerichtet" };
	return (
		<div className="sm-head">
			<div>
				<h2>SMTP-Versand</h2>
				<p className="sm-sub">Alle Mails der Website (Formulare, Anmeldelinks, Shop) gehen über diesen Server.</p>
			</div>
			<span className={`sm-badge ${badge.cls}`}>{badge.text}</span>
		</div>
	);
}

function ProviderNotice({ provider }: { provider: string | null | undefined }) {
	if (provider === undefined || provider === PLUGIN_ID) return null;
	return (
		<div className="sm-notice sm-notice--warn">
			<strong>Dieser Versand ist noch nicht ausgewählt.</strong>
			<span>
				Unter <a href="/_emdash/admin/settings/email">Einstellungen › E-Mail</a> ist {provider ? <code>{provider}</code> : "kein Anbieter"} gewählt.
				Bitte dort „{PLUGIN_ID}“ wählen, sonst gehen Mails von EmDash nicht über diese Zugangsdaten. Den eingebauten Eintrag „SMTP“ dort nicht einrichten.
			</span>
		</div>
	);
}

function Problems({ state }: { state: AdminState }) {
	const out: React.ReactNode[] = [];
	if (state.active.problem === "no_encryption_key") {
		out.push(<span key="key">EMDASH_ENCRYPTION_KEY fehlt. Das Passwort im Admin lässt sich ohne ihn nicht lesen, es geht gerade keine Mail raus. Secret wieder setzen (siehe EINBAU.md).</span>);
	} else if (state.active.problem === "password_unreadable") {
		out.push(<span key="pw">Das gespeicherte Passwort lässt sich nicht mehr lesen (EMDASH_ENCRYPTION_KEY wurde gewechselt). Es geht gerade keine Mail raus. Bitte das Passwort neu eintragen.</span>);
	}
	if (state.werbung?.ohneUrl) {
		out.push(
			<span key="werbung">
				{state.werbung.freigegeben === 1 ? "Eine Produktmail ist" : `${state.werbung.freigegeben} Produktmails sind`} als Werbung freigegeben, aber die Website hat keine Adresse
				(EmDash › Einstellungen › Website-URL). Ohne sie gibt es keinen Abmeldelink, Werbe-Mails werden deshalb nicht verschickt.
			</span>,
		);
	}
	if (!out.length) return null;
	return <div className="sm-notice sm-notice--error">{out}</div>;
}

// ------------------------------------------------------------------ Zugangsdaten

function CredentialsCard({ state, onSaved }: { state: AdminState; onSaved: (s: AdminState) => void }) {
	const [form, setForm] = React.useState<Form>(() => formFrom(state));
	const [preset, setPreset] = React.useState<Preset | null>(() => (state.admin ? (presetFor(state.admin.host, state.admin.port) ?? null) : null));
	const [busy, setBusy] = React.useState(false);
	const [message, setMessage] = React.useState<{ ok: boolean; text: string } | null>(null);
	const [serverIssues, setServerIssues] = React.useState<FieldIssue[]>([]);
	const [touched, setTouched] = React.useState(false);

	React.useEffect(() => {
		setForm(formFrom(state));
	}, [state.revision]); // eslint-disable-line react-hooks/exhaustive-deps

	const admin = state.admin;
	const pwState = admin?.password ?? "unset";
	const canSave = state.encryptionReady;
	const local = normalizeInput(form).issues;
	const needsPassword = !form.password && pwState !== "set";
	const issues = touched ? [...local, ...(needsPassword ? [{ field: "password" as FieldKey, message: pwState === "unreadable" ? "Bitte das Passwort neu eintragen." : "Bitte das Passwort eintragen." }] : [])] : serverIssues;
	const issueOf = (f: FieldKey) => issues.find((i) => i.field === f)?.message;
	const set = (patch: Partial<Form>) => {
		setForm((f) => ({ ...f, ...patch }));
		setMessage(null);
	};
	const dirty = JSON.stringify({ ...form, password: "" }) !== JSON.stringify(formFrom(state)) || form.password !== "";

	const choose = (p: Preset) => {
		setPreset(p);
		set({ host: p.host, port: p.port });
	};

	const save = async (e: React.FormEvent) => {
		e.preventDefault();
		setTouched(true);
		if (local.length || needsPassword) return;
		setBusy(true);
		setMessage(null);
		try {
			const res = await post<AdminState>("admin/save", { config: { ...form, password: form.password || undefined }, revision: state.revision });
			if (res.ok) {
				setTouched(false);
				setServerIssues([]);
				onSaved(res);
				setMessage({ ok: true, text: "Gespeichert. Jetzt am besten eine Testmail senden." });
			} else {
				setServerIssues(res.issues ?? []);
				setTouched(false);
				setMessage({ ok: false, text: res.message ?? (res.issues?.length ? "Bitte die markierten Felder prüfen." : "Speichern fehlgeschlagen.") });
			}
		} catch (err) {
			setMessage({ ok: false, text: errorText(err) });
		} finally {
			setBusy(false);
		}
	};

	const remove = async () => {
		if (!window.confirm("Zugangsdaten im Admin wirklich entfernen? Danach gelten die Secrets SMTP_*, falls gesetzt.")) return;
		setBusy(true);
		setMessage(null);
		try {
			const res = await post<AdminState>("admin/remove");
			if (res.ok) {
				onSaved(res);
				setPreset(null);
				setMessage({ ok: true, text: res.secrets.complete ? "Entfernt. Jetzt gelten die Secrets." : "Entfernt. Es ist kein SMTP mehr eingerichtet." });
			} else setMessage({ ok: false, text: res.message ?? "Entfernen fehlgeschlagen." });
		} catch (err) {
			setMessage({ ok: false, text: errorText(err) });
		} finally {
			setBusy(false);
		}
	};

	const pwHint =
		pwState === "set"
			? `Gespeichert${admin?.passwordSetAt ? ` am ${dateTime(admin.passwordSetAt)}` : ""}. Leer lassen, um es zu behalten.`
			: pwState === "unreadable"
				? "Nicht lesbar, bitte neu eintragen."
				: "Wird verschlüsselt gespeichert und nie wieder angezeigt.";

	return (
		<form className="sm-card" onSubmit={save} noValidate>
			<div className="sm-between">
				<h3>Zugangsdaten</h3>
				{admin && <span className="sm-sub">Zuletzt geändert {dateTime(admin.updatedAt)}{admin.updatedBy ? ` von ${admin.updatedBy}` : ""}</span>}
			</div>

			<SourceInfo state={state} />

			{!canSave && (
				<div className="sm-notice sm-notice--warn">
					EMDASH_ENCRYPTION_KEY fehlt. Ohne ihn lässt sich hier kein Passwort speichern. Secret setzen (siehe EINBAU.md) oder die SMTP_*-Secrets nutzen.
				</div>
			)}

			<div className="sm-field">
				<label>Vorlage</label>
				<div className="sm-row">
					{state.presets.map((p) => (
						<button key={p.id} type="button" className="sm-btn sm-btn--chip" aria-pressed={preset?.id === p.id} disabled={!canSave} onClick={() => choose(p)}>
							{p.label}
						</button>
					))}
				</div>
				{preset && <div className="sm-notice">{preset.hint}</div>}
				<small>{state.microsoftNote}</small>
			</div>

			<div className="sm-grid">
				<Field label={FIELD_LABELS.host} error={issueOf("host")} hint="z. B. smtp.ionos.de">
					<input className="sm-input sm-mono" value={form.host} disabled={!canSave} autoComplete="off" spellCheck={false} onChange={(e) => (setPreset(null), set({ host: e.target.value }))} aria-invalid={Boolean(issueOf("host"))} />
				</Field>
				<Field label={FIELD_LABELS.port} error={issueOf("port")}>
					<select className="sm-input" value={form.port} disabled={!canSave} onChange={(e) => (setPreset(null), set({ port: Number(e.target.value) }))}>
						{PORTS.map((p) => (
							<option key={p} value={p}>
								{PORT_LABELS[p]}
							</option>
						))}
					</select>
				</Field>
				<Field label={FIELD_LABELS.user} error={issueOf("user")} hint="Meist die vollständige E-Mail-Adresse">
					<input className="sm-input" value={form.user} disabled={!canSave} autoComplete="off" spellCheck={false} onChange={(e) => set({ user: e.target.value })} aria-invalid={Boolean(issueOf("user"))} />
				</Field>
				<Field label={FIELD_LABELS.password} error={issueOf("password")} hint={pwHint}>
					<input
						className="sm-input"
						type="password"
						value={form.password}
						disabled={!canSave}
						autoComplete="new-password"
						placeholder={pwState === "set" ? "••••••••  (gespeichert)" : ""}
						onChange={(e) => set({ password: e.target.value })}
						aria-invalid={Boolean(issueOf("password"))}
					/>
				</Field>
				<Field label={FIELD_LABELS.from} error={issueOf("from")} hint="Leer = Benutzer. Muss zum Postfach gehören.">
					<input className="sm-input" type="email" value={form.from} disabled={!canSave} onChange={(e) => set({ from: e.target.value })} aria-invalid={Boolean(issueOf("from"))} />
				</Field>
				<Field label={FIELD_LABELS.fromName} error={issueOf("fromName")} hint="z. B. Name der Firma">
					<input className="sm-input" value={form.fromName} disabled={!canSave} onChange={(e) => set({ fromName: e.target.value })} aria-invalid={Boolean(issueOf("fromName"))} />
				</Field>
				<Field label={FIELD_LABELS.replyTo} error={issueOf("replyTo")} hint="Optional. Wohin Antworten gehen, wenn nicht an den Absender.">
					<input className="sm-input" type="email" value={form.replyTo} disabled={!canSave} onChange={(e) => set({ replyTo: e.target.value })} aria-invalid={Boolean(issueOf("replyTo"))} />
				</Field>
			</div>

			{message && <div className={`sm-notice ${message.ok ? "sm-notice--ok" : "sm-notice--error"}`}>{message.text}</div>}

			<div className="sm-row">
				<button className="sm-btn sm-btn--primary" type="submit" disabled={busy || !canSave || !dirty}>
					{busy ? "Speichert …" : "Speichern"}
				</button>
				{admin && (
					<button className="sm-btn sm-btn--danger" type="button" disabled={busy} onClick={() => void remove()}>
						Im Admin entfernen
					</button>
				)}
			</div>
		</form>
	);
}

function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: React.ReactNode }) {
	const id = React.useId();
	const child = React.isValidElement(children) ? React.cloneElement(children as React.ReactElement<{ id?: string }>, { id }) : children;
	return (
		<div className="sm-field">
			<label htmlFor={id}>{label}</label>
			{child}
			{error ? <small className="sm-err">{error}</small> : hint ? <small>{hint}</small> : null}
		</div>
	);
}

function SourceInfo({ state }: { state: AdminState }) {
	const { admin, secrets, active } = state;
	if (active.source === "admin") {
		return (
			<p className="sm-sub">
				Aktiv sind die Angaben auf dieser Seite.
				{secrets.complete ? " Die Secrets SMTP_* sind auch gesetzt, werden aber nicht genutzt, solange hier etwas eingetragen ist." : ""}
			</p>
		);
	}
	if (active.source === "secrets") {
		return (
			<div className="sm-notice">
				<span>
					Aktiv sind die <strong>Secrets</strong> (SMTP_*), weil hier nichts eingetragen ist. Sobald du hier speicherst, gelten diese Angaben.
				</span>
				<dl className="sm-dl">
					<dt>Server</dt>
					<dd className="sm-mono">
						{secrets.host}:{secrets.port}
					</dd>
					<dt>Benutzer</dt>
					<dd>{secrets.user}</dd>
					<dt>Absender</dt>
					<dd>
						{secrets.fromName ? `${secrets.fromName} · ` : ""}
						{secrets.from}
					</dd>
					<dt>Passwort</dt>
					<dd>gesetzt (SMTP_PASS)</dd>
				</dl>
			</div>
		);
	}
	if (admin) return null;
	return <p className="sm-sub">Noch nichts eingerichtet: Hier eintragen oder die Secrets SMTP_HOST, SMTP_USER, SMTP_PASS setzen.</p>;
}

// ------------------------------------------------------------------ Testmail

function TestCard({ state, onDone }: { state: AdminState; onDone: () => Promise<void> }) {
	const [to, setTo] = React.useState("");
	const [busy, setBusy] = React.useState(false);
	const [result, setResult] = React.useState<TestResult | null>(null);
	const [started, setStarted] = React.useState<number | null>(null);
	const [now, setNow] = React.useState(Date.now());

	React.useEffect(() => {
		if (!busy) return;
		const t = setInterval(() => setNow(Date.now()), 200);
		return () => clearInterval(t);
	}, [busy]);

	const send = async (e: React.FormEvent) => {
		e.preventDefault();
		setBusy(true);
		setResult(null);
		setStarted(Date.now());
		setNow(Date.now());
		try {
			setResult((await post<TestResult>("admin/test", { to })) as TestResult);
		} catch (err) {
			setResult({ ok: false, error: "REQUEST", message: errorText(err) });
		} finally {
			setBusy(false);
			await onDone();
		}
	};

	const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to.trim());
	return (
		<form className="sm-card" onSubmit={send} noValidate>
			<div className="sm-between">
				<h3>Testmail</h3>
				<span className="sm-sub">höchstens {state.testLimitPerHour} pro Stunde</span>
			</div>
			<p className="sm-sub">Schickt eine kurze Mail mit den aktiven Zugangsdaten ({state.active.source ? SOURCE_LABEL[state.active.source] : "keine"}). Vorher speichern, wenn du etwas geändert hast.</p>
			<div className="sm-row" style={{ alignItems: "flex-end" }}>
				<div className="sm-field" style={{ flex: "1 1 260px" }}>
					<label htmlFor="sm-test-to">Empfänger</label>
					<input id="sm-test-to" className="sm-input" type="email" value={to} placeholder="name@example.com" onChange={(e) => setTo(e.target.value)} />
				</div>
				<button className="sm-btn sm-btn--primary" type="submit" disabled={busy || !valid || !state.active.ready}>
					{busy ? `Sendet … ${started ? seconds(now - started) : ""}` : "Testmail senden"}
				</button>
			</div>
			{result && <TestOutcome result={result} />}
		</form>
	);
}

function TestOutcome({ result }: { result: TestResult }) {
	if (result.ok) {
		return (
			<div className="sm-notice sm-notice--ok">
				<strong>Gesendet in {seconds(result.totalMs)}</strong>
				<span>
					Verbindung und Anmeldung {seconds(result.connectMs)}, Versand {seconds(result.sendMs)} · {result.host}:{result.port} · {SOURCE_LABEL[result.source]}
				</span>
				<span className="sm-sub">Kommt nichts an: Spam-Ordner prüfen. Der Server hat die Mail angenommen; die Zustellung liegt jetzt beim Anbieter.</span>
			</div>
		);
	}
	return (
		<div className="sm-notice sm-notice--error">
			<strong>{(result.kind && KIND_TITLE[result.kind]) || "Nicht gesendet"}</strong>
			<span>{result.message}</span>
			{result.detail && (
				<span>
					Antwort des Servers: <code>{result.detail}</code>
				</span>
			)}
			{typeof result.totalMs === "number" && result.totalMs > 0 && <span className="sm-sub">nach {seconds(result.totalMs)}</span>}
		</div>
	);
}

// ------------------------------------------------------------------ Protokoll

function LogCard({ log }: { log: AuditEntry[] }) {
	return (
		<div className="sm-card">
			<h3>Protokoll</h3>
			{log.length === 0 ? (
				<p className="sm-sub">Noch keine Einträge.</p>
			) : (
				<ul className="sm-log">
					{log.map((e, i) => (
						<li key={`${e.at}-${i}`}>
							<time dateTime={e.at}>{dateTime(e.at)}</time>
							<span>
								{e.message}
								{e.by ? <span className="sm-sub"> · {e.by}</span> : null}
							</span>
						</li>
					))}
				</ul>
			)}
			<p className="sm-sub">Das Passwort und Empfängeradressen stehen nie im Protokoll.</p>
		</div>
	);
}

export const pages = { "/": SmtpPage, "/mails": MailsPage, "/geplant": QueuePage };

/** Feld-Widgets: im Schema `widget: "smtp-mailer:emails"` (Typ json), Option `template` = ID der Bestellbestätigung */
export const fields = { emails: ProductEmailsField };
