import {
	useEffect,
	useId,
	useRef,
	useState,
	useSyncExternalStore,
	type ReactNode,
} from "react";
import { pendingCommandSource } from "../../data/commands/pendingCommandSource";
import { mergePendingCommands } from "../../data/commands/pendingCommandTracker";
import type { PendingCommand } from "../../protocol/commandMessages";
import { VALVES } from "../../controller/valves";
import type {
	UIController,
	CommandActivity,
} from "../../controller/UIController";
import { standConnection, pendingSummary } from "./statusModel";
import { statusSource } from "../../data/status/statusSource";
import {
	DASHBOARD_PROVIDER_KIND,
	type DashboardProviderKind_t,
} from "../../contracts/dashboardProvider";
import {
	STATUS_BAR_POSITION,
	type StatusBarPosition_t,
} from "../../layout/layoutConstants";
import { EVENT_SEVERITY } from "../../config/eventEnums";
import {
	COMMAND_KIND,
	COMMAND_STATUS,
	OPERATING_MODE,
	VALVE_TARGET,
} from "../../controller/topics";

const positionClasses: Record<StatusBarPosition_t, string> = {
	[STATUS_BAR_POSITION.Top]: "order-[-1] border-b border-console-border",
	[STATUS_BAR_POSITION.Bottom]: "order-[1] border-t border-console-border",
};

interface Props {
	position: StatusBarPosition_t;
	visible: boolean;
	menu: ReactNode;
	provider?: DashboardProviderKind_t;
	controller?: Pick<
		UIController,
		"getCommandActivity" | "subscribeToCommandActivity"
	>;
}

/** Handles pending list. */
function PendingList({
	commands,
	emptyLabel,
}: {
	commands: readonly PendingCommand[];
	emptyLabel: string;
}) {
	if (commands.length === 0)
		return <p className="mb-2.5 leading-[1.5]">{emptyLabel}</p>;

	return (
		<ul className="mb-3.5 list-none p-0">
			{commands.map((command) => (
				<li
					key={command.id}
					className="grid gap-1 border-b border-console-border py-[7px] wrap-anywhere"
				>
					<strong>{command.label}</strong>
					<small className="text-console-text-muted">ID: {command.id}</small>
				</li>
			))}
		</ul>
	);
}

/** Handles connection label. */
function connectionLabel(connected: boolean | undefined): string {
	if (connected === undefined) return "Unknown";
	return connected ? "Connected" : "Not Connected";
}

/** Handles local pending. */
function localPending(activity: readonly CommandActivity[]): PendingCommand[] {
	return activity
		.filter((request) => request.status !== COMMAND_STATUS.Accepted)
		.map((request) => {
			const label =
				request.kind === COMMAND_KIND.Mode
					? request.target === OPERATING_MODE.Safe
						? "Safe"
						: `Mode: ${request.target}`
					: request.kind === COMMAND_KIND.Valve
						? `${VALVES.find(({ id }) => id === request.valve)?.label ?? request.valve}: ${request.target === VALVE_TARGET.Open ? "Open" : "Close"}`
						: "Fire";
			return {
				id: request.id,
				label:
					request.status === COMMAND_STATUS.Uncertain
						? `${label} (outcome uncertain)`
						: label,
			};
		});
}

