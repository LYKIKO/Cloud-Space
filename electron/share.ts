import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import https from 'node:https';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { connect, type TLSSocket } from 'node:tls';
import dgram from 'node:dgram';
import { X509Certificate, randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { generate } from 'selfsigned';
import { entryName } from '../server/fs-service';
import type { Peer, ShareState, Transfer } from '../shared/share';

const group = '239.255.67.83';
const port = 45673;
const fingerprint = (cert: X509Certificate) => cert.fingerprint256.replaceAll(':', '');
const interfaces = () => Object.values(os.networkInterfaces()).flat().filter(
  (n): n is os.NetworkInterfaceInfo => !!n && n.family === 'IPv4' && !n.internal &&
    /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(n.address));
const ipv4 = (ip: string) => ip.split('.').reduce((a, b) => (a << 8) | Number(b), 0);
function local(address: string, nets = interfaces()) {
  return nets.some(n => ((ipv4(address) ^ ipv4(n.address)) & ipv4(n.netmask)) === 0);
}
type Device = Peer & { port: number; seen: number };
const publicPeer = ({ id, name, address }: Peer): Peer => ({ id, name, address });
const validName = (name: string) => {
  entryName(name);
  if (name.length > 255 || /[\u202a-\u202e\u2066-\u2069]/.test(name) ||
      /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)) throw Error('Invalid filename');
  return name;
};

export class LocalShare {
  private peers = new Map<string, Device>();
  private udp?: dgram.Socket;
  private server?: https.Server;
  private timer?: NodeJS.Timeout;
  private keys?: { cert: string; key: string };
  private active?: { cancel: () => void; answer?: (file?: string) => void };
  private state: ShareState = { enabled: false, id: '', name: os.hostname(), peers: [] };

  snapshot(): ShareState {
    return { ...this.state, peers: Array.from(this.peers.values(), publicPeer) };
  }

  stop() {
    this.state.enabled = false;
    clearInterval(this.timer);
    this.active?.cancel();
    this.peers.clear();
    this.server?.closeAllConnections();
    this.server?.close();
    this.server = undefined;
    this.udp?.close();
    this.udp = undefined;
  }

  async start() {
    if (this.state.enabled) return;
    this.state.enabled = true;
    this.state.error = undefined;
    const udp = this.udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    const fail = () => {
      if (this.udp !== udp) return;
      this.stop();
      this.state.error = 'Discovery could not start. Check your network and try again.';
    };
    udp.on('error', fail);
    try {
      const pair = await generate([{ name: 'commonName', value: this.state.name }], { keySize: 2048, algorithm: 'sha256' });
      if (this.udp !== udp) return;
      const cert = new X509Certificate(pair.cert);
      this.state.id = fingerprint(cert);
      this.keys = { key: pair.private, cert: pair.cert };
      // The sender pins the selected device. The recipient checks the
      // sender's live certificate code before accepting any bytes.
      const server = this.server = https.createServer({ ...this.keys, requestCert: true, rejectUnauthorized: false,
        handshakeTimeout: 6000, maxHeaderSize: 4096, requestTimeout: 0 }, (_, res) => res.writeHead(404).end());
      server.maxConnections = 12;
      server.setTimeout(90000, socket => socket.destroy());
      server.on('error', fail);
      server.on('checkContinue', (req, res) => this.offer(req, res));
      server.listen(0, '0.0.0.0', () => {
        const addr = server.address();
        if (!addr || typeof addr === 'string' || this.udp !== udp) return;
        const packet = Buffer.from(JSON.stringify({ cloudspace: 1, name: this.state.name,
          port: addr.port, cert: cert.raw.toString('base64') }));
        let nets = interfaces();
        udp.on('message', (msg, remote) => {
          if (msg.length > 1800 || !local(remote.address, nets)) return;
          try {
            const data = JSON.parse(msg.toString());
            if (data.cloudspace !== 1 || !Number.isInteger(data.port) || data.port < 1024 || data.port > 65535 ||
                typeof data.name !== 'string' || !/^[\w .-]{1,64}$/.test(data.name)) return;
            const peerCert = new X509Certificate(Buffer.from(data.cert, 'base64'));
            const id = fingerprint(peerCert);
            if (id === this.state.id || (this.peers.size >= 100 && !this.peers.has(id))) return;
            const firstSeen = !this.peers.has(id);
            this.peers.set(id, { id, name: data.name, port: data.port,
              address: remote.address, seen: Date.now() });
            // Reply immediately so the new peer can recognize our first offer.
            if (firstSeen) udp.send(packet, port, remote.address, () => {});
          } catch { /* Ignore unrelated datagrams. */ }
        });
        udp.bind(port, '0.0.0.0', () => {
          udp.setMulticastTTL(1);
          const memberships = new Set<string>();
          const announce = () => {
            for (const [id, peer] of this.peers) if (Date.now() - peer.seen > 20000) this.peers.delete(id);
            nets = interfaces();
            this.state.error = nets.length ? undefined : 'Connect to a private Wi-Fi or Ethernet network.';
            for (const net of nets) {
              try {
                if (!memberships.has(net.address)) {
                  udp.addMembership(group, net.address);
                  memberships.add(net.address);
                }
                udp.setMulticastInterface(net.address);
                udp.send(packet, port, group, () => {});
              } catch { memberships.delete(net.address); }
            }
          };
          announce();
          this.timer = setInterval(announce, 3000);
        });
      });
    } catch { fail(); }
  }

