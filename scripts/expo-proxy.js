const http = require('http');
const net = require('net');
const url = require('url');

const LISTEN_PORT = 8081;
const TARGET_HOST = '127.0.0.1';
const TARGET_PORT = 5000;

const server = http.createServer((req, res) => {
  const parsed = url.parse(req.url);
  const options = {
    host: TARGET_HOST,
    port: TARGET_PORT,
    path: parsed.path,
    method: req.method,
    headers: { ...req.headers, host: `${TARGET_HOST}:${TARGET_PORT}` },
  };
  const proxy = http.request(options, (pres) => {
    res.writeHead(pres.statusCode, pres.headers);
    pres.pipe(res, { end: true });
  });
  proxy.on('error', (err) => {
    res.writeHead(502);
    res.end('proxy error: ' + err.message);
  });
  req.pipe(proxy, { end: true });
});

server.on('upgrade', (req, clientSocket, head) => {
  const upstream = net.connect(TARGET_PORT, TARGET_HOST, () => {
    const headers = Object.entries({ ...req.headers, host: `${TARGET_HOST}:${TARGET_PORT}` })
      .map(([k, v]) => `${k}: ${v}`)
      .join('\r\n');
    upstream.write(`${req.method} ${req.url} HTTP/1.1\r\n${headers}\r\n\r\n`);
    if (head && head.length) upstream.write(head);
    upstream.pipe(clientSocket);
    clientSocket.pipe(upstream);
  });
  upstream.on('error', () => clientSocket.destroy());
  clientSocket.on('error', () => upstream.destroy());
});

server.listen(LISTEN_PORT, '0.0.0.0', () => {
  console.log(`Expo proxy listening on ${LISTEN_PORT} -> ${TARGET_HOST}:${TARGET_PORT}`);
});
