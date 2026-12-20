/**
 * Admin-Seite des Mail-Plugins (ab 0.4.0 „E-Mails“): ein Eintrag in der Seitenleiste, Bereiche in der linken
 * Navigation (siehe app.tsx). Die bisherigen Adressen /mails und /geplant bleiben gültig: Sie leiten ohne Neuladen
 * auf die Startseite mit Bereich im Hash um (history.replaceState; der Router von EmDash folgt dem), damit Tab-Titel
 * und Lesezeichen stimmen. Der Server prüft Rolle und Eingaben bei jeder Anfrage selbst.
 */
import * as React from "react";
import { MailApp } from "./app";
import { ProductEmailsField } from "./editor/product-field";
import { canonicalUrl, sectionForPath } from "./route";

const Start = () => <MailApp start={sectionForPath("/")} />;
function useCanonicalUrl() {
	React.useLayoutEffect(() => {
		const { pathname, search, hash } = window.location;
		const url = canonicalUrl(pathname, search, hash);
		if (url) window.history.replaceState(window.history.state, "", url);
	}, []);
}

const Mails = () => {
	useCanonicalUrl();
	return <MailApp start={sectionForPath("/mails")} />;
};
const Geplant = () => {
	useCanonicalUrl();
	return <MailApp start={sectionForPath("/geplant")} />;
};

export const pages = { "/": Start, "/mails": Mails, "/geplant": Geplant };

/** Feld-Widgets: im Schema `widget: "smtp-mailer:emails"` (Typ json), Option `template` = ID der Bestellbestätigung */
export const fields = { emails: ProductEmailsField };
