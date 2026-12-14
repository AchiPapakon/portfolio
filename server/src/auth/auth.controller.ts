import { Body, Controller, Get, HttpCode, Post, Put, Req, Res, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service';
import { CreateUserDto } from '../propertyManagement/users/dto/CreateUserDto';
import { UpdateUserDto } from '../propertyManagement/users/dto/UpdateUserDto';
import { LoginDto } from './dto/LoginDto';
import { CookieOptions, Request, Response } from 'express';
import { AuthGuard } from './auth.guard';
import { JwtPayload } from './interfaces';

@Controller('auth')
export class AuthController {
    private readonly cookieOptions: CookieOptions = {
        httpOnly: true,
        secure: true,
        sameSite: process.env.NODE_ENV === 'development' ? 'none' : 'lax',
        path: '/',
    };

    constructor(private authService: AuthService) {}

    @HttpCode(201)
    @Post('register')
    async register(@Body() createUserDto: CreateUserDto, @Res({ passthrough: true }) response: Response) {
        const result = await this.authService.register(
            createUserDto.email,
            createUserDto.password,
            createUserDto.firstName,
            createUserDto.lastName,
        );

        this.setAuthCookie(response, result.access_token);
        return result.user;
    }

    @HttpCode(200)
    @Post('login')
    async login(@Body() loginDto: LoginDto, @Res({ passthrough: true }) response: Response) {
        const result = await this.authService.login(loginDto.email, loginDto.password);

        this.setAuthCookie(response, result.access_token);
        return result.user;
    }

    @Post('logout')
    logout(@Res({ passthrough: true }) response: Response) {
        response.clearCookie('auth_token', this.cookieOptions);
        return { message: 'Logout successful' };
    }

    @UseGuards(AuthGuard)
    @Put('update')
    async updateSelf(
        @Body() updateUserDto: UpdateUserDto,
        @Req() request: Request,
        @Res({ passthrough: true }) response: Response,
    ) {
        const user = request['user'] as JwtPayload;
        const result = await this.authService.updateSelf(user.id, updateUserDto);

        this.setAuthCookie(response, result.access_token);
        return result.user;
    }

    @UseGuards(AuthGuard)
    @Get('check')
    checkAuth(@Req() request: Request) {
        const user = request['user'] as JwtPayload;
        return user;
    }

    private setAuthCookie(response: Response, token: string) {
        response.cookie('auth_token', token, {
            ...this.cookieOptions,
            maxAge: 604_800_000, // 7 days
        });
    }
}
