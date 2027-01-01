import { Body, Controller, Get, Post } from "@nestjs/common";
import { TeamsService } from "./teams.service.js";
import { CreateTeamDto } from "./dto/teams.dto.js";
import { Roles } from "../auth/decorators/roles.decorator.js";
import type { AuthUser } from "../auth/types/auth.types.js";
import { CurrentUser } from "../auth/decorators/current-user.decorator.js";

@Controller("teams")
export class TeamsController {
  constructor(private readonly teamsService: TeamsService) {}

  @Roles("sysadmin")
  @Post()
  async create(@Body() createTeamDto: CreateTeamDto) {
    const { id, name } = await this.teamsService.create(createTeamDto.name);

    return { id, name };
  }

  @Roles("sysadmin")
  @Get()
  async findAll(@CurrentUser() user: AuthUser) {
    const documents = await this.teamsService.findAll(user);
    return documents.map(({ id, name }) => ({
      id,
      name,
    }));
  }
}
