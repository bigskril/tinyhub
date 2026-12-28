// Which emails are sales, by sender and wording. The server uses this too, so it imports nothing.
export const SENDERS = {
  ebay: ['ebay.com'], poshmark: ['poshmark.com'], mercari: ['mercari.com'], depop: ['depop.com'], vinted: ['vinted.com'], facebook: ['facebookmail.com'],
};

const SALE = /\byou(?:'?ve| have)? (?:just )?(?:made (?:a|an|the|your|another)\b(?: \w+)? sale|sold)\b|\b(?:has|have|just|was|been) sold\b|\bitems? sold\b|\bsold (?:on|for|to)\b|^(?:\W*)sold\b|\bnew (?:sale|order)\b|\byou(?:'?ve| have)? (?:got|received|have) (?:a|an) (?:new )?(?:order|sale)\b|\bcongrat\w*.*\b(?:sold|sale)\b/i;
const OWN = /^.{0,20}?\byou(?:'?ve| have)? (?:just )?(?:made (?:a|an|the|your|another)\b(?: \w+)? sale|sold)\b|^.{0,20}?\byour (?:\w+ )?(?:item|listing)s? (?:has |have |just |was )?(?:been )?sold\b/i;
const NEVER = /\bcancel|\brefund|\bhaven'?t|\bhasn'?t|\bdidn'?t|\bnot (?:yet )?sold|\bunsold/i;
const DOUBT = /\byou (?:liked|saved|bought|purchased)|\bwatch(?:ing|ed)\b|\byour (?:likes|purchase|bundle)|\boffer|\bbid\b|\bsimilar\b|\bprice drop|\bsold out\b|\btips?\b|\bhow to\b|\b(?:weekly|monthly) |\bshipped\b|\bdelivered\b|\breview\b|\bpayout\b|\brelist/i;

/** 'sale', 'maybe' or 'no', from the subject and the preview. */
export function kindOf(mail, titles = []) {
  // An item's own title may contain any of these words, so it is taken out first.
  let subject = ` ${mail.subject.replace(/[’‘`]/g, "'")} `;
  subject = subject.replace(/["“][^"”]{4,}["”]/g, ' ');
  for (const t of titles) subject = subject.split(t).join(' ');
  subject = subject.trim();
  if (NEVER.test(subject)) return 'no';
  if (OWN.test(subject)) return 'sale';
  if (SALE.test(subject)) return DOUBT.test(subject) ? 'maybe' : 'sale';
  const preview = mail.snippet.replace(/[’‘`]/g, "'");
  return !DOUBT.test(subject) && !NEVER.test(preview) && (OWN.test(preview) || (SALE.test(preview) && !DOUBT.test(preview))) ? 'maybe' : 'no';
}
