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
import { TaskDocument } from "./tasks.schema.js";
import { json } from "express";

@Controller("tasks")
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  private serializeTask(task: TaskDocument) {
    const {
      id,
      title,
      description,
      client,
      category,
      status,
      startTime,
      endTime,
      startTimeFormatted,
      endTimeFormatted,
      timeSpent,
    } = task;

    return {
      id,
      title,
      description,
      client,
      category,
      status,
      startTime,
      endTime,
      startTimeFormatted,
      endTimeFormatted,
      timeSpent,
    };
  }

  @Post()
  async create(
    @CurrentUser("userId") userId: string,
    @Body(new ValidationPipe()) createTaskDto: CreateTaskDto,
  ) {
    const task = await this.tasksService.create(userId, createTaskDto);
    return this.serializeTask(task);
  }

  @Get()
  async findAll(@CurrentUser("userId") userId: string) {
    // Only your own tasks for now. The teams plan adds your teammates' tasks.
    const tasks = await this.tasksService.findAllByUser(userId);

    if (!tasks.length) {
      throw new NotFoundException("Tasks not found");
    }
    return tasks.map((task) => this.serializeTask(task));
  }

  @Get("me")
  async findAllByUser(@CurrentUser("userId") userId: string) {
    const tasks = await this.tasksService.findAllByUser(userId);

    if (!tasks.length) {
      throw new NotFoundException("Tasks not found");
    }
    return tasks.map((task) => this.serializeTask(task));
  }

  @Get(":id")
  async findOne(
    @CurrentUser("userId") userId: string,
    @Param("id") id: string,
  ) {
    const task = await this.tasksService.findById(id, userId);

    if (!task) {
      throw new NotFoundException("Task not found");
    }

    return this.serializeTask(task);
  }

  @Patch(":id")
  async update(
    @CurrentUser("userId") userId: string,
    @Param("id") id: string,
    @Body() updateTaskDto: UpdateTaskDto,
  ) {
    const task = await this.tasksService.update(userId, id, updateTaskDto);
    return this.serializeTask(task);
  }

  @Delete(":id")
  async delete(@CurrentUser("userId") userId: string, @Param("id") id: string) {
    const task = await this.tasksService.delete(userId, id);
    return this.serializeTask(task);
  }
}
