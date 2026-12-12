// Real vision captioner, live only. Not wired to an account yet: it is selected only when
// AI_CAPTIONS_PROVIDER=vision, LIVE_MODE=true and AI_CAPTIONS_API_KEY are all set, and even then it refuses
// until the integration is completed and tested with the client (it would send photos to a paid API).
import { CaptionsNotConfiguredError, type CaptionAdapter, type CaptionResult } from './types';

export class VisionCaptions implements CaptionAdapter {
  readonly name = 'vision';
  get live(): boolean {
    return process.env.LIVE_MODE === 'true' && Boolean(process.env.AI_CAPTIONS_API_KEY);
  }
  async caption(): Promise<CaptionResult> {
    throw new CaptionsNotConfiguredError('Vision');
  }
}
