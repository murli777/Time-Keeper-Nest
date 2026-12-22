import { Transform } from "class-transformer";
import {
  IsEmail,
  Matches,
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
  @MinLength(1)
  @MaxLength(25)
  name: string;

  @IsNotEmpty({ message: "Email is required." })
  @Transform(trim)
  @IsEmail({}, { message: "Please provide a valid email." })
  email: string;

  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,20}$/, {
    message:
      "Password must be 8-20 characters with a lowercase, an uppercase and one of @$!%*?&",
  })
  password: string;
}
