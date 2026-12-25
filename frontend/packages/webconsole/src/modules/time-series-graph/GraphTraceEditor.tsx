import { GdtTopicSelector } from "../../components/GdtTopicSelector/GdtTopicSelector";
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
import {
	GRAPH_LINE_STYLE,
	type GraphLineStyle_t,
	type GraphSeries,
} from "./types";

const settingsGroupClass =
	"m-0 mb-2.5 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-[7px] border border-console-border p-2";
const buttonRowClass = "flex flex-wrap gap-[5px]";
const settingsButtonClass =
	"rounded-[3px] border border-console-border bg-console-raised px-[6px] py-[3px] font-console text-console-control text-console-text-primary cursor-pointer hover:border-console-text-secondary focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-[-2px] disabled:cursor-not-allowed disabled:text-console-text-muted";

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
		<fieldset className={settingsGroupClass}>
			<legend className="font-semibold text-console-text-secondary">
				Measurements & traces
			</legend>
			<div className={buttonRowClass}>
				<button
					type="button"
					className={settingsButtonClass}
					onClick={onAddLine}
					disabled={settings.gdtLines.length >= MAX_SAVED_CHANNELS}
				>
					Add GDT topic
				</button>
			</div>
			<div className={buttonRowClass}>
				<button
					className={settingsButtonClass}
					type="button"
					onClick={onShowAll}
				>
					Show all
				</button>
				<button
					className={settingsButtonClass}
					type="button"
					onClick={onHideAll}
				>
					Hide all
				</button>
				<button
					className={settingsButtonClass}
					type="button"
					onClick={onRestoreDefaults}
				>
					Restore trace defaults
				</button>
			</div>
			<div className="grid gap-[6px]">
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
							className="grid grid-cols-[18px_minmax(0,1fr)_50px_82px_26px] items-center gap-[6px] border-b border-console-border pb-[6px]"
						>
							<label
								className="flex min-w-0 items-center gap-[5px] overflow-hidden whitespace-nowrap"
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
							<div className="grid min-w-0 gap-[3px] [&>button]:w-full [&>button]:min-w-0 [&>button]:px-[5px] [&>button]:py-[3px] [&>button]:text-console-data">
								<GdtTopicSelector
									table={table}
									binding={line.binding}
									setBinding={(binding) => onSetLineBinding(line.id, binding)}
								/>
							</div>
							<label className="text-console-summary text-console-text-secondary">
								Color
								<input
									type="color"
									className="h-[23px] w-[42px] cursor-pointer border border-console-border bg-transparent p-0"
									value={style.color}
									title={`Color for ${boundSeries?.displayName ?? "GDT field"}`}
									onChange={(event) =>
										onSetChannel(current, lineIndex, {
											color: event.target.value,
										})
									}
								/>
							</label>
							<label className="text-console-summary text-console-text-secondary">
								Line
								<select
									className="w-full min-w-0 rounded-[3px] border border-console-border bg-console-sidebar p-[5px] text-console-text-primary focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-[-2px]"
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
								className={`${settingsButtonClass} px-1`}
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
