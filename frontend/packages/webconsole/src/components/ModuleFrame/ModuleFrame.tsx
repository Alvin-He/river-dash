import { useContext, type ReactNode } from "react";
import { ModuleWindowContext } from "../ModuleWindow/moduleWindowContext";
import styles from "./ModuleFrame.module.css";
import { MODULE_STATUS, type ModuleStatus_t } from "./moduleStatus";
import "./ModuleFrame.effects.css";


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
	return (
		<section className={`${styles.module} ${className}`}>
			<header
				className={`${styles.header} drag-handle`}
				hidden={windowActions?.headerHidden}
				onMouseDown={windowActions?.poppedOut ? event => event.stopPropagation() : undefined}
				onTouchStart={windowActions?.poppedOut ? event => event.stopPropagation() : undefined}
			>
				<span className={styles.grip} aria-hidden="true">⠿</span>
				<h2>{title}</h2>
				{statusLabel && (
					<span className={`${styles.status} ${styles[status]}`}>
						{statusLabel}
					</span>
				)}
                {(actions || windowActions?.onToggleWindow || windowActions?.showRemove) && (
                    <div className={styles.actions}>
                        {actions}
                        {windowActions?.onToggleWindow && (
                            <button type="button" className={styles.windowAction}
                                title={windowActions.poppedOut ? `Dock ${title}` : `Pop out ${title}`}
                                aria-label={windowActions.poppedOut ? `Dock ${title}` : `Pop out ${title}`}
                                onClick={windowActions.onToggleWindow}>
                                {windowActions.poppedOut ? "↙" : "↗"}
                            </button>
                        )}
                        {windowActions?.showRemove && (
                            <button type="button" className={styles.removeAction}
                                title={windowActions.onRemove ? `Remove ${title}` : "Unlock layout editing to remove modules"}
                                aria-label={`Remove ${title}`} disabled={!windowActions.onRemove}
                                onClick={windowActions.onRemove}>×</button>
                        )}
                    </div>
                )}
			</header>
			<div className={styles.content}>{children}</div>
		</section>
	);
}
