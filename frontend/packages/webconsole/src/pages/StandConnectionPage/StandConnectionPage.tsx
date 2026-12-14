import { useState, useSyncExternalStore } from "react";
import {
	COMMAND_ADDRESS_TOPIC,
	STREAM_ADDRESS_TOPIC,
} from "../../data/connections/standConnectionTopics";
import { requestStandConnection } from "../../data/connections/standConnectionRequests";
import { EntryScreen } from "../EntryScreen/EntryScreen";
import entryStyles from "../EntryScreen/EntryScreen.module.css";
import styles from "./StandConnectionPage.module.css";

const STREAM_ADDRESS_STORAGE_KEY = "riverdash:stand-stream-address";
const COMMAND_ADDRESS_STORAGE_KEY = "riverdash:stand-command-address";

interface StandConnectionPageProps {
	source: {
		subscribe: (callback: () => void) => () => void;
		getSnapshot: () => {
			streamAddress?: string;
			commandAddress?: string;
			streamConnected?: boolean;
			commandConnected?: boolean;
		};
	};
	onOpenDashboard: () => void;
	onOpenDemo: () => void;
}

/** Reads saved address. */
function readSavedAddress(key: string): string {
	try {
		return window.localStorage.getItem(key) ?? "";
	} catch {
		return "";
	}
}

/** Save address. */
function saveAddress(key: string, value: string) {
	try {
		if (value.length === 0) window.localStorage.removeItem(key);
		else window.localStorage.setItem(key, value);
	} catch {
		// The address remains usable for the current page even when storage is unavailable.
	}
}

/** Handles connection label. */
function connectionLabel(connected: boolean | undefined): string {
	if (connected === undefined) return "Unknown";
	return connected ? "Connected" : "Not Connected";
}

/** Renders the EndpointControl component. */
function EndpointControl({
	label,
	topic,
	storageKey,
	address,
	connected,
}: {
	label: string;
	topic: typeof COMMAND_ADDRESS_TOPIC | typeof STREAM_ADDRESS_TOPIC;
	storageKey: string;
	address: string | undefined;
	connected: boolean | undefined;
}) {
	const [value, setValue] = useState(
		() => address || readSavedAddress(storageKey),
	);
	const [edited, setEdited] = useState(false);
	const [error, setError] = useState("");
	const [submitted, setSubmitted] = useState<string>();
	const [submitting, setSubmitting] = useState(false);
	const displayedValue = edited ? value : address || value;

	/** Update value. */
	function updateValue(next: string) {
		setValue(next);
		setEdited(true);
		setError("");
		setSubmitted(undefined);
	}

	/** Handles connect. */
	async function connect() {
		if (submitting) return;
		setSubmitting(true);
		setError("");
		setSubmitted(undefined);
		try {
			const requested = await requestStandConnection(topic, displayedValue);
			saveAddress(storageKey, requested);
			setValue(requested);
			setSubmitted(requested);
			setEdited(true);
		} catch (cause) {
			setError(
				cause instanceof Error
					? cause.message
					: "Could not publish the address.",
			);
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<section className={styles.endpoint} aria-label={`${label} connection`}>
			<div className={styles.endpointHeading}>
				<h2>{label}</h2>
				<p
					className={styles.connection}
					title="Last backend connection report; not confirmation of the entered address"
					data-connected={
						connected === undefined ? "unknown" : String(connected)
					}
				>
					<span className={styles.dot} aria-hidden="true" />
					<span>Last report:</span> <span>{connectionLabel(connected)}</span>
				</p>
			</div>
			<p className={styles.report}>
				Reported address: {address || "Not reported"}
			</p>
			<div className={styles.addressRow}>
				<input
					id={`${topic}-address`}
					className={styles.address}
					aria-label={`${label} address`}
					value={displayedValue}
					onChange={(event) => updateValue(event.currentTarget.value)}
					disabled={submitting}
					autoComplete="off"
					spellCheck={false}
				/>
				<button
					type="button"
					className={styles.connectButton}
					disabled={submitting}
					onClick={() => void connect()}
				>
					{submitting ? "Sending…" : "Connect"}
				</button>
			</div>
			{submitted && (
				<p className={styles.report} role="status">
					Address submitted. Connection status is reported separately by the
					backend.
				</p>
			)}
			{error && (
				<p className={styles.error} role="alert">
					{error}
				</p>
			)}
		</section>
	);
}

/** Lets the operator configure each backend endpoint independently before opening the live console. */
export function StandConnectionPage({
	source,
	onOpenDashboard,
	onOpenDemo,
}: StandConnectionPageProps) {
	const status = useSyncExternalStore(source.subscribe, source.getSnapshot);
	return (
		<EntryScreen
			context="RIVER DASH / LOCAL OPERATOR"
			eyebrow="STAND CONNECTION"
			title="Connect to NILE"
			description="Configure telemetry and command connections, then open the live console."
			footer="NILE Console · Local operator access"
		>
			<div
				className={styles.endpoints}
				aria-label="Stand connections"
				aria-live="polite"
			>
				<EndpointControl
					label="Telemetry stream"
					topic={STREAM_ADDRESS_TOPIC}
					storageKey={STREAM_ADDRESS_STORAGE_KEY}
					address={status.streamAddress}
					connected={status.streamConnected}
				/>
				<EndpointControl
					label="Command connection"
					topic={COMMAND_ADDRESS_TOPIC}
					storageKey={COMMAND_ADDRESS_STORAGE_KEY}
					address={status.commandAddress}
					connected={status.commandConnected}
				/>
			</div>
			<p className={styles.hint}>
				The indicators show the last backend reports, not confirmation of an
				edited or submitted address. You can open the live dashboard while
				either connection is unknown or disconnected.
			</p>
			<button
				type="button"
				className={entryStyles.submit}
				onClick={onOpenDashboard}
			>
				Open live dashboard <span aria-hidden="true">→</span>
			</button>
			<button type="button" className={styles.demo} onClick={onOpenDemo}>
				Open demo mode
			</button>
		</EntryScreen>
	);
}
