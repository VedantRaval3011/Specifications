import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IProductMaster extends Document {
  productCode: string;
  productName?: string;
  masterCardNumber?: string;
  masterCardNo?: string;       // links to formula.masterFormulaDetails.masterCardNo
  department?: string;
  effectiveBatchNo?: string;
  therapeuticCategory?: string;
  storageCondition?: string;
  sourceFile: string;
  createdAt: Date;
  updatedAt: Date;
}

const ProductMasterSchema: Schema = new Schema(
  {
    productCode: { type: String, required: true, unique: true, index: true },
    productName: { type: String },
    masterCardNumber: { type: String },
    masterCardNo: { type: String, index: true },
    department: { type: String },
    effectiveBatchNo: { type: String },
    therapeuticCategory: { type: String },
    storageCondition: { type: String },
    sourceFile: { type: String, required: true },
  },
  {
    timestamps: true,
    strict: false,
  }
);

// Prevent model overwrite in development
const ProductMaster: Model<IProductMaster> =
  mongoose.models.ProductMaster || mongoose.model<IProductMaster>('ProductMaster', ProductMasterSchema);

export default ProductMaster;
