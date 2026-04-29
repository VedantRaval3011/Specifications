/**
 * Helper to parse Pharmacopoeial standards from Product Codes
 * Logic:
 * 1. Find the trailing contiguous sequence of letters (ignoring trailing numbers if any, but usually pharms are the very end).
 * 2. If the last characters are letters, parse each letter in that block.
 * 3. Ignore letters that are separated by numbers (e.g. B6H -> H wins, B is ignored).
 * 
 * Mappings:
 * I -> IP
 * B -> BP
 * U -> USP
 * H -> IH
 * E -> EP
 * J -> JP
 * C -> CP (Chinese)
 * S -> USP (Sometimes S is used for USP/NF or similar, but let's stick to U=USP. S might be Standard/Supplementary. Mapping S to Unknown for now unless clear)
 * 
 * Examples:
 * "vp049B6H" -> Last letters: "H" -> IH
 * "MK032B2I" -> Last letters: "I" -> IP
 * "CS041G1IB" -> Last letters: "IB" -> IP, BP
 * "PS058G1IU" -> Last letters: "IU" -> IP, USP
 */

export type PharmacopoeiaType = 'IP' | 'BP' | 'USP' | 'IH' | 'EP' | 'JP' | 'CP' | 'Unknown';

const SUFFIX_MAP: Record<string, PharmacopoeiaType> = {
  'I': 'IP',
  'B': 'BP',
  'U': 'USP',
  'H': 'IH',
  'E': 'EP',
  'J': 'JP',
  'C': 'CP',
  // 'S': 'Unknown' // Common but ambiguous
};

export function parsePharmacopoeia(productCode: string): PharmacopoeiaType[] {
  if (!productCode) return ['Unknown'];

  const cleanCode = productCode.trim().toUpperCase();
  if (cleanCode.length === 0) return ['Unknown'];

  // regex to find the trailing group of letters
  // [A-Z]+ matches "IB", "H", etc.
  // $ matches end of string.
  // We handle "G1H" -> "H". "G1IB" -> "IB".
  // But wait, "G" is a letter.
  // "G1" is typically "Generation 1"?
  // If pattern is [A-Z][0-9][Suffixes], then "G" is separated by "1".
  // So strict logic: trailing contiguous letters at the very end.
  
  const match = cleanCode.match(/([A-Z]+)$/);
  
  if (!match) {
    // Maybe it ends in numbers? e.g. "G1H2"?
    // User examples didn't show trailing numbers after pharmacopoeia.
    // But "H" in "G1H" works.
    // If it's "B6H", the match `([A-Z]+)$` will only get "H". Correct.
    // If it's "B2I", match gets "I". Correct.
    // If it's "G1IB", match gets "IB". Correct.
    // If it's "FEDHOH681" (ends in numbers). Match is null.
    // Check if we should support trailing numbers.
    // If null, try stripping trailing numbers.
    const lettersBeforeNumbers = cleanCode.match(/([A-Z]+)[0-9]*$/);
    if (lettersBeforeNumbers) {
       // "FEDHOH681" -> "OH" ?
       // But "OH" might not be pharmacopoeia.
       // Let's rely on KNOWN suffixes.
       const candidates = lettersBeforeNumbers[1];
       // Check if candidates contain known chars from the regular set?
       // For now, let's stick to the user examples (Standard Suffixes).
       // If "OH", O is not known. H is IH.
       // It gets tricky.
       // Let's stick to the primary logic: Trailing Letters.
       // If no trailing letters (ends in number), return Unknown for now to be safe,
       // unless we want to grab the last letter before the number (risk of false positives).
       return ['Unknown'];
    }
    return ['Unknown'];
  }

  const suffixBlock = match[1];
  const results: PharmacopoeiaType[] = [];

  for (const char of suffixBlock) {
    const type = SUFFIX_MAP[char];
    if (type) {
      results.push(type);
    }
  }

  if (results.length === 0) return ['Unknown'];
  
  // Deduplicate
  return [...new Set(results)];
}

export function getPharmacopoeiaLabel(types: PharmacopoeiaType[]): string {
  if (types.length === 0 || (types.length === 1 && types[0] === 'Unknown')) return 'Unknown';
  return types.join(' / ');
}
