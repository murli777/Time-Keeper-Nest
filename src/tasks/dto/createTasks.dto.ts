import { Transform } from "class-transformer";
import {
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";
import { TASK_CATEGORIES, TASK_STATUSES } from "../allowed-values.js";

const trim = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;

export class CreateTaskDto {
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  title: string;

  @Transform(trim)
  @IsString()
  @MinLength(5)
  @MaxLength(2500)
  description: string;

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(50)
  client: string;

  @IsIn(TASK_CATEGORIES)
  category: string;

  @IsISO8601()
  startTime: string;

  @IsISO8601()
  endTime: string;

  @IsOptional()
  @IsIn(TASK_STATUSES)
  status?: string;
}
