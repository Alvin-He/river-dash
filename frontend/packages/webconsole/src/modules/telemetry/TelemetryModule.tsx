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
import type { StandProvider } from "../../controller/standProvider";

const channelsButtonClass =
	"min-h-[23px] rounded-[3px] border border-console-border bg-console-raised px-[6px] py-[3px] font-console text-console-control leading-none text-console-text-primary cursor-pointer hover:border-console-text-secondary focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:text-console-text-muted";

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
					className={channelsButtonClass}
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
			<div className="flex min-h-0 min-w-0 flex-1 flex-col">
				<div
					className="min-h-0 w-full flex-1 overflow-x-hidden overflow-y-auto border border-console-border font-console-mono text-console-data"
					role="table"
					aria-label="Telemetry values"
				>
					<div
						className="sticky top-0 z-[1] grid min-h-6 grid-cols-[minmax(0,1.6fr)_minmax(0,0.95fr)_minmax(0,0.5fr)] items-center border-b border-console-border bg-console-raised font-console-mono text-[0.56rem] tracking-[0.03em] text-console-text-muted"
						role="row"
					>
						<span className="px-[7px] pt-[2px] text-left" role="columnheader">
							CHANNEL
						</span>
						<span className="px-[7px] pt-[2px] text-left" role="columnheader">
							VALUE
						</span>
						<span
							className="px-[7px] pt-[2px] text-left"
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
								className={`grid min-h-[29px] min-w-0 grid-cols-[minmax(0,1.6fr)_minmax(0,0.95fr)_minmax(0,0.5fr)] items-center border-b border-console-border last:border-b-0 ${typeof field?.value === "number" ? "cursor-grab hover:bg-console-accent/[8%] active:cursor-grabbing" : ""}`}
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
								<span
									className="min-w-0 overflow-hidden px-[7px] text-left text-ellipsis whitespace-nowrap text-console-text-secondary"
									role="cell"
								>
									{row.binding.topic_alias}
								</span>
								<span
									className="min-w-0 overflow-hidden px-[7px] text-left text-ellipsis whitespace-nowrap text-console-text-primary"
									role="cell"
								>
									{value}
								</span>
								<span
									className="min-w-0 overflow-hidden px-[7px] text-left text-ellipsis whitespace-nowrap"
									role="cell"
								>
									{field?.receivedAtMs !== undefined
										? formatReceiptAge(field.receivedAtMs, now)
										: "—"}
								</span>
							</div>
						);
					})}
					{visibleRows.length === 0 && (
						<div
							className="grid min-h-0 grid-cols-[minmax(0,1.6fr)_minmax(0,0.95fr)_minmax(0,0.5fr)] items-center px-[7px] py-[14px] font-console-mono text-console-detail text-console-text-muted"
							role="row"
						>
							<span className="col-span-3" role="cell">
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
							className="fixed top-1/2 left-1/2 z-[1000] flex min-h-0 w-[min(420px,calc(100vw-32px))] max-h-[min(80vh,720px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[5px] border border-console-text-muted bg-console-panel p-[10px] text-console-panel-copy text-console-text-primary shadow-console-dialog"
							aria-label="Telemetry field selection"
							onKeyDown={(event) => {
								if (event.key === "Escape") {
									event.stopPropagation();
									setChannelsOpen(false);
									channelsButtonRef.current?.focus();
								}
							}}
						>
							<div className="flex items-center justify-between gap-[6px]">
								<strong className="text-console-panel-heading">
									Telemetry fields
								</strong>
								<button
									type="button"
									className={channelsButtonClass}
									aria-label="Close telemetry channel settings"
									onClick={() => setChannelsOpen(false)}
								>
									×
								</button>
							</div>
							<div className="mb-[7px] flex items-center justify-start gap-[6px]">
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
									className={channelsButtonClass}
									disabled={!settings.rows.length}
									onClick={() =>
										setSettings((current) => ({ ...current, rows: [] }))
									}
								>
									Clear list
								</button>
							</div>
							<div className="min-h-0 overflow-y-auto overscroll-contain border border-console-border">
								{settings.rows.length === 0 ? (
									<p className="my-[7px] text-console-data leading-[1.35] text-console-text-muted">
										Choose a topic already present in the selected provider. Its
										whole-topic value will be displayed here.
									</p>
								) : (
									settings.rows.map((row) => (
										<div
											className="flex min-h-[30px] items-center gap-2 border-b border-console-border px-[7px] py-1 text-console-detail font-console-mono text-console-text-secondary cursor-pointer last:border-b-0"
											key={row.id}
											role="group"
											aria-label="Telemetry field"
										>
											<input
												type="checkbox"
												className="accent-console-accent"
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
												className={channelsButtonClass}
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
