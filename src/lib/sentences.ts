/**
 * Drops the last non-empty sentence from a block of dictated text.
 *
 * With automatic punctuation the text always ends in a terminator, so a naive
 * "find the last .!?" returns the input unchanged. Instead: split into
 * sentences, drop the last non-empty one, rejoin with a single space.
 * After dictating two sentences, one call must leave exactly one.
 */
export function deleteLastSentence(text: string): string {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => sentence.trim().length > 0);
  if (sentences.length === 0) {
    return "";
  }
  sentences.pop();
  return sentences.join(" ");
}
