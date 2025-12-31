import { Controller, Post, Body, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { TelegramService } from './telegram.service';

@Controller('telegram')
export class TelegramController {
  constructor(private readonly telegramService: TelegramService) {}

  @Post('webhook')
  async webhook(@Req() req: Request, @Res() res: Response) {
    // TelegramService will handle the webhook update
    await this.telegramService.handleWebhookUpdate(req.body);
    res.status(200).send('OK');
  }
}

