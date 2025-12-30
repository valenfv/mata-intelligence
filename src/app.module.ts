import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ConversationController } from './conversation/conversation.controller';
import { ConversationService } from './conversation/conversation.service';
import { SupabaseService } from './supabase/supabase.service';
import { OpenAIService } from './openai/openai.service';
import { LotToolsService } from './tools/lot-tools.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
  ],
  controllers: [ConversationController],
  providers: [ConversationService, SupabaseService, OpenAIService, LotToolsService],
})
export class AppModule {}

