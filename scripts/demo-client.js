#!/usr/bin/env node
/**
 * Демонстрация SOAP-клиента пользователя.
 *
 *   node scripts/demo-client.js
 *   node scripts/demo-client.js R01820 01.03.2023 15.03.2023
 *   node scripts/demo-client.js --endpoint http://127.0.0.1:8080/soap
 */

import { CbrProxyClient } from '../src/client/user-client.js';

const argv = process.argv.slice(2);

function readArg(name, fallback) {
  const index = argv.indexOf(name);
  return index !== -1 && argv[index + 1] ? argv[index + 1] : fallback;
}

const endpoint = readArg('--endpoint', undefined);
/** Позиционные аргументы (код валюты, даты), без значения --endpoint. */
const positional = argv.filter((arg, index) => {
  if (arg.startsWith('--')) return false;
  if (index > 0 && argv[index - 1] === '--endpoint') return false;
  return true;
});

const code = positional[0] ?? 'R01820';
const fromDate = positional[1] ?? '01.03.2023';
const toDate = positional[2] ?? '15.03.2023';

const client = new CbrProxyClient(endpoint ? { endpoint } : {});

console.log(`[client] WSDL прокси: ${client.wsdl}\n`);

console.log('[client] вызов getValutes() ...');
const valutes = await client.getValutes();
console.log(`[client] получено валют: ${valutes.length}`);
console.log(JSON.stringify(valutes.slice(0, 5), null, 2));
console.log('...');

console.log(`\n[client] вызов getValute(${code}, ${fromDate}, ${toDate}) ...`);
const history = await client.getValute(code, fromDate, toDate);
console.log(JSON.stringify(history, null, 2));

process.exit(0);
