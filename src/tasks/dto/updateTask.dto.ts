import { PartialType } from "@nestjs/mapped-types";
import { CreateTaskDto } from "./createTasks.dto.js";

// Every field is optional, but skipNullProperties: false means null is rejected.
export class UpdateTaskDto extends PartialType(CreateTaskDto, {
  skipNullProperties: false,
}) {}
