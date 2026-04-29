import mongoose, { Document, Model, Schema } from 'mongoose';

export interface IDocxSpec {
  mfcName?: string;
  mfcNo?: string;
  productCode?: string;
  productName?: string;
  specificationNo?: string;
  reference?: string;
  versionNo?: string;
  supersedesNo?: string;
  effectiveDate?: string;
  reviewDate?: string;
  department?: string;
  pageNo?: string;
  genericName?: string;
  fileName: string;
  parsedAt: Date;
  // Compound unique key for duplicate detection
  uniqueKey: string;
}

export interface IDocxSpecDocument extends IDocxSpec, Document {}

const DocxSpecSchema = new Schema<IDocxSpecDocument>(
  {
    mfcName: { type: String },
    mfcNo: { type: String, index: true },
    productCode: { type: String, index: true },
    productName: { type: String },
    specificationNo: { type: String, index: true },
    reference: { type: String },
    versionNo: { type: String },
    supersedesNo: { type: String },
    effectiveDate: { type: String },
    reviewDate: { type: String },
    department: { type: String },
    pageNo: { type: String },
    genericName: { type: String },
    fileName: { type: String, required: true },
    parsedAt: { type: Date, default: Date.now },
    // Unique key = mfcNo + productCode + specificationNo
    uniqueKey: { type: String, required: true, unique: true },
  },
  {
    timestamps: true,
  }
);

// Create compound index for faster lookups
DocxSpecSchema.index({ mfcNo: 1, productCode: 1, specificationNo: 1 });

/**
 * Generate unique key from the data
 */
export function generateUniqueKey(mfcNo?: string, productCode?: string, specificationNo?: string): string {
  const parts = [
    (mfcNo || '').trim().toUpperCase(),
    (productCode || '').trim().toUpperCase(),
    (specificationNo || '').trim().toUpperCase(),
  ];
  return parts.join('|');
}

export const DocxSpec: Model<IDocxSpecDocument> = 
  mongoose.models.DocxSpec || mongoose.model<IDocxSpecDocument>('DocxSpec', DocxSpecSchema);
