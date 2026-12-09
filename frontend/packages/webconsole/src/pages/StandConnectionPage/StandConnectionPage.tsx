import { useSyncExternalStore } from "react";
import { EntryScreen } from "../EntryScreen/EntryScreen";
import entryStyles from "../EntryScreen/EntryScreen.module.css";
import styles from "./StandConnectionPage.module.css";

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

function connectionLabel(connected: boolean | undefined): string {
	if (connected === undefined) return "Unknown";
	return connected ? "Connected" : "Not Connected";
}

function EndpointReport({ label, address, connected }: {
	label: string;
	address: string | undefined;
	connected: boolean | undefined;
}) {
	return (
		<div className={styles.endpoint}>
			<dt>{label}</dt>
			<dd className={styles.address}>{address ?? "Not reported"}</dd>
			<dd className={styles.connection} data-connected={connected === undefined ? "unknown" : String(connected)}>
				<span className={styles.dot} aria-hidden="true" />
				{connectionLabel(connected)}
			</dd>
		</div>
	);
}

/** Displays the backend's existing connection reports without sending address or command writes. */
export function StandConnectionPage({ source, onOpenDashboard, onOpenDemo }: StandConnectionPageProps) {
	const status = useSyncExternalStore(source.subscribe, source.getSnapshot);
	return (
		<EntryScreen
			context="RIVER DASH / LOCAL OPERATOR"
			eyebrow="STAND CONNECTION"
			title="Connect to NILE"
			description="Check the stand connection before opening the live console."
			footer="NILE Console · Local operator access"
		>
			<dl className={styles.endpoints} aria-label="Stand connection reports" aria-live="polite">
				<EndpointReport label="Telemetry address" address={status.streamAddress} connected={status.streamConnected} />
				<EndpointReport label="Command address" address={status.commandAddress} connected={status.commandConnected} />
			</dl>
			<p className={styles.hint}>Addresses are configured on the backend. Connection states reflect the latest reports.</p>
			<button type="button" className={entryStyles.submit} onClick={onOpenDashboard}>
				Open live dashboard <span aria-hidden="true">→</span>
			</button>
			<button type="button" className={styles.demo} onClick={onOpenDemo}>Open demo mode</button>
		</EntryScreen>
	);
}
