import { ConflictException, Injectable } from "@nestjs/common";
import { createHash, timingSafeEqual } from "node:crypto";
import { JwtService, type JwtSignOptions } from "@nestjs/jwt";
import { UsersService } from "../users/users.service.js";
import { ConfigService } from "@nestjs/config";
import { SignupDto } from "./dto/signup.dto.js";
import bcrypt from "bcryptjs";
import { AuthUser, JwtPayload } from "./types/auth.types.js";

export const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

@Injectable()
export class AuthService {
  constructor(
    private readonly userService: UsersService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  private toPayload(user: AuthUser): JwtPayload {
    return { sub: user.userId, name: user.name, email: user.email };
  }

  signToken(user: AuthUser, tokenType: string) {
    console.log(tokenType);

    const signedToken = this.jwtService.signAsync(this.toPayload(user), {
      secret: this.config.getOrThrow<string>(`${tokenType}_TOKEN_SECRET`),
      expiresIn: this.config.getOrThrow<string>(
        `${tokenType}_TOKEN_LIFETIME`,
      ) as JwtSignOptions["expiresIn"],
    });

    return signedToken;
  }

  async validateRefreshToken(userId: string, token: string) {
    const user = await this.userService.findByIdWithRefreshTokenHash(userId);
    if (!user?.refreshTokenHash || !token) return null;
    const storedToken = Buffer.from(user.refreshTokenHash);
    const cookieToken = Buffer.from(hashToken(token));

    if (
      storedToken.length !== cookieToken.length ||
      !timingSafeEqual(storedToken, cookieToken)
    )
      return null;
    return { userId: user.id, email: user.email, name: user.name };
  }

  async validateUser(
    email: string,
    password: string,
  ): Promise<AuthUser | null> {
    const user = await this.userService.findByEmailWithPassword(email);
    if (!user) return null;
    const isValid: boolean = await bcrypt.compare(password, user.password);

    if (!isValid) return null;
    return { userId: user.id, name: user.name, email: user.email };
  }

  async signUp(dto: SignupDto) {
    const { name, password, email } = dto;

    const passwordHash = await bcrypt.hash(password, 10);
    console.log("2 service hashed");

    try {
      const created = await this.userService.create({
        name,
        email,
        password: passwordHash,
      });
      console.log("4 service got back", created);
    } catch (error: any) {
      if (error?.code === 11000)
        throw new ConflictException("User with email already exists.");
      throw error;
    }
    return { success: true, msg: "created" };
  }

  async login(user: AuthUser) {
    const accessToken = await this.signToken(user, "ACCESS");
    const refreshToken = await this.signToken(user, "REFRESH");

    await this.userService.setRefreshTokenHash(
      user.userId,
      hashToken(refreshToken),
    );
    return { accessToken, refreshToken };
  }

  async logout(refreshToken?: string) {
    if (refreshToken)
      await this.userService.clearRefreshTokenByHash(hashToken(refreshToken));
  }
}
