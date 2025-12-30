export class ChatRequestDto {
  message?: string;
  messages?: Array<{
    role: 'user' | 'assistant' | 'system';
    content: string;
  }>;
}

export class ChatResponseDto {
  response: string;
}

