import { createApp } from './app';
import { env } from './config/env';

const app = createApp();

app.listen(env.port, () => {
  console.log(`Backend Monitoreo del Aire escuchando en http://localhost:${env.port}`);
  console.log(`Swagger Docs disponible en http://localhost:${env.port}/api/docs`);
});
