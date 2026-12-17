
import { defineConfig } from 'vite';
import fs from 'node:fs';

export default defineConfig({
  server: {
    host: '0.0.0.0',
    https: {
      key: fs.readFileSync(
        'C:/Users/Hennadiy/cert/192.168.0.116+2-key.pem'
      ),
      cert: fs.readFileSync(
        'C:/Users/Hennadiy/cert/192.168.0.116+2.pem'
      )
    }
  }
});
