import type { FeedbackLabels, FeedbackScale } from "./types";

/** Neutral English: no default assumes what is being rated. */
export const defaultFeedbackLabels: FeedbackLabels = {
  title: "Feedback",
  question: "How was your experience?",
  low: "Poor",
  high: "Excellent",
  placeholder: "Tell us more (optional)",
  comment: "Comment",
  tags: "Tags",
  send: "Send",
  sending: "Sending…",
  thanks: "Thanks for your feedback.",
  error: "Couldn't send. Please try again.",
  close: "Close feedback",
  open: "Give feedback",
  thumbs: ["Bad", "Good"],
  faces: ["Very bad", "Bad", "Okay", "Good", "Very good"],
  faces3: ["Bad", "Okay", "Good"],
  star: "{n} of {max}",
};

export type Point = { value: number; name: string };

const range = (from: number, to: number): number[] =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** Every point of a scale, low to high, with its accessible name. */
export function pointNames(scale: FeedbackScale, points: number, labels: FeedbackLabels): Point[] {
  if (scale === "thumbs") return labels.thumbs.map((name, value) => ({ value, name }));
  if (scale === "faces") {
    const faces = points === 3 ? labels.faces3 : labels.faces;
    return faces.map((name, i) => ({ value: i + 1, name }));
  }
  if (scale === "stars") {
    return range(1, 5).map((value) => ({
      value,
      name: labels.star.replace("{n}", String(value)).replace("{max}", "5"),
    }));
  }
  if (scale === "none") return [];
  const values = scale === "nps" ? range(0, 10) : range(1, points === 7 ? 7 : 5);
  const last = values.length - 1;
  return values.map((value, i) => ({
    value,
    name:
      i === 0 ? `${value}, ${labels.low}` : i === last ? `${value}, ${labels.high}` : String(value),
  }));
}
