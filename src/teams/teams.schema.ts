import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

@Schema({ timestamps: true })
export class Team {
  @Prop({
    type: String,
    required: true,
    unique: true,
    trim: true,
    maxLength: 30,
  })
  name: string;
}

export type TeamDocument = HydratedDocument<Team>;
export const TeamSchema = SchemaFactory.createForClass(Team);
