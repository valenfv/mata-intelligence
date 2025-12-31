import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import express from 'express';
import { join } from 'path';

let cachedApp: express.Express;

async function createApp(): Promise<express.Express> {
  if (cachedApp) {
    return cachedApp;
  }

  const expressApp = express();
  const app = await NestFactory.create(AppModule, new ExpressAdapter(expressApp));
  
  // Enable CORS
  app.enableCors();
  
  // Parse JSON bodies (needed for Telegram webhooks)
  expressApp.use(express.json());
  
  // Serve static files from public directory
  // In development: from project root, in production: from dist folder
  const publicPath = process.env.NODE_ENV === 'production' 
    ? join(__dirname, '..', 'public')
    : join(process.cwd(), 'public');
  expressApp.use(express.static(publicPath));
  
  await app.init();
  cachedApp = expressApp;
  return expressApp;
}

// For Vercel serverless
export default async function handler(req: express.Request, res: express.Response) {
  const app = await createApp();
  return app(req, res);
}

// For local development
if (require.main === module) {
  (async () => {
    const app = await createApp();
    const port = process.env.PORT || 3000;
    app.listen(port, () => {
      console.log(`Application is running on: http://localhost:${port}`);
    });
  })();
}

