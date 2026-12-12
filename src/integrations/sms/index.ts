// SMS factory. Mock by default; SMS_PROVIDER=msg91 is used only when live (LIVE_MODE=true + keys).
import { MockSms } from './mock';
import { Msg91Sms } from './msg91';
import type { SmsAdapter } from './types';

export type * from './types';
export { SmsNotConfiguredError } from './types';
export { inPromotionalWindow, matchesDlt, smsSegments, toDltPattern, validateSmsSend } from './dlt';
export { mockSmsOutbox } from './mock';

let mock: MockSms | null = null;
let msg91: Msg91Sms | null = null;

export function smsAdapter(): SmsAdapter {
  if ((process.env.SMS_PROVIDER ?? 'mock') === 'msg91') {
    msg91 ??= new Msg91Sms();
    if (msg91.live) return msg91;
  }
  mock ??= new MockSms();
  return mock;
}
