import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { Task, TaskDocument } from "./tasks.schema.js";
import { CreateTaskDto } from "./dto/createTasks.dto.js";
import { UpdateTaskDto } from "./dto/updateTask.dto.js";

@Injectable()
export class TasksService {
  constructor(
    @InjectModel(Task.name) private readonly taskModel: Model<Task>,
  ) {}

  create(userId: string, createTaskDto: CreateTaskDto): Promise<TaskDocument> {
    return this.taskModel.create({ userId, ...createTaskDto });
  }

  findAll(): Promise<TaskDocument[]> {
    return this.taskModel.find().select("-__v").sort({ startTime: -1 });
  }

  findAllByUser(userId: string): Promise<TaskDocument[]> {
    return this.taskModel
      .find({ userId })
      .select("-__v")
      .sort({ startTime: -1 });
  }

  findById(id: string, userId: string) {
    const task = this.taskModel.findOne({ _id: id, userId }).select("-__v");

    return task ?? notFound();
  }

  async update(userId: string, id: string, dto: UpdateTaskDto) {
    const task = await this.taskModel.findOne({ _id: id, userId });
    if (!task) return notFound();

    // Loading and then saving lets the schema compare endTime with startTime.
    task.set(dto);
    return task.save();
  }

  async delete(userId: string, id: string) {
    const task = await this.taskModel.findOneAndDelete({ _id: id, userId });

    return task ?? notFound();
  }
}

const notFound = (): never => {
  throw new NotFoundException("Task not found");
};
