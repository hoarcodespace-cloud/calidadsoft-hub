module.exports = {
  apps: [
    {
      name: 'calidad-web',
      cwd: '/opt/calidad/apps/web',
      script: 'node_modules/next/dist/bin/next',
      args: 'start -H 127.0.0.1 -p 3000',
      env: {
        NODE_ENV: 'production',
      },
      max_restarts: 10,
      restart_delay: 2000,
    },
    {
      name: 'calidad-collab',
      cwd: '/opt/calidad/apps/collaboration-server',
      script: 'node_modules/tsx/dist/cli.mjs',
      args: 'src/server.ts',
      env: {
        NODE_ENV: 'production',
      },
      max_restarts: 10,
      restart_delay: 2000,
    },
  ],
}
