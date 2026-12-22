import { type ActionButtonComponent, createActionButton } from "./shared/button";
import { Slot } from "./slot";

/** The chat's button: the shared one, able to hand rendering to a host child with `asChild`. */
export const ActionButton: ActionButtonComponent = /* @__PURE__ */ createActionButton(Slot);
