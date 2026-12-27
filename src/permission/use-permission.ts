import { useEffect, useMemo, useRef } from "react";
import {
  type AccessState,
  createPermission,
  type PermissionKind,
  type PermissionOptions,
  type PermissionStore,
} from "../core/permission";
import { useStore } from "../react/shared/use-store";

export type UsePermissionOptions = PermissionOptions & {
  /** Every change, including the first check. */
  onStatusChange?: (state: AccessState) => void;
};

export type UsePermissionResult = Pick<AccessState, "status" | "permissions" | "prompting"> & {
  /** Asks. Call it from a press. */
  request(): Promise<void>;
};

const whole = (s: AccessState) => s;

/** The store of one component: started on mount, and stopped, camera included, on unmount. */
export function useAccess(options: UsePermissionOptions): [PermissionStore, AccessState] {
  const latest = useRef(options);
  latest.current = options;
  const names = options.permissions.join();
  const store = useMemo(
    () =>
      createPermission({
        permissions: names.split(",") as PermissionKind[],
        // Read when needed, so the host's latest callbacks run.
        get onGrant() {
          return latest.current.onGrant;
        },
        get request() {
          return latest.current.request;
        },
      }),
    [names],
  );
  useEffect(() => store.start(), [store]);

  const access = useStore(store, whole);
  const told = useRef(access);
  useEffect(() => {
    // Strict mode runs effects twice; each state is reported once.
    if (told.current === access) return;
    told.current = access;
    if (access.status !== "checking") latest.current.onStatusChange?.(access);
  }, [access]);
  return [store, access];
}

/** Ask for permissions with your own UI. Nothing prompts until `request` is called. */
export function usePermission(options: UsePermissionOptions): UsePermissionResult {
  const [store, { status, permissions, prompting }] = useAccess(options);
  return { status, permissions, prompting, request: store.request };
}
