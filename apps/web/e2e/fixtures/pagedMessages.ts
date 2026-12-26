import { expect, type Page, type Route } from '@playwright/test';

/** Answers like Shell: the newest page first, then the page before a cursor. `before` can hold or refuse a read. */
export async function servePagedMessages(page: Page, threads: Record<string, { id: string; role: string; content: string }[]>, before?: (cursor: string | null, route: Route) => Promise<unknown>) {
  const reads: string[] = [];
  await page.route('**/api/codex/v1/messages?**', async route => {
    const query = new URL(route.request().url()).searchParams;
    const [threadId, cursor, limit] = [query.get('threadId')!, query.get('cursor'), Number(query.get('limit'))];
    const messages = threads[threadId];
    if (!messages) return route.fallback();
    reads.push(`${threadId}@${cursor ?? 'end'}`);
    if (await before?.(cursor, route)) return;
    const end = Number(cursor ?? messages.length), start = Math.max(0, end - limit);
    // A page that has moved on no longer waits for the answer.
    await route.fulfill({ json: { messages: messages.slice(start, end), nextCursor: start > 0 ? String(start) : null } }).catch(() => undefined);
  });
  return reads;
}

/** Follows one message on every frame and tells how far it moved until the returned function is called. */
export async function watchPlace(page: Page, text: string) {
  const top = async () => (await page.getByText(text, { exact: true }).boundingBox())!.y;
  // A new message slides in first.
  await expect(async () => {
    const from = await top();
    await page.waitForTimeout(100);
    expect(await top()).toBe(from);
  }).toPass();
  await page.evaluate(text => {
    const element = [...document.querySelectorAll('p')].find(node => node.textContent === text)!;
    const top = element.getBoundingClientRect().top;
    const seen = { moved: 0, frames: 0, on: true };
    Object.assign(window, { place: seen });
    const frame = () => {
      seen.moved = Math.max(seen.moved, element.isConnected ? Math.abs(element.getBoundingClientRect().top - top) : Infinity);
      seen.frames++;
      if (seen.on) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }, text);
  return () => page.evaluate(async () => {
    const seen = (window as unknown as { place: { moved: number; frames: number; on: boolean } }).place;
    // Frames, not time: a busy machine may draw none within a tenth of a second.
    const enough = seen.frames + 4;
    while (seen.frames < enough) await new Promise(requestAnimationFrame);
    seen.on = false;
    return seen.moved;
  });
}
