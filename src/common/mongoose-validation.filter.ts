import { ArgumentsHost, Catch, ExceptionFilter } from "@nestjs/common";
import { Error as MongooseError } from "mongoose";
import type { Response } from "express";

@Catch(MongooseError.ValidationError, MongooseError.CastError)
export class MongooseExceptionFilter implements ExceptionFilter {
  catch(
    error: MongooseError.ValidationError | MongooseError.CastError,
    host: ArgumentsHost,
  ) {
    const res = host.switchToHttp().getResponse<Response>();
    const message =
      error instanceof MongooseError.ValidationError
        ? Object.values(error.errors).map((e) => e.message)
        : [`Invalid value for ${error.path === "_id" ? "id" : error.path}`];

    res.status(400).json({ statusCode: 400, error: "Bad Request", message });
  }
}
