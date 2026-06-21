import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import { AuthenticatedRequest, OrgContext } from "../types/request";

export const CurrentOrg = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): OrgContext | undefined => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return req.org;
  },
);
