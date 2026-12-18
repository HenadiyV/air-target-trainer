import { defineConfig } from 'vite';
import fs from 'node:fs';

const certDir = 'C:/Users/Hennadiy/cert/';
const keyFile = certDir + '192.168.0.116+2-key.pem';
const certFile = certDir + '192.168.0.116+2.pem';

export default defineConfig(({ command }) => ({
  // GitHub Pages serves the site from /air-target-trainer/
  base: command === 'build' ? '/air-target-trainer/' : '/',
  server: {
    host: '0.0.0.0',
    // HTTPS certs exist only on the local Windows PC (needed for the gyroscope on the phone)
    https: fs.existsSync(keyFile) && fs.existsSync(certFile)
      ? { key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) }
      : undefined
  }
}));
