import { useState } from "react";
import type { ReactNode } from "react";
import {
	ConsoleButton,
	SettingsPanel,
	SettingsSection,
} from "../../components/ui";
import {
	clampNumber,
	MAX_OFFSET_SECONDS,
	MAX_WINDOW_SECONDS,
	MIN_WINDOW_SECONDS,
} from "./graphSettings";
import type { GraphSettings } from "./graphSettings";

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
		<SettingsPanel
			width="wide"
			overflow="panel"
			id={settingsId}
			label="Graph settings"
			title="Graph settings"
			closeLabel="Close graph settings"
			onClose={onClose}
		>
			<SettingsSection legend="X-axis & time">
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
					<ConsoleButton
						type="button"
						variant="settings"
						disabled={frozenLatest === null && latestSampleTime === undefined}
						onClick={onTogglePause}
					>
						{frozenLatest === null ? "Pause X-axis" : "Resume live X-axis"}
					</ConsoleButton>
					<ConsoleButton
						variant="settings"
						type="button"
						onClick={() => onPanX(0.5)}
					>
						Earlier
					</ConsoleButton>
					<ConsoleButton
						variant="settings"
						type="button"
						onClick={() => onPanX(-0.5)}
					>
						Later
					</ConsoleButton>
				</div>
			</SettingsSection>
			<SettingsSection legend="Y-axis & vertical scroll">
				<div className={buttonRowClass}>
					<ConsoleButton
						variant="settings"
						type="button"
						onClick={() => onPanY(0.2)}
					>
						Pan up
					</ConsoleButton>
					<ConsoleButton
						variant="settings"
						type="button"
						onClick={() => onPanY(-0.2)}
					>
						Pan down
					</ConsoleButton>
					<ConsoleButton
						variant="settings"
						type="button"
						onClick={() => onZoomY(0.8)}
					>
						Zoom in
					</ConsoleButton>
					<ConsoleButton
						variant="settings"
						type="button"
						onClick={() => onZoomY(1.25)}
					>
						Zoom out
					</ConsoleButton>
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
					<ConsoleButton
						className="col-span-2"
						variant="settings"
						type="submit"
					>
						Apply limits
					</ConsoleButton>
				</form>
				{axisError && (
					<p className="m-0 text-console-error" role="alert">
						{axisError}
					</p>
				)}
				<ConsoleButton
					variant="settings"
					type="button"
					onClick={onUseCurrentYLimits}
				>
					Use current Y limits
				</ConsoleButton>
				<ConsoleButton
					variant="settings"
					type="button"
					onClick={onAutoFitY}
				>
					Auto-fit Y (include zero)
				</ConsoleButton>
			</SettingsSection>
			{children}
			<div className="flex items-center justify-between gap-2 text-console-data text-console-text-muted">
				<ConsoleButton
					variant="settings"
					type="button"
					onClick={onResetView}
				>
					Reset view
				</ConsoleButton>
			</div>
		</SettingsPanel>
	);
}
