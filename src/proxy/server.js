/**
 * SOAP-сервер (он же SOAP-клиент-прокси) к веб-службе ЦБ РФ.
 *
 *   SOAP-клиент (Пользователь) <--> SOAP-сервер/Клиент (Прокси) <--> SOAP-сервер (ЦБ)
 *
 * Сервер принимает операции getValutes и getValute, сам обращается к ЦБ РФ
 * и возвращает клиенту JSON-массив объектов.
 */

import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import soap from 'soap';

import { PROXY } from '../config.js';
import { CbrClient } from '../cbr/cbr-client.js';
import { buildWsdl } from './wsdl.js';

/** Каталог со статическим фронтендом (docs/ в корне проекта). */
const DOCS_DIR = fileURLToPath(new URL('../../docs/', import.meta.url));

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
};

/** Отдаёт JSON с CORS-заголовками (страницу можно открыть и с GitHub Pages). */
function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

/**
 * Создаёт SOAP-сервер прокси.
 *
 * @param {{cbrClient?: CbrClient, host?: string, port?: number, logger?: Console}} [options]
 *   port=0 — выбрать свободный порт автоматически.
 * @returns {{httpServer: import('node:http').Server, start: () => Promise<object>, close: () => Promise<void>}}
 */
export function createProxyServer(options = {}) {
  const host = options.host ?? PROXY.host;
  const requestedPort = options.port ?? PROXY.port;
  const logger = options.logger ?? console;
  const cbrClient = options.cbrClient ?? new CbrClient();

  const soapPath = PROXY.soapPath;

  const httpServer = http.createServer(async (req, res) => {
    // На SOAP-пути работает обработчик soap.listen, сюда попадает всё остальное.
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const pathname = decodeURIComponent(url.pathname);

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '86400',
      });
      res.end();
      return;
    }

    if (req.method === 'GET' && (pathname === '/health' || pathname === '/api/health')) {
      sendJson(res, 200, { status: 'ok' });
      return;
    }

    // REST-обёртка над SOAP-прокси: тот же контракт, что у публичного API
    // (GET /api/valutes, GET /api/valute?code&from&to) — для фронтенда в docs/.
    if (req.method === 'GET' && pathname === '/api/valutes') {
      try {
        const data = await cbrClient.getValutes();
        sendJson(res, 200, data);
      } catch (error) {
        logger.error('[proxy] /api/valutes:', error.message);
        sendJson(res, 502, { error: error.message });
      }
      return;
    }

    if (req.method === 'GET' && pathname === '/api/valute') {
      const code = url.searchParams.get('code');
      const from = url.searchParams.get('from');
      const to = url.searchParams.get('to');

      if (!code || !from || !to) {
        sendJson(res, 400, { error: 'Нужны параметры code, from, to' });
        return;
      }

      try {
        const data = await cbrClient.getValute(code, from, to);
        sendJson(res, 200, data);
      } catch (error) {
        logger.error('[proxy] /api/valute:', error.message);
        sendJson(res, 502, { error: error.message });
      }
      return;
    }

    if (pathname.startsWith('/api/')) {
      sendJson(res, 404, { error: 'Неизвестный метод API' });
      return;
    }

    // Статический фронтенд из docs/ (index.html, ассеты)
    if (req.method === 'GET' || req.method === 'HEAD') {
      const served = await serveStatic(pathname, res, req.method === 'HEAD');
      if (served) return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404: Not Found');
  });

  const start = async () => {
    const port = requestedPort === 0 ? await findFreePort(host) : requestedPort;
    const url = `http://${host}:${port}${soapPath}`;
    const wsdl = buildWsdl({ location: url });

    const services = {
      [PROXY.serviceName]: {
        [PROXY.portName]: {
          /** Курсы всех валют на текущую дату. */
          async getValutes() {
            logger.log('[proxy] getValutes -> GetCursOnDateXML + EnumValutesXML');
            const data = await cbrClient.getValutes();
            return { getValutesResult: JSON.stringify(data) };
          },

          /** Динамика курса валюты за период. */
          async getValute(args) {
            const { code, fromDate, toDate } = args ?? {};
            logger.log(`[proxy] getValute ${code} ${fromDate}..${toDate} -> GetCursDynamicXML`);
            const data = await cbrClient.getValute(code, fromDate, toDate);
            return { getValuteResult: JSON.stringify(data) };
          },
        },
      },
    };

    await new Promise((resolve, reject) => {
      soap.listen(httpServer, soapPath, services, wsdl, (err) => {
        if (err) {
          reject(err);
          return;
        }
        httpServer.listen(port, host, resolve);
      });
    });

    logger.log(`[proxy] SOAP-сервер слушает ${url}`);
    logger.log(`[proxy] WSDL: ${url}?wsdl`);

    return { url, wsdlUrl: `${url}?wsdl`, wsdl, port, host, close };
  };

  const close = () =>
    new Promise((resolve) => {
      if (!httpServer.listening) {
        resolve();
        return;
      }
      httpServer.close(() => resolve());
    });

  return { httpServer, start, close };
}

/**
 * Запускает прокси-сервер (используется CLI и тестами).
 *
 * @param {{host?: string, port?: number, logger?: Console, cbrClient?: CbrClient}} [options]
 * @returns {Promise<{url: string, wsdlUrl: string, wsdl: string, port: number, host: string, close: () => Promise<void>}>}
 */
export async function startProxyServer(options = {}) {
  const proxy = createProxyServer(options);
  const info = await proxy.start();
  return { ...info, httpServer: proxy.httpServer };
}

/**
 * Отдаёт файл из docs/. Возвращает false, если файла нет — тогда выше отдаётся 404.
 *
 * @param {string} pathname
 * @param {import('node:http').ServerResponse} res
 * @param {boolean} [headOnly]
 * @returns {Promise<boolean>}
 */
async function serveStatic(pathname, res, headOnly = false) {
  const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const filePath = path.resolve(DOCS_DIR, relative);

  // Защита от выхода за пределы docs/ (../..)
  if (!filePath.startsWith(DOCS_DIR)) return false;

  let info;
  try {
    info = await stat(filePath);
  } catch {
    return false;
  }
  if (!info.isFile()) return false;

  const type = MIME_TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': info.size,
    'Cache-Control': 'no-cache',
    // Маркер для страницы: по нему она понимает, что отдаёт её наш прокси,
    // и берёт API с собственного origin, а не публичный.
    'X-Cbr-Proxy': '1',
  });

  if (headOnly) {
    res.end();
    return true;
  }

  createReadStream(filePath).pipe(res);
  return true;
}

/**
 * Находит свободный TCP-порт на указанном хосте.
 * @param {string} host
 * @returns {Promise<number>}
 */
function findFreePort(host) {
  return new Promise((resolve, reject) => {
    const probe = http.createServer();
    probe.once('error', reject);
    probe.listen(0, host, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}
