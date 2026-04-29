import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IMasterFormulaDetails {
  masterCardNo: string;      // MFC / MFR No.
  productCode: string;
  productName: string;
  specification: string;     // Specification No.
  revisionNo: string;
  date: Date;
}

export interface ICompanyInfo {
  pageNumber: string;        // e.g., "Page 1 of 5"
}

export interface IFormula extends Document {
  masterFormulaDetails: IMasterFormulaDetails;
  companyInfo: ICompanyInfo;
  createdAt: Date;
  updatedAt: Date;
}

const MasterFormulaDetailsSchema = new Schema<IMasterFormulaDetails>({
  masterCardNo: { type: String, required: true, index: true },
  productCode: { type: String, required: true, index: true },
  productName: { type: String, required: true },
  specification: { type: String, required: true, index: true },
  revisionNo: { type: String, required: true },
  date: { type: Date, required: true },
});

const CompanyInfoSchema = new Schema<ICompanyInfo>({
  pageNumber: { type: String, required: true },
});

const FormulaSchema = new Schema<IFormula>(
  {
    masterFormulaDetails: { type: MasterFormulaDetailsSchema, required: true },
    companyInfo: { type: CompanyInfoSchema, required: true },
  },
  {
    timestamps: true,
  }
);

// Compound index for uniqueness
FormulaSchema.index(
  { 
    'masterFormulaDetails.productCode': 1, 
    'masterFormulaDetails.specification': 1 
  }, 
  { unique: true }
);

export const Formula: Model<IFormula> = 
  mongoose.models.Formula || mongoose.model<IFormula>('Formula', FormulaSchema);

export default Formula;
