import { ActionButton } from "./button";
import { createLauncher, type LauncherComponent } from "./shared/launcher";

export type { LauncherProps } from "./shared/launcher";

// The chat's launcher is the shared one, with a Slot for `asChild`; the root supplies its unread
// name and badge.
export const Launcher: LauncherComponent = /* @__PURE__ */ createLauncher(ActionButton);
