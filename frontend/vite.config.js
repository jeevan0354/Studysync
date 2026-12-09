import {defineConfig} from 'vite';
export default defineConfig({server:{port:5175,strictPort:true,proxy:{'/api':{target:'http://127.0.0.1:5004',changeOrigin:true},'/socket.io':{target:'http://127.0.0.1:5004',ws:true,changeOrigin:true}}}});
