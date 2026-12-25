import {
	forwardRef,
	type KeyboardEventHandler,
	type ReactNode,
} from "react";
import { ConsoleButton } from "./ConsoleButton";

export interface SettingsPanelProps {
	id: string;
	label: string;
	title: string;
	closeLabel: string;
	width: "narrow" | "wide";
	overflow: "contained" | "panel";
	children: ReactNode;
	tabIndex?: number;
	onClose: () => void;
	onKeyDown?: KeyboardEventHandler<HTMLElement>;
}

const widthClasses = {
	narrow: "w-[min(420px,calc(100vw-32px))]",
	wide: "w-[min(480px,calc(100vw-32px))]",
} as const;

const overflowClasses = {
	contained: "flex min-h-0 flex-col overflow-hidden",
	panel: "overflow-y-auto overscroll-contain",
} as const;

const headerSpacingClasses = {
	contained: "mb-0",
	panel: "mb-2",
} as const;

/** Shared non-modal shell for settings panels, with caller-owned panel state. */
export const SettingsPanel = forwardRef<HTMLElement, SettingsPanelProps>(
	function SettingsPanel(
		{
			id,
			label,
			title,
			closeLabel,
			width,
			overflow,
			children,
			tabIndex,
			onClose,
			onKeyDown,
		},
		ref,
	) {
		return (
			<aside
				ref={ref}
				tabIndex={tabIndex}
				id={id}
				className={`fixed top-1/2 left-1/2 z-[1000] max-h-[min(80vh,720px)] ${widthClasses[width]} -translate-x-1/2 -translate-y-1/2 rounded-[5px] border border-console-text-muted bg-console-panel p-[10px] text-console-panel-copy text-console-text-primary shadow-console-dialog ${overflowClasses[overflow]}`}
				aria-label={label}
				onKeyDown={onKeyDown}
			>
				<div
					className={`${headerSpacingClasses[overflow]} flex flex-none items-center justify-between gap-[6px]`}
				>
					<h2 className="m-0 text-console-panel-heading">
						{title}
					</h2>
					<ConsoleButton
						type="button"
						variant="settings"
						aria-label={closeLabel}
						onClick={onClose}
					>
						×
					</ConsoleButton>
				</div>
				{children}
			</aside>
		);
	},
);
