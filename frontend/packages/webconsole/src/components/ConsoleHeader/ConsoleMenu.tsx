import { useEffect, useId, useRef, useState } from "react";
import { matchesShiftShortcut } from "./keyboardShortcuts";
import type { LayoutConfiguration } from "../../layout/layoutConfigurations";
import {
	STATUS_BAR_POSITION,
	type StatusBarPosition_t,
} from "../../layout/layoutConstants";
import type { LayoutMessageType_t } from "../../layout/layoutMessageType";
import {
	MODULE_CATALOG,
	type ModuleKind_t,
	type ManagedModule,
} from "../../layout/dashboardLayout";
import { LAYOUT_MESSAGE_TYPE } from "../../layout/layoutMessageType";

const ui = {
	root: "relative z-[2] flex-none text-console-text-primary",
	rootHidden: "absolute top-2 right-2 z-[2] text-console-text-primary",
	trigger:
		"grid h-7 w-8 place-items-center rounded bg-transparent text-inherit cursor-pointer hover:bg-console-raised hover:text-console-accent focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-2",
	panel:
		"absolute left-0 w-[min(310px,calc(100vw-32px))] overflow-y-auto overscroll-contain rounded-lg border border-console-border bg-console-sidebar p-2 text-left text-console-text-primary whitespace-normal shadow-console-overlay max-[480px]:w-[min(310px,calc(100vw-16px))] focus:outline-none",
	panelMaxHeightVisible: "max-h-[calc(100dvh-48px)]",
	panelMaxHeightHidden: "max-h-[calc(100dvh-16px)]",
	panelTop: "top-[calc(100%+6px)]",
	panelBottom: "bottom-[calc(100%+6px)]",
	panelHidden: "top-0 left-auto right-0",
	panelHeading: "flex items-start justify-between gap-2 px-2.5 pt-[9px] pb-3",
	context:
		"mx-2.5 mb-2.5 flex flex-col gap-1 text-console-compact text-console-caution",
	group: "border-t border-console-border px-[3px] py-2",
	groupTitle:
		"mx-[7px] mt-0.5 mb-1.5 block text-[0.63rem] font-bold tracking-[0.08em] text-console-text-muted uppercase",
	error:
		"mt-2 max-w-[min(310px,calc(100vw-32px))] rounded-[5px] border border-console-error bg-console-panel p-2.5 text-console-panel-copy text-console-error",
	item: "flex min-h-9 w-full items-center justify-between gap-2 rounded-[5px] bg-transparent p-2 text-left text-console-emphasis text-console-text-primary cursor-pointer enabled:hover:bg-console-raised focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:text-console-text-muted",
	itemNote: "text-console-menu-item text-console-text-muted",
	smallButton:
		"min-h-[30px] rounded-[5px] border border-console-border bg-console-raised px-[7px] py-[5px] text-console-small text-console-text-primary cursor-pointer enabled:hover:border-console-accent focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:text-console-text-muted",
	moduleAddRow: "flex flex-wrap gap-1.5 p-[5px]",
	savedList: "m-0 list-none px-1 pb-1.5",
	savedItem: "border-t border-console-border px-[3px] py-[7px]",
	savedName: "block wrap-anywhere px-[3px] pb-1.5 text-[0.76rem]",
	hint: "mx-2 my-[7px] mb-0.5 text-console-compact leading-[1.5] text-console-text-muted",
	saveForm: "px-[7px] pt-0.5 pb-2",
	fieldLabel: "mb-1.5 block text-console-menu-item text-console-text-secondary",
	saveRow: "flex gap-1.5",
	nameInput:
		"min-h-[34px] min-w-0 flex-1 rounded-[5px] border border-console-border bg-console-panel px-2 py-1.5 text-[0.75rem] text-console-text-primary focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-2",
	savedActions: "flex flex-wrap gap-[5px]",
	fileInput: "hidden",
	messageSuccess:
		"m-1.5 mx-[7px] wrap-anywhere rounded-[5px] border border-console-border p-2 text-console-small leading-[1.45] text-console-text-secondary",
	messageError:
		"m-1.5 mx-[7px] wrap-anywhere rounded-[5px] border border-console-error p-2 text-console-small leading-[1.45] text-console-error",
} as const;

/**
 * Navigation lives in the horizontal status bar; its panel overlays the canvas.
 * When hidden, the menu remains recoverable with Shift+M.
 */
