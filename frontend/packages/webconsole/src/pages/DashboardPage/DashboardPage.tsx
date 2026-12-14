import { useCallback, useEffect, useRef, useState } from "react";
import { ACCESS_ROLE } from "../../auth/accessRole";
import type { StandProvider } from "../../controller/standProvider";
import { DASHBOARD_PROVIDER_KIND } from "../../data/providers/providerReload";
import { StatusBar } from "../../components/StatusBar/StatusBar";
import { ConsoleMenu } from "../../components/ConsoleHeader/ConsoleMenu";
import { matchesShiftShortcut } from "../../components/ConsoleHeader/keyboardShortcuts";
import {
	DashboardCanvas,
	type DashboardCanvasHandle,
	type ManagedModule,
} from "../../components/DashboardCanvas/DashboardCanvas";
import { ViewerAccounts } from "../../auth/components/ViewerAccounts";
import {
	MODULE_CATALOG,
	type ModuleKind_t,
} from "../../layout/dashboardLayout";
import type { StatusBarPosition_t } from "../../layout/layoutConstants";
import { useLayoutConfigurationActions } from "../../layout/useLayoutConfigurationActions";
import { useDashboardFullscreen } from "./useDashboardFullscreen";
import {
	readStatusBarPosition,
	writeStatusBarPosition,
} from "../../layout/layoutConfigurations";

/** Renders the authenticated dashboard and owns its page-level interactions. */
export function DashboardPage({
	provider,
	onSignOut,
	onOpenConnection,
	signingOut,
	signOutError,
}: {
	provider: StandProvider;
	onSignOut: () => void;
	onOpenConnection: () => void;
	signingOut: boolean;
	signOutError: string;
}) {
	const [isLocked, setLayoutLocked] = useState(false);
	const role = provider.role;
	const isOperator = role === ACCESS_ROLE.Operator;
	const [resetSequence, setResetSequence] = useState(0);
	const consoleRef = useRef<HTMLElement>(null);
	const canvasRef = useRef<DashboardCanvasHandle>(null);
	const [managedModules, setManagedModules] = useState<ManagedModule[]>([]);
	const [managingAccounts, setManagingAccounts] = useState(false);
	const [statusBarVisible, setStatusBarVisible] = useState(true);
	const [statusBarPosition, setStatusBarPosition] =
		useState<StatusBarPosition_t>(() => readStatusBarPosition(role));
	/** Updates and persists the selected status bar placement. */
	function changeStatusBarPosition(position: StatusBarPosition_t) {
		setStatusBarPosition(position);
		writeStatusBarPosition(position, role);
	}
	const {
		layoutConfigurations,
		layoutMessage,
		reportLayoutError,
		reportLayoutSuccess,
		handleSaveConfiguration,
		handleLoadConfiguration,
		handleDeleteConfiguration,
		handleExportConfiguration,
		handleImportConfiguration,
	} = useLayoutConfigurationActions({
		role,
		isLocked,
		canvasRef,
		statusBarPosition,
		onStatusBarPositionChange: changeStatusBarPosition,
	});
	const toggleStatusBar = useCallback(
		() => setStatusBarVisible((visible) => !visible),
		[],
	);
	useEffect(() => {
		/** Toggles the status bar for the configured keyboard shortcut. */
		function onKeyDown(event: KeyboardEvent) {
			if (managingAccounts || !matchesShiftShortcut(event, "s")) return;
			event.preventDefault();
			toggleStatusBar();
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [managingAccounts, toggleStatusBar]);
	const {
		isFullscreen,
		fullscreenSupported,
		fullscreenError,
		handleToggleFullscreen,
	} = useDashboardFullscreen(consoleRef);

	/** Adds a module and reports the result through the layout menu. */
	function handleAddModule(kind: ModuleKind_t): boolean {
		try {
			if (isLocked)
				throw new Error("Unlock layout editing before adding modules.");
			const id = canvasRef.current?.addModule(kind);
			if (!id) throw new Error("The dashboard isn't ready to add modules yet.");
			reportLayoutSuccess(
				`Added ${MODULE_CATALOG.find((item) => item.kind === kind)?.label ?? kind}.`,
			);
			return true;
		} catch (error) {
			reportLayoutError(error);
			return false;
		}
	}

	/** Removes a module and reports the result through the layout menu. */
	function handleRemoveModule(id: string): boolean {
		try {
			if (isLocked)
				throw new Error("Unlock layout editing before removing modules.");
			if (!canvasRef.current)
				throw new Error("The dashboard isn't ready to remove modules yet.");
			canvasRef.current.removeModule(id);
			reportLayoutSuccess("Module removed. Use Add module to restore it.");
			return true;
		} catch (error) {
			reportLayoutError(error);
			return false;
		}
	}

	return (
		<main ref={consoleRef} className="console">
			<StatusBar
				position={statusBarPosition}
				visible={statusBarVisible}
				provider={provider.kind}
				controller={provider.controller}
				menu={
					<ConsoleMenu
						statusBarVisible={statusBarVisible}
						statusBarPosition={statusBarPosition}
						onToggleStatusBar={toggleStatusBar}
						onSetStatusBarPosition={changeStatusBarPosition}
						accessRole={role}
						statusLabel={
							provider.kind === DASHBOARD_PROVIDER_KIND.Live ? "Live" : "Demo"
						}
						isLocked={isLocked}
						isFullscreen={isFullscreen}
						fullscreenSupported={fullscreenSupported}
						fullscreenError={fullscreenError}
						onToggleFullscreen={handleToggleFullscreen}
						onToggleLock={() => setLayoutLocked((locked) => !locked)}
						onResetLayout={() => setResetSequence((value) => value + 1)}
						onManageAccounts={
							isOperator ? () => setManagingAccounts(true) : undefined
						}
						onOpenConnection={isOperator ? onOpenConnection : undefined}
						onSignOut={!isOperator ? onSignOut : undefined}
						signingOut={signingOut}
						shortcutEnabled={!managingAccounts}
						managedModules={managedModules}
						onAddModule={handleAddModule}
						onRemoveModule={handleRemoveModule}
						layoutConfigurations={layoutConfigurations}
						layoutMessage={layoutMessage}
						onSaveConfiguration={handleSaveConfiguration}
						onLoadConfiguration={handleLoadConfiguration}
						onDeleteConfiguration={handleDeleteConfiguration}
						onExportConfiguration={handleExportConfiguration}
						onImportConfiguration={handleImportConfiguration}
					/>
				}
			/>
			<DashboardCanvas
				ref={canvasRef}
				isLocked={isLocked}
				resetSequence={resetSequence}
				onModulesChange={setManagedModules}
				controller={provider.controller}
				simulator={provider.simulator}
				eventLog={provider.eventLog}
				dataSource={provider.dataSource}
				layoutScope={role}
				readOnly={!isOperator}
				provider={provider.kind}
			/>
			{fullscreenError && (
				<p className="auth-sign-out-error" role="alert">
					{fullscreenError}
				</p>
			)}
			{signOutError && (
				<p className="auth-sign-out-error" role="alert">
					{signOutError}
				</p>
			)}
			{isOperator && managingAccounts && (
				<ViewerAccounts
					role={role}
					onClose={() => setManagingAccounts(false)}
				/>
			)}
		</main>
	);
}
