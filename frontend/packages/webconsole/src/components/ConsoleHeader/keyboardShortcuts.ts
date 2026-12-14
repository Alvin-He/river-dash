/** Shortcuts must not interfere with operators typing into controls. */
export function isTextEditingTarget(target: EventTarget | null): boolean {
	return (
		target !== null &&
		"closest" in target &&
		typeof target.closest === "function" &&
		Boolean(
			target.closest(
				'input:not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"]',
			),
		)
	);
}

/** Match an unmodified Shift+letter shortcut outside editable controls. */
export function matchesShiftShortcut(
	event: KeyboardEvent,
	key: string,
): boolean {
	return (
		event.shiftKey &&
		!event.ctrlKey &&
		!event.altKey &&
		!event.metaKey &&
		!event.defaultPrevented &&
		!event.isComposing &&
		!event.repeat &&
		event.key.toLowerCase() === key.toLowerCase() &&
		!isTextEditingTarget(event.target)
	);
}
