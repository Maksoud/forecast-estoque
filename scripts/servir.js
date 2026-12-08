#!/usr/bin/env node
// Servidor estático mínimo para abrir o projeto localmente (os módulos ES e o
// fetch dos JSON não funcionam abrindo o HTML direto do disco).
// Uso: node scripts/servir.js [porta]

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';

const RAIZ = resolve('.');
const PORTA = Number(process.argv[2] ?? 8080);
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
};
// Só o que o site precisa; scripts, testes, docs e dotfiles ficam fora.
const PERMITIDO = /^\/(index|produto|simulador|sobre)\.html$|^\/(assets|data)\//;

createServer(async (req, res) => {
  let caminho = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (caminho === '/') caminho = '/index.html';
  const arquivo = normalize(join(RAIZ, caminho));
  if (!arquivo.startsWith(RAIZ) || !PERMITIDO.test(caminho)) {
    res.writeHead(404).end('Não encontrado');
    return;
  }
  try {
    const corpo = await readFile(arquivo);
    res.writeHead(200, { 'Content-Type': TIPOS[extname(arquivo)] ?? 'application/octet-stream' }).end(corpo);
  } catch {
    res.writeHead(404).end('Não encontrado');
  }
}).listen(PORTA, '127.0.0.1', () => console.log(`Abra http://localhost:${PORTA}`));
