#!/usr/bin/env node
/**
 * Запуск SOAP-сервера (прокси) к веб-службе ЦБ РФ.
 *
 *   node scripts/start-proxy.js
 *   PROXY_PORT=9000 node scripts/start-proxy.js
 */

import { PROXY } from '../src/config.js';
import { startProxyServer } from '../src/proxy/server.js';

const proxy = await startProxyServer();

console.log('');
console.log('  SOAP-прокси к ЦБ РФ запущен');
console.log(`  SOAP-эндпоинт : ${proxy.url}`);
console.log(`  WSDL          : ${proxy.wsdlUrl}`);
console.log(`  health-check  : ${proxy.url.replace(/\/soap$/, '')}/health`);
console.log(`  фронтенд      : http://${PROXY.host}:${proxy.port}/`);
console.log(`  REST для UI   : http://${PROXY.host}:${proxy.port}/api/valutes`);
console.log('');
console.log('  Операции: getValutes(), getValute(code, fromDate, toDate)');
console.log('');

const shutdown = async (signal) => {
  console.log(`\n[proxy] получен ${signal}, останавливаюсь...`);
  await proxy.close();
  process.exit(0);
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

export { proxy, PROXY };
