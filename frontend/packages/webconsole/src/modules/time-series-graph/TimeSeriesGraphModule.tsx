import { isStandTelemetryTopic } from "../../data/gdt/nileTelemetryTopics";
import {
	forwardRef,
	useEffect,
	useId,
	useImperativeHandle,
	useMemo,
	useState,
	type Dispatch,
	type SetStateAction,
} from "react";
import { createPortal } from "react-dom";
import { ModuleFrame, MODULE_STATUS } from "../../components/ModuleFrame";
import type { DashboardOrigin_t } from "../../contracts/dashboardProvider";
import { GDT_FIELD_KIND } from "../../data/gdt/gdtFieldTypes";
import { originLabel } from "../../data/telemetry/originLabel";
import { GraphPlot } from "./GraphPlot";
import {
	getGraphScale,
	getLatestSampleTime,
	getManualGraphScale,
	MILLISECONDS_PER_SECOND,
	panYRange,
	pointsInTimeRange,
	zoomYRange,
} from "./graphMath";
import type { AxisRange, GraphScale } from "./graphMath";
import {
	clampNumber,
	defaultChannelSettings,
	getPlottedSeries,
	isPlottedChannel,
	attachGraphChannel,
	DEFAULT_WINDOW_SECONDS,
	GRAPH_PALETTE,
	MAX_OFFSET_SECONDS,
	MAX_SAVED_CHANNELS,
	MAX_WINDOW_SECONDS,
	MIN_WINDOW_SECONDS,
	parseGraphSettings,
	readGraphSettings,
	writeGraphSettings,
} from "./graphSettings";
import type { GraphSettings, ChannelDisplaySettings } from "./graphSettings";
import styles from "./TimeSeriesGraphModule.module.css";
import {
	GRAPH_LINE_STYLE,
	type GraphLineStyle_t,
	type GraphSeries,
} from "./types";
import { TELEMETRY_GDT_FIELD_MIME } from "../telemetry/channelDrag";
import { getGdtTopicCatalog } from "@river-dash/global-data-source/topic_subscription";
import { DataTypes } from "@river-dash/global-data-source/literals";
import { GdtTopicBinding } from "../../components/GdtTopicBinding/GdtTopicBinding";
import { GDT_VALUE_STATUS } from "../../config/gdtEnums";
import type { GdtTopicBinding as GdtTopicBindingConfig } from "../../data/gdt/gdtBinding";
import {
	gdtPathKey,
	gdtChannelIdForBinding,
	listSchemaFields,
	parseGdtTopicBinding,
	schemaFromDeclaration,
} from "../../data/gdt/gdtBinding";
import { useGdtGraphLines } from "./useGdtGraphLines";

const MAX_AUTO_DISCOVERED_LINES = 5;
const LINE_STYLES: { label: string; value: GraphLineStyle_t }[] = [
	{ label: "Solid", value: GRAPH_LINE_STYLE.Solid },
	{ label: "Dashed", value: GRAPH_LINE_STYLE.Dash },
	{ label: "Dotted", value: GRAPH_LINE_STYLE.Dot },
	{ label: "Dash-dot", value: GRAPH_LINE_STYLE.DashDot },
];
const NUMERIC_GDT_TYPES = new Set<string>([
	DataTypes.U16,
	DataTypes.U32,
	DataTypes.U64,
	DataTypes.I16,
	DataTypes.I32,
	DataTypes.I64,
	DataTypes.F32,
	DataTypes.F64,
]);

