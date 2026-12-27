import { getServerUrl } from '../config';
import type { NetClient } from '../contracts';
import { GameClient } from './client';

export function createNetClient(): NetClient {
  return new GameClient(getServerUrl);
}
