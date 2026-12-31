import { Body, Controller, Post, Res, Req, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { AuthService } from "./auth.service.js";
import type { CookieOptions, Request, Response } from "express";
import { Public } from "./decorators/public.decorator.js";
import { SignupDto } from "./dto/signup.dto.js";
import { LocalAuthGuard } from "./guards/local-auth.guard.js";
import { CurrentUser } from "./decorators/current-user.decorator.js";
import type { AuthUser } from "./types/auth.types.js";
import { JwtRefreshGuard } from "./guards/jwt-refresh.guard.js";

const refreshCookieOptions = (): CookieOptions => ({
  httpOnly: true,
  // Other websites cannot make the browser send this cookie with a POST.
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  maxAge: 14 * 24 * 60 * 60 * 1000,
});

// Stricter than the general limit: 10 attempts per minute, per IP address.
const AUTH_LIMIT = { default: { ttl: 60_000, limit: 10 } };

@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle(AUTH_LIMIT)
  @Post("signup")
  signUp(@Body() signupDto: SignupDto) {
    return this.authService.signUp(signupDto);
  }

  @Public()
  @Throttle(AUTH_LIMIT)
  @UseGuards(LocalAuthGuard)
  @Post("login")
  async login(
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { accessToken, refreshToken } = await this.authService.login(user);
    res.cookie("refreshToken", refreshToken, refreshCookieOptions());
    return {
      success: true,
      msg: "authenticatedd",
      userId: user.userId,
      accessToken,
    };
  }

  @Public()
  @UseGuards(JwtRefreshGuard)
  @Post("refresh")
  async refresh(
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { accessToken, refreshToken } = await this.authService.refresh(
      user,
      req.cookies.refreshToken,
    );
    res.cookie("refreshToken", refreshToken, refreshCookieOptions());
    return { accessToken };
  }

  @Public()
  @Post("logout")
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.authService.logout(req.cookies?.refreshToken);
    const { maxAge, ...clearOptions } = refreshCookieOptions();
    res.clearCookie("refreshToken", clearOptions);
    return { success: true, msg: "Logged out successfully." };
  }
}
