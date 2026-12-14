import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from './user.entity';
import { CreateUserDto } from './dto/CreateUserDto';
import { UpdateUserDto } from './dto/UpdateUserDto';
import getHashedPassword from '../../auth/helpers/getHashedPassword';

@Injectable()
export class UsersService {
    constructor(
        @InjectRepository(User)
        private usersRepository: Repository<User>,
    ) {}

    findAll(): Promise<User[]> {
        return this.usersRepository.find();
    }

    findOne(id: number): Promise<User | null> {
        if (Number.isNaN(id)) {
            throw new BadRequestException('Invalid user ID');
        }
        return this.usersRepository.findOneBy({ id });
    }

    findByEmail(email: string): Promise<User | null> {
        return this.usersRepository.findOneBy({ email });
    }

    async create({ email, firstName, lastName, password }: CreateUserDto): Promise<Omit<User, 'password'>> {
        const { id } = await this.usersRepository.save({
            email,
            firstName,
            lastName,
            password: await getHashedPassword(password),
        });
        return { id, email, firstName, lastName };
    }

    async update(id: number, { password, ...details }: UpdateUserDto): Promise<User | null> {
        await this.usersRepository.update(id, {
            ...details,
            ...(password && { password: await getHashedPassword(password) }),
        });
        return this.findOne(id);
    }

    async remove(id: number): Promise<void> {
        await this.usersRepository.delete(id);
    }
}
