/**
 * The Tab that comes to the front when the one in front closes: its neighbour
 * on the right, or on the left when it was the last. The server decides this
 * and the webview predicts it, so both ask here.
 */
export const tabAfterClosing = (ids: readonly string[], closedId: string): string | null => {
  const index = ids.indexOf(closedId);
  return ids[index + 1] ?? ids[index - 1] ?? null;
};
