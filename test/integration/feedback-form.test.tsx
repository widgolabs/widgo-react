import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FeedbackForm, type FeedbackFormProps } from "../../src/feedback/form";
import { defaultFeedbackLabels } from "../../src/feedback/labels";

afterEach(cleanup);

function mount(props: Partial<FeedbackFormProps> = {}) {
  const onSubmit = props.onSubmit ?? vi.fn();
  render(
    <FeedbackForm
      scale="thumbs"
      points={5}
      followUp="comment"
      reveal="after-rating"
      labels={defaultFeedbackLabels}
      questionId="q"
      {...props}
      onSubmit={onSubmit}
    />,
  );
  return onSubmit as ReturnType<typeof vi.fn>;
}

const send = () => screen.getByRole("button", { name: /Send|Sending/ }) as HTMLButtonElement;
const comment = () => screen.queryByRole("textbox", { name: "Comment" }) as HTMLTextAreaElement;
const status = () => document.querySelector("[data-widgo-sr][role=status]");

describe("FeedbackForm", () => {
  it("reveals the comment after a rating, sends, then thanks", () => {
    const onSubmit = mount();
    expect(screen.getByText("How was your experience?").id).toBe("q");
    expect(comment()).toBeNull();
    expect(send().disabled).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "Good" }));
    expect(comment().getAttribute("placeholder")).toBe("Tell us more (optional)");
    fireEvent.change(comment(), { target: { value: "  Nice work  " } });
    fireEvent.click(send());
    expect(onSubmit).toHaveBeenCalledWith({ scale: "thumbs", rating: 1, comment: "Nice work" });
    expect(screen.getByText("Thanks for your feedback.", { selector: "p" })).toBeTruthy();
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(status()?.textContent).toBe("Thanks for your feedback.");
  });

  it("shows the follow-up at once with reveal always, and sends a comment without a rating", () => {
    const onSubmit = mount({ reveal: "always", scale: "stars" });
    expect(comment()).toBeTruthy();
    fireEvent.change(comment(), { target: { value: "Hi" } });
    expect(send().disabled).toBe(false);
    fireEvent.submit(send().closest("form") as HTMLFormElement);
    expect(onSubmit).toHaveBeenCalledWith({ scale: "stars", rating: null, comment: "Hi" });
  });

  it("drops a blank comment from the result", () => {
    const onSubmit = mount();
    fireEvent.click(screen.getByRole("radio", { name: "Bad" }));
    fireEvent.change(comment(), { target: { value: "   " } });
    fireEvent.click(send());
    expect(onSubmit).toHaveBeenCalledWith({ scale: "thumbs", rating: 0 });
  });

  it("submits on a press with no follow-up, but not on arrow travel", () => {
    const onSubmit = mount({ followUp: "none", scale: "numbers" });
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
    fireEvent.keyDown(screen.getByRole("radiogroup"), { key: "ArrowRight" });
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("radio", { name: "4" }));
    expect(onSubmit).toHaveBeenCalledWith({ scale: "numbers", rating: 4 });
  });

  it("toggles tags and sends the picked ones", () => {
    const onSubmit = mount({ followUp: "both", tags: ["Fast", "Clear", "Fun"], reveal: "always" });
    const group = screen.getByRole("group", { name: "Tags" });
    const fast = screen.getByRole("button", { name: "Fast" });
    expect(group.contains(fast)).toBe(true);
    expect(fast.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(fast);
    fireEvent.click(screen.getByRole("button", { name: "Fun" }));
    fireEvent.click(screen.getByRole("button", { name: "Fun" }));
    expect(fast.getAttribute("aria-pressed")).toBe("true");
    expect(send().disabled).toBe(false);
    fireEvent.click(send());
    expect(onSubmit).toHaveBeenCalledWith({ scale: "thumbs", rating: null, tags: ["Fast"] });
  });

  it("sends no tags key when none were picked, and no comment for a tags-only follow-up", () => {
    const onSubmit = mount({ followUp: "tags", tags: ["A"] });
    fireEvent.click(screen.getByRole("radio", { name: "Good" }));
    expect(comment()).toBeNull();
    fireEvent.click(send());
    expect(onSubmit).toHaveBeenCalledWith({ scale: "thumbs", rating: 1 });
  });

  it("renders no tag group without tags", () => {
    mount({ followUp: "tags", reveal: "always" });
    expect(screen.queryByRole("group")).toBeNull();
  });

  it("starts at the follow-up with no scale", () => {
    const onSubmit = mount({ scale: "none" });
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.queryByText("How was your experience?")).toBeNull();
    fireEvent.change(comment(), { target: { value: "Just this" } });
    fireEvent.click(send());
    expect(onSubmit).toHaveBeenCalledWith({ scale: "none", rating: null, comment: "Just this" });
  });

  it("falls back to a comment when there is no scale and nothing else to give", () => {
    const onSubmit = mount({ scale: "none", followUp: "none" });
    expect(send().disabled).toBe(true);
    fireEvent.change(comment(), { target: { value: "Hi" } });
    fireEvent.click(send());
    expect(onSubmit).toHaveBeenCalledWith({ scale: "none", rating: null, comment: "Hi" });
    cleanup();
    mount({ scale: "none", followUp: "tags", tags: [] });
    expect(comment()).toBeTruthy();
  });

  it("shows a sending state, then an error that keeps the input, then thanks on retry", async () => {
    let reject!: (e: Error) => void;
    let resolve!: () => void;
    const onSubmit = vi
      .fn()
      .mockReturnValueOnce(new Promise<void>((_, r) => (reject = r)))
      .mockReturnValueOnce(new Promise<void>((r) => (resolve = r)));
    mount({ onSubmit });
    fireEvent.click(screen.getByRole("radio", { name: "Good" }));
    fireEvent.change(comment(), { target: { value: "Keep me" } });
    fireEvent.click(send());
    expect(send().textContent).toBe("Sending…");
    expect(send().disabled).toBe(true);
    expect(send().closest("form")?.getAttribute("data-status")).toBe("sending");
    fireEvent.submit(send().closest("form") as HTMLFormElement);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    await act(async () => reject(new Error("down")));
    expect(screen.getByRole("alert").textContent).toBe("Couldn't send. Please try again.");
    expect(comment().value).toBe("Keep me");
    expect(screen.getByRole("radio", { name: "Good" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(send());
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => resolve());
    expect(screen.getByText("Thanks for your feedback.", { selector: "p" })).toBeTruthy();
  });

  it("treats a synchronous throw as a failed send", () => {
    mount({
      onSubmit: () => {
        throw new Error("nope");
      },
    });
    fireEvent.click(screen.getByRole("radio", { name: "Bad" }));
    fireEvent.click(send());
    expect(screen.getByRole("alert")).toBeTruthy();
  });

  it("ignores a promise that settles after unmount", async () => {
    let resolve!: () => void;
    const onDone = vi.fn();
    mount({ onSubmit: () => new Promise<void>((r) => (resolve = r)), followUp: "none", onDone });
    fireEvent.click(screen.getByRole("radio", { name: "Good" }));
    cleanup();
    await act(async () => resolve());
    expect(onDone).not.toHaveBeenCalled();
  });

  it("puts host children before the send button, uses the thanks slot, and moves focus there", () => {
    const onDone = vi.fn();
    mount({
      children: <span data-testid="consent">Consent</span>,
      thanks: <strong>Merci</strong>,
      onDone,
    });
    const consent = screen.getByTestId("consent");
    expect(consent.compareDocumentPosition(send()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Good" }));
    send().focus();
    fireEvent.click(send());
    expect(onDone).toHaveBeenCalledTimes(1);
    const thanks = screen.getByText("Merci").parentElement as HTMLElement;
    expect(thanks.hasAttribute("data-widgo-fb-thanks")).toBe(true);
    expect(document.activeElement).toBe(thanks);
    expect(status()?.textContent).toBe("Thanks for your feedback.");
  });

  it("leaves focus alone when it is elsewhere on the page", () => {
    render(<input data-testid="elsewhere" />);
    mount({ followUp: "none" });
    const elsewhere = screen.getByTestId("elsewhere");
    elsewhere.focus();
    fireEvent.click(screen.getByRole("radio", { name: "Good" }));
    expect(screen.getByText("Thanks for your feedback.", { selector: "p" })).toBeTruthy();
    expect(document.activeElement).toBe(elsewhere);
  });
});
