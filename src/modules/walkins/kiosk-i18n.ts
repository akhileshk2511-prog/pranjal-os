// Kiosk and door QR copy in English, Hindi and Marathi. Pure data, safe on client and server: the check-in form
// picks the visitor's language, and the server records the consent notice in the same language the visitor read
// (DPDP asks for notice in a language of the person's choice). Hindi and Marathi drafts need native review.
import { WALKIN_CONSENT_TEXT, WALKIN_MARKETING_TEXT } from './service';

export const KIOSK_LANGS = [
  { id: 'en', label: 'English' },
  { id: 'hi', label: 'हिंदी' },
  { id: 'mr', label: 'मराठी' },
] as const;
export type KioskLang = (typeof KIOSK_LANGS)[number]['id'];

export function isKioskLang(v: unknown): v is KioskLang {
  return v === 'en' || v === 'hi' || v === 'mr';
}

const en = {
  welcome: 'Welcome to {org}',
  intro: 'Tell us a little about what you need. It takes about 20 seconds.',
  name: 'Your name',
  phone: 'Mobile number',
  sendCode: 'Send code',
  sendAgain: 'Send again',
  code: '6 digit code',
  testCode: 'Test code: {code}',
  hereTo: 'I am here to',
  size: 'Size',
  rent: 'Monthly rent',
  budget: 'Budget',
  areas: 'Areas you like',
  checkIn: 'Check in',
  checkingIn: 'Checking you in',
  errName: 'Please enter your name',
  errPhone: 'Please enter a 10 digit mobile number',
  errIntent: 'Please pick what you are looking for',
  errConsent: 'Please agree so we can help you',
  errCode: 'Enter the 6 digit code',
  errCodeFirst: 'Tap Send code first',
  errFields: 'Please check the highlighted fields.',
  errSendCode: 'Could not send the code',
  errCheckIn: 'Could not check you in. Please ask at the desk.',
  errOffline: 'No connection. Please ask at the desk.',
  offline: 'Offline',
  waiting: '{n} waiting to send',
  fullScreen: 'Full screen',
  thanks: 'Thank you, {name}.',
  agentMeets: '{agent} will meet you in a moment.',
  teamMeets: 'Someone from our team will meet you in a moment.',
  again: ' Good to see you again.',
  queued: 'You are checked in. Please take a seat; the connection is slow, so your details will reach the team in a moment.',
  sentWa: 'We sent these to your WhatsApp:',
  fits: 'Homes that fit what you told us:',
  next: 'Next visitor',
  language: 'Language',
  consent: WALKIN_CONSENT_TEXT,
  marketing: WALKIN_MARKETING_TEXT,
};
export type KioskCopy = typeof en;

const hi: KioskCopy = {
  welcome: '{org} में आपका स्वागत है',
  intro: 'आपको क्या चाहिए, थोड़ा बताइए। बस 20 सेकंड लगेंगे।',
  name: 'आपका नाम',
  phone: 'मोबाइल नंबर',
  sendCode: 'कोड भेजें',
  sendAgain: 'फिर से भेजें',
  code: '6 अंकों का कोड',
  testCode: 'टेस्ट कोड: {code}',
  hereTo: 'मैं यहाँ आया/आई हूँ',
  size: 'साइज़',
  rent: 'महीने का किराया',
  budget: 'बजट',
  areas: 'पसंदीदा इलाके',
  checkIn: 'चेक इन करें',
  checkingIn: 'चेक इन हो रहा है',
  errName: 'कृपया अपना नाम लिखें',
  errPhone: 'कृपया 10 अंकों का मोबाइल नंबर लिखें',
  errIntent: 'कृपया बताइए आप क्या ढूँढ रहे हैं',
  errConsent: 'मदद के लिए कृपया सहमति दें',
  errCode: '6 अंकों का कोड लिखें',
  errCodeFirst: 'पहले कोड भेजें दबाइए',
  errFields: 'कृपया लाल रंग वाले हिस्से देख लें।',
  errSendCode: 'कोड नहीं भेजा जा सका',
  errCheckIn: 'चेक इन नहीं हो पाया। कृपया डेस्क पर पूछें।',
  errOffline: 'इंटरनेट नहीं है। कृपया डेस्क पर पूछें।',
  offline: 'ऑफ़लाइन',
  waiting: '{n} भेजना बाकी',
  fullScreen: 'फ़ुल स्क्रीन',
  thanks: 'धन्यवाद, {name}।',
  agentMeets: '{agent} अभी आपसे मिलेंगे।',
  teamMeets: 'हमारी टीम से कोई अभी आपसे मिलेगा।',
  again: ' आपको फिर से देखकर अच्छा लगा।',
  queued: 'आपका चेक इन हो गया है। कृपया बैठिए; इंटरनेट धीमा है, इसलिए आपकी जानकारी थोड़ी देर में टीम तक पहुँचेगी।',
  sentWa: 'हमने ये आपके WhatsApp पर भेज दिए हैं:',
  fits: 'आपकी ज़रूरत से मिलते घर:',
  next: 'अगले विज़िटर',
  language: 'भाषा',
  consent: 'मैं सहमत हूँ कि Pranjal Properties मेरी विज़िट दर्ज कर सकती है और मेरी ज़रूरत के बारे में कॉल, WhatsApp, SMS या ईमेल से मुझसे संपर्क कर सकती है।',
  marketing: 'मुझे WhatsApp पर मिलती-जुलती प्रॉपर्टी भेजें। मैं कभी भी STOP लिखकर बंद कर सकता/सकती हूँ।',
};

