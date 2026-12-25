import {
	forwardRef,
	useEffect,
	useId,
	useImperativeHandle,
	useMemo,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import { GdtTopicSelector } from "../../components/GdtTopicSelector/GdtTopicSelector";
import { ModuleFrame, MODULE_STATUS } from "../../components/ModuleFrame";
import { originLabel } from "../../data/telemetry/originLabel";
import { formatReceiptAge } from "./formatReceiptAge";
import { useGdtTelemetryRows } from "./useGdtTelemetryRows";
import { TELEMETRY_GDT_FIELD_MIME } from "./channelDrag";
import type { GdtTopicBinding as GdtTopicBindingConfig } from "../../data/gdt/gdtBinding";
import {
	addTelemetryTopic,
	parseTelemetrySettings,
	readTelemetrySettings,
	removeTelemetryRow,
	setTelemetryRowVisibility,
	writeTelemetrySettings,
	type TelemetrySettings,
} from "./telemetrySettings";
import styles from "./TelemetryModule.module.css";
import type { StandProvider } from "../../controller/standProvider";

interface TelemetryModuleProps {
	provider: StandProvider;
	isAffected?: boolean;
	storageKey?: string;
	title?: string;
	onBindingDragStart?: (binding: GdtTopicBindingConfig) => void;
	onBindingDragEnd?: () => void;
}

export interface TelemetryModuleHandle {
	getSettings: () => TelemetrySettings;
	applySettings: (settings: TelemetrySettings) => void;
}

/** Displays user-configured GDT fields and saves them per telemetry display. */
export const TelemetryModule = forwardRef<
	TelemetryModuleHandle,
	TelemetryModuleProps
>(function TelemetryModule(
	{
		provider,
		isAffected = false,
		storageKey,
		title = "Telemetry overview",
		onBindingDragStart,
		onBindingDragEnd,
	},
	ref,
) {
	const [settings, setSettings] = useState<TelemetrySettings>(() =>
		readTelemetrySettings(storageKey),
	);
	const [channelsOpen, setChannelsOpen] = useState(false);
	const [now, setNow] = useState(Date.now);
	const channelsId = useId();
	const channelsButtonRef = useRef<HTMLButtonElement>(null);
	const channelsPanelRef = useRef<HTMLElement>(null);
	const values = useGdtTelemetryRows(settings.rows, provider.table);

	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(timer);
	}, []);

	useImperativeHandle(
		ref,
		() => ({
			/** Returns settings. */
			getSettings: () => settings,
			/** Handles apply settings. */
			applySettings: (next) => {
				setSettings(parseTelemetrySettings(next));
				setChannelsOpen(false);
			},
		}),
		[settings],
	);

	useEffect(
		() => writeTelemetrySettings(settings, storageKey),
		[settings, storageKey],
	);
	useEffect(() => {
		if (channelsOpen) channelsPanelRef.current?.focus();
	}, [channelsOpen]);

	const visibleRows = useMemo(
		() => settings.rows.filter((row) => row.visible),
		[settings.rows],
	);

	/** Creates id. */
	function createId() {
		return typeof crypto !== "undefined" && "randomUUID" in crypto
			? crypto.randomUUID()
			: `telemetry-${Date.now()}-${Math.random().toString(16).slice(2)}`;
	}

	return (
		<ModuleFrame
			title={title}
			status={MODULE_STATUS.Idle}
			statusLabel={originLabel(provider.origin)}
			actions={
				<button
					ref={channelsButtonRef}
					className={styles.channelsTrigger}
					type="button"
					aria-expanded={channelsOpen}
					aria-controls={channelsId}
					onClick={() => setChannelsOpen((open) => !open)}
				>
					{channelsOpen ? "Close" : "Channels"}
				</button>
			}
			className={isAffected ? "affected-module" : ""}
		>
			<div className={styles.telemetry}>
				<div
					className={styles.table}
					role="table"
					aria-label="Telemetry values"
				>
					<div className={`${styles.row} ${styles.tableHead}`} role="row">
						<span role="columnheader">CHANNEL</span>
						<span role="columnheader">VALUE</span>
						<span
							role="columnheader"
							title="Time since this browser received the latest reading"
						>
							AGE
						</span>
					</div>
					{visibleRows.map((row) => {
						const field = values[row.id];
						const value =
							field?.value !== undefined
								? `${field.value}${row.binding.unit ? ` ${row.binding.unit}` : ""}`
								: "—";
						return (
							<div
								className={`${styles.row} ${typeof field?.value === "number" ? styles.draggableRow : ""}`}
								role="row"
								key={row.id}
								title={
									typeof field?.value === "number"
										? `Drag ${row.binding.topic_alias} to a graph`
										: row.binding.topic_alias
								}
								data-no-drag
								draggable={typeof field?.value === "number"}
								onDragStart={(event) => {
									if (typeof field?.value !== "number") return;
									event.dataTransfer.setData(
										TELEMETRY_GDT_FIELD_MIME,
										JSON.stringify(row.binding),
									);
									event.dataTransfer.effectAllowed = "copy";
									onBindingDragStart?.(row.binding);
								}}
								onDragEnd={onBindingDragEnd}
							>
								<span className={styles.channel} role="cell">
									{row.binding.topic_alias}
								</span>
								<span className={styles.value} role="cell">
									{value}
								</span>
								<span role="cell">
									{field?.receivedAtMs !== undefined
										? formatReceiptAge(field.receivedAtMs, now)
										: "—"}
								</span>
							</div>
						);
					})}
					{visibleRows.length === 0 && (
						<div className={styles.empty} role="row">
							<span role="cell">
								No telemetry fields selected. Open Channels to add topics.
							</span>
						</div>
					)}
				</div>

				{channelsOpen &&
					createPortal(
						<aside
							ref={channelsPanelRef}
							tabIndex={-1}
							id={channelsId}
							className={styles.channelsPanel}
							aria-label="Telemetry field selection"
							onKeyDown={(event) => {
								if (event.key === "Escape") {
									event.stopPropagation();
									setChannelsOpen(false);
									channelsButtonRef.current?.focus();
								}
							}}
						>
							<div className={styles.channelsHeading}>
								<strong>Telemetry fields</strong>
								<button
									type="button"
									aria-label="Close telemetry channel settings"
									onClick={() => setChannelsOpen(false)}
								>
									×
								</button>
							</div>
							<div className={styles.channelsActions}>
								<GdtTopicSelector
									table={provider.table}
									binding={undefined}
									setBinding={(binding) => {
										if (binding)
											setSettings((current) =>
												addTelemetryTopic(current, binding, createId),
											);
									}}
								/>
								<button
									type="button"
									disabled={!settings.rows.length}
									onClick={() =>
										setSettings((current) => ({ ...current, rows: [] }))
									}
								>
									Clear list
								</button>
							</div>
							<div className={styles.channelsList}>
								{settings.rows.length === 0 ? (
									<p className={styles.channelsHint}>
										Choose a topic already present in the selected provider. Its
										whole-topic value will be displayed here.
									</p>
								) : (
									settings.rows.map((row) => (
										<div
											className={styles.channelsOption}
											key={row.id}
											role="group"
											aria-label="Telemetry field"
										>
											<input
												type="checkbox"
												checked={row.visible}
												onChange={(event) =>
													setSettings((current) =>
														setTelemetryRowVisibility(
															current,
															row.id,
															event.target.checked,
														),
													)
												}
											/>
											<GdtTopicSelector
												table={provider.table}
												binding={row.binding}
												setBinding={(binding) => {
													if (!binding) return;
													setSettings((current) => ({
														...current,
														rows: current.rows.map((item) =>
															item.id === row.id ? { ...item, binding } : item,
														),
													}));
												}}
											/>
											<button
												type="button"
												aria-label={`Remove ${row.binding.topic_alias} field`}
												onClick={(event) => {
													event.preventDefault();
													setSettings((current) =>
														removeTelemetryRow(current, row.id),
													);
												}}
											>
												×
											</button>
										</div>
									))
								)}
							</div>
						</aside>,
						document.body,
					)}
			</div>
		</ModuleFrame>
	);
});
