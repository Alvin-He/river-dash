import type { ReactNode } from "react";

interface SettingsSectionProps {
	legend: string;
	children: ReactNode;
}

/** Semantic, consistently styled grouping for related settings controls. */
export function SettingsSection({ legend, children }: SettingsSectionProps) {
	return (
		<fieldset className="m-0 mb-2.5 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-[7px] border border-console-border p-2">
			<legend className="font-semibold text-console-text-secondary">
				{legend}
			</legend>
			{children}
		</fieldset>
	);
}
