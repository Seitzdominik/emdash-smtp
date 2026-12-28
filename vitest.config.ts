import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
	// Wie in Workers das ES-Modul von worker-mailer: So laufen Tests mit dem echten Paket gegen einen nachgebauten Mailserver (smtp-server.ts)
	resolve: { alias: { "worker-mailer": fileURLToPath(new URL("./node_modules/worker-mailer/dist/index.mjs", import.meta.url)) } },
	test: {
		include: ["src/**/__tests__/**/*.test.ts"],
		server: { deps: { inline: [/worker-mailer/] } },
	},
});
