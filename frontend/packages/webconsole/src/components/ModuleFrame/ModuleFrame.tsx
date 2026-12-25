import { useContext, type ReactNode } from "react";
import { ModuleWindowContext } from "../ModuleWindow/moduleWindowContext";
import { MODULE_STATUS, type ModuleStatus_t } from "./moduleStatus";
import "./ModuleFrame.effects.css";

const statusClasses: Record<ModuleStatus_t, string> = {
	[MODULE_STATUS.Live]: "text-console-success",
	[MODULE_STATUS.Idle]: "text-console-text-muted",
	[MODULE_STATUS.Warning]: "text-console-caution",
	[MODULE_STATUS.Error]: "text-console-error",
};

interface ModuleFrameProps {
	children: ReactNode;
	title: string;
	status?: ModuleStatus_t;
	statusLabel?: string;
	actions?: ReactNode;
	className?: string;
}

/**
 * Shared visual shell for every dashboard module.
 *
 * The dashboard canvas controls positioning and resizing. Feature modules own
 * only their domain-specific content and render it inside this frame.
 */
export function ModuleFrame({
	children,
	title,
	status = MODULE_STATUS.Idle,
	statusLabel,
	actions,
	className = "",
}: ModuleFrameProps) {
	const windowActions = useContext(ModuleWindowContext);
	const actionSpacing = statusLabel ? "ml-0" : "ml-auto";
	return (
		<section
			className={`flex h-full min-h-0 flex-col overflow-hidden rounded-[5px] border border-console-border bg-console-panel text-console-text-primary ${className}`}
		>
			<header
				className="drag-handle flex h-[30px] flex-none select-none items-center gap-[7px] border-b border-console-border bg-console-raised px-2 cursor-grab active:cursor-grabbing"
				hidden={windowActions?.headerHidden}
				onMouseDown={
					windowActions?.poppedOut
						? (event) => event.stopPropagation()
						: undefined
				}
				onTouchStart={
					windowActions?.poppedOut
						? (event) => event.stopPropagation()
						: undefined
				}
			>
				<span className="text-sm text-console-text-muted" aria-hidden="true">
					⠿
				</span>
				<h2 className="m-0 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-xs font-medium text-console-text-primary">
					{title}
				</h2>
				{statusLabel && (
					<span
						className={`ml-auto font-console-mono text-[0.625rem] uppercase ${statusClasses[status]}`}
					>
						{statusLabel}
					</span>
				)}
				{(actions ||
					windowActions?.onToggleWindow ||
					windowActions?.showRemove) && (
					<div className={`flex shrink-0 items-center gap-1 ${actionSpacing}`}>
						{actions}
						{windowActions?.onToggleWindow && (
							<button
								type="button"
								className="grid size-[23px] place-items-center rounded-[3px] bg-transparent p-0 text-base leading-none text-console-text-secondary cursor-pointer hover:bg-console-panel hover:text-console-text-primary focus-visible:bg-console-panel focus-visible:text-console-text-primary"
								title={
									windowActions.poppedOut ? `Dock ${title}` : `Pop out ${title}`
								}
								aria-label={
									windowActions.poppedOut ? `Dock ${title}` : `Pop out ${title}`
								}
								onClick={windowActions.onToggleWindow}
							>
								{windowActions.poppedOut ? "↙" : "↗"}
							</button>
						)}
						{windowActions?.showRemove && (
							<button
								type="button"
								className="min-h-[23px] rounded-[3px] border border-console-border bg-console-raised px-[6px] py-[3px] font-console text-console-control leading-none text-console-text-primary cursor-pointer enabled:hover:border-console-text-secondary focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-[-2px] disabled:cursor-not-allowed disabled:text-console-text-muted"
								title={
									windowActions.onRemove
										? `Remove ${title}`
										: "Unlock layout editing to remove modules"
								}
								aria-label={`Remove ${title}`}
								disabled={!windowActions.onRemove}
								onClick={windowActions.onRemove}
							>
								×
							</button>
						)}
					</div>
				)}
			</header>
			<div className="flex min-h-0 flex-1 overflow-hidden p-2">{children}</div>
		</section>
	);
}
