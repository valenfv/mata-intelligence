import { Injectable } from '@nestjs/common';
import { OpenAIService, ChatMessage } from '../openai/openai.service';
import { ChatRequestDto, ChatResponseDto } from './dto/chat.dto';

@Injectable()
export class ConversationService {
  constructor(private readonly openAIService: OpenAIService) {}

  async handleChat(chatRequest: ChatRequestDto): Promise<ChatResponseDto> {
    console.log('[ConversationService] Handling chat request');
    const messages: ChatMessage[] = chatRequest.messages || [
      {
        role: 'user',
        content: chatRequest.message,
      },
    ];

    console.log('[ConversationService] Processing', messages.length, 'message(s)');
    const response = await this.openAIService.processConversation(messages);
    console.log('[ConversationService] Response generated:', response.substring(0, 100) + '...');

    return {
      response,
    };
  }
}

