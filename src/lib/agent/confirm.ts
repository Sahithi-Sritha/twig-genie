/** Helpers to read AI SDK UI messages and detect a clear user confirmation. */

export type MessageLike = {
  role?: string;
  parts?: { type?: string; text?: string }[];
  content?: string;
};

export function messageText(message: MessageLike | null | undefined): string {
  if (!message) return '';
  if (Array.isArray(message.parts)) {
    return message.parts
      .filter((p) => p && p.type === 'text' && typeof p.text === 'string')
      .map((p) => p.text)
      .join('\n')
      .trim();
  }
  return typeof message.content === 'string' ? message.content.trim() : '';
}

export function extractUserTexts(messages: MessageLike[]): string[] {
  return messages.filter((m) => m.role === 'user').map(messageText).filter(Boolean);
}

export function latestUserText(messages: MessageLike[]): string {
  const texts = extractUserTexts(messages);
  return texts[texts.length - 1] ?? '';
}

const AFFIRMATIVE_START =
  /^(yes+|yep+|yup|ya|yeah|haan+|han+|ha+|haa+|ok+|okay|okey|sure|confirm(ed)?|correct|absolutely|definitely|place it|place (the |my )?order|order it|do it|go ahead|proceed|please (place|order|proceed)|theek hai|thik hai|kar do|order kar do|ji haan|bilkul)\b/;

const AFFIRMATIVE_ANYWHERE = /\b(yes|please place|place (the |my )?order|order it|confirm it|go ahead|proceed with)\b/;

const NEGATIVE = /\b(no|nope|not|don'?t|do not|wait|cancel|stop|change|remove|instead|but|actually|hold on)\b/;

/**
 * True only for a clear "go ahead" from the user. Used by code (not just the
 * model prompt) to gate place_order and the above-₹2000 second confirmation.
 */
export function isConfirmationText(input: string): boolean {
  const t = (input ?? '')
    .toLowerCase()
    .replace(/[?!.,;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t || t.length > 60) return false;
  if (NEGATIVE.test(t)) return false;
  return AFFIRMATIVE_START.test(t) || AFFIRMATIVE_ANYWHERE.test(t);
}
