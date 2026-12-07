import { useSyncExternalStore } from "react";
import type { StandProvider } from "../../controller/standProvider";
import { connectionLabel } from "../../data/standConnectionTopics";
import styles from "./ConsoleMenu.module.css";

interface Props {
	source: StandProvider["status"];
}

export function StandConnectionDetails({ source }: Props) {
	const status = useSyncExternalStore(source.subscribe, source.getSnapshot);

	return (
		<>
			<dl className={styles.connectionDetails}>
				<dt>Telemetry address</dt>
				<dd>{status.streamAddress ?? "Not reported"}</dd>
				<dt>Telemetry connection</dt>
				<dd>{connectionLabel(status.streamConnected)}</dd>
				<dt>Command address</dt>
				<dd>{status.commandAddress ?? "Not reported"}</dd>
				<dt>Command connection</dt>
				<dd>{connectionLabel(status.commandConnected)}</dd>
			</dl>
			<p className={styles.hint}>Addresses are configured on the backend.</p>
		</>
	);
}
