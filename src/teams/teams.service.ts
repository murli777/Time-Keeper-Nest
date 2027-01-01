import { ConflictException, Injectable } from "@nestjs/common";
import { Team, TeamDocument } from "./teams.schema.js";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { AuthUser } from "../auth/types/auth.types.js";

@Injectable()
export class TeamsService {
  constructor(
    @InjectModel(Team.name) private readonly teamModel: Model<Team>,
  ) {}

  async create(name: string): Promise<TeamDocument> {
    try {
      const created = await this.teamModel.create({ name });
      return created;
    } catch (error: any) {
      if (error?.code === 11000) {
        throw new ConflictException(" Team with the name already exists.");
      }

      throw error;
    }
  }
  findAll(user: AuthUser) {
    const query =
      user.role === "sysadmin" ? {} : { _id: { $in: user.teamIds } };

    const documents = this.teamModel.find(query).sort({ name: 1 }).exec();

    return documents;
  }
}
