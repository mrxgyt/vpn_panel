import { Global, Module } from '@nestjs/common';

import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { CryptoBotPaymentProvider } from './providers/cryptobot.provider';
import { ManualPaymentProvider } from './providers/manual.provider';
import { YooKassaPaymentProvider } from './providers/yookassa.provider';

@Global()
@Module({
    controllers: [PaymentsController],
    providers: [ManualPaymentProvider, YooKassaPaymentProvider, CryptoBotPaymentProvider, PaymentsService],
    exports: [PaymentsService],
})
export class PaymentsModule {}
