import { describe, expect, it } from "vitest";
import { matchesShiftShortcut } from "./keyboardShortcuts";

function keyEvent(overrides: Partial<KeyboardEvent> = {}): KeyboardEvent {
    return {
        key: "H", shiftKey: true, ctrlKey: false, altKey: false, metaKey: false,
        defaultPrevented: false, isComposing: false, repeat: false, target: null,
        ...overrides,
    } as KeyboardEvent;
}

describe("shared console shortcuts", () => {
    it("matches Shift plus the requested letter regardless of case", () => {
        expect(matchesShiftShortcut(keyEvent(), "h")).toBe(true);
        expect(matchesShiftShortcut(keyEvent({ key: "m" }), "M")).toBe(true);
        expect(matchesShiftShortcut(keyEvent(), "s")).toBe(false);
        expect(matchesShiftShortcut(keyEvent({ shiftKey: false }), "h")).toBe(false);
    });

    it("ignores extra modifiers, key repeats, composition and handled events", () => {
        for (const property of ["ctrlKey", "altKey", "metaKey", "repeat", "isComposing", "defaultPrevented"] as const) {
            expect(matchesShiftShortcut(keyEvent({ [property]: true }), "h")).toBe(false);
        }
    });

    it("ignores editable targets without depending on their document's DOM constructors", () => {
        const editable = { closest: () => ({}) } as unknown as EventTarget;
        const nonEditable = { closest: () => null } as unknown as EventTarget;
        expect(matchesShiftShortcut(keyEvent({ target: editable }), "h")).toBe(false);
        expect(matchesShiftShortcut(keyEvent({ target: nonEditable }), "h")).toBe(true);
    });
});