const mr: KioskCopy = {
  welcome: '{org} मध्ये आपले स्वागत आहे',
  intro: 'तुम्हाला काय हवे आहे ते थोडक्यात सांगा. फक्त 20 सेकंद लागतील.',
  name: 'तुमचे नाव',
  phone: 'मोबाइल नंबर',
  sendCode: 'कोड पाठवा',
  sendAgain: 'पुन्हा पाठवा',
  code: '6 अंकी कोड',
  testCode: 'टेस्ट कोड: {code}',
  hereTo: 'मी इथे आलो/आले आहे',
  size: 'आकार',
  rent: 'महिन्याचे भाडे',
  budget: 'बजेट',
  areas: 'आवडते भाग',
  checkIn: 'चेक इन करा',
  checkingIn: 'चेक इन होत आहे',
  errName: 'कृपया तुमचे नाव लिहा',
  errPhone: 'कृपया 10 अंकी मोबाइल नंबर लिहा',
  errIntent: 'कृपया तुम्ही काय शोधत आहात ते निवडा',
  errConsent: 'मदतीसाठी कृपया संमती द्या',
  errCode: '6 अंकी कोड लिहा',
  errCodeFirst: 'आधी कोड पाठवा दाबा',
  errFields: 'कृपया लाल रंगातील भाग तपासा.',
  errSendCode: 'कोड पाठवता आला नाही',
  errCheckIn: 'चेक इन झाले नाही. कृपया डेस्कवर विचारा.',
  errOffline: 'इंटरनेट नाही. कृपया डेस्कवर विचारा.',
  offline: 'ऑफलाइन',
  waiting: '{n} पाठवणे बाकी',
  fullScreen: 'फुल स्क्रीन',
  thanks: 'धन्यवाद, {name}.',
  agentMeets: '{agent} लगेच तुम्हाला भेटतील.',
  teamMeets: 'आमच्या टीममधील कोणीतरी लगेच तुम्हाला भेटेल.',
  again: ' तुम्हाला पुन्हा पाहून आनंद झाला.',
  queued: 'तुमचे चेक इन झाले आहे. कृपया बसा; इंटरनेट हळू आहे, त्यामुळे तुमची माहिती थोड्या वेळात टीमपर्यंत पोहोचेल.',
  sentWa: 'आम्ही हे तुमच्या WhatsApp वर पाठवले आहेत:',
  fits: 'तुमच्या गरजेनुसार घरे:',
  next: 'पुढील व्हिजिटर',
  language: 'भाषा',
  consent: 'मी सहमत आहे की Pranjal Properties माझी भेट नोंदवू शकते आणि माझ्या गरजेबद्दल कॉल, WhatsApp, SMS किंवा ईमेलद्वारे माझ्याशी संपर्क करू शकते.',
  marketing: 'मला WhatsApp वर जुळणाऱ्या प्रॉपर्टी पाठवा. मी कधीही STOP लिहून बंद करू शकतो/शकते.',
};

export const KIOSK_COPY: Record<KioskLang, KioskCopy> = { en, hi, mr };

/** Chip labels by chip id, for languages other than English (English labels live on the chips themselves). */
export const CHIP_LABELS: Record<Exclude<KioskLang, 'en'>, Record<string, string>> = {
  hi: {
    buy: 'घर खरीदना', rent: 'घर किराए पर लेना', commercial: 'ऑफ़िस या दुकान', sell: 'अपनी प्रॉपर्टी बेचना', let_out: 'अपनी प्रॉपर्टी किराए पर देना',
    '1rk': '1 RK', '1': '1 BHK', '2': '2 BHK', '3': '3 BHK', '4+': '4 BHK या ज़्यादा',
    s1: '₹1 करोड़ से कम', s2: '₹1 से 2 करोड़', s3: '₹2 से 4 करोड़', s4: '₹4 करोड़ या ज़्यादा',
    r1: '₹50 हज़ार/महीना से कम', r2: '₹50 हज़ार से 1 लाख/महीना', r3: '₹1 से 2 लाख/महीना', r4: '₹2 लाख/महीना या ज़्यादा',
  },
  mr: {
    buy: 'घर खरेदी', rent: 'घर भाड्याने घेणे', commercial: 'ऑफिस किंवा दुकान', sell: 'माझी प्रॉपर्टी विकणे', let_out: 'माझी प्रॉपर्टी भाड्याने देणे',
    '1rk': '1 RK', '1': '1 BHK', '2': '2 BHK', '3': '3 BHK', '4+': '4 BHK किंवा जास्त',
    s1: '₹1 कोटीपेक्षा कमी', s2: '₹1 ते 2 कोटी', s3: '₹2 ते 4 कोटी', s4: '₹4 कोटी किंवा जास्त',
    r1: '₹50 हजार/महिना पेक्षा कमी', r2: '₹50 हजार ते 1 लाख/महिना', r3: '₹1 ते 2 लाख/महिना', r4: '₹2 लाख/महिना किंवा जास्त',
  },
};

export function chipLabel(lang: KioskLang, id: string, fallback: string): string {
  return lang === 'en' ? fallback : (CHIP_LABELS[lang][id] ?? fallback);
}

/** Fills {name} style slots. */
export function fill(s: string, vars: Record<string, string | number>): string {
  return s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
}

/** The consent notice exactly as the visitor saw it, for the consent record. */
export function consentTextFor(lang: KioskLang, marketing: boolean): string {
  const c = KIOSK_COPY[lang];
  return marketing ? `${c.consent} ${c.marketing}` : c.consent;
}
