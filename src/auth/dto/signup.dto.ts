import { Transform } from "class-transformer";
import {
  IsEmail,
  IsByteLength,
  IsString,
  MaxLength,
  MinLength,
  IsNotEmpty,
} from "class-validator";

const trim = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;

export class SignupDto {
  @IsNotEmpty({ message: "Name is required." })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(25)
  name: string;

  @IsNotEmpty({ message: "Email is required." })
  @Transform(trim)
  @IsEmail({}, { message: "Please provide a valid email." })
  email: string;

  // Length matters more than symbols. bcrypt only uses the first 72 bytes.
  @IsString()
  @MinLength(12, { message: "Password must be at least 12 characters." })
  @IsByteLength(0, 72, { message: "Password is too long (maximum 72 bytes)." })
  password: string;
}
