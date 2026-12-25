import { forwardRef, type ButtonHTMLAttributes } from "react";

export type ConsoleButtonVariant_t =
	| "module-action"
	| "module-icon"
	| "settings";

export interface ConsoleButtonProps
	extends ButtonHTMLAttributes<HTMLButtonElement> {
	variant?: ConsoleButtonVariant_t;
}

const variantClasses: Record<ConsoleButtonVariant_t, string> = {
	"module-action":
		"min-h-[23px] rounded-[3px] border border-console-border bg-console-raised px-[6px] py-[3px] font-console text-console-control leading-none text-console-text-primary cursor-pointer hover:border-console-text-secondary focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:text-console-text-muted",
	"module-icon":
		"rounded-[3px] border border-console-border bg-console-raised px-[6px] py-[3px] font-console text-console-control leading-none text-console-text-primary cursor-pointer hover:border-console-text-secondary hover:bg-console-panel focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-[-2px] disabled:cursor-not-allowed disabled:text-console-text-muted",
	settings:
		"rounded-[3px] border border-console-border bg-console-raised px-[6px] py-[3px] font-console text-console-control text-console-text-primary cursor-pointer hover:border-console-text-secondary focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-[-2px] disabled:cursor-not-allowed disabled:text-console-text-muted",
};

/** Shared compact button styling for console module actions and settings. */
export const ConsoleButton = forwardRef<HTMLButtonElement, ConsoleButtonProps>(
	function ConsoleButton(
		{ variant = "module-action", className = "", ...buttonProps },
		ref,
	) {
		return (
			<button
				{...buttonProps}
				ref={ref}
				className={`${variantClasses[variant]} ${className}`.trim()}
			/>
		);
	},
);
