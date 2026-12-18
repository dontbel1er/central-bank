/**
 * SOAP-клиент пользователя.
 *
 * Обращается к прокси-серверу (операции getValutes / getValute)
 * и возвращает разобранный JSON — массив объектов.
 *
 *   SOAP-клиент (Пользователь) <--> SOAP-сервер/Клиент (Прокси) <--> SOAP-сервер (ЦБ)
 */

import soap from 'soap';

import { PROXY } from '../config.js';

const DEFAULT_TIMEOUT_MS = 60_000;

export class CbrProxyClient {
  #client = null;
  #connecting = null;

  /**
   * @param {{wsdl?: string, endpoint?: string, timeout?: number}} [options]
   *   wsdl    — адрес WSDL прокси-сервиса
   *   endpoint — адрес SOAP-эндпоинта (WSDL строится как `${endpoint}?wsdl`)
   */
  constructor(options = {}) {
    const endpoint = options.endpoint || `http://${PROXY.host}:${PROXY.port}${PROXY.soapPath}`;
    this.wsdl = options.wsdl || `${endpoint}?wsdl`;
    this.timeout = options.timeout ?? DEFAULT_TIMEOUT_MS;
  }

  /** Ленивое подключение к прокси-сервису. */
  async connect() {
    if (this.#client) {
      return this.#client;
    }
    if (!this.#connecting) {
      this.#connecting = soap
        .createClientAsync(this.wsdl, {
          disableCache: true,
          wsdl_options: { timeout: this.timeout },
        })
        .then((client) => {
          this.#client = client;
          this.#connecting = null;
          return client;
        })
        .catch((error) => {
          this.#connecting = null;
          throw new Error(`Не удалось загрузить WSDL прокси-сервиса (${this.wsdl}): ${error.message}`, { cause: error });
        });
    }
    return this.#connecting;
  }

  /**
   * Курсы всех валют на текущую дату.
   *
   * @returns {Promise<Array<{code: string, name: string, value: number}>>}
   */
  async getValutes() {
    const client = await this.connect();
    const response = await client.getValutesAsync({});
    return parseJsonResult(response, 'getValutesResult');
  }

  /**
   * Динамика курса валюты за период.
   *
   * @param {string} code код валюты: R01820 (код ЦБ) или JPY (буквенный)
   * @param {string|Date} fromDate начало периода (формат произвольный)
   * @param {string|Date} toDate конец периода (формат произвольный)
   * @returns {Promise<Array<{date: string, value: number}>>}
   */
  async getValute(code, fromDate, toDate) {
    const client = await this.connect();
    const response = await client.getValuteAsync({
      code: String(code ?? ''),
      fromDate: formatInputDate(fromDate),
      toDate: formatInputDate(toDate),
    });
    return parseJsonResult(response, 'getValuteResult');
  }
}

/**
 * @param {string|Date} value
 * @returns {string}
 */
function formatInputDate(value) {
  if (value instanceof Date) {
    return value.toISOString();
  }
  return String(value ?? '');
}

/**
 * Достаёт JSON-строку из SOAP-ответа и разбирает её.
 * @param {unknown} response
 * @param {string} resultKey имя элемента с результатом
 * @returns {Promise<Array<object>>}
 */
function parseJsonResult(response, resultKey) {
  const payload = Array.isArray(response) ? response[0] : response;
  const raw = payload?.[resultKey];

  if (raw === undefined || raw === null || raw === '') {
    const fault = payload?.Fault ?? response?.Fault;
    throw new Error(fault ? `SOAP Fault: ${describeFault(fault)}` : `Пустой ответ прокси-сервиса`);
  }

  const json = typeof raw === 'string' ? raw : JSON.stringify(raw);
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch (error) {
    throw new Error(`Не удалось разобрать JSON из ответа прокси-сервиса: ${error.message}`, { cause: error });
  }
}

/**
 * @param {unknown} fault
 * @returns {string}
 */
function describeFault(fault) {
  if (typeof fault === 'string') {
    return fault;
  }
  const reason = fault?.Reason?.Text ?? fault?.faultstring ?? fault?.faultcode;
  return reason ? String(reason) : JSON.stringify(fault);
}
