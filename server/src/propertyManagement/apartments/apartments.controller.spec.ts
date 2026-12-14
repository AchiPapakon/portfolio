import { BadRequestException, ForbiddenException, ValidationPipe } from '@nestjs/common';
import { Request } from 'express';
import { ApartmentsController } from './apartments.controller';
import { ApartmentService } from './apartments.service';
import { CreateApartmentSelfDto } from './dto/create-apartment.dto';

const request = { user: { id: 7, role: 'user' } } as unknown as Request;
const body = { city: 'Test', street: 'Main' };

it('accepts apartment details and derives ownership from the signed-in user', async () => {
    const [metatype] = Reflect.getMetadata('design:paramtypes', ApartmentsController.prototype, 'create') as [
        typeof CreateApartmentSelfDto,
    ];
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
    const create = jest.fn();
    const controller = new ApartmentsController({ create } as unknown as ApartmentService);
    const details = (await pipe.transform(body, { type: 'body', metatype })) as CreateApartmentSelfDto;
    await controller.create(details, request);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ ...body, userId: 7 }));
    for (const extra of [{ userId: 8 }, { id: 1 }, { user: { id: 8 } }]) {
        await expect(pipe.transform({ ...body, ...extra }, { type: 'body', metatype })).rejects.toThrow(
            BadRequestException,
        );
    }
});

it('refuses updates and deletes for another user’s apartment', async () => {
    const service = { findOne: () => ({ id: 1, userId: 8 }) } as unknown as ApartmentService;
    const controller = new ApartmentsController(service);
    await expect(controller.update('1', body, request)).rejects.toThrow(ForbiddenException);
    await expect(controller.remove('1', request)).rejects.toThrow(ForbiddenException);
});
