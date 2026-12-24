import { route, type Env } from './routes';

export { GameServer } from './game-server';

export default { fetch: route } satisfies ExportedHandler<Env>;
