import {
	useEffect,
	useId,
	useRef,
	useState,
	useSyncExternalStore,
	type ReactNode,
} from "react";
import type { StandProvider } from "../../controller/standProvider";
import type { PendingCommand } from "../../data/pendingCommandTracker";
import { standConnection, pendingSummary } from "./statusModel";
import type { StatusBarPosition } from "../../layout/layoutConfigurations";
import styles from "./StatusBar.module.css";

interface Props {
	provider: StandProvider;
	position: StatusBarPosition;
	visible: boolean;
	menu: ReactNode;
}

function PendingList({ commands, emptyLabel }: {
	commands: readonly PendingCommand[];
	emptyLabel: string;
}) {
	if (commands.length === 0) return <p>{emptyLabel}</p>;

	return (
		<ul>
			{commands.map((command) => (
				<li key={command.id}>
					<strong>{command.label}</strong>
					<small>ID: {command.id}</small>
				</li>
			))}
		</ul>
	);
}

function connectionLabel(connected: boolean | undefined): string {
	if (connected === undefined) return "Unknown";
	return connected ? "Connected" : "Not Connected";
}

export function StatusBar({ provider, position, visible, menu }: Props) {
	const snapshot = useSyncExternalStore(provider.status.subscribe, provider.status.getSnapshot);
	const pending = useSyncExternalStore(provider.pending.subscribe, provider.pending.getSnapshot);
	const simulation = provider.kind === "simulation";
	const [detailsOpen, setDetailsOpen] = useState(false);
	const detailsRef = useRef<HTMLDivElement>(null);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const detailsId = useId();

	useEffect(() => {
		if (!visible || !detailsOpen) return;

		function onPointerDown(event: PointerEvent) {
			if (!(event.target instanceof Node)) return;
			const insideDetails = detailsRef.current?.contains(event.target);
			const insideTrigger = triggerRef.current?.contains(event.target);
			if (!insideDetails && !insideTrigger) setDetailsOpen(false);
		}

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

	const connected = standConnection(snapshot.streamConnected, snapshot.commandConnected);
	const connection = simulation ? "Simulation" : connectionLabel(connected);
	const connectionStyle = connected === undefined
		? undefined
		: connected ? styles.connected : styles.warning;
	const pendingText = pendingSummary(pending, provider.kind);
	const log = simulation ? undefined : snapshot.latestLog;
	const logText = log
		? `${log.severity} · ${log.tag}: ${log.message}`
		: "No error/critical log received";
	const severity = log ? "error" : connected === false ? "warning" : "info";

	return (
		<div
			className={`${styles.root} ${styles[position]} ${!visible ? styles.hidden : ""}`}
			data-severity={severity}
			data-position={position}
			role={visible ? "region" : undefined}
			aria-label={visible ? "Status bar" : undefined}
		>
			{/* The menu owns the recovery shortcut and must stay mounted. */}
			{menu}
			{visible && (
				<>
					<span className={styles.connection} title={simulation ? "Simulated stand" : "Last reported stand connection"}>
						Stand: <strong className={connectionStyle}>{connection}</strong>
					</span>
					<button
						ref={triggerRef}
						type="button"
						className={styles.summary}
						aria-expanded={detailsOpen}
						aria-controls={detailsId}
						aria-label={`Status details: Pending ${pendingText}${simulation ? "" : `. ${logText}`}`}
						onClick={() => setDetailsOpen((open) => !open)}
					>
						<span className={styles.pending} title={`Pending: ${pendingText}`}>
							Pending: {pendingText}
						</span>
						{!simulation && <span className={styles.message} title={logText}>{logText}</span>}
					</button>
					<span className={styles.srOnly} role="status">
						Stand: {connection}. Pending: {pendingText}. {!simulation && logText}
					</span>
					{detailsOpen && (
						<div
							ref={detailsRef}
							id={detailsId}
							className={styles.details}
							role="region"
							aria-label="Status details"
						>
							<h2>Stand {simulation ? "source" : "connection"}</h2>
							{simulation ? <p>Simulation</p> : (
								<>
									<p>Last reported: {connection}</p>
									<p>Telemetry: {connectionLabel(snapshot.streamConnected)}</p>
									<p>Commands: {connectionLabel(snapshot.commandConnected)}</p>
								</>
							)}
							<h2>Pending commands</h2>
							<PendingList
								commands={pending.commands}
								emptyLabel={pendingSummary(pending, provider.kind)}
							/>
							{!pending.available && pending.commands.length > 0 && (
								<p>Live updates unavailable</p>
							)}
							{!simulation && (
								<>
									<h2>Latest error / critical log</h2>
									{log ? (
										<>
											<p className={styles.error}>{logText}</p>
											<p>Source time: {log.timestampMicros} µs (monotonic)</p>
										</>
									) : <p>{logText}</p>}
								</>
							)}
						</div>
					)}
				</>
			)}
		</div>
	);
}
