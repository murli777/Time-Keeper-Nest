import { UserRole } from "../../users/users.schema.js";

export interface JwtPayload {
  sub: string;
  name: string;
  email: string;
}
export interface AuthUser {
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  teamIds: string[];
  adminTeamIds: string[];
}
