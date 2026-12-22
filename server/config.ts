import path from 'node:path';

const here = import.meta.dirname;

export const config = {
  port: Number(process.env.PORT || 7630),
  // Docker sets 0.0.0.0, because a container's loopback is not the host's. The
  // compose file then publishes the port on the host's loopback only.
  host: process.env.HOST || '127.0.0.1',
  dataDir: path.resolve(process.env.DATA_DIR || path.join(here, '..', 'data')),
  clientDir: path.join(here, '..', 'client', 'dist'),
};
