import { useCallback, useEffect, useRef, useState } from "react";
import { authEvents, getAccess, SESSION_EXPIRED_EVENT, signInViewer, signOut, type AccessRole, type Credentials } from "./auth/authApi";
import { createGdtStandController } from "./controller/gdtStandController";
import { GdtDemoStand } from "./controller/GdtDemoStand";
import { OperatorEventLog } from "./controller/OperatorEventLog";
import type { UIController } from "./controller/UIController";
import type { StandSimulator } from "./controller/MockStand";
import { createDashboardDataSource } from "./data/dashboardDataSource";
import { createDemoGdtProvider } from "./data/demoGdtProvider";
import { createCommunicationLog } from "./data/communicationLogSource";
import type { DashboardDataSource } from "./data/types";
import { consumeProviderAfterReload, requestProviderAfterReload, type DashboardProviderKind } from "./data/providerReload";
import { GDT, setGlobalTransport, createDefaultTransport } from "@river-dash/global-data-source";
import { TransportNothing } from "@river-dash/global-data-source/network_stream";
import { StandConnectionPage } from "./pages/StandConnectionPage/StandConnectionPage";
import { statusSource } from "./components/StatusBar/statusSource";
import { StatusBar } from "./components/StatusBar/StatusBar";
import { ConsoleMenu } from "./components/ConsoleHeader/ConsoleMenu";
import { matchesShiftShortcut } from "./components/ConsoleHeader/keyboardShortcuts";
import {
	DashboardCanvas,
	type DashboardCanvasHandle,
	type ManagedModule,
} from "./components/DashboardCanvas/DashboardCanvas";
import {
	MAX_LAYOUT_IMPORT_BYTES,
	addLayoutConfiguration,
	parseImportedLayoutConfiguration,
	readLayoutConfigurations,
	readStatusBarPosition,
	serializeLayoutConfiguration,
	writeLayoutConfigurations,
	writeStatusBarPosition,
	type StatusBarPosition,
} from "./layout/layoutConfigurations";
import { LoginPage } from "./pages/LoginPage/LoginPage";
import { ViewerAccounts } from "./components/ViewerAccounts/ViewerAccounts";
import { MODULE_CATALOG, type ModuleKind } from "./layout/dashboardLayout";
import "./App.css";

type ProviderSelection = {
	kind: "live" | "demo";
	dataSource: DashboardDataSource;
	controller: UIController;
	simulator?: StandSimulator;
	eventLog: OperatorEventLog;
	dispose?: () => void;
};

