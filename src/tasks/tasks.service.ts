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

  findAll(userId: string): Promise<TaskDocument[]> {
    return this.taskModel
      .find({ _id: userId })
      .select("-__v")
      .sort({ startTime: -1 });
  }

  findById(userId: string, id: string) {
    const task = this.taskModel.findOne({ _i: id, userId }).select("-__v");

    return task ?? notFound();
  }

  async update(userId: string, id: string, dto: UpdateTaskDto) {
    const task = await this.taskModel.findOneAndUpdate(
      { _id: id, userId },
      { $set: dto },
      { returnDocument: "after", runValidators: true },
    );

    return task ?? notFound();
  }

  delete(userId: string, id: string) {
    const task = this.taskModel.findOneAndUpdate({ _id: id, userId });

    return task ?? notFound();
  }
}

const notFound = (): never => {
  throw new NotFoundException("Task not found");
};
