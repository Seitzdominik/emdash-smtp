/** Card „KI-Zugriff“ unter Einstellungen (nur Admins, ab 0.6.0): darf eine KI über MCP einzelne Empfänger:innen lesen? */
import * as React from "react";
import type { KiState } from "../../ki";
import { errorText, post } from "../api";
import { Card, Switch, useConfirm } from "../ui";

export function KiCard() {
	const [state, setState] = React.useState<KiState | null>(null);
	const [error, setError] = React.useState<string | null>(null);
	const [busy, setBusy] = React.useState(false);
	const [dialog, ask] = useConfirm();
	const id = React.useId();

	React.useEffect(() => {
		void (async () => {
			try {
				const r = await post<KiState>("admin/ki");
				if (r.ok) setState(r);
				else setError(r.message ?? "Kein Zugriff");
			} catch (e) {
				setError(errorText(e));
			}
		})();
	}, []);

	const save = async (kundendaten: boolean) => {
		const r = await post<KiState>("admin/ki-save", { kundendaten, revision: state?.revision ?? null });
		if (!r.ok) throw new Error(r.message ?? "Speichern fehlgeschlagen");
		setState(r);
	};

	const change = async (on: boolean) => {
		setError(null);
		if (on) {
			await ask({
				title: "KI darf Kundendaten lesen?",
				text: "Verbundene KI-Programme sehen dann einzelne geplante und versendete Mails mit Bestellung und E-Mail-Adresse. Kläre vorher den Datenschutz.",
				confirmLabel: "Einschalten",
				action: () => save(true),
			});
			return;
		}
		setBusy(true);
		try {
			await save(false);
		} catch (e) {
			setError(errorText(e));
		} finally {
			setBusy(false);
		}
	};

	return (
		<Card
			title="KI-Zugriff"
			intro="Was KI-Programme über MCP lesen dürfen."
			info={
				<>
					<p>Den Zugriff selbst schaltest du unter Plugins bei „SMTP-Versand“ ein. KI-Programme können dann Mail-Texte bearbeiten und Zahlen zum Versand lesen. Neue fremde Links, Bilder und Kontodaten gelten erst, wenn du sie in der Mail übernimmst.</p>
					<p>Zugangsdaten, Freigaben und Abmeldungen erreicht eine KI nie. E-Mail-Adressen sieht sie nur, wenn der Schalter an ist und sie das Konto eines Admins nutzt.</p>
				</>
			}
		>
			<div className="eda-field">
				<div className="sm-row">
					<Switch id={id} describedBy={`${id}-hint`} checked={state?.kundendaten ?? false} disabled={!state || busy} onChange={(on) => void change(on)} />
					<label className="eda-label" htmlFor={id}>
						KI darf Kundendaten lesen
					</label>
				</div>
				<p className="eda-help" id={`${id}-hint`}>
					Aus: Die KI sieht nur Zahlen ohne Personen. Kläre vor dem Einschalten den Datenschutz.
				</p>
			</div>
			{error && (
				<div className="sm-notice sm-notice--error" role="alert">
					{error}
				</div>
			)}
			{dialog}
		</Card>
	);
}
