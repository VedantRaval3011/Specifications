const fs = require('fs');

// Updated normalization function
const normalizeName = (name) => {
  if (!name) return '';
  return name.toLowerCase()
    // Remove content in parentheses e.g. (ANGOLA), (NP), (INDIANA)
    .replace(/\s*\([^)]*\)/g, '')
    // Remove dosage/pack info e.g. 5GM, 10ML, 0.5%, 3.0%W/W (including when attached)
    .replace(/\d+(\.\d+)?\s*(gm|ml|mg|%|w\/v|w\/w)/gi, '')
    // Remove common suffixes (NP, DHS, TP, LL, etc) - can be attached or standalone
    .replace(/(np|dhs|tp|ll|res)$/gi, '')  // At end of string
    .replace(/(np|dhs|tp|ll|res)\b/gi, '') // As standalone words
    // Remove standard suffixes
    .replace(/\b(usp|bp|ip)\b/g, '')
    // Standardize forms - handle patterns with or without spaces
    .replace(/\bophthalmic\b/g, 'oph')
    .replace(/\beye\s*\/\s*ear\s*(drops?|drop)?\b/gi, 'eed')  // eye/ear drops -> eed (drops optional)
    .replace(/\beye\s*(drops?|drop)\b/gi, 'ed')  // eye drops -> ed
    .replace(/\bear\s*(drops?|drop)\b/gi, 'ead')  // ear drops -> ead
    .replace(/\beye\s+ointment\b/g, 'oph oint')
    .replace(/\bointment\b/g, 'oint')
    .replace(/\boph\s+oint\b/g, 'oph oint')
    .replace(/\bsolution\b/g, 'sol')
    .replace(/\bsuspension\b/g, 'susp')
    // Collapse spaces
    .replace(/\s+/g, ' ')
    .trim();
};

// Test cases
const testNames = [
  'CIPROCON EYE/EAR DROPS5ML(YEMEN)NP',
  'CIPROCON EYE/EAR DROPS10ML(INDIANA)',
  'CIPROFLOXACIN EYE/EAR DROPS',
  'CIPROFLOXACIN EYE DROPS',
  'CIPROCON EYE DROPS 10ML',
  'CIPROCON EED 10ML (ETHIOPIA)NP',
  'CIPROCON EYE DROPS 5ML (DHS)',
];

const output = ['Updated Normalization test v2:'];
for (const name of testNames) {
  output.push(`"${name}" -> "${normalizeName(name)}"`);
}

// Additional test: Check if both product names normalize to match formula
output.push('\n--- Matching Test ---');
const yemen = normalizeName('CIPROCON EYE/EAR DROPS5ML(YEMEN)NP');
const indiana = normalizeName('CIPROCON EYE/EAR DROPS10ML(INDIANA)');
const formula = normalizeName('CIPROFLOXACIN EYE/EAR DROPS');
output.push(`YEMEN normalizes to: "${yemen}"`);
output.push(`INDIANA normalizes to: "${indiana}"`);
output.push(`Formula normalizes to: "${formula}"`);
output.push(`YEMEN === INDIANA: ${yemen === indiana}`);

// Debug step-by-step for YEMEN
output.push('\n--- Debug YEMEN step by step ---');
let str = 'CIPROCON EYE/EAR DROPS5ML(YEMEN)NP'.toLowerCase();
output.push(`1. lowercase: "${str}"`);
str = str.replace(/\s*\([^)]*\)/g, '');
output.push(`2. after parentheses removal: "${str}"`);
str = str.replace(/\d+(\.\d+)?\s*(gm|ml|mg|%|w\/v|w\/w)/gi, '');
output.push(`3. after dosage removal: "${str}"`);
str = str.replace(/(np|dhs|tp|ll|res)$/gi, '');
output.push(`4. after suffix at end: "${str}"`);
str = str.replace(/(np|dhs|tp|ll|res)\b/gi, '');
output.push(`5. after suffix standalone: "${str}"`);

fs.writeFileSync('normalize_test.txt', output.join('\n'));
console.log('Output written to normalize_test.txt');
