import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { matchesShiftShortcut } from "./keyboardShortcuts";
import styles from "./ConsoleMenu.module.css";
import type { LayoutConfiguration, StatusBarPosition } from "../../layout/layoutConfigurations";
import { MODULE_CATALOG, type ModuleKind, type ManagedModule } from "../../layout/dashboardLayout";

/**
 * Navigation lives in the horizontal status bar; its panel overlays the canvas.
 * When hidden, the menu remains recoverable with Shift+M.
 */
export interface ConsoleMenuProps {
	isLocked: boolean;
	statusBarVisible: boolean;
	statusBarPosition: StatusBarPosition;
	onToggleStatusBar: () => void;
	onSetStatusBarPosition: (position: StatusBarPosition) => void;
	isFullscreen: boolean;
	fullscreenSupported: boolean;
	fullscreenError: string;
	onToggleFullscreen: () => void;
	onToggleLock?: () => void;
	onResetLayout?: () => void;
	onManageAccounts?: () => void;
	onSignOut?: () => void;
	accessRole?: "operator" | "viewer";
	statusLabel?: string;
	providerKind?: "simulation" | "live";
	onSwitchProvider?: () => void;
	onOpenConnection?: () => void;
	connectionDetails?: ReactNode;
	signingOut?: boolean;
	shortcutEnabled?: boolean;
	layoutConfigurations?: LayoutConfiguration[];
	layoutMessage?: { type: "success" | "error"; text: string } | null;
	onSaveConfiguration?: (name: string) => boolean;
	onLoadConfiguration?: (id: string) => boolean;
	onDeleteConfiguration?: (id: string) => void;
	onExportConfiguration?: (id: string) => void;
	onImportConfiguration?: (file: File) => Promise<void>;
	managedModules?: ManagedModule[];
	onAddModule?: (kind: ModuleKind) => boolean;
	onRemoveModule?: (id: string) => boolean;
}

