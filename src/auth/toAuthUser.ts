import type { UserDocument } from "../users/users.schema.js";
import type { AuthUser } from "./types/auth.types.js";

export function toAuthUser(user: UserDocument): AuthUser {
  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    teams: user.teams.map((teamId) => teamId.toString()),
  };
}
