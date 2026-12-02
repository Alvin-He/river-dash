import {
	useCallback,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
	type ReactNode,
} from "react";
import type { DashboardDataSource } from "../../data/types";
import { originLabel } from "../../data/originLabel";
import type { OperatorEventLog } from "../../controller/OperatorEventLog";
import {
	formatAge,
	relevantEvents,
	statusSeverity,
	summarizeTelemetry,
} from "./statusModel";
import styles from "./StatusBar.module.css";

export type StatusBarPosition = "top" | "bottom";

interface Props {
	position: StatusBarPosition;
	visible: boolean;
	dataSource: DashboardDataSource;
	eventLog: OperatorEventLog;
	consoleError?: string;
	menu: ReactNode;
}

const stateLabels = {
	waiting: "Awaiting first sample",
	unmonitored: "No verified silence limit",
	current: "Within receipt limit",
	stale: "Stale receipt",
	unknown: "Receipt time unknown",
};

export function StatusBar({
	position,
	visible,
	dataSource,
	eventLog,
	consoleError,
	menu,
}: Props) {
	const [now, setNow] = useState(Date.now);
	const subscribeData = useCallback(
		(listener: () => void) =>
			dataSource.subscribe(() => {
				setNow(Date.now());
				listener();
			}),
		[dataSource],
	);
	const getData = useCallback(() => dataSource.getSnapshot(), [dataSource]);
	const snapshot = useSyncExternalStore(subscribeData, getData);
	const subscribe = useCallback(
		(listener: () => void) => eventLog.subscribe(listener),
		[eventLog],
	);
	const getEvents = useCallback(() => eventLog.snapshot(), [eventLog]);
	const events = useSyncExternalStore(subscribe, getEvents);
	const [detailsOpen, setDetailsOpen] = useState(false);
	const detailsRef = useRef<HTMLDivElement>(null);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const detailsId = useId();
	useEffect(() => {
		const tick = () => setNow(Date.now());
		const timer = window.setInterval(tick, 500);
		document.addEventListener("visibilitychange", tick);
		return () => {
			window.clearInterval(timer);
			document.removeEventListener("visibilitychange", tick);
		};
	}, []);
	const telemetry = summarizeTelemetry(snapshot, now);
	const messages = useMemo(() => relevantEvents(events), [events]);
	const latest = messages[0];
	const severity = statusSeverity(telemetry.stale, latest, consoleError);
	const message = consoleError
		? `Console error: ${consoleError}`
		: latest
			? `Mock · ${latest.severity.toUpperCase()} · ${latest.kind}: ${latest.message}`
			: "No command or console messages";
	useEffect(() => {
		if (!visible || !detailsOpen) return;
		function onPointerDown(event: PointerEvent) {
			if (
				event.target instanceof Node &&
				!detailsRef.current?.contains(event.target) &&
				!triggerRef.current?.contains(event.target)
			)
				setDetailsOpen(false);
		}
		function onKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") {
				setDetailsOpen(false);
				triggerRef.current?.focus();
			}
			if (event.shiftKey && ["m", "s"].includes(event.key.toLowerCase()))
				setDetailsOpen(false);
		}
		document.addEventListener("pointerdown", onPointerDown);
		window.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("pointerdown", onPointerDown);
			window.removeEventListener("keydown", onKeyDown);
		};
	}, [visible, detailsOpen]);
	const summary = telemetry.stale
		? `${telemetry.stale} stale`
		: telemetry.waiting
			? `${telemetry.waiting} awaiting data`
			: !telemetry.feeds.length
				? snapshot.origin === "live" && !snapshot.channels.length
					? "No stream topics"
					: "No feed metadata"
				: telemetry.unknown
					? "Receipt time unknown"
					: telemetry.unmonitored
						? "Freshness unverified"
						: "Within receipt limits";
	return (
		<div
			className={`${styles.root} ${styles[position]} ${!visible ? styles.hidden : ""}`}
			data-severity={severity}
			data-position={position}
			role={visible ? "region" : undefined}
			aria-label={visible ? "Status bar" : undefined}
		>
			{/* Keep menu mounted when hidden so Shift+M still works. */}
			{menu}
			{visible && (
				<>
					<div
						className={styles.origin}
						title="Data origin, not stand connectivity"
					>
						{originLabel(snapshot.origin)}
					</div>
					<button
						ref={triggerRef}
						type="button"
						className={styles.telemetry}
						aria-expanded={detailsOpen}
						aria-controls={detailsId}
						onClick={() => setDetailsOpen((open) => !open)}
						aria-label={`Status details: ${summary}`}
						title="View telemetry receipt details and recent messages"
					>
						<span className={telemetry.stale ? styles.warning : undefined}>
							{" "}
							{summary}
						</span>
						{telemetry.oldestAgeMs !== undefined && (
							<span className={styles.age}>
								{" "}
								· Oldest receipt {formatAge(telemetry.oldestAgeMs)}
							</span>
						)}
					</button>
					{severity !== "info" && (
						<span className={styles.severity}>
							{severity === "error" ? "Error" : "Warning"}
						</span>
					)}
					<span className={styles.message} title={message}>
						{message}
					</span>
					{/* Announce severity transitions, not the continuously changing age. */}
					<span className={styles.srOnly} role="status">
						{summary}. {message}
					</span>
					{detailsOpen && (
						<div
							ref={detailsRef}
							id={detailsId}
							className={styles.details}
							role="region"
							aria-label="Status details"
						>
							<h2>Telemetry receipt</h2>
							<p>
								Time since browser receipt, not sensor age or connection health.
								Only feeds with verified limits can be marked stale.
							</p>
							{!telemetry.feeds.length && (
								<p>No telemetry feed metadata available.</p>
							)}
							<ul>
								{telemetry.feeds.map((feed) => (
									<li
										key={feed.id}
										className={
											feed.state === "stale" ? styles.warning : undefined
										}
									>
										<strong>{feed.id}</strong>
										<span>
											{stateLabels[feed.state]} · {formatAge(feed.ageMs)}
											{feed.maxSilenceMs !== undefined &&
											snapshot.origin !== "replay"
												? ` / limit ${feed.maxSilenceMs / 1000}s`
												: ""}
										</span>
									</li>
								))}
							</ul>
							<h2>Recent messages</h2>
							<p>
								Controller messages are simulated, even with Stream telemetry
								selected. History is not an active alarm list.
							</p>
							{consoleError && (
								<p className={styles.error}>Console: {consoleError}</p>
							)}
							{!messages.length && <p>No messages yet.</p>}
							<ul>
								{messages.slice(0, 20).map((event) => (
									<li
										key={event.id}
										className={
											event.severity === "error"
												? styles.error
												: event.severity === "warning"
													? styles.warning
													: undefined
										}
									>
										<strong>
											{event.severity.toUpperCase()} · Mock {event.kind}
										</strong>
										<span>{event.message}</span>
										<small>
											{new Date(event.occurredAt).toLocaleTimeString()}
										</small>
									</li>
								))}
							</ul>
						</div>
					)}
				</>
			)}
		</div>
	);
}
