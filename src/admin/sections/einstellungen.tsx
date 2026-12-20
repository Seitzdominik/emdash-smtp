/**
 * Bereich „Einstellungen“ (nur Admins): Anrede und Aussehen aller Mails aus Vorlagen, Beispielmail mit Vorschau
 * und Testversand. Logo, Farben und Schrift kommen aus dem Design-System, die Fußzeile aus den Firmendaten.
 */
import * as React from "react";
import { TEST_LIMIT_PER_HOUR } from "../../engine/testmail";
import type { TemplatesState } from "../../plugin";
import type { Anrede, Background, LogoPosition, TemplateSettings } from "../../templates/types";
import { EMAIL_RE, errorText, post, seconds } from "../api";
import { Icon, LabeledField, PageHeader, SectionHead, Segmented } from "../ui";
import { rootCrumb, sendStatus, type SectionProps } from "./types";

type Preview = { ok: true; subject: string; preheader: string; html: string; text: string; bytes: number; layoutVersion: string; manifestVersion: string; anrede: Anrede };
type Draft = Pick<TemplateSettings, "anrede" | "logo" | "background" | "systemMails">;

const RECIPIENT: Record<string, string> = { kunde: "Kund:in", shop: "Shop-Adresse", buchhaltung: "Buchhaltung" };
const TEST_FORM_ID = "sm-sample-test";

const draftOf = (s: TemplatesState): Draft => ({ anrede: s.settings.anrede, logo: s.settings.logo, background: s.settings.background, systemMails: s.settings.systemMails });

