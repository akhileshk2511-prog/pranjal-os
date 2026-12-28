// Shared by the server and the WhatsApp settings screen.
export interface BotSettings {
  enabled: boolean;
  /** What the bot should know: office hours, brokerage, how to book a visit. */
  instructions: string;
  /** Replies per conversation in 24 hours before a person takes over. */
  maxReplies: number;
}

export const DEFAULT_BOT: BotSettings = { enabled: false, instructions: '', maxReplies: 5 };

export interface WhatsAppSettings {
  live: boolean;
  connected: boolean;
  /** Connected through server env keys instead of this screen. */
  fromEnv: boolean;
  phoneNumberId: string;
  wabaId: string;
  displayPhone: string | null;
  verifiedName: string | null;
  quality: string | null;
  messagingLimit: string | null;
  checkedAt: string | null;
  error: string | null;
  autoLead: boolean;
  bot: BotSettings;
  aiReady: boolean;
  webhookPath: string;
  /** Null for people who may not edit. */
  verifyToken: string | null;
  lastInboundAt: string | null;
}
