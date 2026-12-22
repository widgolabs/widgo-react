import { type ReactNode, useEffect, useRef, useState } from "react";
import { ScaleGroup } from "./scale";
import type {
  FeedbackAnimation,
  FeedbackFollowUp,
  FeedbackLabels,
  FeedbackResult,
  FeedbackReveal,
  FeedbackScale,
} from "./types";

export type FeedbackFormProps = {
  scale: FeedbackScale;
  animation?: FeedbackAnimation;
  points: number;
  followUp: FeedbackFollowUp;
  reveal: FeedbackReveal;
  tags?: string[];
  labels: FeedbackLabels;
  /** The question's id: it names the scale. */
  questionId: string;
  onSubmit: (result: FeedbackResult) => void | Promise<void>;
  thanks?: ReactNode;
  children?: ReactNode;
  /** Called once the thank-you shows. */
  onDone?: () => void;
};

type Status = "idle" | "sending" | "error" | "done";

/** One rating, one optional follow-up, one thank-you. */
export function FeedbackForm({
  scale,
  animation,
  points,
  followUp,
  reveal,
  tags,
  labels,
  questionId,
  onSubmit,
  thanks,
  children,
  onDone,
}: FeedbackFormProps): React.JSX.Element {
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [status, setStatus] = useState<Status>("idle");
  const body = useRef<HTMLDivElement | null>(null);
  const thanksRef = useRef<HTMLDivElement | null>(null);
  // A send still in flight when the form goes away must not touch it.
  const alive = useRef(true);
  const moveFocus = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const hasTags = (followUp === "tags" || followUp === "both") && Boolean(tags?.length);
  // With no scale and nothing else to give, the comment is the form.
  const hasComment =
    followUp === "comment" || followUp === "both" || (scale === "none" && !hasTags);
  const revealed = reveal === "always" || rating !== null || scale === "none";
  const sending = status === "sending";
  const text = comment.trim();

  useEffect(() => {
    if (status === "done" && moveFocus.current) thanksRef.current?.focus();
  }, [status]);

  const finish = () => {
    // The send button is about to go: keep focus in the widget if it was there.
    const active = document.activeElement;
    moveFocus.current = !active || active === document.body || !!body.current?.contains(active);
    setStatus("done");
    onDone?.();
  };

  const submit = (value: number | null) => {
    if (sending) return;
    const result: FeedbackResult = {
      scale,
      rating: value,
      ...(hasComment && text ? { comment: text } : {}),
      ...(picked.length ? { tags: picked } : {}),
    };
    let pending: void | Promise<void>;
    try {
      pending = onSubmit(result);
    } catch {
      setStatus("error");
      return;
    }
    if (!pending || typeof pending.then !== "function") return finish();
    setStatus("sending");
    pending.then(
      () => alive.current && finish(),
      () => alive.current && setStatus("error"),
    );
  };

  return (
    <div ref={body} data-widgo-fb-body="">
      {status === "done" ? (
        <div ref={thanksRef} data-widgo-fb-thanks="" tabIndex={-1}>
          {thanks ?? <p>{labels.thanks}</p>}
        </div>
      ) : (
        <form
          data-widgo-fb-form=""
          data-status={status}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit(rating);
          }}
        >
          {scale !== "none" && (
            <>
              <p id={questionId} data-widgo-fb-question="">
                {labels.question}
              </p>
              <ScaleGroup
                scale={scale}
                points={points}
                value={rating}
                labels={labels}
                labelledBy={questionId}
                animation={animation}
                onChange={(value, commit) => {
                  setRating(value);
                  if (commit && followUp === "none") submit(value);
                }}
              />
            </>
          )}
          {revealed && hasTags && (
            <fieldset aria-label={labels.tags} data-widgo-fb-tags="">
              {tags?.map((tag) => {
                const on = picked.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={on}
                    data-widgo-fb-tag=""
                    onClick={() =>
                      setPicked(on ? picked.filter((t) => t !== tag) : [...picked, tag])
                    }
                  >
                    {tag}
                  </button>
                );
              })}
            </fieldset>
          )}
          {revealed && hasComment && (
            <textarea
              data-widgo-fb-comment=""
              aria-label={labels.comment}
              placeholder={labels.placeholder}
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          )}
          {children}
          {status === "error" && (
            <p role="alert" data-widgo-fb-error="">
              {labels.error}
            </p>
          )}
          {(followUp !== "none" || scale === "none") && (
            <button
              type="submit"
              data-widgo-fb-send=""
              disabled={sending || (rating === null && !text && !picked.length)}
            >
              {sending ? labels.sending : labels.send}
            </button>
          )}
        </form>
      )}
      <div data-widgo-sr="" role="status">
        {status === "done" ? labels.thanks : ""}
      </div>
    </div>
  );
}
