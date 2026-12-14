import { useCallback, useEffect, useRef, useState } from "react";
import {
	authEvents,
	getAccess,
	SESSION_EXPIRED_EVENT,
	signInViewer,
	signOut,
	type Credentials,
} from "./auth/authApi";
import { ACCESS_ROLE, type AccessRole_t } from "../accessRole";
import {
	createStandProvider,
	type StandProvider,
} from "./controller/standProvider";
import {
	consumeProviderAfterReload,
	DASHBOARD_PROVIDER_KIND,
	requestProviderAfterReload,
	resolveStartupProvider,
	type DashboardProviderKind_t,
} from "./data/providerReload";
import { StandConnectionPage } from "./pages/StandConnectionPage/StandConnectionPage";
import { statusSource } from "./data/statusSource";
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
} from "./layout/layoutConfigurations";
import { LoginPage } from "./pages/LoginPage/LoginPage";
import { ViewerAccounts } from "./components/ViewerAccounts/ViewerAccounts";
import { MODULE_CATALOG, type ModuleKind_t } from "./layout/dashboardLayout";
import {
	LAYOUT_IMPORT_SIZE_LABEL,
	type StatusBarPosition_t,
} from "./layout/layoutConstants";
import {
	LAYOUT_MESSAGE_TYPE,
	type LayoutMessageType_t,
} from "./layout/layoutMessageType";
import { AUTH_STATUS, type AuthStatus_t } from "./auth/authStatus";
import "./App.css";

const EXPORTED_LAYOUT_URL_REVOKE_DELAY_MS = 1000;

