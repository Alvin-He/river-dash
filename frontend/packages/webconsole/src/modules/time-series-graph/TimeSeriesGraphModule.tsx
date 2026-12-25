import {
	forwardRef,
	useEffect,
	useId,
	useImperativeHandle,
	useMemo,
	useState,
} from "react";
import { createPortal } from "react-dom";
import { ModuleFrame, MODULE_STATUS } from "../../components/ModuleFrame";
import { originLabel } from "../../data/telemetry/originLabel";
import { GraphSettingsPanel } from "./GraphSettingsPanel";
import { GraphTraceEditor } from "./GraphTraceEditor";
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
import type { GraphSeries } from "./types";
import { TELEMETRY_GDT_FIELD_MIME } from "../telemetry/channelDrag";
import { GDT_VALUE_STATUS } from "../../config/gdtEnums";
import type { GdtTopicBinding as GdtTopicBindingConfig } from "../../data/gdt/gdtBinding";
import {
	gdtChannelIdForBinding,
	parseGdtTopicBinding,
} from "../../data/gdt/gdtBinding";
import { useGdtGraphLines } from "./useGdtGraphLines";
import type { StandProvider } from "../../controller/standProvider";

const graphControlButtonClass =
	"min-h-[23px] rounded-[3px] border border-console-border bg-console-raised px-[6px] py-[3px] font-console text-console-control leading-none text-console-text-primary cursor-pointer hover:border-console-text-secondary focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-[-2px]";

