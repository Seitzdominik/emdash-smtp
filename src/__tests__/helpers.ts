/** Testhilfen: nachgebauter Plugin-Kontext (KV mit Revisionen, Speicher „log“) und Umgebung. */
import type { AuditEntry } from "../engine/audit";

export const KEY = "emdash_enc_v1_testschluessel-nur-fuer-tests-0123456789ab";

export function memoryEnv(values: Record<string, string | undefined>) {
	return async (name: string) => values[name] || undefined;
}

/** Bedingung wie EmDashs Storage: Gleichheit, { lte, lt, gte, gt }, { in }; null erfüllt keinen Vergleich */
function matches(data: Record<string, unknown>, where: Record<string, unknown> = {}): boolean {
	for (const [k, cond] of Object.entries(where)) {
		const v = data[k];
		if (cond && typeof cond === "object" && !Array.isArray(cond)) {
			const c = cond as { lte?: unknown; lt?: unknown; gte?: unknown; gt?: unknown; in?: unknown[] };
			if (c.in) {
				if (!c.in.includes(v)) return false;
				continue;
			}
			if (v === null || v === undefined) return false;
			if (c.lte !== undefined && !((v as never) <= (c.lte as never))) return false;
			if (c.lt !== undefined && !((v as never) < (c.lt as never))) return false;
			if (c.gte !== undefined && !((v as never) >= (c.gte as never))) return false;
			if (c.gt !== undefined && !((v as never) > (c.gt as never))) return false;
		} else if (v !== cond) return false;
	}
	return true;
}

/** Speicher mit where/orderBy/limit, compareAndSet und updateIf wie EmDashs Plugin-Storage (nur was die Tests brauchen) */
export function memoryCollection<T extends Record<string, unknown>>() {
	const rows = new Map<string, T>();
	const revs = new Map<string, string>();
	let rev = 0;
	return {
		rows,
		async put(id: string, data: T) {
			rows.set(id, data);
			revs.set(id, String(++rev));
		},
		async get(id: string) {
			return rows.get(id) ?? null;
		},
		async getVersioned(id: string) {
			const value = rows.get(id);
			return value ? { value, revision: revs.get(id)! } : null;
		},
		async delete(id: string) {
			revs.delete(id);
			return rows.delete(id);
		},
		async deleteMany(ids: string[]) {
			let n = 0;
			for (const id of ids) if (rows.delete(id)) n++;
			return n;
		},
		async compareAndSet(id: string, expected: string | null, data: T) {
			if ((revs.get(id) ?? null) !== expected) return { applied: false };
			rows.set(id, structuredClone(data));
			const revision = String(++rev);
			revs.set(id, revision);
			return { applied: true, revision };
		},
		async compareAndDelete(id: string, expected: string) {
			if (!rows.has(id) || revs.get(id) !== expected) return { applied: false };
			rows.delete(id);
			revs.delete(id);
			return { applied: true };
		},
		async updateIf(id: string, args: { where: Record<string, unknown>; set?: Partial<T>; delta?: Record<string, { inc?: number; dec?: number }> }) {
			const cur = rows.get(id);
			if (!cur || !matches(cur, args.where)) return { applied: false };
			const next = { ...cur, ...structuredClone(args.set ?? {}) } as Record<string, unknown>;
			for (const [k, d] of Object.entries(args.delta ?? {})) next[k] = (Number(next[k]) || 0) + (d.inc ?? 0) - (d.dec ?? 0);
			rows.set(id, next as T);
			revs.set(id, String(++rev));
			return { applied: true, data: next as T };
		},
		async query(o: { where?: Record<string, unknown>; orderBy?: Record<string, "asc" | "desc">; limit?: number; cursor?: string }) {
			let items = [...rows].map(([id, data]) => ({ id, data })).filter((i) => matches(i.data, o.where));
			// Bei Gleichstand nach ID, wie EmDash (stabile Sortierung: erst ID, dann Felder)
			if (o.orderBy) items.sort((a, b) => (a.id < b.id ? -1 : 1) * (Object.values(o.orderBy!)[0] === "desc" ? -1 : 1));
			for (const [k, dir] of Object.entries(o.orderBy ?? {})) items.sort((a, b) => (a.data[k] === b.data[k] ? 0 : (a.data[k] as number) > (b.data[k] as number) ? 1 : -1) * (dir === "desc" ? -1 : 1));
			const start = o.cursor ? Number(o.cursor) : 0;
			const limit = Math.min(o.limit ?? 50, 100);
			const page = items.slice(start, start + limit);
			const hasMore = items.length > start + limit;
			return { items: page, hasMore, cursor: hasMore ? String(start + limit) : undefined };
		},
		async count(where?: Record<string, unknown>) {
			return [...rows.values()].filter((d) => matches(d, where)).length;
		},
	};
}