  private begin(peer: Peer, file: string, size: number, incoming: boolean, abort: () => void) {
    const t: Transfer = { incoming, file, size, peer: publicPeer(peer), status: 'waiting', bytes: 0 };
    this.state.transfer = t;
    const finish = (status: Transfer['status']) => {
      if (this.state.transfer !== t || !this.active) return;
      clearTimeout(timeout);
      t.status = status;
      this.active = undefined;
    };
    const cancel = () => { finish('cancelled'); abort(); };
    const timeout = setTimeout(cancel, 65000);
    this.active = { cancel };
    const proceed = () => {
      clearTimeout(timeout);
      t.status = 'transferring';
    };
    return { t, finish, proceed };
  }

  send(id: string, filename: string) {
    const peer = this.peers.get(id);
    if (!peer || !this.keys || this.active) throw Error('Device unavailable or busy');
    const stat = fs.statSync(filename);
    if (!stat.isFile()) throw Error('Choose a file');
    const file = validName(path.basename(filename));
    // Device certificates are ephemeral. Verify the exact fingerprint before
    // handing this socket to HTTP, including before sending the filename.
    const socket = connect({ ...this.keys, host: peer.address, port: peer.port, rejectUnauthorized: false });
    const { t, finish, proceed } = this.begin(peer, file, stat.size, false, () => socket.destroy());
    socket.setTimeout(90000, () => socket.destroy());
    socket.on('error', () => finish('failed'));
    socket.once('close', () => finish('failed'));
    socket.once('secureConnect', () => {
      if (socket.getPeerCertificate()?.fingerprint256?.replaceAll(':', '') !== id) {
        socket.destroy();
        return;
      }
      const req = https.request({ createConnection: () => socket, host: peer.address, port: peer.port,
        path: '/share', method: 'POST', headers: { Expect: '100-continue', 'Content-Length': stat.size,
          'X-CloudSpace-File': Buffer.from(file).toString('base64') } });
      req.on('error', () => finish('failed'));
      req.on('response', res => {
        res.resume();
        finish(res.statusCode === 201 ? 'complete' : res.statusCode === 403 ? 'declined' : 'failed');
      });
      req.once('continue', () => {
        if (req.destroyed) return;
        proceed();
        const stream = fs.createReadStream(filename, { end: Math.max(0, stat.size - 1) });
        stream.on('data', chunk => { t.bytes += chunk.length; });
        void pipeline(stream, req).catch(() => finish('failed'));
      });
      req.flushHeaders();
    });
  }

  private offer(req: IncomingMessage, res: ServerResponse) {
    const socket = req.socket as TLSSocket;
    const cert = socket.getPeerCertificate();
    const id = cert?.fingerprint256?.replaceAll(':', '');
    const name = cert?.subject?.CN;
    const size = Number(req.headers['content-length']);
    if (!this.state.enabled || !id || typeof name !== 'string' || !/^[\w .-]{1,64}$/.test(name) ||
        !socket.remoteAddress || !local(socket.remoteAddress) || req.method !== 'POST' || req.url !== '/share' ||
        this.active || !Number.isSafeInteger(size) || size < 0) return res.writeHead(403).end();
    let file: string;
    try { file = validName(Buffer.from(String(req.headers['x-cloudspace-file']), 'base64').toString()); }
    catch { return res.writeHead(400).end(); }
    const { t, finish, proceed } = this.begin({ id, name, address: socket.remoteAddress }, file, size, true, () => res.destroy());
    res.on('close', () => { if (!res.writableFinished) finish('failed'); });
    this.active!.answer = async destination => {
      if (!destination) { finish('declined'); res.writeHead(403).end(); return; }
      this.active!.answer = undefined;
      proceed();
      const temp = path.join(path.dirname(destination), '.cloudspace-' + randomUUID() + '.part');
      try {
        res.writeContinue();
        req.on('data', chunk => { t.bytes += chunk.length; });
        await pipeline(req, fs.createWriteStream(temp, { flags: 'wx' }));
        if (t.bytes !== size || t.status !== 'transferring') throw Error('Incomplete');
        await fs.promises.copyFile(temp, destination, fs.constants.COPYFILE_EXCL);
        finish('complete');
        res.writeHead(201).end();
      } catch {
        finish('failed');
        res.writeHead(500).end();
      } finally { await fs.promises.unlink(temp).catch(() => {}); }
    };
  }

  answer(transfer: Transfer, file?: string) {
    if (this.state.transfer === transfer) this.active?.answer?.(file);
  }
  cancel() { this.active?.cancel(); }
  dismiss() { if (!this.active) this.state.transfer = undefined; }
}
