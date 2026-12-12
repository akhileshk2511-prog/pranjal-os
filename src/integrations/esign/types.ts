// E-sign adapter contract (F10.6). Mock by default. Real providers (Leegality, Digio) only when LIVE_MODE=true
// and their keys are set; otherwise the mock is used and nothing leaves the machine.
export interface EsignSigner {
  name: string;
  email?: string | null;
  phone?: string | null;
}

export interface EsignRequest {
  orgId: string;
  documentName: string;
  /** PDF bytes of the document to sign. */
  pdf: Buffer;
  signers: EsignSigner[];
  /** Our reference (booking id). */
  reference: string;
}

export interface EsignEnvelope {
  provider: string;
  ref: string;
  status: 'sent' | 'signed' | 'declined' | 'expired';
  signUrl: string | null;
}

export interface EsignAdapter {
  readonly name: string;
  readonly live: boolean;
  send(req: EsignRequest): Promise<EsignEnvelope>;
  status(ref: string): Promise<EsignEnvelope>;
}

export class EsignNotConfiguredError extends Error {
  constructor(provider: string) {
    super(`${provider} e-sign needs LIVE_MODE=true and its API key`);
    this.name = 'EsignNotConfiguredError';
  }
}