export function EinstellungenSection({ go, dash, reloadDash, intro }: SectionProps) {
	const [state, setState] = React.useState<TemplatesState | null>(null);
	const [error, setError] = React.useState<string | null>(null);
	const [draft, setDraft] = React.useState<Draft | null>(null);
	const [saving, setSaving] = React.useState(false);
	const [saved, setSaved] = React.useState<{ ok: boolean; text: string } | null>(null);
	const [id, setId] = React.useState("");
	const [preview, setPreview] = React.useState<Preview | null>(null);
	const [previewError, setPreviewError] = React.useState<string | null>(null);
	const [showText, setShowText] = React.useState(false);
	const [to, setTo] = React.useState("");
	const [hint, setHint] = React.useState(false);
	const toRef = React.useRef<HTMLInputElement>(null);
	const [sending, setSending] = React.useState(false);
	const [sent, setSent] = React.useState<{ ok: boolean; text: string } | null>(null);

	const apply = (s: TemplatesState) => {
		setState(s);
		setDraft(draftOf(s));
		setId((cur) => cur || s.sampleId);
	};

	React.useEffect(() => {
		void (async () => {
			try {
				const res = await post<TemplatesState>("admin/templates");
				if (!res.ok) setError(res.message ?? "Kein Zugriff");
				else apply(res);
			} catch (e) {
				setError(errorText(e));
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
				if (!cancelled) setPreviewError(errorText(e));
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [id, draft?.anrede, draft?.logo, draft?.background]); // eslint-disable-line react-hooks/exhaustive-deps

	const changed = Boolean(state && draft && JSON.stringify(draft) !== JSON.stringify(draftOf(state)));
	const crumbs = [rootCrumb(go), { label: "Einstellungen" }];

	const save = async () => {
		if (!state || !draft) return;
		setSaving(true);
		setSaved(null);
		try {
			const res = await post<TemplatesState>("admin/template-settings", { settings: draft, revision: state.revision });
			if (!res.ok) setSaved({ ok: false, text: res.message ?? "Speichern fehlgeschlagen" });
			else {
				apply(res);
				setSaved({ ok: true, text: "Gespeichert. Gilt ab der nächsten Mail." });
				void reloadDash();
			}
		} catch (e) {
			setSaved({ ok: false, text: errorText(e) });
		} finally {
			setSaving(false);
		}
	};

	const sendTest = async (e: React.FormEvent) => {
		e.preventDefault();
		if (sending || !draft) return;
		if (!EMAIL_RE.test(to.trim())) {
			setHint(true);
			toRef.current?.focus();
			return;
		}
		setHint(false);
		setSending(true);
		setSent(null);
		try {
			const res = await post<{ ok: true; totalMs: number; layoutVersion: string }>("admin/template-test", { id, to, anrede: draft.anrede });
			setSent(res.ok ? { ok: true, text: `Gesendet in ${seconds(res.totalMs)} (${res.layoutVersion}).` } : { ok: false, text: `${res.message ?? "Nicht gesendet"}${res.detail ? ` (${res.detail})` : ""}` });
		} catch (err) {
			setSent({ ok: false, text: errorText(err) });
		} finally {
			setSending(false);
		}
	};

	const header = (
		<PageHeader
			crumbs={crumbs}
			title="Einstellungen"
			status={sendStatus(dash)}
			dirty={state ? changed : undefined}
			actions={
				state && (
					<>
						<button type="submit" form={TEST_FORM_ID} className="eda-btn" disabled={sending || !dash.setup.ready} title={dash.setup.ready ? undefined : "Erst den Versand einrichten"}>
							<Icon name="send" size={16} />
							{sending ? "Sendet …" : "Beispielmail senden"}
						</button>
						<button type="button" className="eda-btn" disabled={!changed || saving} onClick={() => (setDraft(draftOf(state)), setSaved(null))}>
							Verwerfen
						</button>
						<button type="button" className="eda-btn eda-btn--primary" disabled={!changed || saving} onClick={() => void save()}>
							{saving ? "Speichert …" : "Speichern"}
						</button>
					</>
				)
			}
		/>
	);

	if (error || !state || !draft)
		return (
			<>
				{header}
				{error ? <div className="sm-notice sm-notice--error">Einstellungen: {error}</div> : <p className="sm-sub">Lade …</p>}
			</>
		);

	const selected = state.mails.find((m) => m.id === id) ?? state.mails[0]!;
	const groups = [...new Set(state.mails.map((m) => m.plugin))];
	const valid = EMAIL_RE.test(to.trim());

	return (
		<>
			{header}
			<SectionHead title="Einstellungen" intro={intro} />
			{saved && <div className={`sm-notice ${saved.ok ? "sm-notice--ok" : "sm-notice--error"}`}>{saved.text}</div>}

			<div className="sm-card">
				<div className="sm-between">
					<h3>Anrede und Aussehen</h3>
					<span className="sm-sub">{state.layoutVersion}</span>
				</div>
				<p className="sm-sub">Gilt für alle Mails aus Vorlagen (Shop, Kurse). Logo, Farben und Schrift kommen aus dem Design-System, die Fußzeile mit den Pflichtangaben aus den Firmendaten.</p>
				<div className="sm-grid">
					<Setting label="Anrede" hint="Welche Fassung verschickt wird. Beide lassen sich unter E-Mails bearbeiten.">
						<Segmented<Anrede> label="Anrede" value={draft.anrede} options={[{ value: "du", label: "Du" }, { value: "sie", label: "Sie" }]} onChange={(anrede) => setDraft({ ...draft, anrede })} />
					</Setting>
					<Setting label="Logo">
						<Segmented<LogoPosition> label="Logo" value={draft.logo} options={[{ value: "left", label: "Links" }, { value: "center", label: "Mittig" }]} onChange={(logo) => setDraft({ ...draft, logo })} />
					</Setting>
					<Setting label="Hintergrund">
						<Segmented<Background> label="Hintergrund" value={draft.background} options={[{ value: "light", label: "Hell" }, { value: "tinted", label: "Getönt" }]} onChange={(background) => setDraft({ ...draft, background })} />
					</Setting>
					<Setting label="EmDash-Mails (Anmeldelink, Einladung)" hint="„Im Layout“ setzt Logo und Fußzeile auch um die Mails von EmDash.">
						<Segmented<"on" | "off">
							label="EmDash-Mails"
							value={draft.systemMails ? "on" : "off"}
							options={[
								{ value: "on", label: "Im Layout" },
								{ value: "off", label: "Unverändert" },
							]}
							onChange={(v) => setDraft({ ...draft, systemMails: v === "on" })}
						/>
					</Setting>
				</div>
				{changed && <p className="sm-sub">Die Vorschau unten zeigt schon die neue Einstellung. Oben auf „Speichern“ klicken, damit sie gilt.</p>}
			</div>

			<div className="sm-card">
				<h3>Beispielmail</h3>
				<p className="sm-sub">Vorschau mit Beispieldaten. Die Testmail bekommt „[Test]“ in den Betreff; höchstens {TEST_LIMIT_PER_HOUR} Testmails pro Stunde, zusammen mit der Testmail unter Versand.</p>
				<div className="sm-grid">
					<LabeledField label="Mail" hint={`${selected.beschreibung} · an ${RECIPIENT[selected.empfaenger] ?? selected.empfaenger}${selected.anhaenge.length ? ` · Anhänge: ${selected.anhaenge.join(", ")}` : ""}`}>
						{(fid, desc) => (
							<select id={fid} aria-describedby={desc} className="sm-input" value={id} onChange={(e) => setId(e.target.value)}>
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
						)}
					</LabeledField>
					<form id={TEST_FORM_ID} onSubmit={sendTest} noValidate>
						<LabeledField label="Beispielmail an" error={hint && !valid ? "Bitte eine E-Mail-Adresse eintragen." : null}>
							{(fid, desc) => <input id={fid} ref={toRef} aria-describedby={desc} aria-invalid={hint && !valid} className="sm-input" type="email" value={to} placeholder="name@example.com" onChange={(e) => setTo(e.target.value)} />}
						</LabeledField>
					</form>
				</div>
				{sent && <div className={`sm-notice ${sent.ok ? "sm-notice--ok" : "sm-notice--error"}`}>{sent.text}</div>}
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
								<Segmented<"html" | "text"> size="sm" label="Ansicht" value={showText ? "text" : "html"} options={[{ value: "html", label: "HTML" }, { value: "text", label: "Text" }]} onChange={(v) => setShowText(v === "text")} />
							</span>
						</div>
						{showText ? (
							<pre className="sm-mono" style={{ whiteSpace: "pre-wrap", margin: 0, padding: 12, border: "1px solid var(--sm-line)", borderRadius: 8, maxHeight: 640, overflow: "auto" }}>
								{preview.text}
							</pre>
						) : (
							<iframe title="Vorschau der Mail" sandbox="" srcDoc={preview.html} style={{ width: "100%", height: 720, border: "1px solid var(--sm-line)", borderRadius: 8, background: "#fff" }} />
						)}
						<p className="sm-sub">Dunkelmodus zeigt die Vorschau, wenn dein System dunkel eingestellt ist; Gmail färbt selbst um.</p>
					</>
				)}
			</div>
		</>
	);
}

function Setting({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
	return (
		<div className="eda-field">
			<span className="eda-label">{label}</span>
			{children}
			{hint && <p className="eda-help">{hint}</p>}
		</div>
	);
}
