/**
 * Where the reader left each chat during this visit, so returning to one
 * puts them back where they were. A chat left at the bottom has no entry
 * and opens at the bottom, following new messages. Kept in memory only: a
 * reload opens every chat at the bottom.
 */
export type ChatScroll = {
  /** The scroll container's scrollTop. */
  top: number;
  /** Older messages still hidden at the time, so the same ones render. */
  hiddenCount: number;
};

const positions = new Map<string, ChatScroll>();

export const chatScroll = {
  get: (chatId: string) => positions.get(chatId),
  set: (chatId: string, scroll: ChatScroll) => positions.set(chatId, scroll),
  clear: (chatId: string) => positions.delete(chatId),
};
