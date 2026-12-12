// Email HTML: a single-column, table-based layout with inline styles (works in Gmail, Outlook and Apple Mail).
// Pure, so the editor preview and the sender use the same output.

export interface EmailCard {
  title: string;
  subtitle: string;
  price: string | null;
  imageUrl: string | null;
  url: string;
}

export interface EmailDesignInput {
  subject: string;
  preheader: string;
  intro: string;
  cards: EmailCard[];
  outro: string;
  cta: { label: string; url: string } | null;
  orgName: string;
  address: string;
  unsubscribeUrl: string;
  /** Open pixel; omitted in previews. */
  pixelUrl?: string;
  /** Rewrites links for click tracking; identity in previews. */
  wrap?: (url: string) => string;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const BRAND = '#0B3A6E';

function paragraphs(text: string): string {
  return text
    .split(/\n{2,}/)
    .filter((p) => p.trim())
    .map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:22px;color:#1f2937">${esc(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

export function renderEmailHtml(d: EmailDesignInput): string {
  const wrap = d.wrap ?? ((u: string) => u);
  const cards = d.cards
    .map(
      (c) => `
      <tr><td style="padding:0 0 16px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e5e7eb;border-radius:8px;overflow:hidden">
          ${c.imageUrl ? `<tr><td><a href="${esc(wrap(c.url))}"><img src="${esc(c.imageUrl)}" width="536" alt="${esc(c.title)}" style="display:block;width:100%;height:auto;border:0"></a></td></tr>` : ''}
          <tr><td style="padding:12px 16px">
            <a href="${esc(wrap(c.url))}" style="font-size:16px;font-weight:700;color:${BRAND};text-decoration:none">${esc(c.title)}</a>
            <div style="font-size:13px;color:#6b7280;margin-top:4px">${esc(c.subtitle)}</div>
            ${c.price ? `<div style="font-size:15px;font-weight:700;color:#111827;margin-top:6px">${esc(c.price)}</div>` : ''}
          </td></tr>
        </table>
      </td></tr>`,
    )
    .join('');
  const cta = d.cta
    ? `<tr><td align="center" style="padding:8px 0 20px"><a href="${esc(wrap(d.cta.url))}" style="display:inline-block;background:${BRAND};color:#ffffff;font-weight:700;font-size:15px;padding:12px 22px;border-radius:6px;text-decoration:none">${esc(d.cta.label)}</a></td></tr>`
    : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(d.subject)}</title></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(d.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6"><tr><td align="center" style="padding:24px 12px">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:10px">
    <tr><td style="padding:20px 32px;border-bottom:3px solid ${BRAND};font-size:18px;font-weight:800;color:${BRAND}">${esc(d.orgName)}</td></tr>
    <tr><td style="padding:24px 32px 8px">${paragraphs(d.intro)}</td></tr>
    <tr><td style="padding:0 32px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${cards}</table></td></tr>
    ${cta}
    ${d.outro.trim() ? `<tr><td style="padding:0 32px 16px">${paragraphs(d.outro)}</td></tr>` : ''}
    <tr><td style="padding:16px 32px 24px;border-top:1px solid #e5e7eb;font-size:12px;line-height:18px;color:#6b7280">
      ${esc(d.orgName)}, ${esc(d.address)}<br>
      You are receiving this because you asked us about property. <a href="${esc(d.unsubscribeUrl)}" style="color:#6b7280">Unsubscribe</a>
    </td></tr>
  </table>
</td></tr></table>
${d.pixelUrl ? `<img src="${esc(d.pixelUrl)}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0">` : ''}
</body></html>`;
}

export function renderEmailText(d: EmailDesignInput): string {
  const cards = d.cards.map((c) => `${c.title}\n${c.subtitle}${c.price ? `\n${c.price}` : ''}\n${c.url}`).join('\n\n');
  return [d.intro, cards, d.cta ? `${d.cta.label}: ${d.cta.url}` : '', d.outro, `${d.orgName}, ${d.address}\nUnsubscribe: ${d.unsubscribeUrl}`].filter((s) => s.trim()).join('\n\n');
}
