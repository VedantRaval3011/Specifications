import { connectToDatabase } from '../src/lib/db';
import Formula from '../src/models/Formula';

const KNOWN_SUFFIXES = ['I', 'B', 'U', 'H', 'E', 'J'];

async function analyze() {
  try {
    await connectToDatabase();
    
    // Fetch only product codes
    const formulas = await Formula.find({}, { 'masterFormulaDetails.productCode': 1 }).lean();
    
    const counts: Record<string, number> = {};
    const examples: Record<string, string[]> = {};

    for (const f of formulas) {
      const code = f.masterFormulaDetails?.productCode?.trim().toUpperCase();
      if (!code) continue;

      // Find the last letter
      const match = code.match(/[A-Z]/g);
      if (!match) continue; // No letters?
      
      const lastLetter = match[match.length - 1]; // Use the very last letter found
      
      // Also, check strict suffix (last character of string)
      const strictSuffix = code.charAt(code.length - 1);
      const isNumber = /[0-9]/.test(strictSuffix);

      // We want to analyze what the "Pharmacopoeia" char is.
      // If code ends in number like "MK032B2I", strict suffix is 'I'.
      // If code is "IFEDHFN230", strict suffix is '0'. Last letter is 'N'. 
      // Does 'N' mean something? Or is it part of a random string?
      
      const key = lastLetter; 

      if (!counts[key]) {
        counts[key] = 0;
        examples[key] = [];
      }
      counts[key]++;
      if (examples[key].length < 3) examples[key].push(code);
    }

    const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    
    console.log(JSON.stringify(sorted.map(([char, count]) => ({
      char, 
      count, 
      examples: examples[char]
    })), null, 2));

    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

analyze();
