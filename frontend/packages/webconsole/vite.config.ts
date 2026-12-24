import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
const backendProxy = {
	"/api": { target: "http://127.0.0.1:3000", changeOrigin: true },
};

export default defineConfig(() => {
	return {
		plugins: [react(), tailwindcss()],
		server: {
			host: "0.0.0.0",
			port: 5173,
			strictPort: true,
			proxy: backendProxy,
		},
		preview: {
			host: "0.0.0.0",
			port: 4173,
			strictPort: true,
			proxy: backendProxy,
		},
	};
});
