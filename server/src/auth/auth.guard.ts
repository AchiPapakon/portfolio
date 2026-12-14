import {
    CanActivate,
    ExecutionContext,
    Injectable,
    UnauthorizedException,
    SetMetadata,
    ForbiddenException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { ConfigService } from '@nestjs/config';
import { JwtPayload } from './interfaces';
import { Reflector } from '@nestjs/core';

export const Roles = (...roles: string[]) => SetMetadata('roles', roles);

@Injectable()
export class AuthGuard implements CanActivate {
    constructor(
        private jwtService: JwtService,
        private configService: ConfigService,
        private reflector: Reflector,
    ) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request: Request = context.switchToHttp().getRequest<Request>();
        const token = this.extractTokenFromCookie(request);

        if (!token) {
            throw new UnauthorizedException('Authentication required');
        }

        let payload: JwtPayload;
        try {
            const jwtSecret = this.configService.get<string>('JWT_SECRET');
            payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
                secret: jwtSecret,
                algorithms: ['HS256'],
            });
        } catch {
            throw new UnauthorizedException('Invalid token');
        }

        if (!Number.isSafeInteger(payload.id) || payload.id <= 0) {
            throw new UnauthorizedException('Invalid token');
        }

        const requiredRoles = this.reflector.get<string[]>('roles', context.getHandler());
        if (requiredRoles?.length > 0 && !requiredRoles.includes(payload.role)) {
            throw new ForbiddenException('Insufficient permissions');
        }

        request['user'] = payload;
        return true;
    }

    private extractTokenFromCookie(request: Request): string | undefined {
        return typeof request.cookies?.auth_token === 'string' ? request.cookies.auth_token : undefined;
    }
}
