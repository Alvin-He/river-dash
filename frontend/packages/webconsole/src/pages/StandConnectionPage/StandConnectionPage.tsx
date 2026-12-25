import { useState, useSyncExternalStore } from "react";
import {
	COMMAND_ADDRESS_TOPIC,
	STREAM_ADDRESS_TOPIC,
} from "../../protocol/nileTopics";
import { requestStandConnection } from "../../data/connections/standConnectionRequests";
import { EntryScreen } from "../EntryScreen/EntryScreen";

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
	const connectionClass =
		connected === undefined
			? "text-console-text-muted"
			: connected
				? "text-console-success"
				: "text-console-caution";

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
		<section
			className="min-w-0 rounded-md border border-console-border bg-console-canvas p-[13px]"
			aria-label={`${label} connection`}
		>
			<div className="mb-2.5 flex items-center justify-between gap-3">
				<h2 className="m-0 text-console-heading font-[650] text-console-text-primary">
					{label}
				</h2>
				<p
					className={`m-0 inline-flex items-center gap-[6px] text-console-caption ${connectionClass}`}
					title="Last backend connection report; not confirmation of the entered address"
					data-connected={
						connected === undefined ? "unknown" : String(connected)
					}
				>
					<span
						className="size-[7px] rounded-full bg-current"
						aria-hidden="true"
					/>
					<span>Last report:</span> <span>{connectionLabel(connected)}</span>
				</p>
			</div>
			<p className="my-[6px] mb-2 wrap-anywhere text-console-caption text-console-text-secondary">
				Reported address: {address || "Not reported"}
			</p>
			<div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
				<input
					id={`${topic}-address`}
					className="box-border h-11 w-full min-w-0 rounded-[5px] border border-console-border bg-console-panel px-[11px] py-2.5 text-console-body text-console-text-primary focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-2"
					aria-label={`${label} address`}
					value={displayedValue}
					onChange={(event) => updateValue(event.currentTarget.value)}
					disabled={submitting}
					autoComplete="off"
					spellCheck={false}
				/>
				<button
					type="button"
					className="h-11 min-w-[88px] rounded-[5px] border border-transparent bg-console-accent px-3 text-console-body font-bold text-console-canvas cursor-pointer hover:brightness-110 focus-visible:outline-2 focus-visible:outline-console-text-primary focus-visible:outline-offset-3 disabled:cursor-default disabled:opacity-55"
					disabled={submitting}
					onClick={() => void connect()}
				>
					{submitting ? "Sending…" : "Connect"}
				</button>
			</div>
			{submitted && (
				<p
					className="my-[6px] mb-2 wrap-anywhere text-console-caption text-console-text-secondary"
					role="status"
				>
					Address submitted. Connection status is reported separately by the
					backend.
				</p>
			)}
			{error && (
				<p
					className="mt-2 text-console-caption text-console-error"
					role="alert"
				>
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
				className="mb-[18px] grid gap-3"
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
			<p className="mb-[18px] text-console-body leading-[1.5] text-console-text-secondary">
				The indicators show the last backend reports, not confirmation of an
				edited or submitted address. You can open the live dashboard while
				either connection is unknown or disconnected.
			</p>
			<button
				type="button"
				className="mt-[6px] flex h-[45px] w-full items-center justify-center gap-[11px] rounded-[5px] border border-transparent bg-console-accent text-console-heading font-bold text-console-canvas cursor-pointer transition-[filter] duration-[120ms] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-console-text-primary focus-visible:outline-offset-3"
				onClick={onOpenDashboard}
			>
				Open live dashboard <span aria-hidden="true">→</span>
			</button>
			<button
				type="button"
				className="mt-2.5 min-h-11 w-full rounded-[5px] border border-console-border bg-transparent text-console-heading font-semibold text-console-text-primary cursor-pointer hover:bg-console-raised focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-3"
				onClick={onOpenDemo}
			>
				Open demo mode
			</button>
		</EntryScreen>
	);
}
