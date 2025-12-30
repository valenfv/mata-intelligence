import { Controller, Post, Body, Get } from '@nestjs/common';
import { ConversationService } from './conversation.service';
import { ChatRequestDto, ChatResponseDto } from './dto/chat.dto';

@Controller('conversation')
export class ConversationController {
  constructor(private readonly conversationService: ConversationService) {}

  @Post('chat')
  async chat(@Body() chatRequest: ChatRequestDto): Promise<ChatResponseDto> {
    console.log('[Controller] Received chat request');
    console.log('[Controller] Request body:', JSON.stringify(chatRequest, null, 2));
    return await this.conversationService.handleChat(chatRequest);
  }

  @Get('health')
  health() {
    return { status: 'ok', service: 'mata-intelligence' };
  }
}

