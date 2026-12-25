import { useState } from "react";
import type { ReactNode } from "react";
import {
	clampNumber,
	MAX_OFFSET_SECONDS,
	MAX_WINDOW_SECONDS,
	MIN_WINDOW_SECONDS,
} from "./graphSettings";
import type { GraphSettings } from "./graphSettings";

const settingsButtonClass =
	"rounded-[3px] border border-console-border bg-console-raised px-[6px] py-[3px] font-console text-console-control text-console-text-primary cursor-pointer hover:border-console-text-secondary focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-[-2px] disabled:cursor-not-allowed disabled:text-console-text-muted";
const settingsGroupClass =
	"m-0 mb-2.5 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-[7px] border border-console-border p-2";
const buttonRowClass = "flex flex-wrap gap-[5px]";

interface NumberSettingProps {
	value: number | null;
	min: number;
	max: number;
	placeholder?: string;
	onCommit: (value: number | null) => void;
}

/** Lets users edit bounded integer settings before committing them. */
function NumberSetting({
	value,
	min,
	max,
	placeholder,
	onCommit,
}: NumberSettingProps) {
	const [draft, setDraft] = useState(value === null ? "" : String(value));

	/** Commits a valid draft or restores the last committed value. */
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
			className="w-full min-w-0 rounded-[3px] border border-console-border bg-console-sidebar p-[5px] text-console-text-primary focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-[-2px]"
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
	latestSampleTime: number | undefined;
	frozenLatest: number | null;
	yMinimumDraft: string;
	yMaximumDraft: string;
	axisError: string;
	children: ReactNode;
	onClose: () => void;
	onWindowChange: (seconds: number) => void;
	onOffsetChange: (seconds: number) => void;
	onTickChange: (seconds: number | null) => void;
	onTogglePause: () => void;
	onPanX: (fraction: number) => void;
	onPanY: (fraction: number) => void;
	onZoomY: (factor: number) => void;
	onYMinimumDraftChange: (value: string) => void;
	onYMaximumDraftChange: (value: string) => void;
	onApplyYLimits: () => void;
	onUseCurrentYLimits: () => void;
	onAutoFitY: () => void;
	onResetView: () => void;
}