/** Renders the StatusBar component. */
export function StatusBar({
	position,
	visible,
	menu,
	provider = DASHBOARD_PROVIDER_KIND.Live,
	controller,
}: Props) {
	const snapshot = useSyncExternalStore(
		statusSource.subscribe,
		statusSource.getSnapshot,
	);
	const observed = useSyncExternalStore(
		pendingCommandSource.subscribe,
		pendingCommandSource.getSnapshot,
	);
	const [activity, setActivity] = useState<readonly CommandActivity[]>(
		() => controller?.getCommandActivity() ?? [],
	);
	useEffect(
		() => controller?.subscribeToCommandActivity(setActivity),
		[controller],
	);
	// Demo already publishes its requests synchronously through local GDT.
	const pending =
		provider === DASHBOARD_PROVIDER_KIND.Live && controller
			? mergePendingCommands(observed, localPending(activity))
			: observed;
	const [detailsOpen, setDetailsOpen] = useState(false);
	const detailsRef = useRef<HTMLDivElement>(null);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const detailsId = useId();

	useEffect(() => {
		if (!visible || !detailsOpen) return;

		/** Handles pointer down. */
		function onPointerDown(event: PointerEvent) {
			if (!(event.target instanceof Node)) return;
			const insideDetails = detailsRef.current?.contains(event.target);
			const insideTrigger = triggerRef.current?.contains(event.target);
			if (!insideDetails && !insideTrigger) setDetailsOpen(false);
		}

		/** Handles key down. */
		function onKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") {
				setDetailsOpen(false);
				triggerRef.current?.focus();
			}
			if (event.shiftKey && ["m", "s"].includes(event.key.toLowerCase())) {
				setDetailsOpen(false);
			}
		}

		document.addEventListener("pointerdown", onPointerDown);
		window.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("pointerdown", onPointerDown);
			window.removeEventListener("keydown", onKeyDown);
		};
	}, [visible, detailsOpen]);

	const connected =
		provider === DASHBOARD_PROVIDER_KIND.Demo
			? undefined
			: standConnection(snapshot.streamConnected, snapshot.commandConnected);
	const connection =
		provider === DASHBOARD_PROVIDER_KIND.Demo
			? "Simulation"
			: connectionLabel(connected);
	const connectionClass =
		connected === undefined
			? ""
			: connected
				? "text-console-success"
				: "text-console-caution";
	const pendingText = pendingSummary(pending, provider);
	const log =
		provider === DASHBOARD_PROVIDER_KIND.Live ? snapshot.latestLog : undefined;
	const logText = log
		? `${log.severity} · ${log.tag}: ${log.message}`
		: "No error/critical log received";
	const severity =
		provider === DASHBOARD_PROVIDER_KIND.Demo
			? EVENT_SEVERITY.Info
			: log
				? EVENT_SEVERITY.Error
				: connected === false
					? EVENT_SEVERITY.Warning
					: EVENT_SEVERITY.Info;
	const toneClass =
		severity === EVENT_SEVERITY.Warning
			? "bg-console-warning-surface text-console-caution"
			: severity === EVENT_SEVERITY.Error
				? "bg-console-error-surface text-console-error"
				: "bg-console-sidebar text-console-text-secondary";
	const positionClass = visible
		? `relative ${positionClasses[position]}`
		: "absolute top-0 right-0 border-0 p-0";
	const sizeClass = visible ? "h-8" : "h-0";
	const detailsPositionClass =
		position === STATUS_BAR_POSITION.Top
			? "top-[calc(100%+4px)]"
			: "bottom-[calc(100%+4px)]";

	return (
		<div
			className={`${positionClass} z-[200] flex ${sizeClass} min-w-0 flex-none items-center gap-2 px-2 text-console-body whitespace-nowrap max-[680px]:gap-1 ${toneClass}`}
			data-severity={severity}
			data-position={position}
			role={visible ? "region" : undefined}
			aria-label={visible ? "Status bar" : undefined}
		>
			{/* The menu owns the recovery shortcut and must stay mounted. */}
			{menu}
			{visible && (
				<>
					<span className="flex-none" title="Last reported stand connection">
						Stand: <strong className={connectionClass}>{connection}</strong>
					</span>
					<button
						ref={triggerRef}
						type="button"
						className="flex min-w-0 flex-[1_1_0%] items-center gap-2 bg-transparent py-1 text-left text-inherit whitespace-nowrap cursor-pointer hover:bg-console-raised focus-visible:outline-2 focus-visible:outline-console-accent max-[680px]:gap-1"
						aria-expanded={detailsOpen}
						aria-controls={detailsId}
						aria-label={`Status details: Pending ${pendingText}. ${logText}`}
						onClick={() => setDetailsOpen((open) => !open)}
					>
						<span
							className="min-w-0 flex-[0_1_45%] overflow-hidden text-ellipsis border-l border-console-border pl-2 max-[680px]:pl-1"
							title={`Pending: ${pendingText}`}
						>
							Pending: {pendingText}
						</span>
						<span
							className="min-w-0 flex-[1_1_55%] overflow-hidden text-ellipsis border-l border-console-border pl-2 max-[680px]:pl-1"
							title={logText}
						>
							{logText}
						</span>
					</button>
					<span className="sr-only" role="status">
						Stand: {connection}. Pending: {pendingText}. {logText}
					</span>
					{detailsOpen && (
						<div
							ref={detailsRef}
							id={detailsId}
							className={`absolute right-2 w-[min(460px,calc(100vw-16px))] max-h-[calc(100dvh-48px)] overflow-auto overscroll-contain rounded-md border border-console-border bg-console-sidebar p-3.5 text-console-text-secondary whitespace-normal shadow-console-overlay ${detailsPositionClass}`}
							role="region"
							aria-label="Status details"
						>
							<h2 className="mb-1.5 text-console-heading text-console-text-primary">
								Stand connection
							</h2>
							<p className="mb-2.5 leading-[1.5]">
								Last reported: {connection}
							</p>
							{provider === DASHBOARD_PROVIDER_KIND.Live && (
								<>
									<p className="mb-2.5 leading-[1.5]">
										Telemetry: {connectionLabel(snapshot.streamConnected)}
									</p>
									<p className="mb-2.5 leading-[1.5]">
										Commands: {connectionLabel(snapshot.commandConnected)}
									</p>
								</>
							)}
							<h2 className="mb-1.5 text-console-heading text-console-text-primary">
								Pending commands —{" "}
								{provider === DASHBOARD_PROVIDER_KIND.Demo
									? "Simulation"
									: "Live"}
							</h2>
							<PendingList
								commands={pending.commands}
								emptyLabel={pending.available ? "None observed" : "Unavailable"}
							/>
							{pending.commands.length > 0 && !pending.available && (
								<p className="mb-2.5 leading-[1.5]">
									{provider === DASHBOARD_PROVIDER_KIND.Demo
										? "Simulation updates unavailable"
										: "Live updates unavailable"}
								</p>
							)}
							{provider === DASHBOARD_PROVIDER_KIND.Live && (
								<h2 className="mb-1.5 text-console-heading text-console-text-primary">
									Latest error / critical log
								</h2>
							)}
							{provider === DASHBOARD_PROVIDER_KIND.Live &&
								(log ? (
									<>
										<p className="mb-2.5 leading-[1.5] text-console-error">
											{logText}
										</p>
										<p className="mb-2.5 leading-[1.5]">
											Source time: {log.timestampMicros} µs (monotonic)
										</p>
									</>
								) : (
									<p className="mb-2.5 leading-[1.5]">{logText}</p>
								))}
						</div>
					)}
				</>
			)}
		</div>
	);
}
