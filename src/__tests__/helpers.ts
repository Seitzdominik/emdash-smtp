/** Testhilfen: nachgebauter Plugin-Kontext (KV mit Revisionen, Speicher „log“) und Umgebung. */
import type { AuditEntry } from "../engine/audit";

export const KEY = "emdash_enc_v1_testschluessel-nur-fuer-tests-0123456789ab";

export function memoryEnv(values: Record<string, string | undefined>) {
	return async (name: string) => values[name] || undefined;
}

/** Speicher mit where/orderBy/limit wie EmDashs Plugin-Storage (nur was die Tests brauchen) */
export function memoryCollection<T extends Record<string, unknown>>() {
	const rows = new Map<string, T>();
	return {
		rows,
		async put(id: string, data: T) {
			rows.set(id, data);
		},
		async get(id: string) {
			return rows.get(id) ?? null;
		},
		async delete(id: string) {
			return rows.delete(id);
		},
		async deleteMany(ids: string[]) {
			let n = 0;
			for (const id of ids) if (rows.delete(id)) n++;
			return n;
		},
		async query(o: { where?: Record<string, unknown>; orderBy?: Record<string, "asc" | "desc">; limit?: number }) {
			let items = [...rows].map(([id, data]) => ({ id, data }));
			for (const [k, v] of Object.entries(o.where ?? {})) items = items.filter((i) => i.data[k] === v);
			for (const [k, dir] of Object.entries(o.orderBy ?? {})) items.sort((a, b) => ((a.data[k] as number) > (b.data[k] as number) ? 1 : -1) * (dir === "desc" ? -1 : 1));
			const limit = Math.min(o.limit ?? 50, 100);
			return { items: items.slice(0, limit), hasMore: items.length > limit };
		},
		async count(where?: Record<string, unknown>) {
			return (await this.query({ where, limit: 100 })).items.length;
		},
	};
}

export function fakeCtx(options: { role?: number; input?: unknown } = {}) {
	const kv = new Map<string, { value: unknown; revision: string }>();
	const versions = memoryCollection<Record<string, unknown>>();
	let rev = 0;
	const logs: AuditEntry[] = [];
	const lines: Array<{ level: string; message: string; data?: unknown }> = [];
	const ctx = {
		input: options.input ?? null,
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
		},
	};
	return { ctx, kv, logs, lines, versions };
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
