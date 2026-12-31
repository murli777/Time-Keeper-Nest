import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import mongoose, { HydratedDocument, Types } from "mongoose";

export type UserRole = "sysadmin" | "admin" | "user";

@Schema({
  timestamps: true,
  toJSON: {
    transform: (_doc, ret: Record<string, unknown>) => {
      delete ret.password;
      delete ret.refreshTokenHash;
      delete ret.__v;
      return ret;
    },
  },
})
export class User {
  @Prop({
    required: true,
    trim: true,
    maxlength: 25,
  })
  name: string;

  @Prop({
    required: true,
    unique: true,
    trim: true,
    lowercase: true,
  })
  email: string;

  @Prop({ required: true, select: false })
  password: string;

  @Prop({ select: false })
  refreshTokenHash?: string;

  @Prop({
    type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Team" }],
    default: [],
    index: true,
  })
  teams: Types.ObjectId[];

  @Prop({
    type: String,
    enum: ["sysadmin", "admin", "user"],
    default: "user",
  })
  role: UserRole;
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);
