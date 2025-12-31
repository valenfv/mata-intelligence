# Mata Intelligence API

A NestJS API that integrates with OpenAI to manage lot data through natural language conversations. The API uses OpenAI's function calling feature to perform CRUD operations on Supabase.

## Features

- **Conversation Endpoint**: Chat with the AI to manage lot data
- **Add/Modify Lot Data**: Create new lots or update existing ones
- **Delete Lot**: Completely delete a lot and all its data (vendors, unavailable status)
- **Vendor Management**: 
  - Add vendors to lots (creates lot if it doesn't exist)
  - Update vendor information (price, comments)
  - Delete vendors from lots
- **Mark Unavailable Lots**: Mark one or more lots as unavailable
- **Mark Available Lots**: Mark one or more lots as available (remove from unavailable list)
- **Query Lots**: Answer questions about lots with Markdown-formatted responses
  - Get detailed information about a specific lot
  - List all lots
  - Get unavailable lots
  - Search lots by ID pattern

## Setup

1. Install dependencies:
```bash
npm install
```

2. Create a `.env` file with the following variables:
```
SUPABASE_URL=your_supabase_url
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key  # Recommended for server-side (bypasses RLS)
# OR use anon key (subject to RLS policies):
# SUPABASE_ANON_KEY=your_supabase_anon_key
OPENAI_API_KEY=your_openai_api_key
TELEGRAM_BOT_TOKEN=your_telegram_bot_token
PORT=3000

# Telegram Webhook (for production)
# Set this to your production URL + /telegram/webhook
# Example: https://your-app.vercel.app/telegram/webhook
TELEGRAM_WEBHOOK_URL=https://your-production-url.com/telegram/webhook
```

**Important:** For server-side operations, use `SUPABASE_SERVICE_ROLE_KEY` instead of `SUPABASE_ANON_KEY`. The service role key bypasses Row Level Security (RLS) policies, which is necessary for server-side operations. You can find your service role key in your Supabase dashboard under Settings → API → service_role key (keep this secret!).

3. Build the project:
```bash
npm run build
```

4. Start the server:
```bash
npm run start:dev
```

## API Endpoints

### POST `/conversation/chat`

Send a chat message to the AI assistant.

**Request Body:**
```json
{
  "message": "add vendor ABC to lot A1 with price 50000"
}
```

Or with conversation history:
```json
{
  "messages": [
    {
      "role": "user",
      "content": "add vendor ABC to lot A1 with price 50000"
    }
  ]
}
```

**Response:**
```json
{
  "response": "Successfully added vendor \"ABC\" to lot A1 with price $50000"
}
```

### GET `/conversation/health`

Health check endpoint.

## Example Conversations

**Modifying Data:**
- "Add lot A1 with area 100 m²"
- "Update lot A1 with area 150 m² and comments 'Great location'"
- "Add vendor XYZ to lot B5 with price 75000"
- "Update vendor XYZ price to 80000 for lot B5"
- "Update vendor ABC comments to 'Preferred vendor' for lot A1"
- "Delete vendor XYZ from lot B5"
- "Delete lot 100 completely"
- "Remove all data from lot A1"
- "Mark lots A1, A2, and A3 as unavailable"
- "Mark lot 100 as available"
- "Make lots A1 and A2 available again"

**Querying Data:**
- "What information do you have about lot A1?"
- "Show me all lots"
- "Which lots are unavailable?"
- "List all available lots"
- "Search for lots starting with 'A'"
- "Tell me about lot 100"

## Database Schema

The API expects the following Supabase tables:

- **lots**: `id` (string), `area_m2` (number), `comments` (string | null)
- **lot_vendors**: `id` (string), `lot_id` (string), `name` (string), `price_usd` (number), `comments` (string | null)
- **unavailable_lots**: `lot_id` (string)

## Deployment to Vercel

The project is configured for Vercel deployment. Make sure to:

1. Set environment variables in Vercel dashboard
2. Build command: `npm run build`
3. Output directory: `dist`

The `vercel.json` file is already configured for NestJS.

## Telegram Bot

The API can be integrated with a Telegram bot for easy access via chat.

**Bot Username:** [@mata_intelligence_bot](https://t.me/mata_intelligence_bot)

**Bot Token:** Store the Telegram bot token in the `TELEGRAM_BOT_TOKEN` environment variable.

⚠️ **Security Note:** Keep your bot token secure and store it safely. The token can be used by anyone to control your bot. Never commit it to version control.

To set up the Telegram bot:
1. Get your bot token from [@BotFather](https://t.me/botfather) on Telegram
2. Add it to your `.env` file as `TELEGRAM_BOT_TOKEN`
3. Start the server - the bot will automatically connect when the server starts
4. The bot will use the same conversation endpoint to process messages

**Webhook vs Polling:**
- **Development**: Uses polling (automatically detects `NODE_ENV !== 'production'`)
- **Production**: Uses webhooks (requires `TELEGRAM_WEBHOOK_URL` environment variable)
  - Set `TELEGRAM_WEBHOOK_URL` to your production URL + `/telegram/webhook`
  - Example: `https://your-app.vercel.app/telegram/webhook`
  - The bot will automatically configure the webhook on startup
  - If webhook setup fails, it falls back to polling mode

**Bot Commands:**
- `/start` - Start the bot and see welcome message
- `/help` - Show help and available commands
- `/clear` - Clear conversation history

The bot maintains conversation context per user, so you can have natural conversations about lots. All responses are formatted in Markdown for better readability.