/** Renders the graph settings drawer and delegates trace controls to its child. */
export function GraphSettingsPanel({
	settings,
	settingsId,
	latestSampleTime,
	frozenLatest,
	yMinimumDraft,
	yMaximumDraft,
	axisError,
	children,
	onClose,
	onWindowChange,
	onOffsetChange,
	onTickChange,
	onTogglePause,
	onPanX,
	onPanY,
	onZoomY,
	onYMinimumDraftChange,
	onYMaximumDraftChange,
	onApplyYLimits,
	onUseCurrentYLimits,
	onAutoFitY,
	onResetView,
}: GraphSettingsPanelProps) {
	return (
		<aside
			id={settingsId}
			className="fixed top-1/2 left-1/2 z-[1000] max-h-[min(80vh,720px)] w-[min(480px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto overscroll-contain rounded-[5px] border border-console-text-muted bg-console-panel p-[10px] text-console-panel-copy text-console-text-primary shadow-console-dialog"
			aria-label="Graph settings"
		>
			<div className="mb-2 flex items-center justify-between">
				<strong className="text-console-panel-heading">Graph settings</strong>
				<button
					type="button"
					className={settingsButtonClass}
					onClick={onClose}
					aria-label="Close graph settings"
				>
					×
				</button>
			</div>
			<fieldset className={settingsGroupClass}>
				<legend className="font-semibold text-console-text-secondary">
					X-axis & time
				</legend>
				<label className="grid min-w-0 gap-1">
					Time window (seconds)
					<NumberSetting
						key={`window-${settings.windowSeconds}`}
						value={settings.windowSeconds}
						min={MIN_WINDOW_SECONDS}
						max={MAX_WINDOW_SECONDS}
						onCommit={(value) => {
							if (value !== null) onWindowChange(value);
						}}
					/>
				</label>
				<label className="grid min-w-0 gap-1">
					End offset (seconds before newest)
					<NumberSetting
						key={`offset-${settings.endOffsetSeconds}`}
						value={settings.endOffsetSeconds}
						min={0}
						max={MAX_OFFSET_SECONDS}
						onCommit={(value) => {
							if (value !== null) onOffsetChange(value);
						}}
					/>
				</label>
				<label className="grid min-w-0 gap-1">
					X tick interval (seconds, blank = auto)
					<NumberSetting
						key={`ticks-${settings.tickSeconds ?? "auto"}`}
						value={settings.tickSeconds}
						min={1}
						max={MAX_WINDOW_SECONDS}
						placeholder="Auto"
						onCommit={onTickChange}
					/>
				</label>
				<div className={buttonRowClass}>
					<button
						type="button"
						className={settingsButtonClass}
						disabled={frozenLatest === null && latestSampleTime === undefined}
						onClick={onTogglePause}
					>
						{frozenLatest === null ? "Pause X-axis" : "Resume live X-axis"}
					</button>
					<button
						className={settingsButtonClass}
						type="button"
						onClick={() => onPanX(0.5)}
					>
						Earlier
					</button>
					<button
						className={settingsButtonClass}
						type="button"
						onClick={() => onPanX(-0.5)}
					>
						Later
					</button>
				</div>
			</fieldset>
			<fieldset className={settingsGroupClass}>
				<legend className="font-semibold text-console-text-secondary">
					Y-axis & vertical scroll
				</legend>
				<div className={buttonRowClass}>
					<button
						className={settingsButtonClass}
						type="button"
						onClick={() => onPanY(0.2)}
					>
						Pan up
					</button>
					<button
						className={settingsButtonClass}
						type="button"
						onClick={() => onPanY(-0.2)}
					>
						Pan down
					</button>
					<button
						className={settingsButtonClass}
						type="button"
						onClick={() => onZoomY(0.8)}
					>
						Zoom in
					</button>
					<button
						className={settingsButtonClass}
						type="button"
						onClick={() => onZoomY(1.25)}
					>
						Zoom out
					</button>
				</div>
				<form
					className="grid grid-cols-2 gap-[6px]"
					onSubmit={(event) => {
						event.preventDefault();
						onApplyYLimits();
					}}
				>
					<label className="grid min-w-0 gap-1">
						Y minimum
						<input
							className="w-full min-w-0 rounded-[3px] border border-console-border bg-console-sidebar p-[5px] text-console-text-primary focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-[-2px]"
							type="number"
							step="any"
							value={yMinimumDraft}
							onChange={(event) => onYMinimumDraftChange(event.target.value)}
						/>
					</label>
					<label className="grid min-w-0 gap-1">
						Y maximum
						<input
							className="w-full min-w-0 rounded-[3px] border border-console-border bg-console-sidebar p-[5px] text-console-text-primary focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-[-2px]"
							type="number"
							step="any"
							value={yMaximumDraft}
							onChange={(event) => onYMaximumDraftChange(event.target.value)}
						/>
					</label>
					<button className={`col-span-2 ${settingsButtonClass}`} type="submit">
						Apply limits
					</button>
				</form>
				{axisError && (
					<p className="m-0 text-console-error" role="alert">
						{axisError}
					</p>
				)}
				<button
					className={settingsButtonClass}
					type="button"
					onClick={onUseCurrentYLimits}
				>
					Use current Y limits
				</button>
				<button
					className={settingsButtonClass}
					type="button"
					onClick={onAutoFitY}
				>
					Auto-fit Y (include zero)
				</button>
			</fieldset>
			{children}
			<div className="flex items-center justify-between gap-2 text-console-data text-console-text-muted">
				<button
					className={settingsButtonClass}
					type="button"
					onClick={onResetView}
				>
					Reset view
				</button>
			</div>
		</aside>
	);
}
