import { useEffect, useState } from "react";
import { ModuleFrame, MODULE_STATUS } from "../../components/ModuleFrame";
import {
	OPERATING_MODE,
	COMMAND_KIND,
	VALVES,
	useStandMode,
	type OperatingMode_t,
	type DemoStandPendingRequest,
	type DemoStandAcceptedMode,
	type DemoStandAcceptedValve,
	type DemoStandSimulator,
	type UIController,
	type ValveId_t,
	type ValveState_t,
	VALVE_STATE,
} from "../../controller";

const controlClass =
	"min-h-[27px] rounded border border-console-border bg-console-raised px-[7px] py-[3px] text-console-compact text-console-text-primary";
const buttonClass = `${controlClass} cursor-pointer hover:border-console-accent`;

interface Props {
	controller: UIController;
	simulator: DemoStandSimulator;
	isAffected?: boolean;
}

/** Describe request. */
function describeRequest(command: DemoStandPendingRequest): string {
	switch (command.kind) {
		case COMMAND_KIND.Mode:
			return `${command.id}: Request ${command.mode}`;
		case COMMAND_KIND.Valve:
			return `${command.id}: ${command.valve} → ${command.target}`;
		case COMMAND_KIND.Fire:
			return `${command.id}: Demo Fire timing request (no hardware)`;
	}
}

