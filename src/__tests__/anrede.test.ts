import { beforeEach, describe, expect, it, vi } from "vitest";

const getPluginSetting = vi.fn();
vi.mock("emdash", () => ({ getPluginSetting }));

const { mailAnrede } = await import("../server");

describe("mailAnrede() für andere Plugins", () => {
	beforeEach(() => {
		getPluginSetting.mockReset();
	});

	it("liest die Anrede aus den Vorlagen-Einstellungen des Mail-Plugins", async () => {
		getPluginSetting.mockResolvedValue({ v: 1, anrede: "sie", logo: "left" });
		expect(await mailAnrede()).toBe("sie");
		expect(getPluginSetting).toHaveBeenCalledWith("smtp-mailer", "templates");
	});

	it("fällt auf „du“ zurück: nichts gesetzt, ungültiger Wert oder Lesefehler", async () => {
		getPluginSetting.mockResolvedValue(null);
		expect(await mailAnrede()).toBe("du");
		getPluginSetting.mockResolvedValue({ anrede: "Sie" });
		expect(await mailAnrede()).toBe("du");
		getPluginSetting.mockImplementation(async () => {
			throw new Error("keine Datenbank");
		});
		expect(await mailAnrede()).toBe("du");
	});

	it("nimmt übergebene Einstellungen ohne Lesen", async () => {
		expect(await mailAnrede({ settings: { anrede: "sie" } })).toBe("sie");
		expect(await mailAnrede({ settings: undefined })).toBe("du");
		expect(getPluginSetting).not.toHaveBeenCalled();
	});
});