export function fakeCtx(options: { role?: number; input?: unknown; /** Aufruf mit Token statt aus dem Browser */ token?: boolean } = {}) {
	const kv = new Map<string, { value: unknown; revision: string }>();
	const versions = memoryCollection<Record<string, unknown>>();
	const queue = memoryCollection<Record<string, unknown>>();
	const queueGroups = memoryCollection<Record<string, unknown>>();
	const optout = memoryCollection<Record<string, unknown>>();
	const stats = memoryCollection<Record<string, unknown>>();
	let rev = 0;
	const logs: AuditEntry[] = [];
	const lines: Array<{ level: string; message: string; data?: unknown }> = [];
	const ctx = {
		input: options.input ?? null,
		// Wie im Admin: Anmeldung über Cookie, kein Authorization-Header
		request: new Request("https://example.com/_emdash/api/plugins/smtp-mailer/test", { method: "POST", headers: options.token ? { authorization: "Bearer test-token" } : {} }),
		user: { id: "u1", email: "admin@example.com", name: "Admin", role: options.role ?? 50, createdAt: "" },
		site: { name: "Testseite", url: "https://example.com", locale: "de" },
		log: {
			info: (message: string, data?: unknown) => lines.push({ level: "info", message, data }),
			warn: (message: string, data?: unknown) => lines.push({ level: "warn", message, data }),
			error: (message: string, data?: unknown) => lines.push({ level: "error", message, data }),
			debug: () => {},
		},
		kv: {
			async get<T>(key: string) {
				return (kv.get(key)?.value as T) ?? null;
			},
			async getVersioned<T>(key: string) {
				const v = kv.get(key);
				return v ? { value: v.value as T, revision: v.revision } : null;
			},
			async set(key: string, value: unknown) {
				kv.set(key, { value, revision: String(++rev) });
			},
			async delete(key: string) {
				return kv.delete(key);
			},
			async list(prefix = "") {
				return [...kv].filter(([k]) => k.startsWith(prefix)).map(([key, v]) => ({ key, value: v.value }));
			},
			async compareAndSet(key: string, expected: string | null, value: unknown) {
				const cur = kv.get(key)?.revision ?? null;
				if (cur !== expected) return { applied: false };
				const revision = String(++rev);
				kv.set(key, { value, revision });
				return { applied: true, revision };
			},
			async compareAndDelete(key: string, expected: string) {
				if ((kv.get(key)?.revision ?? null) !== expected) return { applied: false };
				kv.delete(key);
				return { applied: true };
			},
		},
		storage: {
			log: {
				async put(_id: string, data: AuditEntry) {
					logs.push(data);
				},
				async query(o: { limit: number }) {
					return { items: [...logs].reverse().slice(0, o.limit).map((data, i) => ({ id: String(i), data })) };
				},
			},
			versions,
			queue,
			queueGroups,
			optout,
			stats,
		},
	};
	return { ctx, kv, logs, lines, versions, queue, queueGroups, optout, stats };
}

/** Prozess-Umgebung für die Dauer eines Tests setzen. */
export function withProcessEnv(values: Record<string, string | undefined>): () => void {
	const before: Record<string, string | undefined> = {};
	for (const [k, v] of Object.entries(values)) {
		before[k] = process.env[k];
		if (v === undefined) delete process.env[k];
		else process.env[k] = v;
	}
	return () => {
		for (const [k, v] of Object.entries(before)) {
			if (v === undefined) delete process.env[k];
			else process.env[k] = v;
		}
	};
}
