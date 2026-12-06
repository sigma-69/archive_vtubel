import { createApp } from "./app.js";
import { loadConfig, loadEnvFileIfPresent } from "./config.js";

loadEnvFileIfPresent();
const config = loadConfig();
const { app, db, storage, mailer, close } = await createApp(config);

const server = app.listen(config.port, config.host, () => {
  console.log(
    `[seal-artbook-api] http://${config.host}:${config.port} (${config.isProd ? "production" : "development"}, db=${db.kind}, storage=${storage.artworkProvider}/${storage.communityProvider}, mail=${mailer.driver})`
  );
});
// Slowloris-style connection hoarding defence.
server.headersTimeout = 30_000;
server.requestTimeout = 120_000;

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () =>
    server.close(() => {
      close();
      process.exit(0);
    })
  );
}