export interface ConsoleMenuProps {
	isLocked: boolean;
	statusBarVisible: boolean;
	statusBarPosition: StatusBarPosition_t;
	onToggleStatusBar: () => void;
	onSetStatusBarPosition: (position: StatusBarPosition_t) => void;
	isFullscreen: boolean;
	fullscreenSupported: boolean;
	fullscreenError: string;
	onToggleFullscreen: () => void;
	onToggleLock?: () => void;
	onResetLayout?: () => void;
	onOpenConnection?: () => void;
	statusLabel?: string;
	shortcutEnabled?: boolean;
	layoutConfigurations?: LayoutConfiguration[];
	layoutMessage?: { type: LayoutMessageType_t; text: string } | null;
	onSaveConfiguration?: (name: string) => boolean;
	onLoadConfiguration?: (id: string) => boolean;
	onDeleteConfiguration?: (id: string) => void;
	onExportConfiguration?: (id: string) => void;
	onImportConfiguration?: (file: File) => Promise<void>;
	managedModules?: ManagedModule[];
	onAddModule?: (kind: ModuleKind_t) => boolean;
	onRemoveModule?: (id: string) => boolean;
}

/** Renders the ConsoleMenu component. */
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
	onOpenConnection,
	statusLabel,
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
	const canEditLayout = Boolean(onToggleLock);
	const canManageLayouts = Boolean(onSaveConfiguration && onLoadConfiguration);
	const canManageModules = Boolean(onAddModule && onRemoveModule);

	// Shift+M opens the menu even when the status bar is hidden.
	useEffect(() => {
		/** Handles key down. */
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
		/** Handles pointer down. */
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

	/** Run action. */
	function runAction(action: () => void) {
		setIsOpen(false);
		action();
	}

	return (
		<div ref={rootRef} className={statusBarVisible ? ui.root : ui.rootHidden}>
			{statusBarVisible && (
				<button
					ref={buttonRef}
					className={ui.trigger}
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
					className={`${ui.panel} ${statusBarVisible ? ui.panelMaxHeightVisible : ui.panelMaxHeightHidden} ${!statusBarVisible ? ui.panelHidden : statusBarPosition === STATUS_BAR_POSITION.Top ? ui.panelTop : ui.panelBottom}`}
					role="dialog"
					aria-label="Console menu"
					tabIndex={-1}
				>
					<div className={ui.panelHeading}>
						<div>
							<strong className="text-[0.76rem] tracking-[0.06em]">
								NILE CONSOLE
							</strong>
						</div>
						<kbd className="shrink-0 rounded border border-console-border px-1.5 py-1 text-console-detail text-console-text-secondary">
							Shift+M
						</kbd>
					</div>
					{statusLabel && (
						<div className={ui.context}>
							{statusLabel && <span>{statusLabel}</span>}
						</div>
					)}

					<div className={ui.group}>
						<span className={ui.groupTitle}>Dashboard</span>
						{fullscreenError && (
							<p className={ui.error} role="alert">
								{fullscreenError}
							</p>
						)}
						{canEditLayout && (
							<>
								<button
									type="button"
									className={ui.item}
									onClick={() => runAction(onToggleLock!)}
								>
									<span>{isLocked ? "Edit layout" : "Lock layout"}</span>
									<span className={ui.itemNote}>
										{isLocked ? "Locked" : "Editing"}
									</span>
								</button>
								{onResetLayout && (
									<button
										type="button"
										className={ui.item}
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
							className={ui.item}
							disabled={!fullscreenSupported}
							onClick={() => runAction(onToggleFullscreen)}
						>
							{isFullscreen ? "Exit full screen" : "Full screen"}
						</button>
						{onOpenConnection && (
							<button
								type="button"
								className={ui.item}
								onClick={() => runAction(onOpenConnection)}
							>
								Switch live/demo provider
							</button>
						)}
					</div>

					{canManageModules && (
						<div className={ui.group}>
							<span className={ui.groupTitle}>Modules</span>
							<div className={ui.moduleAddRow}>
								{MODULE_CATALOG.map(({ kind, label, limit }) => (
									<button
										key={kind}
										type="button"
										className={`${ui.smallButton} flex-[1_1_120px]`}
										disabled={
											isLocked ||
											managedModules.filter((module) => module.kind === kind)
												.length >= limit
										}
										onClick={() => {
											if (onAddModule?.(kind)) setIsOpen(false);
										}}
									>
										+ {label}
									</button>
								))}
							</div>
							{managedModules.length ? (
								<ul className={ui.savedList} aria-label="Dashboard modules">
									{managedModules.map((module) => (
										<li key={module.id} className={ui.savedItem}>
											<span className={ui.savedName}>{module.label}</span>
											<button
												type="button"
												className={ui.smallButton}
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
								<p className={ui.hint}>No modules. Add one above.</p>
							)}
							{isLocked && (
								<p className={ui.hint}>
									Unlock layout editing to add or remove modules.
								</p>
							)}
						</div>
					)}

					{canManageLayouts && (
						<div className={ui.group}>
							<span className={ui.groupTitle}>Saved layouts</span>
							<form
								className={ui.saveForm}
								onSubmit={(event) => {
									event.preventDefault();
									if (onSaveConfiguration?.(layoutName)) setLayoutName("");
								}}
							>
								<label htmlFor={layoutNameId} className={ui.fieldLabel}>
									Configuration name
								</label>
								<div className={ui.saveRow}>
									<input
										id={layoutNameId}
										className={ui.nameInput}
										value={layoutName}
										maxLength={48}
										onChange={(event) =>
											setLayoutName(event.currentTarget.value)
										}
										placeholder="e.g. Pre-test"
									/>
									<button type="submit" className={ui.smallButton}>
										Save
									</button>
								</div>
							</form>
							{layoutConfigurations.length > 0 ? (
								<ul
									className={ui.savedList}
									aria-label="Saved layout configurations"
								>
									{layoutConfigurations.map((configuration) => (
										<li key={configuration.id} className={ui.savedItem}>
											<span className={ui.savedName} title={configuration.name}>
												{configuration.name}
											</span>
											<div className={ui.savedActions}>
												<button
													type="button"
													className={ui.smallButton}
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
														className={ui.smallButton}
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
														className={ui.smallButton}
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
								<p className={ui.hint}>
									No named layouts yet. The current layout still autosaves.
								</p>
							)}
							{onImportConfiguration && (
								<>
									<input
										ref={fileRef}
										type="file"
										accept=".json,application/json"
										className={ui.fileInput}
										onChange={(event) => {
											const file = event.currentTarget.files?.[0];
											if (file) void onImportConfiguration(file);
											event.currentTarget.value = "";
										}}
									/>
									<button
										type="button"
										className={ui.item}
										onClick={() => fileRef.current?.click()}
									>
										Import layout from JSON…
									</button>
								</>
							)}
							{isLocked && (
								<p className={ui.hint}>
									Unlock layout editing to load a configuration.
								</p>
							)}
							{layoutMessage && (
								<p
									className={
										layoutMessage.type === LAYOUT_MESSAGE_TYPE.Error
											? ui.messageError
											: ui.messageSuccess
									}
									role={
										layoutMessage.type === LAYOUT_MESSAGE_TYPE.Error
											? "alert"
											: "status"
									}
								>
									{layoutMessage.text}
								</p>
							)}
						</div>
					)}

					<div className={ui.group}>
						<span className={ui.groupTitle}>Status bar</span>
						<button
							type="button"
							className={ui.item}
							onClick={() => runAction(onToggleStatusBar)}
						>
							<span>
								{statusBarVisible ? "Hide status bar" : "Show status bar"}
							</span>
							<span className={ui.itemNote}>Shift+S</span>
						</button>
						<button
							type="button"
							className={ui.item}
							aria-pressed={statusBarPosition === STATUS_BAR_POSITION.Top}
							onClick={() =>
								runAction(() => onSetStatusBarPosition(STATUS_BAR_POSITION.Top))
							}
						>
							Dock at top{" "}
							{statusBarPosition === STATUS_BAR_POSITION.Top && (
								<span className={ui.itemNote}>Selected</span>
							)}
						</button>
						<button
							type="button"
							className={ui.item}
							aria-pressed={statusBarPosition === STATUS_BAR_POSITION.Bottom}
							onClick={() =>
								runAction(() =>
									onSetStatusBarPosition(STATUS_BAR_POSITION.Bottom),
								)
							}
						>
							Dock at bottom{" "}
							{statusBarPosition === STATUS_BAR_POSITION.Bottom && (
								<span className={ui.itemNote}>Selected</span>
							)}
						</button>
						<p className={ui.hint}>
							Shift+S restores the bar; Shift+M opens this menu even while
							hidden. Docking is saved; visibility resets on reload.
						</p>
					</div>
				</div>
			)}
		</div>
	);
}
