import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PassportStrategy } from "@nestjs/passport";
import { Strategy } from "passport-jwt";
import { AuthService } from "../auth.service.js";
import type { AuthUser, JwtPayload } from "../types/auth.types.js";
import type { Request } from "express";

const fromRefreshCookie = (req: Request): string | null =>
  req?.cookies?.refreshToken;

@Injectable()
export class JwtRefreshStrategy extends PassportStrategy(
  Strategy,
  "jwt-refresh",
) {
  constructor(
    config: ConfigService,
    private readonly authService: AuthService,
  ) {
    super({
      jwtFromRequest: fromRefreshCookie,
      secretOrKey: config.getOrThrow<string>("REFRESH_TOKEN_SECRET"),
      passReqToCallback: true,
    });
  }

  async validate(req: Request, payload: JwtPayload): Promise<AuthUser> {
    const user = await this.authService.validateRefreshToken(
      payload.sub,
      req.cookies.refreshToken,
    );
    if (!user) throw new UnauthorizedException("Please login again.");
    return user;
  }
}
