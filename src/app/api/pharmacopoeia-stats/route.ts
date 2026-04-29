import { NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/db';
import Formula from '@/models/Formula';
import { parsePharmacopoeia, getPharmacopoeiaLabel, PharmacopoeiaType } from '@/lib/pharmacopoeiaParser';

export const revalidate = 0; // Disable caching

export async function GET() {
  try {
    await connectToDatabase();

    // Fetch all product codes and names
    // We only need masterFormulaDetails
    const formulas = await Formula.find({}, { 'masterFormulaDetails.productCode': 1, 'masterFormulaDetails.productName': 1 }).lean();

    const stats: Record<string, { count: number; items: any[] }> = {};
    const totalItems = formulas.length;
    const distinctCodes = new Set<string>();

    for (const formula of formulas) {
      const code = formula.masterFormulaDetails?.productCode;
      const name = formula.masterFormulaDetails?.productName;

      if (!code) continue;

      distinctCodes.add(code);

      const types = parsePharmacopoeia(code);
      const label = getPharmacopoeiaLabel(types);

      if (!stats[label]) {
        stats[label] = { count: 0, items: [] };
      }

      stats[label].count++;
      stats[label].items.push({
        code,
        name,
        types
      });
    }

    // Sort valid keys first, Unknown last?
    // Convert to array for easier frontend consumption
    const aggregatedData = Object.entries(stats).map(([label, data]) => ({
      label,
      count: data.count,
      items: data.items
    })).sort((a, b) => b.count - a.count);

    return NextResponse.json({
      success: true,
      totalItems,
      distinctProductCodes: distinctCodes.size,
      data: aggregatedData
    });
  } catch (error) {
    console.error('Error dealing with pharmacopoeia stats:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch pharmacopoeia statistics' },
      { status: 500 }
    );
  }
}
