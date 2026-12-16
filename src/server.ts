import app from './app.js';
import { connectToDatabase } from './config/db.js';
import { env } from './config/env.js';

async function bootstrap() {
  try {
    await connectToDatabase();
    console.log(`Connected to MongoDB database: ${env.mongodbDbName}`);
  } catch (error) {
    console.warn(
      '[Startup Warning] Could not connect to MongoDB immediately. Check MONGODB_URI in .env:',
      (error as Error).message,
    );
  }

  app.listen(env.port, () => {
    console.log(`Bechedaw.com server listening on http://localhost:${env.port} (${env.nodeEnv})`);
  });
}

bootstrap();
