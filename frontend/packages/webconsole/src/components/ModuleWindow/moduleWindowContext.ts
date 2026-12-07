import { createContext } from "react";

export interface ModuleWindowActions {
    poppedOut: boolean;
    onToggleWindow?: () => void;
    onRemove?: () => void;
    showRemove: boolean;
    headerHidden: boolean;
}

export const ModuleWindowContext = createContext<ModuleWindowActions | null>(null);
