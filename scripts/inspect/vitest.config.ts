import { defineConfig } from "vitest/config";

// Nur für die Sichtprüfung mit Mailgun Inspect: npx vitest run --config scripts/inspect/vitest.config.ts
export default defineConfig({
	test: { include: ["scripts/inspect/*.inspect.ts"], testTimeout: 20 * 60_000 },
});
