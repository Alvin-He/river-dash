/** Shortcuts must not interfere with operators typing into controls. */
export function isTextEditingTarget(target: EventTarget | null): boolean {
	return (
		target instanceof Element &&
		Boolean(
			target.closest(
				'input:not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"]',
			),
		)
	);
}
