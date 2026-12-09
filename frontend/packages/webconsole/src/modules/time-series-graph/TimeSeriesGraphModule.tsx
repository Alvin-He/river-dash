import {
	forwardRef,
	useEffect,
	useId,
	useImperativeHandle,
	useMemo,
	useState,
} from "react";
import { ModuleFrame } from "../../components/ModuleFrame";
import { channelDisplayName, type DataOrigin } from "../../data/types";
import { originLabel } from "../../data/originLabel";
import { GraphPlot } from "./GraphPlot";
import {
	getGraphScale,
	getLatestSampleTime,
	getManualGraphScale,
	panYRange,
	pointsInTimeRange,
	zoomYRange,
} from "./graphMath";
import type { AxisRange } from "./graphMath";
import {
	clampNumber,
	defaultChannelSettings,
	getPlottedSeries,
	isPlottedChannel,
	attachGraphChannel,
	GRAPH_PALETTE,
	MAX_OFFSET_SECONDS,
	MAX_WINDOW_SECONDS,
	MIN_WINDOW_SECONDS,
	parseGraphSettings,
	readGraphSettings,
	writeGraphSettings,
} from "./graphSettings";
import type { GraphSettings, ChannelDisplaySettings } from "./graphSettings";
import styles from "./TimeSeriesGraphModule.module.css";
import type { GraphLineStyle, GraphSeries } from "./types";
import { TELEMETRY_CHANNEL_MIME } from "../telemetry/channelDrag";
import { GdtTopicBinding } from "../../components/GdtTopicBinding/GdtTopicBinding";
import type { GdtTopicBinding as GdtTopicBindingConfig } from "../../data/gdtBinding";
import { useGdtGraphLines } from "./useGdtGraphLines";

