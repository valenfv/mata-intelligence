import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { Telegraf, Context } from 'telegraf';
import { ConversationService } from '../conversation/conversation.service';

@Injectable()
export class TelegramService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelegramService.name);
  private bot: Telegraf | null = null;
  private userSessions: Map<number, Array<{ role: 'user' | 'assistant'; content: string }>> = new Map();

  constructor(private readonly conversationService: ConversationService) {}

  async onModuleInit() {
    const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
    
    if (!token) {
      this.logger.warn('TELEGRAM_BOT_TOKEN not found. Telegram bot will not be started.');
      return;
    }

    // Validate token format (should be like: 123456789:ABCdefGHIjklMNOpqrsTUVwxyz)
    if (!/^\d+:[A-Za-z0-9_-]+$/.test(token)) {
      this.logger.error('Invalid TELEGRAM_BOT_TOKEN format. Token should be in format: BOT_ID:TOKEN');
      return;
    }

    try {
      this.logger.log('Initializing Telegram bot...');
      this.bot = new Telegraf(token, {
        handlerTimeout: 30000, // 30 seconds timeout
      });
      this.setupHandlers();
      
      // Test connection first with retries
      this.logger.log('Testing Telegram bot connection...');
      let botInfo: any = null;
      const maxRetries = 3;
      
      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
          this.logger.log(`Connection attempt ${attempt}/${maxRetries}...`);
          botInfo = await Promise.race([
            this.bot.telegram.getMe(),
            new Promise((_, reject) => 
              setTimeout(() => reject(new Error('Connection timeout after 30 seconds')), 30000)
            ),
          ]) as any;
          
          this.logger.log(`Telegram bot connected: @${botInfo.username} (${botInfo.first_name})`);
          break;
        } catch (testError: any) {
          if (attempt === maxRetries) {
            this.logger.error(`Failed to connect to Telegram API after ${maxRetries} attempts: ${testError.message}`);
            if (testError.code === 'ETIMEDOUT' || testError.code === 'ENOTFOUND' || testError.code === 'ECONNREFUSED') {
              this.logger.error('Network error: Cannot reach Telegram servers.');
              this.logger.error('Possible causes:');
              this.logger.error('  - Check your internet connection');
              this.logger.error('  - Firewall/proxy blocking api.telegram.org');
              this.logger.error('  - VPN or network restrictions');
              this.logger.warn('Telegram bot will not be available, but the API will continue to work.');
            } else if (testError.response?.error_code === 401) {
              this.logger.error('Authentication failed: Invalid bot token. Please check TELEGRAM_BOT_TOKEN.');
            }
            // Don't throw - allow the server to continue without Telegram bot
            this.bot = null;
            return;
          }
          this.logger.warn(`Connection attempt ${attempt} failed, retrying in 2 seconds...`);
          await new Promise(resolve => setTimeout(resolve, 2000));
        }
      }
      
      if (!botInfo) {
        this.logger.warn('Could not connect to Telegram bot, but continuing without it.');
        this.bot = null;
        return;
      }
      
      // Check if we're in production (use webhooks) or development (use polling)
      const isProduction = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
      const webhookUrl = process.env.TELEGRAM_WEBHOOK_URL;
      
      if (isProduction && webhookUrl) {
        // Use webhooks in production
        this.logger.log('Production mode detected. Setting up webhook...');
        
        try {
          // Set webhook URL
          await this.bot.telegram.setWebhook(webhookUrl, {
            drop_pending_updates: true,
            allowed_updates: ['message', 'callback_query'],
          });
          
          const webhookInfo = await this.bot.telegram.getWebhookInfo();
          this.logger.log(`Webhook configured: ${webhookInfo.url}`);
          this.logger.log(`Webhook status: ${webhookInfo.pending_update_count} pending updates`);
          
          this.logger.log('Telegram bot webhook configured successfully');
        } catch (webhookError: any) {
          this.logger.error(`Failed to set webhook: ${webhookError.message}`);
          this.logger.warn('Falling back to polling mode...');
          // Fall back to polling if webhook setup fails
          await this.bot.launch({
            dropPendingUpdates: true,
            allowedUpdates: ['message', 'callback_query'],
          });
          this.logger.log('Telegram bot started with polling (webhook fallback)');
        }
      } else {
        // Use polling in development
        this.logger.log('Development mode detected. Starting Telegram bot polling...');
        await this.bot.launch({
          dropPendingUpdates: true, // Ignore updates sent while bot was offline
          allowedUpdates: ['message', 'callback_query'], // Only listen to messages and callbacks
        });
        
        this.logger.log('Telegram bot started successfully and is listening for messages (polling mode)');
      }
      
      // Enable graceful stop
      process.once('SIGINT', () => this.bot?.stop('SIGINT'));
      process.once('SIGTERM', () => this.bot?.stop('SIGTERM'));
    } catch (error: any) {
      this.logger.error(`Failed to start Telegram bot: ${error.message}`);
      if (error.stack) {
        this.logger.error(`Stack trace: ${error.stack}`);
      }
      if (error.response) {
        this.logger.error(`Telegram API response: ${JSON.stringify(error.response, null, 2)}`);
      }
      if (error.code) {
        this.logger.error(`Error code: ${error.code}`);
      }
      this.logger.warn('Telegram bot will not be available, but the API will continue to work.');
      this.bot = null;
    }
  }

  /**
   * Handle webhook updates from Telegram
   * This method is called by the TelegramController when a webhook update is received
   */
  async handleWebhookUpdate(update: any): Promise<void> {
    if (!this.bot) {
      this.logger.warn('Received webhook update but bot is not initialized');
      return;
    }

    try {
      // Use Telegraf's handleUpdate method to process the webhook update
      await this.bot.handleUpdate(update);
    } catch (error: any) {
      this.logger.error(`Error handling webhook update: ${error.message}`, error.stack);
    }
  }

  async onModuleDestroy() {
    if (this.bot) {
      this.bot.stop();
      this.logger.log('Telegram bot stopped');
    }
  }

  private setupHandlers() {
    if (!this.bot) return;

    // Start command
    this.bot.command('start', async (ctx: Context) => {
      const userId = ctx.from?.id;
      if (!userId) return;

      // Clear any existing session
      this.userSessions.delete(userId);

      await ctx.reply(
        '¡Hola! 👋 Soy Mata Intelligence, tu asistente para gestionar lotes.\n\n' +
        'Puedes preguntarme sobre lotes, agregar o modificar información, y mucho más.\n\n' +
        'Ejemplos:\n' +
        '• "Muéstrame todos los lotes"\n' +
        '• "Agrega lote A1 con área 100 m²"\n' +
        '• "Actualiza el precio del vendor ABC en lote 30"\n\n' +
        '¡Empieza a chatear cuando quieras! 💬'
      );
    });

    // Help command
    this.bot.command('help', async (ctx: Context) => {
      await ctx.reply(
        '📋 **Comandos disponibles:**\n\n' +
        '/start - Iniciar el bot\n' +
        '/help - Mostrar esta ayuda\n' +
        '/clear - Limpiar el historial de conversación\n\n' +
        '💡 **Puedes hacer:**\n' +
        '• Consultar información de lotes\n' +
        '• Agregar o modificar lotes\n' +
        '• Gestionar vendors\n' +
        '• Marcar lotes como disponibles/no disponibles\n\n' +
        'Solo escribe tu pregunta o comando en lenguaje natural. 🌟',
        { parse_mode: 'Markdown' }
      );
    });

    // Clear command
    this.bot.command('clear', async (ctx: Context) => {
      const userId = ctx.from?.id;
      if (userId) {
        this.userSessions.delete(userId);
      }
      await ctx.reply('✅ Historial de conversación limpiado. Puedes empezar una nueva conversación.');
    });

    // Handle all text messages (using message handler to avoid deprecation warning)
    this.bot.on('message', async (ctx: Context) => {
      // Skip if it's a command (already handled above)
      if ('text' in ctx.message && ctx.message.text?.startsWith('/')) {
        return;
      }

      const userId = ctx.from?.id;
      const message = 'text' in ctx.message ? ctx.message : null;
      const messageText = message?.text;

      if (!userId || !messageText) return;

      let typingInterval: NodeJS.Timeout | null = null;
      let isProcessing = true;

      try {
        // Show typing indicator immediately
        await this.sendChatActionSafely(ctx, 'typing');

        // Keep showing typing indicator every 5 seconds while processing
        typingInterval = setInterval(async () => {
          if (isProcessing) {
            await this.sendChatActionSafely(ctx, 'typing');
          }
        }, 5000);

        // Get or create session for this user
        let session = this.userSessions.get(userId) || [];

        // Add user message to session
        session.push({ role: 'user', content: messageText });

        // Call the conversation service with timeout
        const response = await Promise.race([
          this.conversationService.handleChat({
            messages: session,
          }),
          new Promise<{ response: string }>((_, reject) =>
            setTimeout(() => reject(new Error('OpenAI request timeout after 60 seconds')), 60000)
          ),
        ]);

        isProcessing = false;
        if (typingInterval) {
          clearInterval(typingInterval);
          typingInterval = null;
        }

        // Add assistant response to session
        session.push({ role: 'assistant', content: response.response });

        // Keep only last 10 messages to avoid context overflow
        if (session.length > 10) {
          session = session.slice(-10);
        }

        // Update session
        this.userSessions.set(userId, session);

        // Convert markdown to Telegram HTML format and send response
        const telegramFormatted = this.convertMarkdownToTelegram(response.response);
        this.logger.debug(`Original response: ${response.response.substring(0, 100)}...`);
        this.logger.debug(`Formatted response: ${telegramFormatted.substring(0, 100)}...`);
        await this.sendMessageSafely(ctx, telegramFormatted, 'HTML');
      } catch (error: any) {
        isProcessing = false;
        if (typingInterval) {
          clearInterval(typingInterval);
          typingInterval = null;
        }

        this.logger.error(`Error processing Telegram message: ${error.message}`, error.stack);
        
        let errorMessage = '❌ Lo siento, hubo un error al procesar tu mensaje.';
        if (error.message.includes('timeout')) {
          errorMessage = '⏱️ La solicitud está tomando más tiempo del esperado. Por favor intenta de nuevo.';
        } else if (error.code === 'ETIMEDOUT') {
          errorMessage = '🌐 Error de conexión con Telegram. Por favor intenta de nuevo en un momento.';
        }
        
        await this.sendMessageSafely(ctx, errorMessage);
      }
    });

    // Error handling
    this.bot.catch((err: any, ctx: Context) => {
      this.logger.error(`Telegram bot error: ${err.message}`, err.stack);
      ctx.reply('❌ Ocurrió un error. Por favor intenta de nuevo más tarde.');
    });
  }

  /**
   * Send chat action safely with error handling
   */
  private async sendChatActionSafely(ctx: Context, action: 'typing' | 'upload_photo' | 'record_video' | 'upload_video' | 'record_voice' | 'upload_voice' | 'upload_document' | 'find_location' | 'record_video_note' | 'upload_video_note'): Promise<void> {
    try {
      await ctx.sendChatAction(action);
    } catch (error: any) {
      // Silently fail - typing indicator is not critical
      this.logger.debug(`Failed to send chat action: ${error.message}`);
    }
  }

  /**
   * Send message safely with error handling and message splitting
   * Telegram has a 4096 character limit per message
   */
  private async sendMessageSafely(ctx: Context, text: string, parseMode: 'Markdown' | 'HTML' = 'HTML'): Promise<void> {
    const maxLength = 4096;
    
    if (text.length <= maxLength) {
      try {
        await ctx.reply(text, { parse_mode: parseMode });
      } catch (error: any) {
        if (error.code === 'ETIMEDOUT' || error.code === 'ECONNREFUSED') {
          this.logger.error(`Telegram send timeout/error: ${error.message}`);
          // Try once more without markdown if markdown parsing fails
          try {
            await ctx.reply(text.substring(0, maxLength), { parse_mode: undefined });
          } catch (retryError: any) {
            this.logger.error(`Failed to send message even without markdown: ${retryError.message}`);
            throw retryError;
          }
        } else {
          throw error;
        }
      }
    } else {
      // Split message into chunks
      const chunks = this.splitMessage(text, maxLength - 100); // Leave some margin
      for (let i = 0; i < chunks.length; i++) {
        try {
          await ctx.reply(chunks[i], { parse_mode: parseMode });
          // Small delay between messages to avoid rate limiting
          if (i < chunks.length - 1) {
            await new Promise(resolve => setTimeout(resolve, 300));
          }
        } catch (error: any) {
          if (error.code === 'ETIMEDOUT' || error.code === 'ECONNREFUSED') {
            this.logger.error(`Telegram send timeout for chunk ${i + 1}: ${error.message}`);
            // Try without markdown
            try {
              await ctx.reply(chunks[i].substring(0, maxLength), { parse_mode: undefined });
            } catch (retryError: any) {
              this.logger.error(`Failed to send chunk ${i + 1}: ${retryError.message}`);
            }
          } else {
            throw error;
          }
        }
      }
    }
  }

  /**
   * Split message into chunks, trying to break at newlines when possible
   */
  private splitMessage(text: string, maxLength: number): string[] {
    if (text.length <= maxLength) {
      return [text];
    }

    const chunks: string[] = [];
    let currentChunk = '';

    const lines = text.split('\n');
    
    for (const line of lines) {
      // If adding this line would exceed the limit
      if (currentChunk.length + line.length + 1 > maxLength) {
        if (currentChunk) {
          chunks.push(currentChunk);
          currentChunk = '';
        }
        
        // If a single line is too long, split it
        if (line.length > maxLength) {
          let remainingLine = line;
          while (remainingLine.length > maxLength) {
            chunks.push(remainingLine.substring(0, maxLength));
            remainingLine = remainingLine.substring(maxLength);
          }
          currentChunk = remainingLine;
        } else {
          currentChunk = line;
        }
      } else {
        currentChunk += (currentChunk ? '\n' : '') + line;
      }
    }

    if (currentChunk) {
      chunks.push(currentChunk);
    }

    return chunks;
  }

  /**
   * Convert Markdown to Telegram HTML format
   * Telegram HTML is more reliable than Markdown
   * Preserves existing HTML tags and converts Markdown to HTML
   */
  private convertMarkdownToTelegram(text: string): string {
    let result = text;

    // Step 1: Protect existing HTML tags using a more reliable method
    // Replace all valid HTML tags with placeholders before processing
    const htmlTagPlaceholder = '___HTMLTAG___';
    const htmlTags: string[] = [];
    let htmlTagIndex = 0;

    // Match and protect HTML tags like <b>content</b>, <i>content</i>, etc.
    // Use a simpler, more reliable regex that matches common patterns
    // This handles: <b>text</b>, <i>text</i>, <u>text</u>, etc.
    result = result.replace(/<(b|i|u|s|code|pre|a)(?:\s[^>]*)?>([^<]*)<\/(\1)>/g, (match, openTag, content, closeTag) => {
      if (openTag === closeTag) {
        const placeholder = `${htmlTagPlaceholder}${htmlTagIndex}${htmlTagPlaceholder}`;
        htmlTags[htmlTagIndex] = match;
        htmlTagIndex++;
        this.logger.debug(`Protected HTML tag: ${match} -> ${placeholder}`);
        return placeholder;
      }
      return match; // If tags don't match, return original
    });

    // Step 2: Convert markdown to HTML placeholders
    const boldPlaceholder = '___BOLD___';
    const boldContents: string[] = [];
    let boldIndex = 0;

    // Convert markdown headers to bold placeholders
    result = result.replace(/^##\s+(.+)$/gm, (match, content) => {
      const placeholder = `${boldPlaceholder}${boldIndex}${boldPlaceholder}`;
      boldContents[boldIndex] = content;
      boldIndex++;
      return placeholder;
    });

    result = result.replace(/^###\s+(.+)$/gm, (match, content) => {
      const placeholder = `${boldPlaceholder}${boldIndex}${boldPlaceholder}`;
      boldContents[boldIndex] = content;
      boldIndex++;
      return placeholder;
    });

    // Convert markdown bold (**text**) to bold placeholders
    result = result.replace(/\*\*(.+?)\*\*/g, (match, content) => {
      const placeholder = `${boldPlaceholder}${boldIndex}${boldPlaceholder}`;
      boldContents[boldIndex] = content;
      boldIndex++;
      return placeholder;
    });

    // Step 3: Escape HTML special characters (but not our placeholders)
    result = result
      .replace(/&(?!amp;|lt;|gt;|quot;|#\d+;)/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    // Step 4: Restore bold formatting as HTML
    boldContents.forEach((content, index) => {
      const placeholder = `${boldPlaceholder}${index}${boldPlaceholder}`;
      // Content is already escaped, so we can safely wrap it in HTML tags
      result = result.replace(placeholder, `<b>${content}</b>`);
    });

    // Step 5: Restore existing HTML tags (they're already valid HTML)
    htmlTags.forEach((tag, index) => {
      const placeholder = `${htmlTagPlaceholder}${index}${htmlTagPlaceholder}`;
      result = result.replace(placeholder, tag);
    });

    return result;
  }
}

