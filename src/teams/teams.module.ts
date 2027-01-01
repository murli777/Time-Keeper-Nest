import { Module } from "@nestjs/common";
import { TeamsService } from "./teams.service.js";
import { TeamsController } from "./teams.controller.js";
import { MongooseModule } from "@nestjs/mongoose";
import { Team, TeamSchema } from "./teams.schema.js";

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Team.name, schema: TeamSchema }]),
  ],
  controllers: [TeamsController],
  providers: [TeamsService],
})
export class TeamsModule {}
