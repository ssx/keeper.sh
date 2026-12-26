/*
 * The generator folds a content line by UTF-16 unit, so a fold can land between
 * the two halves of a character outside the Basic Multilingual Plane. A lone
 * surrogate has no UTF-8 encoding and reaches the server as U+FFFD, so the stored
 * text no longer matches what was written. The stranded high surrogate moves to
 * the continuation line, which shortens the folded line and keeps the pair whole.
 */
const FOLDED_SURROGATE_PAIR = /([\uD800-\uDBFF])(\r?\n[ \t])([\uDC00-\uDFFF])/g;

const rejoinFoldedSurrogatePairs = (icsString: string): string =>
  icsString.replaceAll(FOLDED_SURROGATE_PAIR, "$2$1$3");

export { rejoinFoldedSurrogatePairs };
