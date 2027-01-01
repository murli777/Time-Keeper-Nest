import { Controller, Get } from "@nestjs/common";
import { UsersService } from "./users.service.js";
import { Roles } from "../auth/decorators/roles.decorator.js";

@Controller("users")
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Roles("sysadmin")
  @Get()
  async findAll() {
    const users = await this.usersService.findAll();

    return users.map(({ id, email, name, role, memberships }) => {
      return { id, email, name, role, memberships };
    });
  }
}
