// SOAP client of the institution's complaint service (K3-08).
// Contract: contracts/wsdl/complaint.wsdl (SOAP 1.1, document/literal wrapped);
// the client is generated from that file by the soap package and talks real
// HTTP to COMPLAINT_SOAP_URL + /complaint. There is no fake path.
//
//   createComplaint(data, { requestId })        -> { complaintNo, status, receivedAt, rawSoapEnvelope }
//   getComplaintStatus(complaintNo, { requestId }) -> { status, updatedAt, rawSoapEnvelope }
//
// rawSoapEnvelope is { request, response }: the XML of this very call, also on
// the errors below (response is null when no answer came). The complaints
// module stores it and GET /complaints/:id returns it.
//
// Errors (all extend ComplaintSoapError and carry rawSoapEnvelope):
//   ComplaintFaultError               the service answered a ComplaintFault;
//                                     faultCode INVALID_REQUEST | COMPLAINT_NOT_FOUND | INTERNAL_ERROR
//   ComplaintServiceUnavailableError  no connection, or an HTTP answer that is not SOAP
//   ComplaintTimeoutError             no answer within 5 s
//
// Where the soap package puts what (services/complaint-soap/README.md, "soap
// paketiyle ilgili bulgular", soap 1.14.2):
//   - success: XAsync() resolves [result, rawResponse, soapHeader, rawRequest]
//   - Fault:   err.root.Envelope.Body.Fault.detail.ComplaintFault {code, message},
//              err.body is the raw answer
//   - the raw request of a failed call comes from the client's 'request' event,
//              matched by a per-call exchangeId (client.lastRequest is shared
//              between concurrent calls and is not used)
import { randomUUID } from 'node:crypto';
import { lookup as dnsLookup } from 'node:dns';
import { fileURLToPath } from 'node:url';
import soap from 'soap';

export const SOAP_TIMEOUT_MS = 5_000;
export const SOAP_PATH = '/complaint';
export const DEFAULT_WSDL_PATH = fileURLToPath(new URL('../../../contracts/wsdl/complaint.wsdl', import.meta.url));

const FAULT_CODES = new Set(['INVALID_REQUEST', 'COMPLAINT_NOT_FOUND', 'INTERNAL_ERROR']);
const TIMEOUT_CODES = new Set(['ECONNABORTED', 'ETIMEDOUT']);

export class ComplaintSoapError extends Error {
  constructor(message, { rawSoapEnvelope = { request: null, response: null }, cause } = {}) {
    super(message, { cause });
    this.name = 'ComplaintSoapError';
    this.rawSoapEnvelope = rawSoapEnvelope;
  }
}

export class ComplaintFaultError extends ComplaintSoapError {
  constructor(faultCode, faultMessage, options) {
    super(`complaint service fault: ${faultCode}`, options);
    this.name = 'ComplaintFaultError';
    this.faultCode = faultCode;
    this.faultMessage = faultMessage;
  }
}

export class ComplaintServiceUnavailableError extends ComplaintSoapError {
  constructor(reason, options) {
    super(`complaint service unavailable: ${reason}`, options);
    this.name = 'ComplaintServiceUnavailableError';
  }
}

export class ComplaintTimeoutError extends ComplaintSoapError {
  constructor(timeoutMs, options) {
    super(`complaint service did not answer within ${timeoutMs} ms`, options);
    this.name = 'ComplaintTimeoutError';
  }
}

/** The SOAP endpoint for a COMPLAINT_SOAP_URL base (http://complaint-soap:8001 -> .../complaint). */
export const endpointFor = (baseUrl) => new URL(SOAP_PATH, baseUrl).toString();

/** Turns whatever the soap package threw into one of the typed errors above. */
function toTypedError(err, rawSoapEnvelope, timeoutMs, resolvingHost) {
  const fault = err?.root?.Envelope?.Body?.Fault;
  if (fault) {
    // A Fault without ComplaintFault detail (the package's own "Invalid XML"
    // answer, for one) counts as INTERNAL_ERROR.
    const detail = fault.detail?.ComplaintFault;
    const code = FAULT_CODES.has(detail?.code) ? detail.code : 'INTERNAL_ERROR';
    return new ComplaintFaultError(code, detail?.message ?? String(fault.faultstring ?? ''), { rawSoapEnvelope, cause: err });
  }
  if (TIMEOUT_CODES.has(err?.code)) {
    if (resolvingHost) return new ComplaintServiceUnavailableError('DNS lookup timed out', { rawSoapEnvelope, cause: err });
    return new ComplaintTimeoutError(timeoutMs, { rawSoapEnvelope, cause: err });
  }
  if (err?.response) {
    return new ComplaintServiceUnavailableError(`HTTP ${err.response.status} without a SOAP answer`, { rawSoapEnvelope, cause: err });
  }
  return new ComplaintServiceUnavailableError(err?.code ?? 'no connection', { rawSoapEnvelope, cause: err });
}

