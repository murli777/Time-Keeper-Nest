import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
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
  // Compared against when an email is unknown. See validateUser.
  private readonly dummyHash = bcrypt.hashSync(randomUUID(), 10);

  constructor(
    private readonly userService: UsersService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  private toPayload(user: AuthUser): JwtPayload {
    return { sub: user.userId, name: user.name, email: user.email };
  }

  signToken(user: AuthUser, tokenType: string) {
    const signedToken = this.jwtService.signAsync(this.toPayload(user), {
      secret: this.config.getOrThrow<string>(`${tokenType}_TOKEN_SECRET`),
      expiresIn: this.config.getOrThrow<string>(
        `${tokenType}_TOKEN_LIFETIME`,
      ) as JwtSignOptions["expiresIn"],
      // A random ID, so two tokens made in the same second are never identical.
      jwtid: randomUUID(),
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

    // Always do the slow comparison. If we skipped it for unknown emails, the
    // faster answer would reveal which emails have an account.
    const passwordHash = user ? user.password : this.dummyHash;
    const isValid: boolean = await bcrypt.compare(password, passwordHash);

    if (!user || !isValid) return null;
    return { userId: user.id, name: user.name, email: user.email };
  }

  async signUp(dto: SignupDto) {
    const { name, password, email } = dto;

    const passwordHash = await bcrypt.hash(password, 10);

    try {
      await this.userService.create({
        name,
        email,
        password: passwordHash,
      });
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

  // Swaps the refresh token for a new one, so each one works only once.
  async refresh(user: AuthUser, oldRefreshToken: string) {
    const accessToken = await this.signToken(user, "ACCESS");
    const refreshToken = await this.signToken(user, "REFRESH");

    const wasReplaced = await this.userService.replaceRefreshTokenHash(
      user.userId,
      hashToken(oldRefreshToken),
      hashToken(refreshToken),
    );
    if (!wasReplaced) throw new UnauthorizedException("Please login again.");

    return { accessToken, refreshToken };
  }

  // A malformed cookie can arrive as an object, so we check the type first.
  async logout(refreshToken: unknown) {
    if (typeof refreshToken === "string")
      await this.userService.clearRefreshTokenByHash(hashToken(refreshToken));
  }
}
