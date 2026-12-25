import { useEffect, useState } from "react";
import { ModuleFrame, MODULE_STATUS } from "../../components/ModuleFrame";
import { canRequestValve } from "../../controller/UIController";
import { evaluateModeTransition } from "../../controller/modeRules";
import {
	OPERATING_MODE,
	VALVES,
	COMMAND_KIND,
	COMMAND_STATUS,
	VALVE_TARGET,
	VALVE_STATE,
	useStandMode,
	validateFireTiming,
	type CommandActivity,
	type CommandRecord,
	type FireTiming,
	type OperatingMode_t,
	type ValveTarget_t,
	type UIController,
	type ValveStates,
} from "../../controller";

interface Props {
	controller: UIController;
	isAffected?: boolean;
}

const MODE_LABELS: Record<OperatingMode_t, string> = {
	[OPERATING_MODE.Safe]: OPERATING_MODE.Safe,
	[OPERATING_MODE.Checkout]: "Checkout",
	[OPERATING_MODE.OxFill]: "Ox fill",
	[OPERATING_MODE.PressurizationFire]: "Press / Fire",
};

/** Reported = green; pending = dashed orange; available = solid orange. */
function buttonOutline(
	reported: boolean,
	pending: boolean,
	available: boolean,
): string {
	if (pending)
		return "border-console-accent border-dashed bg-console-raised text-console-text-primary";
	if (reported)
		return "border-console-success bg-console-raised text-console-text-primary";
	if (available)
		return "border-console-accent bg-console-raised text-console-text-primary";
	return "border-console-border bg-console-panel text-console-text-secondary";
}

/** Empty input stays invalid; Number("") incorrectly converts an empty field to zero. */
function parseMicros(value: string): number {
	const text = value.trim();
	return /^-?\d+$/.test(text) ? Number(text) : Number.NaN;
}

