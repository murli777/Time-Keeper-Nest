import type { UserDocument } from "../users/users.schema.js";
import type { AuthUser } from "./types/auth.types.js";

export function toAuthUser(user: UserDocument): AuthUser {
  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    teamIds: user.memberships.map((m) => m.teamId.toString()),
    adminTeamIds: user.memberships
      .filter((team) => team.role === "admin")
      .map((m) => m.teamId.toString()),
  };
}
