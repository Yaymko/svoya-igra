const aedes = require('aedes')(); const http = require('http'); const ws = require('websocket-stream');
const server = http.createServer(); ws.createServer({ server }, aedes.handle); server.listen(8888, '127.0.0.1', () => console.log('mqtt ws up'));
