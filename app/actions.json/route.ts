import { actionJson, actionOptions } from '@/lib/blink/cors';

export const dynamic = 'force-static';

export const OPTIONS = async () => actionOptions();
export const GET = async () =>
  actionJson({
    rules: [
      { pathPattern: '/blink/**', apiPath: '/api/actions/claim/**' },
      { pathPattern: '/api/actions/**', apiPath: '/api/actions/**' },
    ],
  });
