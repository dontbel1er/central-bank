/**
 * WSDL прокси-сервиса.
 *
 * Обе операции возвращают JSON в виде строки (xsd:string):
 * полезная нагрузка — это JSON-массив объектов, как и требуется в задании.
 */

import { PROXY } from '../config.js';

/**
 * @param {{location?: string}} [options] адрес SOAP-эндпоинта
 * @returns {string} содержимое WSDL
 */
export function buildWsdl(options = {}) {
  const location = options.location || `http://${PROXY.host}:${PROXY.port}${PROXY.soapPath}`;
  const ns = PROXY.namespace;

  return `<?xml version="1.0" encoding="UTF-8"?>
<wsdl:definitions name="CbrProxy"
    targetNamespace="${ns}"
    xmlns:tns="${ns}"
    xmlns:xsd="http://www.w3.org/2001/XMLSchema"
    xmlns:soap="http://schemas.xmlsoap.org/wsdl/soap/"
    xmlns:wsdl="http://schemas.xmlsoap.org/wsdl/">

  <wsdl:types>
    <xsd:schema targetNamespace="${ns}" elementFormDefault="qualified">
      <!-- getValutes: без входных параметров -->
      <xsd:element name="getValutes">
        <xsd:complexType>
          <xsd:sequence/>
        </xsd:complexType>
      </xsd:element>
      <xsd:element name="getValutesResponse">
        <xsd:complexType>
          <xsd:sequence>
            <xsd:element name="getValutesResult" type="xsd:string"/>
          </xsd:sequence>
        </xsd:complexType>
      </xsd:element>

      <!-- getValute: код валюты и границы периода -->
      <xsd:element name="getValute">
        <xsd:complexType>
          <xsd:sequence>
            <xsd:element name="code" type="xsd:string"/>
            <xsd:element name="fromDate" type="xsd:string"/>
            <xsd:element name="toDate" type="xsd:string"/>
          </xsd:sequence>
        </xsd:complexType>
      </xsd:element>
      <xsd:element name="getValuteResponse">
        <xsd:complexType>
          <xsd:sequence>
            <xsd:element name="getValuteResult" type="xsd:string"/>
          </xsd:sequence>
        </xsd:complexType>
      </xsd:element>
    </xsd:schema>
  </wsdl:types>

  <wsdl:message name="getValutesRequest">
    <wsdl:part name="parameters" element="tns:getValutes"/>
  </wsdl:message>
  <wsdl:message name="getValutesResponse">
    <wsdl:part name="parameters" element="tns:getValutesResponse"/>
  </wsdl:message>

  <wsdl:message name="getValuteRequest">
    <wsdl:part name="parameters" element="tns:getValute"/>
  </wsdl:message>
  <wsdl:message name="getValuteResponse">
    <wsdl:part name="parameters" element="tns:getValuteResponse"/>
  </wsdl:message>

  <wsdl:portType name="CbrProxyPortType">
    <wsdl:operation name="getValutes">
      <wsdl:input message="tns:getValutesRequest"/>
      <wsdl:output message="tns:getValutesResponse"/>
    </wsdl:operation>
    <wsdl:operation name="getValute">
      <wsdl:input message="tns:getValuteRequest"/>
      <wsdl:output message="tns:getValuteResponse"/>
    </wsdl:operation>
  </wsdl:portType>

  <wsdl:binding name="CbrProxyBinding" type="tns:CbrProxyPortType">
    <soap:binding style="document" transport="http://schemas.xmlsoap.org/soap/http"/>
    <wsdl:operation name="getValutes">
      <soap:operation soapAction="${ns}getValutes" style="document"/>
      <wsdl:input><soap:body use="literal"/></wsdl:input>
      <wsdl:output><soap:body use="literal"/></wsdl:output>
    </wsdl:operation>
    <wsdl:operation name="getValute">
      <soap:operation soapAction="${ns}getValute" style="document"/>
      <wsdl:input><soap:body use="literal"/></wsdl:input>
      <wsdl:output><soap:body use="literal"/></wsdl:output>
    </wsdl:operation>
  </wsdl:binding>

  <wsdl:service name="${PROXY.serviceName}">
    <wsdl:port name="${PROXY.portName}" binding="tns:CbrProxyBinding">
      <soap:address location="${location}"/>
    </wsdl:port>
  </wsdl:service>
</wsdl:definitions>
`;
}
