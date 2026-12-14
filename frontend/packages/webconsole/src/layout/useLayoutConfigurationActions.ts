import { useState, type RefObject } from "react";
import type { AccessRole_t } from "../auth/accessRole";
import type { DashboardCanvasHandle } from "../components/DashboardCanvas/DashboardCanvas";
import {
	MAX_LAYOUT_IMPORT_BYTES,
	addLayoutConfiguration,
	parseImportedLayoutConfiguration,
	readLayoutConfigurations,
	serializeLayoutConfiguration,
	writeLayoutConfigurations,
} from "./layoutConfigurations";
import { LAYOUT_IMPORT_SIZE_LABEL } from "./layoutConstants";
import {
	LAYOUT_MESSAGE_TYPE,
	type LayoutMessageType_t,
} from "./layoutMessageType";
import type { StatusBarPosition_t } from "./layoutConstants";

const EXPORTED_LAYOUT_URL_REVOKE_DELAY_MS = 1000;

interface UseLayoutConfigurationActionsOptions {
	role: AccessRole_t;
	isLocked: boolean;
	canvasRef: RefObject<DashboardCanvasHandle | null>;
	statusBarPosition: StatusBarPosition_t;
	onStatusBarPositionChange: (position: StatusBarPosition_t) => void;
}

/** Owns named-layout state and persistence actions for the dashboard page. */
export function useLayoutConfigurationActions({
	role,
	isLocked,
	canvasRef,
	statusBarPosition,
	onStatusBarPositionChange,
}: UseLayoutConfigurationActionsOptions) {
	const [layoutConfigurations, setLayoutConfigurations] = useState(() =>
		readLayoutConfigurations(role),
	);
	const [layoutMessage, setLayoutMessage] = useState<{
		type: LayoutMessageType_t;
		text: string;
	} | null>(null);

	/** Displays an operation error using the existing layout status message. */
	function reportLayoutError(error: unknown) {
		setLayoutMessage({
			type: LAYOUT_MESSAGE_TYPE.Error,
			text: error instanceof Error ? error.message : "Layout operation failed.",
		});
	}

	/** Displays a successful layout or module operation message. */
	function reportLayoutSuccess(text: string) {
		setLayoutMessage({ type: LAYOUT_MESSAGE_TYPE.Success, text });
	}

	/** Saves the current dashboard and status bar placement as a named layout. */
	function handleSaveConfiguration(name: string): boolean {
		try {
			const snapshot = canvasRef.current?.getLayoutSnapshot();
			if (!snapshot)
				throw new Error("The dashboard isn't ready to save a layout yet.");
			const updated = addLayoutConfiguration(
				readLayoutConfigurations(role),
				name,
				{ ...snapshot, statusBarPosition },
			);
			writeLayoutConfigurations(updated, role);
			setLayoutConfigurations(updated);
			setLayoutMessage({
				type: LAYOUT_MESSAGE_TYPE.Success,
				text: `Saved “${updated[updated.length - 1].name}”.`,
			});
			return true;
		} catch (error) {
			reportLayoutError(error);
			return false;
		}
	}

	/** Loads a saved layout unless editing is locked or its data is unavailable. */
	function handleLoadConfiguration(id: string): boolean {
		try {
			if (isLocked)
				throw new Error(
					"Unlock layout editing before loading a configuration.",
				);
			const configuration = readLayoutConfigurations(role).find(
				(item) => item.id === id,
			);
			if (!configuration)
				throw new Error("That saved layout could not be found.");
			if (!canvasRef.current)
				throw new Error("The dashboard isn't ready to load a layout yet.");
			canvasRef.current.applyLayoutSnapshot(configuration.snapshot);
			if (configuration.snapshot.statusBarPosition !== undefined)
				onStatusBarPositionChange(configuration.snapshot.statusBarPosition);
			setLayoutMessage({
				type: LAYOUT_MESSAGE_TYPE.Success,
				text: `Loaded “${configuration.name}”.`,
			});
			return true;
		} catch (error) {
			reportLayoutError(error);
			return false;
		}
	}

	/** Deletes a saved layout after the existing browser confirmation. */
	function handleDeleteConfiguration(id: string): void {
		const current = readLayoutConfigurations(role);
		const configuration = current.find((item) => item.id === id);
		if (
			!configuration ||
			!window.confirm(`Delete saved layout “${configuration.name}”?`)
		)
			return;
		try {
			const updated = current.filter((item) => item.id !== id);
			writeLayoutConfigurations(updated, role);
			setLayoutConfigurations(updated);
			setLayoutMessage({
				type: LAYOUT_MESSAGE_TYPE.Success,
				text: `Deleted “${configuration.name}”.`,
			});
		} catch (error) {
			reportLayoutError(error);
		}
	}

	/** Downloads the selected saved layout as a JSON file. */
	function handleExportConfiguration(id: string): void {
		const configuration = layoutConfigurations.find((item) => item.id === id);
		if (!configuration) {
			reportLayoutError(new Error("That saved layout could not be found."));
			return;
		}
		const data = new Blob([serializeLayoutConfiguration(configuration)], {
			type: "application/json",
		});
		const url = URL.createObjectURL(data);
		const link = document.createElement("a");
		link.href = url;
		link.download = `river-dash-layout-${
			configuration.name
				.toLowerCase()
				.replace(/[^a-z0-9]+/g, "-")
				.replace(/^-|-$/g, "") || "saved"
		}.json`;
		link.click();
		window.setTimeout(
			() => URL.revokeObjectURL(url),
			EXPORTED_LAYOUT_URL_REVOKE_DELAY_MS,
		);
	}

	/** Imports a bounded JSON layout into the saved configuration list. */
	async function handleImportConfiguration(file: File): Promise<void> {
		try {
			if (file.size > MAX_LAYOUT_IMPORT_BYTES)
				throw new Error(`Layout file exceeds ${LAYOUT_IMPORT_SIZE_LABEL}.`);
			const { name, snapshot } = parseImportedLayoutConfiguration(
				await file.text(),
			);
			const updated = addLayoutConfiguration(
				readLayoutConfigurations(role),
				name,
				snapshot,
			);
			writeLayoutConfigurations(updated, role);
			setLayoutConfigurations(updated);
			setLayoutMessage({
				type: LAYOUT_MESSAGE_TYPE.Success,
				text: `Imported “${name}”. Select Load to use it.`,
			});
		} catch (error) {
			reportLayoutError(error);
		}
	}

	return {
		layoutConfigurations,
		layoutMessage,
		reportLayoutError,
		reportLayoutSuccess,
		handleSaveConfiguration,
		handleLoadConfiguration,
		handleDeleteConfiguration,
		handleExportConfiguration,
		handleImportConfiguration,
	};
}
