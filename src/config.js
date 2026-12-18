/**
 * Единая конфигурация проекта.
 *
 * Переопределяется переменными окружения:
 *   PROXY_HOST, PROXY_PORT, CBR_WSDL
 */

export const CBR = {
  /** Точка входа веб-службы ЦБ РФ */
  endpoint: 'https://www.cbr.ru/DailyInfoWebServ/DailyInfo.asmx',
  /** WSDL веб-службы ЦБ РФ */
  wsdl: process.env.CBR_WSDL || 'https://www.cbr.ru/DailyInfoWebServ/DailyInfo.asmx?WSDL',
  /** Target namespace веб-службы ЦБ РФ */
  namespace: 'http://web.cbr.ru/',
};

export const PROXY = {
  /** Target namespace нашего прокси-сервиса */
  namespace: 'http://cbr-proxy.local/',
  /** Имя сервиса в WSDL */
  serviceName: 'CbrProxyService',
  /** Имя порта в WSDL */
  portName: 'CbrProxyPort',
  /** Путь, на котором слушает SOAP-сервер */
  soapPath: '/soap',
  host: process.env.PROXY_HOST || '127.0.0.1',
  port: Number(process.env.PROXY_PORT || 8080),
};

/** Часовой пояс, в котором ЦБ РФ публикует курсы */
export const TIMEZONE = 'Europe/Moscow';
