import { GdtTopicBinding } from "../../components/GdtTopicBinding/GdtTopicBinding";
import type { GlobalDataTable } from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import type { GdtTopicBinding as GdtTopicBindingConfig } from "../../data/gdt/gdtBinding";
import {
	defaultChannelSettings,
	GRAPH_PALETTE,
	isPlottedChannel,
	MAX_SAVED_CHANNELS,
} from "./graphSettings";
import type { ChannelDisplaySettings, GraphSettings } from "./graphSettings";
import styles from "./TimeSeriesGraphModule.module.css";
import {
	GRAPH_LINE_STYLE,
	type GraphLineStyle_t,
	type GraphSeries,
} from "./types";

const LINE_STYLES: { label: string; value: GraphLineStyle_t }[] = [
	{ label: "Solid", value: GRAPH_LINE_STYLE.Solid },
	{ label: "Dashed", value: GRAPH_LINE_STYLE.Dash },
	{ label: "Dotted", value: GRAPH_LINE_STYLE.Dot },
	{ label: "Dash-dot", value: GRAPH_LINE_STYLE.DashDot },
];

interface GraphTraceEditorProps {
	table: GlobalDataTable<Transport>;
	settings: GraphSettings;
	series: GraphSeries[];
	onAddLine: () => void;
	onShowAll: () => void;
	onHideAll: () => void;
	onRestoreDefaults: () => void;
	onShowChannel: (channel: string) => void;
	onSetChannel: (
		channel: GraphSeries,
		index: number,
		update: Partial<ChannelDisplaySettings>,
	) => void;
	onSetLineBinding: (
		lineId: string,
		binding: GdtTopicBindingConfig | undefined,
	) => void;
	onRemoveLine: (lineId: string) => void;
}

/** Renders configured GDT trace selection and display controls. */
export function GraphTraceEditor({
	table,
	settings,
	series,
	onAddLine,
	onShowAll,
	onHideAll,
	onRestoreDefaults,
	onShowChannel,
	onSetChannel,
	onSetLineBinding,
	onRemoveLine,
}: GraphTraceEditorProps) {
	return (
		<fieldset className={styles.settingsGroup}>
			<legend>Measurements & traces</legend>
			<div className={styles.buttonRow}>
				<button
					type="button"
					onClick={onAddLine}
					disabled={settings.gdtLines.length >= MAX_SAVED_CHANNELS}
				>
					Add GDT topic
				</button>
			</div>
			<div className={styles.buttonRow}>
				<button type="button" onClick={onShowAll}>
					Show all
				</button>
				<button type="button" onClick={onHideAll}>
					Hide all
				</button>
				<button type="button" onClick={onRestoreDefaults}>
					Restore trace defaults
				</button>
			</div>
			<div className={styles.measurements}>
				{settings.gdtLines.map((line, lineIndex) => {
					const channel = `gdt-line:${line.id}`;
					const boundSeries = series.find((entry) => entry.channel === channel);
					const current: GraphSeries = boundSeries ?? {
						channel,
						displayName: "Unconfigured GDT topic",
						unit: line.binding?.unit ?? "",
						color: GRAPH_PALETTE[lineIndex % GRAPH_PALETTE.length],
						points: [],
					};
					const style = {
						...defaultChannelSettings(current, lineIndex),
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
									checked={!!boundSeries && isPlottedChannel(settings, channel)}
									disabled={!boundSeries}
									onChange={(event) =>
										event.target.checked
											? onShowChannel(channel)
											: onSetChannel(current, lineIndex, {
													visible: false,
												})
									}
								/>
							</label>
							<div className={styles.gdtTopicCell}>
								<GdtTopicBinding
									table={table}
									label="GDT field"
									binding={line.binding}
									numericOnly
									onChange={(binding) => onSetLineBinding(line.id, binding)}
								/>
							</div>
							<label className={styles.inlineField}>
								Color
								<input
									type="color"
									value={style.color}
									title={`Color for ${boundSeries?.displayName ?? "GDT field"}`}
									onChange={(event) =>
										onSetChannel(current, lineIndex, {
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
										onSetChannel(current, lineIndex, {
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
								onClick={() => onRemoveLine(line.id)}
							>
								×
							</button>
						</div>
					);
				})}
			</div>
		</fieldset>
	);
}
