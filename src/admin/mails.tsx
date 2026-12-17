/**
 * Karte „E-Mail-Layout“ (0.2.0): Anrede und Layout-Schalter, registrierte Mails mit Vorschau (Beispieldaten)
 * und Testmail. Texte bearbeiten kommt mit 0.2.1.
 */
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import * as React from "react";
import { PLUGIN_ID } from "../meta";
import type { TemplatesState } from "../plugin";
import type { Anrede, Background, LogoPosition, TemplateSettings } from "../templates/types";

const API = `/_emdash/api/plugins/${PLUGIN_ID}`;

type Failure = { ok: false; error: string; message?: string; detail?: string | null; kind?: string };

async function post<T>(route: string, body: unknown = {}): Promise<T | Failure> {
	const res = await apiFetch(`${API}/${route}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
	return parseApiResponse<T | Failure>(res, "Anfrage fehlgeschlagen");
}

type Preview = { ok: true; subject: string; preheader: string; html: string; text: string; bytes: number; layoutVersion: string; manifestVersion: string; anrede: Anrede };

const RECIPIENT: Record<string, string> = { kunde: "Kund:in", shop: "Shop-Adresse", buchhaltung: "Buchhaltung" };

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
	return (
		<div className="sm-field">
			<span style={{ fontWeight: 500, fontSize: 13 }}>{label}</span>
			<div className="sm-row" role="group" aria-label={label}>
				{options.map(([v, text]) => (
					<button key={v} type="button" className="sm-btn sm-btn--chip" aria-pressed={value === v} onClick={() => onChange(v)}>
						{text}
					</button>
				))}
			</div>
		</div>
	);
}

export function MailsCard({ ready, testLimit, onLog }: { ready: boolean; testLimit: number; onLog: () => Promise<void> }) {
	const [state, setState] = React.useState<TemplatesState | null>(null);
	const [error, setError] = React.useState<string | null>(null);
	const [draft, setDraft] = React.useState<Pick<TemplateSettings, "anrede" | "logo" | "background" | "systemMails"> | null>(null);
	const [saving, setSaving] = React.useState(false);
	const [id, setId] = React.useState<string>("");
	const [preview, setPreview] = React.useState<Preview | null>(null);
	const [previewError, setPreviewError] = React.useState<string | null>(null);
	const [showText, setShowText] = React.useState(false);
	const [to, setTo] = React.useState("");
	const [sending, setSending] = React.useState(false);
	const [sent, setSent] = React.useState<{ ok: boolean; text: string } | null>(null);

	const apply = (s: TemplatesState) => {
		setState(s);
		setDraft({ anrede: s.settings.anrede, logo: s.settings.logo, background: s.settings.background, systemMails: s.settings.systemMails });
		setId((cur) => cur || s.sampleId);
	};

	React.useEffect(() => {
		void (async () => {
			try {
				const res = await post<TemplatesState>("admin/templates");
				if (!res.ok) setError(res.message ?? "Kein Zugriff");
				else apply(res);
			} catch (e) {
				setError(e instanceof Error ? e.message : String(e));
			}
		})();
	}, []);

	// Vorschau mit den Schaltern aus dem Formular (auch ungespeichert)
	React.useEffect(() => {
		if (!id || !draft) return;
		let cancelled = false;
		void (async () => {
			try {
				const res = await post<Preview>("admin/template-preview", { id, anrede: draft.anrede, settings: draft });
				if (cancelled) return;
				if (!res.ok) {
					setPreview(null);
					setPreviewError(res.message ?? "Vorschau fehlgeschlagen");
				} else {
					setPreview(res);
					setPreviewError(null);
				}
			} catch (e) {
				if (!cancelled) setPreviewError(e instanceof Error ? e.message : String(e));
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [id, draft?.anrede, draft?.logo, draft?.background]);

	if (error) return <div className="sm-notice sm-notice--error">E-Mail-Layout: {error}</div>;
	if (!state || !draft) return null;

	const changed = draft.anrede !== state.settings.anrede || draft.logo !== state.settings.logo || draft.background !== state.settings.background || draft.systemMails !== state.settings.systemMails;
	const selected = state.mails.find((m) => m.id === id) ?? state.mails[0]!;
	const groups = [...new Set(state.mails.map((m) => m.plugin))];

	const save = async () => {
		setSaving(true);
		try {
			const res = await post<TemplatesState>("admin/template-settings", { settings: draft, revision: state.revision });
			if (!res.ok) setError(res.message ?? "Speichern fehlgeschlagen");
			else {
				apply(res);
				await onLog();
			}
		} finally {
			setSaving(false);
		}
	};

	const sendTest = async (e: React.FormEvent) => {
		e.preventDefault();
		setSending(true);
		setSent(null);
		try {
			const res = await post<{ ok: true; totalMs: number; layoutVersion: string }>("admin/template-test", { id, to, anrede: draft.anrede });
			setSent(res.ok ? { ok: true, text: `Gesendet in ${(res.totalMs / 1000).toFixed(1).replace(".", ",")} s (${res.layoutVersion}).` } : { ok: false, text: `${res.message ?? "Nicht gesendet"}${res.detail ? ` (${res.detail})` : ""}` });
		} catch (err) {
			setSent({ ok: false, text: err instanceof Error ? err.message : String(err) });
		} finally {
			setSending(false);
			await onLog();
		}
	};

	const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to.trim());

	return (
		<div className="sm-card">
			<div className="sm-between">
				<h3>E-Mail-Layout</h3>
				<span className="sm-sub">{state.layoutVersion}</span>
			</div>
			<p className="sm-sub">
				Gilt für alle Mails aus Vorlagen (Shop, Kurse). Logo, Farben und Schrift kommen aus dem Design-System, die Fußzeile mit den Pflichtangaben aus den Firmendaten.
			</p>
			<div className="sm-grid">
				<Choice<Anrede> label="Anrede" value={draft.anrede} options={[["du", "Du"], ["sie", "Sie"]]} onChange={(anrede) => setDraft({ ...draft, anrede })} />
				<Choice<LogoPosition> label="Logo" value={draft.logo} options={[["left", "Links"], ["center", "Mittig"]]} onChange={(logo) => setDraft({ ...draft, logo })} />
				<Choice<Background> label="Hintergrund" value={draft.background} options={[["light", "Hell"], ["tinted", "Getönt"]]} onChange={(background) => setDraft({ ...draft, background })} />
				<Choice<"on" | "off"> label="EmDash-Mails (Anmeldelink, Einladung)" value={draft.systemMails ? "on" : "off"} options={[["on", "Im Layout"], ["off", "Unverändert"]]} onChange={(v) => setDraft({ ...draft, systemMails: v === "on" })} />
			</div>
			<div className="sm-row">
				<button type="button" className="sm-btn sm-btn--primary" disabled={!changed || saving} onClick={save}>
					{saving ? "Speichert …" : "Layout speichern"}
				</button>
				{changed && <span className="sm-sub">Die Vorschau zeigt schon die neue Einstellung.</span>}
			</div>

			{state.rejected.length > 0 && (
				<div className="sm-notice sm-notice--warn">
					<strong>Nicht geladene Vorlagen</strong>
					{state.rejected.map((r) => (
						<span key={r.id}>
							<code>{r.id}</code>: {r.issues.slice(0, 3).map((i) => `${i.at} ${i.message}`).join("; ")}
						</span>
					))}
				</div>
			)}

			<div className="sm-field">
				<label htmlFor="sm-mail">Mail</label>
				<select id="sm-mail" className="sm-input" value={id} onChange={(e) => setId(e.target.value)}>
					{groups.map((g) => (
						<optgroup key={g} label={g}>
							{state.mails
								.filter((m) => m.plugin === g)
								.map((m) => (
									<option key={m.id} value={m.id}>
										{m.titel}
									</option>
								))}
						</optgroup>
					))}
				</select>
				<small>
					{selected.beschreibung} · an {RECIPIENT[selected.empfaenger] ?? selected.empfaenger}
					{selected.bausteine.length ? ` · Pflichtbausteine: ${selected.bausteine.map((b) => b.titel).join(", ")}` : ""}
					{selected.anhaenge.length ? ` · Anhänge: ${selected.anhaenge.join(", ")}` : ""}
				</small>
			</div>

			{previewError && <div className="sm-notice sm-notice--error">{previewError}</div>}
			{preview && (
				<>
					<div className="sm-between">
						<span>
							<strong>{preview.subject}</strong>
							{preview.preheader && <span className="sm-sub"> · {preview.preheader}</span>}
						</span>
						<span className="sm-row">
							<span className="sm-sub">
								{Math.round(preview.bytes / 1024)} KB · {preview.manifestVersion}
							</span>
							<button type="button" className="sm-btn sm-btn--sm" aria-pressed={showText} onClick={() => setShowText(!showText)}>
								{showText ? "HTML" : "Textversion"}
							</button>
						</span>
					</div>
					{showText ? (
						<pre className="sm-mono" style={{ whiteSpace: "pre-wrap", margin: 0, padding: 12, border: "1px solid var(--sm-line)", borderRadius: 8, maxHeight: 640, overflow: "auto" }}>
							{preview.text}
						</pre>
					) : (
						<iframe title="Vorschau der Mail" sandbox="" srcDoc={preview.html} style={{ width: "100%", height: 720, border: "1px solid var(--sm-line)", borderRadius: 8, background: "#fff" }} />
					)}
					<p className="sm-sub">Vorschau mit Beispieldaten. Dunkelmodus zeigt die Vorschau, wenn dein System dunkel eingestellt ist; Gmail färbt selbst um.</p>
				</>
			)}

			<form className="sm-row" style={{ alignItems: "flex-end" }} onSubmit={sendTest} noValidate>
				<div className="sm-field" style={{ flex: "1 1 260px" }}>
					<label htmlFor="sm-mail-to">Testmail dieser Vorlage an</label>
					<input id="sm-mail-to" className="sm-input" type="email" value={to} placeholder="name@example.com" onChange={(e) => setTo(e.target.value)} />
				</div>
				<button className="sm-btn" type="submit" disabled={sending || !valid || !ready}>
					{sending ? "Sendet …" : "Testmail senden"}
				</button>
			</form>
			<p className="sm-sub">Mit Beispieldaten und „[Test]“ im Betreff, höchstens {testLimit} Testmails pro Stunde (zusammen mit der Testmail oben).</p>
			{sent && <div className={`sm-notice ${sent.ok ? "sm-notice--ok" : "sm-notice--error"}`}>{sent.text}</div>}
		</div>
	);
}
