import { NextResponse } from 'next/server';
import connectToDatabase from '@/lib/db';
import ProductMaster from '@/models/ProductMaster';
import Batch from '@/models/Batch';

export async function GET() {
  try {
    await connectToDatabase();

    const excludePattern = /placebo|media\s*fill/i;
    const products = await ProductMaster.find().select('productCode productName').lean();
    const eligible = products.filter(
      (p) => !excludePattern.test((p.productName as string) || '')
    );
    const productCodes = eligible.map((p) => p.productCode as string);

    // Get all distinct itemCodes that appear in any batch document
    const batchDocs = await Batch.find(
      { 'batches.itemCode': { $in: productCodes } },
      { 'batches.itemCode': 1 }
    ).lean();

    const manufacturedCodes = new Set<string>();
    for (const doc of batchDocs) {
      for (const item of doc.batches) {
        if (productCodes.includes(item.itemCode)) {
          manufacturedCodes.add(item.itemCode);
        }
      }
    }

    const manufacturedCount = manufacturedCodes.size;
    const nonManufacturedCount = productCodes.length - manufacturedCount;

    return NextResponse.json({
      success: true,
      totalProducts: productCodes.length,
      manufacturedCount,
      nonManufacturedCount,
    });
  } catch (err) {
    console.error('manufactured-stats error:', err);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch manufactured stats' },
      { status: 500 }
    );
  }
}
