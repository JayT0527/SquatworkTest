import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const securityHeaders = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Permissions-Policy": "camera=(self), microphone=(), geolocation=(), payment=(), usb=()",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
};

export default defineConfig({
  plugins: [
    react(),
    {
      name: "security-headers",
      configurePreviewServer(server) {
        server.middlewares.use((_request, response, next) => {
          for (const [key, value] of Object.entries(securityHeaders)) {
            response.setHeader(key, value);
          }

          next();
        });
      },
    },
  ],
  build: {
    chunkSizeWarningLimit: 750,
  },
});
