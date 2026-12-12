// Caption factory. Mock unless AI_CAPTIONS_PROVIDER=vision and the adapter is live (LIVE_MODE=true + key).
import { MockCaptions } from './mock';
import type { CaptionAdapter } from './types';
import { VisionCaptions } from './vision';

export type * from './types';
export { CaptionsNotConfiguredError } from './types';
export { mockCaption } from './mock';

let mock: MockCaptions | null = null;

export function captionAdapter(): CaptionAdapter {
  if (process.env.AI_CAPTIONS_PROVIDER === 'vision') {
    const v = new VisionCaptions();
    if (v.live) return v;
  }
  mock ??= new MockCaptions();
  return mock;
}