/** Creates a graph line ID using the browser UUID API when available. */
function createGraphLineId(): string {
	return typeof crypto !== "undefined" && "randomUUID" in crypto
		? crypto.randomUUID()
		: `line-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

interface TimeSeriesGraphModuleProps {
	provider: StandProvider;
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
			<div className="mb-[6px] flex flex-wrap items-center justify-between gap-x-[7px] gap-y-1 font-console-mono text-console-micro tracking-[0.02em] text-console-text-muted">
				<span>
					{windowSeconds}s · {frozenLatest === null ? "FOLLOW" : "PAUSED"}
				</span>
				{unavailableLines > 0 && (
					<span
						className="text-console-caution"
						title="Historical points remain visible when readings are unavailable"
					>
						{unavailableLines} unavailable
					</span>
				)}
				{mixedUnits && (
					<span
						className="text-console-caution"
						title="Selected channels have different units and share a single Y-axis"
					>
						MIXED UNITS
					</span>
				)}
				<div className="ml-auto flex items-center gap-[2px]">
					<button
						type="button"
						className={graphControlButtonClass}
						title="Pan back in time"
						aria-label="Pan time left"
						onClick={() => onPanX(0.25)}
					>
						←
					</button>
					<button
						type="button"
						className={graphControlButtonClass}
						title="Pan toward latest time"
						aria-label="Pan time right"
						onClick={() => onPanX(-0.25)}
					>
						→
					</button>
					<button
						type="button"
						className={graphControlButtonClass}
						title="Zoom into time"
						aria-label="Zoom time in"
						onClick={() => onZoomX(0.8)}
					>
						+
					</button>
					<button
						type="button"
						className={graphControlButtonClass}
						title="Zoom out of time"
						aria-label="Zoom time out"
						onClick={() => onZoomX(1.25)}
					>
						−
					</button>
				</div>
			</div>
			<div className="flex min-h-0 flex-1">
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
		provider,
		isAffected = false,
		storageKey,
		title = "Time series graphs",
		draggedGdtBinding,
		onGdtBindingDragEnd,
	},
	ref,
) {
	const [settings, setSettings] = useState<GraphSettings>(() =>
		readGraphSettings(undefined, storageKey),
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
		provider.table,
	);
	const availableSeries = gdtSeries;
	const latestSampleTime = getLatestSampleTime(availableSeries);
	const latestTimestamp = latestSampleTime ?? 0;
	const viewEnd =
		(frozenLatest ?? latestTimestamp) -
		settings.endOffsetSeconds * MILLISECONDS_PER_SECOND;
	const viewStart = viewEnd - settings.windowSeconds * MILLISECONDS_PER_SECOND;

	const selectedSeries = useMemo(
		() => getPlottedSeries(availableSeries, settings),
		[availableSeries, settings],
	);
	const unavailableLines = selectedSeries.filter(
		(line) =>
			lineStatuses[line.channel.slice("gdt-line:".length)] !==
			GDT_VALUE_STATUS.Ready,
	).length;
	const acceptsDraggedGdtBinding =
		!!draggedGdtBinding && settings.gdtLines.length < MAX_SAVED_CHANNELS;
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

	/** Shows every currently available graph line. */
	function showAllChannels() {
		changeSettings((current) =>
			availableSeries.reduce(
				(next, entry) =>
					attachGraphChannel(next, availableSeries, entry.channel),
				current,
			),
		);
	}

	/** Hides every currently available graph line without removing its settings. */
	function hideAllChannels() {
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
		}));
	}

	/** Restores the default color palette for every available graph line. */
	function restoreTraceDefaults() {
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
		}));
	}

	/** Makes a configured line visible using its available default appearance. */
	function showChannel(channel: string) {
		changeSettings((current) =>
			attachGraphChannel(current, availableSeries, channel),
		);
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
				className={graphControlButtonClass}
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
			className={`relative h-full min-h-0 w-full ${showDropGlow ? "rounded-[5px] outline-2 outline-console-accent outline-offset-[-2px] shadow-[0_0_0_2px_var(--color-accent-glow),0_0_22px_var(--color-accent-glow)]" : ""}`}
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
				statusLabel={originLabel(provider.origin)}
				actions={toolbarActions}
				className={isAffected ? "affected-module" : ""}
			>
				<div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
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
								latestSampleTime={latestSampleTime}
								frozenLatest={frozenLatest}
								yMinimumDraft={yMinimumDraft}
								yMaximumDraft={yMaximumDraft}
								axisError={axisError}
								onClose={openSettings}
								onWindowChange={(seconds) =>
									changeSettings((current) => ({
										...current,
										windowSeconds: seconds,
									}))
								}
								onOffsetChange={(seconds) =>
									changeSettings((current) => ({
										...current,
										endOffsetSeconds: seconds,
									}))
								}
								onTickChange={(seconds) =>
									changeSettings((current) => ({
										...current,
										tickSeconds: seconds,
									}))
								}
								onTogglePause={() =>
									setFrozenLatest((current) =>
										current === null ? (latestSampleTime ?? null) : null,
									)
								}
								onPanX={panX}
								onPanY={(fraction) =>
									updateYRange((range) => panYRange(range, fraction))
								}
								onZoomY={(factor) =>
									updateYRange((range) => zoomYRange(range, factor))
								}
								onYMinimumDraftChange={setYMinimumDraft}
								onYMaximumDraftChange={setYMaximumDraft}
								onApplyYLimits={applyYLimits}
								onUseCurrentYLimits={() => {
									setYMinimumDraft(String(scale.minimum));
									setYMaximumDraft(String(scale.maximum));
								}}
								onAutoFitY={() => {
									changeSettings((current) => ({ ...current, yRange: null }));
									setYMinimumDraft(String(autoScale.minimum));
									setYMaximumDraft(String(autoScale.maximum));
									setAxisError("");
								}}
								onResetView={resetView}
							>
								<GraphTraceEditor
									table={provider.table}
									settings={settings}
									series={availableSeries}
									onAddLine={addGdtLine}
									onShowAll={showAllChannels}
									onHideAll={hideAllChannels}
									onRestoreDefaults={restoreTraceDefaults}
									onShowChannel={showChannel}
									onSetChannel={setChannel}
									onSetLineBinding={setGdtLineBinding}
									onRemoveLine={removeGdtLine}
								/>
							</GraphSettingsPanel>,
							document.body,
						)}
				</div>
			</ModuleFrame>
			{showDropGlow && (
				<span
					className="absolute top-[35px] right-[10px] z-[5] max-w-[calc(100%_-_20px)] overflow-hidden text-ellipsis whitespace-nowrap rounded-[3px] border border-console-accent bg-console-panel px-[9px] py-[5px] font-console-mono text-console-compact text-console-text-primary pointer-events-none"
					aria-hidden="true"
				>
					Drop to add GDT field
				</span>
			)}
		</div>
	);
});
