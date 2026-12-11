import { config } from './config';
import { createBotHttpServer, startHttpServer } from './server/http';
import { redactSensitiveText } from './server/security';
import { handleBotMessage } from './wa/bot-handler';
import { SessionManager } from './wa/session-manager';

async function main(): Promise<void> {
  const manager = new SessionManager(config);
  manager.onIncomingMessage(handleBotMessage);

  await manager.init();
  const server = await startHttpServer(manager);
  console.log(`[${config.botName}] Dashboard & API aktif di http://localhost:${config.port}`);

  let stopping = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (stopping) return;
    stopping = true;
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    await manager.shutdown();
    if (signal) {
      process.exit(0);
    }
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

void main().catch((err) => {
  const safeMsg = redactSensitiveText(err instanceof Error ? err.message : String(err));
  console.error('[PRG BOT] Fatal error:', safeMsg);
  process.exit(1);
});

export { createBotHttpServer };
