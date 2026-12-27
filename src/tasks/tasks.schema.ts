import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import mongoose, { HydratedDocument, Types } from "mongoose";

import { TASK_CATEGORIES, TASK_STATUSES } from "./allowed-values.js";
import { formatDateTime } from "../utils/format-date.util.js";

@Schema({
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true },
})
export class Task {
  @Prop({
    type: String,
    required: [true, "Title is required"],
    trim: true,
    minlength: [3, "Title must be at least 3 characters long"],
    maxlength: [100, "Title cannot exceed 100 characters"],
  })
  title: string;

  @Prop({
    type: String,
    required: [true, "Description is required"],
    trim: true,
    minlength: [5, "Description must be at least 5 characters long"],
    maxlength: [2500, "Description cannot exceed 2500 characters"],
  })
  description: string;

  @Prop({
    type: String,
    required: [true, "Client name is required"],
    trim: true,
    minlength: [2, "Client name must be at least 2 characters long"],
    maxlength: [50, "Client name cannot exceed 50 characters"],
  })
  client: string;

  @Prop({
    type: String,
    required: [true, "Category is required"],
    enum: {
      values: [...TASK_CATEGORIES],
      message: `Category must be one of: ${TASK_CATEGORIES.join(", ")}`,
    },
  })
  category: string;

  @Prop({
    type: Date,
    required: [true, "Start time is required"],
  })
  startTime: Date;

  @Prop({
    type: Date,
    required: [true, "End time is required"],
    validate: {
      validator: function (this: TaskDocument, value: Date) {
        return !this.startTime || value > this.startTime;
      },
      message: "End time must be after start time",
    },
  })
  endTime: Date;

  @Prop({
    type: String,
    enum: {
      values: [...TASK_STATUSES],
      message: `Status must be one of: ${TASK_STATUSES.join(", ")}`,
    },
    default: "pending",
  })
  status: string;

  @Prop({
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true,
  })
  userId: Types.ObjectId;

  readonly timeSpent: number;
  readonly startTimeFormatted: string | null;
  readonly endTimeFormatted: string | null;
}

export type TaskDocument = HydratedDocument<Task>;

export const TaskSchema = SchemaFactory.createForClass(Task);

TaskSchema.virtual("timeSpent").get(function (this: TaskDocument) {
  if (!this.startTime || !this.endTime) return 0;
  return Math.round(
    (this.endTime.getTime() - this.startTime.getTime()) / 60000,
  );
});

TaskSchema.virtual("startTimeFormatted").get(function (this: TaskDocument) {
  return formatDateTime(this.startTime);
});

TaskSchema.virtual("endTimeFormatted").get(function (this: TaskDocument) {
  return formatDateTime(this.endTime);
});
