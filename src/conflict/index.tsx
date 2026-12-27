export type {
  ConflictAnswer,
  ConflictDetails,
  ConflictPick,
  ConflictSide,
  ConflictStatus,
  ConflictTime,
} from "../core/conflict";
export {
  type Clash,
  type Combined,
  type Merge,
  type MergeInput,
  mergeRecords,
} from "../core/conflict-merge";
export { Conflict } from "./conflict";
export type {
  ConflictField,
  ConflictLabels,
  ConflictPlacement,
  ConflictPlural,
  ConflictProps,
  ConflictVariant,
  UseConflictOptions,
  UseConflictResult,
} from "./types";
export { useConflict } from "./use-conflict";