/**
 * @param {object} options
 * @param {string} options.endpoint          SOAP endpoint, e.g. http://complaint-soap:8001/complaint
 * @param {string} [options.wsdlPath]        contracts/wsdl/complaint.wsdl
 * @param {number} [options.timeoutMs]       per call
 * @param {Function} [options.createClient]  soap.createClientAsync, replaced in tests
 */
export function createComplaintSoapClient({
  endpoint,
  wsdlPath = DEFAULT_WSDL_PATH,
  timeoutMs = SOAP_TIMEOUT_MS,
  createClient = soap.createClientAsync,
  lookup = dnsLookup,
}) {
  if (!endpoint) throw new Error('createComplaintSoapClient: endpoint is required');

  // Built on first use, never at start-up, and only a successful build is
  // kept: a failed one is tried again on the next call.
  let clientPromise = null;
  const requests = new Map(); // exchangeId -> raw request XML of a call in flight

  function soapClient() {
    clientPromise ??= createClient(wsdlPath, { endpoint })
      .then((client) => {
        client.setEndpoint(endpoint);
        client.on('request', (xml, exchangeId) => {
          if (requests.has(exchangeId)) requests.set(exchangeId, xml);
        });
        return client;
      })
      .catch((err) => {
        clientPromise = null;
        throw err;
      });
    return clientPromise;
  }

  async function call(operation, args, requestId) {
    let client;
    try {
      client = await soapClient();
    } catch (err) {
      throw new ComplaintServiceUnavailableError('the SOAP client could not be built', { cause: err });
    }
    const exchangeId = randomUUID();
    requests.set(exchangeId, null);
    let resolvingHost = false;
    const trackedLookup = (hostname, options, callback) => {
      resolvingHost = true;
      lookup(hostname, options, (err, address, family) => {
        resolvingHost = false;
        callback(err, address, family);
      });
    };
    const headers = requestId ? { 'X-Request-Id': requestId } : {};
    try {
      const [result, rawResponse, , rawRequest] = await client[`${operation}Async`](
        args,
        { timeout: timeoutMs, exchangeId, lookup: trackedLookup },
        headers,
      );
      return { result, rawSoapEnvelope: { request: rawRequest ?? requests.get(exchangeId), response: rawResponse ?? null } };
    } catch (err) {
      const rawSoapEnvelope = {
        request: requests.get(exchangeId) ?? null,
        response: typeof err?.body === 'string' ? err.body : null,
      };
      throw toTypedError(err, rawSoapEnvelope, timeoutMs, resolvingHost);
    } finally {
      requests.delete(exchangeId);
    }
  }

  return {
    endpoint,

    /**
     * @param {{clientReferenceNo: string, reportedNumber: string, messageText: string, category: string, reporterId: string}} data
     * @param {{requestId?: string}} [context]
     */
    async createComplaint(data, { requestId } = {}) {
      const { clientReferenceNo, reportedNumber, messageText, category, reporterId } = data;
      const { result, rawSoapEnvelope } = await call(
        'CreateComplaint',
        { clientReferenceNo, reportedNumber, messageText, category, reporterId },
        requestId,
      );
      return {
        complaintNo: result.complaintNo,
        status: result.status,
        receivedAt: new Date(result.receivedAt),
        rawSoapEnvelope,
      };
    },

    /** @param {string} complaintNo  CMP-<year>-<8 characters> */
    async getComplaintStatus(complaintNo, { requestId } = {}) {
      const { result, rawSoapEnvelope } = await call('GetComplaintStatus', { complaintNo }, requestId);
      return { status: result.status, updatedAt: new Date(result.updatedAt), rawSoapEnvelope };
    },
  };
}
