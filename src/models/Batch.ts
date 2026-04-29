import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IBatchItem {
  itemCode: string;          // Product Code
  batchNumber: string;
}

export interface IBatch extends Document {
  batches: IBatchItem[];
  totalBatches: number;
  createdAt: Date;
  updatedAt: Date;
}

const BatchItemSchema = new Schema<IBatchItem>({
  itemCode: { type: String, required: true, index: true },
  batchNumber: { type: String, required: true, index: true },
});

const BatchSchema = new Schema<IBatch>(
  {
    batches: { type: [BatchItemSchema], required: true },
    totalBatches: { type: Number, required: true },
  },
  {
    timestamps: true,
  }
);

// Compound index for batch lookup
BatchSchema.index({ 'batches.itemCode': 1 });

export const Batch: Model<IBatch> = 
  mongoose.models.Batch || mongoose.model<IBatch>('Batch', BatchSchema);

export default Batch;
