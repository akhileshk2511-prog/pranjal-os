// Worker hook: scheduled page publishing, called from the minute tick.
import { requestRevalidate } from '../revalidate';
import { publishDuePages } from './publish';

export async function cmsPublishTick(now: Date = new Date()): Promise<number> {
  const { published, tags } = await publishDuePages(now);
  if (published.length) await requestRevalidate(tags);
  return published.length;
}
