import { Module } from '@nestjs/common';
import { Gateway } from './gateway';
import { TransitService } from '../transit/transit.service';

@Module({
    providers: [Gateway, TransitService],
})
export class GatewayModule {}
