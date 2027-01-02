/**
 * Dashboard (ab 0.4.0, Aufbau ab 0.5.0 nach § 11.1): links Zahlen, Grafik und Abkürzungen, rechts in der
 * Seitenspalte „Zu erledigen“ (rot vor gelb, jede Zeile führt zur Lösung) mit Fortschritt der Einrichtung.
 * Gezählt werden nur Tageszahlen, keine Empfänger.
 */
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import * as React from "react";
import type { MailsList } from "../../mails";
import type { DashboardState } from "../../plugin";
import { PLUGIN_ID } from "../../meta";
import { dateTime, get } from "../api";
import { BarChart, Card, MainAside, PageHeader, SectionHead, Shortcuts, StatGrid, StatusList, type Shortcut, type StatusItem } from "../ui";
import { dashboardStatus, proposalRules, templateProblems } from "./status";
import { rootCrumb, sendStatus, type SectionProps } from "./types";

function dayLabel(day: string): { label: string; short: string } {
	const d = new Date(`${day}T12:00:00Z`);
	return { label: d.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" }), short: d.toLocaleDateString("de-DE", { day: "numeric", month: "numeric" }) };
}

export function DashboardSection({ go, isAdmin, dash, reloadDash, intro }: SectionProps) {
	const [provider, setProvider] = React.useState<string | null | undefined>(undefined);
	const [mails, setMails] = React.useState<MailsList | null>(null);

	React.useEffect(() => {
		void reloadDash();
		get<MailsList>("mails/list").then((r) => r.ok && setMails(r));
		if (!isAdmin) return;
		// Welcher Anbieter ist unter Einstellungen › E-Mail gewählt? (EmDash-API, nur lesen)
		void (async () => {
			try {
				const res = await apiFetch("/_emdash/api/settings/email");
				setProvider((await parseApiResponse<{ selectedProviderId: string | null }>(res, "")).selectedProviderId);
			} catch {
				setProvider(undefined);
			}
		})();
	}, [isAdmin, reloadDash]);

	const items: StatusItem[] = dashboardStatus(dash, { provider, pluginId: PLUGIN_ID }).map((s) => ({
		tone: s.tone,
		title: s.title,
		text: s.text,
		action: s.target === "settings-email" ? { label: "Einstellungen › E-Mail öffnen", href: "/_emdash/admin/settings/email" } : s.target ? { label: `${TARGET_LABEL[s.target]} öffnen`, onClick: () => go({ section: s.target as never }) } : undefined,
	}));
	for (const p of templateProblems(mails)) {
		items.push({
			tone: "warn",
			title: `Eigene Fassung „${p.titel}“${p.form ? ` (${p.form})` : ""} ist ungültig`,
			text: "Bis sie korrigiert ist, verschickt die Website den Standardtext.",
			action: { label: "Vorlage öffnen", onClick: () => go({ section: "mails", mail: { id: p.id, anrede: p.anrede } }) },
		});
	}
	for (const p of proposalRules(dash.vorschlaege)) items.push({ tone: "warn", title: p.title, text: p.text, action: { label: "Ansehen", visible: true, onClick: () => go({ section: "mails", mail: p.mail }) } });
	const progress = isAdmin ? setupProgress(dash, provider) : undefined;

	const custom = mails?.mails.filter((m) => m.status.du.custom || m.status.sie?.custom).length ?? null;
	const problems = mails?.mails.filter((m) => m.status.du.problem || m.status.sie?.problem).length ?? 0;
	const s = dash.stats;
	const shortcuts: Shortcut[] = [
		{ icon: "mail", title: "Vorlagen", text: mails ? `${mails.mails.length} Vorlagen${custom ? `, ${custom} angepasst` : ""}${problems ? `, ${problems} mit Fehler` : ""}` : "Texte anpassen", onClick: () => go({ section: "mails" }) },
		{ icon: "clock", title: "Geplant", text: `${dash.queue.geplant} geplant${dash.queue.fehlgeschlagen ? `, ${dash.queue.fehlgeschlagen} fehlgeschlagen` : ""}`, onClick: () => go({ section: "geplant" }) },
	];
	if (isAdmin) {
		shortcuts.push(
			{ icon: "send", title: "Versand", text: dash.setup.ready ? (dash.setup.source === "secrets" ? "Aktiv über Secrets" : "Aktiv über den Admin") : "Noch nicht eingerichtet", onClick: () => go({ section: "versand" }) },
			{ icon: "settings", title: "Einstellungen", text: `Anrede ${dash.settings.anrede === "sie" ? "Sie" : "Du"} · Logo ${dash.settings.logo === "center" ? "mittig" : "links"}`, onClick: () => go({ section: "einstellungen" }) },
		);
	}

	const todo = (
		<Card title="Zu erledigen">
			<StatusList items={items} progress={progress} />
		</Card>
	);

	return (
		<>
			<PageHeader crumbs={[rootCrumb(go), { label: "Dashboard" }]} title="E-Mails" status={sendStatus(dash, go)} />
			<SectionHead title="Dashboard" intro={intro} />
			<MainAside aside={todo} asideLabel="Zu erledigen">
				<Card
					title="Versand der letzten 14 Tage"
					intro="Alle Mails der Website, ohne Empfänger."
					info={<p>Gezählt werden Mails aus Vorlagen, geplante Produktmails und Mails von EmDash (z. B. Anmeldelinks). Das Plugin speichert nur die Anzahl pro Tag, keine Empfänger und keine Inhalte.</p>}
				>
					{s ? (
						<>
							<StatGrid
								stats={[
									{ label: "Versendet", value: s.sent },
									{ label: "Fehlgeschlagen", value: s.failed, tone: s.failed ? "error" : undefined, sub: s.sent + s.failed ? `${Math.round((s.failed / (s.sent + s.failed)) * 100)} % Fehlerquote` : undefined },
									{ label: "Geplant", value: dash.queue.geplant },
									{ label: "Widerspruch", value: dash.queue.widersprochen, sub: "nicht verschickte Werbung" },
								]}
							/>
							{s.sent + s.failed > 0 ? (
								<BarChart title="Mails pro Tag, letzte 14 Tage" series={["versendet", "fehlgeschlagen"]} data={s.days.map((d) => ({ ...dayLabel(d.day), values: [d.sent, d.failed] }))} />
							) : (
								<p className="sm-sub">In den letzten 14 Tagen ging keine Mail raus. Gezählt wird ab Version 0.4.0.</p>
							)}
							{s.topMails.length > 0 && (
								<div className="sm-table-wrap">
									<table className="sm-table">
										<caption className="eda-sr">Häufigste Mails</caption>
										<thead>
											<tr>
												<th>Häufigste Mails</th>
												<th style={{ textAlign: "right" }}>versendet</th>
												<th style={{ textAlign: "right" }}>fehlgeschlagen</th>
											</tr>
										</thead>
										<tbody>
											{s.topMails.map((m) => (
												<tr key={m.mailId}>
													<td>{m.titel}</td>
													<td style={{ textAlign: "right" }}>{m.sent}</td>
													<td style={{ textAlign: "right" }}>{m.failed || "–"}</td>
												</tr>
											))}
										</tbody>
									</table>
								</div>
							)}
							{s.lastError && (
								<p className="sm-sub">
									Letzter Fehler: {s.lastError.titel}, {dateTime(s.lastError.at)}
									{s.lastError.message ? ` – ${s.lastError.message}` : ""}
								</p>
							)}
						</>
					) : (
						<p className="sm-sub">Die Auswertung ist gerade nicht lesbar.</p>
					)}
				</Card>
				<Shortcuts items={shortcuts} />
			</MainAside>
		</>
	);
}

const TARGET_LABEL: Record<string, string> = { versand: "Versand", geplant: "Geplant", einstellungen: "Einstellungen" };

/**
 * Fortschritt der Einrichtung für Admins: Versand eingerichtet, in EmDash gewählt, Testmail erfolgreich. Ist der
 * gewählte Anbieter nicht lesbar (`undefined`), zählt dieser Schritt nicht mit.
 */
export function setupProgress(dash: Pick<DashboardState, "setup" | "lastTest">, provider: string | null | undefined): { done: number; total: number; label: string } {
	const steps = [dash.setup.ready, ...(provider === undefined ? [] : [provider === PLUGIN_ID]), Boolean(dash.lastTest?.ok)];
	return { done: steps.filter(Boolean).length, total: steps.length, label: "Bereit für den Versand" };
}
