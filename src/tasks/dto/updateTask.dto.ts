import { PartialType } from "@nestjs/mapped-types";
import { CreateTaskDto } from "./createTasks.dto.js";

export class UpdateTaskDto extends PartialType(CreateTaskDto) {}
