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
import { GdtTopicBinding } from "../../components/GdtTopicBinding/GdtTopicBinding";
import { ModuleFrame, MODULE_STATUS } from "../../components/ModuleFrame";
import {
	getGdtTopicCatalog,
	subscribeToGdtTopicCatalog,
} from "@river-dash/global-data-source/topic_subscription";
import type { TopicInfo } from "@river-dash/global-data-source/global_data_table";
import type { DataOrigin_t } from "../../data/telemetry/types";
import { isStandTelemetryTopic } from "../../data/gdt/nileTelemetryTopics";
import { originLabel } from "../../data/telemetry/originLabel";
import { CHANNEL_VALUE_KIND } from "../../data/telemetry/types";
import {
	listSchemaFields,
	schemaFromDeclaration,
} from "../../data/gdt/gdtBinding";
import type { GdtTopicBinding as GdtTopicBindingConfig } from "../../data/gdt/gdtBinding";
import { formatReceiptAge } from "./toTelemetryReadings";
import {
	addTelemetryTopic,
	parseTelemetrySettings,
	readTelemetrySettings,
	removeTelemetryRow,
	setTelemetryRowVisibility,
	writeTelemetrySettings,
	type TelemetrySettings,
} from "./telemetrySettings";
import { useGdtTelemetryRows } from "./useGdtTelemetryRows";
import styles from "./TelemetryModule.module.css";
import { TELEMETRY_GDT_FIELD_MIME } from "./channelDrag";

interface TelemetryModuleProps {
	origin: DataOrigin_t;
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
		origin,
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
	const [topics, setTopics] = useState<readonly TopicInfo[]>(() =>
		getGdtTopicCatalog(),
	);
	const [channelsOpen, setChannelsOpen] = useState(false);
	const [now, setNow] = useState(Date.now);
	const channelsId = useId();
	const channelsButtonRef = useRef<HTMLButtonElement>(null);
	const channelsPanelRef = useRef<HTMLElement>(null);
	const values = useGdtTelemetryRows(settings.rows);

	useEffect(() => {
		if (settings.autoDiscover === false) return;
		return subscribeToGdtTopicCatalog(setTopics);
	}, [settings.autoDiscover]);
	useEffect(() => {
		if (settings.autoDiscover === false) return;
		setSettings((current) =>
			topics
				.filter(({ name }) => isStandTelemetryTopic(name))
				.reduce(
					(next, topic) =>
						addTelemetryTopic(
							next,
							{
								topicName: topic.name,
								fieldPath: [],
								manualSchema: schemaFromDeclaration(topic.declaration),
								unit: "",
							},
							createId,
						),
					current,
				),
		);
	}, [topics, settings.autoDiscover]);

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
			statusLabel={originLabel(origin)}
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
						const selectedField = listSchemaFields(
							row.binding.manualSchema,
						).find(
							(candidate) =>
								JSON.stringify(candidate.path) ===
								JSON.stringify(row.binding.fieldPath),
						);
						const fieldLabel = selectedField?.label ?? "Value";
						const value =
							field?.status !== "schema-mismatch" && field?.value !== undefined
								? `${field.value}${row.binding.unit ? ` ${row.binding.unit}` : ""}`
								: field?.status === "schema-mismatch"
									? "Schema mismatch"
									: "—";
						return (
							<div
								className={`${styles.row} ${selectedField?.kind === CHANNEL_VALUE_KIND.Number ? styles.draggableRow : ""}`}
								role="row"
								key={row.id}
								title={
									selectedField?.kind === CHANNEL_VALUE_KIND.Number
										? `Drag ${row.binding.topicName} · ${fieldLabel} to a graph`
										: `${row.binding.topicName} · ${fieldLabel}`
								}
								data-no-drag
								draggable={selectedField?.kind === CHANNEL_VALUE_KIND.Number}
								onDragStart={(event) => {
									if (selectedField?.kind !== CHANNEL_VALUE_KIND.Number) return;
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
									{row.binding.topicName} · {fieldLabel}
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
								<GdtTopicBinding
									includeTopic={isStandTelemetryTopic}
									label="Add topic"
									onChange={(binding) => {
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
							<label className={styles.autoDiscoverToggle}>
								<input
									type="checkbox"
									checked={settings.autoDiscover !== false}
									onChange={(event) =>
										setSettings((current) => ({
											...current,
											autoDiscover: event.target.checked,
										}))
									}
								/>
								<span>Auto-discover topics</span>
							</label>
							<div className={styles.channelsList}>
								{settings.rows.length === 0 ? (
									<p className={styles.channelsHint}>
										Choose a declared topic or enter a manual schema. Its scalar
										fields will be added here.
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
											<GdtTopicBinding
												includeTopic={isStandTelemetryTopic}
												label="GDT field"
												binding={row.binding}
												onChange={(binding) => {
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
												aria-label={`Remove ${row.binding.topicName} field`}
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
