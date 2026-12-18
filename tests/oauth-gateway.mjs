import { createServer, request } from "node:http";

// Mirror production's split between the Next.js app and the public Auth path.
createServer((incoming, response) => {
  const path = new URL(incoming.url, "http://127.0.0.1").pathname;
  if (path === "/auth/v1/authorize") {
    response.writeHead(200, { "Content-Type": "text/html" });
    response.end("<h1>OAuth gateway</h1>");
    return;
  }

  const upstream = request({
    hostname: "127.0.0.1",
    port: 3114,
    path: incoming.url,
    method: incoming.method,
    headers: incoming.headers,
  }, (result) => {
    response.writeHead(result.statusCode, result.headers);
    result.pipe(response);
  });
  upstream.on("error", () => {
    response.writeHead(502).end();
  });
  incoming.pipe(upstream);
}).listen(3112, "127.0.0.1");
