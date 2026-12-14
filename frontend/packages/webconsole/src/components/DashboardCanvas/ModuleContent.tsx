import type { GdtTopicBinding as GdtTopicBindingConfig } from "../../data/gdt/gdtBinding";
import { MODULE_KIND, type ModuleKind_t } from "../../layout/dashboardLayout";
import type { StandSimulator } from "../../controller/simulators/MockStand";
import type { OperatorEventReader } from "../../controller/OperatorEventLog";
import type { UIController } from "../../controller/UIController";
import {
	DASHBOARD_PROVIDER_KIND,
	type DashboardProviderKind_t,
} from "../../data/providers/providerReload";
import type { DataOrigin_t } from "../../data/telemetry/types";
import { MockStandModule } from "../../modules/mock-stand/MockStandModule";
import { ModeControlsModule } from "../../modules/mode-controls/ModeControlsModule";
import { OperatorEventsModule } from "../../modules/operator-events/OperatorEventsModule";
import { PlaceholderModule } from "../../modules/placeholder";
import { PIDModule } from "../../modules/pid/PIDModule";
import {
	TelemetryModule,
	type TelemetryModuleHandle,
} from "../../modules/telemetry";
import {
	TimeSeriesGraphModule,
	type TimeSeriesGraphHandle,
} from "../../modules/time-series-graph";

interface ModuleContentProps {
	id: string;
	kind: ModuleKind_t;
	label: string;
	settingsStorageKey?: string;
	origin: DataOrigin_t;
	provider: DashboardProviderKind_t;
	readOnly: boolean;
	controller?: UIController;
	simulator?: StandSimulator;
	eventLog: OperatorEventReader;
	isAffected: boolean;
	draggedBinding: GdtTopicBindingConfig | null;
	onBindingDragStart: (binding: GdtTopicBindingConfig) => void;
	onBindingDragEnd: () => void;
	onGraphRef: (id: string, handle: TimeSeriesGraphHandle | null) => void;
	onTelemetryRef: (id: string, handle: TelemetryModuleHandle | null) => void;
}

/** Renders feature content inside the shared movable module window. */
export function ModuleContent({
	id,
	kind,
	label,
	settingsStorageKey,
	origin,
	provider,
	readOnly,
	controller,
	simulator,
	eventLog,
	isAffected,
	draggedBinding,
	onBindingDragStart,
	onBindingDragEnd,
	onGraphRef,
	onTelemetryRef,
}: ModuleContentProps) {
	/** Binds this module instance to its graph settings handle. */
	function bindGraphRef(handle: TimeSeriesGraphHandle | null) {
		onGraphRef(id, handle);
	}

	/** Binds this module instance to its telemetry settings handle. */
	function bindTelemetryRef(handle: TelemetryModuleHandle | null) {
		onTelemetryRef(id, handle);
	}

	if (kind === MODULE_KIND.Graphs)
		return (
			<TimeSeriesGraphModule
				origin={origin}
				ref={bindGraphRef}
				storageKey={settingsStorageKey}
				title={label}
				isAffected={isAffected}
				draggedGdtBinding={draggedBinding}
				onGdtBindingDragEnd={onBindingDragEnd}
			/>
		);

	if (kind === MODULE_KIND.Telemetry)
		return (
			<TelemetryModule
				ref={bindTelemetryRef}
				origin={origin}
				storageKey={settingsStorageKey}
				title={label}
				isAffected={isAffected}
				onBindingDragStart={onBindingDragStart}
				onBindingDragEnd={onBindingDragEnd}
			/>
		);

	return renderOperationalModule({
		kind,
		provider,
		readOnly,
		controller,
		simulator,
		eventLog,
		isAffected,
	});
}

/** Selects the operational panel or its existing unavailable-state placeholder. */
function renderOperationalModule({
	kind,
	provider,
	readOnly,
	controller,
	simulator,
	eventLog,
	isAffected,
}: Pick<
	ModuleContentProps,
	| "kind"
	| "provider"
	| "readOnly"
	| "controller"
	| "simulator"
	| "eventLog"
	| "isAffected"
>) {
	switch (kind) {
		case MODULE_KIND.Pressure:
			if (readOnly || provider === DASHBOARD_PROVIDER_KIND.Live)
				return (
					<PlaceholderModule
						title="Stand simulator"
						message={
							provider === DASHBOARD_PROVIDER_KIND.Live
								? "The stand simulator is only available in Demo mode."
								: "View-only access — simulator controls are unavailable"
						}
						isAffected={isAffected}
					/>
				);
			if (simulator && controller)
				return (
					<MockStandModule
						controller={controller}
						simulator={simulator}
						isAffected={isAffected}
					/>
				);
			return (
				<PlaceholderModule
					title="Stand simulator"
					message="The demo simulator is unavailable."
					isAffected={isAffected}
				/>
			);
		case MODULE_KIND.Controls:
			if (readOnly || !controller)
				return (
					<PlaceholderModule
						title="Mode & Valve Control"
						message="View-only access — operator commands are unavailable"
						isAffected={isAffected}
					/>
				);
			return (
				<ModeControlsModule controller={controller} isAffected={isAffected} />
			);
		case MODULE_KIND.Events:
			return <OperatorEventsModule log={eventLog} isAffected={isAffected} />;
		case MODULE_KIND.Pid:
			return <PIDModule title="P&ID" isAffected={isAffected} />;
		default:
			return (
				<PlaceholderModule
					title={kind}
					message="This module is unavailable."
					isAffected={isAffected}
				/>
			);
	}
}
