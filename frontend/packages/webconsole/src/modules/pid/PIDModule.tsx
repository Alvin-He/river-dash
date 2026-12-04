import { ModuleFrame } from "../../components/ModuleFrame";
import type { DashboardDataSource } from "../../data/types";
import { DiagramPanel } from "./DiagramPanel";

interface PIDModuleProps {
	title: string;
	dataSource?: DashboardDataSource;
	isAffected?: boolean;
}

export function PIDModule({
	title,
	dataSource,
	isAffected = false,
}: PIDModuleProps) {
	return (
		<ModuleFrame title={title} className={isAffected ? "affected-module" : ""}>
			<DiagramPanel dataSource={dataSource} />
		</ModuleFrame>
	);
}
