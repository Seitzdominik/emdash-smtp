/**
 * Admin-Seite des Mail-Plugins (ab 0.4.0 „E-Mails“): ein Eintrag in der Seitenleiste, Bereiche in der linken
 * Navigation (siehe app.tsx). Die bisherigen Adressen /mails und /geplant bleiben gültig und öffnen den passenden
 * Bereich. Der Server prüft Rolle und Eingaben bei jeder Anfrage selbst.
 */
import * as React from "react";
import { MailApp } from "./app";
import { ProductEmailsField } from "./editor/product-field";
import { sectionForPath } from "./route";

const Start = () => <MailApp start={sectionForPath("/")} />;
const Mails = () => <MailApp start={sectionForPath("/mails")} />;
const Geplant = () => <MailApp start={sectionForPath("/geplant")} />;

export const pages = { "/": Start, "/mails": Mails, "/geplant": Geplant };

/** Feld-Widgets: im Schema `widget: "smtp-mailer:emails"` (Typ json), Option `template` = ID der Bestellbestätigung */
export const fields = { emails: ProductEmailsField };