export function ConsoleMenu({
	isLocked,
	statusBarVisible,
	statusBarPosition,
	onToggleStatusBar,
	onSetStatusBarPosition,
	isFullscreen,
	fullscreenSupported,
	fullscreenError,
	onToggleFullscreen,
	onToggleLock,
	onResetLayout,
	onManageAccounts,
	onSignOut,
	accessRole,
	statusLabel,
	providerKind,
	onSwitchProvider,
	onOpenConnection,
	connectionDetails,
	signingOut = false,
	shortcutEnabled = true,
	layoutConfigurations = [],
	layoutMessage,
	onSaveConfiguration,
	onLoadConfiguration,
	onDeleteConfiguration,
	onExportConfiguration,
	onImportConfiguration,
	managedModules = [],
	onAddModule,
	onRemoveModule,
}: ConsoleMenuProps) {
	const [isOpen, setIsOpen] = useState(false);
	const [layoutName, setLayoutName] = useState("");
	const fileRef = useRef<HTMLInputElement>(null);
	const layoutNameId = useId();
	const rootRef = useRef<HTMLDivElement>(null);
	const buttonRef = useRef<HTMLButtonElement>(null);
	const panelRef = useRef<HTMLDivElement>(null);
	const menuId = useId();
	const isViewer = accessRole === "viewer";
	const canEditLayout = Boolean(onToggleLock);
	const canManageLayouts =
		Boolean(onSaveConfiguration && onLoadConfiguration);
	const canManageModules = Boolean(onAddModule && onRemoveModule);

	// Shift+M opens the menu even when the status bar is hidden.
	useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			if (!shortcutEnabled || event.defaultPrevented || event.isComposing)
				return;
			if (event.key === "Escape" && isOpen) {
				setIsOpen(false);
				if (statusBarVisible) buttonRef.current?.focus();
				return; // Do not cancel the browser's Escape/fullscreen behavior.
			}
			if (!matchesShiftShortcut(event, "m")) return;
			event.preventDefault();
			setIsOpen((open) => !open);
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isOpen, statusBarVisible, shortcutEnabled]);

	useEffect(() => {
		if (!isOpen || !shortcutEnabled) return;
		panelRef.current?.focus();
		function onPointerDown(event: PointerEvent) {
			if (
				event.target instanceof Node &&
				!rootRef.current?.contains(event.target)
			) {
				setIsOpen(false);
			}
		}
		document.addEventListener("pointerdown", onPointerDown);
		return () => document.removeEventListener("pointerdown", onPointerDown);
	}, [isOpen, shortcutEnabled]);

	function runAction(action: () => void) {
		setIsOpen(false);
		action();
	}

	return (
		<div
			ref={rootRef}
			className={`${styles.root} ${!statusBarVisible ? styles.hidden : styles[statusBarPosition]}`}
		>
			{statusBarVisible && (
				<button
					ref={buttonRef}
					className={styles.trigger}
					type="button"
					aria-label="Toggle console menu (Shift+M)"
					aria-controls={menuId}
					aria-expanded={isOpen}
					title="Console menu (Shift+M)"
					onClick={() => setIsOpen((open) => !open)}
				>
					<svg
						viewBox="0 0 24 24"
						width="20"
						height="20"
						fill="none"
						stroke="currentColor"
						strokeWidth="2"
						strokeLinecap="round"
						aria-hidden="true"
					>
						{isOpen ? (
							<path d="M5 5l14 14M19 5L5 19" />
						) : (
							<path d="M4 6h16M4 12h16M4 18h16" />
						)}
					</svg>
				</button>
			)}

			{isOpen && shortcutEnabled && (
				<div
					id={menuId}
					ref={panelRef}
					className={styles.panel}
					role="dialog"
					aria-label="Console menu"
					tabIndex={-1}
				>
					<div className={styles.panelHeading}>
						<div>
							<strong>NILE CONSOLE</strong>
						</div>
						<kbd>Shift+M</kbd>
					</div>
					{(accessRole || statusLabel) && (
						<div className={styles.context}>
							{accessRole && (
								<span>{isViewer ? "VIEWER · NO STAND CONTROL" : "LOCAL OPERATOR"}</span>
							)}
							{statusLabel && <span>{statusLabel}</span>}
						</div>
					)}

                    {providerKind && onSwitchProvider && (
                        <div className={styles.group}>
                            <span className={styles.groupTitle}>Data source</span>
                            <button type="button" className={styles.item} onClick={() => runAction(onSwitchProvider)}>
                                <span>{providerKind === "live" ? "Switch to demo mode" : "Switch to live monitoring"}</span>
                                <span className={styles.itemNote}>{providerKind === "live" ? "Live" : "Demo"}</span>
                            </button>
                        </div>
                    )}

					{!isViewer && connectionDetails && (
						<div className={styles.group}>
							<span className={styles.groupTitle}>Stand connection</span>
							{connectionDetails}
							{onOpenConnection && (
								<button type="button" className={styles.item} onClick={() => runAction(onOpenConnection)}>
									<span>Open connection screen</span>
								</button>
							)}
						</div>
					)}

					<div className={styles.group}>
						<span className={styles.groupTitle}>Dashboard</span>
						{fullscreenError && (
							<p className={styles.error} role="alert">
								{fullscreenError}
							</p>
						)}
						{canEditLayout && (
							<>
								<button
									type="button"
									className={styles.item}
									onClick={() => runAction(onToggleLock!)}
								>
									<span>{isLocked ? "Edit layout" : "Lock layout"}</span>
									<span className={styles.itemNote}>
										{isLocked ? "Locked" : "Editing"}
									</span>
								</button>
								{onResetLayout && (
									<button
										type="button"
										className={styles.item}
										disabled={isLocked}
										title={
											isLocked
												? "Unlock the layout to reset it"
												: "Restore the default module arrangement"
										}
										onClick={() => runAction(onResetLayout)}
									>
										Reset layout
									</button>
								)}
							</>
						)}
						<button
							type="button"
							className={styles.item}
							disabled={!fullscreenSupported}
							onClick={() => runAction(onToggleFullscreen)}
						>
							{isFullscreen ? "Exit full screen" : "Full screen"}
						</button>
					</div>

					{canManageModules && (
						<div className={styles.group}>
							<span className={styles.groupTitle}>Modules</span>
                            <div className={styles.moduleAddRow}>
                                {MODULE_CATALOG.map(({ kind, label, limit }) => (
                                    <button
                                        key={kind}
                                        type="button"
                                        className={styles.smallButton}
                                        disabled={isLocked || managedModules.filter(module => module.kind === kind).length >= limit}
                                        onClick={() => {
                                            if (onAddModule?.(kind)) setIsOpen(false);
                                        }}
                                    >
                                        + {label}
                                    </button>
                                ))}
                            </div>
							{managedModules.length ? (
								<ul
									className={styles.savedList}
									aria-label="Dashboard modules"
								>
									{managedModules.map((module) => (
										<li key={module.id} className={styles.savedItem}>
											<span className={styles.savedName}>{module.label}</span>
											<button
												type="button"
												className={styles.smallButton}
												disabled={isLocked}
												aria-label={`Remove ${module.label}`}
												onClick={() => onRemoveModule?.(module.id)}
											>
												Remove
											</button>
										</li>
									))}
								</ul>
							) : (
								<p className={styles.hint}>
									No modules. Add one above.
								</p>
							)}
							{isLocked && (
								<p className={styles.hint}>
									Unlock layout editing to add or remove modules.
								</p>
							)}
						</div>
					)}

					{canManageLayouts && (
						<div className={styles.group}>
							<span className={styles.groupTitle}>Saved layouts</span>
							<form
								className={styles.saveForm}
								onSubmit={(event) => {
									event.preventDefault();
									if (onSaveConfiguration?.(layoutName)) setLayoutName("");
								}}
							>
								<label htmlFor={layoutNameId} className={styles.fieldLabel}>
									Configuration name
								</label>
								<div className={styles.saveRow}>
									<input
										id={layoutNameId}
										className={styles.nameInput}
										value={layoutName}
										maxLength={48}
										onChange={(event) =>
											setLayoutName(event.currentTarget.value)
										}
										placeholder="e.g. Pre-test"
									/>
									<button type="submit" className={styles.smallButton}>
										Save
									</button>
								</div>
							</form>
							{layoutConfigurations.length > 0 ? (
								<ul
									className={styles.savedList}
									aria-label="Saved layout configurations"
								>
									{layoutConfigurations.map((configuration) => (
										<li key={configuration.id} className={styles.savedItem}>
											<span
												className={styles.savedName}
												title={configuration.name}
											>
												{configuration.name}
											</span>
											<div className={styles.savedActions}>
												<button
													type="button"
													className={styles.smallButton}
													disabled={isLocked}
													title={
														isLocked
															? "Unlock layout editing before loading"
															: `Load ${configuration.name}`
													}
													onClick={() => {
														if (onLoadConfiguration?.(configuration.id))
															setIsOpen(false);
													}}
												>
													Load
												</button>
												{onExportConfiguration && (
													<button
														type="button"
														className={styles.smallButton}
														onClick={() =>
															onExportConfiguration(configuration.id)
														}
														title={`Export ${configuration.name} as JSON`}
													>
														Export
													</button>
												)}
												{onDeleteConfiguration && (
													<button
														type="button"
														className={styles.smallButton}
														onClick={() =>
															onDeleteConfiguration(configuration.id)
														}
														title={`Delete ${configuration.name}`}
													>
														Delete
													</button>
												)}
											</div>
										</li>
									))}
								</ul>
							) : (
								<p className={styles.hint}>
									No named layouts yet. The current layout still autosaves.
								</p>
							)}
							{onImportConfiguration && (
								<>
									<input
										ref={fileRef}
										type="file"
										accept=".json,application/json"
										className={styles.fileInput}
										onChange={(event) => {
											const file = event.currentTarget.files?.[0];
											if (file) void onImportConfiguration(file);
											event.currentTarget.value = "";
										}}
									/>
									<button
										type="button"
										className={styles.item}
										onClick={() => fileRef.current?.click()}
									>
										Import layout from JSON…
									</button>
								</>
							)}
							{isLocked && (
								<p className={styles.hint}>
									Unlock layout editing to load a configuration.
								</p>
							)}
							{layoutMessage && (
								<p
									className={
										layoutMessage.type === "error"
											? styles.messageError
											: styles.messageSuccess
									}
									role={layoutMessage.type === "error" ? "alert" : "status"}
								>
									{layoutMessage.text}
								</p>
							)}
						</div>
					)}

					{((onManageAccounts && !isViewer) || onSignOut) && (
						<div className={styles.group}>
							<span className={styles.groupTitle}>Account & access</span>
							{onManageAccounts && !isViewer && (
								<button
									type="button"
									className={styles.item}
									onClick={() => runAction(onManageAccounts)}
								>
									Viewer management
								</button>
							)}
							{onSignOut && (
								<button
									type="button"
									className={styles.item}
									disabled={signingOut}
									onClick={() => runAction(onSignOut)}
								>
									{signingOut ? "Signing out…" : "Sign out"}
								</button>
							)}
						</div>
					)}

					<div className={styles.group}>
						<span className={styles.groupTitle}>Status bar</span>
						<button
							type="button"
							className={styles.item}
							onClick={() => runAction(onToggleStatusBar)}
						>
							<span>
								{statusBarVisible ? "Hide status bar" : "Show status bar"}
							</span>
							<span className={styles.itemNote}>Shift+S</span>
						</button>
						<button
							type="button"
							className={styles.item}
							aria-pressed={statusBarPosition === "top"}
							onClick={() => runAction(() => onSetStatusBarPosition("top"))}
						>
							Dock at top{" "}
							{statusBarPosition === "top" && (
								<span className={styles.itemNote}>Selected</span>
							)}
						</button>
						<button
							type="button"
							className={styles.item}
							aria-pressed={statusBarPosition === "bottom"}
							onClick={() => runAction(() => onSetStatusBarPosition("bottom"))}
						>
							Dock at bottom{" "}
							{statusBarPosition === "bottom" && (
								<span className={styles.itemNote}>Selected</span>
							)}
						</button>
						<p className={styles.hint}>
							Shift+S restores the bar; Shift+M opens this menu even while
							hidden. Docking is saved; visibility resets on reload.
						</p>
					</div>
				</div>
			)}
		</div>
	);
}
