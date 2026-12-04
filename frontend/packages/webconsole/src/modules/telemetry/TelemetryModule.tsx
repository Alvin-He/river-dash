import {
	forwardRef,
	useEffect,
	useId,
	useImperativeHandle,
	useMemo,
	useRef,
	useState,
} from "react";
import { ModuleFrame } from "../../components/ModuleFrame";
import type { DataOrigin } from "../../data/types";
import { originLabel } from "../../data/originLabel";
import type { TelemetryReading } from "./types";
import { formatReceiptAge } from "./toTelemetryReadings";
import {
	isTelemetryChannelVisible,
	parseTelemetrySettings,
	readTelemetrySettings,
	setAllTelemetryChannelsVisible,
	setTelemetryChannelVisibility,
	writeTelemetrySettings,
	type TelemetrySettings,
} from "./telemetrySettings";
import styles from "./TelemetryModule.module.css";
import { TELEMETRY_CHANNEL_MIME } from "./channelDrag";

interface TelemetryModuleProps {
	readings: readonly TelemetryReading[];
	origin: DataOrigin;
	isAffected?: boolean;
	storageKey?: string;
	title?: string;
	onRemove?: () => void;
	onChannelDragStart?: (channel: string) => void;
	onChannelDragEnd?: () => void;
}

export interface TelemetryModuleHandle {
	getSettings: () => TelemetrySettings;
	applySettings: (settings: TelemetrySettings) => void;
}

/** Toggle which channels are displayed without changing the incoming stream. */
export const TelemetryModule = forwardRef<
	TelemetryModuleHandle,
	TelemetryModuleProps
>(function TelemetryModule(
	{
		readings,
		origin,
		isAffected = false,
		storageKey,
		title = "Telemetry overview",
		onRemove,
		onChannelDragStart,
		onChannelDragEnd,
	},
	ref,
) {
	const [settings, setSettings] = useState<TelemetrySettings>(() =>
		readTelemetrySettings(storageKey),
	);
	const [channelsOpen, setChannelsOpen] = useState(false);
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(timer);
	}, []);
	const channelsId = useId();
	const channelsButtonRef = useRef<HTMLButtonElement>(null);
	const channelsPanelRef = useRef<HTMLElement>(null);

	useImperativeHandle(
		ref,
		() => ({
			getSettings: () => settings,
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

	const sortedReadings = useMemo(
		() =>
			[...readings].sort((first, second) =>
				first.name.localeCompare(second.name),
			),
		[readings],
	);
	const visibleReadings = sortedReadings.filter((reading) =>
		isTelemetryChannelVisible(settings, reading.name),
	);

	return (
		<ModuleFrame
			title={title}
			status="idle"
			statusLabel={originLabel(origin)}
			actions={
				<>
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
					{onRemove && (
						<button
							className={styles.channelsTrigger}
							type="button"
							onClick={onRemove}
							aria-label={`Remove ${title}`}
							title={`Remove ${title}`}
						>
							×
						</button>
					)}
				</>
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
						<span role="columnheader" title="Time since the last reading was received by this browser, not sensor clock age">AGE</span>
					</div>

					{visibleReadings.map((reading) => (
						<div
							className={`${styles.row} ${reading.canGraph ? styles.draggableRow : ""}`}
							role="row"
							key={reading.name}
							title={
								reading.canGraph
									? `Drag ${reading.name} to a graph`
									: reading.name
							}
							data-no-drag
							draggable={reading.canGraph ?? false}
							onDragStart={(event) => {
								if (!reading.canGraph) {
									event.preventDefault();
									return;
								}
								event.dataTransfer.setData(
									TELEMETRY_CHANNEL_MIME,
									reading.name,
								);
								event.dataTransfer.effectAllowed = "copy";
								onChannelDragStart?.(reading.name);
							}}
							onDragEnd={() => onChannelDragEnd?.()}
						>
							<span className={styles.channel} role="cell" title={reading.name}>
								{reading.name}
							</span>
							<span className={styles.value} role="cell">
								{reading.value}
							</span>
							<span role="cell">{reading.receivedAtMs === undefined ? reading.age : formatReceiptAge(reading.receivedAtMs, now)}</span>
						</div>
					))}
					{visibleReadings.length === 0 && (
						<div className={styles.empty} role="row">
							<span role="cell">
								{sortedReadings.length === 0
									? "No telemetry channels available."
									: "All channels hidden. Open Channels to show them."}
							</span>
						</div>
					)}
				</div>

				{channelsOpen && (
					<aside
						ref={channelsPanelRef}
						tabIndex={-1}
						id={channelsId}
						className={styles.channelsPanel}
						aria-label="Telemetry channel visibility"
						onKeyDown={(event) => {
							if (event.key === "Escape") {
								event.stopPropagation();
								setChannelsOpen(false);
								channelsButtonRef.current?.focus();
							}
						}}
					>
						<div className={styles.channelsHeading}>
							<strong>Visible channels</strong>
							<button
								type="button"
								aria-label="Close telemetry channel settings"
								onClick={() => {
									setChannelsOpen(false);
									channelsButtonRef.current?.focus();
								}}
							>
								×
							</button>
						</div>
						<div className={styles.channelsActions}>
							<button
								type="button"
								disabled={
									visibleReadings.length === sortedReadings.length &&
									Object.keys(settings.channels).length === 0
								}
								onClick={() =>
									setSettings((current) =>
										setAllTelemetryChannelsVisible(current, [], true),
									)
								}
							>
								Show all
							</button>
							<button
								type="button"
								disabled={
									sortedReadings.length === 0 || visibleReadings.length === 0
								}
								onClick={() =>
									setSettings((current) =>
										setAllTelemetryChannelsVisible(
											current,
											sortedReadings.map((reading) => reading.name),
											false,
										),
									)
								}
							>
								Hide all
							</button>
						</div>
						<div className={styles.channelsList}>
							{sortedReadings.length === 0 ? (
								<p className={styles.channelsHint}>
									No channels available yet.
								</p>
							) : (
								sortedReadings.map((reading) => (
									<label
										className={styles.channelsOption}
										key={reading.name}
										title={reading.name}
									>
										<input
											type="checkbox"
											checked={isTelemetryChannelVisible(
												settings,
												reading.name,
											)}
											onChange={(event) =>
												setSettings((current) =>
													setTelemetryChannelVisibility(
														current,
														reading.name,
														event.target.checked,
													),
												)
											}
										/>
										<span>{reading.name}</span>
									</label>
								))
							)}
						</div>
					</aside>
				)}
			</div>
		</ModuleFrame>
	);
});
