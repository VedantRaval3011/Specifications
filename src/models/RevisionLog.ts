import mongoose, { Document, Model, Schema } from 'mongoose';

/**
 * Interface for a revision log entry
 * Used to track all periodic revisions for audit purposes
 */
export interface IRevisionLog {
  // Document identification
  documentPath: string;
  fileName: string;
  productCode: string;
  productName?: string;
  mfcNo?: string;

  // Version tracking - previous values
  previousSpecNo: string;
  previousVersion: string;
  previousSupersedesNo: string;
  previousEffectiveDate: string;
  previousReviewDate: string;

  // Version tracking - new values
  newSpecNo: string;
  newVersion: string;
  newSupersedesNo: string;
  newEffectiveDate: string;
  newReviewDate: string;

  // Revision history entry details
  revisionHistorySrNo: number;
  revisionHistoryRevNo: number;
  revisionHistoryYear: number;

  // Audit information
  revisedBy: string;
  revisedAt: Date;
  reason: string;
  
  // File management
  backupPath: string;
  newFilePath: string;
  
  // Status tracking
  status: 'completed' | 'pending' | 'cancelled' | 'failed';
  errorMessage?: string;
}

export interface IRevisionLogDocument extends IRevisionLog, Document {}

const RevisionLogSchema = new Schema<IRevisionLogDocument>(
  {
    // Document identification
    documentPath: { type: String, required: true },
    fileName: { type: String, required: true, index: true },
    productCode: { type: String, required: true, index: true },
    productName: { type: String },
    mfcNo: { type: String },

    // Version tracking - previous values
    previousSpecNo: { type: String, required: true },
    previousVersion: { type: String, required: true },
    previousSupersedesNo: { type: String },
    previousEffectiveDate: { type: String },
    previousReviewDate: { type: String, required: true },

    // Version tracking - new values
    newSpecNo: { type: String, required: true },
    newVersion: { type: String, required: true },
    newSupersedesNo: { type: String, required: true },
    newEffectiveDate: { type: String, required: true },
    newReviewDate: { type: String, required: true },

    // Revision history entry details
    revisionHistorySrNo: { type: Number, required: true },
    revisionHistoryRevNo: { type: Number, required: true },
    revisionHistoryYear: { type: Number, required: true },

    // Audit information
    revisedBy: { type: String, required: true },
    revisedAt: { type: Date, required: true, default: Date.now },
    reason: { type: String, required: true, default: 'Periodic revision' },
    
    // File management
    backupPath: { type: String, required: true },
    newFilePath: { type: String, required: true },
    
    // Status tracking
    status: { 
      type: String, 
      enum: ['completed', 'pending', 'cancelled', 'failed'],
      required: true,
      default: 'pending'
    },
    errorMessage: { type: String },
  },
  {
    timestamps: true,
  }
);

// Indexes for common queries
RevisionLogSchema.index({ productCode: 1, revisedAt: -1 });
RevisionLogSchema.index({ status: 1 });
RevisionLogSchema.index({ revisedAt: -1 });

export const RevisionLog: Model<IRevisionLogDocument> = 
  mongoose.models.RevisionLog || mongoose.model<IRevisionLogDocument>('RevisionLog', RevisionLogSchema);

export default RevisionLog;
