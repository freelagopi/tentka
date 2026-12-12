import mongoose, { Document, Schema, Types } from 'mongoose';

export interface CategoryDoc extends Document {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  description: string;
  iconName: string;
  image?: {
    publicId: string;
    url: string;
  };
  displayOrder: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const categorySchema = new Schema<CategoryDoc>(
  {
    name: { type: String, required: true, unique: true, trim: true, maxlength: 80 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    description: { type: String, default: '', maxlength: 300 },
    iconName: { type: String, default: 'Tent' },
    image: {
      publicId: String,
      url: String,
    },
    displayOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  {
    timestamps: true,
    collection: 'categories',
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.__v;
        return ret;
      },
    },
  },
);

categorySchema.index({ isActive: 1, displayOrder: 1 });

export const CategoryModel =
  (mongoose.models.Category as mongoose.Model<CategoryDoc> | undefined) ||
  mongoose.model<CategoryDoc>('Category', categorySchema);
