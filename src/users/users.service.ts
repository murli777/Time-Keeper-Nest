import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { User, UserDocument } from "./users.schema.js";

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<User>,
  ) {}

  async create(data: {
    name: string;
    email: string;
    password: string;
  }): Promise<UserDocument> {
    console.log("3 users.create called");
    const document = await this.userModel.create(data);
    console.log("3b saved", document.id);
    return document;
  }

  findById(id: string): Promise<UserDocument | null> {
    return this.userModel.findById(id);
  }

  findByEmailWithPassword(email: string): Promise<UserDocument | null> {
    return this.userModel
      .findOne({ email: email.toLowerCase() })
      .select("+password")
      .exec();
  }

  findByIdWithRefreshTokenHash(id: string): Promise<UserDocument | null> {
    return this.userModel.findById(id).select("+refreshTokenHash").exec();
  }

  async setRefreshTokenHash(id: string, hash: string) {
    await this.userModel
      .updateOne({ _id: id }, { $set: { refreshTokenHash: hash } })
      .exec();
  }

  async clearRefreshTokenByHash(hash: string): Promise<void> {
    await this.userModel
      .updateOne(
        { refreshTokenHash: hash },
        { $unset: { refreshTokenHash: "" } },
      )
      .exec();
  }
}
