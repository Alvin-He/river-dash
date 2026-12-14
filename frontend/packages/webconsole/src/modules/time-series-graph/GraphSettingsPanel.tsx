import { useState } from "react";
import type { ReactNode } from "react";
import {
	clampNumber,
	MAX_OFFSET_SECONDS,
	MAX_WINDOW_SECONDS,
	MIN_WINDOW_SECONDS,
} from "./graphSettings";
import type { GraphSettings } from "./graphSettings";
import styles from "./TimeSeriesGraphModule.module.css";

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
			className={styles.settingsPanel}
			aria-label="Graph settings"
		>
			<div className={styles.settingsHeading}>
				<strong>Graph settings</strong>
				<button
					type="button"
					onClick={onClose}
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
							if (value !== null) onWindowChange(value);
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
							if (value !== null) onOffsetChange(value);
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
						onCommit={onTickChange}
					/>
				</label>
				<div className={styles.buttonRow}>
					<button
						type="button"
						disabled={frozenLatest === null && latestSampleTime === undefined}
						onClick={onTogglePause}
					>
						{frozenLatest === null ? "Pause X-axis" : "Resume live X-axis"}
					</button>
					<button type="button" onClick={() => onPanX(0.5)}>
						Earlier
					</button>
					<button type="button" onClick={() => onPanX(-0.5)}>
						Later
					</button>
				</div>
			</fieldset>
			<fieldset className={styles.settingsGroup}>
				<legend>Y-axis & vertical scroll</legend>
				<div className={styles.buttonRow}>
					<button type="button" onClick={() => onPanY(0.2)}>
						Pan up
					</button>
					<button type="button" onClick={() => onPanY(-0.2)}>
						Pan down
					</button>
					<button type="button" onClick={() => onZoomY(0.8)}>
						Zoom in
					</button>
					<button type="button" onClick={() => onZoomY(1.25)}>
						Zoom out
					</button>
				</div>
				<form
					className={styles.yForm}
					onSubmit={(event) => {
						event.preventDefault();
						onApplyYLimits();
					}}
				>
					<label>
						Y minimum
						<input
							type="number"
							step="any"
							value={yMinimumDraft}
							onChange={(event) => onYMinimumDraftChange(event.target.value)}
						/>
					</label>
					<label>
						Y maximum
						<input
							type="number"
							step="any"
							value={yMaximumDraft}
							onChange={(event) => onYMaximumDraftChange(event.target.value)}
						/>
					</label>
					<button type="submit">Apply limits</button>
				</form>
				{axisError && (
					<p className={styles.error} role="alert">
						{axisError}
					</p>
				)}
				<button type="button" onClick={onUseCurrentYLimits}>
					Use current Y limits
				</button>
				<button type="button" onClick={onAutoFitY}>
					Auto-fit Y (include zero)
				</button>
			</fieldset>
			{children}
			<div className={styles.settingsFooter}>
				<button type="button" onClick={onResetView}>
					Reset view
				</button>
			</div>
		</aside>
	);
}