interface TimeSeriesGraphModuleProps {
	series: GraphSeries[];
	origin: DataOrigin;
	isAffected?: boolean;
	storageKey?: string;
	title?: string;
	draggedChannel?: string | null;
	onChannelDragEnd?: () => void;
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

const LINE_STYLES: { label: string; value: GraphLineStyle }[] = [
	{ label: "Solid", value: "solid" },
	{ label: "Dashed", value: "dash" },
	{ label: "Dotted", value: "dot" },
	{ label: "Dash-dot", value: "dash-dot" },
];

export const TimeSeriesGraphModule = forwardRef<
	TimeSeriesGraphHandle,
	TimeSeriesGraphModuleProps
>(function TimeSeriesGraphModule(
	{
		series,
		origin,
		isAffected = false,
		storageKey,
		title = "Time series graphs",
		draggedChannel,
		onChannelDragEnd,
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
			getSettings: () => settings,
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

	const { series: gdtSeries, statuses: gdtStatuses } = useGdtGraphLines(settings.gdtLines);
	const availableSeries = useMemo(() => [...series, ...gdtSeries], [series, gdtSeries]);
	const latestSampleTime = getLatestSampleTime(availableSeries);
	const latestTimestamp = latestSampleTime ?? 0;
	const viewEnd =
		(frozenLatest ?? latestTimestamp) - settings.endOffsetSeconds * 1000;
	const viewStart = viewEnd - settings.windowSeconds * 1000;

	const selectedSeries = useMemo(
		() => getPlottedSeries(availableSeries, settings),
		[availableSeries, settings],
	);
	const acceptsDraggedChannel =
		!!draggedChannel &&
		availableSeries.some((entry) => entry.channel === draggedChannel) &&
		!isPlottedChannel(settings, draggedChannel);
	const showDropGlow = dragHover && acceptsDraggedChannel;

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

	function changeSettings(updater: (current: GraphSettings) => GraphSettings) {
		setSettings((current) => updater(current));
	}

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

	function setGdtLineBinding(lineId: string, binding: GdtTopicBindingConfig | undefined) {
		const channel = `gdt-line:${lineId}`;
		changeSettings((current) => ({
			...current,
			gdtLines: current.gdtLines.map((line) => line.id === lineId
				? { id: line.id, ...(binding ? { binding } : {}) }
				: line),
			attachedChannels: current.attachedChannels === null
				? null
				: binding
					? [...new Set([...current.attachedChannels, channel])]
					: current.attachedChannels.filter((item) => item !== channel),
		}));
	}

	function addGdtLine() {
		const id = typeof crypto !== "undefined" && "randomUUID" in crypto
			? crypto.randomUUID()
			: `line-${Date.now()}-${Math.random().toString(16).slice(2)}`;
		changeSettings((current) => ({ ...current, gdtLines: [...current.gdtLines, { id }].slice(0, 128) }));
	}

	function updateYRange(transform: (range: AxisRange) => AxisRange) {
		changeSettings((current) => ({
			...current,
			yRange: transform(current.yRange ?? autoScale),
		}));
	}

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

	function openSettings() {
		if (!settingsOpen) {
			setYMinimumDraft(String(scale.minimum));
			setYMaximumDraft(String(scale.maximum));
			setAxisError("");
		}
		setSettingsOpen((open) => !open);
	}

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

	function resetView() {
		setFrozenLatest(null);
		changeSettings((current) => ({
			...current,
			windowSeconds: 60,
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
					acceptsDraggedChannel &&
					event.dataTransfer.types.includes(TELEMETRY_CHANNEL_MIME)
				)
					setDragHover(true);
			}}
			onDragOver={(event) => {
				if (
					!acceptsDraggedChannel ||
					!event.dataTransfer.types.includes(TELEMETRY_CHANNEL_MIME)
				)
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
				const channel = event.dataTransfer.getData(TELEMETRY_CHANNEL_MIME);
				if (
					!channel ||
					channel !== draggedChannel ||
					!availableSeries.some((entry) => entry.channel === channel)
				)
					return;
				event.preventDefault();
				changeSettings((current) =>
					attachGraphChannel(current, availableSeries, channel),
				);
				onChannelDragEnd?.();
			}}
		>
			<ModuleFrame
				title={title}
				status="idle"
				statusLabel={originLabel(origin)}
				actions={toolbarActions}
				className={isAffected ? "affected-module" : ""}
			>
				<div className={styles.graphModule}>
					<div className={styles.toolbar}>
						<span>
							{settings.windowSeconds}s ·{" "}
							{frozenLatest === null ? "FOLLOW" : "PAUSED"}
						</span>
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
								onClick={() => panX(0.25)}
							>
								←
							</button>
							<button
								type="button"
								title="Pan toward latest time"
								aria-label="Pan time right"
								onClick={() => panX(-0.25)}
							>
								→
							</button>
							<button
								type="button"
								title="Zoom into time"
								aria-label="Zoom time in"
								onClick={() => zoomX(0.8)}
							>
								+
							</button>
							<button
								type="button"
								title="Zoom out of time"
								aria-label="Zoom time out"
								onClick={() => zoomX(1.25)}
							>
								−
							</button>
						</div>
					</div>
					<div className={styles.plots}>
						<GraphPlot
							series={selectedSeries}
							scale={scale}
							startTime={viewStart}
							endTime={viewEnd}
							latestTime={latestTimestamp}
							tickSeconds={settings.tickSeconds}
							onVerticalPan={(fraction) =>
								updateYRange((range) => panYRange(range, fraction))
							}
							onVerticalZoom={(factor) =>
								updateYRange((range) => zoomYRange(range, factor))
							}
							onHorizontalPan={panX}
							onHorizontalZoom={zoomX}
						/>
					</div>
					{settingsOpen && (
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
										disabled={
											frozenLatest === null && latestSampleTime === undefined
										}
										onClick={() =>
											setFrozenLatest((current) =>
												current === null ? (latestSampleTime ?? null) : null,
											)
										}
									>
										{frozenLatest === null
											? "Pause X-axis"
											: "Resume live X-axis"}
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
										onClick={() =>
											updateYRange((range) => panYRange(range, 0.2))
										}
									>
										Pan up
									</button>
									<button
										type="button"
										onClick={() =>
											updateYRange((range) => panYRange(range, -0.2))
										}
									>
										Pan down
									</button>
									<button
										type="button"
										onClick={() =>
											updateYRange((range) => zoomYRange(range, 0.8))
										}
									>
										Zoom in
									</button>
									<button
										type="button"
										onClick={() =>
											updateYRange((range) => zoomYRange(range, 1.25))
										}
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
										changeSettings((current) => ({ ...current, yRange: null }));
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
					<button type="button" onClick={addGdtLine} disabled={settings.gdtLines.length >= 128}>Add line</button>
								</div>
								{settings.gdtLines.map((line) => (
									<div className={styles.measurementRow} key={line.id}>
										<GdtTopicBinding
																		label="Topic"
										binding={line.binding}
										numericOnly
										onChange={(binding) => setGdtLineBinding(line.id, binding)}
										/>
										<small>{line.binding ? (gdtStatuses[line.id] ?? "waiting") : "Configure this line"}</small>
										<button type="button" onClick={() => changeSettings((current) => ({
											...current,
											gdtLines: current.gdtLines.filter((entry) => entry.id !== line.id),
											attachedChannels: current.attachedChannels?.filter((channel) => channel !== `gdt-line:${line.id}`) ?? null,
										}))}>Remove line</button>
									</div>
								))}
								<div className={styles.buttonRow}>
									<button
										type="button"
										onClick={() =>
											changeSettings((current) =>
												availableSeries.reduce(
													(next, entry) =>
														attachGraphChannel(
															next,
															availableSeries,
															entry.channel,
														),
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
															color:
																GRAPH_PALETTE[index % GRAPH_PALETTE.length],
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
									{availableSeries.map((current, index) => {
										const style = {
											...defaultChannelSettings(current, index),
											...settings.channels[current.channel],
										};
										return (
											<div
												key={current.channel}
												className={styles.measurementRow}
											>
												<label
													className={styles.channelToggle}
																	title={`${current.displayName ?? channelDisplayName(current.channel)} (${current.unit})`}
												>
													<input
														type="checkbox"
														checked={isPlottedChannel(
															settings,
															current.channel,
														)}
														onChange={(event) =>
															event.target.checked
																? changeSettings((previous) =>
																		attachGraphChannel(
																			previous,
																			availableSeries,
																			current.channel,
																		),
																	)
																: setChannel(current, index, { visible: false })
														}
													/>
													<span>
																	{current.displayName ?? channelDisplayName(current.channel)} <small>({current.unit})</small>
													</span>
												</label>
												<label className={styles.inlineField}>
													Color
													<input
														type="color"
														value={style.color}
																	title={`Color for ${current.displayName ?? channelDisplayName(current.channel)}`}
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
																lineStyle: event.target.value as GraphLineStyle,
															})
														}
													>
														{LINE_STYLES.map((lineStyle) => (
															<option
																key={lineStyle.value}
																value={lineStyle.value}
															>
																{lineStyle.label}
															</option>
														))}
													</select>
												</label>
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
					)}
				</div>
			</ModuleFrame>
			{showDropGlow && (
				<span className={styles.dropBadge} aria-hidden="true">
					Drop to add {draggedChannel}
				</span>
			)}
		</div>
	);
});