/** Manual simulator controls; never represent actual NILE stand operations. */
export function DemoStandModule({
	controller,
	simulator,
	isAffected = false,
}: Props) {
	const mode = useStandMode(controller);
	const [autoProcessing, setAutoProcessing] = useState(() =>
		simulator.isAutoProcessing(),
	);
	const [valve, setValve] = useState<ValveId_t>(VALVES[0].id);
	const [state, setState] = useState<ValveState_t>(VALVE_STATE.Closed);
	const [pending, setPending] = useState<readonly DemoStandPendingRequest[]>(
		() => simulator.getPendingRequests(),
	);
	const [acceptedModes, setAcceptedModes] = useState<
		readonly DemoStandAcceptedMode[]
	>(() => simulator.getAcceptedModeReports());
	const [acceptedValves, setAcceptedValves] = useState<
		readonly DemoStandAcceptedValve[]
	>(() => simulator.getAcceptedValveReports());
	const [feedback, setFeedback] = useState("");

	useEffect(
		() =>
			simulator.subscribeToQueue(() => {
				setPending(simulator.getPendingRequests());
				setAcceptedModes(simulator.getAcceptedModeReports());
				setAcceptedValves(simulator.getAcceptedValveReports());
			}),
		[simulator],
	);

	/** Handles change auto processing. */
	function changeAutoProcessing(enabled: boolean): void {
		simulator.setAutoProcessing(enabled);
		setAutoProcessing(enabled);
		setFeedback(
			enabled
				? "Auto demo enabled: requests receive simulated responses and later reports"
				: "Manual demo enabled: evaluate requests and publish reports separately",
		);
	}

	/** Handles respond. */
	function respond(shouldAccept: boolean): void {
		const result = simulator.respondToPending(shouldAccept);
		setFeedback(result?.message ?? "No requests waiting");
	}

	/** Report accepted mode. */
	function reportAcceptedMode(): void {
		const report = simulator.publishAcceptedModeReport();
		setFeedback(
			report
				? `Simulated stand reported ${report.mode} (request ${report.id})`
				: "No accepted mode request awaiting a report",
		);
	}

	/** Report accepted valve. */
	function reportAcceptedValve(): void {
		const report = simulator.publishAcceptedValveReport();
		setFeedback(
			report
				? `Simulated valve report ${report.valve}=${report.target} (request ${report.id})`
				: "No accepted valve request awaiting a report",
		);
	}

	return (
		<ModuleFrame
			title="Demo stand simulator"
			status={MODULE_STATUS.Warning}
			statusLabel="Simulation"
			className={isAffected ? "affected-module" : ""}
		>
			<div className="flex min-h-0 w-full flex-col gap-[9px] overflow-y-auto text-console-compact">
				<p className="m-0 leading-[1.35] text-console-text-secondary">
					Demo simulator. Requests, responses, and stand reports are separate;
					this panel does not send commands to the stand.
				</p>
				<label className="flex cursor-pointer items-start gap-2 text-console-small leading-[1.4] text-console-text-muted">
					<input
						type="checkbox"
						className="mt-[2px] flex-none accent-console-accent"
						checked={autoProcessing}
						onChange={(event) => changeAutoProcessing(event.target.checked)}
					/>
					Auto-process Demo commands and publish simulated reports
				</label>
				<p className="m-0 leading-[1.35] text-console-text-secondary">
					{autoProcessing
						? "Mode and valve buttons now update simulated reports automatically. Disable auto mode to test delays and rejections."
						: "Manual mode: evaluate requests, then publish accepted reports to update the UI."}
				</p>

				<label className="text-console-text-muted" htmlFor="demo-stand-mode">
					Reported mode
				</label>
				<select
					className={controlClass}
					id="demo-stand-mode"
					value={mode ?? ""}
					onChange={(event) =>
						simulator.reportMode(event.target.value as OperatingMode_t)
					}
				>
					<option value="" disabled>
						Unknown
					</option>
					{Object.values(OPERATING_MODE).map((value) => (
						<option value={value} key={value}>
							{value}
						</option>
					))}
				</select>
				<button
					type="button"
					className={buttonClass}
					onClick={() => simulator.reportMode(OPERATING_MODE.Safe)}
				>
					Simulate stand entering SAFE
				</button>
				<button
					type="button"
					className={buttonClass}
					onClick={() => simulator.clearReportedMode()}
				>
					Clear mode report
				</button>

				<label className="text-console-text-muted" htmlFor="mock-valve">
					Valve report
				</label>
				<select
					className={controlClass}
					id="mock-valve"
					value={valve}
					onChange={(event) => setValve(event.target.value as ValveId_t)}
				>
					{VALVES.map(({ id, label }) => (
						<option key={id} value={id}>
							{label}
						</option>
					))}
				</select>
				<select
					className={controlClass}
					aria-label="Valve state to report"
					value={state}
					onChange={(event) => setState(event.target.value as ValveState_t)}
				>
					{Object.values(VALVE_STATE).map((value) => (
						<option value={value} key={value}>
							{value}
						</option>
					))}
				</select>
				<button
					type="button"
					className={buttonClass}
					onClick={() => simulator.reportValve(valve, state)}
				>
					Publish valve report
				</button>
				<button
					type="button"
					className={buttonClass}
					onClick={() => simulator.clearValveReports()}
				>
					Clear valve reports
				</button>

				{autoProcessing ? (
					<p
						className="m-0 leading-[1.35] text-console-text-secondary"
						role="status"
					>
						Demo processing: {pending.length} queued,{" "}
						{acceptedModes.length + acceptedValves.length} awaiting separate
						reports.
					</p>
				) : (
					<>
						<label className="text-console-text-muted">
							Queued Demo commands ({pending.length})
						</label>
						<p
							className="m-0 leading-[1.35] text-console-text-secondary"
							role="status"
						>
							{pending.length > 0
								? pending.map(describeRequest).join(" · ")
								: "No pending requests"}
						</p>
						<button
							type="button"
							className={buttonClass}
							disabled={pending.length === 0}
							onClick={() => respond(true)}
						>
							Evaluate next request (Demo)
						</button>
						<button
							type="button"
							className={buttonClass}
							disabled={pending.length === 0}
							onClick={() => respond(false)}
						>
							Reject next request (Demo)
						</button>
						<label className="text-console-text-muted">
							Accepted modes awaiting reports ({acceptedModes.length})
						</label>
						<p className="m-0 leading-[1.35] text-console-text-secondary">
							{acceptedModes.length > 0
								? acceptedModes
										.map(({ id, mode: target }) => `${id}: ${target}`)
										.join(" · ")
								: "None"}
						</p>
						<button
							type="button"
							className={buttonClass}
							disabled={acceptedModes.length === 0}
							onClick={reportAcceptedMode}
						>
							Publish accepted mode report (Demo)
						</button>
						<label className="text-console-text-muted">
							Accepted valves awaiting reports ({acceptedValves.length})
						</label>
						<p className="m-0 leading-[1.35] text-console-text-secondary">
							{acceptedValves.length > 0
								? acceptedValves
										.map(
											({ id, valve: idValve, target }) =>
												`${id}: ${idValve} → ${target}`,
										)
										.join(" · ")
								: "None"}
						</p>
						<button
							type="button"
							className={buttonClass}
							disabled={acceptedValves.length === 0}
							onClick={reportAcceptedValve}
						>
							Publish accepted valve report (Demo)
						</button>
					</>
				)}
				{feedback && (
					<p
						className="m-0 leading-[1.35] text-console-text-secondary"
						role="status"
					>
						{feedback}
					</p>
				)}
			</div>
		</ModuleFrame>
	);
}
