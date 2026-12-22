import type { ReactNode } from "react";
import type { FeedbackAnimation, Surface } from "../react/context";

export type { FeedbackAnimation };

export type FeedbackPlacement = "inline" | "popover" | "modal" | "drawer" | "banner" | "tab";

export type FeedbackScale = "thumbs" | "faces" | "stars" | "numbers" | "nps" | "none";

export type FeedbackFollowUp = "comment" | "tags" | "both" | "none";

export type FeedbackReveal = "always" | "after-rating";

export type FeedbackResult = {
  /** Which scale produced `rating`. */
  scale: FeedbackScale;
  /** thumbs: 0 or 1; faces, stars, numbers: 1 to points; nps: 0 to 10; none: null. */
  rating: number | null;
  /** Trimmed; absent when empty or when the follow-up has no comment. */
  comment?: string;
  /** Absent when none were picked. */
  tags?: string[];
};

export type FeedbackLabels = {
  /** The panel's heading and accessible name; the tab's visible text. */
  title: string;
  /** Names the scale. */
  question: string;
  /** Under the low end of stars, numbers and nps; added to the lowest point's name. */
  low: string;
  /** Under the high end of stars, numbers and nps; added to the highest point's name. */
  high: string;
  placeholder: string;
  /** Accessible name of the comment field. */
  comment: string;
  /** Accessible name of the tag group. */
  tags: string;
  send: string;
  /** The send button's text while `onSubmit`'s promise is pending. */
  sending: string;
  thanks: string;
  /** Shown when `onSubmit` rejects or throws; the input is kept. */
  error: string;
  /** The launcher's name while open, and the panel's close button. */
  close: string;
  /** The launcher's name while closed. */
  open: string;
  /** Names of the down and up thumbs. */
  thumbs: [string, string];
  /** Names of the five faces, worst first. */
  faces: [string, string, string, string, string];
  /** Names of the three faces, worst first. */
  faces3: [string, string, string];
  /** A star's name; `{n}` is its value, `{max}` the count. */
  star: string;
};

export type FeedbackProps = {
  placement?: FeedbackPlacement;
  scale?: FeedbackScale;
  /** faces: 3 or 5; numbers: 5 or 7. Anything else is 5. */
  points?: number;
  followUp?: FeedbackFollowUp;
  reveal?: FeedbackReveal;
  /** The choices of a `tags` or `both` follow-up. */
  tags?: string[];
  /** The corner or edge of popover, tab and drawer. Default `end`. */
  position?: "end" | "start";
  surface?: Surface;
  /** How a pressed point answers. Default `pop`; the motion lives in feedback.css. */
  animation?: FeedbackAnimation;
  /** Forces a colour scheme; without it the widget follows the OS. */
  theme?: "light" | "dark";
  /** Controlled open state of the floating placements. */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  labels?: Partial<FeedbackLabels>;
  /** A promise shows a sending state; a rejection returns to the form with the error label. */
  onSubmit: (result: FeedbackResult) => void | Promise<void>;
  /** Replaces the thank-you body. */
  thanks?: ReactNode;
  /** Rendered above the send button: a consent checkbox, a screenshot picker. */
  children?: ReactNode;
  unstyled?: boolean;
  className?: string;
};
