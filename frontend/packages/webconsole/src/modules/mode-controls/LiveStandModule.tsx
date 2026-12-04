import { useSyncExternalStore } from "react";
import { ModuleFrame } from "../../components/ModuleFrame";
import type { LiveStandController } from "../../controller/liveStandController";
import styles from "./ModeControlsModule.module.css";

interface Props {
	controller: LiveStandController;
	isAffected?: boolean;
}

export function LiveStandModule({ controller, isAffected = false }: Props) {
	const { classification, valves } = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
	return (
		<ModuleFrame
			title="Stand state"
			status="idle"
			statusLabel="Monitoring only"
			className={isAffected ? "affected-module" : ""}
		>
			<div className={styles.container}>
				<div className={styles.modeSummary}>
					<span className={styles.label}>System state class</span>
					<strong>{classification ?? "Unavailable"}</strong>
				</div>
				<div className={styles.heading}><strong>Reported valve states</strong></div>
				<div className={styles.valveList}>
					{valves.length === 0 && <span>Unavailable</span>}
					{valves.map(({ id, label, state, ambiguous }) => (
						<div key={id} className={styles.valveRow}>
							<span className={styles.valveName}>{label}</span>
							<span className={styles.valveReport}>
								<strong>{ambiguous ? "Ambiguous report" : state ?? "Unavailable"}</strong>
							</span>
						</div>
					))}
				</div>
			</div>
		</ModuleFrame>
	);
}
