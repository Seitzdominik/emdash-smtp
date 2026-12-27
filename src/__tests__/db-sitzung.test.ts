/**
 * Datenbank-Sitzung je Anfrage (Audit C-36): `getDb()` liefert in jeder Anfrage ein anderes Objekt. Wer eines aus
 * einer früheren Anfrage weiterbenutzt, lässt den Worker mit „different request context“ abbrechen. Der Nachbau hier
 * wirft genau dann.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryCollection } from "./helpers";

const h = vi.hoisted(() => ({ anfrage: 0, benutzt: [] as Array<{ name: string; db: number }>, speicher: new Map<string, unknown>() }));

vi.mock("emdash/runtime", () => ({ getDb: async () => ({ anfrage: h.anfrage }) }));
vi.mock("emdash", () => ({
	PluginStorageRepository: class {
		constructor(db: { anfrage: number }, _plugin: string, name: string) {
			const ziel = h.speicher.get(name) as Record<string, (...a: unknown[]) => unknown>;
			return new Proxy(ziel, {
				get: (t, k: string) => {
					// Nur echte Methoden: Mit einem „then“ hielte await den Speicher für ein Promise
					if (!(k in t)) return undefined;
					return (...a: unknown[]) => {
						if (db.anfrage !== h.anfrage) throw new Error("A promise was resolved or rejected from a different request context");
						h.benutzt.push({ name, db: db.anfrage });
						return t[k]!(...a);
					};
				},
			});
		}
	},
}));

const { foreignStores, setForeignStores } = await import("../queue/store");
const { recordSend, setForeignStats } = await import("../stats");

beforeEach(() => {
	h.anfrage = 1;
	h.benutzt = [];
	h.speicher = new Map(["queue", "queueGroups", "optout", "stats"].map((n) => [n, memoryCollection<Record<string, unknown>>()]));
});
afterEach(() => {
	setForeignStores(null);
	setForeignStats(null);
});

describe("Datenbank-Sitzung je Anfrage", () => {
	it("foreignStores: die zweite Anfrage nutzt ihre eigene Sitzung, in allen drei Speichern", async () => {
		await (await foreignStores()).queue.count();
		h.anfrage = 2;
		const zweite = await foreignStores();
		await zweite.queue.count();
		await zweite.groups.count();
		await zweite.optout.count();
		expect(h.benutzt).toEqual([
			{ name: "queue", db: 1 },
			{ name: "queue", db: 2 },
			{ name: "queueGroups", db: 2 },
			{ name: "optout", db: 2 },
		]);
	});

	it("Tageszähler: die zweite Anfrage zählt mit ihrer eigenen Sitzung", async () => {
		const warn = vi.fn();
		const log = { warn } as never;
		await recordSend({ log }, "commerce.receipt", true);
		h.anfrage = 2;
		await recordSend({ log }, "commerce.receipt", true);
		// recordSend schluckt Fehler, darum zusätzlich Log und Zählerstand prüfen
		expect(warn).not.toHaveBeenCalled();
		expect(new Set(h.benutzt.map((b) => b.db))).toEqual(new Set([1, 2]));
		const zeilen = (await (h.speicher.get("stats") as ReturnType<typeof memoryCollection<Record<string, unknown>>>).query({})).items;
		expect(zeilen).toHaveLength(1);
		expect(zeilen[0]!.data).toMatchObject({ mailId: "commerce.receipt", sent: 2, failed: 0 });
	});

	it("setForeignStores und setForeignStats gelten weiter, null hebt sie auf", async () => {
		const eigene = { queue: memoryCollection(), groups: memoryCollection(), optout: memoryCollection() } as never;
		setForeignStores(eigene);
		expect(await foreignStores()).toBe(eigene);
		setForeignStores(null);
		expect(await foreignStores()).not.toBe(eigene);

		const zaehler = memoryCollection<Record<string, unknown>>();
		setForeignStats(zaehler as never);
		await recordSend({}, "commerce.receipt", true);
		expect((await zaehler.query({})).items).toHaveLength(1);
		expect(h.benutzt).toEqual([]);
	});
});
