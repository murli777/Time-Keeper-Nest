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
    const document = await this.userModel.create(data);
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

  // Finding and replacing in one step means that if the same token is sent twice
  // at the same moment, only one request succeeds.
  async replaceRefreshTokenHash(
    id: string,
    oldHash: string,
    newHash: string,
  ): Promise<boolean> {
    const result = await this.userModel
      .updateOne(
        { _id: id, refreshTokenHash: oldHash },
        { $set: { refreshTokenHash: newHash } },
      )
      .exec();
    return result.modifiedCount === 1;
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
