import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { TasksService } from "./tasks.service.js";
import { TasksController } from "./tasks.controller.js";
import { Task, TaskSchema } from "./tasks.schema.js";

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Task.name, schema: TaskSchema }]),
  ],
  controllers: [TasksController],
  providers: [TasksService],
})
export class TaskssModule {}
