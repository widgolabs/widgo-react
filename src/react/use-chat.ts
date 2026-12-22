import type { Chat, ChatState } from "../core/types";
import { useStore } from "./shared/use-store";

export const useChat: <T>(chat: Chat, select: (s: ChatState) => T) => T = useStore;
