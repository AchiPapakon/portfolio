import {
    BadRequestException,
    ExecutionContext,
    ForbiddenException,
    UnauthorizedException,
    ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { randomBytes } from 'node:crypto';
import { Response } from 'express';
import { Repository } from 'typeorm';
import { UpdateUserDto } from '../propertyManagement/users/dto/UpdateUserDto';
import { User } from '../propertyManagement/users/user.entity';
import { UsersService } from '../propertyManagement/users/users.service';
import { AuthController } from './auth.controller';
import { AuthGuard, Roles } from './auth.guard';
import { AuthService } from './auth.service';

const profile = { id: 7, firstName: 'Test', lastName: 'User', email: 'test@example.com' };
const secret = randomBytes(32).toString('hex');
const jwt = new JwtService({ secret });

it('hashes admin-created passwords, permits login, and never returns the password', async () => {
    let stored: User;
    const repository = {
        save: (user: User) => (stored = { ...user, id: profile.id }),
        update: (_id: number, patch: Partial<User>) => Object.assign(stored, patch),
        findOneBy: () => profile,
        findOne: ({ select }: { select: { password?: boolean } }) => (select.password ? stored : profile),
    } as unknown as Repository<User>;
    const users = new UsersService(repository);
    const auth = new AuthService(jwt, repository);
    const password = 'first password';
    const replacement = 'replacement password';
    const { email, firstName, lastName, id } = profile;
    expect(await users.create({ email, firstName, lastName, password })).toEqual(profile);
    expect((await auth.login(email, password)).user).toEqual({ ...profile, role: 'user' });
    expect(await users.update(id, { password: replacement })).toEqual(profile);
    await expect(auth.login(email, password)).rejects.toThrow(UnauthorizedException);
    expect((await auth.login(email, replacement)).user).toEqual({ ...profile, role: 'user' });
});

it('validates self-service profile updates with the concrete request type', async () => {
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
    const [metatype] = Reflect.getMetadata('design:paramtypes', AuthController.prototype, 'updateSelf') as [
        typeof UpdateUserDto,
    ];
    const validate = (body: object) => pipe.transform(body, { type: 'body', metatype });
    await expect(validate({ firstName: 'New' })).resolves.toMatchObject({ firstName: 'New' });
    await expect(validate({ role: 'admin' })).rejects.toThrow(BadRequestException);
    await expect(validate({ password: 'short' })).rejects.toThrow(BadRequestException);
    await expect(validate({ password: '🚀'.repeat(19) })).rejects.toThrow(BadRequestException);
});

it('distinguishes invalid credentials from insufficient permissions', async () => {
    class AdminController {
        @Roles('admin')
        list(this: void) {}
    }
    const guard = new AuthGuard(jwt, new ConfigService({ JWT_SECRET: secret }), new Reflector());
    const request = { cookies: { auth_token: 'invalid' } };
    const context = {
        switchToHttp: () => ({ getRequest: () => request }),
        getHandler: () => AdminController.prototype.list,
    } as unknown as ExecutionContext;
    await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
    request.cookies.auth_token = jwt.sign({ role: 'admin' });
    await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
    request.cookies.auth_token = jwt.sign({ ...profile, role: 'user' });
    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
    request.cookies.auth_token = jwt.sign({ ...profile, role: 'admin' });
    await expect(guard.canActivate(context)).resolves.toBe(true);
});

it.each([
    ['production', 'lax'],
    ['development', 'none'],
])('matches login and logout cookie settings in %s', async (mode, sameSite) => {
    const original = process.env.NODE_ENV;
    const service = { login: () => ({ access_token: 'token', user: profile }) } as unknown as AuthService;
    const response = { cookie: jest.fn(), clearCookie: jest.fn() };
    try {
        process.env.NODE_ENV = mode;
        const controller = new AuthController(service);
        const res = response as unknown as Response;
        await controller.login({ email: profile.email, password: 'secret' }, res);
        controller.logout(res);
        const options = { httpOnly: true, secure: true, sameSite, path: '/' };
        expect(response.cookie).toHaveBeenCalledWith('auth_token', 'token', expect.objectContaining(options));
        expect(response.clearCookie).toHaveBeenCalledWith('auth_token', options);
    } finally {
        process.env.NODE_ENV = original;
    }
});
