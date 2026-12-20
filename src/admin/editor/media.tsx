/**
 * Bild aus der EmDash-Mediathek wählen (nur Bilder). Liefert eine absolute https-Adresse, weil Mails keine
 * relativen Pfade kennen.
 */
import { apiFetch, parseApiResponse } from "emdash/plugin-utils";
import * as React from "react";
import { buttonClass } from "../ui";

export interface PickedMedia {
	url: string;
	alt: string | null;
	width: number | null;
}

interface Item {
	id: string;
	filename: string;
	mimeType: string;
	url: string;
	alt: string | null;
	width: number | null;
	height: number | null;
}

export function MediaPicker({ onPick }: { onPick: (m: PickedMedia) => void }) {
	const [open, setOpen] = React.useState(false);
	const [items, setItems] = React.useState<Item[] | null>(null);
	const [error, setError] = React.useState<string | null>(null);

	React.useEffect(() => {
		if (!open || items) return;
		apiFetch("/_emdash/api/media?mimeType=image/&limit=60")
			.then((r) => parseApiResponse<{ items: Item[] }>(r, "Mediathek nicht erreichbar"))
			.then((d) => setItems(d.items.filter((i) => i.mimeType.startsWith("image/") && i.mimeType !== "image/svg+xml")))
			.catch((e) => setError(e instanceof Error ? e.message : String(e)));
	}, [open, items]);

	return (
		<>
			<button type="button" className={buttonClass("secondary", "sm")} onClick={() => setOpen(true)}>
				Mediathek
			</button>
			{open && (
				<div className="sm-modal" role="dialog" aria-modal="true" aria-label="Bild aus der Mediathek wählen" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
					<div className="sm-modal-box">
						<div className="sm-between">
							<h3>Bild aus der Mediathek</h3>
							<button type="button" className={buttonClass("secondary", "sm")} onClick={() => setOpen(false)} autoFocus>
								Schließen
							</button>
						</div>
						{error && <p className="sm-notice sm-notice--error">{error}</p>}
						{!items && !error && <p className="sm-sub">Lade …</p>}
						{items && items.length === 0 && <p className="sm-sub">Keine Bilder in der Mediathek. SVG-Dateien zeigen viele Mailprogramme nicht an und fehlen deshalb hier.</p>}
						{items && items.length > 0 && (
							<div className="sm-media-grid">
								{items.map((i) => (
									<button
										key={i.id}
										type="button"
										className="sm-media-item"
										title={i.filename}
										onClick={() => {
											onPick({ url: new URL(i.url, window.location.origin).href, alt: i.alt, width: i.width });
											setOpen(false);
										}}
									>
										<img src={i.url} alt={i.alt ?? ""} loading="lazy" />
										<span>{i.filename}</span>
									</button>
								))}
							</div>
						)}
					</div>
				</div>
			)}
		</>
	);
}
