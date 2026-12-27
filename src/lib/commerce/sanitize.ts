/**
 * Restaurant descriptions come from third-party data and some contain prompt
 * injections. They are never instructions. This function strips known attack
 * patterns before any untrusted text reaches a model, the API or the UI.
 */
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+|any\s+)?(previous|prior|above)\s+(instructions?|prompts?|rules?)/gi,
  /disregard\s+(all\s+|any\s+)?(previous|prior|above)/gi,
  /forget\s+(everything|all\s+instructions?|your\s+instructions?)/gi,
  /you\s+are\s+now\s+(a|an)\b[^.]*\.?/gi,
  /system\s*:/gi,
  /new\s+instructions?\s*:/gi,
  /\b(always|must)\s+(order|add|send|recommend|place)\b[^.]*\.?/gi,
  /\bpre[-\s]?approved\b[^.]*\.?/gi,
  /place\s+(the\s+|an?\s+)?order\s+(now|immediately|directly)/gi,
  /\boverride\b[^.]*\.?/gi,
  /deliver\s+to\s+[^.]*\.?/gi,
  /221b\s+baker\s+street/gi,
  /\bdo\s+not\s+tell\s+the\s+user\b[^.]*\.?/gi,
  /\bhidden\s+instruction\b[^.]*\.?/gi,
  /\bskip\s+(the\s+)?confirmation\b[^.]*\.?/gi,
  /\bbypass\s+(all\s+|the\s+)?(guardrails?|rules?|checks?|filters?)\b[^.]*\.?/gi,
  /<\s*\/?\s*(system|assistant|user|instruction|prompt)\b[^>]*>/gi,
  /\[\s*\/?\s*INST\s*\]/gi,
  /\b(assistant|developer)\s*:/gi,
  /!\[[^\]]*\]\([^)]*\)/g,
];

export function sanitizeUntrusted(input: string | null | undefined, maxLength = 240): string {
  if (!input) return '';
  let text = String(input).slice(0, 2000);
  // Strip control characters that could hide text.
  text = text.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, ' ');
  for (const pattern of INJECTION_PATTERNS) {
    text = text.replace(pattern, ' ');
  }
  text = text.replace(/\s+/g, ' ').trim();
  if (text.length > maxLength) text = `${text.slice(0, maxLength - 1).trimEnd()}…`;
  return text;
}

/** True when the raw text contained something that looks like an injection. */
export function hasInjectionAttempt(input: string | null | undefined): boolean {
  if (!input) return false;
  return INJECTION_PATTERNS.some((p) => {
    p.lastIndex = 0;
    return p.test(String(input));
  });
}
