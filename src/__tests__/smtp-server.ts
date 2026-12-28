/**
 * Nachgebauter Mailserver für Tests mit dem echten worker-mailer. Einbinden mit
 * `vi.mock("cloudflare:sockets", () => import("./smtp-server"))`.
 */

/** Antwort des Servers: Text, "hängt" (keine Antwort) oder "zu" (Verbindung bricht ab) */
type Reply = string | "hängt" | "zu";
export type Step = "verbinden" | "EHLO" | "AUTH" | "MAIL" | "RCPT" | "DATA" | "Inhalt" | "RSET" | "QUIT";

const OK: Record<Step, string> = {
	verbinden: "220 bereit",
	EHLO: "250-test\r\n250 AUTH PLAIN",
	AUTH: "235 ok",
	MAIL: "250 ok",
	RCPT: "250 ok",
	DATA: "354 los",
	Inhalt: "250 angenommen",
	RSET: "250 ok",
	QUIT: "221 bis bald",
};

export const server = {
	/** Abweichende Antworten; als Funktion mit Verzögerung möglich */
	replies: {} as Partial<Record<Step, Reply | (() => Promise<Reply>)>>,
	/** Alle Befehlszeilen in der Reihenfolge ihrer Ankunft (ohne Inhalt) */
	commands: [] as string[],
	/** Vollständig übertragene Mails, unabhängig von der Antwort */
	mails: [] as string[],
	/** Davon vom Server angenommen (2xx), kommen also an */
	accepted: 0,
	connects: 0,
	reset() {
		this.replies = {};
		this.commands = [];
		this.mails = [];
		this.accepted = 0;
		this.connects = 0;
	},
};

// Workers und Node ab 25 haben toBase64 schon, die Action läuft mit Node 24
if (!("toBase64" in Uint8Array.prototype)) {
	Object.defineProperty(Uint8Array.prototype, "toBase64", {
		value(this: Uint8Array) {
			return Buffer.from(this).toString("base64");
		},
	});
}

export function connect() {
	server.connects++;
	let out!: ReadableStreamDefaultController<Uint8Array>;
	let open = true;
	let body: string | null = null;
	const end = () => {
		if (open) out.close();
		open = false;
	};
	const answer = async (step: Step) => {
		const set = server.replies[step] ?? OK[step];
		const reply = typeof set === "function" ? await set() : set;
		if (step === "Inhalt" && reply.startsWith("2")) server.accepted++;
		if (reply === "zu") return end();
		if (reply !== "hängt" && open) out.enqueue(new TextEncoder().encode(`${reply}\r\n`));
		if (step === "DATA" && reply.startsWith("3")) body = "";
	};
	const readable = new ReadableStream<Uint8Array>({
		start(c) {
			out = c;
			void answer("verbinden");
		},
	});
	const writable = new WritableStream<Uint8Array>({
		async write(chunk) {
			const text = new TextDecoder().decode(chunk);
			if (body !== null) {
				body += text;
				if (!body.endsWith("\r\n.\r\n")) return;
				server.mails.push(body);
				body = null;
				void answer("Inhalt");
				return;
			}
			for (const line of text.split("\r\n").filter(Boolean)) {
				server.commands.push(line);
				await answer(line.split(/[ :]/)[0]!.toUpperCase() as Step);
			}
		},
	});
	return { opened: Promise.resolve({}), readable, writable, close: async () => end() };
}
