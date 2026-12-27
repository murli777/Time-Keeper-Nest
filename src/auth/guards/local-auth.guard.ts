import {
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import type { Request } from "express";

@Injectable()
export class LocalAuthGuard extends AuthGuard("local") {
  canActivate(context: ExecutionContext) {
    const body = context.switchToHttp().getRequest<Request>().body;
    const hasEmail = typeof body?.email === "string" && body.email !== "";
    const hasPassword =
      typeof body?.password === "string" && body.password !== "";

    // Without this check, passport-local would also accept them from the URL.
    if (!hasEmail || !hasPassword)
      throw new UnauthorizedException("Username or password is incorrect.");

    return super.canActivate(context);
  }
}
