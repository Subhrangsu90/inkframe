import { lookup as dnsLookup } from 'node:dns';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

/** The address can't be used: not a public web address, too large, or no good answer. */
class FetchPublicError extends Error {
  override readonly name = 'FetchPublicError';
}

interface FetchPublicOptions {
  maxBytes: number;
  timeoutMs?: number;
  accept?: string;
  /** For tests only: which addresses may be reached. */
  isAllowed?: (address: string) => boolean;
  /** For tests only: any port. */
  anyPort?: boolean;
}

const MAX_REDIRECTS = 3;

// Networks that are not the public internet. A server that opens any address could be
// used to reach its own machine, its neighbours or its host's settings.
const closed = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
] as const) {
  closed.addSubnet(network, prefix, 'ipv4');
}
/** Of IPv6 only what is given out for public use, without the parts that lead to IPv4 or to tests. */
const open6 = new BlockList();
open6.addSubnet('2000::', 3, 'ipv6');
const closed6 = new BlockList();
closed6.addSubnet('2001::', 23, 'ipv6');
closed6.addSubnet('2001:db8::', 32, 'ipv6');
closed6.addSubnet('2002::', 16, 'ipv6');
closed6.addSubnet('3fff::', 20, 'ipv6');

const isPublicAddress = (address: string): boolean => {
  const version = isIP(address);
  if (version === 4) return !closed.check(address, 'ipv4');
  return version === 6 && open6.check(address, 'ipv6') && !closed6.check(address, 'ipv6');
};

/**
 * Gets a file from the public web for a person. Each address is checked when the
 * connection is made, so a name can't point somewhere else after the check. Sends
 * nothing about the person.
 */
const fetchPublic = async (
  address: string,
  { maxBytes, timeoutMs = 15_000, accept = '*/*', isAllowed, anyPort }: FetchPublicOptions,
): Promise<Uint8Array<ArrayBuffer>> => {
  const allowed = isAllowed ?? isPublicAddress;
  const signal = AbortSignal.timeout(timeoutMs);

  const lookup: LookupFunction = (hostname, options, callback) => {
    dnsLookup(hostname, { ...options, all: true }, (error, found) => {
      if (error) return callback(error, '');
      // One closed address among several is enough to refuse the name.
      if (!found.length || !found.every((entry) => allowed(entry.address))) {
        return callback(new FetchPublicError('not a public address'), '');
      }
      if (options.all) return callback(null, found);
      return callback(null, found[0]!.address, found[0]!.family);
    });
  };

  const open = (url: URL): Promise<IncomingMessage> => {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new FetchPublicError('not a web address');
    }
    if (url.username || url.password || (url.port && !anyPort)) {
      throw new FetchPublicError('not a plain web address');
    }
    // An address in numbers is not looked up.
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (isIP(host) && !allowed(host)) throw new FetchPublicError('not a public address');
    const request = url.protocol === 'https:' ? httpsRequest : httpRequest;
    return new Promise((resolve, reject) => {
      request(url, {
        lookup,
        signal,
        agent: false,
        headers: { accept, 'accept-encoding': 'identity', 'user-agent': 'nib0' },
      })
        .on('response', resolve)
        .on('error', reject)
        .end();
    });
  };

  let url = new URL(address);
  for (let hops = 0; hops <= MAX_REDIRECTS; hops++) {
    const response = await open(url);
    const { statusCode = 0, headers } = response;
    if (statusCode >= 300 && statusCode < 400 && headers.location) {
      response.destroy();
      url = new URL(headers.location, url);
      continue;
    }
    if (statusCode !== 200 || Number(headers['content-length'] ?? 0) > maxBytes) {
      response.destroy();
      throw new FetchPublicError('no file, or too large');
    }
    const parts: Buffer[] = [];
    let size = 0;
    // Leaving the loop closes the connection.
    for await (const part of response as AsyncIterable<Buffer>) {
      size += part.length;
      if (size > maxBytes) throw new FetchPublicError('too large');
      parts.push(part);
    }
    return new Uint8Array(Buffer.concat(parts));
  }
  throw new FetchPublicError('too many redirects');
};

export { fetchPublic, FetchPublicError, isPublicAddress };
