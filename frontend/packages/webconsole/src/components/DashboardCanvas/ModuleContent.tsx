import type { GdtTopicBinding as GdtTopicBindingConfig } from "../../data/gdt/gdtBinding";
import { MODULE_KIND, type ModuleKind_t } from "../../layout/dashboardLayout";
import {
	DASHBOARD_PROVIDER_KIND
} from "../../contracts/dashboardProvider";
import { DemoStandModule } from "../../modules/demo-stand/DemoStandModule";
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
import type { StandProvider } from "../../controller/standProvider";

interface ModuleContentProps {
	id: string;
	kind: ModuleKind_t;
	label: string;
	settingsStorageKey?: string;
	provider: StandProvider;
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
	provider,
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
				provider={provider}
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
				provider={provider}
				ref={bindTelemetryRef}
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
		isAffected,
	});
}

/** Selects the operational panel or its existing unavailable-state placeholder. */
function renderOperationalModule({
	kind,
	provider,
	isAffected,
}: Pick<
	ModuleContentProps,
	| "kind"
	| "provider"
	| "isAffected"
>) {
	switch (kind) {
		case MODULE_KIND.Pressure:
			if (provider.kind === DASHBOARD_PROVIDER_KIND.Live)
				return (
					<PlaceholderModule
						title="Stand simulator"
						message={
							provider.kind === DASHBOARD_PROVIDER_KIND.Live
								? "The stand simulator is only available in Demo mode."
								: "The stand simulator is only available in Demo mode."
						}
						isAffected={isAffected}
					/>
				);
			if (provider.simulator && provider.controller)
				return (
					<DemoStandModule
						controller={provider.controller}
						simulator={provider.simulator}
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
			if (!provider.controller)
				return (
					<PlaceholderModule
						title="Mode & Valve Control"
						message="The stand controller is unavailable."
						isAffected={isAffected}
					/>
				);
			return (
				<ModeControlsModule controller={provider.controller} isAffected={isAffected} />
			);
		case MODULE_KIND.Events:
			return <OperatorEventsModule log={provider.eventLog} isAffected={isAffected} />;
		case MODULE_KIND.Pid:
			return <PIDModule title="P&ID" isAffected={isAffected} table={provider.table} />;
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