function DashboardPage({ role, provider, onSignOut, onOpenConnection, signingOut, signOutError }: { role: AccessRole; provider: ProviderSelection; onSignOut: () => void; onOpenConnection: () => void; signingOut: boolean; signOutError: string }) {
	const [isLocked, setLayoutLocked] = useState(false);
	const isOperator = role === "operator";
	const [resetSequence, setResetSequence] = useState(0);
	const consoleRef = useRef<HTMLElement>(null);
	const canvasRef = useRef<DashboardCanvasHandle>(null);
	const [managedModules, setManagedModules] = useState<ManagedModule[]>([]);
	const [layoutConfigurations, setLayoutConfigurations] = useState(
		() => readLayoutConfigurations(role),
	);
	const [layoutMessage, setLayoutMessage] = useState<{
		type: "success" | "error";
		text: string;
	} | null>(null);
	const [isFullscreen, setIsFullscreen] = useState(false);
	const [fullscreenError, setFullscreenError] = useState("");
	const [managingAccounts, setManagingAccounts] = useState(false);
	const [statusBarVisible, setStatusBarVisible] = useState(true);
	const [statusBarPosition, setStatusBarPosition] = useState<StatusBarPosition>(() => readStatusBarPosition(role));
	function changeStatusBarPosition(position: StatusBarPosition) {
		setStatusBarPosition(position);
		writeStatusBarPosition(position, role);
	}
	const toggleStatusBar = useCallback(() => setStatusBarVisible((visible) => !visible), []);
	useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			if (managingAccounts || !matchesShiftShortcut(event, "s")) return;
			event.preventDefault();
			toggleStatusBar();
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [managingAccounts, toggleStatusBar]);
	const fullscreenSupported =
		typeof document.documentElement.requestFullscreen === "function" &&
		typeof document.exitFullscreen === "function";

	// Escape and browser controls can exit fullscreen without using our button.
	useEffect(() => {
		const syncFullscreen = () => {
			setIsFullscreen(document.fullscreenElement === consoleRef.current);
			setFullscreenError("");
		};
		document.addEventListener("fullscreenchange", syncFullscreen);
		syncFullscreen();
		return () =>
			document.removeEventListener("fullscreenchange", syncFullscreen);
	}, []);

	async function handleToggleFullscreen() {
		const element = consoleRef.current;
		if (!element || !fullscreenSupported) return;
		setFullscreenError("");
		try {
			if (document.fullscreenElement === element) {
				await document.exitFullscreen();
			} else if (!document.fullscreenElement) {
				await element.requestFullscreen();
			} else {
				// Do not take over fullscreen belonging to another element.
				setFullscreenError("Another element is already in fullscreen mode.");
			}
		} catch {
			setFullscreenError(
				"Fullscreen is unavailable. Check your browser permissions.",
			);
		}
	}

	function reportLayoutError(error: unknown) {
		setLayoutMessage({
			type: "error",
			text: error instanceof Error ? error.message : "Layout operation failed.",
		});
	}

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
				type: "success",
				text: `Saved “${updated[updated.length - 1].name}”.`,
			});
			return true;
		} catch (error) {
			reportLayoutError(error);
			return false;
		}
	}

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
			if (configuration.snapshot.statusBarPosition !== undefined) {
				changeStatusBarPosition(configuration.snapshot.statusBarPosition);
			}
			setLayoutMessage({
				type: "success",
				text: `Loaded “${configuration.name}”.`,
			});
			return true;
		} catch (error) {
			reportLayoutError(error);
			return false;
		}
	}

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
				type: "success",
				text: `Deleted “${configuration.name}”.`,
			});
		} catch (error) {
			reportLayoutError(error);
		}
	}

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
		window.setTimeout(() => URL.revokeObjectURL(url), 1000);
	}

	async function handleImportConfiguration(file: File): Promise<void> {
		try {
			if (file.size > MAX_LAYOUT_IMPORT_BYTES)
				throw new Error("Layout file exceeds 128 KB.");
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
				type: "success",
				text: `Imported “${name}”. Select Load to use it.`,
			});
		} catch (error) {
			reportLayoutError(error);
		}
	}

	function handleAddModule(kind: ModuleKind): boolean {
		try {
			if (isLocked) throw new Error("Unlock layout editing before adding modules.");
			const id = canvasRef.current?.addModule(kind);
			if (!id) throw new Error("The dashboard isn't ready to add modules yet.");
			setLayoutMessage({ type: "success", text: `Added ${MODULE_CATALOG.find(item => item.kind === kind)?.label ?? kind}.` });
			return true;
		} catch (error) {
			reportLayoutError(error);
			return false;
		}
	}

	function handleRemoveModule(id: string): boolean {
		try {
			if (isLocked) throw new Error("Unlock layout editing before removing modules.");
			if (!canvasRef.current) throw new Error("The dashboard isn't ready to remove modules yet.");
			canvasRef.current.removeModule(id);
			setLayoutMessage({ type: "success", text: "Module removed. Use Add module to restore it." });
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
				menu={
					<ConsoleMenu
						statusBarVisible={statusBarVisible}
						statusBarPosition={statusBarPosition}
						onToggleStatusBar={toggleStatusBar}
						onSetStatusBarPosition={changeStatusBarPosition}
						accessRole={role}
						statusLabel={provider.kind === "live" ? "Live" : "Demo"}
						isLocked={isLocked}
						isFullscreen={isFullscreen}
						fullscreenSupported={fullscreenSupported}
						fullscreenError={fullscreenError}
						onToggleFullscreen={handleToggleFullscreen}
						onToggleLock={() => setLayoutLocked((locked) => !locked)}
						onResetLayout={() => setResetSequence((value) => value + 1)}
						onManageAccounts={isOperator ? () => setManagingAccounts(true) : undefined}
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
			{fullscreenError && <p className="auth-sign-out-error" role="alert">{fullscreenError}</p>}
			{signOutError && <p className="auth-sign-out-error" role="alert">{signOutError}</p>}
			{isOperator && managingAccounts && <ViewerAccounts role={role} onClose={() => setManagingAccounts(false)} />}
		</main>
	);
}

type AuthStatus = "checking" | "unavailable" | "unauthenticated" | AccessRole;
function App() {
	const [authStatus, setAuthStatus] = useState<AuthStatus>("checking");
	const [authNotice, setAuthNotice] = useState("");
	const [signingOut, setSigningOut] = useState(false);
	const [signOutError, setSignOutError] = useState("");
	const [provider, setProvider] = useState<ProviderSelection>();
	useEffect(() => () => provider?.dispose?.(), [provider]);
	const refreshAccess = useCallback(async (expired = false) => {
		try { const role = await getAccess(); setAuthStatus(role ?? "unauthenticated"); setAuthNotice(role ? "" : expired ? "Your viewer session expired. Sign in again." : ""); }
		catch (error) { setAuthNotice(error instanceof Error ? error.message : "Could not verify console access."); setAuthStatus("unavailable"); }
	}, []);
	useEffect(() => {
		let active = true;
		getAccess().then((role) => {
			if (!active) return;
			setAuthStatus(role ?? "unauthenticated");
			setAuthNotice("");
		}).catch((error: unknown) => {
			if (!active) return;
			setAuthNotice(error instanceof Error ? error.message : "Could not verify console access.");
			setAuthStatus("unavailable");
		});
		return () => { active = false; };
	}, []);
	useEffect(() => {
		const onExpired = () => { setAuthStatus("checking"); void refreshAccess(true); };
		authEvents.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
		return () => authEvents.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
	}, [refreshAccess]);
	async function handleSignIn(credentials: Credentials) { await signInViewer(credentials); setAuthNotice(""); setAuthStatus("viewer"); }
	async function handleRetryAccess() { setAuthStatus("checking"); await refreshAccess(); }
	async function handleSignOut() { if (signingOut || authStatus !== "viewer") return; setSigningOut(true); setSignOutError(""); try { await signOut(); setProvider(undefined); setAuthStatus("unauthenticated"); } catch (error) { setSignOutError(error instanceof Error ? error.message : "Sign out failed. Please try again."); } finally { setSigningOut(false); } }
	const initializeProvider = useCallback((kind: DashboardProviderKind) => {
		provider?.dispose?.();
		if (kind === "live") {
			setGlobalTransport(createDefaultTransport());
			const eventLog = new OperatorEventLog();
			const controller = createGdtStandController(GDT, eventLog);
			const communicationLog = createCommunicationLog(GDT, eventLog, statusSource);
			setProvider({ kind, dataSource: createDashboardDataSource(GDT), controller, simulator: undefined, eventLog, dispose: () => { communicationLog.dispose(); controller.dispose(); } });
		} else {
			setGlobalTransport(new TransportNothing());
			const demo = createDemoGdtProvider(GDT);
			const eventLog = new OperatorEventLog();
			const controller = createGdtStandController(GDT, eventLog, "demo");
			const simulator = new GdtDemoStand(GDT);
			setProvider({
				kind,
				dataSource: demo.dataSource,
				controller,
				simulator,
				eventLog,
				dispose: () => { controller.dispose(); simulator.dispose(); demo.dispose(); },
			});
		}
	}, [provider]);
	function reloadIntoProvider(kind: DashboardProviderKind) {
		requestProviderAfterReload(kind);
		const url = new URL(window.location.href);
		if (kind === "demo") url.searchParams.set("experimentalStream", "0");
		else url.searchParams.delete("experimentalStream");
		window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
		window.location.reload();
	}
	useEffect(() => {
		if (authStatus !== "viewer" && authStatus !== "operator") return;
		const requested = consumeProviderAfterReload();
		if (!requested) return;
		const url = new URL(window.location.href);
		url.searchParams.delete("experimentalStream");
		window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
		window.setTimeout(() => initializeProvider(requested), 0);
	}, [authStatus, initializeProvider]);
	if (authStatus === "checking") return <main className="auth-checking" role="status">Checking dashboard access…</main>;
	if (authStatus === "unavailable") return <main className="auth-unavailable"><section className="auth-unavailable-panel" role="alert"><h1>Cannot verify dashboard access</h1><p>{authNotice}</p><button type="button" onClick={() => void handleRetryAccess()}>Retry connection</button></section></main>;
	if (authStatus === "unauthenticated") return <LoginPage onSignIn={handleSignIn} notice={authNotice} />;
	if (!provider) return <StandConnectionPage
		source={statusSource}
		onOpenDashboard={() => reloadIntoProvider("live")}
		onOpenDemo={() => reloadIntoProvider("demo")}
	/>;
	return <DashboardPage key={`${authStatus}-${provider.kind}`} role={authStatus} provider={provider} onSignOut={handleSignOut} onOpenConnection={() => window.location.reload()} signingOut={signingOut} signOutError={signOutError} />;
}

export default App;