/** Shared demo/live controls. Displayed values follow received reports, not local requests. */
export function ModeControlsModule({ controller, isAffected = false }: Props) {
	const mode = useStandMode(controller);
	const [valves, setValves] = useState<ValveStates | null>(() =>
		controller.getValveStates(),
	);
	const [activity, setActivity] = useState<readonly CommandActivity[]>(() =>
		controller.getCommandActivity(),
	);
	const [history, setHistory] = useState<readonly CommandRecord[]>(() =>
		controller.getCommandHistory(),
	);
	const [lastRequestId, setLastRequestId] = useState<string | null>(null);
	const [requestError, setRequestError] = useState<string | null>(null);
	const [fireInputs, setFireInputs] = useState({
		burn_time_micros: "",
		ignition_offset_micros: "",
		propellants_offset_micros: "",
	});

	useEffect(() => controller.subscribeToValves(setValves), [controller]);
	useEffect(
		() => controller.subscribeToCommandActivity(setActivity),
		[controller],
	);
	useEffect(
		() => controller.subscribeToCommandHistory(setHistory),
		[controller],
	);

	/** Handles submit request. */
	function submitRequest(send: () => string): void {
		try {
			setLastRequestId(send());
			setRequestError(null);
		} catch (error) {
			setRequestError(error instanceof Error ? error.message : String(error));
		}
	}

	/** Fire values are signed/unsigned integer microseconds as in Control::Fire. */
	const timing: FireTiming = {
		burn_time_micros: parseMicros(fireInputs.burn_time_micros),
		ignition_offset_micros: parseMicros(fireInputs.ignition_offset_micros),
		propellants_offset_micros: parseMicros(
			fireInputs.propellants_offset_micros,
		),
	};
	const timingErrors = validateFireTiming(timing);
	const hasFireInput = Object.values(fireInputs).some(
		(value) => value.trim().length > 0,
	);
	const pendingFire = activity.some(
		(request) => request.kind === COMMAND_KIND.Fire,
	);
	const pendingMode = activity.some(
		(request) => request.kind === COMMAND_KIND.Mode,
	);
	const permittedValves = VALVES.filter(({ id }) => canRequestValve(mode, id));
	const lastRecord = history.find((record) => record.id === lastRequestId);

	/** Handles feedback. */
	function feedback(): string {
		if (requestError) return requestError;
		if (!lastRequestId) return "No requests yet";
		if (!lastRecord) return `${lastRequestId}: no longer in recent history`;
		const subject =
			lastRecord.kind === COMMAND_KIND.Mode
				? `Mode ${lastRecord.target}`
				: lastRecord.kind === COMMAND_KIND.Valve
					? `Valve ${lastRecord.valve} ${lastRecord.target}`
					: "Fire";
		switch (lastRecord.status) {
			case COMMAND_STATUS.Sent:
				return `${subject}: request sent (${lastRecord.id})`;
			case COMMAND_STATUS.Applied:
				return `${subject}: applied locally (${lastRecord.id})`;
			case COMMAND_STATUS.Accepted:
				return `${subject}: accepted (${lastRecord.id})`;
			case COMMAND_STATUS.Reported:
				return `${subject}: matching state report (${lastRecord.id})`;
			case COMMAND_STATUS.Rejected:
				return `${subject}: rejected — ${lastRecord.detail}`;
			case COMMAND_STATUS.Uncertain:
				return `${subject}: outcome uncertain — ${lastRecord.detail}`;
			case COMMAND_STATUS.SendFailed:
				return `${subject}: could not publish — ${lastRecord.detail}`;
		}
	}

	return (
		<ModuleFrame
			title="Mode & valve control"
			status={MODULE_STATUS.Warning}
			statusLabel="NILE controls"
			className={isAffected ? "affected-module" : ""}
		>
			<div className="flex min-h-0 min-w-0 flex-1 flex-col gap-[7px] overflow-y-auto text-[0.71rem]">
				<div className="flex flex-wrap items-center gap-x-[9px] gap-y-1 border border-console-border bg-console-sidebar px-2 py-[6px]">
					<span className="text-console-label text-console-text-muted">
						Operator mode
					</span>
					<strong className="text-console-emphasis">
						{mode ? MODE_LABELS[mode] : VALVE_STATE.Unknown}
					</strong>
					<span className="ml-auto text-console-label text-console-text-muted">
						Green: report · Orange: request
					</span>
				</div>

				<div
					className="grid grid-cols-2 gap-[5px]"
					aria-label="Request stand mode"
				>
					{Object.values(OPERATING_MODE).map((target) => {
						const assessment = evaluateModeTransition(mode, target, valves);
						const pending = activity.find(
							(request) =>
								request.kind === COMMAND_KIND.Mode && request.target === target,
						);
						const blocked = target !== OPERATING_MODE.Safe && pendingMode;
						const available = assessment.eligible && !blocked;
						const reported = mode === target;
						const disabled = !available || Boolean(pending);
						const status = pending
							? "Pending"
							: reported
								? "Reported"
								: available
									? "Available"
									: "Unavailable";
						return (
							<button
								key={target}
								type="button"
								className={`min-w-0 min-h-[35px] flex flex-wrap items-center justify-between gap-x-[5px] gap-y-[2px] rounded-[4px] border-2 px-[7px] py-1 text-center cursor-pointer focus-visible:outline-2 focus-visible:outline-console-text-primary focus-visible:outline-offset-2 enabled:hover:bg-console-panel disabled:cursor-not-allowed ${buttonOutline(reported, Boolean(pending), available)}`}
								disabled={disabled}
								aria-pressed={reported}
								title={
									pending
										? "Awaiting command response or stand report"
										: blocked
											? "Another mode request is pending"
											: assessment.reasons.join("; ") || status
								}
								onClick={() =>
									submitRequest(() => controller.requestMode(target))
								}
							>
								<span>{MODE_LABELS[target]}</span>
								<small
									className={`text-console-micro ${pending ? "text-console-accent" : reported ? "text-console-success" : available ? "text-console-text-secondary" : "text-console-text-muted"}`}
								>
									{status}
								</small>
							</button>
						);
					})}
				</div>

				<div className="flex flex-wrap items-baseline justify-between gap-x-[7px] gap-y-[2px]">
					<strong className="text-[0.69rem]">Valve controls</strong>
					<span className="text-console-label text-console-text-muted">
						{permittedValves.length} available · report ≠ physical feedback
					</span>
				</div>
				{permittedValves.length === 0 ? (
					<p className="m-0 border border-console-border p-[7px] text-console-text-muted">
						Manual valve controls unavailable in this reported mode.
					</p>
				) : (
					<div className="flex flex-col gap-1">
						{permittedValves.map(({ id, label }) => {
							const reported = valves?.[id] ?? VALVE_STATE.Unknown;
							const pending = activity.find(
								(
									request,
								): request is Extract<
									CommandActivity,
									{ kind: typeof COMMAND_KIND.Valve }
								> =>
									request.kind === COMMAND_KIND.Valve && request.valve === id,
							);
							return (
								<div
									className="grid grid-cols-[minmax(0,1fr)_minmax(100px,40%)] items-center gap-[6px] rounded border border-console-border px-[7px] py-[5px]"
									key={id}
								>
									<div className="flex min-w-0 flex-col gap-[2px]">
										<span className="font-semibold wrap-anywhere">
											{label}{" "}
											<span className="text-console-label font-normal text-console-text-muted">
												{id}
											</span>
										</span>
										<span className="text-console-data text-console-text-muted">
											Reported:{" "}
											<strong className="text-console-text-primary">
												{reported}
											</strong>
											{pending?.status === COMMAND_STATUS.Uncertain
												? " · Outcome uncertain"
												: pending
													? " · Pending"
													: ""}
										</span>
									</div>
									<div className="grid grid-cols-2 gap-1">
										{Object.values(VALVE_TARGET).map(
											(target: ValveTarget_t) => {
												const isPending = pending?.target === target;
												const isReported = reported === target;
												const status = isPending
													? "Pending"
													: isReported
														? "Reported"
														: "Available";
												return (
													<button
														key={target}
														type="button"
														className={`min-w-0 min-h-[29px] rounded-[4px] border-2 px-1 py-[3px] text-[0.67rem] text-center cursor-pointer focus-visible:outline-2 focus-visible:outline-console-text-primary focus-visible:outline-offset-2 enabled:hover:bg-console-panel disabled:cursor-not-allowed ${buttonOutline(isReported, isPending, true)}`}
														disabled={Boolean(pending)}
														aria-pressed={isReported}
														aria-label={`${target === VALVE_TARGET.Open ? "Open" : "Close"} ${label}; ${status}`}
														title={`${label}: ${target === VALVE_TARGET.Open ? "Open" : "Close"}. ${status}.`}
														onClick={() =>
															submitRequest(() =>
																controller.requestValve(id, target),
															)
														}
													>
														{target === VALVE_TARGET.Open ? "Open" : "Close"}
													</button>
												);
											},
										)}
									</div>
								</div>
							);
						})}
					</div>
				)}

				{mode === OPERATING_MODE.PressurizationFire && (
					<form
						className="flex flex-col gap-[6px] border-t border-console-border pt-[7px]"
						onSubmit={(event) => {
							event.preventDefault();
							submitRequest(() => controller.requestFire(timing));
						}}
					>
						<div className="flex flex-wrap items-baseline justify-between gap-x-[7px] gap-y-[2px]">
							<strong className="text-[0.69rem]">Fire timing</strong>
							<span className="text-console-label text-console-text-muted">
								All values in µs
							</span>
						</div>
						<div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,125px),1fr))] gap-[5px]">
							{(
								[
									["burn_time_micros", "Burn time"],
									["ignition_offset_micros", "Ignition offset"],
									["propellants_offset_micros", "Propellant offset"],
								] as const
							).map(([key, label]) => (
								<label
									key={key}
									className="flex flex-col gap-[3px] text-console-data text-console-text-muted"
								>
									<span>{label} (µs)</span>
									<input
										type="text"
										className="w-full min-w-0 rounded-[3px] border border-console-border bg-console-raised p-[6px] text-console-text-primary focus-visible:outline-2 focus-visible:outline-console-accent"
										inputMode="numeric"
										value={fireInputs[key]}
										onChange={(event) =>
											setFireInputs((previous) => ({
												...previous,
												[key]: event.target.value,
											}))
										}
										placeholder="Required"
									/>
								</label>
							))}
						</div>
						{timingErrors.length > 0 && hasFireInput && (
							<span className="text-console-data text-console-accent">
								{timingErrors.join("; ")}
							</span>
						)}
						<button
							className="self-start rounded border border-console-accent bg-console-raised px-3 py-[6px] text-console-text-primary cursor-pointer focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:text-console-text-secondary"
							type="submit"
							disabled={timingErrors.length > 0 || pendingFire || pendingMode}
							title="Send Fire timing command"
						>
							{pendingFire ? "Fire request pending" : "Fire"}
						</button>
						<span className="text-console-data text-console-text-muted">
							Command acceptance does not confirm physical execution.
						</span>
					</form>
				)}
				<p
					className="m-0 wrap-anywhere border-t border-console-border pt-[5px] text-console-detail text-console-text-muted"
					role="status"
				>
					{feedback()}
				</p>
			</div>
		</ModuleFrame>
	);
}
