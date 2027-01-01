import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import mongoose, { HydratedDocument, Types } from "mongoose";

export type UserRole = "sysadmin" | "user";
export type TeamRole = "admin" | "user";

@Schema({ _id: false })
export class Membership {
  @Prop({
    type: mongoose.Schema.Types.ObjectId,
    ref: "Team",
    required: true,
    index: true,
  })
  teamId: Types.ObjectId;

  @Prop({
    type: String,
    enum: ["admin", "user"],
    default: "user",
  })
  role: TeamRole;
}

const MembershipSchema = SchemaFactory.createForClass(Membership);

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
    type: String,
    enum: ["sysadmin", "user"],
    default: "user",
  })
  role: UserRole;

  @Prop({
    type: [MembershipSchema],
    default: [],
  })
  memberships: Membership[];
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);
