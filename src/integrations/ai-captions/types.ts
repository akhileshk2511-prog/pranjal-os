// AI image caption adapter contract (F12.6). Mock by default. A real vision model only runs with
// AI_CAPTIONS_PROVIDER set, LIVE_MODE=true and its API key; captions are suggestions an editor accepts.
export interface CaptionInput {
  /** Original file name, a strong hint for the mock. */
  fileName: string;
  mime: string;
  width: number | null;
  height: number | null;
  /** Image bytes (live adapters only; the mock never reads them). */
  body?: Buffer;
}

export interface CaptionResult {
  caption: string;
  alt: string;
  tags: string[];
  provider: string;
}

export interface CaptionAdapter {
  readonly name: string;
  readonly live: boolean;
  caption(input: CaptionInput): Promise<CaptionResult>;
}

export class CaptionsNotConfiguredError extends Error {
  constructor(provider: string) {
    super(`${provider} captions need LIVE_MODE=true and an API key`);
    this.name = 'CaptionsNotConfiguredError';
  }
}
