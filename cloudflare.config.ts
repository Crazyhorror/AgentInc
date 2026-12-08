import type { CloudflareConfig } from 'cf/config';

export default {
  worker: {
    name: 'agentinc',
    compatibilityDate: '2026-12-08',
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
    assets: {
      notFoundHandling: 'single-page-application',
    },
  },
} satisfies CloudflareConfig;
