/** Testhilfen: nachgebauter Plugin-Kontext (KV mit Revisionen, Speicher „log“) und Umgebung. */
import type { AuditEntry } from "../engine/audit";

export const KEY = "emdash_enc_v1_testschluessel-nur-fuer-tests-0123456789ab";

export function memoryEnv(values: Record<string, string | undefined>) {
	return async (name: string) => values[name] || undefined;
}

export function fakeCtx(options: { role?: number; input?: unknown } = {}) {
	const kv = new Map<string, { value: unknown; revision: string }>();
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
		},
	};
	return { ctx, kv, logs, lines };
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
