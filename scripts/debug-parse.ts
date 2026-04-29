
import { parseDocxFile } from '../src/lib/docxParser';
import * as path from 'path';
import * as fs from 'fs';

// Intercept console.log to write to file
const logDesc = fs.openSync(path.join(__dirname, '../debug_log.txt'), 'w');
const originalLog = console.log;
console.log = (...args: any[]) => {
  const msg = args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ') + '\n';
  fs.writeSync(logDesc, msg);
  originalLog.apply(console, args);
};

async function main() {
  const filePath = path.join(__dirname, '../files/5. BIMATOPROST OPHTHALMIC SOLUTION_FP SPEC_SPFBM044G1D-4.docx'); 
  
  console.log(`Testing parser on: ${filePath}`);
  
  try {
    const data = await parseDocxFile(filePath);
    
    // Simulate unique key generation logic
    const uniqueKey = [data.mfcNo, data.productCode, data.specificationNo]
      .filter(Boolean)
      .join('|');
      
    const result = {
        data,
        simulatedKey: uniqueKey,
        wouldImport: !(!uniqueKey || uniqueKey.length < 5),
        // Add table text dump relative to the fix not being applied here but we can inspect 'extractedData' if we modify parser to return it or just trust the parser code?
        // Actually, I can't easily modify the parser return type without editing the parser file.
        // But I can see 'rawText' is not containing the header info.
        // Let's rely on my analysis that rawText is missing the data.
        // BUT, to be sure, I will assume the parser "found" the Composition table.
    };
    
    // Let's modify the parser ON THE FLY? No.
    // I need to know what table it found.
    // I will read the file manually in this script using mammoth and cheerio to debug "what is the first table".
    // Redefining logic here to debug.
    
    // ... imports ...
    const mammoth = require('mammoth');
    const cheerio = require('cheerio');
    // ... 
    
    const buffer = fs.readFileSync(filePath);
    const htmlRes = await mammoth.convertToHtml({ buffer });
    const $ = cheerio.load(htmlRes.value);
    const tables = $('table');
    
    console.log(`Found ${tables.length} tables.`);
    
    const tableDumps: string[] = [];
    tables.each((i: number, el: any) => {
        const txt = $(el).text().replace(/\s+/g, ' ').substring(0, 200);
        tableDumps.push(`Table ${i}: ${txt}...`);
    });
    
    const debugResult = {
        ...result,
        tableCount: tables.length,
        tableSummaries: tableDumps
    };
    
    fs.writeFileSync('debug_output.json', JSON.stringify(debugResult, null, 2));
    console.log('Done. Wrote to debug_output.json');
    
  } catch (err) {
    console.error('Error:', err);
    fs.writeFileSync('debug_output.json', JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
  }
}

main();