/** Creates a graph line ID using the browser UUID API when available. */
function createGraphLineId(): string {
	return typeof crypto !== "undefined" && "randomUUID" in crypto
		? crypto.randomUUID()
		: `line-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/** Take one GDT catalog snapshot when a graph is created and save its initial lines. */
function readInitialGraphSettings(storageKey?: string): GraphSettings {
	const catalog = getGdtTopicCatalog();
	const settings = readGraphSettings(undefined, storageKey);
	if (settings.gdtDiscoveryComplete) return settings;
	const existingAutoCount = settings.gdtLines.filter((line) =>
		line.id.startsWith("discovered:"),
	).length;
	const remainingAutoSlots = Math.max(
		0,
		Math.min(
			MAX_AUTO_DISCOVERED_LINES - existingAutoCount,
			MAX_SAVED_CHANNELS - settings.gdtLines.length,
		),
	);
	if (remainingAutoSlots === 0)
		return { ...settings, gdtDiscoveryComplete: true };

	const existingChannels = new Set(
		settings.gdtLines.flatMap((line) =>
			line.binding
				? [gdtChannelIdForBinding(line.binding)].filter(
						(id): id is string => id !== undefined,
					)
				: [],
		),
	);
	const discoveredLines = catalog.flatMap((topic) => {
		if (
			/command.*response|response.*command/i.test(topic.name) ||
			!NUMERIC_GDT_TYPES.has(topic.type)
		)
			return [];
		const manualSchema = schemaFromDeclaration(topic.declaration);
		return [
			{
				id: `discovered:${topic.name}`,
				binding: {
					topicName: topic.name,
					fieldPath: [],
					manualSchema,
					unit: "",
				},
			},
		];
	});

	let additionsCount = 0;
	const additions = discoveredLines.flatMap((line) => {
		const channelId = gdtChannelIdForBinding(line.binding);
		if (
			additionsCount >= remainingAutoSlots ||
			!channelId ||
			existingChannels.has(channelId)
		)
			return [];
		existingChannels.add(channelId);
		additionsCount += 1;
		return [line];
	});
	return {
		...settings,
		gdtDiscoveryComplete: true,
		gdtLines: [...settings.gdtLines, ...additions],
		attachedChannels:
			settings.attachedChannels === null
				? null
				: [
						...new Set([
							...settings.attachedChannels,
							...additions.map((line) => `gdt-line:${line.id}`),
						]),
					],
	};
}

interface TimeSeriesGraphModuleProps {
	origin: DashboardOrigin_t;
	isAffected?: boolean;
	storageKey?: string;
	title?: string;
	draggedGdtBinding?: GdtTopicBindingConfig | null;
	onGdtBindingDragEnd?: () => void;
}

export interface TimeSeriesGraphHandle {
	getSettings: () => GraphSettings;
	applySettings: (settings: GraphSettings) => void;
}

/** A buffered numeric input permits intermediate edits like an empty field or "1". */
function NumberSetting({
	value,
	min,
	max,
	placeholder,
	onCommit,
}: {
	value: number | null;
	min: number;
	max: number;
	placeholder?: string;
	onCommit: (value: number | null) => void;
}) {
	const [draft, setDraft] = useState(value === null ? "" : String(value));
	/** Handles commit. */
	function commit() {
		if (draft.trim() === "" && (value === null || min === 1)) {
			onCommit(null);
			return;
		}
		const parsed = Number(draft);
		if (!draft.trim() || !Number.isFinite(parsed)) {
			setDraft(value === null ? "" : String(value));
			return;
		}
		onCommit(clampNumber(Math.round(parsed), min, max));
	}
	return (
		<input
			type="number"
			min={min}
			max={max}
			step="1"
			placeholder={placeholder}
			value={draft}
			onChange={(event) => setDraft(event.target.value)}
			onBlur={commit}
			onKeyDown={(event) => {
				if (event.key === "Enter") event.currentTarget.blur();
			}}
		/>
	);
}

interface GraphSettingsPanelProps {
	settings: GraphSettings;
	settingsId: string;
	openSettings: () => void;
	latestSampleTime: number | undefined;
	frozenLatest: number | null;
	setFrozenLatest: Dispatch<SetStateAction<number | null>>;
	panX: (fraction: number) => void;
	updateYRange: (transform: (range: AxisRange) => AxisRange) => void;
	applyYLimits: () => void;
	yMinimumDraft: string;
	setYMinimumDraft: (value: string) => void;
	yMaximumDraft: string;
	setYMaximumDraft: (value: string) => void;
	axisError: string;
	setAxisError: (value: string) => void;
	scale: GraphScale;
	autoScale: GraphScale;
	addGdtLine: () => void;
	availableSeries: GraphSeries[];
	changeSettings: (updater: (current: GraphSettings) => GraphSettings) => void;
	gdtSeries: GraphSeries[];
	plotSettings: GraphSettings;
	setChannel: (
		channel: GraphSeries,
		index: number,
		update: Partial<ChannelDisplaySettings>,
	) => void;
	setGdtLineBinding: (
		lineId: string,
		binding: GdtTopicBindingConfig | undefined,
	) => void;
	removeGdtLine: (lineId: string) => void;
	resetView: () => void;
	isStandTelemetryTopic: typeof isStandTelemetryTopic;
}

/** Renders the graph settings controls for time, axes, and traces. */
function GraphSettingsPanel({
	settings,
	settingsId,
	openSettings,
	latestSampleTime,
	frozenLatest,
	setFrozenLatest,
	panX,
	updateYRange,
	applyYLimits,
	yMinimumDraft,
	setYMinimumDraft,
	yMaximumDraft,
	setYMaximumDraft,
	axisError,
	setAxisError,
	scale,
	autoScale,
	addGdtLine,
	availableSeries,
	changeSettings,
	gdtSeries,
	plotSettings,
	setChannel,
	setGdtLineBinding,
	removeGdtLine,
	resetView,
	isStandTelemetryTopic,
}: GraphSettingsPanelProps) {
	return (
		<aside
			id={settingsId}
			className={styles.settingsPanel}
			aria-label="Graph settings"
		>
			<div className={styles.settingsHeading}>
				<strong>Graph settings</strong>
				<button
					type="button"
					onClick={openSettings}
					aria-label="Close graph settings"
				>
					×
				</button>
			</div>
			<fieldset className={styles.settingsGroup}>
				<legend>X-axis & time</legend>
				<label>
					Time window (seconds)
					<NumberSetting
						key={`window-${settings.windowSeconds}`}
						value={settings.windowSeconds}
						min={MIN_WINDOW_SECONDS}
						max={MAX_WINDOW_SECONDS}
						onCommit={(value) => {
							if (value !== null)
								changeSettings((current) => ({
									...current,
									windowSeconds: value,
								}));
						}}
					/>
				</label>
				<label>
					End offset (seconds before newest)
					<NumberSetting
						key={`offset-${settings.endOffsetSeconds}`}
						value={settings.endOffsetSeconds}
						min={0}
						max={MAX_OFFSET_SECONDS}
						onCommit={(value) => {
							if (value !== null)
								changeSettings((current) => ({
									...current,
									endOffsetSeconds: value,
								}));
						}}
					/>
				</label>
				<label>
					X tick interval (seconds, blank = auto)
					<NumberSetting
						key={`ticks-${settings.tickSeconds ?? "auto"}`}
						value={settings.tickSeconds}
						min={1}
						max={MAX_WINDOW_SECONDS}
						placeholder="Auto"
						onCommit={(value) =>
							changeSettings((current) => ({
								...current,
								tickSeconds: value,
							}))
						}
					/>
				</label>
				<div className={styles.buttonRow}>
					<button
						type="button"
						disabled={frozenLatest === null && latestSampleTime === undefined}
						onClick={() =>
							setFrozenLatest((current) =>
								current === null ? (latestSampleTime ?? null) : null,
							)
						}
					>
						{frozenLatest === null ? "Pause X-axis" : "Resume live X-axis"}
					</button>
					<button type="button" onClick={() => panX(0.5)}>
						Earlier
					</button>
					<button type="button" onClick={() => panX(-0.5)}>
						Later
					</button>
				</div>
			</fieldset>
			<fieldset className={styles.settingsGroup}>
				<legend>Y-axis & vertical scroll</legend>
				<div className={styles.buttonRow}>
					<button
						type="button"
						onClick={() => updateYRange((range) => panYRange(range, 0.2))}
					>
						Pan up
					</button>
					<button
						type="button"
						onClick={() => updateYRange((range) => panYRange(range, -0.2))}
					>
						Pan down
					</button>
					<button
						type="button"
						onClick={() => updateYRange((range) => zoomYRange(range, 0.8))}
					>
						Zoom in
					</button>
					<button
						type="button"
						onClick={() => updateYRange((range) => zoomYRange(range, 1.25))}
					>
						Zoom out
					</button>
				</div>
				<form
					className={styles.yForm}
					onSubmit={(event) => {
						event.preventDefault();
						applyYLimits();
					}}
				>
					<label>
						Y minimum
						<input
							type="number"
							step="any"
							value={yMinimumDraft}
							onChange={(event) => setYMinimumDraft(event.target.value)}
						/>
					</label>
					<label>
						Y maximum
						<input
							type="number"
							step="any"
							value={yMaximumDraft}
							onChange={(event) => setYMaximumDraft(event.target.value)}
						/>
					</label>
					<button type="submit">Apply limits</button>
				</form>
				{axisError && (
					<p className={styles.error} role="alert">
						{axisError}
					</p>
				)}
				<button
					type="button"
					onClick={() => {
						setYMinimumDraft(String(scale.minimum));
						setYMaximumDraft(String(scale.maximum));
					}}
				>
					Use current Y limits
				</button>
				<button
					type="button"
					onClick={() => {
						changeSettings((current) => ({
							...current,
							yRange: null,
						}));
						setYMinimumDraft(String(autoScale.minimum));
						setYMaximumDraft(String(autoScale.maximum));
						setAxisError("");
					}}
				>
					Auto-fit Y (include zero)
				</button>
			</fieldset>
			<fieldset className={styles.settingsGroup}>
				<legend>Measurements & traces</legend>
				<div className={styles.buttonRow}>
					<button
						type="button"
						onClick={addGdtLine}
						disabled={settings.gdtLines.length >= MAX_SAVED_CHANNELS}
					>
						Add GDT topic
					</button>
				</div>
				<div className={styles.buttonRow}>
					<button
						type="button"
						onClick={() =>
							changeSettings((current) =>
								availableSeries.reduce(
									(next, entry) =>
										attachGraphChannel(next, availableSeries, entry.channel),
									current,
								),
							)
						}
					>
						Show all
					</button>
					<button
						type="button"
						onClick={() =>
							changeSettings((current) => ({
								...current,
								channels: Object.fromEntries(
									availableSeries.map((entry, index) => [
										entry.channel,
										{
											...defaultChannelSettings(entry, index),
											...current.channels[entry.channel],
											visible: false,
										},
									]),
								),
							}))
						}
					>
						Hide all
					</button>
					<button
						type="button"
						onClick={() =>
							changeSettings((current) => ({
								...current,
								channels: Object.fromEntries(
									availableSeries.map((entry, index) => [
										entry.channel,
										{
											...defaultChannelSettings(entry, index),
											color: GRAPH_PALETTE[index % GRAPH_PALETTE.length],
										},
									]),
								),
							}))
						}
					>
						Restore trace defaults
					</button>
				</div>
				<div className={styles.measurements}>
					{settings.gdtLines.map((line, lineIndex) => {
						const channel = `gdt-line:${line.id}`;
						const boundSeries = gdtSeries.find(
							(entry) => entry.channel === channel,
						);
						const current: GraphSeries = boundSeries ?? {
							channel,
							displayName: "Unconfigured GDT topic",
							unit: line.binding?.unit ?? "",
							color: GRAPH_PALETTE[lineIndex % GRAPH_PALETTE.length],
							points: [],
						};
						const index = lineIndex;
						const style = {
							...defaultChannelSettings(current, index),
							...settings.channels[channel],
						};
						return (
							<div
								key={line.id}
								className={`${styles.measurementRow} ${styles.gdtMeasurementRow}`}
							>
								<label
									className={styles.channelToggle}
									title={boundSeries?.displayName ?? "Choose a GDT field"}
								>
									<input
										type="checkbox"
										checked={
											!!boundSeries && isPlottedChannel(plotSettings, channel)
										}
										disabled={!boundSeries}
										onChange={(event) =>
											event.target.checked
												? changeSettings((previous) =>
														attachGraphChannel(
															previous,
															availableSeries,
															channel,
														),
													)
												: setChannel(current, index, {
														visible: false,
													})
										}
									/>
								</label>
								<div className={styles.gdtTopicCell}>
									<GdtTopicBinding
										includeTopic={isStandTelemetryTopic}
										label="GDT field"
										binding={line.binding}
										numericOnly
										onChange={(binding) => setGdtLineBinding(line.id, binding)}
									/>
								</div>
								<label className={styles.inlineField}>
									Color
									<input
										type="color"
										value={style.color}
										title={`Color for ${boundSeries?.displayName ?? "GDT field"}`}
										onChange={(event) =>
											setChannel(current, index, {
												color: event.target.value,
											})
										}
									/>
								</label>
								<label className={styles.inlineField}>
									Line
									<select
										value={style.lineStyle}
										onChange={(event) =>
											setChannel(current, index, {
												lineStyle: event.target.value as GraphLineStyle_t,
											})
										}
									>
										{LINE_STYLES.map((lineStyle) => (
											<option key={lineStyle.value} value={lineStyle.value}>
												{lineStyle.label}
											</option>
										))}
									</select>
								</label>
								<button
									type="button"
									aria-label={`Remove ${boundSeries?.displayName ?? "GDT line"}`}
									onClick={() => removeGdtLine(line.id)}
								>
									×
								</button>
							</div>
						);
					})}
				</div>
			</fieldset>
			<div className={styles.settingsFooter}>
				<button type="button" onClick={resetView}>
					Reset view
				</button>
			</div>
		</aside>
	);
}

interface GraphChartAreaProps {
	windowSeconds: number;
	frozenLatest: number | null;
	unavailableLines: number;
	mixedUnits: boolean;
	onPanX: (fraction: number) => void;
	onZoomX: (factor: number) => void;
	series: GraphSeries[];
	scale: GraphScale;
	viewStart: number;
	viewEnd: number;
	latestTimestamp: number;
	tickSeconds: number | null;
	onUpdateYRange: (transform: (range: AxisRange) => AxisRange) => void;
}

/** Renders the graph toolbar and plot controls. */
function GraphChartArea({
	windowSeconds,
	frozenLatest,
	unavailableLines,
	mixedUnits,
	onPanX,
	onZoomX,
	series,
	scale,
	viewStart,
	viewEnd,
	latestTimestamp,
	tickSeconds,
	onUpdateYRange,
}: GraphChartAreaProps) {
	return (
		<>
			<div className={styles.toolbar}>
				<span>
					{windowSeconds}s · {frozenLatest === null ? "FOLLOW" : "PAUSED"}
				</span>
				{unavailableLines > 0 && (
					<span title="Historical points remain visible when readings are unavailable">
						{unavailableLines} unavailable
					</span>
				)}
				{mixedUnits && (
					<span title="Selected channels have different units and share a single Y-axis">
						MIXED UNITS
					</span>
				)}
				<div className={styles.graphActions}>
					<button
						type="button"
						title="Pan back in time"
						aria-label="Pan time left"
						onClick={() => onPanX(0.25)}
					>
						←
					</button>
					<button
						type="button"
						title="Pan toward latest time"
						aria-label="Pan time right"
						onClick={() => onPanX(-0.25)}
					>
						→
					</button>
					<button
						type="button"
						title="Zoom into time"
						aria-label="Zoom time in"
						onClick={() => onZoomX(0.8)}
					>
						+
					</button>
					<button
						type="button"
						title="Zoom out of time"
						aria-label="Zoom time out"
						onClick={() => onZoomX(1.25)}
					>
						−
					</button>
				</div>
			</div>
			<div className={styles.plots}>
				<GraphPlot
					series={series}
					scale={scale}
					startTime={viewStart}
					endTime={viewEnd}
					latestTime={latestTimestamp}
					tickSeconds={tickSeconds}
					onVerticalPan={(fraction) =>
						onUpdateYRange((range) => panYRange(range, fraction))
					}
					onVerticalZoom={(factor) =>
						onUpdateYRange((range) => zoomYRange(range, factor))
					}
					onHorizontalPan={onPanX}
					onHorizontalZoom={onZoomX}
				/>
			</div>
		</>
	);
}

export const TimeSeriesGraphModule = forwardRef<
	TimeSeriesGraphHandle,
	TimeSeriesGraphModuleProps
>(function TimeSeriesGraphModule(
	{
		origin,
		isAffected = false,
		storageKey,
		title = "Time series graphs",
		draggedGdtBinding,
		onGdtBindingDragEnd,
	},
	ref,
) {
	const [settings, setSettings] = useState<GraphSettings>(() =>
		readInitialGraphSettings(storageKey),
	);
	const settingsId = useId();
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [dragHover, setDragHover] = useState(false);
	const [frozenLatest, setFrozenLatest] = useState<number | null>(null);
	const [yMinimumDraft, setYMinimumDraft] = useState("");
	const [yMaximumDraft, setYMaximumDraft] = useState("");
	const [axisError, setAxisError] = useState("");
	useImperativeHandle(
		ref,
		() => ({
			/** Returns settings. */
			getSettings: () => settings,
			/** Handles apply settings. */
			applySettings: (next) => {
				setSettings(parseGraphSettings(next));
				setFrozenLatest(null);
				setSettingsOpen(false);
				setAxisError("");
			},
		}),
		[settings],
	);

	useEffect(
		() => writeGraphSettings(settings, undefined, storageKey),
		[settings, storageKey],
	);

	const { series: gdtSeries, statuses: lineStatuses } = useGdtGraphLines(
		settings.gdtLines,
	);
	const availableSeries = gdtSeries;
	const plotSettings = settings;
	const latestSampleTime = getLatestSampleTime(availableSeries);
	const latestTimestamp = latestSampleTime ?? 0;
	const viewEnd =
		(frozenLatest ?? latestTimestamp) -
		settings.endOffsetSeconds * MILLISECONDS_PER_SECOND;
	const viewStart = viewEnd - settings.windowSeconds * MILLISECONDS_PER_SECOND;

	const selectedSeries = useMemo(
		() => getPlottedSeries(availableSeries, plotSettings),
		[availableSeries, plotSettings],
	);
	const unavailableLines = selectedSeries.filter(
		(line) =>
			lineStatuses[line.channel.slice("gdt-line:".length)] !==
			GDT_VALUE_STATUS.Ready,
	).length;
	const acceptsDraggedGdtBinding =
		!!draggedGdtBinding &&
		listSchemaFields(draggedGdtBinding.manualSchema).some(
			(field) =>
				field.kind === GDT_FIELD_KIND.Number &&
				field.pathKey === gdtPathKey(draggedGdtBinding.fieldPath),
		) &&
		settings.gdtLines.length < MAX_SAVED_CHANNELS;
	const showDropGlow = dragHover && acceptsDraggedGdtBinding;

	const visiblePoints = useMemo(
		() =>
			selectedSeries.flatMap((current) =>
				pointsInTimeRange(current.points, viewStart, viewEnd).filter(
					(point) => point.timestamp >= viewStart && point.timestamp <= viewEnd,
				),
			),
		[selectedSeries, viewStart, viewEnd],
	);
	const autoScale = useMemo(
		() => getGraphScale(visiblePoints),
		[visiblePoints],
	);
	const scale = settings.yRange
		? getManualGraphScale(settings.yRange)
		: autoScale;

	const displayedUnits = new Set(selectedSeries.map((current) => current.unit));
	const mixedUnits = displayedUnits.size > 1;

	/** Applies an update to the current graph settings. */
	function changeSettings(updater: (current: GraphSettings) => GraphSettings) {
		setSettings((current) => updater(current));
	}

	/** Updates visibility and display settings for a graph channel. */
	function setChannel(
		channel: GraphSeries,
		index: number,
		update: Partial<ChannelDisplaySettings>,
	) {
		changeSettings((current) => ({
			...current,
			attachedChannels:
				update.visible === true && current.attachedChannels !== null
					? [...new Set([...current.attachedChannels, channel.channel])]
					: current.attachedChannels,
			channels: {
				...current.channels,
				[channel.channel]: {
					...defaultChannelSettings(channel, index),
					...current.channels[channel.channel],
					...update,
				},
			},
		}));
	}

	/** Adds or replaces the GDT binding assigned to a graph line. */
	function setGdtLineBinding(
		lineId: string,
		binding: GdtTopicBindingConfig | undefined,
	) {
		const channel = `gdt-line:${lineId}`;
		changeSettings((current) => {
			const selectedChannelId = binding
				? gdtChannelIdForBinding(binding)
				: undefined;
			if (
				selectedChannelId &&
				current.gdtLines.some(
					(line) =>
						line.id !== lineId &&
						line.binding &&
						gdtChannelIdForBinding(line.binding) === selectedChannelId,
				)
			)
				return current;
			const hasLine = current.gdtLines.some((line) => line.id === lineId);
			return {
				...current,
				gdtLines: (hasLine
					? current.gdtLines.map((line) =>
							line.id === lineId
								? { id: line.id, ...(binding ? { binding } : {}) }
								: line,
						)
					: [
							{ id: lineId, ...(binding ? { binding } : {}) },
							...current.gdtLines,
						]
				).slice(0, MAX_SAVED_CHANNELS),
				attachedChannels:
					current.attachedChannels === null
						? null
						: binding
							? [...new Set([...current.attachedChannels, channel])]
							: current.attachedChannels.filter((item) => item !== channel),
			};
		});
	}

	/** Adds an empty graph line for a future GDT binding. */
	function addGdtLine() {
		const id = createGraphLineId();
		changeSettings((current) => ({
			...current,
			gdtLines: [{ id }, ...current.gdtLines].slice(0, MAX_SAVED_CHANNELS),
		}));
	}

	/** Removes a GDT graph line and its saved channel settings. */
	function removeGdtLine(lineId: string) {
		const channel = `gdt-line:${lineId}`;
		changeSettings((current) => {
			const channels = { ...current.channels };
			delete channels[channel];
			return {
				...current,
				gdtLines: current.gdtLines.filter((line) => line.id !== lineId),
				channels,
				attachedChannels:
					current.attachedChannels?.filter((item) => item !== channel) ?? null,
			};
		});
	}

	/** Update yrange. */
	function updateYRange(transform: (range: AxisRange) => AxisRange) {
		changeSettings((current) => ({
			...current,
			yRange: transform(current.yRange ?? autoScale),
		}));
	}

	/** Handles zoom x. */
	function zoomX(factor: number) {
		changeSettings((current) => ({
			...current,
			windowSeconds: clampNumber(
				Math.round(current.windowSeconds * factor),
				MIN_WINDOW_SECONDS,
				MAX_WINDOW_SECONDS,
			),
		}));
	}

	/** Handles pan x. */
	function panX(fraction: number) {
		changeSettings((current) => ({
			...current,
			endOffsetSeconds: clampNumber(
				Math.round(current.endOffsetSeconds + current.windowSeconds * fraction),
				0,
				MAX_OFFSET_SECONDS,
			),
		}));
	}

	/** Open settings. */
	function openSettings() {
		if (!settingsOpen) {
			setYMinimumDraft(String(scale.minimum));
			setYMaximumDraft(String(scale.maximum));
			setAxisError("");
		}
		setSettingsOpen((open) => !open);
	}

	/** Handles apply ylimits. */
	function applyYLimits() {
		const minimum = Number(yMinimumDraft);
		const maximum = Number(yMaximumDraft);
		if (
			!yMinimumDraft.trim() ||
			!yMaximumDraft.trim() ||
			!Number.isFinite(minimum) ||
			!Number.isFinite(maximum) ||
			minimum >= maximum ||
			Math.abs(minimum) >= 1e10 ||
			Math.abs(maximum) >= 1e10 ||
			maximum - minimum <= 1e-8
		) {
			setAxisError("Enter a Y minimum smaller than its maximum.");
			return;
		}
		setAxisError("");
		changeSettings((current) => ({ ...current, yRange: { minimum, maximum } }));
	}

	/** Reset view. */
	function resetView() {
		setFrozenLatest(null);
		changeSettings((current) => ({
			...current,
			windowSeconds: DEFAULT_WINDOW_SECONDS,
			endOffsetSeconds: 0,
			tickSeconds: null,
			yRange: null,
		}));
		setAxisError("");
	}

	const toolbarActions = (
		<>
			<button
				type="button"
				className={styles.settingsTrigger}
				aria-expanded={settingsOpen}
				aria-controls={settingsId}
				onClick={openSettings}
			>
				{settingsOpen ? "Close" : "Settings"}
			</button>
		</>
	);

	return (
		<div
			className={`${styles.dropTarget} ${showDropGlow ? styles.dropTargetActive : ""}`}
			onDragEnter={(event) => {
				if (
					acceptsDraggedGdtBinding &&
					event.dataTransfer.types.includes(TELEMETRY_GDT_FIELD_MIME)
				)
					setDragHover(true);
			}}
			onDragOver={(event) => {
				if (!(
					acceptsDraggedGdtBinding &&
					event.dataTransfer.types.includes(TELEMETRY_GDT_FIELD_MIME)
				))
					return;
				event.preventDefault();
				event.dataTransfer.dropEffect = "copy";
				setDragHover(true);
			}}
			onDragLeave={(event) => {
				// Child transitions can emit dragleave with a null relatedTarget.
				const bounds = event.currentTarget.getBoundingClientRect();
				if (
					event.clientX < bounds.left ||
					event.clientX >= bounds.right ||
					event.clientY < bounds.top ||
					event.clientY >= bounds.bottom
				)
					setDragHover(false);
			}}
			onDrop={(event) => {
				setDragHover(false);
				let binding: GdtTopicBindingConfig | undefined;
				try {
					binding = parseGdtTopicBinding(
						JSON.parse(event.dataTransfer.getData(TELEMETRY_GDT_FIELD_MIME)),
					);
				} catch {
					binding = undefined;
				}
				if (
					acceptsDraggedGdtBinding &&
					binding &&
					draggedGdtBinding &&
					JSON.stringify(binding) === JSON.stringify(draggedGdtBinding)
				) {
					event.preventDefault();
					const id = createGraphLineId();
					changeSettings((current) => ({
						...current,
						gdtLines: [{ id, binding }, ...current.gdtLines].slice(
							0,
							MAX_SAVED_CHANNELS,
						),
						attachedChannels:
							current.attachedChannels === null
								? null
								: [
										...new Set([...current.attachedChannels, `gdt-line:${id}`]),
									].slice(0, MAX_SAVED_CHANNELS),
					}));
					onGdtBindingDragEnd?.();
				}
			}}
		>
			<ModuleFrame
				title={title}
				status={MODULE_STATUS.Idle}
				statusLabel={originLabel(origin)}
				actions={toolbarActions}
				className={isAffected ? "affected-module" : ""}
			>
				<div className={styles.graphModule}>
					<GraphChartArea
						windowSeconds={settings.windowSeconds}
						frozenLatest={frozenLatest}
						unavailableLines={unavailableLines}
						mixedUnits={mixedUnits}
						onPanX={panX}
						onZoomX={zoomX}
						series={selectedSeries}
						scale={scale}
						viewStart={viewStart}
						viewEnd={viewEnd}
						latestTimestamp={latestTimestamp}
						tickSeconds={settings.tickSeconds}
						onUpdateYRange={updateYRange}
					/>
					{settingsOpen &&
						createPortal(
							<GraphSettingsPanel
								settings={settings}
								settingsId={settingsId}
								openSettings={openSettings}
								latestSampleTime={latestSampleTime}
								frozenLatest={frozenLatest}
								setFrozenLatest={setFrozenLatest}
								panX={panX}
								updateYRange={updateYRange}
								applyYLimits={applyYLimits}
								yMinimumDraft={yMinimumDraft}
								setYMinimumDraft={setYMinimumDraft}
								yMaximumDraft={yMaximumDraft}
								setYMaximumDraft={setYMaximumDraft}
								axisError={axisError}
								setAxisError={setAxisError}
								scale={scale}
								autoScale={autoScale}
								addGdtLine={addGdtLine}
								availableSeries={availableSeries}
								changeSettings={changeSettings}
								gdtSeries={gdtSeries}
								plotSettings={plotSettings}
								setChannel={setChannel}
								setGdtLineBinding={setGdtLineBinding}
								removeGdtLine={removeGdtLine}
								resetView={resetView}
								isStandTelemetryTopic={isStandTelemetryTopic}
							/>,
							document.body,
						)}
				</div>
			</ModuleFrame>
			{showDropGlow && (
				<span className={styles.dropBadge} aria-hidden="true">
					Drop to add GDT field
				</span>
			)}
		</div>
	);
});
