import { ModuleFrame } from "../../components/ModuleFrame";

interface PlaceholderModuleProps {
	title: string;
	isAffected?: boolean;
	message?: string;
}

/** Temporary module content used until each dashboard feature is implemented. */
export function PlaceholderModule({
	title,
	isAffected = false,
	message,
}: PlaceholderModuleProps) {
	return (
		<ModuleFrame title={title} className={isAffected ? "affected-module" : ""}>
			<div className="grid h-full place-content-center gap-[6px] text-center text-console-small">
				{message ?? "Placeholder module"}
			</div>
		</ModuleFrame>
	);
}
