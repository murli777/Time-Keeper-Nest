import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  ValidationPipe,
} from "@nestjs/common";
import { TasksService } from "./tasks.service.js";
import { CreateTaskDto } from "./dto/createTasks.dto.js";
import { UpdateTaskDto } from "./dto/updateTask.dto.js";
import { CurrentUser } from "../auth/decorators/current-user.decorator.js";

@Controller("tasks")
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Post()
  async create(
    @CurrentUser() userId: string,
    @Body(new ValidationPipe()) createTaskDto: CreateTaskDto,
  ) {
    return await this.tasksService.create(userId, createTaskDto);
  }

  @Get()
  findAll() {
    const tasks = this.tasksService.findAll();

    if (!tasks) {
      throw new NotFoundException("Tasks not found");
    }
    return tasks;
  }

  @Get("me")
  findAllByUser(@CurrentUser("userId") userId: string) {
    const tasks = this.tasksService.findAllByUser(userId);

    if (!tasks) {
      throw new NotFoundException("Tasks not found");
    }
    return tasks;
  }

  @Get(":id")
  async findOne(
    @CurrentUser("userId") userId: string,
    @Param("id") id: string,
  ) {
    const task = await this.tasksService.findById(userId, id);

    if (!task) {
      throw new NotFoundException("Task not found");
    }

    return task;
  }

  @Patch(":id")
  async update(
    @CurrentUser("userId") userId: string,
    @Param("id") id: string,
    @Body() updateTaskDto: UpdateTaskDto,
  ) {
    return await this.tasksService.update(userId, id, updateTaskDto);
  }

  @Delete(":id")
  async delete(@CurrentUser("userId") userId: string, @Param("id") id: string) {
    return await this.tasksService.delete(userId, id);
  }
}
