import {
  Body,
  Controller,
  Post,
  Get,
  Res,
  Req,
  UseGuards,
} from "@nestjs/common";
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
  secure: process.env.NODE_ENV === "production",
  maxAge: 14 * 24 * 60 * 60 * 1000,
});

@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post("signup")
  signUp(@Body() signupDto: SignupDto) {
    console.log("1 controller got", signupDto);

    return this.authService.signUp(signupDto);
  }

  @Public()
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
  @Get("refresh")
  async refresh(@CurrentUser() user: AuthUser) {
    const accessToken = await this.authService.signToken(user, "ACCESS");
    return { accessToken };
  }

  @Public()
  @Get("logout")
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.authService.logout(req.cookies?.refreshToken);
    const { maxAge, ...clearOptions } = refreshCookieOptions();
    res.clearCookie("refreshToken", clearOptions);
    return { success: true, msg: "Logged out successfully." };
  }
}