/** Renders the DashboardPage component. */
function DashboardPage({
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
	const [layoutConfigurations, setLayoutConfigurations] = useState(() =>
		readLayoutConfigurations(role),
	);
	const [layoutMessage, setLayoutMessage] = useState<{
		type: LayoutMessageType_t;
		text: string;
	} | null>(null);
	const [isFullscreen, setIsFullscreen] = useState(false);
	const [fullscreenError, setFullscreenError] = useState("");
	const [managingAccounts, setManagingAccounts] = useState(false);
	const [statusBarVisible, setStatusBarVisible] = useState(true);
	const [statusBarPosition, setStatusBarPosition] =
		useState<StatusBarPosition_t>(() => readStatusBarPosition(role));
	/** Handles change status bar position. */
	function changeStatusBarPosition(position: StatusBarPosition_t) {
		setStatusBarPosition(position);
		writeStatusBarPosition(position, role);
	}
	const toggleStatusBar = useCallback(
		() => setStatusBarVisible((visible) => !visible),
		[],
	);
	useEffect(() => {
		/** Handles key down. */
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
		/** Handles sync fullscreen. */
		const syncFullscreen = () => {
			setIsFullscreen(document.fullscreenElement === consoleRef.current);
			setFullscreenError("");
		};
		document.addEventListener("fullscreenchange", syncFullscreen);
		syncFullscreen();
		return () =>
			document.removeEventListener("fullscreenchange", syncFullscreen);
	}, []);

	/** Handles toggle fullscreen. */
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

	/** Report layout error. */
	function reportLayoutError(error: unknown) {
		setLayoutMessage({
			type: LAYOUT_MESSAGE_TYPE.Error,
			text: error instanceof Error ? error.message : "Layout operation failed.",
		});
	}

	/** Handles save configuration. */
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

	/** Handles load configuration. */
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
				type: LAYOUT_MESSAGE_TYPE.Success,
				text: `Loaded “${configuration.name}”.`,
			});
			return true;
		} catch (error) {
			reportLayoutError(error);
			return false;
		}
	}

	/** Handles delete configuration. */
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

	/** Handles export configuration. */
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

	/** Handles import configuration. */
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

	/** Renders the handleAddModule component. */
	function handleAddModule(kind: ModuleKind_t): boolean {
		try {
			if (isLocked)
				throw new Error("Unlock layout editing before adding modules.");
			const id = canvasRef.current?.addModule(kind);
			if (!id) throw new Error("The dashboard isn't ready to add modules yet.");
			setLayoutMessage({
				type: LAYOUT_MESSAGE_TYPE.Success,
				text: `Added ${MODULE_CATALOG.find((item) => item.kind === kind)?.label ?? kind}.`,
			});
			return true;
		} catch (error) {
			reportLayoutError(error);
			return false;
		}
	}

	/** Renders the handleRemoveModule component. */
	function handleRemoveModule(id: string): boolean {
		try {
			if (isLocked)
				throw new Error("Unlock layout editing before removing modules.");
			if (!canvasRef.current)
				throw new Error("The dashboard isn't ready to remove modules yet.");
			canvasRef.current.removeModule(id);
			setLayoutMessage({
				type: LAYOUT_MESSAGE_TYPE.Success,
				text: "Module removed. Use Add module to restore it.",
			});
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

/** Renders the App component. */
function App() {
	const [authStatus, setAuthStatus] = useState<AuthStatus_t>(
		AUTH_STATUS.Checking,
	);
	const [authNotice, setAuthNotice] = useState("");
	const [signingOut, setSigningOut] = useState(false);
	const [signOutError, setSignOutError] = useState("");
	const refreshAccess = useCallback(async (expired = false) => {
		try {
			const role = await getAccess();
			setAuthStatus(role ?? AUTH_STATUS.Unauthenticated);
			setAuthNotice(
				role
					? ""
					: expired
						? "Your viewer session expired. Sign in again."
						: "",
			);
		} catch (error) {
			setAuthNotice(
				error instanceof Error
					? error.message
					: "Could not verify console access.",
			);
			setAuthStatus(AUTH_STATUS.Unavailable);
		}
	}, []);
	useEffect(() => {
		let active = true;
		getAccess()
			.then((role) => {
				if (!active) return;
				setAuthStatus(role ?? AUTH_STATUS.Unauthenticated);
				setAuthNotice("");
			})
			.catch((error: unknown) => {
				if (!active) return;
				setAuthNotice(
					error instanceof Error
						? error.message
						: "Could not verify console access.",
				);
				setAuthStatus(AUTH_STATUS.Unavailable);
			});
		return () => {
			active = false;
		};
	}, []);
	useEffect(() => {
		/** Handles on expired. */
		/** Handles expired. */
		const onExpired = () => {
			setAuthStatus(AUTH_STATUS.Checking);
			void refreshAccess(true);
		};
		authEvents.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
		return () =>
			authEvents.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
	}, [refreshAccess]);
	/** Handles sign in. */
	async function handleSignIn(credentials: Credentials) {
		await signInViewer(credentials);
		setAuthNotice("");
		setAuthStatus(ACCESS_ROLE.Viewer);
	}
	/** Handles retry access. */
	async function handleRetryAccess() {
		setAuthStatus(AUTH_STATUS.Checking);
		await refreshAccess();
	}
	/** Handles sign out. */
	async function handleSignOut() {
		if (signingOut || authStatus !== ACCESS_ROLE.Viewer) return;
		setSigningOut(true);
		setSignOutError("");
		try {
			await signOut();
			setAuthStatus(AUTH_STATUS.Unauthenticated);
		} catch (error) {
			setSignOutError(
				error instanceof Error
					? error.message
					: "Sign out failed. Please try again.",
			);
		} finally {
			setSigningOut(false);
		}
	}
	if (authStatus === AUTH_STATUS.Checking)
		return (
			<main className="auth-checking" role="status">
				Checking dashboard access…
			</main>
		);
	if (authStatus === AUTH_STATUS.Unavailable)
		return (
			<main className="auth-unavailable">
				<section className="auth-unavailable-panel" role="alert">
					<h1>Cannot verify dashboard access</h1>
					<p>{authNotice}</p>
					<button type="button" onClick={() => void handleRetryAccess()}>
						Retry connection
					</button>
				</section>
			</main>
		);
	if (authStatus === AUTH_STATUS.Unauthenticated)
		return <LoginPage onSignIn={handleSignIn} notice={authNotice} />;
	return (
		<AuthenticatedConsole
			key={authStatus}
			role={authStatus}
			onSignOut={handleSignOut}
			signingOut={signingOut}
			signOutError={signOutError}
		/>
	);
}

/** Handles reload into provider. */
function reloadIntoProvider(kind: DashboardProviderKind_t) {
	requestProviderAfterReload(kind);
	const url = new URL(window.location.href);
	if (kind === DASHBOARD_PROVIDER_KIND.Demo)
		url.searchParams.set("experimentalStream", "0");
	else url.searchParams.delete("experimentalStream");
	window.history.replaceState(
		null,
		"",
		`${url.pathname}${url.search}${url.hash}`,
	);
	window.location.reload();
}

/** Owns one provider for the lifetime of the authenticated role. */
function AuthenticatedConsole({
	role,
	onSignOut,
	signingOut,
	signOutError,
}: {
	role: AccessRole_t;
	onSignOut: () => void;
	signingOut: boolean;
	signOutError: string;
}) {
	const [startup, setStartup] = useState<{
		provider?: StandProvider;
		error?: string;
	}>();
	useEffect(() => {
		let provider: StandProvider | undefined;
		// Defer consuming the one-time selection until StrictMode's effect replay is complete.
		const timer = window.setTimeout(() => {
			try {
				const selection = resolveStartupProvider(
					role,
					consumeProviderAfterReload(),
				);
				if (selection) {
					provider = createStandProvider(selection);
					if (selection.kind === DASHBOARD_PROVIDER_KIND.Demo) {
						// The running demo uses an offline transport; a later reload opens live setup.
						const url = new URL(window.location.href);
						url.searchParams.delete("experimentalStream");
						window.history.replaceState(
							null,
							"",
							`${url.pathname}${url.search}${url.hash}`,
						);
					}
				}
				setStartup({ provider });
			} catch (error) {
				setStartup({
					error:
						error instanceof Error
							? error.message
							: "Could not initialize the dashboard.",
				});
			}
		}, 0);
		return () => {
			window.clearTimeout(timer);
			provider?.dispose();
		};
	}, [role]);

	if (!startup)
		return (
			<main className="auth-checking" role="status">
				Opening dashboard…
			</main>
		);
	if (startup.error)
		return (
			<main className="auth-unavailable">
				<section className="auth-unavailable-panel" role="alert">
					<h1>Cannot open dashboard</h1>
					<p>{startup.error}</p>
					<button type="button" onClick={() => window.location.reload()}>
						Retry
					</button>
				</section>
			</main>
		);
	if (startup.provider)
		return (
			<DashboardPage
				provider={startup.provider}
				onSignOut={onSignOut}
				onOpenConnection={() => window.location.reload()}
				signingOut={signingOut}
				signOutError={signOutError}
			/>
		);
	if (role === ACCESS_ROLE.Operator)
		return (
			<StandConnectionPage
				source={statusSource}
				onOpenDashboard={() => reloadIntoProvider(DASHBOARD_PROVIDER_KIND.Live)}
				onOpenDemo={() => reloadIntoProvider(DASHBOARD_PROVIDER_KIND.Demo)}
			/>
		);
	return (
		<main className="auth-unavailable" role="alert">
			Viewer dashboard is unavailable.
		</main>
	);
}

export default App;
