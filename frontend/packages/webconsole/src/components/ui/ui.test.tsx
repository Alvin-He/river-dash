import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ConsoleButton } from "./ConsoleButton";
import { SettingsPanel } from "./SettingsPanel";

describe("ConsoleButton", () => {
	it("renders a native button with settings styles and forwarded accessibility props", () => {
		const html = renderToStaticMarkup(
			createElement(
				ConsoleButton,
				{
					variant: "settings",
					type: "button",
					disabled: true,
					"aria-label": "Remove trace",
				},
				"×",
			),
		);

		expect(html).toContain('<button type="button"');
		expect(html).toContain('disabled=""');
		expect(html).toContain('aria-label="Remove trace"');
		expect(html).toContain("focus-visible:outline-offset-[-2px]");
	});

	it("uses the module action variant by default", () => {
		const html = renderToStaticMarkup(
			createElement(ConsoleButton, { type: "button" }, "Channels"),
		);

		expect(html).toContain("min-h-[23px]");
		expect(html).toContain("focus-visible:outline-offset-2");
	});
});

describe("SettingsPanel", () => {
	it("renders a labelled non-modal panel, heading, close action, and contained layout", () => {
		const onClose = vi.fn();
		const html = renderToStaticMarkup(
			createElement(
				SettingsPanel,
				{
					id: "telemetry-settings",
					label: "Telemetry field selection",
					title: "Telemetry fields",
					closeLabel: "Close telemetry channel settings",
					width: "narrow",
					overflow: "contained",
					onClose,
				},
				createElement("p", null, "Panel contents"),
			),
		);

		expect(html).toContain('<aside');
		expect(html).toContain('id="telemetry-settings"');
		expect(html).toContain('aria-label="Telemetry field selection"');
		expect(html).toContain("<h2");
		expect(html).toContain("Telemetry fields");
		expect(html).toContain('aria-label="Close telemetry channel settings"');
		expect(html).toContain("w-[min(420px,calc(100vw-32px))]");
		expect(html).toContain("overflow-hidden");
		expect(html).toContain("Panel contents");
		expect(onClose).not.toHaveBeenCalled();
	});
});
