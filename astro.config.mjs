import { defineConfig } from 'astro/config';
import solid from '@astrojs/solid-js';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  output: 'static',
  // Served as a GitHub Pages project site, under /immo-pricing/.
  site: 'https://barbdev.github.io',
  base: '/immo-pricing/',
  integrations: [solid()],
  vite: { plugins: [tailwindcss()] },
  // GitHub Pages cannot send response headers: the policy ships as a <meta> tag.
  // script-src and style-src are added by Astro, with the hashes of its inline blocks.
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        "connect-src 'self' https://dvf-api.data.gouv.fr https://geo.api.gouv.fr https://data.geopf.fr https://cadastre.data.gouv.fr https://openmaptiles.geo.data.gouv.fr https://openmaptiles.data.gouv.fr",
        "img-src 'self' data: blob: https://data.geopf.fr",
        "worker-src 'self' blob:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'none'",
      ],
    },
  },
});
